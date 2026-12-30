/**
 * Writes the calibration cubes used to check AR scale with a tape measure.
 * Each face carries a printed ruler: alternating marks, ten per edge
 * (every 10 cm on the 1 m cube, every 10 mm on the 100 mm cube).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import { toUsdz } from './usdz.ts';

type Vec3 = [number, number, number];
type Surface = 'frame' | 'mark' | 'panel';

/** sRGB hex to the linear RGBA that glTF stores. */
function color(hex: string): [number, number, number, number] {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [channel(0), channel(2), channel(4), 1];
}

const COLORS: Record<Surface, string> = { frame: '16211F', mark: 'D9481C', panel: 'E9ECEA' };

/** Positions across a face, 0 to 1: outer frame, ruler band, then the 10% divisions. */
const BREAKS = [0, 0.02, 0.06, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.94, 0.98, 1];
const CELLS = BREAKS.length - 1;

function surfaceAt(i: number, j: number): Surface {
  const ring = Math.min(i, j, CELLS - 1 - i, CELLS - 1 - j);
  if (ring === 0) return 'frame';
  if (ring !== 1) return 'panel';
  const along = i === 1 || i === CELLS - 2 ? j : i;
  const middle = (BREAKS[along]! + BREAKS[along + 1]!) / 2;
  return Math.floor(middle * 10) % 2 === 0 ? 'mark' : 'panel';
}

/** Each face: outward normal n and in-plane axes u, v with u × v = n. */
const FACES: { n: Vec3; u: Vec3; v: Vec3 }[] = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];

export function buildCube(edge: number, name: string): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh(name);
  const data: Record<Surface, { positions: number[]; normals: number[]; indices: number[] }> = {
    frame: { positions: [], normals: [], indices: [] },
    mark: { positions: [], normals: [], indices: [] },
    panel: { positions: [], normals: [], indices: [] },
  };

  for (const { n, u, v } of FACES) {
    // Centred on x and z, with the base on the floor (y = 0).
    const point = (s: number, t: number) =>
      [0, 1, 2].map(
        (k) => (n[k]! / 2 + u[k]! * (s - 0.5) + v[k]! * (t - 0.5) + (k === 1 ? 0.5 : 0)) * edge,
      );
    for (let i = 0; i < CELLS; i++) {
      for (let j = 0; j < CELLS; j++) {
        const { positions, normals, indices } = data[surfaceAt(i, j)];
        const first = positions.length / 3;
        const [s0, s1, t0, t1] = [BREAKS[i]!, BREAKS[i + 1]!, BREAKS[j]!, BREAKS[j + 1]!];
        positions.push(...point(s0, t0), ...point(s1, t0), ...point(s1, t1), ...point(s0, t1));
        normals.push(...n, ...n, ...n, ...n);
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    }
  }

  for (const [surface, { positions, normals, indices }] of Object.entries(data)) {
    const material = doc
      .createMaterial(surface)
      .setBaseColorFactor(color(COLORS[surface as Surface]))
      .setMetallicFactor(0)
      .setRoughnessFactor(0.7);
    const accessor = (type: 'VEC3' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
      doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    mesh.addPrimitive(
      doc
        .createPrimitive()
        .setMaterial(material)
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
        .setIndices(accessor('SCALAR', new Uint16Array(indices))),
    );
  }

  doc.createScene(name).addChild(doc.createNode(name).setMesh(mesh));
  return doc;
}

/** The same cube as a visitor's file: a binary STL in mm, z up, with no unit stored in it. */
export function buildStlCube(edge: number): Uint8Array<ArrayBuffer> {
  const bytes = new DataView(new ArrayBuffer(84 + FACES.length * 2 * 50));
  bytes.setUint32(80, FACES.length * 2, true);
  let offset = 84;
  for (const { n, u, v } of FACES) {
    const corner = (s: number, t: number) =>
      [0, 1, 2].map((k) => (n[k]! / 2 + u[k]! * (s - 0.5) + v[k]! * (t - 0.5) + (k === 2 ? 0.5 : 0)) * edge);
    const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    for (const triangle of [[a, b, c], [a, c, d]]) {
      [n, ...triangle].flat().forEach((value, i) => bytes.setFloat32(offset + i * 4, value!, true));
      offset += 50;
    }
  }
  return new Uint8Array(bytes.buffer);
}

if (import.meta.main) {
  const samples = new URL('../public/samples/', import.meta.url);
  await mkdir(samples, { recursive: true });
  await writeFile(new URL('cube-100mm.stl', samples), buildStlCube(100));

  for (const [id, edge] of [['cube-1m', 1], ['cube-100mm', 0.1]] as const) {
    const folder = new URL(`../public/models/${id}/`, import.meta.url);
    await mkdir(folder, { recursive: true });
    const glb = await new NodeIO().writeBinary(buildCube(edge, id));
    const usdz = await toUsdz(glb);
    await writeFile(new URL('model.glb', folder), glb);
    await writeFile(new URL('model.usdz', folder), usdz);
    const kb = (bytes: Uint8Array) => `${(bytes.byteLength / 1024).toFixed(0)} KB`;
    console.log(`${id}: ${edge} m edge, GLB ${kb(glb)}, USDZ ${kb(usdz)}`);
  }
}
