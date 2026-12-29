import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkModel } from '../scripts/check-models.ts';
import { renderModelPage } from '../scripts/model-pages.ts';
import { models, type Model } from '../src/core/models.ts';

const example: Model = { ...models[0]!, id: 'x', title: 'A "quoted" <b>', description: '$& cost' };

describe('model pages', () => {
  const template = '<title>__MODEL_TITLE__</title>__MODEL_DESCRIPTION__|__MODEL_ID__|<!-- __MODEL_IMAGE__ -->';
  it('escapes text and keeps special characters literal', () => {
    const html = renderModelPage(template, example, '/', '');
    expect(html).toContain('<title>A &#34;quoted&#34; &#60;b&#62;</title>$&#38; cost|x|');
    expect(html).not.toContain('og:image');
  });
  it('starts downloading the model with the page', () => {
    expect(renderModelPage('<!-- __MODEL_PRELOAD__ -->', example, '/ar/', '')).toContain('href="/ar/models/x/model.glb" as="fetch"');
  });
  it('gives shared links a full image address, including a base path', () => {
    expect(renderModelPage(template, example, '/ar/', 'https://a.test')).toContain('content="https://a.test/ar/models/x/og.jpg"');
  });
});

describe('check:models', () => {
  const folder = (id: string) => join(import.meta.dirname, '../public/models', id);
  it('fails when models.json states the wrong size', async () => {
    const cube = models.find(({ id }) => id === 'cube-1m')!;
    const wrong = { ...cube, dimensions: { ...cube.dimensions, width: 1.05 } };
    expect((await checkModel(wrong, folder('cube-1m'))).errors.join()).toContain('width is 1.000 m');
  });
  it('fails on missing and broken files instead of crashing', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'models-'));
    expect((await checkModel(example, empty)).errors).toContain('model.glb is missing');
    writeFileSync(join(empty, 'model.glb'), 'this is not a model file');
    expect((await checkModel(example, empty)).errors.join()).toContain('broken GLB');
  });
});
