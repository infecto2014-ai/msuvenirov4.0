import { describe, expect, it } from 'vitest';
import { findProduct } from '@/data/pricing';
import { objectDetails, objectQuote, objectSelection, objectUrlPreset, parseObjectDimension } from './object-model';

describe('object calculator pricing', () => {
  it.each([
    ['calendars', 'cal-wall', 'variant=flip-a4', { variant: 'flip-a4' }, 765],
    ['mugs', 'mug', 'variant=white&extra=mug-box', { variant: 'white', extras: ['mug-box'] }, 700],
    ['gifts', 'photo-magnet', 'variant=square', { variant: 'square' }, 250],
  ] as const)('opens a seasonal link on the matching %s price', (kind, id, query, options, total) => {
    const product = findProduct(kind, id)!;
    const preset = objectUrlPreset(`?calc=${kind}:${id}&qty=1&${query}`, kind, [product]);
    expect(preset).toMatchObject({ product: id });
    const selection = objectSelection(product, preset);
    expect(selection.options).toMatchObject(options);
    expect(selection.qty).toBe(1);
    expect(objectQuote(product, selection, String(selection.qty))).toMatchObject({ status: 'priced', quote: { total } });
  });

  it('ignores a mismatched category, unknown product, or invalid link options', () => {
    const product = findProduct('mugs', 'mug')!;
    expect(objectUrlPreset('?calc=gifts:mug', 'mugs', [product])).toBeUndefined();
    expect(objectUrlPreset('?calc=mugs:unknown', 'mugs', [product])).toBeUndefined();
    const preset = objectUrlPreset('?calc=mugs:mug&variant=unsupported&extra=unknown', 'mugs', [product]);
    expect(objectSelection(product, preset)).toEqual(objectSelection(product));
  });

  it('keeps the exact price and quantity of a discrete pocket-calendar run', () => {
    const product = findProduct('calendars', 'cal-pocket')!;
    const selection = objectSelection(product, { qty: 105 });
    expect(selection.qty).toBe(200);
    expect(objectQuote(product, selection, '105')).toMatchObject({ status: 'priced', qty: 200, quote: { total: 1520 } });
  });

  it('keeps a large pin-badge run for a request', () => {
    const product = findProduct('badges', 'badge-pin')!;
    const selection = objectSelection(product, { qty: 1001, options: { variant: 'd25' } });
    expect(selection.qty).toBe(1001);
    expect(objectQuote(product, selection, '1001')).toMatchObject({ status: 'request', qty: 1001 });
  });

  it('charges for calendar extras and preserves the separate maximum of the 3-in-1 model', () => {
    const product = findProduct('calendars', 'cal-quarterly')!;
    const selection = objectSelection(product, { qty: 200, options: { model: 'trio', strip: 'gold', fold: ['fold'] } });
    expect(objectQuote(product, selection, '200')).toMatchObject({ status: 'priced', quote: { unit: 565, total: 113000 } });
    expect(objectQuote(product, selection, '201')).toMatchObject({ status: 'request', qty: 201 });
  });

  it('raises the sticker quantity using the actual area and minimum order price', () => {
    const product = findProduct('stickers', 'sticker-3d')!;
    const selection = objectSelection(product, { qty: 30, dims: { w: 1, h: 1 }, options: { cut: 'simple' } });
    expect(selection.qty).toBe(140);
    expect(objectQuote(product, selection, '140')).toMatchObject({ status: 'priced', quote: { total: 865 } });
  });

  it('accepts a decimal comma in dimensions and rejects incomplete and unsafe quantities', () => {
    const product = findProduct('mugs', 'mug')!;
    const selection = objectSelection(product);
    expect(parseObjectDimension('3,5')).toBe(3.5);
    expect(parseObjectDimension('1e3')).toBeUndefined();
    for (const value of ['', '1.5', '9007199254740993']) expect(objectQuote(product, selection, value).status).toBe('invalid');
  });

  it('keeps the selected mug finish in the estimate at its shared tier price', () => {
    const product = findProduct('mugs', 'mug')!;
    const selection = objectSelection(product, { qty: 1, options: { variant: 'gold', surface: 'silver' } });
    expect(objectDetails(product, selection)).toMatch(/ · Серебро$/);
    expect(objectQuote(product, selection, '1')).toMatchObject({ status: 'priced', quote: { total: 1320 } });
  });

  it('requests individual pricing for sticker packs with different sizes', () => {
    const product = findProduct('stickers', 'sticker-pack')!;
    const selection = objectSelection(product, { qty: 10, options: { layout: ['custom'] } });
    expect(objectQuote(product, selection, '10')).toMatchObject({ status: 'request', qty: 10 });
  });

  it('keeps the selected print sides and matte stock in the card estimate', () => {
    const cards = findProduct('cards', 'business-cards')!;
    const selection = objectSelection(cards, { qty: 48, options: { variant: 's2' } });
    expect(objectQuote(cards, selection, '48')).toMatchObject({ status: 'priced', quote: { total: 624 } });
    expect(objectQuote(cards, selection, '49')).toMatchObject({ status: 'request', qty: 49 });
    expect(selection.options.paper).toBe('matte');
    expect(objectDetails(cards, selection)).toMatch(/Двусторонняя.*матовой бумаге 300/);
  });

  it('shows the stock for the selected flyer in the estimate description', () => {
    const product = findProduct('flyers', 'flyers')!;
    const selection = objectSelection(product, { qty: 21, options: { format: 'a5', sides: 'd', paper: 'thick' } });
    expect(objectDetails(product, selection)).toContain('115–200 г/м²');
    expect(objectQuote(product, selection, '21')).toMatchObject({ status: 'request', qty: 21 });
  });

  it.each([
    ['a4', 's', 1], ['a5', 's', 4], ['euro', 's', 6], ['a6', 's', 8], ['a6', 'd', 8],
  ] as const)('raises a changed flyer format to its minimum and blocks a smaller manual run: %s/%s', (format, sides, minimum) => {
    const flyers = findProduct('flyers', 'flyers')!;
    const selection = objectSelection(flyers, { qty: 1, options: { format, sides } });
    expect(selection.qty).toBe(minimum);
    expect(objectQuote(flyers, selection, String(minimum - 1))).toEqual({ status: 'below' });
    expect(objectQuote(flyers, selection, String(minimum))).toMatchObject({ status: 'priced', qty: minimum });
    expect(objectQuote(flyers, selection, '9')).toMatchObject({ status: 'request', qty: 9 });
  });
});
