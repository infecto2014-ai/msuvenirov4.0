import { describe, expect, it } from 'vitest';
import { applyPreset } from '@/lib/calc-preset';
import { defaultSelection, findCategory, findProduct, photoGiftPrices, rub } from './pricing';

describe('Фотоподарки', () => {
  it('сохраняет ID, считает тираж поштучно и отдаёт цены шаров новогодней странице', () => {
    const prices = {
      'puzzle-a3': 1140, 'puzzle-a4': 1020, 'puzzle-a5': 780, 'puzzle-heart': 1020,
      pillow: 1450, mousepad: 900, pennant: 1100, ball: 550, 'ball-metal': 800, stone: 200, mirror: 850,
      'photo-magnet': 250, 'keychain-acrylic': 200, 'printed-socks': 600,
    };
    const category = findCategory('gifts')!;
    expect(category.page).toBe('/fotopodarki');
    expect(category.products.map(p => p.id).sort()).toEqual(Object.keys(prices).sort());
    for (const [id, price] of Object.entries(prices)) {
      const product = findProduct('gifts', id)!;
      expect(product.fromPrice, id).toBe(price);
      for (const qty of [1, 100]) {
        expect(product.quote({ ...defaultSelection(product), qty }), id).toMatchObject({ unit: price, total: qty * price });
      }
    }
    expect(photoGiftPrices.paperBall).toBe(findProduct('gifts', 'ball')!.fromPrice);
    expect(photoGiftPrices.metalBall).toBe(findProduct('gifts', 'ball-metal')!.fromPrice);
  });

  it('добавляет одну коробку к каждой кружке 330 мл и сохраняет выбор в расчёте', () => {
    const mug = findProduct('mugs', 'mug')!;
    const bare = applyPreset(mug, { qty: 3, options: { variant: 'white' } });
    const packed = applyPreset(mug, { qty: 3, options: { variant: 'white', extras: ['mug-box'] } });
    expect(mug.quote(packed).total - mug.quote(bare).total).toBe(150);
    for (const other of findCategory('mugs')!.products.filter(p => p.id !== 'mug')) {
      expect(other.options?.flatMap(group => group.choices).some(choice => choice.id === 'mug-box')).toBeFalsy();
    }
  });

  it('отключает подстановку первого пазла вместо снятой позиции', () => {
    expect(findProduct('gifts')?.id).toBe('puzzle-a3');
    for (const id of ['medal', 'car-sticker']) expect(findProduct('gifts', id)).toBeUndefined();
  });

  it('добавляет вторую сторону каждой подушки и сохраняет базовый тариф для старого выбора', () => {
    const pillow = findProduct('gifts', 'pillow')!;
    expect(pillow.quote({ qty: 3, options: {}, dims: {} })).toMatchObject({ unit: 1450, total: 4350 });
    const selection = applyPreset(pillow, { qty: 3, options: { extras: ['second-side'] } });
    expect(selection.options.extras).toEqual(['second-side']);
    const quote = pillow.quote(selection);
    expect(quote).toMatchObject({ unit: 1950, total: 5850 });
    expect(quote.breakdown.map(line => line.amount)).toEqual([1450, 500]);
    expect(pillow.table!.rows.map(row => row.cells)).toEqual([[rub(1450)], ['+' + rub(500)]]);
  });

  it.each([
    { productId: 'photo-magnet', unit: 250, variants: ['square', 'panorama'] },
    { productId: 'pennant', unit: 1100, variants: ['gold', 'tricolor', 'blue'] },
    { productId: 'ball-metal', unit: 800, variants: ['red', 'blue', 'green', 'gold', 'silver', 'tinsel-gold', 'tinsel-silver'] },
  ])('показывает все варианты $productId и сохраняет выбранную расцветку', ({ productId, unit, variants }) => {
    const product = findProduct('gifts', productId)!;
    const group = product.options!.find(g => g.id === 'variant')!;
    expect(group.choices.map(c => c.id)).toEqual(variants);
    for (const choice of group.choices) {
      const selection = applyPreset(product, { qty: 3, options: { variant: choice.id } });
      expect(selection.options.variant).toBe(choice.id);
      expect(product.quote(selection)).toMatchObject({ unit, total: 3 * unit });
      expect(product.table!.rows).toContainEqual({ label: choice.label, cells: [rub(unit)] });
    }
  });

  it('сводит все десять форм и размеров камня с розничной ценой в таблице и калькуляторе', () => {
    const stone = findProduct('gifts', 'stone')!;
    const retail = {
      'square-100x100': 200, 'square-150x150': 1830, 'square-200x200': 1940,
      'semicircle-150x150': 1390, 'semicircle-200x200': 1720,
      'rect-120x220': 2070, 'rect-150x200': 1940, 'rect-200x300': 2940,
      'round-300x300': 1200, 'wood-110x160': 2700,
    };
    const choices = stone.options!.find(g => g.id === 'variant')!.choices;
    expect(choices.map(c => c.id).sort()).toEqual(Object.keys(retail).sort());
    for (const [id, unit] of Object.entries(retail)) {
      const selection = applyPreset(stone, { qty: 2, options: { variant: id } });
      expect(selection.options.variant).toBe(id);
      expect(stone.quote(selection)).toMatchObject({ unit, total: 2 * unit });
      const label = choices.find(c => c.id === id)!.label;
      expect(stone.table!.rows).toContainEqual({ label, cells: [rub(unit)] });
    }
  });
});
