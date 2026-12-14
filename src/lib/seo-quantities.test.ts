import { describe, expect, it } from 'vitest';
import { tshirtOrder, type Print } from './tshirt-order';

const prints: Print[] = [
  { format: 'a5', place: 'front' },
  { format: 'a3', place: 'back' },
  { format: 'a4', place: 'both' },
];

describe('Границы тиража для футболки с несколькими нанесениями', () => {
  it.each([
    { qty: 1, blank: 750, workshopPrints: [1100, 420, 420, 420], ownPrints: [1265, 485, 485, 485] },
    { qty: 5, blank: 650, workshopPrints: [900, 315, 245, 245], ownPrints: [1035, 360, 280, 280] },
    { qty: 10, blank: 650, workshopPrints: [900, 315, 245, 245], ownPrints: [1035, 360, 280, 280] },
    { qty: 19, blank: 650, workshopPrints: [900, 315, 245, 245], ownPrints: [1035, 360, 280, 280] },
    { qty: 20, blank: 550, workshopPrints: [680, 230, 195, 195], ownPrints: [780, 265, 225, 225] },
    { qty: 49, blank: 550, workshopPrints: [680, 230, 195, 195], ownPrints: [780, 265, 225, 225] },
    { qty: 50, blank: 550, workshopPrints: [680, 230, 195, 195], ownPrints: [780, 265, 225, 225] },
  ])('тираж $qty: сумма калькулятора и позиция сметы', ({ qty, blank, workshopPrints, ownPrints }) => {
    const workshop = tshirtOrder({ model: 'adult', color: 'white', qty, prints });
    const own = tshirtOrder({ model: 'own', color: 'white', qty, prints });

    for (const [order, expectedBlank, expectedPrints] of [
      [workshop, blank, workshopPrints],
      [own, 0, ownPrints],
    ] as const) {
      const printsCost = expectedPrints.reduce((sum, amount) => sum + amount, 0);
      const unit = expectedBlank + printsCost;
      const total = qty * unit;

      expect(order).toMatchObject({
        blank: expectedBlank,
        printsCost,
        quote: { unit, total },
        item: { qty, unitPrice: unit, total },
      });
      expect(order.quote?.breakdown.map(({ amount }) => amount)).toEqual(
        expectedBlank ? [expectedBlank, ...expectedPrints] : expectedPrints,
      );
    }
  });

  it('тираж 51 со своей футболкой переходит на индивидуальный расчёт', () => {
    const order = tshirtOrder({ model: 'own', color: 'white', qty: 51, prints });
    expect(order.quote).toBeUndefined();
    expect(order.item).toMatchObject({
      qty: 51,
      unitPrice: 0,
      total: 0,
      note: 'Индивидуальный расчёт тиража',
    });
  });
});
