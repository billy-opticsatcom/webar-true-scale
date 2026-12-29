/**
 * Prepares one GLB for AR and writes it to public/models/<id>/model.glb.
 *
 *   npm run prepare:model -- <source.glb> <id> [--without "Part name"] [--tolerance 0.5] [--rotate-x=-90] [--rotate-y 90] [--usdz]
 *
 * - --without leaves out a part, by its name in the source file (can be repeated)
 * - --tolerance removes invisible detail: no surface moves by more than this many
 *   millimetres, and triangles that cannot be seen from outside are dropped
 * - drops glTF extensions Scene Viewer cannot read (clearcoat, transmission, ...)
 * - --rotate-x=-90 stands up models from tools where Z points up, such as Inventor
 * - centres the model and stands it on the floor (y = 0)
 * - adds real back faces where a surface is open, which iPhone AR would hide
 * - shrinks textures to 2048 px or less and saves them as JPEG
 * - --usdz also writes a ready-made iPhone file (models without textures only)
 *
 * It never resizes the model and never changes the source file.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { getBounds, NodeIO, type Accessor, type Document, type Material, type Primitive } from '@gltf-transform/core';
import { textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
import { removeHidden } from './remove-hidden.ts';
import { simplify } from './simplify.ts';
import { toUsdz } from './usdz.ts';

/**
 * Finds triangles of parts with a hole or loose edge, where the inside can be seen, and
 * triangles of closed parts built inside out. The source hides both by drawing two sides.
 */
function inspectParts(primitive: Primitive, indices: ArrayLike<number>): { open: number[]; insideOut: number[] } {
  const position = primitive.getAttribute('POSITION')!;
  const points = new Map<string, number>();
  const pointOf = Array.from({ length: position.getCount() }, (_, index) => {
    const key = position.getElement(index, []).map((value) => Math.round(value * 1e6)).join();
    if (!points.has(key)) points.set(key, points.size);
    return points.get(key)!;
  });

  // Points joined by triangles belong to the same part.
  const parent = Array.from({ length: points.size }, (_, point) => point);
  const partOf = (point: number): number => {
    while (parent[point] !== point) point = parent[point] = parent[parent[point]!]!;
    return point;
  };
  // A closed part uses every edge once in each direction.
  const edges = new Map<number, number>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = pointOf[indices[t + k]!]!;
      const b = pointOf[indices[t + ((k + 1) % 3)]!]!;
      if (a === b) continue;
      parent[partOf(a)] = partOf(b);
      const key = Math.min(a, b) * points.size + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  const open = new Set<number>();
  for (const [key, balance] of edges) if (balance !== 0) open.add(partOf(key % points.size));

  // The signed volume of a closed part is negative if its surfaces face inwards.
  const volumes = new Map<number, number>();
  const corner = (index: number) => position.getElement(index, [0, 0, 0]) as [number, number, number];
  const origins = new Map<number, [number, number, number]>();
  for (let t = 0; t < indices.length; t += 3) {
    const part = partOf(pointOf[indices[t]!]!);
    const points = [corner(indices[t]!), corner(indices[t + 1]!), corner(indices[t + 2]!)] as const;
    // Measured from a point on the part itself, to keep the numbers precise.
    if (!origins.has(part)) origins.set(part, points[0]);
    const o = origins.get(part)!;
    const [a, b, c] = points.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]) as [number[], number[], number[]];
    const volume =
      a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) -
      a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) +
      a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    volumes.set(part, (volumes.get(part) ?? 0) + volume);
  }

  const result = { open: [] as number[], insideOut: [] as number[] };
  for (let t = 0; t < indices.length; t += 3) {
    const part = partOf(pointOf[indices[t]!]!);
    if (open.has(part)) result.open.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
    else if (volumes.get(part)! < 0) result.insideOut.push(t);
  }
  return result;
}

/** Turns triangles around, with their normals, so the outside is the visible side. */
function turnAround(primitive: Primitive, triangles: number[]): void {
  const indices = primitive.getIndices()!.getArray()!;
  const normal = primitive.getAttribute('NORMAL')!;
  const turned = new Set<number>();
  for (const t of triangles) {
    for (let k = 0; k < 3; k++) turned.add(indices[t + k]!);
    [indices[t + 1], indices[t + 2]] = [indices[t + 2]!, indices[t + 1]!];
  }
  for (const index of turned) normal.setElement(index, normal.getElement(index, []).map((value) => -value));
}

