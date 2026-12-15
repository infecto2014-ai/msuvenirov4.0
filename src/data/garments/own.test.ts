import { expect, test } from 'vitest';
import { applyGarmentPreset, garmentEstimateSelection } from '@/components/garment/garment-prints';
import { activeTile, tileItemName } from '@/lib/calc-preset';
import { cartEditUrl } from '@/lib/cart-edit';
import { findProduct } from '../pricing';
import { ownClothing as page } from './own';
import { garmentWorks, presetPrice } from './select';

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
