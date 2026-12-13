import { expect, test } from 'vitest';
import { defaultSelection, findProduct } from '@/data/pricing';
import { initialConfig, tshirtOrder } from './tshirt-order';
import { decodeEstimate, encodeEstimate } from './shared-estimate';
import type { EstimateItem } from './estimate';

function row(cat: string, id: string, qty = 1, options = {}) {
  const product = findProduct(cat, id)!;
  const sel = defaultSelection(product);
  sel.qty = qty;
  Object.assign(sel.options, options);
  const quote = product.quote(sel);
  return { title: 'Private', details: 'Do not share', qty, unitPrice: quote.unit, total: quote.total, calc: { cat, product: id, sel } };
}

test('несколько изделий по актуальному тарифу без частных данных и суммы в ссылке', () => {
  const shirt = tshirtOrder({ ...initialConfig, model: 'own', qty: 6, prints: [
    { place: 'front', format: 'a4' }, { place: 'both', format: 'a6' },
  ] }).item;
  const items = [shirt, row('mugs', 'mug', 1, { extras: ['mug-box'] }), row('gifts','puzzle-a5'), row('cards','business-cards',96)];
  const code = encodeEstimate(items)!;
  const data = atob(code.slice(3).replaceAll('-', '+').replaceAll('_', '/'));
  expect(data).not.toMatch(/Private|Do not share|total|unitPrice|details|title|fileName|contact/);
  const result = decodeEstimate(code)!;
  expect(result.map(r => r.total)).toEqual(items.map(i => i.total));
  expect(result[0].details).toContain('Левое плечо');
  expect(result[1].total).toBe(700);
  expect(encodeEstimate(result)).toBe(code);
});

test('макет конструктора преобразуется только в параметры прайса', () => {
  const design = { productId: 'mug', color: null, key: 'secret', placements: [] };
  const entry: EstimateItem = { id: 'secret', title: 'Private', details: 'Private', qty: 1, total: 650, unitPrice: 650, design };
  const code = encodeEstimate([entry])!;
  expect(decodeEstimate(code)?.[0]).toMatchObject({ total: 650, calc: { cat: 'mugs', product: 'mug' } });
  expect(JSON.stringify(decodeEstimate(code))).not.toMatch(/secret|Private|design/);
});

test('повреждённые или неизвестные данные не превращаются в заказ', () => {
  const valid = row('gifts','puzzle-a4');
  const stale = { ...valid, total: 1 };
  expect(encodeEstimate([valid, stale])).toBeNull();
  expect(encodeEstimate(Array(31).fill(valid))).toBeNull();
  expect(encodeEstimate([row('mugs','mug',1,{ private: 'text' })])).toBeNull();
  expect(encodeEstimate([row('mugs','mug',1,{ variant: 'no-such-size' })])).toBeNull();
  for (const raw of [['mugs','unknown',1,{},{}], ['gifts','puzzle-a5',0,{},{}],
    ['gifts','puzzle-a5',1,{extra:'whatever'},{}], ['gifts','puzzle-a5',2,{}, {},1]]) {
    expect(decodeEstimate('v1.' + btoa(JSON.stringify([raw])).replace(/=+$/, ''))).toBeNull();
  }
  expect(decodeEstimate('v1.abc!')).toBeNull();
  expect(decodeEstimate('v1.' + 'x'.repeat(32001))).toBeNull();
});

test('при повторе блокнота сохраняются 30 листов, прежние комплектации исключены', () => {
  const notebook = row('flyers', 'notebook', 20, { sheets: '30' });
  const result = decodeEstimate(encodeEstimate([notebook])!)![0];
  expect(result).toMatchObject({ total: notebook.total, calc: { sel: { options: { sheets: '30' } } } });
  expect(result.details).toContain('30 листов');
  expect(encodeEstimate([row('flyers', 'notebook', 20, { sheets: '40' })])).toBeNull();
  expect(encodeEstimate([row('flyers', 'notebook', 20, { cover: 'both' })])).toBeNull();
});
