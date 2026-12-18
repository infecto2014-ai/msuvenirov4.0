import { expect, test } from 'vitest';
import { applyGarmentPreset, garmentEstimateSelection } from '@/components/garment/garment-prints';
import { activeTile, tileItemName } from '@/lib/calc-preset';
import { cartEditUrl } from '@/lib/cart-edit';
import { findProduct, OWN_PRINT_SURCHARGE_PERCENT, rub } from '../pricing';
import { ownClothing as page } from './own';
import { garmentWorks, presetPrice } from './select';

test('цены в описании и ответах соответствуют примерам на одежде заказчика', () => {
  const [chest, back, pair] = page.presets;
  expect(chest).toMatchObject({ qty: 1, options: { print1: 'a6' } });
  expect(back).toMatchObject({ qty: 1, options: { print1: 'a4' } });
  expect(pair).toMatchObject({ qty: 2, options: { print1: 'a6', print2: 'a4' } });
  const answers = page.faq!.map(({ a }) => a).join(' ');
  for (const preset of [chest, back]) {
    const price = rub(presetPrice(preset, page.calc.category).total);
    expect(page.description).toContain(price);
    expect(answers).toContain(price);
  }
  expect(answers).toContain(`${OWN_PRINT_SURCHARGE_PERCENT}%`);
  const quote = presetPrice(pair, page.calc.category);
  expect(answers).toContain(rub(quote.unit));
  expect(answers).toContain(rub(quote.total));
});

test('каждый пример печати на своей вещи восстанавливается в том же калькуляторе', () => {
  const { category, tiles } = page.calc;
  for (const preset of page.presets) {
    const product = findProduct(category, preset.product)!;
    const sel = applyGarmentPreset('own', product, preset);
    const tile = activeTile(tiles, product.id, sel.options);
    expect(tile?.own).toBe(true);
    const quote = product.quote(sel);
    expect(quote.error).toBeFalsy();
    expect(presetPrice(preset, category)).toEqual({ unit: quote.unit, total: quote.total });
    const row = { id: 'check', title: tileItemName(tile, product), details: '', qty: sel.qty, unitPrice: quote.unit,
      total: quote.total, calc: { cat: category, product: product.id, sel } };
    expect(cartEditUrl(row)).toBe(page.slug + '?edit=check#calc');
    expect(garmentEstimateSelection(row, category, tiles)).toEqual(row.calc);
    expect(garmentEstimateSelection({ ...row, title: 'Своя форма' }, category, tiles)).toBeUndefined();
  }
  expect(garmentWorks(page).map(w => w.src)).toEqual(page.works);
});
