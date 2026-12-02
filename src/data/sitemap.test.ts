import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { writeSitemap } from '../../scripts/sitemap.mjs';

test('карта изображений включает полные фото портфолио и исключает noindex', async () => {
  const output = await mkdtemp(join(tmpdir(), 'portfolio-sitemap-'));
  try {
    await writeFile(join(output, 'portfolio.html'), '<head><link rel="canonical" href="https://example.com/portfolio"></head><a class="pf-photo" href="/portfolio/hoodie.webp" data-pf-photo><img src="/portfolio/scroll/hoodie.webp"></a>');
    await writeFile(join(output, 'private.html'), '<head><meta name="robots" content="noindex, follow"><link rel="canonical" href="https://example.com/private"></head>');
    await writeFile(join(output, 'vizitki.html'), '<head><link rel="canonical" href="https://example.com/vizitki"><meta property="og:image" content="https://example.com/img/cards.webp"></head><img src="/img/cards.webp" alt="Визитки">');
    await writeSitemap(output, 'https://example.com');
    const xml = await readFile(join(output, 'sitemap.xml'), 'utf8');
    expect(xml).toContain('<image:loc>https://example.com/portfolio/hoodie.webp</image:loc>');
    expect(xml).not.toContain('/scroll/');
    expect(xml).not.toContain('/private');
    expect(xml).toContain('<image:loc>https://example.com/img/cards.webp</image:loc>');
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
