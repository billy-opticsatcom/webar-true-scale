import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCube, buildStlCube } from '../scripts/make-calibration.ts';
import { NodeIO } from '@gltf-transform/core';
import { buildGlb, meshToGlb, readGlb } from '../src/convert/glb.ts';
import { readMesh } from '../src/convert/read-mesh.ts';
import { checkFile, FileError, isHeavy, type FileProblem } from '../src/core/file-check.ts';
import { turn90, UPRIGHT, Z_UP, type Axis, type Quaternion } from '../src/core/orientation.ts';
import { toMeters, type Unit } from '../src/core/units.ts';

const encode = (text: string) => new TextEncoder().encode(text).buffer;

/** Loads a GLB with three.js, separately from the code that wrote it, and measures it. */
async function measure(glb: Blob): Promise<number[]> {
  const { scene } = await new GLTFLoader().parseAsync(await glb.arrayBuffer(), '');
  scene.updateMatrixWorld(true);
  return new Box3().setFromObject(scene).getSize(new Vector3()).toArray().map((v) => Number(v.toFixed(6)));
}

function problemOf(action: () => unknown): FileProblem | undefined {
  try {
    action();
  } catch (error) {
    if (error instanceof FileError) return error.problem;
    throw error;
  }
}

/** A 10 × 20 × 30 block with one corner at the origin. */
const BLOCK_OBJ = `o block
v 0 0 0\nv 10 0 0\nv 10 20 0\nv 0 20 0\nv 0 0 30\nv 10 0 30\nv 10 20 30\nv 0 20 30
f 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 3 4 8 7
o sides
f 1 5 8 4\nf 2 3 7 6\n`;

const ASCII_STL = `solid part
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 40 0 0
vertex 0 25.5 0
endloop
endfacet
endsolid part`;

describe('own files: size', () => {
  const cube = meshToGlb(readMesh('stl', buildStlCube(100).buffer));

  it('shows a 100 mm STL cube as 100 mm, and follows the unit', async () => {
    const edges: Record<Unit, number> = { mm: 0.1, cm: 1, m: 100, inch: 2.54 };
    for (const [unit, edge] of Object.entries(edges)) {
      expect(await measure(buildGlb(cube, toMeters(1, unit as Unit), Z_UP))).toEqual([edge, edge, edge]);
    }
    expect(cube.triangles).toBe(12);
  });
  it('reads text STL files', async () => {
    const source = meshToGlb(readMesh('stl', encode(ASCII_STL)));
    expect(await measure(buildGlb(source, 0.001, UPRIGHT))).toEqual([0.04, 0.0255, 0]);
  });
  it('joins every object in an OBJ file', async () => {
    const source = meshToGlb(readMesh('obj', encode(BLOCK_OBJ)));
    expect(source.triangles).toBe(12);
    expect(await measure(buildGlb(source, 0.01, UPRIGHT))).toEqual([0.1, 0.2, 0.3]);
    expect(await measure(buildGlb(source, 0.01, turn90(UPRIGHT, 'x')))).toEqual([0.1, 0.3, 0.2]);
    expect(await measure(buildGlb(source, 0.01, turn90(UPRIGHT, 'y')))).toEqual([0.3, 0.2, 0.1]);
    expect(await measure(buildGlb(source, 0.01, turn90(UPRIGHT, 'z')))).toEqual([0.2, 0.1, 0.3]);
  });
  it('keeps the size and materials of a GLB', async () => {
    const file = new Blob([await new NodeIO().writeBinary(buildCube(1, 'cube')) as Uint8Array<ArrayBuffer>]);
    const source = await readGlb(file);
    const glb = buildGlb(source, 1, UPRIGHT);
    expect(await measure(glb)).toEqual([1, 1, 1]);
    const written = await new NodeIO().readBinary(new Uint8Array(await glb.arrayBuffer()));
    expect(written.getRoot().listMaterials()).toHaveLength(3);
    expect(source.triangles).toBe(2352);
    // The source is reused for every change, so building must not alter it.
    expect(await measure(buildGlb(source, 1, UPRIGHT))).toEqual([1, 1, 1]);
  });
  it('turns an inside-out STL the right way', () => {
    const inverted = buildStlCube(100);
    const view = new DataView(inverted.buffer);
    for (let start = 84; start < inverted.length; start += 50) {
      for (let k = 12; k < 24; k += 4) {
        const value = view.getFloat32(start + k, true);
        view.setFloat32(start + k, view.getFloat32(start + k + 12, true), true);
        view.setFloat32(start + k + 12, value, true);
      }
    }
    const { positions, normals } = readMesh('stl', inverted.buffer);
    // First triangle lies on the +x face, so it must point along +x.
    expect(positions[0]).toBe(50);
    expect([...normals.slice(0, 3)]).toEqual([1, 0, 0]);
  });
});

