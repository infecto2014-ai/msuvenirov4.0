import { expect, test } from 'vitest';
import { defaultSelection, findProduct } from '@/data/pricing';
import { editorQuote } from './editor-price';
import { editorForSelection } from './editor-links';

const quote = (productId: string, quantity: number, boxes = [{ w: 100, h: 140 }], color = 'white') =>
  editorQuote({ doc: { productId, color }, quantity, placements: boxes });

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
  expect(quote('mug', 50)?.total).toBe(15750);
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

