import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const KEY = 'msuvenirov:estimate:v1';

/** Fresh copy of estimate.ts (it caches the estimate in memory) over a fake localStorage. */
const load = async (stored: string | null) => {
  vi.resetModules();
  vi.stubGlobal('window', { dispatchEvent: () => true });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k === KEY ? stored : null),
    setItem: () => {},
  });
  return import('./estimate');
};

beforeEach(() => vi.stubGlobal('CustomEvent', class { constructor(public type: string, public init?: unknown) {} }));
afterEach(() => vi.unstubAllGlobals());

test('калькулятор обновляет сохранённый тираж и добавляет отдельную строку только по выбору', async () => {
  const { getEstimate, saveCalculation } = await load(null);
  const { initialConfig, tshirtOrder } = await import('./tshirt-order');
  const five = tshirtOrder({ ...initialConfig, qty: 5 }).item;
  const ten = tshirtOrder({ ...initialConfig, qty: 10 }).item;
  const id = saveCalculation('', five);
  expect(saveCalculation(id, ten)).toBe(id);
  expect(getEstimate()).toMatchObject([{ id, qty: 10, total: ten.total }]);
  const other = saveCalculation('', five);
  expect(other).not.toBe(id);
  expect(getEstimate().map(row => row.qty)).toEqual([10, 5]);
});

test('смета синхронизирует тираж, индивидуальную цену и итог после удаления', async () => {
  const { getEstimate, saveCalculation, setEstimateQty, estimateQuantity, estimateAmount, removeFromEstimate } = await load(null);
  const { initialConfig, tshirtOrder } = await import('./tshirt-order');
  const { rub } = await import('@/data/pricing');
  const color = tshirtOrder({ ...initialConfig, color: 'red', qty: 5 }).item;
  const first = saveCalculation('', color);
  const second = saveCalculation('', tshirtOrder({ ...initialConfig, qty: 50 }).item);
  expect(estimateQuantity(getEstimate()[0])).toMatchObject({ minQty: 5, less: 5, more: 6, unit: 'шт.' });
  setEstimateQty(second, estimateQuantity(getEstimate()[1]).more);
  expect(getEstimate()[1]).toMatchObject({ qty: 51, calc: { sel: { qty: 51 } }, note: expect.any(String) });
  expect(estimateAmount(getEstimate(), false)).toBe(rub(color.total));
  removeFromEstimate(first);
  expect(estimateAmount(getEstimate(), false)).toBe('Индивидуально');
  setEstimateQty(second, 5);
  expect(estimateAmount(getEstimate(), false)).toBe(rub(tshirtOrder({ ...initialConfig, qty: 5 }).item.total));
  expect(estimateAmount(getEstimate(), true)).toBe('Проверьте тираж');
});

test('getEstimate: мусор в хранилище даёт массив и не падает', async () => {
  for (const junk of ['{not json', '[{"foo":1}]', 'null', '"text"', '[null, 5, {"id": 7}]']) {
    const { getEstimate } = await load(junk);
    const list = getEstimate();
    expect(Array.isArray(list)).toBe(true);
    expect(list).toEqual([]);
  }
});

test('getEstimate: пустое хранилище — пустая смета', async () => {
  const { getEstimate } = await load(null);
  expect(getEstimate()).toEqual([]);
});

test('при открытии сметы обновляется цена печати на своей футболке', async () => {
  const item = { id: 'own', title: 'Своя футболка', details: 'А6', qty: 1, unitPrice: 600, total: 600,
    calc: { cat: 'textile', product: 'tshirt-unisex', sel: { qty: 1, options: { blank: 'own', print1: 'a6' } } } };
  const { getEstimate } = await load(JSON.stringify([item]));
  expect(getEstimate()[0]).toMatchObject({ ...item, unitPrice: 690, total: 690 });
});

test('getEstimate: нормальная позиция сохраняется', async () => {
  const item = { id: 'a1', title: 'Футболка', details: '', qty: 1, unitPrice: 750, total: 750 };
  const { getEstimate } = await load(JSON.stringify([item, { foo: 1 }]));
  expect(getEstimate()).toEqual([item]);
});

