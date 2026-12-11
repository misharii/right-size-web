// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

// Pages are prerendered to static HTML; only /api/* runs on the server.
export default defineConfig({
  output: 'static',
  adapter: node({ mode: 'standalone' }),
  site: process.env.SITE_URL || 'http://localhost:4321',
  compressHTML: true,
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  security: { checkOrigin: true },
});
