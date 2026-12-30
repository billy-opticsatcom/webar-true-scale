/**
 * Vite plugin: turns model.html into one static page per models.json entry, at
 * /models/<id>/, so every model has its own title, description and preview image
 * when the link is shared. The other pages share one preview image.
 * Every page gets the script that sets light or dark. While developing, it also saves captured previews.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import type { Model } from '../src/core/models.ts';
import { escapeHtml } from '../src/ui/html.ts';
import { themeScript } from '../src/ui/theme.ts';

export function renderModelPage(template: string, model: Model, base: string, siteUrl: string): string {
  const image = siteUrl ? `${siteUrl}${base}models/${model.id}/og.jpg` : '';
  const values: Record<string, string> = {
    __MODEL_ID__: model.id,
    __MODEL_TITLE__: escapeHtml(model.title),
    __MODEL_DESCRIPTION__: escapeHtml(model.description),
    // Starts the large download at once, instead of after the scripts have run.
    '<!-- __MODEL_PRELOAD__ -->': `<link rel="preload" href="${base}models/${model.id}/model.glb" as="fetch" crossorigin />`,
    '<!-- __MODEL_IMAGE__ -->': image && `<meta property="og:image" content="${escapeHtml(image)}" />`,
  };
  return Object.entries(values).reduce((html, [key, value]) => html.replaceAll(key, () => value), template);
}

const readModels = async (root: string): Promise<Model[]> =>
  JSON.parse(await readFile(join(root, 'models.json'), 'utf8'));

const SHARED_IMAGE = 'models/earth-observation-satellite/og.jpg';

export function modelPages(siteUrl: string): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'model-pages',
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml(_, { path }) {
      const theme = { tag: 'script', children: themeScript, injectTo: 'head-prepend' as const };
      if (!siteUrl || path === '/model.html') return [theme];
      const content = `${siteUrl}${config.base}${SHARED_IMAGE}`;
      return [theme, { tag: 'meta', attrs: { property: 'og:image', content }, injectTo: 'head' as const }];
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = new URL(request.url ?? '/', 'http://localhost').pathname;
        try {
          const page = /^\/models\/([a-z0-9-]+)\/?$/.exec(path.replace(config.base, '/'));
          const capture = /^\/__capture\/([a-z0-9-]+)\/(poster\.webp|og\.jpg)$/.exec(path);
          const id = page?.[1] ?? capture?.[1];
          const model = id && (await readModels(config.root)).find((entry) => entry.id === id);
          if (!model) return next();

          if (capture && request.method === 'PUT') {
            const chunks: Buffer[] = [];
            for await (const chunk of request) chunks.push(chunk as Buffer);
            const folder = join(config.publicDir, 'models', model.id);
            await mkdir(folder, { recursive: true });
            await writeFile(join(folder, capture[2]!), Buffer.concat(chunks));
            response.end('saved');
          } else if (page) {
            const template = await readFile(join(config.root, 'model.html'), 'utf8');
            const html = renderModelPage(template, model, config.base, siteUrl);
            response.setHeader('Content-Type', 'text/html');
            response.end(await server.transformIndexHtml(request.url!, html));
          } else next();
        } catch (error) {
          next(error);
        }
      });
    },
    async writeBundle({ dir }) {
      const out = dir ?? config.build.outDir;
      const template = await readFile(join(out, 'model.html'), 'utf8');
      for (const model of await readModels(config.root)) {
        const folder = join(out, 'models', model.id);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, 'index.html'), renderModelPage(template, model, config.base, siteUrl));
      }
      await rm(join(out, 'model.html'));
    },
  };
}
