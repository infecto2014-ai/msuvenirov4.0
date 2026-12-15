import { expect, test } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { STICKERS, stickerURL, loadSticker } from '../public/editor-module/src/elements/stickers.js';
import { projectToBlob, projectFromFile } from '../public/editor-module/src/core/storage.js';
import { areaSVG } from '../public/editor-module/src/export/export.js';

test('72 unique transparent drawings with small previews and local print files',async()=>{
  expect(new Set(STICKERS.map(x=>x.id)).size).toBe(72);
  expect(STICKERS.filter(x=>x.categories.includes('Мемы'))).toHaveLength(24);
  expect(STICKERS.filter(x=>x.categories.includes('Смайлики'))).toHaveLength(48);
  const sources = await readFile('docs/editor-sticker-sources.md','utf8');
  const drawings = new Set();
  for (const s of STICKERS) {
    expect(sources).toContain(s.id);
    for(const preview of [true,false]){
      const file = fileURLToPath(stickerURL(s.id,preview));
      const info = await sharp(file).metadata();
      expect(info.hasAlpha).toBe(true);
      expect(Math.max(info.width,info.height)).toBe(preview ? 192 : 2400);
      if(preview) drawings.add((await readFile(file)).toString('base64'));
    }
  }
  expect(drawings.size).toBe(72);
  await expect(loadSticker('../bad')).rejects.toThrow();
});

test('retired sticker survives portable project and print without external requests',async()=>{
  const area={id:'a',w:100,h:100,x:0,y:0};
  const product={id:'p',title:'Тест',sides:[{id:'s',areas:[area]}]};
  const src='data:image/webp;base64,'+(await readFile(fileURLToPath(stickerURL(STICKERS[0].id,true)))).toString('base64');
  const doc = await projectFromFile(projectToBlob({productId:'p',backgrounds:{}, assets:{art:{src,w:192,h:192}},
    elements:[{type:'image',id:'e',asset:'art',stickerId:'retired',side:'s',area:'a',x:50,y:50,w:20,h:20}]}));
  const svg=await areaSVG(doc,product,'s','a');
  expect(svg).toContain(src);
  expect(svg).not.toContain('assets/stickers');
});

test('sticker bookmarks do not collide with shape IDs',async()=>{
  const {SHAPE_ITEMS} = await import('../public/editor-module/src/elements/library.js');
  const {STICKER_ITEMS} = await import('../public/editor-module/src/elements/stickers.js');
  const items = [...SHAPE_ITEMS, ...STICKER_ITEMS];
  expect(new Set(items.map(item => item.id)).size).toBe(items.length);
});
