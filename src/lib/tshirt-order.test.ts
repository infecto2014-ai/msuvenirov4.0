import { describe, expect, it } from 'vitest';
import { fromPreset, initialConfig, tshirtOrder } from './tshirt-order';
import { tshirt } from '@/data/garments/tshirt';

describe('Расчёт и смета футболок', () => {
  it('одна взрослая футболка и своя вещь с одним А6', () => {
    expect(tshirtOrder(initialConfig)).toMatchObject({ blank: 750, printsCost: 600, item: { unitPrice: 1350, total: 1350 } });
    expect(tshirtOrder({ ...initialConfig, model: 'own', color: 'red' })).toMatchObject({ min: 1, blank: 0, item: { total: 690, details: 'Только нанесение · А6 на груди' } });
  });
  it('командный пресет передаёт два размещения и ту же сумму в смету', () => {
    const preset = tshirt.presets!.find(p => p.qty === 20)!;
    const config = fromPreset(preset);
    expect(tshirtOrder(config)).toMatchObject({ blank: 550, printsCost: 650, item: {
      qty: 20, unitPrice: 1200, total: 24000, details: 'Синий · А6 на груди · А4 на спине',
      calc: { sel: { options: { place1: 'front', place2: 'back' } } },
    } });
  });
  it('минимум для цвета, до пяти принтов, индивидуальный тираж', () => {
    const prints = Array(5).fill({ format: 'a6', place: 'front' });
    expect(tshirtOrder({ ...initialConfig, color: 'red', prints })).toMatchObject({ min: 5, item: { qty: 5, unitPrice: 2000, total: 10000 } });
    expect(tshirtOrder({ ...initialConfig, qty: 51 }).item).toMatchObject({ qty: 51, total: 0, note: 'Индивидуальный расчёт тиража' });
  });
});

it('два плеча занимают две позиции прайса, отдельные плечи остаются независимыми', () => {
  const config = fromPreset({ product: 'tshirt-unisex', qty: 1, options: {
    print1: 'a3', place1: 'both', print2: 'a4', place2: 'back',
    print3: 'a4', place3: 'left', print4: 'a5', place4: 'right',
  } });
  const { item, printsCost } = tshirtOrder(config);
  expect(printsCost).toBe(800 + 4 * 420);
  expect(item.details).toBe('Белый · А6 на двух плечах · А4 на спине · А6 на левом плече · А6 на правом плече');
  const { product, sel } = item.calc!;
  expect(sel.options).toMatchObject({ print1: 'a6', place1: 'left', print2: 'a6', place2: 'right', print5: 'a6' });
  expect(fromPreset({ product, ...sel })).toEqual(config);
  expect(() => tshirtOrder({ ...config, prints: [...config.prints, ...initialConfig.prints] })).toThrow(RangeError);
});
