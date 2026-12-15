import { expect, test } from 'vitest';
import { defaultSelection, findProduct } from '@/data/pricing';
import { calculatorPrintReference, editorPriceFields, editorQuote } from './editor-price';
import { editorForSelection } from './editor-links';

const quote = (productId: string, quantity: number, boxes = [{ w: 100, h: 140 }], color = 'white') =>
  editorQuote({ doc: { productId, color }, quantity, placements: boxes });

test('выбранный А4 и тариф по габаритам макета до сохранения в смету', () => {
  const doc = { productId: 'tshirt', color: 'black' };
  expect(calculatorPrintReference('tshirt', 'black', 20, ['a4'])?.total).toBe(20000);
  for (const [w, format, total] of [[183, 'А5', 17600], [240, 'А4', 20000]] as const) {
    const input = { doc, quantity: 20, placements: [{ w, h: 28 }] };
    expect(editorQuote(input)).toMatchObject({ printSizes: [{ w, h: 28, format }], total });
    expect(editorPriceFields(input).total).toBe(total);
  }
  expect(calculatorPrintReference('tshirt', 'black', 51, ['a4'])?.total).toBeNull();
  expect(calculatorPrintReference('mug', 'black', 20, ['a4'])).toBeNull();
});

test('исходная сумма учитывает все нанесения из калькулятора', () => {
  const link = editorForSelection('tshirt-unisex', { color: 'black', print1: 'a4', print2: 'a5', print3: 'none' },
    20, { side: 'back', format: 'a5' });
  const params = new URL(link!, 'https://example.test').searchParams;
  const formats = params.get('prints')!.split(',');
  expect(params.get('format')).toBe('a5');
  expect(calculatorPrintReference('tshirt', 'black', 20, formats)).toMatchObject({
    formats: 'А4 + А5', total: quote('tshirt', 20, [{ w: 240, h: 28 }, { w: 183, h: 28 }], 'black')?.total,
  });
});

test.each([1, 4, 5, 9, 10, 49, 50, 199, 200, 300])('кружка с печатью по прайсу, %i шт.', quantity => {
  const mug = findProduct('mugs', 'mug')!;
  const sel = { ...defaultSelection(mug), qty: quantity };
  expect(quote('mug', quantity)?.total).toBe(mug.quote(sel).total);
  expect(quote('mug-chameleon', quantity)?.total).toBe(mug.quote({ ...sel, options: { ...sel.options, variant: 'chameleon' } }).total);
});

test('два нанесения и реальные габариты сайта, включая поворот листа', () => {
  const tee = findProduct('textile', 'tshirt-unisex')!;
  for (const qty of [1, 4, 5, 19, 20, 50]) {
    const sel = defaultSelection(tee);
    sel.qty = qty;
    Object.assign(sel.options, { print1: 'a6', print2: 'a4' });
    expect(quote('tshirt', qty, [{ w: 150, h: 100 }, { w: 280, h: 210 }])?.total).toBe(tee.quote(sel).total);
  }
  expect(quote('tshirt', 1, [{ w: 280, h: 381 }])).toBeNull();
  expect(editorQuote({ doc: { productId: 'tshirt', color: 'white' }, quantity: 5,
    placements: [{ areaId: 'sleeve-l', w: 70, h: 160 }] })).toBeNull();
  expect(quote('tshirt', 51)).toBeNull();
  expect(quote('tshirt', 1, undefined, 'red')).toBeNull();
  expect(quote('tshirt', 5, undefined, 'red')).not.toBeNull();
  expect(quote('keychain', 100)).toBeNull();
  expect(quote('magnet', 100)?.perItem).toBe(160);
  expect(quote('magnet', 99)).toBeNull();
  expect(quote('pillow', 1, [{ w: 100, h: 140 }, { w: 100, h: 140 }])).toBeNull();
  expect(quote('mug', 50)?.total).toBe(16000);
});

test('отдельные нанесения в общей зоне считаются по тем же правилам, что и на разных сторонах', () => {
  const input = { doc: { productId: 'tshirt', color: 'white' }, quantity: 10 };
  const applications = [1, 2].map(n => ({ id: 'a' + n, x: n * 100, y: 0, w: 60, h: 80 }));
  expect(editorQuote({ ...input, placements: [{ w: 160, h: 80, applications }] })).toEqual(editorQuote({ ...input, placements: applications }));
  expect(editorQuote({ ...input, placements: [{ w: 160, h: 80, applications: Array(6).fill(applications[0]) }] })).toBeNull();
});

test('ссылка точно соответствует выбранной модели и цвету', () => {
  expect(editorForSelection('tshirt-unisex', { color: 'pink' }, 8)).toBe('/konstruktor?product=tshirt&color=pink&quantity=8');
  expect(editorForSelection('tshirt-kids', { color: 'white' }, 1)).toBeNull();
  expect(editorForSelection('tshirt-unisex', { color: 'white', blank: 'own' }, 1)).toBeNull();
  expect(editorForSelection('mug', { variant: 'glitter' }, 50)).toBeNull();
  expect(editorForSelection('mug', { variant: 'white' }, 50)).toBe('/konstruktor?product=mug&quantity=50');
});

