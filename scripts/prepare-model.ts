/**
 * Prepares one GLB for AR and writes it to public/models/<id>/model.glb.
 *
 *   npm run prepare:model -- <source.glb> <id> [--rotate-y 90] [--usdz]
 *
 * - drops glTF extensions Scene Viewer cannot read (clearcoat, transmission, ...)
 * - centres the model and stands it on the floor (y = 0)
 * - adds real back faces where a surface is open, which iPhone AR would hide
 * - --usdz also writes a ready-made iPhone file (models without textures only)
 *
 * It never resizes the model and never changes the source file.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { getBounds, NodeIO, type Accessor, type Document, type Primitive } from '@gltf-transform/core';
import { toUsdz } from './usdz.ts';

/** True if any edge lacks an oppositely wound partner, so the inside can be seen. */
function isOpen(primitive: Primitive): boolean {
  const position = primitive.getAttribute('POSITION')!;
  const indices = primitive.getIndices()?.getArray() ?? Uint32Array.from({ length: position.getCount() }, (_, i) => i);
  const points = new Map<string, number>();
  const pointId = (index: number) => {
    const key = position.getElement(index, []).map((value) => Math.round(value * 1e5)).join();
    if (!points.has(key)) points.set(key, points.size);
    return points.get(key)!;
  };
  const edges = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = pointId(indices[t + k]!);
      const b = pointId(indices[t + ((k + 1) % 3)]!);
      if (a === b) continue;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...edges.values()].some((balance) => balance !== 0);
}

function addBackFaces(doc: Document, primitive: Primitive): void {
  const buffer = doc.getRoot().listBuffers()[0]!;
  const count = primitive.getAttribute('POSITION')!.getCount();
  const source = primitive.getIndices()?.getArray() ?? Uint32Array.from({ length: count }, (_, i) => i);
  const old = new Set<Accessor>(primitive.listAttributes());
  const oldIndices = primitive.getIndices();
  if (oldIndices) old.add(oldIndices);

  for (const semantic of primitive.listSemantics()) {
    const from = primitive.getAttribute(semantic)!;
    const size = from.getElementSize();
    const values = new Float32Array(count * 2 * size);
    const element: number[] = [];
    for (let i = 0; i < count; i++) {
      from.getElement(i, element);
      for (let k = 0; k < size; k++) {
        values[i * size + k] = element[k]!;
        values[(count + i) * size + k] = semantic === 'NORMAL' ? -element[k]! : element[k]!;
      }
    }
    const accessor = doc.createAccessor().setType(from.getType()).setArray(values).setBuffer(buffer);
    primitive.setAttribute(semantic, accessor);
  }

  const indices = new Uint32Array(source.length * 2);
  indices.set(source);
  for (let t = 0; t < source.length; t += 3) {
    // Reversed order, so the copy faces the other way.
    indices[source.length + t] = source[t]! + count;
    indices[source.length + t + 1] = source[t + 2]! + count;
    indices[source.length + t + 2] = source[t + 1]! + count;
  }
  primitive.setIndices(
    doc.createAccessor().setType('SCALAR').setArray(count * 2 > 65535 ? indices : new Uint16Array(indices)).setBuffer(buffer),
  );
  for (const accessor of old) {
    if (accessor.listParents().every((parent) => parent.propertyType === 'Root')) accessor.dispose();
  }
}

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'rotate-y': { type: 'string', default: '0' }, usdz: { type: 'boolean', default: false } },
});
const [source, id] = positionals;
if (!source || !id || !/^[a-z0-9-]+$/.test(id)) {
  throw new Error('Usage: npm run prepare:model -- <source.glb> <id-in-lowercase> [--rotate-y 90] [--usdz]');
}

// NodeIO without registered extensions drops the optional ones and refuses required ones.
const io = new NodeIO();
const doc = await io.read(source);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
const sizeBefore = getBounds(scene);

const seen = new Set<Primitive>();
for (const primitive of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
  if (seen.has(primitive)) continue;
  seen.add(primitive);
  for (const semantic of ['TANGENT', 'TEXCOORD_1', 'COLOR_0']) primitive.setAttribute(semantic, null);
  if (primitive.getMaterial()?.getDoubleSided() && isOpen(primitive)) addBackFaces(doc, primitive);
}
for (const material of root.listMaterials()) material.setDoubleSided(false);

const angle = (Number(options['rotate-y']) * Math.PI) / 180;
const wrapper = doc.createNode(id).setRotation([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]);
for (const child of scene.listChildren()) {
  scene.removeChild(child);
  wrapper.addChild(child);
}
scene.addChild(wrapper);
const { min, max } = getBounds(scene);
wrapper.setTranslation([-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]);

const glb = await io.writeBinary(doc);
const folder = new URL(`../public/models/${id}/`, import.meta.url);
await mkdir(folder, { recursive: true });
await writeFile(new URL('model.glb', folder), glb);
if (options.usdz) await writeFile(new URL('model.usdz', folder), await toUsdz(glb));

const size = (b: typeof sizeBefore) => [0, 1, 2].map((k) => (b.max[k]! - b.min[k]!).toFixed(3)).join(' × ');
console.log(`${id}: ${size(sizeBefore)} m before, ${size(getBounds(scene))} m after, ${(glb.byteLength / 1024).toFixed(0)} KB`);
