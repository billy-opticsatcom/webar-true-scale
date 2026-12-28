import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';

/** Reads the shipped files, so a stale or wrongly scaled cube fails the test. */
describe.each([
  ['cube-1m', 1],
  ['cube-100mm', 0.1],
])('%s', async (id, edge) => {
  const path = fileURLToPath(new URL(`../public/models/${id}/model.glb`, import.meta.url));
  const root = (await new NodeIO().read(path)).getRoot();

  it(`measures ${edge} m on every side and stands on the floor`, () => {
    const { min, max } = getBounds(root.listScenes()[0]!);
    [-edge / 2, 0, -edge / 2].forEach((value, k) => expect(min[k]).toBeCloseTo(value, 6));
    [edge / 2, edge, edge / 2].forEach((value, k) => expect(max[k]).toBeCloseTo(value, 6));
  });

  it('has an iPhone USDZ of the same size', () => {
    const usdz = readFileSync(path.replace(/glb$/, 'usdz')).toString('latin1');
    expect(usdz).toContain('metersPerUnit = 1\n');
    // Only identity transforms, so the point range below is the real size.
    for (const [, matrix] of usdz.matchAll(/xformOp:transform = (.*)/g)) {
      expect(matrix).toBe('( (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1) )');
    }
    const points = [...usdz.matchAll(/point3f\[\] points = \[(.*?)\]/g)].flatMap(([, list]) =>
      [...list!.matchAll(/\(([^)]*)\)/g)].map(([, p]) => p!.split(',').map(Number)),
    );
    expect(points.length).toBeGreaterThan(0);
    const range = [0, 1, 2].map((k) => {
      const values = points.map((p) => p[k]!);
      return [Math.min(...values), Math.max(...values)] as const;
    });
    range.forEach(([low, high]) => expect(high - low).toBeCloseTo(edge, 5));
    expect(range[1]![0]).toBeCloseTo(0, 5);
  });

  it('faces outward, so no side is invisible', () => {
    for (const primitive of root.listMeshes()[0]!.listPrimitives()) {
      const position = primitive.getAttribute('POSITION')!;
      const normal = primitive.getAttribute('NORMAL')!;
      const indices = primitive.getIndices()!.getArray()!;
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => position.getElement(indices[t + k]!, []));
        const e = [0, 1, 2].map((k) => b![k]! - a![k]!);
        const f = [0, 1, 2].map((k) => c![k]! - a![k]!);
        const n = normal.getElement(indices[t]!, []);
        const cross = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
        expect(cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!).toBeGreaterThan(0);
      }
    }
  });

  it('uses no glTF extensions, for Scene Viewer', () => {
    expect(root.listExtensionsUsed()).toEqual([]);
  });
});
