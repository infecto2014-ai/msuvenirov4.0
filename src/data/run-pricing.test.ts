import { expect, test } from 'vitest';
import { categories, defaultSelection, findProduct, mugBoxPrice, type Product, type Selection } from './pricing';

function checkRuns(product: Product, options: Selection['options']) {
  const sel = defaultSelection(product);
  Object.assign(sel.options, options);
  let previous = 0, unit = Infinity;
  for (let qty = Math.max(product.qty.min, product.minQty?.(sel) ?? 1); qty <= product.qty.max; qty++) {
    const q = product.quote({ ...sel, qty });
    if (q.error || !(q.total > previous && q.unit <= unit && q.unit > 0) || q.total % 10 || q.unit % 10 ||
      q.breakdown.some(line => line.amount % 10) ||
      q.breakdown.reduce((sum, line) => sum + line.amount * (line.per === 'заказ' ? 1 : qty), 0) !== q.total) {
      throw new Error(JSON.stringify({ product: product.id, options, qty, unit, previous, q }));
    }
    previous = q.total;
    unit = q.unit;
  }
}

test('на каждом тираже кружек и значков сумма растёт, средняя цена не растёт, строки сходятся до рубля', () => {
  for (const c of categories.filter(c => ['mugs', 'badges'].includes(c.id))) {
    for (const p of c.products) {
      for (const variant of p.options?.find(g => g.id === 'variant')?.choices ?? [{ id: 'white' }]) {
        checkRuns(p, { variant: variant.id });
        if (p.id === 'mug') checkRuns(p, { variant: variant.id, extras: ['mug-box'] });
      }
    }
  }
});

test('промежуточный тираж и коробки считаются по точной сумме, контрольные тиражи сохраняют тариф', () => {
  const mug = findProduct('mugs', 'mug')!;
  const quote = (qty: number, extras: string[] = []) => mug.quote({ qty, options: { variant: 'white', extras }, dims: {} });
  expect([1, 4, 5, 10, 20, 50, 199, 200, 300].map(n => quote(n).total))
    .toEqual([650, 1850, 2250, 3500, 6630, 16000, 49770, 50000, 75000]);
  expect(quote(4, ['mug-box'])).toMatchObject({ unit: 460 + mugBoxPrice, total: 1850 + 4 * mugBoxPrice });
});

test('каждый тираж DTF, от одного до пяти нанесений и изделия заказчика', () => {
  checkRuns(findProduct('transfers', 'dtf-sheet')!, {});
  for (const p of categories.find(c => c.id === 'textile')!.products) {
    if (p.id.endsWith('-sub') || p.id === 'sub-print') continue;
    const groups = p.options!.filter(g => /^print\d$/.test(g.id));
    for (const blank of p.options!.find(g => g.id === 'blank')?.choices ?? [{ id: 'ours' }]) {
      for (const format of groups[0].choices.filter(c => c.id !== 'none')) {
        const options: Selection['options'] = { blank: blank.id };
        for (const group of groups) {
          options[group.id] = format.id;
          checkRuns(p, options);
        }
      }
    }
  }
});

test('для каждого тиража сублимационных листов А4 заказ вдвое дешевле А3', () => {
  const sheets = findProduct('transfers', 'sub-sheet')!;
  for (const variant of ['a3', 'a4']) checkRuns(sheets, { variant });
  for (let qty = 1; qty <= sheets.qty.max; qty++) {
    const total = (variant: string) => sheets.quote({ qty, options: { variant }, dims: {} }).total;
    expect(total('a3')).toBe(2 * total('a4'));
  }
});

test('миллиметры сохраняются в расчёте винила и плёнки, а для дешёвых наклеек указана сумма партии', () => {
  const vinyl = findProduct('stickers', 'vinyl-sticker')!;
  const film = findProduct('wide', 'wide-print')!;
  expect(vinyl.quote({ ...defaultSelection(vinyl), qty: 300, dims: { w: 12.3, h: 8.7 } }))
    .toMatchObject({ unit: 21, total: 6420, breakdown: [{ per: 'заказ', amount: 6420 }] });
  expect(vinyl.quote({ ...defaultSelection(vinyl), qty: 5000, dims: { w: 1, h: 1 } }))
    .toMatchObject({ total: 1000, breakdown: [{ per: 'заказ', amount: 1000 }] });
  const quote = film.quote({ ...defaultSelection(film), qty: 3, dims: { w: 33.3, h: 45.7 } });
  expect(quote).toMatchObject({ unit: 160, total: 480 });
  expect(quote.breakdown[0].label).toContain('0,152181 м²');
});