describe('own files: rotation', () => {
  const turns = (axis: Axis, count: number, start: Quaternion = UPRIGHT) =>
    Array.from({ length: count }).reduce<Quaternion>((q) => turn90(q, axis), start);

  it('returns to the start after four turns, without drift', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      // q and -q are the same rotation.
      expect(turns(axis, 400).map(Math.abs)).toEqual([0, 0, 0, 1]);
      expect(turns(axis, 4, turn90(UPRIGHT, 'x')).map(Math.abs)).toEqual(turn90(UPRIGHT, 'x').map(Math.abs));
    }
  });
  it('undoes a turn with the opposite one', () => {
    const start = turn90(turn90(UPRIGHT, 'x'), 'y');
    expect(turn90(turn90(start, 'z'), 'z', -1)).toEqual(start);
  });
});

describe('own files: problems', () => {
  const check = (name: string, size = 1000) => problemOf(() => checkFile({ name, size }));

  it('accepts supported files up to 100 MB', () => {
    expect(checkFile({ name: 'Bracket.STL', size: 100_000_000 })).toBe('stl');
    expect(check('bracket.stl', 100_000_001)).toBe('too-large');
    expect(check('bracket.stl', 0)).toBe('empty');
  });
  it('names the right problem for other formats', () => {
    expect(check('bracket.ipt')).toBe('cad');
    expect(check('bracket.STEP')).toBe('cad');
    expect(check('scene.gltf')).toBe('gltf');
    expect(check('photo.jpg')).toBe('unsupported');
    expect(check('stl')).toBe('unsupported');
  });
  it('warns above 20 MB or 400,000 triangles', () => {
    expect(isHeavy(20_000_000, 400_000)).toBe(false);
    expect(isHeavy(20_000_001, 1)).toBe(true);
    expect(isHeavy(1, 400_001)).toBe(true);
  });
  it('rejects damaged and empty meshes', () => {
    const mesh = (format: 'stl' | 'obj', data: ArrayBuffer) => problemOf(() => readMesh(format, data));
    expect(mesh('stl', encode('hello'))).toBe('broken');
    expect(mesh('stl', buildStlCube(100).slice(0, 300).buffer)).toBe('broken');
    expect(mesh('stl', encode(`solid empty ${' '.repeat(100)} endsolid`))).toBe('empty');
    expect(mesh('obj', encode('v 0 0 0\nv 1 0 0\n'))).toBe('empty');
    expect(mesh('obj', encode('v 0 0 0\nv 1 0 0\nv x y z\nf 1 2 3\n'))).toBe('broken');
  });
  it('rejects damaged, incomplete and linked GLB files', async () => {
    const glb = await new NodeIO().writeBinary(buildCube(1, 'cube')) as Uint8Array<ArrayBuffer>;
    const read = (data: BlobPart) => readGlb(new Blob([data])).then(() => 'ok', (error: FileError) => error.problem);
    expect(await read(glb)).toBe('ok');
    expect(await read(glb.slice(0, 500))).toBe('broken');
    expect(await read('not a model')).toBe('broken');

    const withJson = async (json: object) => {
      const text = new TextEncoder().encode(JSON.stringify(json));
      const header = new Uint32Array([0x46546c67, 2, 20 + text.length, text.length, 0x4e4f534a]);
      return read(await new Blob([header, text]).arrayBuffer());
    };
    expect(await withJson({ asset: { version: '2.0' } })).toBe('empty');
    expect(await withJson({ asset: { version: '2.0' }, images: [{ uri: 'https://example.com/a.png' }] })).toBe('external-files');
  });
});
