import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function writeSitemap(output, origin) {
  const pages = await readdir(output, { withFileTypes: true, recursive: true });
  const urls = await Promise.all(pages.filter((page) => page.isFile() && page.name.endsWith('.html')).map(async (page) => {
    const path = join(page.parentPath, page.name);
    const head = (await readFile(path, 'utf8')).split('</head>', 1)[0];
    if (/<meta name="(?:robots|googlebot|yandex)" content="[^"]*\bnoindex\b/i.test(head)) return;

    const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const route = relative(output, path).slice(0, -'.html'.length).split(sep).join('/');
    if (canonical === `${origin}/${route === 'index' ? '' : route}`) return canonical;
  }));
  const entries = urls.filter(Boolean).sort().map((url) => `  <url><loc>${url}</loc></url>`);
  await writeFile(join(output, 'sitemap.xml'), [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n'));
}

export function sitemap(origin) {
  return {
    name: 'canonical-sitemap',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        if (process.env.PRIVACY_PREVIEW !== '1') await writeSitemap(fileURLToPath(dir), origin);
      },
    },
  };
}