test.each([
  ['keychain-acrylic', 'keychain-acrylic', 'std'],
  ...['puzzle-a5', 'puzzle-a4', 'puzzle-a3', 'puzzle-heart', 'mousepad', 'ball'].map(id => [id, id, '']),
  ...['gold', 'tricolor', 'blue'].map(color => ['pennant', 'pennant', color, color]),
  ...['red', 'blue', 'green', 'gold', 'silver'].map(color => ['ball-colored', 'ball-metal', color, color]),
  ...['tinsel-gold', 'tinsel-silver'].map(color => ['ball-tinsel', 'ball-metal', color, color]),
  ['stone-square', 'stone', 'square-200x200'], ['stone-arch', 'stone', 'semicircle-200x200'],
  ['stone-rectangle', 'stone', 'rect-200x300'],
])('%s / %s / %s переносит выбор из калькулятора в конструктор и считает тот же тираж', (model, id, variant, color) => {
  const product = findProduct('gifts', id)!;
  const sel = defaultSelection(product);
  sel.qty = 3;
  if (variant) sel.options.variant = variant;
  const params = new URL(editorForSelection(id, sel.options, sel.qty)!, 'https://example.test').searchParams;
  expect(params.get('product')).toBe(model);
  expect(params.get('color')).toBe(color ?? null);
  expect(quote(model, sel.qty, undefined, color)?.total).toBe(product.quote(sel).total);
  expect(quote(model, product.qty.max + 1, undefined, color)).toBeNull();
});

test('исполнение шара и вымпела должно существовать в прайсе', () => {
  expect(quote('ball-colored', 1, undefined, 'tinsel-gold')).toBeNull();
  expect(quote('ball-tinsel', 1, undefined, 'gold')).toBeNull();
  expect(quote('pennant', 1, undefined, 'silver')).toBeNull();
});

test.each(['a5', 'a6'])('формат блокнота %s, тираж и сторона печати', variant => {
  const product = findProduct('flyers', 'notebook')!;
  const sel = { ...defaultSelection(product), qty: 20, options: { variant } };
  const model = 'notebook-' + variant;
  expect(editorForSelection('notebook', sel.options, 20)).toBe('/konstruktor?product=' + model + '&quantity=20');
  const box = { sideId: 'front', w: 70, h: 30 };
  for (const color of ['white', 'black']) {
    const doc = { productId: model, color };
    expect(editorQuote({ doc, quantity: 20, placements: [box] })?.total).toBe(product.quote(sel).total);
    expect(editorQuote({ doc, quantity: 21, placements: [box] })).toBeNull();
    expect(editorPriceFields({ doc, quantity: 20, placements: [{ ...box, sideId: 'back' }] }).note).toBeTruthy();
    expect(editorQuote({ doc, quantity: 20, placements: [box, { ...box, sideId: 'back' }] })).toBeNull();
  }
});

test('бейсболка использует цвет, тираж и до четырёх нанесений по А6', () => {
  const product = findProduct('textile', 'cap')!;
  const sel = defaultSelection(product);
  Object.assign(sel.options, { color: 'blue', print1: 'a6', print2: 'a6', print3: 'a6', print4: 'a6' });
  sel.qty = 10;
  const boxes = Array(4).fill({ w: 90, h: 40 });
  expect(quote('cap', 10, boxes, 'blue')?.total).toBe(product.quote(sel).total);
  expect(editorQuote({ doc: { productId: 'cap', color: 'blue' }, quantity: 10,
    placements: boxes.map(box => ({ ...box, proofOnly: true })) })).toMatchObject({ total: product.quote(sel).total, printSizes: [] });
  expect(quote('cap', 9, boxes, 'blue')).toBeNull();
  expect(quote('cap', 10, [...boxes, boxes[0]], 'blue')).toBeNull();
  expect(editorForSelection('cap', sel.options, 10, { side: 'back', format: 'a6' })).toBeNull();
  expect(editorForSelection('cap', sel.options, 10, { side: 'side', format: 'a6' })).toContain('side=left-panel');
});


test.each([
  ['natural', 1, true], ['black', 1, true], ['white', 1, false], ['white', 4, false],
  ['white', 5, false], ['white', 9, false], ['white', 10, true], ['red', 9, false], ['red', 10, true],
] as const)('шоппер %s, %i шт. — калькулятор, переход и макет', (color, qty, allowed) => {
  const product = findProduct('textile', 'shopper')!;
  const sel = defaultSelection(product);
  expect(sel.options.color).toBe('natural');
  Object.assign(sel.options, { color, print1: 'a6' });
  sel.qty = qty;
  expect(editorForSelection('shopper', sel.options, qty)).toContain('color=' + color);
  const fromEditor = quote('shopper', qty, undefined, color);
  expect(!!product.quote(sel).error).toBe(!allowed);
  expect(fromEditor?.total ?? null).toBe(allowed ? product.quote(sel).total : null);
  expect(calculatorPrintReference('shopper', color, qty, ['a6'])?.total).toBe(fromEditor?.total ?? null);
});

test('один коллаж остаётся одним нанесением при смене числа фотографий', () => {
  const withPhotos = (n: number) => {
    const doc = { productId: 'tshirt', color: 'white', elements: [
      { type: 'photoPrint', layout: 'collage', slots: Array.from({ length: n }, (_, asset) => ({ asset })) },
    ] };
    return editorQuote({ doc, quantity: 7, placements: [{ w: 240, h: 270 }] });
  };
  expect(withPhotos(1)?.total).toBeGreaterThan(0);
  expect(withPhotos(25)).toEqual(withPhotos(1));
});
