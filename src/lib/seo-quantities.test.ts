import { describe, expect, it } from 'vitest';
import { tshirtOrder, type Print } from './tshirt-order';

const prints: Print[] = [
  { format: 'a5', place: 'front' },
  { format: 'a3', place: 'back' },
  { format: 'a4', place: 'both' },
];

describe('Границы тиража для футболки с несколькими нанесениями', () => {
  it.each([
    { qty: 1, blank: 750, workshopPrints: [1100, 420, 420, 420], ownPrints: [1270, 480, 480, 480] },
    { qty: 5, blank: 650, workshopPrints: [900, 320, 250, 250], ownPrints: [1040, 360, 280, 280] },
    { qty: 10, blank: 630, workshopPrints: [800, 270, 230, 230], ownPrints: [920, 310, 270, 270] },
    { qty: 19, blank: 570, workshopPrints: [690, 240, 200, 200], ownPrints: [790, 270, 230, 230] },
    { qty: 20, blank: 550, workshopPrints: [680, 230, 200, 200], ownPrints: [780, 270, 230, 230] },
    { qty: 49, blank: 550, workshopPrints: [680, 230, 200, 200], ownPrints: [780, 270, 230, 230] },
    { qty: 50, blank: 550, workshopPrints: [680, 230, 200, 200], ownPrints: [780, 270, 230, 230] },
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
