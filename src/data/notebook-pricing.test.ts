import { describe, expect, test } from 'vitest';
import { defaultSelection, findProduct, NOTEBOOK_SHEETS, qtyLabels, rub, type Selection } from './pricing';

const notebook = findProduct('flyers', 'notebook')!;
const digital = findProduct('flyers', 'flyers')!;
const cards = findProduct('cards', 'business-cards')!;
const selection = (options: Selection['options'], qty: number): Selection => ({ options, qty, dims: {} });

describe('полиграфия по прайсу «Руны»', () => {
  test('цена за штуку всегда округляется до рубля до умножения на тираж', () => {
    expect(digital.quote(selection({ format: 'a4', sides: 's', paper: 'thin' }, 50))).toMatchObject({ unit: 38, total: 1900 });
    expect(digital.quote(selection({ format: 'a3', sides: 's', paper: 'thin' }, 20))).toMatchObject({ unit: 69, total: 1380 });
    expect(digital.quote(selection({ format: 'euro', sides: 's', paper: 'thin' }, 200))).toMatchObject({ unit: 13, total: 2600 });
    expect(digital.fromPrice).toBe(9);
  });

  test('первый тираж — строгий минимум для каждого формата, промежуточный возможен по запросу', () => {
    for (const [format, first] of [['a3', 1], ['a4', 1], ['a5', 4], ['euro', 6], ['a6', 8]] as const) {
      for (const sides of ['s', 'd']) {
        const sel = selection({ format, sides }, first);
        const runs = format === 'a4' ? [1, 2, 20, 50, 100, 200] : [first, 20, 50, 100, 200];
        expect(digital.qtyFor!(sel)).toMatchObject({ presets: runs, min: first, orderMin: first });
        expect(digital.quote(sel).error).toBeUndefined();
        expect(digital.quote({ ...sel, qty: first - 1 })).toMatchObject({ unit: 0, total: 0, error: `Минимальный тираж — ${first} шт.` });
        for (const qty of [first + 2, 199, 201, 250, 2000]) {
          expect(digital.quote({ ...sel, qty })).toMatchObject({ unit: 0, total: 0, error: expect.stringContaining('индивидуальный') });
        }
      }
    }
    expect(digital.table!.rows.map(row => row.label)).toContain('А5, 115–200 г/м², 2 стороны');
    expect(notebook.qty.orderMin).toBe(1);
    expect(cards.qty.orderMin).toBe(1);
  });

  test('один лист А4 стоит ровно половину заказа из двух листов для каждой конфигурации', () => {
    for (const paper of ['thin', 'thick']) {
      for (const sides of ['s', 'd']) {
        const sel = selection({ format: 'a4', sides, paper }, 2);
        const two = digital.quote(sel);
        const one = digital.quote({ ...sel, qty: 1 });
        expect(one.error).toBeUndefined();
        expect(one.unit).toBe(two.unit);
        expect(one.total).toBe(two.total / 2);
      }
    }
  });

  test.each([
    ['thin', 's', [14, 13, 12, 10, 9]],
    ['thin', 'd', [21, 19, 17, 15, 14]],
    ['thick', 's', [24, 22, 20, 18, 16]],
    ['thick', 'd', [38, 35, 32, 28, 25]],
  ] as const)('А6 — половина округлённой цены А5: %s, %s', (paper, sides, expected) => {
    const runs = [8, 20, 50, 100, 200];
    const options = { format: 'a6', paper, sides };
    expect(digital.ladder!(selection(options, 8)).map(item => item.price)).toEqual(expected);
    for (const [index, qty] of runs.entries()) {
      const a5 = digital.quote(selection({ format: 'a5', paper, sides }, qty === 8 ? 4 : qty));
      const a6 = digital.quote(selection(options, qty));
      expect(a6.unit).toBe(Math.round(a5.unit / 2));
      expect(a6.total).toBe(Math.round(expected[index] * qty / 10) * 10);
    }
  });

  test('прайс, минимальная цена и расчёт совпадают во всех вариантах и тиражах', () => {
    for (const product of [digital, cards, notebook]) {
      let selections = [defaultSelection(product)];
      for (const group of product.options!) {
        selections = selections.flatMap(sel => group.choices.map(choice => ({ ...sel, options: { ...sel.options, [group.id]: choice.id } })));
      }
      const variants = new Set<string>();
      const prices: number[] = [];
      for (const sel of selections) {
        const ladder = product.ladder!(sel);
        const counts = ladder.map(t => t.from);
        const config = product.qtyFor!(sel);
        expect(config.presets).toEqual(counts);
        expect(qtyLabels(counts, config)).toEqual(counts.map(count => `${count} шт`));
        for (const rate of ladder) {
          const quote = product.quote({ ...sel, qty: rate.from });
          expect(quote.error).toBeUndefined();
          expect(quote.unit).toBe(rate.price);
          expect(Number.isInteger(quote.unit)).toBe(true);
          expect(quote.total).toBe(Math.round(quote.unit * rate.from / 10) * 10);
          const label = quote.breakdown[0].label;
          variants.add(label);
          const row = product.table!.rows.find(item => item.label === label)!;
          const column = rate.from + ' шт';
          expect(row.cells[product.table!.columns.indexOf(column)]).toBe(rub(quote.unit));
          expect(row.roundedTotals?.[column]).toBe(quote.unit * rate.from === quote.total ? undefined : quote.total);
          prices.push(quote.unit);
        }
      }
      expect(product.table!.rows.map(row => row.label).sort()).toEqual([...variants].sort());
      expect(product.fromPrice).toBe(Math.min(...prices));
    }
  });
});

describe('блокноты на металлической пружине', () => {
  test('30 листов и точные цены по формату и количеству', () => {
    expect(NOTEBOOK_SHEETS).toBe(30);
    expect(notebook.short).toContain('30 листов');
    const runs = [20, 50, 100, 200, 300];
    expect(notebook.qty.presets).toEqual(runs);
    for (const [variant, expected] of Object.entries({ a5: [150, 110, 100, 100, 80], a6: [90, 80, 70, 70, 60] })) {
      expect(runs.map(qty => notebook.quote(selection({ variant }, qty)).unit)).toEqual(expected);
    }
    expect(notebook.fromPrice).toBe(60);
  });

  test('ни прежняя комплектация, ни неопубликованный тираж не получают цену нового блокнота', () => {
    for (const cover of ['front', 'both']) {
      const sel = selection({ variant: 'a5', cover }, 20);
      expect(notebook.quote(sel)).toMatchObject({ unit: 0, total: 0, error: expect.stringContaining('индивидуально') });
      expect(notebook.ladder!(sel)).toEqual([]);
    }
    expect(notebook.quote(selection({ variant: 'a5', sheets: '40' }, 20))).toMatchObject({ unit: 0, total: 0, error: expect.stringContaining('40 листов') });
    expect(notebook.quote(selection({ variant: 'a5', sheets: '30' }, 20)).total).toBe(3000);
    for (const qty of [0, 10, 20.5, 30, 301, NaN]) expect(notebook.quote(selection({ variant: 'a5' }, qty)).error).toBeTruthy();
    expect(notebook.quote(selection({ variant: 'a4' }, 20)).error).toBeDefined();
  });
});
