import { personalSets } from './gift-sets';
import { expect, test } from 'vitest';
import { withEditorSizes, editorSizes, deliveryMessage, orderPreferences, sizeSummary, sizeLabels } from './order-options';
import { encodeEstimate, decodeEstimate } from './shared-estimate';
import { tshirtOrder, initialConfig } from './tshirt-order';

test('доставка с учётом точной границы', () => {
  expect(deliveryMessage(1350)).toMatch(/3\s650 ₽/);
  expect(deliveryMessage(4999)).toContain('1 ₽');
  for (const sum of [5000, 10000]) expect(deliveryMessage(sum)).toContain('бесплатна');
});
test('сетка должна совпадать с тиражом и моделью', () => {
  const values = { S:3, M:10, L:7 };
  expect(sizeSummary('tshirt-unisex', values, 20)).toBe('S × 3, M × 10, L × 7');
  expect(sizeSummary('tshirt-unisex', values, 21)).toBeNull();
  expect(sizeSummary('tshirt-kids', values, 20)).toBeNull();
  expect(sizeSummary('polo', { S:1.5, M:0.5 }, 2)).toBeNull();
  expect(sizeLabels('hoodie')).toContain('M–L');
  expect(sizeSummary('tshirt-kids', { 128:1 }, 1)).toBe('128');
});
test('ссылка сохраняет распределение без свободного текста', () => {
  const { item } = tshirtOrder({ ...initialConfig, qty:20 });
  item.sizes = { S:3, M:10, L:7 };
  expect(decodeEstimate(encodeEstimate([item])!)?.[0].details).toContain('S × 3, M × 10, L × 7');
});
test('данные получения попадают в заявку', () => {
  expect(orderPreferences('2027-01-03','Самовывоз','MAX')).toBe('Нужно к 03.01.2027\nПолучение: Самовывоз\nСвязь: MAX');
  expect(orderPreferences('', '', '')).toBe('');
});

test('личные наборы используют актуальные цены и переносятся в корзину', () => {
  expect(personalSets.map(set => set.name)).toEqual(['Паре', 'Папе', 'Учителю']);
  for (const set of personalSets) {
    expect(set.rows.reduce((sum, item) => sum + item.qty, 0)).toEqual(2);
    const restored = decodeEstimate(encodeEstimate(set.rows)!);
    expect(restored?.map(row => row.total)).toEqual(set.rows.map(row => row.total));
  }
});

test('переход в редактор передаёт только проверенные размеры', () => {
  const values = { S:3, M:10, L:7 };
  const href = withEditorSizes('/konstruktor?product=tshirt', 'tshirt-unisex', values, 20);
  expect(href).toBeTruthy();
  const raw = new URL(String(href), 'https://msuvenirov.ru').searchParams.get('sizes');
  expect(editorSizes('tshirt-unisex', raw, 20)).toEqual(values);
  expect(editorSizes('tshirt-unisex', raw, 1)).toBeUndefined();
  expect(editorSizes('hoodie', '1,0,0,0,0', 1)).toEqual({ 'S–M': 1 });
  expect(editorSizes('hoodie', '1,0,0,0,x', 1)).toBeUndefined();
});
