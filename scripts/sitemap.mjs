import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function writeSitemap(output, origin) {
  const pages = await readdir(output, { withFileTypes: true, recursive: true });
  const urls = await Promise.all(pages.filter((page) => page.isFile() && page.name.endsWith('.html')).map(async (page) => {
    const path = join(page.parentPath, page.name);
    const html = await readFile(path, 'utf8');
    const head = html.split('</head>', 1)[0];
    if (/<meta name="(?:robots|googlebot|yandex)" content="[^"]*\bnoindex\b/i.test(head)) return;

    const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const route = relative(output, path).slice(0, -'.html'.length).split(sep).join('/');
    if (canonical === `${origin}/${route === 'index' ? '' : route}`) {
      const images = route === 'portfolio' ? [...html.matchAll(/<a\b[^>]*href="(\/portfolio\/[^"<>]+\.webp)"[^>]*data-pf-photo\b/g)].map(match => `${origin}${match[1]}`) : [];
      const cover = head.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
      if (cover?.startsWith(origin + '/') && html.includes(` src="${cover.slice(origin.length)}"`)) {
        images.unshift(cover);
      }
      return { canonical, images: [...new Set(images)] };
    }
  }));
  const entries = urls.filter(Boolean).sort((a, b) => a.canonical.localeCompare(b.canonical)).map(({ canonical, images }) =>
    `  <url><loc>${canonical}</loc>${images.map(image => `<image:image><image:loc>${image}</image:loc></image:image>`).join('')}</url>`);
  await writeFile(join(output, 'sitemap.xml'), [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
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
