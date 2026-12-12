import type { Product, Quote, Selection } from '@/data/pricing';

/** Requote the actual selection, including extras and rounding, at the next price break. */
export function nextRun(product: Product, selection: Selection, current: Quote) {
  const qty = current.next?.qty;
  if (!qty || qty <= selection.qty || current.error || current.from) return;
  const rules = product.qtyFor?.(selection) ?? product.qty;
  if (qty > rules.max || (rules.presets && (!rules.freeFrom || qty < rules.freeFrom) && !rules.presets.includes(qty))) return;
  const next = product.quote({ ...selection, qty });
  if (next.error || next.from || !(next.unit > 0 && next.unit < current.unit) || !Number.isFinite(next.total)) return;
  return { qty, unit: next.unit, total: next.total, saving: Math.max(0, current.total - next.total) };
}
