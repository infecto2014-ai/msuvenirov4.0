import { expect, test } from 'vitest';
import { findItems, libraryState } from '../public/editor-module/src/ui/library-search.js';

const items = [
  { id:'a', title:'Искра', categories:['Небо'], tags:['звёзды'] },
  { id:'b', title:'Звезды', categories:['Небо'] },
  { id:'c', title:'Кот в капюшоне', categories:['Мемы'], tags:['окак'] },
];
test('search combines categories with normalized words and ranks titles first', () => {
  const state = {query:' ЗВЁЗДЫ '};
  expect(findItems(items, state).map(x=>x.id)).toEqual(['b','a']);
  state.category = 'Мемы';
  expect(findItems(items,state)).toEqual([]);
  expect(state.query).toBe(' ЗВЁЗДЫ ');
  expect(findItems(items,{query:'кот в капюшоне'})).toEqual([items[2]]);
  expect(findItems(items,{query:'окак'})).toEqual([items[2]]);
});

test('recent and saved lists are separate and work when storage is unavailable or corrupt', () => {
  for (const storage of [null, {getItem:()=>'{',setItem(){throw Error()}}]) {
    const s = libraryState('test', storage);
    for(let i=0;i<21;i++) s.use(String(i));
    s.use('5');
    s.star('x');
    expect(s.recent).toHaveLength(20);
    expect(s.recent[0]).toBe('5');
    expect(new Set(s.recent).size).toBe(20);
    expect(s.saved).toEqual(['x']);
    s.star('x');
    expect(s.saved).toEqual([]);
  }
});

test('124 scalable shapes, known names and colored-art filters',async()=>{
  const { LIBRARY, shapePath, SHAPE_ITEMS } = await import('../public/editor-module/src/elements/library.js');
  expect(new Set(LIBRARY.map(x=>x.kind)).size).toBe(124);
  expect(findItems(SHAPE_ITEMS,{query:'королева'}).length).toBeGreaterThanOrEqual(8);
  expect(findItems(SHAPE_ITEMS,{category:'Можно перекрасить'})).toHaveLength(124);
  for(const s of LIBRARY) for(const [w,h] of [[50,50],[100,20]]) {
    const d = shapePath(s.kind,w,h);
    expect(d).toMatch(/^M/);
    expect(d).not.toMatch(/NaN|Infinity/);
  }
});

test('holiday templates fit the supported print areas and round-trip as editable artwork', async () => {
  const { createHolidayPrint, holidayArea, HOLIDAY_TEMPLATES } = await import('../public/editor-module/src/elements/holiday-templates.js');
  const { loadProduct } = await import('../public/editor-module/src/products/index.js');
  const { createDoc } = await import('../public/editor-module/src/core/store.js');
  const { projectToBlob, projectFromFile } = await import('../public/editor-module/src/core/storage.js');
  const { elementMarkup } = await import('../public/editor-module/src/elements/index.js');
  const { designBox } = await import('../public/editor-module/src/export/export.js');
  const measure = async e => {
    const lines = e.text.split('\n');
    const w = Math.max(...lines.map(line => line.length)) * e.size * 0.6;
    const h = e.size * (1 + e.lineHeight * (lines.length - 1));
    return { x: -w / 2, y: -e.size * 0.8, w, h, lineW: w };
  };

  expect(new Set(HOLIDAY_TEMPLATES.map(template => template.id)).size).toBe(3);
  for (const productId of ['tshirt', 'hoodie', 'shopper']) {
    const product = await loadProduct(productId);
    for (const side of product.sides) {
      for (const area of side.areas) {
        const supported = side.areas[0] === area && ['front', 'back'].includes(side.id);
        expect(holidayArea(product.id, area)).toBe(supported);
        if (!supported) continue;

        for (const template of HOLIDAY_TEMPLATES) {
          const doc = createDoc(product);
          const { elements, editId } = await createHolidayPrint(template, area, measure);
          const editable = elements.find(e => e.id === editId);
          expect(editable).toMatchObject({ type: 'text' });
          expect(editable.tbox.w).toBeGreaterThan(0);
          expect(new Set(elements.map(e => e.group)).size).toBe(1);
          editable.text = 'Для Екатерины';
          doc.elements = elements.map(e => ({ ...e, side: side.id, area: area.id }));

          const restored = await projectFromFile(projectToBlob(doc));
          expect(restored.elements).toEqual(doc.elements);
          expect(restored.assets).toEqual({});
          const box = designBox(restored, side.id, area);
          expect(box.x).toBeGreaterThan(0);
          expect(box.y).toBeGreaterThan(0);
          expect(box.x + box.w).toBeLessThan(area.w);
          expect(box.y + box.h).toBeLessThan(area.h);
          expect(Math.min(box.w, box.h)).toBeLessThan(210);
          expect(Math.max(box.w, box.h)).toBeLessThan(280);

          const svg = restored.elements.map(e => elementMarkup(e, restored.assets)).join('');
          expect(svg).toContain('Для Екатерины');
          expect(svg).toMatch(/<path d="M/);
          expect(svg).not.toMatch(/NaN|Infinity|<image/);
        }
      }
    }
  }

  expect(holidayArea('mug', { id: 'front' })).toBe(false);
  expect(holidayArea('tshirt', undefined)).toBe(false);
});
