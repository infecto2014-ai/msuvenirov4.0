import { expect, test } from 'vitest';
import { defaultSelection, findProduct } from '@/data/pricing';
import { initialConfig, tshirtOrder } from './tshirt-order';
import { nextRun } from './next-run';

test('следующая ступень снижает цену штуки и сохраняет рост общей суммы', () => {
  const offer = (qty: number) => {
    const { item, product, quote } = tshirtOrder({ ...initialConfig, qty });
    return nextRun(product, item.calc!.sel, quote!);
  };
  expect(offer(1)).toEqual({ qty: 3, unit: 1220, total: 3660, saving: 0 });
  expect(offer(4)).toEqual({ qty: 5, unit: 1000, total: 5000, saving: 0 });
  expect(offer(5)?.qty).toBe(7);
  expect(offer(20)).toBeUndefined();
});

test('принты сопоставляются с местами до сортировки, скидка и округление учитывают свою вещь', () => {
  const { quote } = tshirtOrder({ ...initialConfig, qty: 5, model: 'own', prints: [
    { place: 'both', format: 'a6' }, { place: 'back', format: 'a4' },
  ] });
  expect(quote?.breakdown).toMatchObject([
    { printIndex: 2, amount: 750 },
    { printIndex: 0, amount: 280, discount: { percent: 30, original: 400 } },
    { printIndex: 1, amount: 280, discount: { percent: 30, original: 400 } },
  ]);
});

test('предложение на кружки сохраняет упаковку и исключает неподтверждённую сумму', () => {
  const product = findProduct('mugs', 'mug')!;
  const sel = defaultSelection(product);
  sel.options.extras = ['mug-box'];
  const quote = product.quote(sel);
  const offer = nextRun(product, sel, quote)!;
  expect(offer.total).toBe(product.quote({ ...sel, qty: offer.qty }).total);
  expect(nextRun(product, sel, { ...quote, from: true })).toBeUndefined();
  expect(nextRun(product, sel, { ...quote, next: { qty: 301, unit: 1 } })).toBeUndefined();
});

test('предложение на 17 наборов показывает целые рубли без пересчёта суммы по округлённой ставке', () => {
  const product = findProduct('stickers', 'sticker-pack')!;
  const sel = { ...defaultSelection(product), qty: 10, dims: { w: 3, h: 3 } };
  const offer = nextRun(product, sel, product.quote(sel));
  expect(offer).toMatchObject({ qty: 17, unit: 256, total: 4350 });
  const selected = product.quote({ ...sel, qty: 17 });
  expect(selected).toMatchObject({ unit: 256, total: 4350, breakdown: [{ per: 'заказ', amount: 4350 }] });
});