test('stepQty и setEstimateQty: цветная футболка не опускается ниже 5 шт', async () => {
  const { findProduct, defaultSelection } = await import('@/data/pricing');
  const p = findProduct('textile', 'tshirt-unisex')!;
  const sel = { ...defaultSelection(p), qty: 5, options: { ...defaultSelection(p).options, color: 'red' } };
  const item = { id: 'c1', title: 'Футболка', details: '', qty: 5, unitPrice: 1, total: 5, calc: { cat: 'textile', product: 'tshirt-unisex', sel } };
  const { stepQty, setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  expect(stepQty(p.qty, 5, -1, p.minQty!(sel))).toBe(5);
  expect(stepQty(p.qty, 6, -1, p.minQty!(sel))).toBe(5);
  expect(stepQty(p.qty, 1, 1)).toBe(2);
  expect(stepQty(p.qty, 50, 1)).toBe(51);
  expect(stepQty(p.qty, 55, -1)).toBe(54);
  setEstimateQty('c1', 3);
  expect(getEstimate()[0].qty).toBe(5);
  setEstimateQty('c1', 7);
  expect(getEstimate()[0].qty).toBe(7);
  // белая — с 1 шт
  const white = { ...item, id: 'w1', qty: 5, calc: { ...item.calc, sel: { ...sel, options: { ...sel.options, color: 'white' } } } };
  const m = await load(JSON.stringify([white]));
  m.setEstimateQty('w1', 1);
  expect(m.getEstimate()[0].qty).toBe(1);
});

test('getEstimate: старая или битая calc — позиция остаётся, calc отбрасывается', async () => {
  const base = { title: 'Футболка', details: '', qty: 3, unitPrice: 750, total: 2250 };
  const good = { cat: 'textile', product: 'tshirt-unisex', sel: { qty: 3, options: {} } };
  const stored = [
    { ...base, id: 'o1', calc: { cat: 'textile', product: 'tshirt-unisex' } },
    { ...base, id: 'o2', calc: { ...good, sel: { qty: 3 } } },
    { ...base, id: 'o3', calc: { ...good, sel: { options: {} } } },
    { ...base, id: 'o4', calc: { ...good, sel: { qty: '3', options: {} } } },
    { ...base, id: 'o5', calc: 'x' },
    { ...base, id: 'o6', calc: good },
  ];
  const { getEstimate } = await load(JSON.stringify(stored));
  const list = getEstimate();
  expect(list.map((i) => i.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6']);
  expect(list.slice(0, 5).every((i) => i.calc === undefined)).toBe(true);
  expect(list[5].calc).toEqual(good);
});

test('setEstimateQty: количество ниже минимума поднимается до минимума', async () => {
  const { findProduct, defaultSelection } = await import('@/data/pricing');
  const p = findProduct('textile', 'tshirt-unisex')!;
  const sel = { ...defaultSelection(p), qty: 7, options: { ...defaultSelection(p).options, color: 'red' } };
  const item = { id: 'c1', title: 'Футболка', details: '', qty: 7, unitPrice: 1, total: 7, calc: { cat: 'textile', product: 'tshirt-unisex', sel } };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  setEstimateQty('c1', 2);
  expect(getEstimate()[0].qty).toBe(5);
  expect(getEstimate()[0].calc!.sel.qty).toBe(5);
});

test('setEstimateQty: старые позиции (4 принта у взрослой, детская до А4 с 2 местами, худи «от 2000») пересчитываются', async () => {
  const old = (id: string, product: string, options: Record<string, string>) => ({
    id,
    title: 'старая позиция',
    details: '',
    qty: 1,
    unitPrice: 1,
    total: 1,
    calc: { cat: 'textile', product, sel: { qty: 1, options, dims: {} } },
  });
  const stored = [
    old('u4', 'tshirt-unisex', { blank: 'ours', color: 'white', print1: 'a4', print2: 'a6', print3: 'a6', print4: 'a6' }),
    old('k2', 'tshirt-kids', { color: 'white', print1: 'a4', print2: 'a6' }),
    old('h1', 'hoodie', { print1: 'a4', print2: 'none', print3: 'none', print4: 'none' }),
  ];
  const { setEstimateQty, getEstimate } = await load(JSON.stringify(stored));
  setEstimateQty('u4', 2);
  setEstimateQty('k2', 2);
  setEstimateQty('h1', 2);
  const [u, k, h] = getEstimate();
  expect(u.note).toBeUndefined();
  expect(u.unitPrice).toBe(750 + 800 + 3 * 420);
  expect(k.unitPrice).toBe(750 + 800 + 420);
  expect(h.unitPrice).toBe(2600 + 800);
  expect(h.from).toBeFalsy();
});

test('setEstimateQty: старые цвета (бейсболка «хаки», шоппер «светлый» / «другой») не ломают смету и считаются цветными — от 10 шт', async () => {
  const old = (id: string, product: string, color: string, qty: number) => ({
    id,
    title: 'старая позиция',
    details: '',
    qty,
    unitPrice: 1,
    total: 1,
    calc: { cat: 'textile', product, sel: { qty, options: { color, print1: 'a6' }, dims: {} } },
  });
  const stored = [old('c1', 'cap', 'khaki', 5), old('s1', 'shopper', 'light', 1), old('s2', 'shopper', 'other', 20), old('h1', 'hoodie', 'red', 1)];
  const { setEstimateQty, getEstimate } = await load(JSON.stringify(stored));
  for (const id of ['c1', 's1', 's2', 'h1']) setEstimateQty(id, 2);
  const [c, s1, s2, h] = getEstimate();
  expect([c.qty, s1.qty, s2.qty, h.qty]).toEqual([10, 10, 10, 5]);
  for (const it of [c, s1, s2, h]) {
    expect(it.note, it.id).toBeUndefined();
    expect(it.total, it.id).toBe(it.unitPrice * it.qty);
  }
  expect(c.unitPrice).toBe(550 + 330);
  expect(s1.unitPrice).toBe(300 + 330);
  expect(h.unitPrice).toBe(2600 + 350);
});

test('setEstimateQty: старые позиции худи (4 места) и бейсболки (3 места) пересчитываются', async () => {
  const old = (id: string, product: string, options: Record<string, string>) => ({
    id, title: 'старая позиция', details: '', qty: 1, unitPrice: 1, total: 1,
    calc: { cat: 'textile', product, sel: { qty: 1, options, dims: {} } },
  });
  const stored = [
    old('h4', 'hoodie', { blank: 'ours', color: 'black', print1: 'a4', print2: 'a6', print3: 'none', print4: 'a6' }),
    old('c3', 'cap', { blank: 'ours', color: 'black', print1: 'a6', print2: 'a6', print3: 'a6' }),
  ];
  const { setEstimateQty, getEstimate } = await load(JSON.stringify(stored));
  setEstimateQty('h4', 2);
  setEstimateQty('c3', 2);
  const [h, c] = getEstimate();
  expect(h.note).toBeUndefined();
  expect(h.unitPrice).toBe(2600 + 800 + 2 * 420);
  expect(c.note).toBeUndefined();
  expect(c.unitPrice).toBe(650 + 600 + 2 * 420);
});

test('сохранённая пара плеч пересчитывается при изменении тиража и при возврате с индивидуальной цены', async () => {
  const { initialConfig, tshirtOrder } = await import('./tshirt-order');
  const { item } = tshirtOrder({ ...initialConfig, model: 'own', prints: [{ place: 'both', format: 'a6' }] });
  expect(item.total).toBe(1170);
  const { getEstimate, setEstimateQty } = await load(JSON.stringify([{ id: 'pair', ...item }]));
  for (const [qty, unitPrice] of [[1, 1170], [5, 680], [19, 560], [20, 550], [49, 550], [50, 550], [51, 0], [20, 550]]) {
    setEstimateQty('pair', qty);
    const row = getEstimate()[0];
    expect(row).toMatchObject({ qty, unitPrice, total: qty * unitPrice, details: 'Только нанесение · А6 на двух плечах' });
    expect(Boolean(row.note)).toBe(qty === 51);
  }
});

test('setEstimateQty: сублимация на своей вещи ограничена максимальным тиражом', async () => {
  const item = {
    id: 'sub', title: 'Своя вещь', details: '', qty: 1, unitPrice: 400, total: 400,
    calc: { cat: 'textile', product: 'sub-print', sel: { qty: 1, options: { print1: 'a4' }, dims: {} } },
  };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  setEstimateQty('sub', 2001);
  expect(getEstimate()[0]).toMatchObject({
    qty: 2000, unitPrice: 150, total: 300000, note: undefined, calc: { sel: { qty: 2000 } },
  });
});

test('setEstimateQty: сублимационные листы А4 переходят на индивидуальный расчёт после 50 листов', async () => {
  const item = {
    id: 'sheets', title: 'Сублимационные листы', details: '', qty: 5, unitPrice: 90, total: 450,
    calc: { cat: 'transfers', product: 'sub-sheet', sel: { qty: 5, options: { variant: 'a4' }, dims: {} } },
  };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  setEstimateQty('sheets', 51);
  expect(getEstimate()[0]).toMatchObject({ qty: 51, note: expect.any(String) });
  setEstimateQty('sheets', 50);
  expect(getEstimate()[0]).toMatchObject({ qty: 50, unitPrice: 60, total: 3000, note: undefined });
});

test('setEstimateQty: квартальный календарь «3 в 1» использует ограничение выбранной модели', async () => {
  const item = {
    id: 'trio', title: 'Квартальный календарь', details: '', qty: 200, unitPrice: 360, total: 72000,
    calc: { cat: 'calendars', product: 'cal-quarterly', sel: { qty: 200, options: { model: 'trio' }, dims: {} } },
  };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  setEstimateQty('trio', 201);
  expect(getEstimate()[0]).toMatchObject({ qty: 201, note: expect.any(String) });
});

test('тираж позиции конструктора меняет цену без замены проекта и файлов', async () => {
  const design = { productId: 'mug', key: 'saved', color: null, placements: [] };
  const row = { id: 'm', title: 'Белая кружка', details: '', qty: 4, unitPrice: 650, total: 2600, design };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([row]));
  expect(getEstimate()[0]).toMatchObject({ qty: 4, unitPrice: 460, total: 1850, design });
  expect(setEstimateQty('m', 50)).toBe(50);
  expect(getEstimate()[0]).toMatchObject({ qty: 50, total: 16000, design });
  expect(setEstimateQty('m', 301)).toBe(301);
  expect(getEstimate()[0]).toMatchObject({ qty: 301, total: 0, note: expect.any(String), design });
});

test('загруженная смета блокнота учитывает формат, тираж и сохранённый оборот', async () => {
  const design = { productId: 'notebook-a6', key: 'saved', color: 'black', placements: [{ sideId: 'front', w: 60, h: 40 }] };
  const row = { id: 'front', title: 'Блокнот А6', details: 'Чёрная пружина', qty: 20, unitPrice: 1, total: 20, design };
  const back = { ...row, id: 'back', design: { ...design, placements: [{ ...design.placements[0], sideId: 'back' }] } };
  const { getEstimate, setEstimateQty } = await load(JSON.stringify([row, back]));
  expect(getEstimate()[0]).toMatchObject({ total: 1800, design });
  expect(getEstimate()[1]).toMatchObject({ total: 0, note: expect.any(String), design: back.design });
  setEstimateQty('front', 21);
  expect(getEstimate()[0]).toMatchObject({ total: 0, note: expect.any(String), design });
  setEstimateQty('front', 50);
  expect(getEstimate()[0]).toMatchObject({ total: 4000, design });
});

test('успешная отправка очищает только неизменившиеся отправленные строки', async () => {
  const row = { id: 'm', title: 'Кружка', details: '', qty: 1, unitPrice: 650, total: 650 };
  const { clearEstimate, getEstimate, updateEstimateItem } = await load(JSON.stringify([row, { ...row, id: 'n' }]));
  const sent = getEstimate();
  updateEstimateItem('n', { ...row, qty: 5 });
  clearEstimate(sent);
  expect(getEstimate()).toMatchObject([{ id: 'n', qty: 5 }]);
});

test('updateEstimateItem: заменяет одну позицию и сообщает об изменении один раз', async () => {
  const base = { title: 'Листы', details: 'А3', qty: 1, unitPrice: 220, total: 220 };
  const stored = [{ id: 'first', ...base }, { id: 'second', ...base }];
  const { ESTIMATE_EVENT, getEstimate, updateEstimateItem } = await load(JSON.stringify(stored));
  const dispatch = vi.spyOn(window, 'dispatchEvent');
  const next = { ...base, details: 'А4', qty: 5, unitPrice: 90, total: 450 };

  expect(updateEstimateItem('deleted', next)).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
  expect(updateEstimateItem('first', next)).toBe(true);
  expect(getEstimate()).toEqual([{ id: 'first', ...next }, stored[1]]);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: ESTIMATE_EVENT }));
});

