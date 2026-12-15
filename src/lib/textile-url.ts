import { findProduct } from '@/data/pricing';
import type { CalcApplyDetail } from './calc-preset';

// Only catalogue choices, never a price or a cart id from the URL.
export function textileUrlPreset(search: string): CalcApplyDetail | undefined {
  const params = new URLSearchParams(search);
  const [cat, product, rest] = params.get('calc')?.split(':') ?? [];
  if (cat !== 'textile' || !product || rest !== undefined) return;
  const p = findProduct(cat, product);
  if (!p || p.id !== product) return;
  const run = params.get('qty') ?? String(p.qty.default);
  const qty = Number(run);
  if (!/^[1-9]\d*$/.test(run) || !Number.isSafeInteger(qty) || qty > 1_000_000) return;
  const options: CalcApplyDetail['options'] = {};
  for (const id of ['blank', 'color', 'print1', 'print2']) {
    const value = params.get(id);
    if (value && value !== 'none' && p.options?.find(g => g.id === id)?.choices.some(c => c.id === value)) options[id] = value;
  }
  if (options.print2 && (product === 'tshirt-unisex' || product === 'tshirt-kids')) options.place2 = 'back';
  return { product, options, qty };
}
