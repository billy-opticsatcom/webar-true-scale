/** npm run check:models. Reports every gallery model and fails if one would break. */
import { access, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getBounds, NodeIO, type Primitive } from '@gltf-transform/core';
import type { Model } from '../src/core/models.ts';

const MB = 1024 * 1024;
const LIMITS = { warnMb: 10, failMb: 15, triangles: 100_000, materials: 10, texture: 2048 };
const COMPRESSION = new Set([
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'KHR_meshopt_compression',
  'KHR_texture_basisu',
]);
const SCENE_VIEWER_READS = new Set(['KHR_materials_unlit', 'KHR_texture_transform']);

export interface Report {
  id: string;
  summary: string;
  errors: string[];
  warnings: string[];
}

const exists = (path: string) => access(path).then(() => true, () => false);

/** Reads only the JSON part of a GLB, so unsupported extensions are reported, not dropped. */
function readExtensions(glb: Buffer): string[] {
  if (glb.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB file');
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  return json.extensionsUsed ?? [];
}

const trianglesIn = (primitive: Primitive) =>
  (primitive.getIndices() ?? primitive.getAttribute('POSITION')!).getCount() / 3;

export async function checkModel(model: Model, folder: string): Promise<Report> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const report = (summary: string): Report => ({ id: model.id, summary, errors, warnings });

  for (const key of ['title', 'description', 'alt', 'tool'] as const) {
    if (!model[key]?.trim()) errors.push(`"${key}" is missing in models.json`);
  }
  if (!(model.defaultScale > 0)) errors.push('"defaultScale" must be above 0');
  for (const file of ['poster.webp', 'og.jpg', ...(model.usdz ? ['model.usdz'] : [])]) {
    if (!(await exists(`${folder}/${file}`))) errors.push(`${file} is missing`);
  }

  const path = `${folder}/model.glb`;
  if (!(await exists(path))) {
    errors.push('model.glb is missing');
    return report('no file');
  }
  const mb = (await stat(path)).size / MB;
  if (mb > LIMITS.failMb) errors.push(`${mb.toFixed(1)} MB is over Scene Viewer's ${LIMITS.failMb} MB limit`);
  else if (mb > LIMITS.warnMb) warnings.push(`${mb.toFixed(1)} MB is over the ${LIMITS.warnMb} MB target`);

  let extensions: string[];
  let root;
  try {
    const glb = await readFile(path);
    extensions = readExtensions(glb);
    const compressed = extensions.filter((name) => COMPRESSION.has(name));
    if (compressed.length > 0) {
      errors.push(`compression is not allowed in AR files: ${compressed.join(', ')}`);
      return report(`${mb.toFixed(1)} MB`);
    }
    root = (await new NodeIO().setLogger({ debug() {}, info() {}, warn() {}, error() {} }).readBinary(new Uint8Array(glb))).getRoot();
  } catch (error) {
    errors.push(`broken GLB: ${(error as Error).message}`);
    return report(`${mb.toFixed(1)} MB`);
  }
  const ignored = extensions.filter((name) => !SCENE_VIEWER_READS.has(name));
  if (ignored.length > 0) warnings.push(`Scene Viewer ignores: ${ignored.join(', ')}`);

  const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
  const triangles = Math.round(primitives.reduce((sum, primitive) => sum + trianglesIn(primitive), 0));
  if (triangles > LIMITS.triangles) warnings.push(`${triangles} triangles is over the ${LIMITS.triangles} target`);
  if (primitives.some((p) => p.getAttribute('COLOR_0'))) errors.push('vertex colors are not supported by Scene Viewer');
  if (primitives.some((p) => p.listTargets().length > 0)) errors.push('morph targets are not supported by Scene Viewer');
  const materials = root.listMaterials().length;
  if (materials > LIMITS.materials) warnings.push(`${materials} materials is over Google's advice of ${LIMITS.materials}`);
  for (const texture of root.listTextures()) {
    const size = texture.getSize();
    if (!size) errors.push(`texture "${texture.getName()}" cannot be read`);
    else if (Math.max(...size) > LIMITS.texture) errors.push(`texture "${texture.getName()}" is ${size.join(' × ')} px, limit ${LIMITS.texture}`);
  }

  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene) {
    errors.push('the GLB has no scene');
    return report(`${mb.toFixed(1)} MB`);
  }
  const { min, max } = getBounds(scene);
  const size = [0, 1, 2].map((k) => max[k]! - min[k]!);
  const { width, height, depth } = model.dimensions;
  [width, height, depth].forEach((listed, k) => {
    if (!(Math.abs(size[k]! - listed) <= Math.max(0.01 * listed, 0.0005))) {
      errors.push(`${['width', 'height', 'depth'][k]} is ${size[k]!.toFixed(3)} m, but models.json says ${listed} m`);
    }
  });
  if (Math.abs(min[1]!) > 0.001) warnings.push(`the base is ${min[1]!.toFixed(3)} m from the floor; run prepare:model`);

  return report(
    `${size.map((value) => value.toFixed(3)).join(' × ')} m, ${triangles} triangles, ${materials} materials, ` +
      `${mb.toFixed(2)} MB, extensions: ${extensions.join(', ') || 'none'}`,
  );
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const models: Model[] = JSON.parse(await readFile(`${root}/models.json`, 'utf8'));
  const reports = await Promise.all(models.map((model) => checkModel(model, `${root}/public/models/${model.id}`)));
  const ids = models.map(({ id }) => id);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  for (const { id, summary, errors, warnings } of reports) {
    console.log(`${errors.length > 0 ? 'FAIL' : 'ok  '} ${id}: ${summary}`);
    for (const warning of warnings) console.log(`       warning: ${warning}`);
    for (const error of errors) console.log(`       error: ${error}`);
  }
  if (duplicates.length > 0) console.log(`FAIL duplicate ids: ${duplicates.join(', ')}`);
  if (duplicates.length > 0 || reports.some(({ errors }) => errors.length > 0)) process.exitCode = 1;
}