test('setEstimateQty: ручной ввод для карманных календарей совпадает с оплаченным тиражом', async () => {
  const item = {
    id: 'pocket', title: 'Карманные календари', details: '', qty: 100, unitPrice: 6.25, total: 625,
    calc: { cat: 'calendars', product: 'cal-pocket', sel: { qty: 100, options: {}, dims: {} } },
  };
  const { setEstimateQty, getEstimate } = await load(JSON.stringify([item]));
  setEstimateQty('pocket', 101);
  expect(getEstimate()[0]).toMatchObject({ qty: 200, total: 1520, calc: { sel: { qty: 200 } } });
});

test('смета сохраняет точное количество для полиграфии и запрашивает цену нестандартного тиража', async () => {
  const base = {
    title: 'Блокнот', details: 'А5', qty: 20, unitPrice: 150, total: 3000,
    calc: { cat: 'flyers', product: 'notebook', sel: { qty: 20, options: { variant: 'a5' }, dims: {} } },
  };
  const store = await load(null);
  const id = store.addToEstimate(base);
  const restored = await load(JSON.stringify(store.getEstimate()));
  expect(restored.getEstimate()[0]).toMatchObject({ qty: 20, total: 3000, note: undefined, calc: { sel: { options: { sheets: '30' } } } });
  for (const qty of [1, 21, 301]) {
    expect(restored.setEstimateQty(id, qty)).toBe(qty);
    expect(restored.getEstimate()[0]).toMatchObject({ qty, unitPrice: 0, total: 0 });
    expect(restored.getEstimate()[0].note).toBeTruthy();
  }
  restored.setEstimateQty(id, 50);
  expect(restored.getEstimate()[0]).toMatchObject({ qty: 50, total: 5500, note: undefined });
});

