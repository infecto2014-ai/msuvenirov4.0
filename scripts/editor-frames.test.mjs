import { expect, test } from 'vitest';
import { MASKS } from '../public/editor-module/src/elements/library.js';
import { createImage, imageMarkup } from '../public/editor-module/src/elements/image.js';
import { projectToBlob, projectFromFile } from '../public/editor-module/src/core/storage.js';

test('photo frames retain the crop and asset, round-trip and reject untrusted decoration',async()=>{
  expect(MASKS).toHaveLength(28);
  expect(MASKS.slice(0,10).map(m=>m.kind)).toEqual(['ellipse','rounded','heart','star','polygon','arch','blob','diamond','drop','shield']);
  const {FRAMES,framePatch} = await import('../public/editor-module/src/elements/photo-frames.js');
  expect(new Set(FRAMES.map(f=>f.id)).size).toBe(36);
  const a = {src:'data:image/png;base64,AAAA',w:300,h:200};
  const assets = {a};
  const photo = {...createImage('a',a,a),side:'front',area:'main',rotation:32,filter:'mono',crop:{x:10,y:15,w:240,h:160}};
  const open = e=>projectFromFile(projectToBlob({productId:'mug',elements:[e],assets}));
  for (const f of FRAMES) {
    const e = {...photo,...framePatch(f)};
    expect((await open(e)).elements[0]).toMatchObject({rotation:32,crop:photo.crop,filter:'mono',asset:'a'});
    for (const [w,h] of [[40,100],[100,40]]) {
      const svg = imageMarkup({...e,w,h},assets);
      expect(svg).toContain('clipPath');
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    }
  }
  expect(framePatch(null)).toMatchObject({mask:null,border:null,frameId:null});
  await expect(open({...photo,frameId:'unknown'})).rejects.toThrow();
});

test('photo decorations cannot paint outside their printable window', async()=>{
  const {FRAMES,framePatch} = await import('../public/editor-module/src/elements/photo-frames.js');
  const a = {src:'data:image/png;base64,AAAA',w:300,h:200};
  for (const f of FRAMES.filter(x=>x.frameId)) {
    const e = {...createImage('a',a,a),...framePatch(f)};
    expect(imageMarkup(e,{a})).toContain('<g clip-path="url(#kzm-'+e.id+')"><g transform="translate(');
  }
});
