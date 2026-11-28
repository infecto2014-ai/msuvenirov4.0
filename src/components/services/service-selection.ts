import { defaultSelection, type Product, type QtyConfig } from '@/data/pricing';
import { applyPreset, type CalcPreset } from '@/lib/calc-preset';

type ServiceRun =
  | { status: 'invalid' | 'below' | 'above' }
  | { status: 'priced'; qty: number }
  | { status: 'individual'; qty: number };

export function serviceRun(value: string, rules: QtyConfig): ServiceRun {
  const qty = Number(value);
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(qty)) return { status: 'invalid' };
  if (qty < rules.min) return { status: 'below' };
  if (qty <= rules.max) return { status: 'priced', qty };
  return rules.individualAbove ? { status: 'individual', qty } : { status: 'above' };
}

export function applyServicePreset(product: Product, preset: CalcPreset) {
  const requested = preset.qty ?? defaultSelection(product).qty;
  const qty = Number.isSafeInteger(requested) && requested >= 0 ? requested : undefined;
  const selection = applyPreset(product, { ...preset, qty });
  // Shared presets cap quantities at the priced limit. An individual run keeps its actual quantity.
  if (qty !== undefined && serviceRun(String(qty), product.qty).status === 'individual') selection.qty = qty;
  return selection;
}