test('смета обновляет цены листовок и сохраняет прежние спецификации для индивидуального запроса', async () => {
  const item = (id: string, product: string, options: Record<string, string>, details: string) => ({
    id, title: product, details, qty: 20, unitPrice: 15, total: 300,
    calc: { cat: 'flyers', product, sel: { qty: 20, options, dims: {} } },
  });
  const old = [
    item('flyer', 'flyers', { format: 'a4', paper: 'thin', sides: 's' }, 'А4, 80 г, одна сторона'),
    item('heavy', 'flyers', { format: 'a5', paper: 'thick', sides: 'd' }, 'А5, 115–300 г, две стороны'),
    item('block', 'notebook', { variant: 'a5', cover: 'both' }, 'А5, обе обложки'),
    item('plain', 'notebook', { variant: 'a6' }, 'А6, 30 чистых листов'),
    item('forty', 'notebook', { variant: 'a5', sheets: '40' }, 'А5, 40 листов'),
    { id: 'without-calc', title: 'Блокнот А5', details: '40 листов на пружине', qty: 20, unitPrice: 150, total: 3000 },
  ];
  const store = await load(JSON.stringify(old));
  const [flyer, ...individual] = store.getEstimate();
  expect(flyer).toMatchObject({ qty: 20, unitPrice: 41, total: 820, note: undefined });
  for (const [i, row] of individual.entries()) {
    expect(row).toMatchObject({ qty: 20, details: old[i + 1].details, unitPrice: 0, total: 0 });
    expect(row.note).toBeTruthy();
    store.setEstimateQty(row.id, 50);
    expect(store.getEstimate().find(saved => saved.id === row.id)?.note).toBeTruthy();
  }
});

