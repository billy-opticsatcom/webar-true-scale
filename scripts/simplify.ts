import type { Document, Primitive } from '@gltf-transform/core';
import { clearNodeTransform, dedup, flatten, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { setTriangles } from './remove-hidden.ts';

/** How strictly shading is kept. Chosen by comparing with the originals: a hundred times looser leaves visible dark patches. */
const NORMAL_TOLERANCE = 0.0035;
const UV_TOLERANCE = 0.004;

const triangles = (primitive: Primitive) =>
  (primitive.getIndices() ?? primitive.getAttribute('POSITION')!).getCount() / 3;

/**
 * Removes triangles that do not change the visible shape: no surface moves by more
 * than `toleranceMm`. Parts that share a material are merged, so phones draw faster.
 */
export async function simplify(doc: Document, toleranceMm: number): Promise<string> {
  await MeshoptSimplifier.ready;
  await doc.transform(dedup(), prune({ keepAttributes: false }), flatten(), join({ keepNamed: false }), weld());

  // Some tools store centimetres and scale them on the node; the tolerance needs metres.
  for (const node of doc.getRoot().listNodes()) if (node.getMesh()) clearNodeTransform(node);

  let before = 0;
  let after = 0;
  for (const primitive of doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    before += triangles(primitive);
    simplifyPrimitive(doc, primitive, toleranceMm / 1000);
    after += triangles(primitive);
  }
  await doc.transform(prune());
  return `${before} to ${after} triangles`;
}

function simplifyPrimitive(doc: Document, primitive: Primitive, tolerance: number): void {
  const read = (semantic: string) => {
    const accessor = primitive.getAttribute(semantic);
    return accessor && new Float32Array(accessor.getArray()!);
  };
  const position = read('POSITION')!;
  const normal = read('NORMAL')!;
  const uv = read('TEXCOORD_0');
  const count = position.length / 3;

  // The simplifier measures attributes relative to the size of the mesh.
  const relative = tolerance / MeshoptSimplifier.getScale(position, 3);
  const stride = uv ? 5 : 3;
  const attributes = new Float32Array(count * stride);
  for (let i = 0; i < count; i++) {
    attributes.set(normal.subarray(i * 3, i * 3 + 3), i * stride);
    if (uv) attributes.set(uv.subarray(i * 2, i * 2 + 2), i * stride + 3);
  }
  const weights = [0, 1, 2].map(() => relative / NORMAL_TOLERANCE);
  if (uv) weights.push(relative / UV_TOLERANCE, relative / UV_TOLERANCE);

  const source = new Uint32Array(primitive.getIndices()!.getArray()!);
  // A tolerance larger than the parts themselves would delete them all, so retry with less.
  for (let error = tolerance; error > tolerance / 10; error /= 2) {
    const [indices] = MeshoptSimplifier.simplifyWithAttributes(
      source, position, 3, attributes, stride, weights, null, 0, error, ['ErrorAbsolute', 'Prune', 'Permissive'],
    );
    if (indices.length > 0) return setTriangles(doc, primitive, indices);
  }
}
