import { FREE_CITY_DELIVERY_FROM, rub } from '@/data/pricing';

export function deliveryMessage(total: number) {
  return total >= FREE_CITY_DELIVERY_FROM ? 'Доставка по Калининграду бесплатна.'
    : 'До бесплатной доставки по Калининграду осталось ' + rub(FREE_CITY_DELIVERY_FROM - total) + '.';
}

export function orderPreferences(date: string, receipt: string, channel: string) {
  return [date && 'Нужно к ' + date.split('-').reverse().join('.'), receipt && 'Получение: ' + receipt,
    channel && 'Связь: ' + channel].filter(Boolean).join('\n');
}

const adult = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
export function sizeLabels(product: string) {
  switch (product) {
    case 'tshirt-unisex': return adult;
    case 'tshirt-kids': return Array.from({ length: 12 }, (_, i) => String(98 + 6 * i));
    case 'hoodie': return ['S–M', 'M–L', 'L–XL', 'XL–2XL', '2XL–3XL'];
    case 'polo': return ['XXS', ...adult, '4XL', '5XL', '6XL'];
    default: return [];
  }
}
export type Sizes = Record<string, number>;
export function sizeSummary(product: string, sizes: Sizes, qty: number) {
  const labels = sizeLabels(product);
  const entries = Object.entries(sizes);
  if (!entries.length) return '';
  if (entries.some(([label, count]) => !labels.includes(label) || !Number.isSafeInteger(count) || count < 1)
    || entries.reduce((sum, [, count]) => sum + count, 0) !== qty) return null;
  return labels.filter(label => sizes[label]).map(label => qty === 1 ? label : label + ' × ' + sizes[label]).join(', ');
}
export function sizedDetails(summary: string | null, details: string) {
  return summary ? (summary.includes(' × ') ? 'Размеры: ' : 'Размер: ') + summary + ' · ' + details : details;
}

// Send counts in catalogue order. Never put customer text or artwork into the editor URL.
export function withEditorSizes(href: string | null | false, product: string, sizes: Sizes, qty: number) {
  if (!href || !sizeSummary(product, sizes, qty)) return href;
  return href + '&sizes=' + sizeLabels(product).map(label => sizes[label] ?? 0).join(',');
}

export function editorSizes(product: string, raw: string | null, qty: number): Sizes | undefined {
  const labels = sizeLabels(product);
  const counts = raw?.split(',');
  if (!counts || counts.length !== labels.length || counts.some(n => !/^\d{1,7}$/.test(n))) return;
  const sizes: Sizes = {};
  labels.forEach((label, i) => { if (Number(counts[i])) sizes[label] = Number(counts[i]); });
  return sizeSummary(product, sizes, qty) ? sizes : undefined;
}
