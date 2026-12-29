import { describe, expect, it } from 'vitest';
import { addHeightControl, type ArRendererParts } from '../src/ui/ar-height.ts';

/** Mimics how model-viewer 4.4.0 moves a model and drops it to the floor after a touch. */
function fakeAr() {
  const box = { position: { y: 0 }, touchY: 0, updateWorldMatrix() {},
    get offsetHeight() { return this.position.y; }, set offsetHeight(y: number) { this.position.y = y; } };
  const scene = { shadow: 0, scenePivot: { position: { y: -1.2 }, scale: { x: 1 } },
    setShadowOffset(offset: number) { this.shadow = offset; } };
  const renderer = {
    isPresenting: true, xrMode: 'screen-space', isTranslating: false, placementComplete: true,
    goalPosition: { y: -1.2 }, placementBox: box,
    onSelectStart() { box.touchY = scene.scenePivot.position.y + box.position.y; },
    onSelectEnd() { renderer.goalPosition.y += box.offsetHeight; },
    updatePivotPosition() { scene.scenePivot.position.y = renderer.goalPosition.y; },
  };
  const height = addHeightControl(renderer as ArRendererParts);
  const frame = () => (renderer as unknown as ArRendererParts).updatePivotPosition(scene, 16);
  const modelY = () => scene.scenePivot.position.y;
  return { box, scene, renderer, height, frame, modelY };
}

describe('raising a model in AR', () => {
  it('moves the model and leaves the shadow and footprint on the floor', () => {
    const { box, scene, height, frame, modelY } = fakeAr();
    height.set(0.5);
    frame();
    expect(modelY()).toBeCloseTo(-0.7);
    expect(modelY() + scene.shadow).toBeCloseTo(-1.2);
    expect(modelY() + box.offsetHeight).toBeCloseTo(-1.2);
    height.set(0);
    frame();
    expect(modelY()).toBeCloseTo(-1.2);
  });
  it('stays raised after touches, which grab the model where it is seen', () => {
    const { box, renderer, height, frame, modelY } = fakeAr();
    height.set(0.5);
    for (let touch = 0; touch < 3; touch++) {
      frame();
      renderer.onSelectStart();
      expect(box.touchY).toBeCloseTo(-0.7);
      renderer.onSelectEnd();
    }
    frame();
    expect(modelY()).toBeCloseTo(-0.7);
  });
  it('keeps the height when dragged to a lower floor', () => {
    const { box, renderer, height, frame, modelY } = fakeAr();
    height.set(0.5);
    frame();
    renderer.isTranslating = true;
    box.offsetHeight = -0.8; // the floor under the finger is 30 cm lower
    renderer.onSelectEnd();
    renderer.isTranslating = false;
    frame();
    expect(modelY()).toBeCloseTo(-1.5 + 0.5);
  });
  it('starts the next session on the floor, and does nothing outside AR', () => {
    const { renderer, height, frame, modelY } = fakeAr();
    height.set(0.5);
    height.reset();
    renderer.goalPosition.y = -1;
    frame();
    renderer.onSelectEnd();
    renderer.isPresenting = false;
    height.set(1);
    expect(renderer.goalPosition.y).toBeCloseTo(-1);
    expect(modelY()).toBeCloseTo(-1);
  });
});
