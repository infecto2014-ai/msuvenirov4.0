import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, vi } from 'vitest';
import { validateLlms } from '../../scripts/llms.mjs';
import { sitemap } from '../../scripts/sitemap.mjs';
import { site } from './site';

const home = site.url + '/';
const header = '# Мастерская\n\n> Описание\n\n## Заказ\n';
const link = '- [Начало](' + home + '): Как заказать.';
const valid = header + link + '\n';

test('путеводитель может ссылаться на часть страниц карты', () => {
  expect(() => validateLlms(valid, new Set([home, home + 'portfolio']))).not.toThrow();
});

test.each([
  ['нет названия', valid.slice(valid.indexOf('>'))],
  ['нет описания', valid.replace('> Описание', '')],
  ['пустая группа', header],
  ['второй заголовок', valid + '# Ещё\n'],
  ['дубликат ссылки', valid + link + '\n'],
  ['разметка HTML', valid.replace('Начало', '<b>Начало</b>')],
  ['пустая подпись', valid.replace('Как заказать.', '')],
  ['параметр', valid.replace(home, home + '?calc=1')],
  ['внешний сайт', valid.replace(home, 'https://example.org/')],
  ['вторая ссылка', valid.replace('Как заказать.', '[обход](https://example.org/)')],
  ['ссылка на изображение', valid.replace(home, home + 'portfolio/photo.webp')],
  ['фрагмент', valid.replace(home, home + '#faq')],
  ['непроверенная ссылка в описании', valid.replace('Описание', '[обход](https://example.org/)')],
])('ошибка с номером строки, если в llms.txt есть %s', (_, text) => {
  expect(() => validateLlms(text, new Set([home]))).toThrow(/llms\.txt:\d+/);
});

test('сборка проверяет реальные ссылки в обоих режимах и публикует только в production', async () => {
  const output = await mkdtemp(join(tmpdir(), 'llms-'));
  const build = () => sitemap(site.url).hooks['astro:build:done']({ dir: pathToFileURL(output) });
  const guide = join(output, 'llms.txt');
  const xml = join(output, 'sitemap.xml');
  try {
    const source = (await readFile('src/data/llms.txt', 'utf8')).replaceAll('\r\n', '\n');
    for (const [, url] of source.matchAll(/\]\((https:[^)]+)\)/g)) {
      const slug = new URL(url).pathname.slice(1) || 'index';
      expect(slug).toMatch(/^[a-z0-9-]+$/);
      await writeFile(join(output, slug + '.html'), '<head><link rel="canonical" href="' + url + '"></head>');
    }
    vi.stubEnv('PRIVACY_PREVIEW', '1');
    await build();
    await expect(readFile(guide)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(readFile(xml)).rejects.toMatchObject({ code: 'ENOENT' });

    const index = join(output, 'index.html');
    const original = await readFile(index, 'utf8');
    const previewOnly = original.replace('<head>', '<head><meta name="robots" content="noindex, follow" data-preview-only>');
    await writeFile(index, previewOnly);
    await build();
    expect(await readFile(index, 'utf8')).toBe(previewOnly);
    vi.stubEnv('PRIVACY_PREVIEW', '0');
    await expect(build()).rejects.toThrow(/llms\.txt:\d+/);
    vi.stubEnv('PRIVACY_PREVIEW', '1');
    await writeFile(index, original.replace('<head>', '<head><meta name="robots" content="noindex, follow">'));
    await expect(build()).rejects.toThrow(/llms\.txt:\d+/);
    vi.stubEnv('PRIVACY_PREVIEW', '0');
    await writeFile(index, original.replace(home, home + 'other'));
    await expect(build()).rejects.toThrow(/llms\.txt:\d+/);
    await rm(index);
    await expect(build()).rejects.toThrow(/llms\.txt:\d+/);

    await writeFile(index, original);
    await build();
    expect(await readFile(guide, 'utf8')).toBe(source);
    expect(await readFile(xml, 'utf8')).not.toContain('llms.txt');
  } finally {
    vi.unstubAllEnvs();
    await rm(output, { recursive: true, force: true });
  }
});
