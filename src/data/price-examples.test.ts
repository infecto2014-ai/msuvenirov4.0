import { expect, test } from 'vitest';
import { priceGroups } from './price-examples';
import { applyPreset } from '../lib/calc-preset';
import { defaultSelection, findProduct } from './pricing';
import { reviews } from './reviews';
import { site } from './site';

test('суммы на странице цен совпадают с расчётом за весь тираж', () => {
  const rows = priceGroups.flatMap(group => group.items);
  expect(new Set(rows.map(row => row.path)).size).toBe(rows.length);
  const shirt = findProduct('textile', 'tshirt-unisex')!;
  const selection = defaultSelection(shirt);
  for (const [index, blank] of ['ours', 'own'].entries()) {
    const quote = shirt.quote({ ...selection, qty: 1, options: { ...selection.options, blank, color: 'white', print1: 'a6' } });
    expect(rows[index].total).toBe(quote.total);
  }
  expect(new URL(rows[1].path, site.url).searchParams.get('blank')).toBe('own');
  expect(rows[1].path.endsWith('#tshirt-calc')).toBe(true);
  for (const row of rows) {
    expect(row.total).toBeGreaterThan(0);
    const params = new URL(row.path, site.url).searchParams;
    expect(params.get('qty')).toBe(String(row.qty));
    const [category, id] = params.get('calc')!.split(':');
    const product = findProduct(category, id)!;
    expect(product.id).toBe(id);
    const selected = applyPreset(product, { qty: Number(params.get('qty')), options: Object.fromEntries(params) });
    expect(product.quote(selected).total).toBe(row.total);
  }
});

test('каждый опубликованный отзыв связан с площадкой и датой, у оценок есть дата сверки', () => {
  for (const review of reviews) {
    expect(review.date?.trim()).toBeTruthy();
    expect(site.ratings.some(item => item.platform === review.source)).toBe(true);
  }
  for (const rating of site.ratings) {
    expect(new Date(rating.checked).toISOString().slice(0, 10)).toBe(rating.checked);
    expect(new URL(rating.href).protocol).toBe('https:');
  }
});
