import { defineConfig } from 'vitest/config';
import { modelPages } from './scripts/model-pages.ts';

// Shared links need a full address for the preview image. Vercel provides its own.
const host = process.env.SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? '';
const siteUrl = host && !host.startsWith('http') ? `https://${host}` : host.replace(/\/$/, '');

export default defineConfig({
  // Set BASE_PATH=/ar/ (for example) to host the site under another site's folder.
  base: process.env.BASE_PATH ?? '/',
  plugins: [modelPages(siteUrl)],
  build: {
    rolldownOptions: { input: ['index.html', 'model.html', 'view/index.html', 'guide/index.html', 'about/index.html'] },
    // model-viewer and three.js are about 1 MB together, loaded after the page is readable.
    chunkSizeWarningLimit: 1200,
  },
  test: { include: ['tests/**/*.test.ts'] },
});
