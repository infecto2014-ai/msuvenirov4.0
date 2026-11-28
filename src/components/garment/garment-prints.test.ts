import { expect, test } from 'vitest';
import { findProduct } from '@/data/pricing';
import type { EstimateItem } from '@/lib/estimate';
import { applyGarmentPreset, garmentEstimateSelection, printFormats, printGroups, zoneList } from './garment-prints';

const hoodie = findProduct('textile', 'hoodie')!;
const shopper = findProduct('textile', 'shopper')!;
const cap = findProduct('textile', 'cap')!;

test('восстанавливает формат, расположение и тираж худи из сохранённой сметы', () => {
  const selection = applyGarmentPreset('hoodie', hoodie, {
    options: { blank: 'own', print1: 'a3', place1: 'hood', print2: 'a5', place2: 'sleeve', print3: 'a6', place3: 'right-sleeve' },
    qty: 20,
  });
  expect(selection.qty).toBe(20);
  expect(selection.options).toMatchObject({
    blank: 'own', print1: 'a3', place1: 'hood', print2: 'a5', place2: 'sleeve', print3: 'a6', place3: 'right-sleeve',
  });
});

test('учитывает зоны готового варианта, пустые места и сохранённые стороны', () => {
  const selection = applyGarmentPreset('shopper', shopper, {
    options: { print1: 'a4', place1: 'front', print2: 'a6', place2: 'back' },
    printZones: ['back'],
  });
  expect(selection.options).toMatchObject({ print1: 'a4', place1: 'back', print2: 'a6', place2: 'front' });
  expect(applyGarmentPreset('hoodie', hoodie, {
    options: { print1: 'none', print2: 'a5', place2: 'hood' },
  }).options).toMatchObject({ print1: 'none', print2: 'a5', place2: 'hood' });
});

test('бейсболка: восстанавливает тираж для индивидуального расчёта и показывает только зоны панелей', () => {
  const selection = applyGarmentPreset('cap', cap, { options: { print1: 'a6', place1: 'back' }, qty: 130 });
  expect(selection.qty).toBe(130);
  expect(selection.options).toMatchObject({ print1: 'a6', place1: 'back' });
  expect(zoneList('cap', cap.id).map(zone => zone.id)).toEqual(['front', 'side', 'back']);
  expect(printGroups(cap)).toHaveLength(4);
  expect(printGroups(cap)[0].choices.map(format => format.id).filter(id => id !== 'none')).toEqual(['a6']);
});

test('А6 для плеча хлопковой футболки не сужает выбор на худи и своей форме', () => {
  const cotton = findProduct('textile', 'tshirt-unisex')!;
  const own = findProduct('textile', 'own-item')!;
  const shoulders = zoneList('sport', cotton.id).slice(2);
  expect(shoulders.map(zone => zone.id)).toEqual(['left', 'right']);
  shoulders.forEach(zone => expect(printFormats(cotton, zone).map(format => format.id)).toEqual(['a6']));
  expect(printGroups(cotton)).toHaveLength(5);
  expect(printFormats(hoodie, { id: 'sleeve', label: 'Рукав' }).map(format => format.id)).toContain('a3');
  expect(printFormats(own, { id: 'shorts', label: 'Шорты' }).map(format => format.id)).toContain('a3');
  expect(applyGarmentPreset('sport', cotton, {
    options: { print1: 'a3', place1: 'sleeve', print2: 'a4', place2: 'right' },
  }).options).toMatchObject({ print1: 'a6', place1: 'left', print2: 'a6', place2: 'right' });
});

test('хлопковый шоппер и шоппер для сублимации сохраняют свои пределы формата', () => {
  const sub = findProduct('textile', 'shopper-sub')!;
  expect(printFormats(shopper).map(format => format.id)).toEqual(['a6', 'a5', 'a4']);
  expect(printFormats(sub).map(format => format.id)).toEqual(['a6', 'a5', 'a4', 'a3']);
  expect(printGroups(shopper)).toHaveLength(2);
  expect(printGroups(sub)).toHaveLength(2);
});

test('смета открывает совместимый товар и отличает свою форму от спецодежды', () => {
  const sport = [
    { id: 'own', label: 'Своя форма', product: 'own-item', own: true },
    { id: 'cotton', label: 'Футболка хлопковая', product: 'tshirt-unisex' },
  ];
  const row: EstimateItem = {
    id: 'estimate-row', title: 'Своя форма', details: '', qty: 1, unitPrice: 600, total: 600,
    calc: { cat: 'textile', product: 'own-item', sel: { qty: 1, dims: {}, options: { print1: 'a6', place1: 'shorts' } } },
  };
  expect(garmentEstimateSelection(row, 'textile', sport)).toBe(row.calc);
  expect(garmentEstimateSelection({ ...row, title: 'Своя спецодежда' }, 'textile', sport)).toBeUndefined();
  expect(garmentEstimateSelection(row, 'transfers', sport)).toBeUndefined();
  const ownTshirt = {
    ...row, calc: { ...row.calc!, product: 'tshirt-unisex', sel: { qty: 1, dims: {}, options: { blank: 'own' } } },
  };
  expect(garmentEstimateSelection(ownTshirt, 'textile', sport)).toBeUndefined();
  expect(garmentEstimateSelection({ ...row, calc: { ...row.calc!, product: 'cap' } }, 'textile', sport)).toBeUndefined();
});
