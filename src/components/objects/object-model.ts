import { flyerDensity, NOTEBOOK_SHEETS, type DimInput, type Product, type Quote, type Selection } from '@/data/pricing';
import { applyPreset, type CalcPreset } from '@/lib/calc-preset';
import { roundUpFixedRun } from '@/lib/estimate';

export type ObjectKind = 'mugs' | 'badges' | 'stickers' | 'calendars';

export const objectLabels: Record<string, string> = {
  'mug': 'Кружка 330 мл', 'mug-big': 'Кружка 425 мл', 'coffee-set': 'Кофейный набор', 'beer-mug': 'Пивная 600 мл',
  'badge-roll': 'Закатной значок', 'badge-pin': 'Значок на цанге',
  'sticker-3d': '3D-стикеры', 'sticker-pack': '3D-стикерпак', 'sticker-set': 'Набор по фото',
  'vinyl-sticker': 'Виниловые стикеры', 'vinyl-pack': 'Виниловый стикерпак',
  'cal-quarterly': 'Квартальные', 'cal-wall': 'Настенные', 'cal-desk': 'Настольные', 'cal-pocket': 'Карманные',
};

export const objectUnit = (id: string) => id === 'vinyl-pack'
  ? { short: 'л.', per: 'за лист', label: 'Количество листов' }
  : id === 'sticker-pack'
    ? { short: 'наб.', per: 'за набор', label: 'Количество наборов' }
    : { short: 'шт.', per: 'за штуку', label: 'Количество, шт.' };

export const objectGroups = (product: Product, selection: Selection) => (product.options ?? []).filter(group =>
  (!group.showWhen || selection.options[group.showWhen.group] === group.showWhen.value) &&
  (!group.hideWhen || selection.options[group.hideWhen.group] !== group.hideWhen.value)).map(group =>
    product.id === 'flyers' && group.id === 'paper' ? {
      ...group, choices: group.choices.map(choice => ({
        ...choice, label: flyerDensity(String(selection.options.format), choice.id, String(selection.options.sides)),
      })),
    } : group);

export const objectRules = (product: Product, selection: Selection) => {
  const rules = product.qtyFor?.(selection) ?? product.qty;
  return { ...rules, min: Math.max(rules.min, product.minQty?.(selection) ?? 0) };
};

export function objectSelection(product: Product, preset: CalcPreset = {}): Selection {
  const requested = preset.qty;
  const usable = requested !== undefined && Number.isSafeInteger(requested) && requested >= 0 ? requested : undefined;
  // В прежнем прайсе зеркальное золото также сохранялось под названием «Стекло».
  const options = product.id === 'mug' && preset.options?.variant === 'gold' && preset.options.surface === 'glass'
    ? { ...preset.options, variant: 'marble', marble: 'mgold' } : preset.options;
  const selection = applyPreset(product, { ...preset, options, qty: usable });
  if (product.id === 'notebook') selection.options.sheets = String(NOTEBOOK_SHEETS);
  const rules = objectRules(product, selection);
  if (rules.individualOther && usable !== undefined && usable > 0) selection.qty = Math.max(rules.orderMin ?? rules.min, usable);
  if (rules.individualAbove && usable !== undefined && usable > rules.max) selection.qty = usable;
  selection.qty = roundUpFixedRun(rules, selection.qty);
  return selection;
}

export function parseObjectDimension(value: string, dim?: DimInput) {
  if (!/^\d+(?:[.,]\d+)?$/.test(value.trim())) return;
  const number = Number(value.trim().replace(',', '.'));
  if (!Number.isFinite(number) || (dim && (number < dim.min || number > dim.max))) return;
  return number;
}

type ObjectQuote =
  | { status: 'invalid' | 'below' | 'above' }
  | { status: 'request'; qty: number; note: string }
  | { status: 'priced'; qty: number; quote: Quote };

export function objectQuote(product: Product, selection: Selection, quantity: string): ObjectQuote {
  const requested = Number(quantity);
  if (!/^\d+$/.test(quantity.trim()) || !Number.isSafeInteger(requested)) return { status: 'invalid' };
  const rules = objectRules(product, selection);
  if (requested < (rules.orderMin ?? rules.min)) return { status: 'below' };
  if (rules.individualOther && !rules.presets?.includes(requested)) {
    return { status: 'request', qty: requested, note: 'Индивидуальный расчёт тиража' };
  }
  if (requested > rules.max) return rules.individualAbove
    ? { status: 'request', qty: requested, note: 'Индивидуальный расчёт тиража' }
    : { status: 'above' };
  const qty = roundUpFixedRun(rules, requested);
  const quote = product.quote({ ...selection, qty });
  if (quote.error || !Number.isFinite(quote.total) || !Number.isFinite(quote.unit)) {
    return { status: 'request', qty, note: quote.error ?? 'Индивидуальный расчёт стоимости' };
  }
  return { status: 'priced', qty, quote };
}

export function objectDetails(product: Product, selection: Selection) {
  const options = objectGroups(product, selection).flatMap(group => {
    const value = selection.options[group.id];
    return group.choices.filter(choice => choice.id !== 'none' &&
      (Array.isArray(value) ? value.includes(choice.id) : value === choice.id)).map(choice => choice.label);
  });
  if ((product.id === 'notebook' || product.id === 'business-cards') && product.short) options.push(product.short);
  if (product.dims?.length && !selection.options.layout?.includes('custom')) {
    options.unshift(product.dims.map(dim => selection.dims[dim.id].toLocaleString('ru-RU', { maximumFractionDigits: 3 })).join(' × ') + ' см');
  }
  return options.join(' · ');
}
