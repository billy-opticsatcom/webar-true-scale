import { BufferGeometry, Mesh } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { FileError } from '../core/file-check.ts';
import type { MeshData } from './glb.ts';

/** Reads the triangles of an STL or OBJ file, in the file's own unit and axes. */
export function readMesh(format: 'stl' | 'obj', data: ArrayBuffer): MeshData {
  let mesh: MeshData;
  try {
    mesh = format === 'stl' ? readStl(data) : readObj(data);
  } catch (cause) {
    throw new FileError('broken', { cause });
  }
  if (mesh.positions.length < 9) throw new FileError('empty');
  if (mesh.positions.length % 9 !== 0 || !mesh.positions.every(Number.isFinite)) throw new FileError('broken');
  return mesh;
}

const arrayOf = (geometry: BufferGeometry, name: string) =>
  geometry.getAttribute(name).array as Float32Array<ArrayBuffer>;

function readStl(data: ArrayBuffer): MeshData {
  const geometry = new STLLoader().parse(data);
  if (insideOut(arrayOf(geometry, 'position'))) flip(arrayOf(geometry, 'position'));
  // The normals stored in STL files are often missing or wrong, so work them out again.
  geometry.deleteAttribute('normal');
  geometry.computeVertexNormals();
  return { positions: arrayOf(geometry, 'position'), normals: arrayOf(geometry, 'normal') };
}

/** iPhones hide the back of each surface, so an inside-out shape would look hollow. */
function insideOut(p: Float32Array): boolean {
  let volume = 0;
  // Measured from the first corner, which keeps the numbers small.
  const [ox, oy, oz] = [p[0]!, p[1]!, p[2]!];
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [p[i]! - ox, p[i + 1]! - oy, p[i + 2]! - oz];
    const [bx, by, bz] = [p[i + 3]! - ox, p[i + 4]! - oy, p[i + 5]! - oz];
    const [cx, cy, cz] = [p[i + 6]! - ox, p[i + 7]! - oy, p[i + 8]! - oz];
    volume += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return volume < 0;
}

function flip(p: Float32Array): void {
  for (let i = 0; i < p.length; i += 9) {
    for (let k = 3; k < 6; k++) [p[i + k], p[i + k + 3]] = [p[i + k + 3]!, p[i + k]!];
  }
}

/** Joins all parts into one shape. Colours live in a separate .mtl file, so they are not available. */
function readObj(data: ArrayBuffer): MeshData {
  const parts: BufferGeometry[] = [];
  new OBJLoader().parse(new TextDecoder().decode(data)).traverse((child) => {
    if (child instanceof Mesh) parts.push(child.geometry as BufferGeometry);
  });
  const length = parts.reduce((sum, part) => sum + arrayOf(part, 'position').length, 0);
  const positions = new Float32Array(length);
  const normals = new Float32Array(length);
  let offset = 0;
  for (const part of parts) {
    if (!part.hasAttribute('normal')) part.computeVertexNormals();
    positions.set(arrayOf(part, 'position'), offset);
    normals.set(arrayOf(part, 'normal'), offset);
    offset += arrayOf(part, 'position').length;
    part.dispose();
  }
  return { positions, normals };
}
