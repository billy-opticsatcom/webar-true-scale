import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Set BASE_PATH=/ar/ (for example) to host the site under another site's folder.
  base: process.env.BASE_PATH ?? '/',
  build: {
    // model-viewer and three.js are about 1 MB together, loaded after the page is readable.
    chunkSizeWarningLimit: 1200,
  },
  test: { include: ['tests/**/*.test.ts'] },
});
