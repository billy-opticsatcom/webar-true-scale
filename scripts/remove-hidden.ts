import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { getBounds, type Document, type Primitive } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH, SAH } from 'three-mesh-bvh';

const DIRECTIONS = 80;
/** Where to test each triangle: in the middle and near its corners. */
const SAMPLES = [[1 / 3, 1 / 3], [0.96, 0.02], [0.02, 0.96], [0.02, 0.02]] as const;

/** Keeps only the triangles in `indices`, and the vertices they use. */
export function setTriangles(doc: Document, primitive: Primitive, indices: Uint32Array): void {
  const [remap, unique] = MeshoptSimplifier.compactMesh(indices);
  for (const semantic of primitive.listSemantics()) {
    const accessor = primitive.getAttribute(semantic)!;
    const size = accessor.getElementSize();
    const source = accessor.getArray()!;
    const packed = new Float32Array(unique * size);
    remap.forEach((to, from) => {
      if (to !== 0xffffffff) for (let k = 0; k < size; k++) packed[to * size + k] = source[from * size + k]!;
    });
    primitive.setAttribute(semantic, accessor.clone().setArray(packed));
  }
  // compactMesh has already renumbered `indices` in place.
  const array = unique > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(array).setBuffer(doc.getRoot().listBuffers()[0]!));
}

/** Runs in several threads: tells for each triangle from `start` to `end` whether it can be seen. */
function findVisible(corners: Float32Array, start: number, end: number, modelSize: number): Uint8Array {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(corners.slice(), 3));
  const tree = new MeshBVH(geometry, { strategy: SAH });

  // Evenly spread directions (a Fibonacci sphere).
  const directions = Array.from({ length: DIRECTIONS }, (_, i) => {
    const y = 1 - (2 * i + 1) / DIRECTIONS;
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(Math.sqrt(1 - y * y)).setY(y);
  });

  const [a, b, c, normal] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const ray = new Ray();
  const escapes = (direction: Vector3): boolean => {
    ray.direction.copy(direction);
    return direction.dot(normal) > 0.03 && !tree.raycastFirst(ray, DoubleSide);
  };
  let lucky = directions[0]!;
  const isVisible = (triangle: number): boolean => {
    a.fromArray(corners, triangle * 9);
    b.fromArray(corners, triangle * 9 + 3);
    c.fromArray(corners, triangle * 9 + 6);
    // A few points say too little about a large triangle, so it always stays.
    if (Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > modelSize * 0.05) return true;
    normal.subVectors(c, b).cross(ray.origin.subVectors(a, b)).normalize();
    for (const [u, v] of SAMPLES) {
      ray.origin.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
      ray.origin.addScaledVector(normal, modelSize * 2e-6);
      // Neighbouring triangles usually see the sky in the same direction.
      if (escapes(lucky)) return true;
      const found = directions.find(escapes);
      if (found) {
        lucky = found;
        return true;
      }
    }
    return false;
  };
  return Uint8Array.from({ length: end - start }, (_, i) => Number(isVisible(start + i)));
}

if (!isMainThread && workerData?.task === 'find-visible') {
  const { corners, start, end, modelSize } = workerData;
  parentPort!.postMessage(findVisible(corners, start, end, modelSize));
}

/**
 * Removes triangles nobody can see from outside: from several points on each one, rays in
 * every direction all hit another part of the model. Expects node transforms to be baked in.
 */
export async function removeHidden(doc: Document): Promise<number> {
  await MeshoptSimplifier.ready;
  const primitives = doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
  const points: number[] = [];
  for (const primitive of primitives) {
    const position = primitive.getAttribute('POSITION')!.getArray()!;
    for (const i of primitive.getIndices()!.getArray()!) {
      points.push(position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!);
    }
  }
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]!);
  const modelSize = Math.max(...max.map((value, k) => value - min[k]!));
  const count = points.length / 9;
  const threads = Math.max(1, Math.min(8, availableParallelism() - 4));
  const corners = new Float32Array(points);
  const results = await Promise.all(Array.from({ length: threads }, (_, i) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const start = Math.floor((count * i) / threads);
      const end = Math.floor((count * (i + 1)) / threads);
      const workerData = { task: 'find-visible', corners, start, end, modelSize };
      new Worker(new URL(import.meta.url), { workerData }).once('message', resolve).once('error', reject);
    })));
  const visible = Buffer.concat(results);

  let triangle = 0;
  let removed = 0;
  for (const primitive of primitives) {
    const indices = primitive.getIndices()!.getArray()!;
    const kept: number[] = [];
    for (let t = 0; t < indices.length; t += 3, triangle++) {
      if (visible[triangle]) kept.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
      else removed++;
    }
    if (kept.length === 0) primitive.dispose();
    else setTriangles(doc, primitive, new Uint32Array(kept));
  }
  await doc.transform(prune());
  return removed;
}