/** Makes one-sided drawing look right. Returns how many triangles were added. */
function addBackFaces(doc: Document, primitive: Primitive): number {
  const buffer = doc.getRoot().listBuffers()[0]!;
  const count = primitive.getAttribute('POSITION')!.getCount();
  const oldIndices = primitive.getIndices();
  const source = oldIndices?.getArray() ?? Uint32Array.from({ length: count }, (_, i) => i);
  const { open: visibleInside, insideOut } = inspectParts(primitive, source);
  if (oldIndices) turnAround(primitive, insideOut);
  if (visibleInside.length === 0) return 0;

  const copyOf = new Map<number, number>();
  for (const index of visibleInside) if (!copyOf.has(index)) copyOf.set(index, count + copyOf.size);

  const old = new Set<Accessor>(primitive.listAttributes());
  if (oldIndices) old.add(oldIndices);
  for (const semantic of primitive.listSemantics()) {
    const from = primitive.getAttribute(semantic)!;
    const size = from.getElementSize();
    const values = new Float32Array((count + copyOf.size) * size);
    const element: number[] = [];
    for (let i = 0; i < count; i++) values.set(from.getElement(i, element), i * size);
    for (const [index, copy] of copyOf) {
      from.getElement(index, element);
      values.set(semantic === 'NORMAL' ? element.map((value) => -value) : element, copy * size);
    }
    primitive.setAttribute(semantic, doc.createAccessor().setType(from.getType()).setArray(values).setBuffer(buffer));
  }

  const indices = new Uint32Array(source.length + visibleInside.length);
  indices.set(source);
  for (let t = 0; t < visibleInside.length; t += 3) {
    // Reversed order, so the copy faces the other way.
    indices[source.length + t] = copyOf.get(visibleInside[t]!)!;
    indices[source.length + t + 1] = copyOf.get(visibleInside[t + 2]!)!;
    indices[source.length + t + 2] = copyOf.get(visibleInside[t + 1]!)!;
  }
  primitive.setIndices(
    doc.createAccessor().setType('SCALAR').setArray(count + copyOf.size > 65535 ? indices : new Uint16Array(indices)).setBuffer(buffer),
  );
  for (const accessor of old) {
    if (accessor.listParents().every((parent) => parent.propertyType === 'Root')) accessor.dispose();
  }
  return visibleInside.length / 3;
}

/** Looks that depend on extensions or renderers Scene Viewer and iPhone AR do not have. */
const MATERIAL_FIXES: Record<string, (material: Material) => void> = {
  // Transmission is dropped, which would leave a white pane.
  MAT_Optical_Window_Glass: (m) => m.setBaseColorFactor([0.02, 0.03, 0.05, 1]).setRoughnessFactor(0.05),
  // Inventor exports pure black, which hides the heat shield tiles.
  SatinBlack: (m) => m.setBaseColorFactor([0.012, 0.012, 0.014, 1]).setMetallicFactor(0).setRoughnessFactor(0.5),
};

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    without: { type: 'string', multiple: true, default: [] },
    'rotate-x': { type: 'string', default: '0' },
    'rotate-y': { type: 'string', default: '0' },
    tolerance: { type: 'string' },
    usdz: { type: 'boolean', default: false },
  },
});
const [source, id] = positionals;
if (!source || !id || !/^[a-z0-9-]+$/.test(id)) {
  throw new Error('Usage: npm run prepare:model -- <source.glb> <id-in-lowercase> [--without "Part name"] [--tolerance 0.5] [--rotate-x=-90] [--rotate-y 90] [--usdz]');
}

// NodeIO without registered extensions drops the optional ones and refuses required ones.
const io = new NodeIO();
const doc = await io.read(source);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
for (const name of options.without) {
  const parts = root.listNodes().filter((node) => node.getName() === name);
  if (parts.length === 0) throw new Error(`No part is named "${name}"`);
  for (const part of parts) {
    part.traverse((node) => node.setMesh(null));
    part.dispose();
  }
}
const sizeBefore = getBounds(scene);

for (const material of root.listMaterials()) MATERIAL_FIXES[material.getName()]?.(material);

for (const primitive of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
  for (const semantic of ['TANGENT', 'TEXCOORD_1', 'COLOR_0']) primitive.setAttribute(semantic, null);
}
if (options.tolerance) console.log(`${id}: ${await simplify(doc, Number(options.tolerance))}`);
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [2048, 2048], quality: 88, slots: /^(baseColor|emissive)/ }),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [1024, 1024], quality: 80, slots: /^(normal|metallic|occlusion)/ }),
);

let backFaces = 0;
const seen = new Set<Primitive>();
for (const primitive of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
  if (seen.has(primitive)) continue;
  seen.add(primitive);
  if (primitive.getMaterial()?.getDoubleSided()) backFaces += addBackFaces(doc, primitive);
}
for (const material of root.listMaterials()) material.setDoubleSided(false);
if (options.tolerance) console.log(`${id}: removed ${await removeHidden(doc)} hidden triangles`);

const [sinX, sinY] = [options['rotate-x'], options['rotate-y']].map((d) => Math.sin((Number(d) * Math.PI) / 360)) as [number, number];
const [cosX, cosY] = [options['rotate-x'], options['rotate-y']].map((d) => Math.cos((Number(d) * Math.PI) / 360)) as [number, number];
// Turn around X first (to stand the model up), then around Y (to face it forward).
const wrapper = doc.createNode(id).setRotation([cosY * sinX, sinY * cosX, -sinY * sinX, cosY * cosX]);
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
console.log(`${id}: ${size(sizeBefore)} m before, ${size(getBounds(scene))} m after, ${backFaces} back faces, ${(glb.byteLength / 1024).toFixed(0)} KB`);
