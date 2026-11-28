import { describe, expect, it } from 'vitest';
import { fromPreset, initialConfig, tshirtOrder } from './tshirt-order';
import { tshirt } from '@/data/garments/tshirt';

describe('Расчёт и смета футболок', () => {
  it('одна взрослая футболка и своя вещь с одним А6', () => {
    expect(tshirtOrder(initialConfig)).toMatchObject({ blank: 750, printsCost: 600, item: { unitPrice: 1350, total: 1350 } });
    expect(tshirtOrder({ ...initialConfig, model: 'own', color: 'red' })).toMatchObject({ min: 1, blank: 0, item: { total: 600, details: 'Только нанесение · А6 на груди' } });
  });
  it('командный пресет передаёт два размещения и ту же сумму в смету', () => {
    const preset = tshirt.presets!.find(p => p.qty === 20)!;
    const config = fromPreset(preset);
    expect(tshirtOrder(config)).toMatchObject({ blank: 550, printsCost: 646, item: {
      qty: 20, unitPrice: 1196, total: 23920, details: 'Синий · А6 на груди · А4 на спине',
      calc: { sel: { options: { place1: 'front', place2: 'back' } } },
    } });
  });
  it('минимум для цвета, до пяти принтов, индивидуальный тираж', () => {
    const prints = Array(5).fill({ format: 'a6', place: 'front' });
    expect(tshirtOrder({ ...initialConfig, color: 'red', prints })).toMatchObject({ min: 5, item: { qty: 5, unitPrice: 1980, total: 9900 } });
    expect(tshirtOrder({ ...initialConfig, qty: 51 }).item).toMatchObject({ qty: 51, total: 0, note: 'Индивидуальный расчёт тиража' });
  });
});
