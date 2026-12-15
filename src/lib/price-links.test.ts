import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { findProduct } from '@/data/pricing';
import { describe, expect, it } from 'vitest';
import { sections } from '@/data/price-list';
import { priceRateTargets } from './price-links-data';
import { priceDestination, priceQuantity } from './price-links';

const items = sections.flatMap(section => section.items);
const phone = 'tel:+70000000000';

describe('переход из прайса к расчёту', () => {
  it.each([
    ['futbolki', 'textile:tshirt-unisex', 12],
    ['hudi', 'textile:hoodie', 75],
    ['shoppery', 'textile:shopper', 12],
    ['kruzhki', 'mugs:mug', 301],
    ['znachki', 'badges:badge-roll', 17],
    ['dtf', 'transfers:dtf-sheet', 51],
  ])('сохраняет тираж в разделе «%s»', (id, product, qty) => {
    const item = items.find(row => row.id === id)!;
    const target = priceRateTargets(item.href, item.main[0]).primary;
    const destination = priceDestination(target, qty, phone);
    const params = new URL(destination.href, 'https://price.local').searchParams;
    expect(params.get('calc')).toBe(product);
    expect(params.get('qty')).toBe(String(qty));
    expect(destination.order).toBeUndefined();
  });

  it('передаёт печать А6 на своей футболке', () => {
    const item = items.find(row => row.id === 'futbolki')!;
    const rate = item.more!.find(rate => rate.title === 'На вашей вещи · одно нанесение')!;
    const target = priceRateTargets(item.href, rate).variants.find(row => row.label.startsWith('А6'))!.target;
    const params = new URL(priceDestination(target, 7, phone).href, 'https://price.local').searchParams;
    expect(params.get('blank')).toBe('own');
    expect(params.get('print1')).toBe('a6');
    expect(params.get('qty')).toBe('7');
  });

  it('передаёт диаметр значка на цанге и направляет количество ниже минимума в заявку', () => {
    const item = items.find(row => row.id === 'znachki')!;
    const target = priceRateTargets(item.href, item.more![0]).variants.find(row => row.label === '25 мм')!.target;
    expect(priceDestination(target, 18, phone)).toEqual({ href: phone, order: 'Значок на цанге · 25 мм · 18 шт.' });
    const params = new URL(priceDestination(target, 25, phone).href, 'https://price.local').searchParams;
    expect(params.get('calc')).toBe('badges:badge-pin');
    expect(params.get('variant')).toBe('d25');
    expect(params.get('qty')).toBe('25');
  });

  it('при пустом поле открывает первый опубликованный тираж для выбранного варианта', () => {
    const item = items.find(row => row.id === 'dtf')!;
    const rate = item.main.find(table => table.productIds.includes('sub-sheet'))!;
    const target = priceRateTargets(item.href, rate).variants.find(row => row.label === 'А4')!.target;
    const params = new URL(priceDestination(target, undefined, phone).href, 'https://price.local').searchParams;
    expect(params.get('calc')).toBe('transfers:sub-sheet');
    expect(params.get('variant')).toBe('a4');
    expect(params.get('qty')).toBe('1');
  });

  it('принимает только положительные безопасные целые тиражи', () => {
    expect([0, -1, 1.5, NaN, 1_000_001, Number.MAX_SAFE_INTEGER + 1].every(qty => priceQuantity(qty) === undefined)).toBe(true);
    expect(priceQuantity(57)).toBe(57);
  });
});

it.each([
  ['kalendari', 'calendars', 'cal-quarterly', 4, { model: 'trio' }],
  ['listovki', 'flyers', 'flyers', 3, { format: 'a4', sides: 'd', paper: 'thick' }],
  ['vizitki', 'cards', 'business-cards', 1, { variant: 's2' }],
  ['bloknoty', 'flyers', 'notebook', 1, { variant: 'a6' }],
  ['nakleyki', 'stickers', 'sticker-3d', 1, { cut: 'complex' }],
  ['bannery', 'wide', 'wide-print', 3, { material: 'banner' }],
] as const)('строка прайса %s открывает соответствующую комплектацию', (id, cat, sku, index, options) => {
  const item = items.find(row => row.id === id)!;
  const rate = [...item.main, ...(item.more ?? [])].find(t => t.productIds.includes(sku))!;
  const target = priceRateTargets(item.href, rate).variants[index].target;
  const url = new URL(priceDestination(target, 100, phone).href, 'https://price.local');
  const product = findProduct(cat, sku)!;
  const preset = objectUrlPreset(url.search, cat, [product]);
  expect(preset?.qty).toBe(100);
  expect(objectSelection(product, preset).options).toMatchObject(options);
});
