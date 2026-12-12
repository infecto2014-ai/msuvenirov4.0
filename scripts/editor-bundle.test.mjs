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

test('sticker URLs stay under the deployed base in ESM builds',async()=>{
  const { build } = await import('esbuild');
  const temp = await mkdtemp(join(tmpdir(), 'editor-art-'));
  try {
    const outfile = join(temp,'preview','editor-module','src','stickers.mjs');
    await build({entryPoints:['public/editor-module/src/elements/stickers.js'],bundle:true,format:'esm',outfile});
    const {stickerURL} = createRequire(import.meta.url)(outfile);
    for(const dir of ['thumb','print']) expect(stickerURL('hood',dir==='thumb')).toBe(
      pathToFileURL(join(temp,'preview','editor-module','assets','stickers',dir,'hood.webp')).href);
  } finally {
    await rm(temp,{recursive:true,force:true});
  }
});
