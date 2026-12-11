import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
import { buildEditor } from './editor-bundle.mjs';

test('a bundled lazy product resolves artwork relative to the deployed editor', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'editor-bundle-'));
  try {
    const output = join(temp, 'project-preview', 'editor-module', 'src');
    await buildEditor(output);
    const files = await readdir(output);
    expect(files).toContain('main.js');
    const tshirt = files.find(file => /^tshirt-.+\.js$/.test(file));
    expect(tshirt).toBeTruthy();
    const { default: product } = createRequire(import.meta.url)(join(output, tshirt));
    const expected = pathToFileURL(join(output, '../assets/products/tshirt-front.webp')).href;
    expect(product.sides[0].mockup({ color: '#ffffff' }).under).toContain(expected);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