test('сохранённый малый тираж А6 остаётся заблокированным до явного исправления', async () => {
  const flyers = {
    id: 'flyers', title: 'Листовки', details: 'А6, 80 г/м², двусторонняя', qty: 6, unitPrice: 27, total: 162,
    calc: { cat: 'flyers', product: 'flyers', sel: { qty: 6, dims: {}, options: { format: 'a6', paper: 'thin', sides: 'd' } } },
  };
  const store = await load(JSON.stringify([flyers]));
  const row = () => store.getEstimate()[0];
  expect(row()).toMatchObject({ qty: 6, total: 0, note: expect.stringMatching(/6 шт.*8 шт/) });
  expect(store.flyerRunError(row())).toBeTruthy();
  expect(store.setEstimateQty('flyers', 7)).toBeUndefined();
  expect(store.setEstimateQty('flyers', 8.5)).toBeUndefined();
  expect(row().qty).toBe(6);
  const { findProduct } = await import('@/data/pricing');
  const rules = findProduct('flyers', 'flyers')!.qtyFor!(flyers.calc.sel);
  expect(store.stepQty(rules, 8, -1)).toBe(8);
  expect(store.stepQty(rules, 6, 1)).toBe(8);
  expect(store.setEstimateQty('flyers', 8)).toBe(8);
  expect(row()).toMatchObject({ qty: 8, total: 170, note: undefined });
  expect(store.setEstimateQty('flyers', 9)).toBe(9);
  expect(row().note).toBeTruthy();
  expect(store.flyerRunError(row())).toBeUndefined();
});

