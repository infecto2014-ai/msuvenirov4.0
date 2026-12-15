import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { privacyRelease } from './scripts/privacy-release.mjs';
import { editorBundle } from './scripts/editor-bundle.mjs';
import { cardImages } from './scripts/card-images.mjs';
import { sitemap } from './scripts/sitemap.mjs';
import { layoutUnits } from './scripts/layout-units.mjs';
import preact from '@astrojs/preact';

const site = 'https://msuvenirov.ru';

// Static site: every page is a ready HTML file (/portfolio -> portfolio.html),
// served by nginx with `try_files $uri $uri.html`.
export default defineConfig({
  site,
  output: 'static',
  vite: { css: { postcss: { plugins: [layoutUnits()] } } },
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'auto' },
  outDir: process.env.PRIVACY_PREVIEW === '1' ? './preview-dist' : './dist',
  integrations: [
    preact(), editorBundle(), privacyRelease(), cardImages(), sitemap(site),
    {
      name: 'workshop-order-intent',
      hooks: {
        'astro:config:setup': ({ addClientDirective }) => {
          addClientDirective({
            name: 'order',
            entrypoint: fileURLToPath(new URL('./src/scripts/order-intent.ts', import.meta.url)).replaceAll('\\', '/'),
          });
        },
      },
    },
  ],
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
