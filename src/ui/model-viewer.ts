import { addHeightControl, type ArHeight, type ArRendererParts } from './ar-height.ts';

/**
 * Loads model-viewer, with a guard for a bug in 4.4.0: changing `scale` or
 * `orientation` while AR is closed runs code meant for an open AR session and
 * throws. Check whether the guard is still needed when upgrading.
 *
 * Returns the height control for WebXR, or null when the browser has no WebGL.
 */
export async function loadModelViewer(): Promise<ArHeight | null> {
  const [, { Renderer }] = await Promise.all([
    import('@google/model-viewer'),
    import('@google/model-viewer/lib/three-components/Renderer.js'),
  ]);
  const { arRenderer } = Renderer.singleton;
  if (!arRenderer) return null;
  const inner = arRenderer as unknown as { onUpdateScene: () => void; isPresenting: boolean };
  const original = inner.onUpdateScene;
  inner.onUpdateScene = () => {
    if (inner.isPresenting) original();
  };
  return addHeightControl(arRenderer as unknown as ArRendererParts);
}
