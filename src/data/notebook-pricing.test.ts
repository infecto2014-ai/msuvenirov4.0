import { describe, expect, test } from 'vitest';
import { defaultSelection, findProduct, NOTEBOOK_SHEETS, qtyLabels, rub, type Selection } from './pricing';

const notebook = findProduct('flyers', 'notebook')!;
const digital = findProduct('flyers', 'flyers')!;
const cards = findProduct('flyers', 'gloss-cards')!;
const selection = (options: Selection['options'], qty: number): Selection => ({ options, qty, dims: {} });

describe('полиграфия по прайсу «Руны»', () => {
  test('цена за штуку всегда округляется до рубля до умножения на тираж', () => {
    expect(digital.quote(selection({ format: 'a4', sides: 's', paper: 'thin' }, 50))).toMatchObject({ unit: 38, total: 1900 });
    expect(digital.quote(selection({ format: 'a3', sides: 's', paper: 'thin' }, 20))).toMatchObject({ unit: 69, total: 1380 });
    expect(digital.quote(selection({ format: 'euro', sides: 's', paper: 'thin' }, 200))).toMatchObject({ unit: 13, total: 2600 });
    expect(digital.fromPrice).toBe(13);
  });

  test('малый тираж зависит от формата и стороны печати, остальные числа индивидуально', () => {
    for (const [format, oneSide, bothSides] of [['a3', 1, 1], ['a4', 2, 2], ['a5', 4, 4], ['euro', 6, 6], ['a6', 8, 6]] as const) {
      for (const [sides, first] of [['s', oneSide], ['d', bothSides]] as const) {
        const sel = selection({ format, sides }, first);
        expect(digital.qtyFor!(sel).presets).toEqual([first, 20, 50, 100, 200]);
        expect(digital.quote(sel).error).toBeUndefined();
        for (const qty of [first + 1, 199, 201, 250, 2000]) {
          expect(digital.quote({ ...sel, qty })).toMatchObject({ unit: 0, total: 0, error: expect.any(String) });
        }
      }
    }
    expect(digital.table!.rows.map(row => row.label)).toContain('А5, 115–200 г/м², 2 стороны');
  });

  test('визитки с фольгой включают обе округлённые услуги, только по трём тиражам', () => {
    expect(cards.quote(selection({ sides: 'd', foil: 'none' }, 48))).toMatchObject({ unit: 13, total: 624 });
    expect(cards.fromPrice).toBe(5);
    for (const foil of ['gold', 'silver', 'blue']) {
      const sel = selection({ sides: 's', foil }, 96);
      expect(cards.qtyFor!(sel).presets).toEqual([96, 192, 288]);
      expect(cards.quote(sel)).toMatchObject({ unit: 14, total: 1344 }); // 6,50 + 6,50 → 7 + 7
      expect(cards.quote({ ...sel, qty: 48 }).error).toBeDefined();
    }
    expect(cards.quote(selection({ foil: 'unknown' }, 96)).error).toBeDefined();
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
          expect(quote.total).toBe(quote.unit * rate.from);
          const label = quote.breakdown[0].label;
          variants.add(label);
          const row = product.table!.rows.find(item => item.label === label)!;
          expect(row.cells[product.table!.columns.indexOf(`${rate.from} шт`)]).toBe(rub(quote.unit));
          prices.push(quote.unit);
        }
      }
      expect(product.table!.rows.map(row => row.label).sort()).toEqual([...variants].sort());
      expect(product.fromPrice).toBe(Math.min(...prices));
    }
  });
});

describe('блокноты на металлической пружине', () => {
  test('40 листов и точные цены по формату и количеству', () => {
    expect(NOTEBOOK_SHEETS).toBe(40);
    expect(notebook.short).toContain('40 листов');
    const runs = [20, 50, 100, 200, 300];
    expect(notebook.qty.presets).toEqual(runs);
    for (const [variant, expected] of Object.entries({ a5: [150, 110, 100, 95, 80], a6: [85, 75, 70, 65, 60] })) {
      expect(runs.map(qty => notebook.quote(selection({ variant }, qty)).unit)).toEqual(expected);
    }
    expect(notebook.fromPrice).toBe(60);
  });

  test('ни прежняя комплектация, ни неопубликованный тираж не получают цену нового блокнота', () => {
    for (const cover of ['front', 'both']) {
      const sel = selection({ variant: 'a5', cover }, 20);
      expect(notebook.quote(sel)).toMatchObject({ unit: 0, total: 0, error: expect.stringContaining('30 листов') });
      expect(notebook.ladder!(sel)).toEqual([]);
    }
    for (const qty of [0, 10, 20.5, 30, 301, NaN]) expect(notebook.quote(selection({ variant: 'a5' }, qty)).error).toBeTruthy();
    expect(notebook.quote(selection({ variant: 'a4' }, 20)).error).toBeDefined();
  });
});
