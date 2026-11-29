import { defineConfig } from 'astro/config';
import { privacyRelease } from './scripts/privacy-release.mjs';
import preact from '@astrojs/preact';

// Static site: every page is a ready HTML file (/price -> price.html),
// served by nginx with `try_files $uri $uri.html`.
export default defineConfig({
  site: 'https://msuvenirov.ru',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'auto' },
  outDir: process.env.PRIVACY_PREVIEW === '1' ? './preview-dist' : './dist',
  integrations: [preact(), privacyRelease()],
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