test('смета отделяет снятые визитки от матовых и остальных товаров до оформления заказа', async () => {
  const card = (id: string, options: Record<string, string>, cat = 'cards', product = 'business-cards') => ({
    id, title: 'Визитки 90×50 мм', details: '', qty: 96, unitPrice: 99, total: 9504,
    calc: { cat, product, sel: { qty: 96, dims: {}, options } },
  });
  const labelOnly = { id: 'text', title: 'Визитки 90×50 мм', details: 'Матовая · Односторонняя', qty: 48, unitPrice: 20, total: 960 };
  const other = { id: 'other', title: 'Кружка', details: '', qty: 1, unitPrice: 700, total: 700 };
  const rows = [
    card('matte', { paper: 'matte', variant: 's2' }), labelOnly, other,
    card('old-finish', { sides: 's', foil: 'blue' }, 'flyers', 'gloss-cards'),
    card('old-plain', { sides: 's', foil: 'none' }, 'flyers', 'gloss-cards'),
    card('old-paper', { paper: 'gloss', variant: 's2' }),
    card('mixed', { paper: 'matte', foil: 'gold', variant: 's1' }),
    card('ambiguous', { variant: 's2' }),
    { ...labelOnly, id: 'text-gloss', details: 'Глянцевая · Односторонняя' },
    { ...card('wrong-product', {}, 'flyers', 'flyers'), title: 'Глянцевые визитки' },
  ];
  const { countStored } = await import('./estimate-count');
  const raw = JSON.stringify(rows);
  const store = await load(raw);
  expect(countStored(raw)).toBe(3);
  expect(store.getEstimate().map(row => row.id)).toEqual(['matte', 'text', 'other']);
  expect(store.getEstimate()[0]).toMatchObject({ unitPrice: 11, total: 1060 });
  expect(store.getEstimate()[1]).toMatchObject({ total: 380, calc: { cat: 'cards', sel: { options: { variant: 's1', paper: 'matte' } } } });
  expect(store.getEstimate()[2]).toEqual(other);
  expect(store.hasRetiredCards()).toBe(true);
  expect(store.setEstimateQty('old-finish', 192)).toBeUndefined();
  const write = vi.spyOn(localStorage, 'setItem');
  store.setEstimateQty('matte', 192);
  expect(store.getEstimate()[0]).toMatchObject({ unitPrice: 9, total: 1730 });
  const reopened = await load(write.mock.calls.at(-1)![1]);
  expect(reopened.getEstimate()).toHaveLength(3);
  expect(reopened.hasRetiredCards()).toBe(true);
  const dismissed = vi.spyOn(localStorage, 'setItem');
  reopened.dismissRetiredCards();
  expect(reopened.hasRetiredCards()).toBe(false);
  expect(JSON.parse(dismissed.mock.calls.at(-1)![1]).map((row: { id: string }) => row.id)).toEqual(['matte', 'text', 'other']);
});

