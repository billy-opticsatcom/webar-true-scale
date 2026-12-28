/**
 * Loads model-viewer, with a guard for a bug in 4.4.0: changing `scale` or
 * `orientation` while AR is closed runs code meant for an open AR session and
 * throws. Check whether the guard is still needed when upgrading.
 */
export async function loadModelViewer(): Promise<void> {
  const [, { Renderer }] = await Promise.all([
    import('@google/model-viewer'),
    import('@google/model-viewer/lib/three-components/Renderer.js'),
  ]);
  const { arRenderer } = Renderer.singleton;
  // Null when the browser has no WebGL.
  if (!arRenderer) return;
  const inner = arRenderer as unknown as { onUpdateScene: () => void; isPresenting: boolean };
  const original = inner.onUpdateScene;
  inner.onUpdateScene = () => {
    if (inner.isPresenting) original();
  };
}
