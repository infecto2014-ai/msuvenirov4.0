import { expect, test } from 'vitest';
import { createText, textMarkup } from '../public/editor-module/src/elements/text.js';
import { FONTS, FONT_ITEMS, FONT_CATS } from '../public/editor-module/src/fonts/fonts.js';
import { findItems } from '../public/editor-module/src/ui/library-search.js';

const area = { w:300, h:400 };
test('one default and categorized Russian type search', () => {
  expect(createText(area)).toMatchObject({text:'Ваш текст', weight:400, size:18});
  expect(FONT_CATS).toHaveLength(8);
  expect(FONT_ITEMS).toHaveLength(67);
  expect(FONT_ITEMS.map(f=>f.id).sort()).toEqual(FONTS.map(f=>f.family).sort());
  expect(FONT_ITEMS.every(f=>f.categories.length)).toBe(true);
  expect(findItems(FONT_ITEMS,{query:'манроп',bold:true})[0].id).toBe('Manrope');
  expect(findItems(FONT_ITEMS,{query:'Lobster',bold:true})).toHaveLength(0);
});

test('all recipes scale to existing size and remove stale effects without changing content', async () => {
  const { TEXT_STYLES, stylePatch } = await import('../public/editor-module/src/elements/text-styles.js');
  const original = {...createText(area), text:'Ёж и Jazz\n2026', rotation:20, align:'right', curve:50};
  expect(new Set(TEXT_STYLES.map(s=>s.id)).size).toBe(36);
  expect(new Set(TEXT_STYLES.map(s=>s.categories[0])).size).toBe(6);
  for(const s of TEXT_STYLES) {
    const patch = stylePatch(s, original, true);
    const font = FONT_ITEMS.find(f=>f.id===patch.font);
    expect(font).toBeDefined();
    if (patch.weight===700) expect(font.hasBold).toBe(true);
    const e = {...original, ...patch};
    for (const k of ['id','text','size','x','y','rotation','align']) expect(e[k]).toBe(original[k]);
    expect(e.curve).toBe(0);
    expect(textMarkup(e)).toContain('Ёж и Jazz');
    expect(textMarkup(e)).toContain('2026');
  }
  expect(stylePatch(TEXT_STYLES.find(s=>s.title==='Воздух'),original,false)).toMatchObject({strokeWidth:0,shadow:null});
});

test('a late font cannot overwrite a newer pick, locked or changed selection',async()=>{
  const {vi} = await import('vitest');
  const {createStore,createDoc} = await import('../public/editor-module/src/core/store.js');
  const {createActions} = await import('../public/editor-module/src/editor/actions.js');
  const pending = [];
  vi.useFakeTimers();
  vi.stubGlobal('FontFace',class {});
  vi.stubGlobal('document',{fonts:{add(){},load(){return new Promise(resolve=>pending.push(resolve))}}});
  try {
    const store=createStore();
    const product={id:'p',sides:[{id:'s',areas:[{...area,id:'a'}]}]};
    const doc=createDoc(product);
    const e={...createText(area),side:'s',area:'a'};
    doc.elements.push(e);
    store.load(product,doc);
    store.select([e.id]);
    const actions=createActions(store,()=>{});
    const first=actions.applyFont(e.id,'Jost');
    const second=actions.applyFont(e.id,'Manrope');
    pending[1]([]);
    expect(await second).toBe(true);
    pending[0]([]);
    expect(await first).toBe(false);
    expect(e.font).toBe('Manrope');
    const lock=actions.applyFont(e.id,'Jost');
    e.locked=true;
    pending[2]([]);
    expect(await lock).toBe(false);
    e.locked=false;
    const away=actions.applyFont(e.id,'Jost');
    store.select([]);
    pending[3]([]);
    expect(await away).toBe(false);
    expect(e.font).toBe('Manrope');
    store.undo();
    expect(store.el(e.id).font).toBe('Rubik');
  } finally {vi.clearAllTimers();vi.useRealTimers();vi.unstubAllGlobals()}
});