test('старые фотоподарки пересчитываются, снятые строки сохраняются отдельно от заказа и визиток', async () => {
  const { countStored } = await import('./estimate-count');
  const ball = { id: 'ball', title: 'Ёлочный шар 70 мм', details: 'Фото с двух сторон', qty: 2, unitPrice: 450, total: 900,
    calc: { cat: 'gifts', product: 'ball', sel: { qty: 2, options: {}, dims: {} } } };
  const pillow = { ...ball, id: 'pillow', title: 'Подушка с фото', calc: { ...ball.calc, product: 'pillow',
    sel: { ...ball.calc.sel, options: { extras: ['second-side'] } } } };
  const puzzle = { id: 'puzzle', title: 'Пазл А3', details: '', qty: 1, unitPrice: 950, total: 950 };
  const other = { ...puzzle, id: 'vinyl', title: 'Виниловая наклейка на авто' };
  const card = { ...puzzle, id: 'card', title: 'Глянцевые визитки' };
  const retired = [
    { ...ball, id: 'small-stone', title: 'Фотокамень', calc: { ...ball.calc, product: 'stone',
      sel: { ...ball.calc.sel, options: { variant: 'square-100x100' } } } },
    { ...ball, id: 'medal', title: 'Персональное название', calc: { ...ball.calc, product: 'medal' }, details: 'Эскиз клиента' },
    { ...puzzle, id: 'sticker', title: 'Наклейка на авто', from: true },
  ];
  const raw = JSON.stringify([ball, ...retired, card, pillow, puzzle, other]);
  const store = await load(raw);
  const write = vi.spyOn(localStorage, 'setItem');
  expect(countStored(raw)).toBe(4);
  expect(store.getEstimate().map(row => [row.id, row.total])).toEqual([
    ['ball', 1100], ['pillow', 3900], ['puzzle', 1140], ['vinyl', 950],
  ]);
  expect(store.estimateTotal(store.getEstimate())).toBe(7090);
  expect(store.getEstimate()[0]).toMatchObject({ details: ball.details, calc: ball.calc });
  expect(store.hasRetiredCards()).toBe(true);
  expect(store.hasRetiredGifts()).toBe(true);
  expect(write).not.toHaveBeenCalled();
  expect(store.setEstimateQty('medal', 2)).toBeUndefined();
  expect(store.setEstimateQty('ball', 3)).toBe(3);
  store.dismissRetiredCards();
  const saved = write.mock.calls.at(-1)![1];
  expect(countStored(saved)).toBe(4);
  expect(JSON.parse(saved)).toEqual([...store.getEstimate(), ...retired]);
  const reopened = await load(saved);
  const clean = vi.spyOn(localStorage, 'setItem');
  expect(reopened.getEstimate()[0]).toMatchObject({ id: 'ball', qty: 3, total: 1650 });
  expect(reopened.hasRetiredCards()).toBe(false);
  expect(reopened.hasRetiredGifts()).toBe(true);
  reopened.clearEstimate(reopened.getEstimate());
  const archived = clean.mock.calls.at(-1)![1];
  expect(countStored(archived)).toBe(0);
  expect(JSON.parse(archived)).toEqual(retired);
});

test('снятая строка не вытесняет ни одну из 30 активных позиций', async () => {
  const { countStored, ESTIMATE_MAX_LINES } = await import('./estimate-count');
  const rows = Array.from({ length: ESTIMATE_MAX_LINES }, (_, i) => ({
    id: String(i), title: 'Кружка', details: '', qty: 1, unitPrice: 650, total: 650,
  }));
  const store = await load(JSON.stringify(rows));
  const write = vi.spyOn(localStorage, 'setItem');
  const retiredId = store.addToEstimate({ ...rows[0], title: 'Медаль' });
  expect(store.getEstimate()).toEqual(rows);
  const raw = write.mock.calls.at(-1)![1];
  expect(countStored(raw)).toBe(ESTIMATE_MAX_LINES);
  expect(JSON.parse(raw).at(-1)).toMatchObject({ id: retiredId, title: 'Медаль' });
});

