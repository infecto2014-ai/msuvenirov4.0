import { categories, defaultSelection, type Product } from '@/data/pricing';
import { runBounds, type Rate } from '@/data/price-list';
import { priceCalcUrl, type PriceRateTargets, type PriceTarget } from './price-links';

const products = new Map(categories.flatMap(category =>
  category.products.map(product => [product.id, { category: category.id, product }] as const)));

const calculators: Record<string, string[]> = {
  '/pechat-na-futbolkah': ['tshirt-unisex', 'tshirt-kids', 'oversize'],
  '/pechat-na-hudi': ['hoodie'],
  '/pechat-na-polo': ['polo'],
  '/pechat-na-shopperah': ['shopper', 'shopper-sub'],
  '/pechat-na-kepkah': ['cap'],
  '/pechat-na-specodezhde': ['own-item'],
  '/pechat-na-sportivnoy-forme': ['own-item', 'tshirt-sub', 'tshirt-unisex'],
  '/sublimacionnaya-pechat': ['sub-print', 'tshirt-sub', 'shopper-sub'],
  '/dtf-pechat': ['dtf-sheet', 'sub-sheet'],
};

const objectCategories = new Set(['mugs', 'badges', 'stickers', 'calendars', 'cards', 'flyers', 'wide', 'gifts']);

function calcHref(href: string | undefined, category: string, product: string) {
  if (!href) return;
  const path = href.split('#')[0];
  if (calculators[path]?.includes(product) || (objectCategories.has(category) && /#(?:[\w-]*-)?calc-title$/.test(href))) return href;
  if (path === '/fotopodarki' && category === 'gifts') return path + '#calc';
}

function rowOptions(product: Product, rate: Rate, label: string) {
  const options: Record<string, string | string[]> = {};
  const format = product.options?.find(group => group.id === 'print1')?.choices
    .find(choice => choice.id !== 'none' && [choice.label, choice.hint].filter(Boolean).join(' · ') === label);
  if (format) {
    options.print1 = format.id;
    const defaults = defaultSelection(product).options;
    const own = rate.title.includes('на вашей') || rate.title.startsWith('На вашей');
    if (typeof defaults.blank === 'string') options.blank = own ? 'own' : defaults.blank;
    if (!own && typeof defaults.color === 'string') options.color = defaults.color;
    if ((rate.title.startsWith('Дополнительный принт') || rate.title.startsWith('Каждый дополнительный')) &&
      product.options?.some(group => group.id === 'print2')) options.print2 = format.id;
  }
  const variant = product.options?.find(group => group.id === 'variant')?.choices.find(choice => choice.label === label);
  if (variant) options.variant = variant.id;
  const extra = product.options?.find(group => group.id === 'extras')?.choices.find(choice => '+ ' + choice.label === label);
  if (extra) options.extras = [extra.id];
  return options;
}

export function priceRateTargets(href: string | undefined, rate: Rate): PriceRateTargets {
  const bounds = runBounds(rate);
  const variants = rate.rows.map((row, i) => {
    const source = rate.productIds
      .map(id => products.get(id))
      .find(entry => entry?.product.table?.rows.some(candidate => candidate.label === row.label))
      ?? products.get(rate.productIds[0]);
    const target: PriceTarget = {
      label: row.label === rate.title ? rate.title : rate.title + ' · ' + row.label,
      unit: rate.unit === 'За лист' ? 'лист.' : rate.unit === 'За пару' ? 'пар.' : rate.unit === 'За набор' ? 'наб.' : 'шт.',
    };
    if (source) {
      const { product, category } = source;
      const selection = defaultSelection(product);
      const options = { ...rowOptions(product, rate, row.label), ...row.options };
      selection.options = { ...selection.options, ...options };
      const rules = product.qtyFor?.(selection) ?? product.qty;
      const path = calcHref(href, category, product.id);
      if (path) target.href = priceCalcUrl(path, category, product.id, options);
      target.min = Math.max(rules.orderMin ?? rules.min, product.minQty?.(selection) ?? 1);
      target.max = rules.individualAbove ? undefined : rules.max;
      if (rules.presets && !rules.individualOther) target.runs = rules.presets;
      const firstPrice = row.cells.findIndex((cell, j) => cell !== '—' && bounds[j] && bounds[j].min >= target.min!);
      target.qty = rate.runs?.[i] ?? bounds[firstPrice]?.min ?? Math.max(target.min, rules.default);
    }
    return { label: row.label, target };
  });
  return { title: rate.title, primary: variants[0]?.target ?? { label: rate.title, unit: 'шт.' }, variants };
}
