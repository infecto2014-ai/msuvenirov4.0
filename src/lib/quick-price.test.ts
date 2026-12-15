import { expect, test } from 'vitest';
import { findProduct } from '@/data/pricing';
import { applyGarmentPreset } from '@/components/garment/garment-prints';
import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { quickPrices } from './quick-price';
import { textileUrlPreset } from './textile-url';
import { fromPreset, tshirtOrder } from './tshirt-order';
import { giftQuote } from './gift-sets';
import { decodeEstimate, encodeEstimate } from './shared-estimate';

test('шесть вариантов на главной совпадают с калькуляторами после перехода', () => {
  expect(quickPrices).toHaveLength(6);
  for (const entry of quickPrices) {
    const url = new URL(entry.href, 'https://test.local');
    const [cat, id] = url.searchParams.get('calc')!.split(':');
    const p = findProduct(cat, id)!;
    for (const [index, total] of entry.totals.entries()) {
      const qty = index + entry.min;
      url.searchParams.set('qty', String(qty));
      const preset = cat === 'textile' ? textileUrlPreset(url.search)! : objectUrlPreset(url.search, cat, [p])!;
      expect(preset.qty).toBe(qty);
      if (id === 'tshirt-unisex') expect(tshirtOrder(fromPreset(preset)).item.total).toBe(total);
      else {
        const sel = id === 'shopper' || id === 'hoodie' ? applyGarmentPreset(id, p, preset) : objectSelection(p, preset);
        expect(p.quote(sel).total).toBe(total);
      }
    }
  }
});

test('нельзя задать через ссылку цену, чужой товар или неверный тираж', () => {
  for (const qty of ['-2', '1.23', '12345678', 'NaN']) expect(textileUrlPreset('?calc=textile:hoodie&qty=' + qty)).toBeUndefined();
  const double = textileUrlPreset('?calc=textile:tshirt-unisex&qty=5&print1=a4&print2=a6')!;
  expect(fromPreset(double).prints.map(p => p.place)).toEqual(['front', 'back']);
  expect(textileUrlPreset('?calc=textile:mug&qty=2')).toBeUndefined();
  expect(textileUrlPreset('?calc=textile:shopper&qty=4&price=1&print1=a3&color=red')?.options).toEqual({ color: 'red' });
});

test('наборы передаются в корзину и ссылку целиком и без замены тиража', () => {
  for (const [id, expected, length] of [['team', 34000, 2], ['company', 9630, 2], ['photo', 7630, 1]] as const) {
    const set = giftQuote(id, 20)!;
    expect(set.total).toBe(expected);
    expect(set.rows).toHaveLength(length);
    const decoded = decodeEstimate(encodeEstimate(set.rows)!)!;
    expect(decoded.map(row => [row.qty, row.total])).toEqual(set.rows.map(row => [20, row.total]));
  }
  expect(giftQuote('company', 21)).toBeUndefined();
  expect(giftQuote('team', 51)).toBeUndefined();
  expect(giftQuote('photo', 301)).toBeUndefined();
  for (const n of [0, -1, 2.5, Infinity]) expect(giftQuote('photo', n)).toBeUndefined();
  expect(giftQuote('photo', 20, 380)).toMatchObject({ average: 380, within: false });
  expect(giftQuote('photo', 20, 382)?.within).toBe(true);
  expect(giftQuote('team', 20, 1700)?.within).toBe(true);
});