test('старый белый шоппер сохраняет цвет и требует десяти штук в смете', async () => {
  const row = { id: 'legacy', title: 'Шоппер', details: 'Белый', qty: 1, unitPrice: 1, total: 1,
    design: { key: 'demo', productId: 'shopper', color: 'white', placements: [{ w: 70, h: 55 }] } };
  const { getEstimate, shopperRunError, setEstimateQty } = await load(JSON.stringify([row]));
  expect(getEstimate()[0]).toMatchObject({ qty: 1, total: 0, design: { color: 'white' } });
  expect(shopperRunError(getEstimate()[0])).toContain('10 шт');
  expect(setEstimateQty('legacy', 9)).toBe(10);
  expect(getEstimate()[0]).toMatchObject({ qty: 10, total: 6300, note: undefined });
});

test('повтор расчёта сохраняет черновик и добавляет все строки с новыми идентификаторами', async () => {
  const { getEstimate, appendCalculation, saveCalculation } = await load(null);
  const { initialConfig, tshirtOrder } = await import('./tshirt-order');
  const row = tshirtOrder(initialConfig).item;
  const id = saveCalculation('', row);
  appendCalculation([row, row]);
  expect(getEstimate()[0].id).toBe(id);
  expect(new Set(getEstimate().map(item => item.id)).size).toBe(3);
  const previous = getEstimate();
  expect(() => appendCalculation(Array(28).fill(row))).toThrow(/места/);
  expect(getEstimate()).toBe(previous);
  localStorage.setItem = () => { throw new Error('quota'); };
  expect(() => appendCalculation([row])).toThrow(/сохранить/);
  expect(getEstimate()).toBe(previous);
});

test('сохранённая кружка с коробкой обновляет старую цену при чтении и изменении количества', async () => {
  const { giftQuote } = await import('./gift-sets');
  const row = { ...giftQuote('photo', 4)!.rows[0], id: 'box', unitPrice: 700, total: 2800 };
  const { getEstimate, setEstimateQty } = await load(JSON.stringify([row]));
  expect(getEstimate()[0]).toMatchObject({ qty: 4, unitPrice: 510, total: 2050 });
  setEstimateQty('box', 20);
  expect(getEstimate()[0]).toMatchObject({ qty: 20, total: 7630 });
});

test('смета пересчитывает календарь при загрузке, доплаты зависят от всего тиража', async () => {
  const calc = { cat: 'calendars', product: 'cal-quarterly',
    sel: { qty: 49, options: { model: 'midi3', strip: 'gold', fold: ['fold'] }, dims: {} } };
  const old = { id: 'midi', title: 'Календарь', details: '', qty: 49, unitPrice: 910, total: 44590, calc };
  const { getEstimate, setEstimateQty } = await load(JSON.stringify([old]));
  expect(getEstimate()[0].total).toBe(34310 + 49 * 170);
  setEstimateQty('midi', 50);
  expect(getEstimate()[0].total).toBe(35000 + 50 * 170);
});

test('размеры не подменяют обычный текст и не расходятся с тиражом', async () => {
  const { getEstimate, saveCalculation, setEstimateQty, estimateQuantity } = await load(null);
  const { initialConfig, tshirtOrder } = await import('./tshirt-order');
  const { encodeEstimate } = await import('./shared-estimate');
  const shirt = tshirtOrder(initialConfig).item;
  expect(encodeEstimate([{ ...shirt, details: 'Размер: А6 · Белый' }])).not.toBeNull();
  const id = saveCalculation('', { ...shirt, details: 'Размер: M · Белый', sizes: { M: 1 } });
  setEstimateQty(id, 3);
  expect(getEstimate()[0]).toMatchObject({ qty: 3, details: 'Размеры: M × 3 · Белый', sizes: { M: 3 } });
  saveCalculation(id, { ...tshirtOrder({ ...initialConfig, qty: 3 }).item, sizes: { S: 1, M: 2 },
    details: 'Размеры: S × 1, M × 2 · Белый' });
  expect(estimateQuantity(getEstimate()[0]).rules).toBeUndefined();
  expect(setEstimateQty(id, 5)).toBeUndefined();
  expect(getEstimate()[0].qty).toBe(3);
});
