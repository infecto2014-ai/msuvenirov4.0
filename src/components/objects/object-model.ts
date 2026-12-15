import { flyerDensity, NOTEBOOK_SHEETS, type DimInput, type Product, type Quote, type Selection } from '@/data/pricing';
import { applyPreset, type CalcApplyDetail, type CalcPreset } from '@/lib/calc-preset';
import { roundUpFixedRun } from '@/lib/estimate';

export type ObjectKind = 'mugs' | 'badges' | 'stickers' | 'calendars';

export const objectLabels: Record<string, string> = {
  'mug': 'Кружка 330 мл', 'mug-big': 'Кружка 425 мл', 'coffee-set': 'Кофейный набор', 'beer-mug': 'Пивная 600 мл',
  'badge-roll': 'Закатной значок', 'badge-pin': 'Значок на цанге',
  'sticker-3d': '3D-стикеры', 'sticker-pack': '3D-стикерпак', 'sticker-set': 'Набор по фото',
  'vinyl-sticker': 'Виниловые стикеры', 'vinyl-pack': 'Виниловый стикерпак',
  'cal-quarterly': 'Квартальные', 'cal-wall': 'Настенные', 'cal-desk': 'Настольные', 'cal-pocket': 'Карманные',
};

export const objectDescriptions: Record<string, string> = {
  'badge-roll': 'Полноцветный рисунок закрыт защитной плёнкой. На обороте значка расположена булавка для крепления к ткани.',
  'badge-pin': 'Круглый металлический значок крепится на штифт с застёжкой-бабочкой. Выберите диаметр под эмблему или логотип.',
  'sticker-3d': 'Прозрачный слой смолы придаёт рисунку объём. Укажите ширину и высоту одного стикера и выберите сложность контура.',
  'sticker-pack': 'Несколько объёмных стикеров образуют один набор. Для одинаковых размеров укажите ширину и высоту, для разных выберите сложную раскладку.',
  'sticker-set': 'Из ваших фотографий или иллюстраций сделаем набор объёмных стикеров размером 3 × 3 см.',
  'vinyl-sticker': 'Наклейка на глянцевой или матовой виниловой плёнке. Размер одного изделия и тираж определяют стоимость печати.',
  'vinyl-pack': 'Несколько рисунков с контурной резкой остаются на одном листе. Выберите формат листа и поверхность виниловой плёнки.',
};

export const calendarDescriptions = [
  { id: 'cal-quarterly', name: 'Квартальные', text: 'Квартальные календари различаются размером и количеством рекламных полей. К постеру можно добавить металлическую планку.' },
  { id: 'cal-wall:poster', name: 'Настенный календарь-плакат А3', text: 'Все 12 месяцев помещаются на одном листе А3. Рядом с календарной сеткой можно разместить фото команды, иллюстрацию или логотип компании.' },
  { id: 'cal-wall:flip-a4', name: 'Перекидной настенный календарь А4', text: 'Календарь формата А4 удобно повесить возле рабочего стола. Подберите фото для обложки и по одному снимку на каждый месяц — всего в календаре 13 листов.' },
  { id: 'cal-wall:flip-a3', name: 'Перекидной настенный календарь А3', text: 'На крупных страницах А3 хорошо видны и фотографии, и даты. Под обложкой 12 месячных листов: на каждом можно показать отдельную работу из портфолио или напечатать семейный снимок.' },
  { id: 'cal-desk:plain', name: 'Настольный календарь-домик', text: 'Календарь размером 200 × 95 мм стоит на столе на сложенном основании. Весь год виден сразу, рядом с сеткой можно напечатать логотип и контакты компании.' },
  { id: 'cal-desk:tearoff', name: 'Настольный календарь-домик с отрывными месяцами', text: 'Для каждого месяца в настольном календаре предусмотрен отдельный лист. В конце месяца его отрывают, а основание с вашим логотипом остаётся на столе.' },
  { id: 'cal-pocket', name: 'Двусторонние карманные календари', text: 'На лицевой стороне карманного календаря печатаем ваш рисунок или логотип, на обороте — сетку на весь год. Такой календарь удобно вложить в заказ или раздать на выставке. Цена включает печать с двух сторон за весь выбранный тираж.' },
];

export const objectUnit = (id: string) => id === 'printed-socks'
  ? { short: 'пар', per: 'за пару', label: 'Количество пар' }
  : id === 'vinyl-pack'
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

export function objectUrlPreset(search: string, kind: string, products: Product[]): CalcApplyDetail | undefined {
  const params = new URLSearchParams(search);
  const [category, productId] = params.get('calc')?.split(':') ?? [];
  const product = category === kind ? products.find(item => item.id === productId) : undefined;
  if (!product) return;
  const quantity = params.get('qty');
  const qty = quantity && /^\d+$/.test(quantity) ? Number(quantity) : product.qty.default;
  const extras = params.getAll('extra');
  const options: CalcApplyDetail['options'] = {};
  for (const key of ['variant', 'model', 'material', 'cut', 'format', 'paper', 'sides']) {
    const value = params.get(key);
    if (value && product.options?.some(group => group.id === key && group.choices.some(c => c.id === value))) options[key] = value;
  }
  if (extras.length) options.extras = extras;
  return { product: product.id, qty, options };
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
