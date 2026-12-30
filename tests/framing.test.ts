import { Group } from 'three';
import { expect, it } from 'vitest';
import { guardFraming } from '../src/ui/model-viewer.ts';

/** Same order of steps as ModelScene.updateFraming in model-viewer 4.4.0. */
class Scene {
  target = new Group();
  models: Group[] = [];
  show(model: Group) {
    for (const old of this.models) old.removeFromParent();
    this.models = [model];
    this.target.add(model);
  }
  async updateFraming() {
    const { models } = this;
    for (const model of models) this.target.remove(model);
    await Promise.resolve();
    for (const model of models) this.target.add(model);
  }
}

async function shownAfterSwap(scene: Scene): Promise<string[]> {
  const [old, next] = [new Group(), new Group()];
  [old.name, next.name] = ['old', 'next'];
  scene.show(old);
  const framing = scene.updateFraming();
  scene.show(next);
  await framing;
  await scene.updateFraming();
  return scene.target.children.map(({ name }) => name);
}

it('removes a model that was replaced while it was being framed', async () => {
  expect(await shownAfterSwap(new Scene())).toEqual(['old', 'next']);
  const guarded = new Scene();
  guardFraming(guarded);
  expect(await shownAfterSwap(guarded)).toEqual(['next']);
});
