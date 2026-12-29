/**
 * Lets people raise a model in WebXR to look underneath. model-viewer 4.4.0 has no
 * setting for this, so this extends its AR renderer. Check it again when upgrading.
 *
 * The model moves up; its shadow and footprint stay on the floor.
 */

/** The parts of model-viewer's ARRenderer used here. */
export interface ArRendererParts {
  isPresenting: boolean;
  xrMode: string | null;
  isTranslating: boolean;
  placementComplete: boolean;
  goalPosition: { y: number };
  placementBox: {
    offsetHeight: number;
    position: { y: number };
    updateWorldMatrix(parents: boolean, children: boolean): void;
  } | null;
  onSelectStart: (event: unknown) => void;
  onSelectEnd: (event: unknown) => void;
  updatePivotPosition(scene: SceneParts, delta: number): unknown;
}

interface SceneParts {
  scenePivot: { position: { y: number }; scale: { x: number } };
  setShadowOffset(offset: number): void;
}

export interface ArHeight {
  /** Metres above the floor. */
  set(height: number): void;
  /** Call when AR starts or ends: each session begins on the floor. */
  reset(): void;
}

export function addHeightControl(renderer: ArRendererParts): ArHeight {
  let height = 0;
  const { onSelectStart, onSelectEnd } = renderer;
  const updatePivotPosition = renderer.updatePivotPosition.bind(renderer);

  // Moves the model towards its goal, then puts the shadow and footprint back on the floor.
  renderer.updatePivotPosition = (scene, delta) => {
    const source = updatePivotPosition(scene, delta);
    const box = renderer.placementBox;
    if (height > 0 && box && renderer.placementComplete && !renderer.isTranslating) {
      const { position, scale } = scene.scenePivot;
      const offset = renderer.goalPosition.y - height - position.y;
      box.offsetHeight = offset / scale.x;
      scene.setShadowOffset(offset);
    }
    return source;
  };

  // The touch area follows the raised model, so people can drag what they see.
  renderer.onSelectStart = (event) => {
    const box = renderer.placementBox;
    if (height === 0 || !box) return onSelectStart(event);
    const onFloor = box.position.y;
    box.offsetHeight = 0;
    box.updateWorldMatrix(true, true);
    onSelectStart(event);
    box.position.y = onFloor;
    box.updateWorldMatrix(true, true);
  };

  // model-viewer drops the model to the floor after a touch; lift it back up.
  renderer.onSelectEnd = (event) => {
    onSelectEnd(event);
    renderer.goalPosition.y += height;
  };

  return {
    set(next) {
      if (!renderer.isPresenting || renderer.xrMode !== 'screen-space') return;
      renderer.goalPosition.y += next - height;
      height = next;
    },
    reset() {
      height = 0;
    },
  };
}
