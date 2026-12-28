import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * A ready-made iPhone file for models shown at 1:1. The size lock failed in a phone
 * test with a USDZ generated in the page, a path with a history of iOS bugs
 * (WebKit 226265). Under test. Textures need a browser canvas, so this Node
 * version only handles models without them.
 */
export async function toUsdz(glb: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const { scene } = await new GLTFLoader().parseAsync(glb.slice().buffer, '');
  scene.updateMatrixWorld(true);
  return new USDZExporter().parseAsync(scene);
}
