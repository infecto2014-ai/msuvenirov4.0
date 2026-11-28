import { describe, expect, it } from 'vitest';
import { findProduct } from '@/data/pricing';
import { serviceRun, applyServicePreset } from './service-selection';

const sheets = findProduct('transfers', 'dtf-sheet')!;
const sublimationSheets = findProduct('transfers', 'sub-sheet')!;
const tee = findProduct('textile', 'tshirt-sub')!;
const own = findProduct('textile', 'sub-print')!;

describe('service quantity', () => {
  it.each(['', 'NaN', '1.5', '4e2', '9007199254740993'])('rejects an invalid quantity %j', value => {
    expect(serviceRun(value, sheets.qty)).toEqual({ status: 'invalid' });
  });

  it('requires the actual minimum of our sublimation T-shirt', () => {
    expect(serviceRun('4', tee.qty)).toEqual({ status: 'below' });
    expect(serviceRun('10', tee.qty)).toEqual({ status: 'priced', qty: 10 });
  });

  it('distinguishes a large custom sheet run from an oversized sublimation run', () => {
    expect(serviceRun('50', sheets.qty)).toEqual({ status: 'priced', qty: 50 });
    expect(serviceRun('51', sheets.qty)).toEqual({ status: 'individual', qty: 51 });
    expect(serviceRun('2001', own.qty)).toEqual({ status: 'above' });
  });
});

describe('service presets', () => {
  it('restores the selected sublimation sheet format at an individual quantity', () => {
    const selection = applyServicePreset(sublimationSheets, { options: { variant: 'a4' }, qty: 51 });
    expect(selection).toMatchObject({ options: { variant: 'a4' }, qty: 51 });
  });

  it('restores both the front and back formats on our T-shirt', () => {
    const selection = applyServicePreset(tee, { options: { print1: 'a5', print2: 'a3' }, qty: 3 });
    expect(selection).toMatchObject({ options: { print1: 'a5', print2: 'a3' }, qty: 10 });
  });

  it('drops a second side for your own item and falls back on an invalid quantity', () => {
    const selection = applyServicePreset(own, { options: { print1: 'a6', print2: 'a3' }, qty: NaN });
    expect(selection).toEqual({ options: { print1: 'a6' }, dims: {}, qty: 1 });
  });
});
