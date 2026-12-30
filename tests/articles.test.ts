import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { models } from '../src/core/models.ts';
import { about } from '../src/text/about.en.ts';
import { guide } from '../src/text/guide.en.ts';
import { renderBlock } from '../src/ui/article.ts';

const root = join(import.meta.dirname, '..');

describe.each([['guide', guide], ['about', about]])('%s page', (_, article) => {
  const ids = article.sections.map(({ id }) => id);
  const html = article.sections.flatMap(({ blocks }) => blocks.map(renderBlock)).join('');
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]!);

  it('has a unique id for every section', () => {
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('only links to pages and sections that exist', () => {
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      if (/^(https:\/\/|mailto:)/.test(link)) continue;
      const model = /^~\/models\/([^/]+)\/$/.exec(link)?.[1];
      const exists = link.startsWith('#')
        ? ids.includes(link.slice(1))
        : model ? models.some(({ id }) => id === model) : existsSync(join(root, link.replace('~/', ''), 'index.html'));
      expect(exists, link).toBe(true);
    }
  });
  it('gives every table row a cell for each heading', () => {
    for (const { blocks } of article.sections) {
      for (const block of blocks) {
        if (typeof block === 'object' && 'table' in block) {
          for (const row of block.table.rows) expect(row).toHaveLength(block.table.head.length);
        }
      }
    }
  });
});
