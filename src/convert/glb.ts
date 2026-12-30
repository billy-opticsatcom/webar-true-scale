/**
 * Every opened file becomes a GLB held in memory. The unit conversion and rotation go
 * into one parent node, so changing them rewrites a few bytes and leaves the shape,
 * materials and textures exactly as they were.
 */
import { FileError } from '../core/file-check.ts';
import type { Quaternion } from '../core/orientation.ts';

interface GltfNode {
  mesh?: number;
  children?: number[];
  rotation?: number[];
  scale?: number[];
  name?: string;
}

export interface Gltf {
  asset: { version: string; generator?: string };
  scene?: number;
  scenes?: { nodes?: number[]; [key: string]: unknown }[];
  nodes?: GltfNode[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[] }[];
  accessors?: { count: number; [key: string]: unknown }[];
  buffers?: { byteLength: number; uri?: string }[];
  images?: { uri?: string }[];
  [key: string]: unknown;
}

export interface GlbSource {
  json: Gltf;
  /** Everything after the JSON part, untouched. */
  binary: BlobPart[];
  triangles: number;
}

export interface MeshData {
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
}

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

function words(...values: number[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, i) => view.setUint32(i * 4, value, true));
  return view.buffer;
}

/** Triangles on screen: a mesh used by several nodes counts each time. */
export function countTriangles({ nodes = [], meshes = [], accessors = [], scenes = [], scene = 0 }: Gltf): number {
  let total = 0;
  const pending = [...(scenes[scene]?.nodes ?? [])];
  const seen = new Set<number>();
  while (pending.length > 0) {
    const index = pending.pop()!;
    if (seen.has(index)) continue;
    seen.add(index);
    const node = nodes[index];
    pending.push(...(node?.children ?? []));
    for (const { attributes, indices, mode = 4 } of meshes[node?.mesh ?? -1]?.primitives ?? []) {
      const corners = accessors[indices ?? attributes.POSITION ?? -1]?.count ?? 0;
      if (mode === 4) total += Math.floor(corners / 3);
      else if (mode > 4) total += Math.max(0, corners - 2);
    }
  }
  return total;
}

export async function readGlb(file: Blob): Promise<GlbSource> {
  const header = new DataView(await file.slice(0, 20).arrayBuffer());
  if (
    header.byteLength < 20 ||
    header.getUint32(0, true) !== MAGIC ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) > file.size ||
    header.getUint32(16, true) !== JSON_CHUNK
  ) {
    throw new FileError('broken');
  }
  const total = header.getUint32(8, true);
  const jsonEnd = 20 + header.getUint32(12, true);

  let json: Gltf;
  try {
    json = JSON.parse(await file.slice(20, jsonEnd).text());
  } catch (cause) {
    throw new FileError('broken', { cause });
  }
  // Also a privacy rule: opening a file must never fetch something from the internet.
  const isLinked = ({ uri }: { uri?: string }) => uri !== undefined && !uri.startsWith('data:');
  if (json.buffers?.some(isLinked) || json.images?.some(isLinked)) throw new FileError('external-files');

  const triangles = countTriangles(json);
  if (triangles === 0) throw new FileError('empty');
  return { json, binary: [file.slice(jsonEnd, total)], triangles };
}

export function meshToGlb({ positions, normals }: MeshData): GlbSource {
  const count = positions.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const value = positions[i]!;
    if (value < min[i % 3]!) min[i % 3] = value;
    if (value > max[i % 3]!) max[i % 3] = value;
  }
  const bytes = positions.byteLength;
  const vertices = { componentType: 5126, count, type: 'VEC3' };
  return {
    json: {
      asset: { version: '2.0', generator: 'True Scale' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 } as never] }],
      materials: [
        {
          pbrMetallicRoughness: { baseColorFactor: [0.42, 0.46, 0.48, 1], metallicFactor: 0, roughnessFactor: 0.55 },
          // Shows surfaces that a careless export left facing the wrong way.
          doubleSided: true,
        },
      ],
      accessors: [
        { bufferView: 0, ...vertices, min, max },
        { bufferView: 1, ...vertices },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: bytes },
        { buffer: 0, byteOffset: bytes, byteLength: bytes },
      ],
      buffers: [{ byteLength: bytes * 2 }],
    },
    binary: [words(bytes * 2, BIN_CHUNK), positions, normals],
    triangles: count / 3,
  };
}

/** Writes the GLB with its unit conversion (metres per file unit) and rotation. */
export function buildGlb(source: GlbSource, metersPerUnit: number, rotation: Quaternion): Blob {
  const { json, binary } = source;
  const nodes = json.nodes ?? [];
  const scene = json.scenes?.[json.scene ?? 0];
  const root: GltfNode = {
    name: 'true-scale',
    children: scene?.nodes ?? [],
    rotation,
    scale: [metersPerUnit, metersPerUnit, metersPerUnit],
  };
  const text = new TextEncoder().encode(
    JSON.stringify({ ...json, scene: 0, scenes: [{ ...scene, nodes: [nodes.length] }], nodes: [...nodes, root] }),
  );
  const padding = new Uint8Array((4 - (text.length % 4)) % 4).fill(0x20);
  const jsonLength = text.length + padding.length;
  const body = new Blob(binary);
  return new Blob(
    [words(MAGIC, 2, 20 + jsonLength + body.size, jsonLength, JSON_CHUNK), text, padding, body],
    { type: 'model/gltf-binary' },
  );
}
