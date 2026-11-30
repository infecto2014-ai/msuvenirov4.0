import { readFile } from 'node:fs/promises';
import { imageMetadata } from 'astro/assets/utils';
import { expect, test } from 'vitest';
import { catalogEditorial } from '../catalog-editorial';
import { objectStories } from '../object-stories';

async function expectImage(path: string, width: number, height: number, format = 'webp') {
  const metadata = await imageMetadata(await readFile(path), path);
  expect(metadata, path).toMatchObject({ width, height, format });
}

test.each(Object.entries(catalogEditorial))('обложка каталога %s: широкие и мобильный кадры', async (_, { key, alt }) => {
  const base = `public/img/catalog/${key}-hero`;
  expect(alt.trim()).not.toBe('');
  await Promise.all([
    expectImage(base + '.webp', 1920, 835),
    expectImage(base + '-1280.webp', 1280, 557),
    expectImage(base + '-768.webp', 768, 334),
    expectImage(base + '-mobile.webp', 1080, 830),
  ]);
});

test.each(Object.entries(objectStories))('обложка изделия %s: обе ширины для srcset', async (kind, { heroAlt }) => {
  const base = `public/img/objects/${kind}-hero`;
  expect(heroAlt.trim()).not.toBe('');
  await Promise.all([
    expectImage(base + '-1440.webp', 1440, 960),
    expectImage(base + '-720.webp', 720, 480),
  ]);
});

test('панорамная обложка страницы футболок для обработки Astro', async () => {
  await expectImage('src/assets/tshirt/hero.png', 2061, 763, 'png');
});
