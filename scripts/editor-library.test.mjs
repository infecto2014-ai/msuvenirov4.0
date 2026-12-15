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

test('120 available shapes and 4 compatible with saved designs',async()=>{
  const { LIBRARY, shapePath, SHAPE_ITEMS } = await import('../public/editor-module/src/elements/library.js');
  expect(new Set(LIBRARY.map(x=>x.kind)).size).toBe(124);
  expect(SHAPE_ITEMS.some(x=>x.id.startsWith('holiday-'))).toBe(false);
  expect(findItems(SHAPE_ITEMS,{query:'королева'}).length).toBeGreaterThanOrEqual(8);
  expect(findItems(SHAPE_ITEMS,{category:'Можно перекрасить'})).toHaveLength(120);
  for(const s of LIBRARY) for(const [w,h] of [[50,50],[100,20]]) {
    const d = shapePath(s.kind,w,h);
    expect(d).toMatch(/^M/);
    expect(d).not.toMatch(/NaN|Infinity/);
  }
});
