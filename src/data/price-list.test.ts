import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { categories, defaultSelection, findProduct, rub } from './pricing';
import { runBounds, sections } from './price-list';

const services = sections.flatMap(group => group.items);
const tables = services.flatMap(item => [...item.main, ...(item.more ?? [])]);
const byId = (id: string) => services.find(item => item.id === id)!;

test('каждое изделие представлено в прайсе, у каждого раздела свой баннер и есть открытая таблица', () => {
  const productIds = categories.flatMap(group => group.products.map(item => item.id));
  expect(new Set(tables.flatMap(table => table.productIds))).toEqual(new Set(productIds));
  expect(new Set(services.map(service => service.id)).size).toBe(services.length);
  for (const service of services) {
    expect(existsSync('public/img/price/' + service.id + '.webp')).toBe(true);
    expect(service.main.length).toBeGreaterThan(0);
  }
  for (const table of tables) {
    expect(table.rows.length).toBeGreaterThan(0);
    for (const row of table.rows) expect(row.cells).toHaveLength(table.columns.length);
  }
});

test('готовое изделие, своя вещь и добавочный принт совпадают с калькулятором на границах тиражей', () => {
  for (const id of ['futbolki', 'hudi', 'polo', 'kepki', 'shoppery']) {
    const service = byId(id);
    const [main] = service.main;
    const [own, extra, ownExtra] = service.more!;
    const p = findProduct('textile', main.productIds[0])!;
    const formats = p.options!.find(o => o.id === 'print1')!.choices;
    for (const [i, { id: format }] of formats.entries()) {
      runBounds(main).forEach((range, j) => {
        for (const qty of [range!.min, range!.max]) {
          for (const blank of ['ours', 'own']) {
            const options = { ...defaultSelection(p).options, blank, print1: format, print2: format };
            const quote = p.quote({ qty, options, dims: {} });
            const ready = (blank === 'own' ? own : main).rows[i].cells[j];
            const next = (blank === 'own' ? ownExtra : extra).rows[i].cells[j];
            const addition = quote.breakdown.find(line => line.printIndex === 1)!.amount;
            expect(next).toBe('+' + rub(addition));
            expect(ready).toBe(rub(quote.unit - addition));
          }
        }
      });
    }
  }
});

test('подсветка учитывает дискретные тиражи, соседние ступени и верхнюю границу', () => {
  const column = (id: string, qty: number) => runBounds(byId(id).main[0]).findIndex(r => r && r.min <= qty && qty <= r.max);
  expect(column('vizitki', 96)).toBe(1);
  expect(column('vizitki', 97)).toBe(-1);
  expect(column('kruzhki', 10)).toBe(2);
  expect(column('kruzhki', 49)).toBe(-1);
  expect(column('kruzhki', 200)).toBe(4);
  expect(column('kruzhki', 50)).toBe(3);
  expect(column('kruzhki', 301)).toBe(-1);
  expect(column('polo', 50)).toBe(-1);
  expect(column('bannery', 1)).toBe(-1);
});
