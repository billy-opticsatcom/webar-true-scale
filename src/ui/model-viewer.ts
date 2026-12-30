import type { ArCapture, CaptureEvents, CaptureRendererParts } from './ar-capture.ts';
import { addHeightControl, type ArHeight, type ArRendererParts } from './ar-height.ts';

interface ModelSceneParts {
  models: { removeFromParent(): void }[];
  updateFraming(): Promise<void>;
}

/**
 * Fixes a bug in 4.4.0: framing takes the model out of the scene, waits, then puts
 * it back. If another model was loaded during the wait, the old one stayed visible.
 */
export function guardFraming(scene: ModelSceneParts): void {
  const updateFraming = scene.updateFraming;
  scene.updateFraming = async function (this: ModelSceneParts) {
    const framed = [...this.models];
    await updateFraming.call(this);
    for (const model of framed) if (!this.models.includes(model)) model.removeFromParent();
  };
}

/**
 * Loads model-viewer, with guards for two bugs in 4.4.0: the one above, and changing
 * `scale` or `orientation` while AR is closed, which runs code meant for an open AR
 * session and throws. Check whether both are still needed when upgrading.
 *
 * Returns the extra WebXR controls, or null when the browser has no WebGL.
 */
export async function loadModelViewer(
  captureEvents: CaptureEvents,
): Promise<{ height: ArHeight; capture: ArCapture } | null> {
  const [, { Renderer }, { ModelScene }, { addCapture }] = await Promise.all([
    import('@google/model-viewer'),
    import('@google/model-viewer/lib/three-components/Renderer.js'),
    import('@google/model-viewer/lib/three-components/ModelScene.js'),
    import('./ar-capture.ts'),
  ]);
  guardFraming(ModelScene.prototype as unknown as ModelSceneParts);
  const { arRenderer } = Renderer.singleton;
  if (!arRenderer) return null;
  const inner = arRenderer as unknown as { onUpdateScene: () => void; isPresenting: boolean };
  const original = inner.onUpdateScene;
  inner.onUpdateScene = () => {
    if (inner.isPresenting) original();
  };
  return {
    height: addHeightControl(arRenderer as unknown as ArRendererParts),
    capture: addCapture(arRenderer as unknown as CaptureRendererParts, captureEvents),
  };
}
