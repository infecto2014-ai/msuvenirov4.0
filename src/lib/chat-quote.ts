import { rub } from '@/data/pricing';
import type { EstimateItem } from './estimate';

// Share only the pricing fields shown in the preview, never artwork or order attachments.
type Line = Pick<EstimateItem, 'title' | 'details' | 'qty' | 'total' | 'from'>;

export function chatQuoteText({ title, details, qty, total, from }: Line, unit: string) {
  if (typeof title !== 'string' || typeof details !== 'string' || !Number.isSafeInteger(qty) ||
      qty <= 0 || !Number.isFinite(total) || total <= 0) return;
  return [title, details, qty.toLocaleString('ru-RU') + ' ' + unit, 'Итого ' + (from ? 'от ' : '') + rub(total)]
    .filter(Boolean).join(' · ');
}
