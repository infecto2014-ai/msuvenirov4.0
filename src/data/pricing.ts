// Single source of truth for all prices on the site.
// Calculators, price tables, "от N ₽" labels and JSON-LD offers are all derived from this file.
// Prices are in rubles. A tier `{ from, price }` applies when qty >= from.

import { coloredShopperMinimum, naturalCotton, shopperMinimum, whiteShopperMinimum } from '../../public/editor-module/src/products/souvenirs/shopper-stock.js';

export const shopperAvailability = `Натуральные и чёрные — от 1 шт., белые — от ${whiteShopperMinimum} шт., остальные — от ${coloredShopperMinimum} шт.`;

export interface Tier {
  from: number;
  price: number;
}

export interface Choice {
  id: string;
  label: string;
  /** short hint under the label */
  hint?: string;
  /** colour dot shown in the chip, e.g. '#d9261c' */
  swatch?: string;
}

export interface OptionGroup {
  id: string;
  label: string;
  /** 'one' = pick exactly one, 'many' = any number of toggles */
  type: 'one' | 'many';
  choices: Choice[];
  /** default choice id(s) */
  default?: string | string[];
  /** hide this group while another group has this value, e.g. colour is hidden for the customer's own t-shirt */
  hideWhen?: { group: string; value: string };
  /** show this group only while another group has this value, e.g. mug colours only for the coloured mug */
  showWhen?: { group: string; value: string };
  /** optional extra group (e.g. 2nd–4th print): hidden while 'none', the customer adds it with a button */
  addable?: boolean;
}

export interface DimInput {
  id: string;
  label: string;
  unit: 'см';
  min: number;
  max: number;
  default: number;
}

export interface QtyConfig {
  min: number;
  max: number;
  default: number;
  /** discrete packages only (e.g. pocket calendars) */
  presets?: number[];
  /** with presets: from this quantity on, any amount can be ordered (presets below it) */
  freeFrom?: number;
  /** above `max` the price is set individually (clothing: more than 50 pcs) — the last tier reads «20–50 шт» */
  individualAbove?: boolean;
  /** Unlisted whole runs at or above orderMin can be requested at an individual price. */
  individualOther?: boolean;
  /** Absolute minimum order. For an exact-run product, min describes its first priced run. */
  orderMin?: number;
  /** above `max` the order is counted as another product of the same category (set of 3×3 stickers → epoxy stickers) */
  moreIn?: { product: string; label: string; dims?: Record<string, number> };
}

export interface Selection {
  options: Record<string, string | string[]>;
  dims: Record<string, number>;
  qty: number;
}

export interface Quote {
  /** Price per piece, rounded average for smooth runs. Charge total. */
  unit: number;
  total: number;
  /** price is a lower bound ("от"); exact price confirmed by the manager */
  from?: boolean;
  /** human-readable lines that sum up to `unit` (per piece) or to `total` */
  breakdown: {
    label: string; amount: number; per: 'шт' | 'заказ';
    /** Position before price ranking, so identical prints on different sides remain editable. */
    printIndex?: number;
    discount?: { percent: number; original: number };
  }[];
  /** cheaper tier available at a larger quantity */
  next?: { qty: number; unit: number };
  notes: string[];
  /** blocking problem: the configuration cannot be ordered as is */
  error?: string;
}

export interface Product {
  id: string;
  name: string;
  /** one-line description in the picker */
  short?: string;
  image?: string;
  qty: QtyConfig;
  qtyFor?: (sel: Selection) => QtyConfig;
  options?: OptionGroup[];
  dims?: DimInput[];
  /** quantities at which the price per piece drops (for the tier ladder in the UI) */
  ladder?: (sel: Selection) => Tier[];
  quote: (sel: Selection) => Quote;
  /** smallest run for this selection when it depends on the size (stickers: minimum order sum); default qty.min */
  minQty?: (sel: Selection) => number;
  /** why the smallest run is above 1 for this selection («Цветные футболки — от 5 шт»); undefined without a minimum */
  minQtyNote?: (sel: Selection) => string | undefined;
  /** static price table for the HTML price list (always visible, indexable) */
  table?: PriceTable;
  /** lowest possible price per piece, for "от N ₽" labels */
  fromPrice: number;
  /** text unit for fromPrice: "шт", "м²", "см²" */
  fromUnit?: string;
}

export interface PriceTable {
  columns: string[];
  rows: { label: string; cells: string[] }[];
  /** small print under the table */
  note?: string;
}

export interface Category {
  id: string;
  name: string;
  /** landing page with details */
  page?: string;
  products: Product[];
}

// ---------------------------------------------------------------- helpers

export const tierPrice = (tiers: Tier[], qty: number): number => {
  let p = tiers[0].price;
  for (const t of tiers) if (qty >= t.from) p = t.price;
  return p;
};

export const nextTier = (tiers: Tier[], qty: number): Tier | undefined => {
  const cur = tierPrice(tiers, qty);
  return tiers.find((t) => t.from > qty && t.price < cur);
};

const one = (sel: Selection, id: string, fallback: string): string => {
  const v = sel.options[id];
  return typeof v === 'string' ? v : fallback;
};

const many = (sel: Selection, id: string): string[] => {
  const v = sel.options[id];
  return Array.isArray(v) ? v : [];
};

const round = (n: number) => Math.round(n * 100) / 100;


export const rub = (n: number): string =>
  `${n.toLocaleString('ru-RU', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 1 : 0 })} ₽`;

export const FREE_CITY_DELIVERY_ABOVE = 5000;
export const DELIVERY_NOTE = `По Калининграду доставляем по тарифу Яндекса. Заказы дороже ${rub(FREE_CITY_DELIVERY_ABOVE)} доставляем по городу бесплатно.`;

/** Labels for price tiers: exact print runs for presets, ranges for free quantities. */
export const qtyLabels = (from: number[], qty: QtyConfig): string[] => {
  if (qty.individualOther) return from.map(run => `${run} шт`);
  if (qty.individualAbove || qty.moreIn) {
    const labels = rangeLabels(from);
    labels[labels.length - 1] = `${from[from.length - 1]}–${qty.max} шт`;
    return labels;
  }
  if (!qty.presets) return rangeLabels(from);
  const free = qty.freeFrom ?? Infinity;
  const ranges = rangeLabels(from);
  return from.map((f, i) => (f < free ? `${f.toLocaleString('ru-RU')} шт` : ranges[i]));
};

/** [1, 5, 20] -> ["1–4 шт", "5–19 шт", "от 20 шт"] */
export const rangeLabels = (from: number[]): string[] =>
  from.map((f, i) => {
    if (from.length === 1) return `от ${f} шт`;
    if (i === from.length - 1) return `от ${f} шт`;
    const to = from[i + 1] - 1;
    return to === f ? `${f} шт` : `${f}–${to} шт`;
  });

/** Build tiers from a list of thresholds and a matching list of prices. */
const tiers = (from: number[], prices: number[]): Tier[] => from.map((f, i) => ({ from: f, price: prices[i] }));

const minPrice = (t: Tier[]) => Math.min(...t.map((x) => x.price));

const tens = (price: number) => Math.round(price / 10) * 10;

// For large runs a 10 ₽ step in the unit price can make a larger order cheaper.
// Interpolate whole-run totals between published runs. Only the total is payable.
function runPrice(points: Tier[], qty: number) {
  const upper = points.findIndex(t => t.from > qty);
  if (upper <= 0) return tierPrice(points, qty) * qty;
  const a = points[upper - 1], b = points[upper];
  return a.price * a.from + (b.price * b.from - a.price * a.from) * (qty - a.from) / (b.from - a.from);
}

/** Simple product: price per piece depends on a variant and on quantity. */
function tiered(args: {
  id: string;
  name: string;
  short?: string;
  image?: string;
  qty: QtyConfig;
  smooth?: boolean;
  variantLabel?: string;
  variants: { id: string; label: string; hint?: string; tiers: Tier[] }[];
  extras?: { id: string; label: string; price: number }[];
  extrasLabel?: string;
  /** Extra choices that do not change the price (e.g. paper finish). */
  choices?: OptionGroup[];
  notes?: string[];
}): Product {
  const groups: OptionGroup[] = [];
  if (args.variants.length > 1) {
    groups.push({
      id: 'variant',
      label: args.variantLabel ?? 'Вариант',
      type: 'one',
      choices: args.variants.map((v) => ({ id: v.id, label: v.label, hint: v.hint })),
      default: args.variants[0].id,
    });
  }
  if (args.choices?.length) groups.push(...args.choices);
  if (args.extras?.length) {
    groups.push({
      id: 'extras',
      label: args.extrasLabel ?? 'Дополнительно',
      type: 'many',
      choices: args.extras.map((e) => ({ id: e.id, label: e.label, hint: `+${e.price} ₽/шт` })),
      default: [],
    });
  }
  const variantOf = (sel: Selection) => args.variants.find((v) => v.id === one(sel, 'variant', args.variants[0].id)) ?? args.variants[0];
  return {
    id: args.id,
    name: args.name,
    short: args.short,
    image: args.image,
    qty: args.qty,
    options: groups,
    fromPrice: Math.min(...args.variants.map((v) => minPrice(v.tiers))),
    table: {
      columns: args.smooth ? args.variants[0].tiers.map((t, i, all) =>
        i === all.length - 1 ? t.from + '–' + args.qty.max + ' шт' : t.from + ' шт')
        : qtyLabels(args.variants[0].tiers.map((t) => t.from), args.qty),
      ...(args.smooth && { note: 'Цены за штуку для указанных тиражей. Для другого количества калькулятор рассчитает сумму партии с округлением до 10 ₽. Свыше ' + args.qty.max + ' шт. — по запросу.' }),
      rows: [
        ...args.variants.map((v) => ({ label: args.variants.length > 1 ? v.label : args.name, cells: v.tiers.map((t) => rub(t.price)) })),
        ...(args.extras ?? []).map((e) => ({ label: `+ ${e.label}`, cells: args.variants[0].tiers.map(() => `+${rub(e.price)}`) })),
      ],
    },
    ladder: (sel) => variantOf(sel).tiers,
    quote: (sel) => {
      const v = variantOf(sel);
      const run = args.smooth ? tens(runPrice(v.tiers, sel.qty)) : undefined;
      const base = run === undefined ? tierPrice(v.tiers, sel.qty) : tens(run / sel.qty);
      const breakdown: Quote['breakdown'] = [{ label: args.variants.length > 1 ? v.label : args.name, amount: base, per: 'шт' }];
      let unit = base;
      for (const id of many(sel, 'extras')) {
        const e = args.extras?.find((x) => x.id === id);
        if (e) {
          unit += e.price;
          breakdown.push({ label: e.label, amount: e.price, per: 'шт' });
        }
      }
      const nt = args.smooth ? v.tiers.find(t => t.from > sel.qty && t.price < base) : nextTier(v.tiers, sel.qty);
      const total = run === undefined ? Math.round(unit * sel.qty) : run + (unit - base) * sel.qty;
      if (run !== undefined && total !== unit * sel.qty) {
        for (const line of breakdown) {
          line.per = 'заказ';
          line.amount = line === breakdown[0] ? run : line.amount * sel.qty;
        }
      }
      return {
        unit,
        total,
        breakdown,
        next: nt ? { qty: nt.from, unit: unit - base + nt.price } : undefined,
        notes: args.notes ?? [],
      };
    },
  };
}

/** Fixed price per piece, no quantity discount. */
function fixed(id: string, name: string, price: number, opts: { short?: string; from?: boolean; image?: string } = {}): Product {
  return {
    id,
    name,
    short: opts.short,
    image: opts.image,
    qty: { min: 1, max: 100, default: 1 },
    fromPrice: price,
    table: { columns: ['Цена'], rows: [{ label: name, cells: [`${opts.from ? 'от ' : ''}${rub(price)}`] }] },
    quote: (sel) => ({
      unit: price,
      total: price * sel.qty,
      from: opts.from,
      breakdown: [{ label: name, amount: price, per: 'шт' }],
      notes: opts.from ? ['Итоговая цена зависит от размера и макета — менеджер подтвердит её после просмотра.'] : [],
    }),
  };
}

// Услуги из действующего прайса мастерской, которых нет в калькуляторах.
// Не добавляем их в меню и корзину без настроенных форм заказа.
export const workshopRates = [
  fixed('car-decal', 'Наклейка на автомобиль', 700, { from: true }),
  fixed('onevision', 'Печать на плёнке OneVision, 1 м²', 1450),
  fixed('frosted-beer', 'Пивная кружка с матированием', 950, { from: true }),
  fixed('frosted-glass', 'Бокал с матированной надписью', 950, { from: true }),
  fixed('sequin-pillow', 'Подушка с пайетками', 1200),
  fixed('medal', 'Сувенирная медаль', 400),
  fixed('velour-cap', 'Велюровая бейсболка с печатью', 1250),
];

// ---------------------------------------------------------------- textile

// Shared breakpoints keep published columns, the calculator and presets in sync.
const textileRuns = [1, 3, 4, 5, 7, 9, 11, 13, 15, 17, 20];
export const dtfPrint: Record<'a6' | 'a5' | 'a4' | 'a3', { label: string; size: string; tiers: Tier[] }> = {
  a6: { label: 'А6', size: '10×15 см', tiers: tiers(textileRuns, [600, 510, 420, 350, 340, 330, 320, 310, 300, 290, 280]) },
  a5: { label: 'А5', size: '15×21 см', tiers: tiers(textileRuns, [600, 550, 500, 450, 410, 390, 370, 360, 350, 340, 330]) },
  a4: { label: 'А4', size: '21×28 см', tiers: tiers(textileRuns, [800, 750, 700, 650, 590, 540, 510, 490, 470, 460, 450]) },
  a3: { label: 'А3', size: '28×38 см', tiers: tiers(textileRuns, [1100, 1040, 970, 900, 840, 800, 760, 730, 710, 690, 680]) },
};
type Format = keyof typeof dtfPrint;

/**
 * Several prints on one item: the most expensive print is charged in full, every next one at 70%
 * (owner, 16.11.2026; before: third and later −50%). Prints are ranked by price, not by the order they were picked:
 * A6 + A3 + A4 = A3 + A4 −30% + A6 −30%.
 */
export const extraPrintFactor = [1, 0.7, 0.7];

export const OWN_PRINT_SURCHARGE_PERCENT = 15;
export const OWN_PRINT_NOTE = `На вашей вещи каждое нанесение стоит на ${OWN_PRINT_SURCHARGE_PERCENT}% дороже, чем на вещи мастерской. После скидок округляем цену каждого нанесения до ближайших 10 ₽.`;

/** Apply both percentages before rounding each placement to the nearest 10 ₽. */
export function textilePrintPrice(base: number, own: boolean, discountFactor = 1): number {
  const percent = own ? 100 + OWN_PRINT_SURCHARGE_PERCENT : 100;
  const discountedPercent = Math.round(discountFactor * 100);
  return tens(base * percent * discountedPercent / 10_000);
}

/** Default minimum for coloured blanks. The shopper's natural and white cotton have their own rules. */
export const COLOR_MIN = { tshirt: 5, polo: 5, hoodie: 5, shopper: coloredShopperMinimum, cap: 10 } as const;
/** Standard stock colours for clothing other than cotton shoppers. */
export const COLOR_FREE = ['white', 'black'];

/** The owner's 11 garment colours (T-shirts, hoodies, cotton shoppers, caps), swatches from the owner's list. */
export const GARMENT_COLORS: Choice[] = [
  { id: 'white', label: 'Белый', swatch: '#ffffff' },
  { id: 'black', label: 'Чёрный', swatch: '#1b1b1d' },
  { id: 'yellow', label: 'Жёлтый', swatch: '#ffe000' },
  { id: 'green', label: 'Зелёный', swatch: '#0a7d4a' },
  { id: 'brown', label: 'Коричневый', swatch: '#7e4e2a' },
  { id: 'red', label: 'Красный', swatch: '#e31e36' },
  { id: 'orange', label: 'Оранжевый', swatch: '#ff6a2a' },
  { id: 'pink', label: 'Розовый', swatch: '#f2bccb' },
  { id: 'gray', label: 'Серый', swatch: '#8c8c8c' },
  { id: 'blue', label: 'Синий', swatch: '#2e5fd8' },
  { id: 'lilac', label: 'Сиреневый', swatch: '#6a64a8' },
];

const formatChoices = (formats: Format[], withNone: boolean): Choice[] => [
  ...(withNone ? [{ id: 'none', label: 'Нет' }] : []),
  ...formats.map((f) => ({ id: f, label: dtfPrint[f].label, hint: dtfPrint[f].size })),
];

/** Clothing is priced up to this quantity; larger runs are quoted individually. */
export const GARMENT_MAX = 50;

function garment(args: {
  id: string;
  name: string;
  short: string;
  image?: string;
  /** blank price tiers; omit for "own item" */
  blank?: Tier[];
  /** blank price is a lower bound, availability must be confirmed */
  blankFrom?: boolean;
  formats: Format[];
  /** max number of print places */
  places: number;
  /** Minimum and wording for colours ordered in batches. */
  colors?: { min: number; noun: string };
  /** priced up to this quantity, more — individually (default GARMENT_MAX) */
  max?: number;
  /** offer «своя вещь»: e.g. 'футболка' → choice «Своя футболка», only the print is charged */
  own?: string;
  /** word forms for a non-feminine `own` (hoodie: «Наше худи» / «Своё худи», «его», «на нём»); default — feminine */
  ownForms?: { ours: string; own: string; it: string; onIt: string };
}): Product {
  const placeLabels = ['Основной принт', 'Второй принт', 'Третий принт', 'Четвёртый принт', 'Пятый принт'];
  const options: OptionGroup[] = [];
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  const ownForms = args.ownForms ?? { ours: `Наша ${args.own}`, own: `Своя ${args.own}`, it: 'её', onIt: 'ней' };
  if (args.own) {
    options.push({
      id: 'blank',
      label: cap(args.own),
      type: 'one',
      choices: [
        { id: 'ours', label: ownForms.ours, hint: 'с печатью' },
        { id: 'own', label: ownForms.own, hint: 'только печать' },
      ],
      default: 'ours',
    });
  }
  const isOwn = (sel: Selection) => !args.blank || (!!args.own && one(sel, 'blank', 'ours') === 'own');
  const colors = args.colors;
  const palette = args.id === 'shopper' ? [naturalCotton, ...GARMENT_COLORS] : GARMENT_COLORS;
  const colorMinimum = (id: string) => args.id === 'shopper' ? shopperMinimum(id) :
    COLOR_FREE.includes(id) ? 1 : colors?.min ?? 1;
  if (colors) {
    options.push({
      ...(args.own ? { hideWhen: { group: 'blank', value: 'own' } } : {}),
      id: 'color',
      label: 'Цвет изделия',
      type: 'one',
      choices: palette.map(c => colorMinimum(c.id) === 1 ? c : { ...c, hint: `от ${colorMinimum(c.id)} шт` }),
      default: palette[0].id,
    });
  }
  for (let i = 0; i < args.places; i++) {
    options.push({
      id: `print${i + 1}`,
      label: i === 0 ? `${placeLabels[i]} (DTF)` : placeLabels[i],
      type: 'one',
      choices: formatChoices(args.formats, i > 0),
      default: i === 0 ? (args.formats.includes('a4') ? 'a4' : args.formats[0]) : 'none',
      addable: i > 0,
    });
  }
  const prints = (sel: Selection): Format[] => {
    const out: Format[] = [];
    for (let i = 0; i < args.places; i++) {
      const v = one(sel, `print${i + 1}`, i === 0 ? args.formats[0] : 'none');
      if (v !== 'none' && v in dtfPrint) out.push(v as Format);
    }
    return out;
  };
  /** prints ranked from the most expensive to the cheapest, each with its discount factor */
  const ranked = (sel: Selection, qty: number) =>
    prints(sel)
      .map((f, index) => ({ f, index, base: dtfPrint[f].tiers.length ? tierPrice(dtfPrint[f].tiers, qty) : 0 }))
      .sort((a, b) => b.base - a.base)
      .map((p, i) => {
        const k = extraPrintFactor[Math.min(i, 2)];
        return { ...p, k, amount: textilePrintPrice(p.base, isOwn(sel), k) };
      });
  const unitAt = (sel: Selection, qty: number) => {
    let u = args.blank && !isOwn(sel) ? tierPrice(args.blank, qty) : 0;
    for (const p of ranked(sel, qty)) u += p.amount;
    return u;
  };
  const breakpoints = (sel: Selection) => {
    const set = new Set<number>(textileRuns);
    args.blank?.forEach((t) => set.add(t.from));
    return [...set].sort((a, b) => a - b).map((from) => ({ from, price: unitAt(sel, from) }));
  };
  /** Selection-specific minimum for blanks supplied by the workshop. */
  const colourRule = (sel: Selection): { min: number; note: string } | undefined => {
    if (!colors || isOwn(sel)) return undefined;
    // Old «other», cap «khaki» and shopper «light» retain the standard coloured minimum.
    const color = one(sel, 'color', palette[0].id);
    const min = colorMinimum(color);
    const noun = args.id === 'shopper' && color === 'white' ? 'Белые шопперы' : colors.noun;
    return min === 1 ? undefined : { min, note: `${noun} — от ${min} шт` };
  };
  /** smallest run for the selected colour; 1 without a colour minimum */
  const minQtyOf = (sel: Selection): number => colourRule(sel)?.min ?? 1;
  const blankMin = args.blank ? minPrice(args.blank) : 0;
  const maxQty = args.max ?? GARMENT_MAX;
  // price table columns: DTF tiers plus the blank's own tiers (caps: 1 / 10 / 30)
  const cols = [...new Set([...textileRuns, ...(args.blank ?? []).map((t) => t.from)])].sort((a, b) => a - b);
  return {
    id: args.id,
    name: args.name,
    short: args.short,
    image: args.image,
    // owner, 02.11.2026: prices up to 50 pcs; more than 50 — individual price (caps: up to 100)
    qty: { min: 1, max: maxQty, default: 1, individualAbove: true },
    options,
    fromPrice: blankMin + textilePrintPrice(minPrice(dtfPrint[args.formats[0]].tiers), !args.blank),
    table: {
      columns: qtyLabels(cols, { min: 1, max: maxQty, default: 1, individualAbove: true }),
      rows: [
        ...(args.blank
          ? [{ label: args.name, cells: cols.map((q) => `${args.blankFrom ? 'от ' : ''}${rub(tierPrice(args.blank!, q))}`) }]
          : []),
        ...args.formats.map((f) => ({ label: `+ печать DTF ${dtfPrint[f].label}`, cells: cols.map((q) => `+${rub(textilePrintPrice(tierPrice(dtfPrint[f].tiers, q), !args.blank))}`) })),
      ],
      note: `Больше ${maxQty} шт — цена рассчитывается индивидуально.`,
    },
    ladder: breakpoints,
    ...(colors ? { minQty: minQtyOf, minQtyNote: (sel: Selection) => colourRule(sel)?.note } : {}),
    quote: (sel) => {
      const qty = sel.qty;
      const breakdown: Quote['breakdown'] = [];
      const notes: string[] = [];
      if (args.blank && !isOwn(sel)) {
        breakdown.push({ label: args.blankFrom ? `${args.name} (от)` : args.name, amount: tierPrice(args.blank, qty), per: 'шт' });
      }
      const rp = ranked(sel, qty);
      for (const p of rp) {
        breakdown.push({
          label: `Печать DTF ${dtfPrint[p.f].label}${p.k < 1 ? ` (−${Math.round((1 - p.k) * 100)}%)` : ''}`,
          amount: p.amount,
          printIndex: p.index,
          discount: p.k < 1 ? { percent: Math.round((1 - p.k) * 100), original: textilePrintPrice(p.base, isOwn(sel)) } : undefined,
          per: 'шт',
        });
      }
      if (rp.length > 1) notes.push('Несколько принтов: самый дорогой — по полной цене, каждый следующий −30%.');
      const unit = unitAt(sel, qty);
      const nb = breakpoints(sel).find((t) => t.from > qty && t.price < unit);
      let error: string | undefined;
      const rule = colourRule(sel);
      if (rule && qty < rule.min) error = rule.note;
      if (args.blankFrom && !isOwn(sel)) notes.push('Наличие и точную цену изделия уточнит менеджер.');
      if (args.own && isOwn(sel)) notes.push(`${ownForms.own}: принесите ${ownForms.it} в мастерскую, напечатаем на ${ownForms.onIt}. Подойдут хлопок, смесовые ткани, синтетика.`);
      if (!args.blank) notes.push('Печать на вашем изделии. Подойдут хлопок, смесовые ткани, синтетика.');
      if (isOwn(sel)) notes.push(OWN_PRINT_NOTE);
      if (qty >= maxQty) notes.push(`Нужно больше ${maxQty} шт? Цену рассчитаем индивидуально — отправьте заявку.`);
      return {
        unit,
        total: Math.round(unit * qty),
        from: args.blankFrom && !isOwn(sel),
        breakdown,
        next: nb ? { qty: nb.from, unit: nb.price } : undefined,
        notes,
        error,
      };
    },
  };
}

// ---------------------------------------------------------------- sublimation (owner, 05.11.2026)

/** Sublimation print price per print by format; tiers «до 10 / до 20 / до 50 / от 100 шт» → 1–10 / 11–20 / 21–99 / 100+. */
export const subPrint: Record<'a6' | 'a5' | 'a4' | 'a3', { label: string; size: string; tiers: Tier[] }> = {
  a6: { label: 'А6', size: '10,5×14,8 см', tiers: tiers([1, 11, 21, 100], [175, 110, 80, 60]) },
  a5: { label: 'А5', size: '14,8×21 см', tiers: tiers([1, 11, 21, 100], [240, 150, 100, 80]) },
  a4: { label: 'А4', size: '21×29,7 см', tiers: tiers([1, 11, 21, 100], [400, 210, 150, 130]) },
  a3: { label: 'А3', size: '29,7×42 см', tiers: tiers([1, 11, 21, 100], [600, 380, 250, 200]) },
};
type SubFormat = keyof typeof subPrint;
const subTierFrom = [1, 11, 21, 100];

/** Product priced as optional blank + one or two sublimation prints (each side at its own price). */
function sublimated(args: { id: string; name: string; short: string; image?: string; blank?: Tier[]; min: number; places: number; formats: SubFormat[]; notes: string[]; places_?: string[] }): Product {
  const placeLabels = args.places_ ?? ['Сторона 1', 'Сторона 2'];
  const options: OptionGroup[] = [];
  for (let i = 0; i < args.places; i++) {
    options.push({
      id: `print${i + 1}`,
      label: args.places > 1 ? `${placeLabels[i]} · сублимация` : 'Размер печати · сублимация',
      type: 'one',
      choices: [
        ...(i > 0 ? [{ id: 'none', label: 'Нет' }] : []),
        ...args.formats.map((f) => ({ id: f, label: subPrint[f].label, hint: subPrint[f].size })),
      ],
      default: i === 0 ? (args.formats.includes('a4') ? 'a4' : args.formats[0]) : 'none',
      addable: i > 0,
    });
  }
  const prints = (sel: Selection): SubFormat[] =>
    options.map((g, i) => one(sel, g.id, i === 0 ? args.formats[0] : 'none')).filter((v): v is SubFormat => v in subPrint);
  const printAt = (f: SubFormat, qty: number) => textilePrintPrice(tierPrice(subPrint[f].tiers, qty), !args.blank);
  const unitAt = (sel: Selection, qty: number) =>
    (args.blank ? tierPrice(args.blank, qty) : 0) + prints(sel).reduce((a, f) => a + printAt(f, qty), 0);
  const breaks = [...new Set([args.min, ...subTierFrom.filter((t) => t > args.min), ...(args.blank ?? []).map((t) => t.from)])].sort((a, b) => a - b);
  // price table columns = the quote's steps: from the minimum (tshirt-sub: «10 шт», not «1–10 шт»), the print tiers above
  // it and the blank's own steps (shopper-sub: 230 ₽ from 50 pcs) — every cell is the price at its column's first quantity
  const cols = breaks;
  return {
    id: args.id,
    name: args.name,
    short: args.short,
    image: args.image,
    qty: { min: args.min, max: 2000, default: args.min },
    options,
    fromPrice: (args.blank ? minPrice(args.blank) : 0) + textilePrintPrice(Math.min(...args.formats.map((f) => minPrice(subPrint[f].tiers))), !args.blank),
    table: {
      columns: rangeLabels(cols),
      rows: [
        ...(args.blank ? [{ label: args.name, cells: cols.map((q) => rub(tierPrice(args.blank!, Math.max(q, args.min)))) }] : []),
        ...args.formats.map((f) => ({ label: `+ сублимация ${subPrint[f].label}`, cells: cols.map((q) => `+${rub(printAt(f, Math.max(q, args.min)))}`) })),
      ],
    },
    ladder: (sel) => breaks.map((from) => ({ from, price: unitAt(sel, from) })),
    quote: (sel) => {
      const qty = sel.qty;
      const breakdown: Quote['breakdown'] = [];
      if (args.blank) breakdown.push({ label: args.name, amount: tierPrice(args.blank, qty), per: 'шт' });
      prints(sel).forEach((f, i) => breakdown.push({ label: `Сублимация ${subPrint[f].label}${args.places > 1 ? ` (${placeLabels[i].toLowerCase()})` : ''}`, amount: printAt(f, qty), per: 'шт', printIndex: i }));
      const unit = unitAt(sel, qty);
      const nb = breaks.map((from) => ({ from, price: unitAt(sel, from) })).find((t) => t.from > qty && t.price < unit);
      return { unit, total: Math.round(unit * qty), breakdown, next: nb ? { qty: nb.from, unit: nb.price } : undefined, notes: args.blank ? args.notes : [...args.notes, OWN_PRINT_NOTE] };
    },
  };
}

/** a hoodie without print, any run (owner, 16.11.2026) — also quoted in the texts (faq.ts, services.ts) */
export const HOODIE_BLANK = 2600;

const tshirtColors = { min: COLOR_MIN.tshirt, noun: 'Цветные футболки' };

const textile: Category = {
  id: 'textile',
  name: 'Одежда и текстиль',
  page: '/pechat-na-futbolkah',
  products: [
    garment({
      id: 'tshirt-unisex',
      name: 'Футболка унисекс',
      short: '160–180 г/м², белая или чёрная',
      image: '/img/products/tshirts-640.webp',
      blank: tiers(textileRuns, [750, 710, 680, 650, 640, 630, 610, 600, 580, 570, 550]),
      formats: ['a6', 'a5', 'a4', 'a3'],
      // owner, 16.11.2026: up to 5 prints (was 4)
      places: 5,
      colors: tshirtColors,
      own: 'футболка',
    }),
    garment({
      id: 'tshirt-kids',
      name: 'Футболка детская',
      short: '100% хлопок, размеры 98–164',
      image: '/img/products/tshirts-640.webp',
      blank: tiers(textileRuns, [750, 680, 610, 550, 540, 530, 520, 510, 510, 500, 500]),
      // owner, 16.11.2026: up to 5 prints and up to А3 (was 2 prints up to А4)
      formats: ['a6', 'a5', 'a4', 'a3'],
      places: 5,
      colors: tshirtColors,
    }),
    garment({
      id: 'hoodie',
      name: 'Худи',
      short: '80% хлопок, 320 г/м², с начёсом',
      image: '/portfolio/scroll/constructivism-hoodie.webp',
      // owner, 16.11.2026: 2 600 ₽ at any run (was «от 2 000 ₽, уточняйте наличие»); all 11 colours, coloured from 5 pcs
      blank: tiers([1], [HOODIE_BLANK]),
      formats: ['a6', 'a5', 'a4', 'a3'],
      // owner, 16.11.2026 (after the hoodie): like T-shirts — up to 5 prints, each up to А3 (was 4)
      places: 5,
      colors: { min: COLOR_MIN.hoodie, noun: 'Цветные худи' },
      // owner, 16.11.2026: every clothing page has a «свой» tile — the customer's own hoodie, only the print
      own: 'худи',
      ownForms: { ours: 'Наше худи', own: 'Своё худи', it: 'его', onIt: 'нём' },
    }),
    garment({
      id: 'oversize',
      name: 'Футболка оверсайз',
      short: 'от 180 г/м², уточняйте наличие',
      image: '/img/products/tshirts-640.webp',
      blank: tiers([1], [1200]),
      blankFrom: true,
      formats: ['a6', 'a5', 'a4', 'a3'],
      places: 3,
    }),
    garment({
      id: 'polo',
      name: 'Поло',
      short: 'Premium · пике, 200 г/м²',
      image: '/img/catalog/previews/polo-front.webp',
      blank: tiers([1, 3, 4, 5, 7, 9, 10], [1830, 1730, 1630, 1530, 1400, 1300, 1220]),
      colors: { min: COLOR_MIN.polo, noun: 'Цветные поло' },
      own: 'поло',
      ownForms: { ours: 'Наше поло', own: 'Своё поло', it: 'его', onIt: 'нём' },
      max: 49,
      formats: ['a6', 'a5', 'a4', 'a3'],
      places: 2,
    }),
    garment({
      id: 'cap',
      name: 'Бейсболка',
      short: 'TEXTILLER, 100% хлопок, саржа, 5 панелей',
      image: '/img/products/caps-640.webp',
      blank: tiers([1, 7, 9, 10, 13, 15, 17, 20, 25, 30], [650, 610, 580, 550, 530, 510, 490, 470, 460, 450]),
      formats: ['a6'],
      // owner, 06.11.2026: front (≈11×6 cm), side (size depends on the cap), back above the clasp; own cap — print only
      // owner, 16.11.2026: up to 4 prints, all А6 (was 3)
      places: 4,
      own: 'бейсболка',
      max: 100,
      // owner, 16.11.2026: all 11 colours (was 7), white and black from 1 pc, coloured from 10 pcs
      colors: { min: COLOR_MIN.cap, noun: 'Цветные бейсболки' },
    }),
    garment({
      id: 'shopper',
      name: 'Шоппер',
      short: 'хлопковая сумка',
      image: '/portfolio/scroll/illustrated-tote.webp',
      blank: tiers(textileRuns, [450, 410, 380, 350, 320, 300, 290, 280, 270, 260, 250]),
      // owner, 16.11.2026: up to 2 prints, up to А4
      formats: ['a6', 'a5', 'a4'],
      places: 2,
      colors: { min: COLOR_MIN.shopper, noun: 'Цветные шопперы' },
      // spec 2026-11-16-shoppers-caps: the «Свой шоппер» tile — the customer's shopper, only the print
      own: 'шоппер',
      ownForms: { ours: 'Наш шоппер', own: 'Свой шоппер', it: 'его', onIt: 'нём' },
    }),
    // owner, 05.11.2026: light linen shopper for sublimation, from 10 pcs
    sublimated({
      id: 'shopper-sub',
      name: 'Шоппер для сублимации',
      short: 'небелёный лён, 330 г/м², от 10 шт',
      image: '/portfolio/scroll/illustrated-tote.webp',
      blank: tiers([10, 50], [250, 230]),
      min: 10,
      places: 2,
      formats: ['a6', 'a5', 'a4', 'a3'],
      notes: ['Светлый шоппер цвета небелёного льна, 330 г/м², 36×42 см (±3 см), ручки 70 см. Сублимация — яркая полноцветная печать, от 10 шт.'],
    }),
    // owner, 05.11.2026: synthetic t-shirt for sublimation, 720 ₽, from 10 pcs
    sublimated({
      id: 'tshirt-sub',
      name: 'Футболка для сублимации',
      short: '50% полиэстер / 50% хлопок, от 10 шт',
      image: '/img/products/tshirts-640.webp',
      blank: tiers([10], [720]),
      min: 10,
      places: 2,
      places_: ['Перед', 'Спина'],
      formats: ['a6', 'a5', 'a4', 'a3'],
      notes: ['Белая футболка для сублимации: 50% полиэстер / 50% хлопок, кулирная гладь, 180 г/м², Россия. Размеры детские 128–152 и взрослые 42–60 (XS–6XL). Заказ от 10 шт.'],
    }),
    sublimated({
      id: 'sub-print',
      name: 'Сублимационная печать',
      short: 'на вашем изделии из светлой синтетики',
      min: 1,
      places: 1,
      formats: ['a6', 'a5', 'a4', 'a3'],
      notes: ['Сублимация подходит для светлых тканей из полиэстера и изделий с полимерным покрытием. Подойдёт ли ваше изделие — подскажем.'],
    }),
    garment({
      id: 'apron',
      name: 'Фартук',
      short: 'уточняйте наличие',
      blank: tiers([1], [1000]),
      blankFrom: true,
      formats: ['a6', 'a5', 'a4'],
      places: 1,
    }),
    garment({
      id: 'own-item',
      name: 'Печать на вашем изделии',
      short: 'принесите свою вещь',
      formats: ['a6', 'a5', 'a4', 'a3'],
      // owner, 16.11.2026: print on the customer's own item — up to 5 prints (was 3), every next −30%
      places: 5,
    }),
  ],
};

// ---------------------------------------------------------------- mugs

// Anchor runs include the mug and printing. Boxes are charged separately.
const mugTiers = [1, 5, 10, 50, 200];

export const mugBoxPrice = 50;

const mugs: Category = {
  id: 'mugs',
  name: 'Кружки',
  page: '/pechat-na-kruzhkah',
  products: [
    tiered({
      id: 'mug',
      smooth: true,
      name: 'Кружка 330 мл',
      short: 'классическая, d=82 мм — кружка и печать в цене',
      image: '/img/mug-finishes/white.png',
      qty: { min: 1, max: 300, default: 1, individualAbove: true },
      variantLabel: 'Вид кружки',
      variants: [
        { id: 'white', label: 'Белая', hint: '330 мл', tiers: tiers(mugTiers, [650, 450, 350, 320, 250]) },
        { id: 'color', label: 'Цветная ручка и внутри', tiers: tiers(mugTiers, [750, 550, 470, 430, 340]) },
        { id: 'chameleon', label: 'Хамелеон', hint: 'рисунок проявляется от горячего', tiers: tiers(mugTiers, [1100, 980, 890, 820, 650]) },
        { id: 'glitter', label: 'Глиттер', hint: 'градиент с мелкими блёстками', tiers: tiers(mugTiers, [1630, 980, 890, 820, 650]) },
        { id: 'marble', label: 'Мрамор, зеркальное золото или серебро', hint: '3 цвета мрамора', tiers: tiers(mugTiers, [1950, 1170, 1070, 970, 780]) },
        { id: 'gold', label: 'Золото или серебро', tiers: tiers(mugTiers, [1320, 790, 730, 660, 530]) },
      ],
      choices: [
        {
          // Цвета ручки и внутренней глазури.
          id: 'inner',
          label: 'Цвет ручки и внутри',
          type: 'one',
          showWhen: { group: 'variant', value: 'color' },
          choices: [
            { id: 'navy', label: 'Тёмно-синий', swatch: '#0d1f8c' },
            { id: 'darkgreen', label: 'Тёмно-зелёный', swatch: '#0f5a40' },
            { id: 'black', label: 'Чёрный', swatch: '#141414' },
            { id: 'pink', label: 'Розовый', swatch: '#efb3c2' },
            { id: 'blue', label: 'Синий', swatch: '#2c5fd6' },
            { id: 'lime', label: 'Салатовый', swatch: '#7ed321' },
            { id: 'red', label: 'Красный', swatch: '#d9261c' },
            { id: 'orange', label: 'Оранжевый', swatch: '#f26a1b' },
            { id: 'yellow', label: 'Жёлтый', swatch: '#f6c21a' },
            { id: 'burgundy', label: 'Бордовый', swatch: '#741e35' },
          ],
          default: 'red',
        },
        {
          // owner's photo, 04.11.2026
          id: 'glitter',
          label: 'Цвет глиттера',
          type: 'one',
          showWhen: { group: 'variant', value: 'glitter' },
          choices: [
            { id: 'gold', label: 'Серебро — золото', swatch: '#e2bf3c' },
            { id: 'silver', label: 'Серебро — бирюза', swatch: '#77b6bf' },
            { id: 'turquoise', label: 'Розовый — бирюза', swatch: '#8fcbd0' },
            { id: 'pink', label: 'Серебро — сиреневый', swatch: '#cc95c8' },
            { id: 'pink-gold', label: 'Розовый — золото', swatch: '#d89c6b' },
          ],
          default: 'gold',
        },
        {
          id: 'marble',
          label: 'Покрытие',
          type: 'one',
          showWhen: { group: 'variant', value: 'marble' },
          choices: [
            { id: 'grey', label: 'Мрамор серый', swatch: '#8e8b94' },
            { id: 'pink', label: 'Мрамор розовый', swatch: '#e88a98' },
            { id: 'blue', label: 'Мрамор голубой', swatch: '#7fb0dc' },
            { id: 'mgold', label: 'Зеркальное золото', swatch: '#d4af37' },
            { id: 'msilver', label: 'Зеркальное серебро', swatch: '#bfc3c8' },
          ],
          default: 'grey',
        },
        {
          id: 'surface',
          label: 'Исполнение',
          type: 'one',
          showWhen: { group: 'variant', value: 'gold' },
          choices: [
            { id: 'gold', label: 'Золото', swatch: '#c3a347' },
            { id: 'silver', label: 'Серебро', swatch: '#bfc3c8' },

          ],
          default: 'gold',
        },
      ],
      extras: [{ id: 'mug-box', label: 'Белая коробка для кружки', price: mugBoxPrice }],
      notes: ['Кружка для сублимации 330 мл, d=82 мм. Цена включает кружку, печать по кругу и подготовку макета.'],
    }),
    // owner, 04.11.2026
    tiered({
      id: 'mug-big',
      smooth: true,
      name: 'Кружка 425 мл',
      short: 'увеличенной ёмкости, белая, d=82 мм',
      image: '/img/mug-finishes/large.png',
      qty: { min: 1, max: 300, default: 1, individualAbove: true },
      variants: [{ id: 'white', label: 'Белая 425 мл', tiers: tiers(mugTiers, [800, 600, 500, 430, 400]) }],
      notes: ['Кружка для сублимации увеличенной ёмкости, 425 мл, d=82 мм. Цена включает кружку и печать.'],
    }),
    tiered({
      id: 'coffee-set',
      smooth: true,
      name: 'Кофейный набор',
      short: 'чашка 150 мл, блюдце и ложка, белый',
      image: '/img/mug-finishes/coffee.png',
      qty: { min: 1, max: 300, default: 1, individualAbove: true },
      variants: [{ id: 'white', label: 'Белый 150 мл', tiers: tiers(mugTiers, [1630, 980, 890, 820, 650]) }],
      notes: ['Кофейный набор для сублимации: чашка 150 мл (d=78 мм), блюдце и ложка. Печатаем только на чашке. Блюдце и ложка остаются белыми.'],
    }),
    tiered({
      id: 'beer-mug',
      smooth: true,
      name: 'Пивная кружка 600 мл',
      short: 'белая, d=82 мм',
      image: '/img/mug-finishes/beer.png',
      qty: { min: 1, max: 300, default: 1, individualAbove: true },
      variants: [{ id: 'white', label: 'Белая 600 мл', tiers: tiers(mugTiers, [950, 800, 750, 690, 650]) }],
      notes: ['Пивная кружка для сублимации, 600 мл, d=82 мм. Цена включает кружку и печать.'],
    }),
  ],
};

// ---------------------------------------------------------------- badges, keychains, magnets

const badgeTiers = [25, 50, 200, 300, 400, 500];
const rollTiers = [2, 4, 10, 25, 50, 100, 200, 500];

const badges: Category = {
  id: 'badges',
  name: 'Значки',
  page: '/znachki',
  products: [
    tiered({
      id: 'badge-roll',
      smooth: true,
      name: 'Значок закатной',
      short: 'круглый, на булавке',
      image: '/img/products/badges-640.webp',
      qty: { min: rollTiers[0], max: 1000, default: 25, individualAbove: true },
      variantLabel: 'Диаметр',
      variants: [
        { id: 'd38', label: '38 мм', tiers: tiers(rollTiers, [150, 150, 90, 70, 60, 50, 40, 30]) },
        { id: 'd56', label: '56 мм', tiers: tiers(rollTiers, [150, 150, 100, 80, 70, 50, 50, 40]) },
      ],
    }),
    tiered({
      id: 'badge-pin',
      smooth: true,
      name: 'Значок на цанге',
      short: 'металлический, круглый',
      qty: { min: 25, max: 1000, default: 25, individualAbove: true },
      variantLabel: 'Диаметр',
      variants: [
        { id: 'd15', label: '15 мм', tiers: tiers(badgeTiers, [120, 110, 100, 90, 90, 80]) },
        { id: 'd25', label: '25 мм', tiers: tiers(badgeTiers, [200, 190, 170, 160, 140, 130]) },
        { id: 'd30', label: '30 мм', tiers: tiers(badgeTiers, [250, 230, 210, 190, 170, 150]) },
        { id: 'd35', label: '35 мм', tiers: tiers(badgeTiers, [310, 290, 260, 240, 210, 190]) },
      ],
    }),
  ],
};

const acrylicKeychain = tiered({
  id: 'keychain-acrylic', name: 'Прямоугольный акриловый брелок',
  short: '40 × 56 мм, фото с двух сторон', image: '/img/photo-gifts/keychain.webp',
  qty: { min: 1, max: 1000, default: 1 },
  variants: [{ id: 'std', label: '40 × 56 мм', tiers: [{ from: 1, price: 200 }] }],
});

const keychains: Category = {
  id: 'keychains',
  name: 'Брелоки',
  products: [
    acrylicKeychain,
    tiered({
      id: 'keychain-metal',
      name: 'Брелок металлический',
      short: 'с полноцветной печатью',
      qty: { min: 1, max: 1000, default: 1 },
      variants: [{ id: 'std', label: 'Металл', tiers: tiers([1, 100, 200, 300, 400, 500], [500, 420, 400, 380, 350, 330]) }],
    }),
  ],
};

const magnetTiers = [100, 200, 300, 400, 500];

const photoMagnet = tiered({
  id: 'photo-magnet', name: 'Акриловый фотомагнит', variantLabel: 'Размер магнита',
  short: 'Фото в прозрачном акриловом корпусе', image: '/img/photo-gifts/magnets.webp',
  qty: { min: 1, max: 100, default: 1 },
  variants: giftFinishes(250, { square: '105 × 105 мм', panorama: '133 × 60 мм' }),
});

const magnets: Category = {
  id: 'magnets',
  name: 'Магниты',
  products: [
    tiered({
      id: 'magnet-vinyl',
      name: 'Магнит виниловый',
      short: 'тиражи от 100 шт',
      qty: { min: 100, max: 3000, default: 100 },
      variantLabel: 'Размер',
      variants: [
        { id: 'r4060', label: '40×60 мм', tiers: tiers(magnetTiers, [35, 30, 28, 28, 26]) },
        { id: 's6060', label: '60×60 мм', tiers: tiers(magnetTiers, [36, 31, 30, 29, 28]) },
        { id: 'r6080', label: '60×80 мм', tiers: tiers(magnetTiers, [39, 35, 33, 30, 29]) },
        { id: 'c68', label: 'Круг 68 мм', tiers: tiers(magnetTiers, [36, 31, 30, 29, 28]) },
        { id: 'c50', label: 'Круг 50 мм', tiers: tiers(magnetTiers, [35, 30, 28, 28, 26]) },
      ],
    }),
    tiered({
      id: 'magnet-acrylic',
      name: 'Магнит акриловый',
      short: 'тиражи от 100 шт',
      qty: { min: 100, max: 3000, default: 100 },
      variantLabel: 'Размер',
      variants: [
        { id: 's105', label: '105×105 мм', tiers: tiers(magnetTiers, [160, 140, 120, 110, 90]) },
        { id: 'r10570', label: '105×70 мм', tiers: tiers(magnetTiers, [160, 140, 120, 110, 90]) },
        { id: 'r8055', label: '80×55 мм', tiers: tiers(magnetTiers, [130, 100, 90, 80, 75]) },
      ],
    }),
    photoMagnet,
  ],
};

// ---------------------------------------------------------------- 3D stickers (area)
// Owner (05.11.2026): epoxy 3D stickers, minimum 30 pcs; 5 ₽/см² simple cut, 7 ₽/см² complex cut;
// −5% from 100 pcs, −10% from 200 pcs. A sticker pack (several designs) is priced by the same formula
// (or individually); a set of 3×3 cm stickers: 3 pcs — 200 ₽/шт, 5 — 150 ₽/шт, 10–30 — 100 ₽/шт.
// Owner (05.11.2026, later): epoxy stickers up to 300 pcs, packs 10–200, more — individually; a set above 30 pcs
// is counted as epoxy stickers. Vinyl contour-cut stickers (matte or gloss, cut does not change the price):
// from 100 pcs, 100–299 — 0.25 ₽/см², 300+ — 0.2 ₽/см²; vinyl sticker packs from 50: А6 80 / А5 120, from 100: 70 / 105.

export const STICKER_MIN = 30;
export const stickerRate = { simple: 5, complex: 7 } as const;
/** discount by the total number of stickers in the order */
export const stickerDiscounts = [
  { from: 100, off: 0.05 },
  { from: 200, off: 0.1 },
];
const stickerOff = (count: number) => stickerDiscounts.filter((d) => count >= d.from).reduce((m, d) => Math.max(m, d.off), 0);
const cutGroup: OptionGroup = {
  id: 'cut',
  label: 'Вырубка',
  type: 'one',
  choices: [
    { id: 'simple', label: 'Простая', hint: `круг, квадрат, прямоугольник · ${stickerRate.simple} ₽/см²` },
    { id: 'complex', label: 'Сложная', hint: `по контуру рисунка · ${stickerRate.complex} ₽/см²` },
  ],
  default: 'simple',
};
const baseRateOf = (sel: Selection) => (one(sel, 'cut', 'simple') === 'complex' ? stickerRate.complex : stickerRate.simple);
/** small 3D stickers (owner, 05.11.2026): area under 4 cm² — +30% to the price */
export const SMALL_STICKER_AREA = 4;
export const SMALL_STICKER_EXTRA = 0.3;
const isSmall = (sel: Selection) => (sel.dims.w ?? 4) * (sel.dims.h ?? 4) < SMALL_STICKER_AREA;
/** price per cm² with the small-size surcharge */
const rateOf = (sel: Selection) => round(baseRateOf(sel) * (isSmall(sel) ? 1 + SMALL_STICKER_EXTRA : 1));
const smallNote = `Стикер меньше ${SMALL_STICKER_AREA} см² — цена +${Math.round(SMALL_STICKER_EXTRA * 100)}%.`;
export const STICKER_MAX = 300;
/** minimum order sum for single stickers (epoxy and vinyl), owner 05.11.2026 */
export const STICKER_MIN_SUM = 850;
/** smallest run for a size: the base minimum, or more — rounded up to tens — so the order is at least STICKER_MIN_SUM */
const minRun = (base: number, max: number, unitAt: (qty: number) => number) => {
  if (base * unitAt(base) >= STICKER_MIN_SUM) return base;
  let n = Math.ceil(base / 10) * 10;
  while (n < max && n * unitAt(n) < STICKER_MIN_SUM) n += 10;
  return Math.min(n, max);
};
export const PACK_MIN = 10;
export const PACK_MAX = 200;
const stickerTable = (label: string): PriceTable => ({
  columns: [`${STICKER_MIN}–99 шт`, '100–199 шт', `200–${STICKER_MAX} шт`],
  rows: [
    { label: `${label}: простая вырубка, за см²`, cells: [0, 0.05, 0.1].map((o) => rub(round(stickerRate.simple * (1 - o)))) },
    { label: `${label}: сложная вырубка, за см²`, cells: [0, 0.05, 0.1].map((o) => rub(round(stickerRate.complex * (1 - o)))) },
  ],
  note: `Стикер меньше ${SMALL_STICKER_AREA} см² — +${Math.round(SMALL_STICKER_EXTRA * 100)}% к цене. Минимальный заказ — ${STICKER_MIN} стикеров и не меньше ${STICKER_MIN_SUM} ₽ (для маленьких стикеров — больше штук), больше ${STICKER_MAX} — индивидуально. Цена стикера = площадь (ширина × высота, см²) × цена за см².`,
});
const PACK_SIZES = [3, 4, 5, 6, 8, 10, 12];
const epoxyMin = (sel: Selection) =>
  minRun(STICKER_MIN, STICKER_MAX, (n) => round((sel.dims.w ?? 4) * (sel.dims.h ?? 4) * rateOf(sel) * (1 - stickerOff(n))));
const minError = (n: number, w: number, h: number) =>
  `Минимальный заказ — ${STICKER_MIN_SUM} ₽: стикеров ${w}×${h} см — от ${n} шт.`;

// vinyl contour-cut stickers: price per cm² by the number of stickers, the cut does not change the price
export const VINYL_MIN = 100;
export const VINYL_PACK_MIN = 50;
export const vinylTiers: Tier[] = tiers([VINYL_MIN, 300], [0.25, 0.2]);
const vinylRate = (qty: number) => [...vinylTiers].reverse().find((t) => qty >= t.from)?.price ?? vinylTiers[0].price;
const vinylMin = (sel: Selection) => minRun(VINYL_MIN, 10000, (n) => round((sel.dims.w ?? 5) * (sel.dims.h ?? 5) * vinylRate(n)));
const vinylFilm: OptionGroup = {
  id: 'film',
  label: 'Плёнка',
  type: 'one',
  choices: [
    { id: 'gloss', label: 'Глянцевая' },
    { id: 'matte', label: 'Матовая' },
  ],
  default: 'gloss',
};
const vinylSticker: Product = {
  id: 'vinyl-sticker',
  name: 'Виниловые стикеры с контурной резкой',
  short: `глянец или мат, от ${VINYL_MIN} шт`,
  image: '/img/products/stickers-640.webp',
  qty: { min: VINYL_MIN, max: 10000, default: 140 },
  options: [vinylFilm],
  dims: [
    { id: 'w', label: 'Ширина', unit: 'см', min: 1, max: 30, default: 5 },
    { id: 'h', label: 'Высота', unit: 'см', min: 1, max: 30, default: 5 },
  ],
  fromPrice: vinylTiers[vinylTiers.length - 1].price,
  fromUnit: 'см²',
  table: {
    columns: [`${VINYL_MIN}–299 шт`, 'от 300 шт'],
    rows: [{ label: 'Виниловый стикер, за см²', cells: vinylTiers.map((t) => rub(t.price)) }],
    note: `Минимальный заказ — ${VINYL_MIN} стикеров и не меньше ${STICKER_MIN_SUM} ₽ (для маленьких стикеров — больше штук). Цена стикера = площадь (ширина × высота, см²) × цена за см², форма вырубки на цену не влияет.`,
  },
  minQty: (sel) => vinylMin(sel),
  ladder: (sel) => {
    const first = vinylMin(sel);
    const area = (sel.dims.w ?? 5) * (sel.dims.h ?? 5);
    return [{ from: first, price: round(area * vinylRate(first)) }, ...vinylTiers.filter((t) => t.from > first).map((t) => ({ from: t.from, price: round(area * t.price) }))];
  },
  quote: (sel) => {
    const w = sel.dims.w ?? 5;
    const h = sel.dims.h ?? 5;
    const area = round(w * h);
    const rate = vinylRate(sel.qty);
    const unit = round(area * rate);
    const next = vinylTiers.find((t) => t.from > sel.qty);
    return {
      unit,
      total: Math.round(unit * sel.qty),
      breakdown: [{ label: `Стикер ${w}×${h} см, ${one(sel, 'film', 'gloss') === 'matte' ? 'матовая' : 'глянцевая'} плёнка`, amount: unit, per: 'шт' }],
      next: next ? { qty: next.from, unit: round(area * next.price) } : undefined,
      notes: [`Площадь стикера ${String(area).replace('.', ',')} см² × ${String(rate).replace('.', ',')} ₽/см².`],
      error: sel.qty < vinylMin(sel) ? minError(vinylMin(sel), w, h) : undefined,
    };
  },
};

const stickers: Category = {
  id: 'stickers',
  name: 'Стикеры',
  page: '/nakleyki',
  products: [
    {
      id: 'sticker-3d',
      name: '3D-стикеры с эпоксидной смолой',
      short: `объёмные наклейки, от ${STICKER_MIN} шт`,
      image: '/img/products/stickers-640.webp',
      qty: { min: STICKER_MIN, max: STICKER_MAX, default: 50, individualAbove: true },
      options: [cutGroup],
      dims: [
        { id: 'w', label: 'Ширина', unit: 'см', min: 1, max: 20, default: 4 },
        { id: 'h', label: 'Высота', unit: 'см', min: 1, max: 20, default: 4 },
      ],
      fromPrice: stickerRate.simple,
      fromUnit: 'см²',
      table: stickerTable('Стикер'),
      minQty: (sel) => epoxyMin(sel),
      ladder: (sel) => {
        const base = round((sel.dims.w ?? 4) * (sel.dims.h ?? 4) * rateOf(sel));
        const first = epoxyMin(sel);
        return [{ from: first, price: base }, ...stickerDiscounts.filter((d) => d.from > first).map((d) => ({ from: d.from, price: round(base * (1 - d.off)) }))];
      },
      quote: (sel) => {
        const rate = rateOf(sel);
        const w = sel.dims.w ?? 4;
        const h = sel.dims.h ?? 4;
        const area = round(w * h);
        const off = stickerOff(sel.qty);
        const unit = round(area * rate * (1 - off));
        const notes = [`Площадь стикера ${String(area).replace('.', ',')} см² × ${String(rate).replace('.', ',')} ₽/см²${off ? ` − ${Math.round(off * 100)}% за тираж` : ''}.`];
        if (isSmall(sel)) notes.push(smallNote);
        const next = stickerDiscounts.find((d) => d.from > sel.qty);
        return {
          unit,
          total: Math.round(unit * sel.qty),
          breakdown: [{ label: `Стикер ${w}×${h} см, ${baseRateOf(sel) === stickerRate.complex ? 'сложная' : 'простая'} вырубка${isSmall(sel) ? ', маленький +30%' : ''}${off ? ` (−${Math.round(off * 100)}%)` : ''}`, amount: unit, per: 'шт' }],
          next: next ? { qty: next.from, unit: round(area * rate * (1 - next.off)) } : undefined,
          notes,
          error: sel.qty < epoxyMin(sel) ? minError(epoxyMin(sel), w, h) : undefined,
        };
      },
    },
    {
      id: 'sticker-pack',
      name: 'Стикерпак из 3D-стикеров',
      short: 'набор из нескольких разных стикеров',
      image: '/img/products/stickers-640.webp',
      qty: { min: PACK_MIN, max: PACK_MAX, default: PACK_MIN, individualAbove: true },
      options: [
        {
          id: 'count',
          label: 'Стикеров в одном наборе',
          type: 'one',
          choices: PACK_SIZES.map((n) => ({ id: String(n), label: `${n} шт` })),
          default: '6',
        },
        cutGroup,
        {
          id: 'layout',
          label: 'Компоновка',
          type: 'many',
          choices: [{ id: 'custom', label: 'Разные размеры или сложная раскладка' }],
          default: [],
        },
      ],
      dims: [
        { id: 'w', label: 'Ширина стикера', unit: 'см', min: 1, max: 20, default: 4 },
        { id: 'h', label: 'Высота стикера', unit: 'см', min: 1, max: 20, default: 4 },
      ],
      fromPrice: stickerRate.simple,
      fromUnit: 'см²',
      table: {
        columns: ['Цена'],
        rows: [{ label: 'Стикерпак', cells: ['по той же цене за см²'] }],
        note: `Стикеры в наборе считаются по площади, как отдельные; от ${PACK_MIN} до ${PACK_MAX} наборов, больше — индивидуально. Стикеры разного размера — посчитаем индивидуально.`,
      },
      ladder: (sel) => {
        const n = Number(one(sel, 'count', '6'));
        const per = (sel.dims.w ?? 4) * (sel.dims.h ?? 4) * rateOf(sel) * n;
        const breaks = [...new Set([PACK_MIN, ...stickerDiscounts.map((d) => Math.max(PACK_MIN, Math.ceil(d.from / n)))])].sort((x, y) => x - y);
        return breaks.map((from) => ({ from, price: round(per * (1 - stickerOff(from * n))) }));
      },
      quote: (sel) => {
        const n = Number(one(sel, 'count', '6'));
        const rate = rateOf(sel);
        const w = sel.dims.w ?? 4;
        const h = sel.dims.h ?? 4;
        const count = n * sel.qty;
        const off = stickerOff(count);
        const sticker = round(w * h * rate * (1 - off));
        const unit = round(sticker * n);
        const next = stickerDiscounts.find((d) => d.from > count);
        const packsMin = Math.max(PACK_MIN, Math.ceil(STICKER_MIN / n));
        return {
          unit,
          total: Math.round(unit * sel.qty),
          breakdown: [{ label: `${n} стикеров ${w}×${h} см по ${rub(sticker)}${off ? ` (−${Math.round(off * 100)}%)` : ''}`, amount: unit, per: 'шт' }],
          next: next ? { qty: Math.ceil(next.from / n), unit: round(w * h * rate * (1 - next.off) * n) } : undefined,
          notes: [
            `В заказе ${count} стикеров (${sel.qty} × ${n}). Скидка считается по общему числу стикеров: −5% от 100, −10% от 200.`,
            'Стикеры разного размера или сложная раскладка — посчитаем индивидуально.',
            ...(isSmall(sel) ? [smallNote] : []),
          ],
          error: many(sel, 'layout').includes('custom') ? 'Стикеры разного размера или сложная раскладка — индивидуальный расчёт.' :
            sel.qty < packsMin ? `Минимальный заказ — ${packsMin} наборов.` : undefined,
        };
      },
    },
    tiered({
      id: 'sticker-set',
      name: 'Набор 3D-стикеров 3×3 см',
      short: 'по вашим фото или картинкам, от 3 шт',
      image: '/img/products/stickers-640.webp',
      qty: { min: 3, max: 30, default: 3, moreIn: { product: 'sticker-3d', label: 'как 3D-стикеры', dims: { w: 3, h: 3 } } },
      variants: [{ id: 'std', label: '3×3 см', tiers: tiers([3, 5, 10], [200, 150, 100]) }],
      notes: ['Стикеры 3×3 см по вашим фото или картинкам. От 30 шт выгоднее считать как 3D-стикеры из эпоксидной смолы — по цене за см².'],
    }),
    vinylSticker,
    tiered({
      id: 'vinyl-pack',
      name: 'Стикерпак на виниловой плёнке',
      short: `А6 или А5, контурная резка, от ${VINYL_PACK_MIN} шт`,
      image: '/img/products/stickers-640.webp',
      qty: { min: VINYL_PACK_MIN, max: 200, default: VINYL_PACK_MIN, individualAbove: true },
      variantLabel: 'Формат листа',
      variants: [
        { id: 'a6', label: 'А6', hint: '10,5 × 14,8 см', tiers: tiers([VINYL_PACK_MIN, 100], [80, 70]) },
        { id: 'a5', label: 'А5', hint: '14,8 × 21 см', tiers: tiers([VINYL_PACK_MIN, 100], [120, 105]) },
      ],
      choices: [vinylFilm],
      notes: ['Лист со стикерами на виниловой плёнке с контурной резкой; цена не зависит от формы вырубки.'],
    }),
  ],
};

// ---------------------------------------------------------------- print: cards, flyers, notebooks, office

// Fixed print runs and unit rates from https://rpk-runa.ru/polygraphy (30.11.2026).
// Each listed service is rounded to whole rubles before multiplying by the ordered quantity.
interface PrintRow {
  label: string;
  choices: Record<string, string>;
  rates: Tier[];
  orderMin?: number;
}

const printRates = (runs: number[], source: number[]) => tiers(runs, source.map(Math.round));

const fixedPrintQty = ({ rates, orderMin = 1 }: PrintRow): QtyConfig => {
  const presets = rates.map(rate => rate.from);
  return { min: presets[0], default: presets[0], max: presets[presets.length - 1], presets, individualAbove: true, individualOther: true, orderMin };
};

function fixedPrintProduct(
  info: Pick<Product, 'id' | 'name' | 'short' | 'image'>,
  options: OptionGroup[], rows: PrintRow[], notes: string[], legacyError?: (sel: Selection) => string | undefined,
): Product {
  const defaults = Object.fromEntries(options.map(group => [group.id, group.default]));
  const rowOf = (values: Selection['options']) => rows.find(row => Object.entries(row.choices).every(([group, choice]) => {
    const value = values[group] ?? defaults[group];
    return value === choice;
  }));
  const qty = fixedPrintQty(rowOf({})!);
  const columns = [...new Set(rows.flatMap(row => row.rates.map(rate => rate.from)))].sort((a, b) => a - b);
  return {
    ...info, options, qty,
    qtyFor: sel => {
      const row = rowOf(sel.options);
      return row ? fixedPrintQty(row) : qty;
    },
    fromPrice: Math.min(...rows.map(row => minPrice(row.rates))),
    table: {
      columns: columns.map(count => `${count} шт`),
      rows: rows.map(row => ({
        label: row.label,
        cells: columns.map(count => {
          const rate = row.rates.find(item => item.from === count);
          return rate ? rub(rate.price) : '—';
        }),
      })),
      note: notes.join(' '),
    },
    ladder: sel => legacyError?.(sel) ? [] : rowOf(sel.options)?.rates ?? [],
    quote: sel => {
      const row = rowOf(sel.options);
      const rate = row?.rates.find(item => item.from === sel.qty);
      const min = row?.orderMin ?? 1;
      const error = legacyError?.(sel) ?? (sel.qty < min ? `Минимальный тираж — ${min} шт.` : undefined);
      if (error || !row || !rate) {
        return { unit: 0, total: 0, breakdown: [], notes, error: error ?? 'Для этого тиража или варианта нужен индивидуальный расчёт.' };
      }
      const next = nextTier(row.rates, sel.qty);
      return {
        unit: rate.price, total: rate.price * sel.qty,
        breakdown: [{ label: row.label, amount: rate.price, per: 'шт' }], notes,
        next: next && { qty: next.from, unit: next.price },
      };
    },
  };
}

export const NOTEBOOK_SHEETS = 30;
export function notebookStockError(options: Selection['options']) {
  if (options.sheets === '40') return 'Блокнот на 40 листов рассчитываем индивидуально.';
  if (options.cover !== undefined || (options.sheets !== undefined && options.sheets !== String(NOTEBOOK_SHEETS))) {
    return 'Блокнот из прежнего прайса рассчитываем индивидуально.';
  }
}
const notebookRuns = [20, 50, 100, 200, 300];
const notebookPrint = fixedPrintProduct(
  { id: 'notebook', name: 'Блокнот с вашей обложкой', short: `${NOTEBOOK_SHEETS} листов на металлической пружине`, image: '/portfolio/scroll/full-works-notebooks.webp' },
  [{ id: 'variant', label: 'Формат', type: 'one', default: 'a5', choices: [{ id: 'a5', label: 'А5', hint: '148 × 210 мм' }, { id: 'a6', label: 'А6', hint: '105 × 148 мм' }] }],
  [
    { label: 'А5, цветная обложка', choices: { variant: 'a5' }, rates: printRates(notebookRuns, [150, 110, 100, 100, 80]) },
    { label: 'А6, цветная обложка', choices: { variant: 'a6' }, rates: printRates(notebookRuns, [90, 80, 70, 70, 60]) },
  ],
  [`Внутри ${NOTEBOOK_SHEETS} листов бумаги 80 г/м². В цену входит печать спереди. Печать сзади на подложке 240 г/м², печать на внутренних листах и другие тиражи рассчитываем индивидуально.`],
  sel => notebookStockError(sel.options),
);

const cardRuns = [48, 96, 192, 288];
const cards: Category = {
  id: 'cards',
  name: 'Визитки',
  page: '/vizitki',
  products: [
    fixedPrintProduct(
      { id: 'business-cards', name: 'Визитки 90×50 мм', short: 'Цветная печать на матовой бумаге 300 г/м²', image: '/img/products/business-cards-640.webp' },
      [{ id: 'variant', label: 'Печать', type: 'one', default: 's1', choices: [
        { id: 's1', label: 'Односторонняя', hint: '4+0' }, { id: 's2', label: 'Двусторонняя', hint: '4+4' },
      ] }],
      [
        { label: 'Односторонняя печать', choices: { variant: 's1' }, rates: printRates(cardRuns, [7.50, 6.50, 5.90, 5.20]) },
        { label: 'Двусторонняя печать', choices: { variant: 's2' }, rates: printRates(cardRuns, [12.60, 10.50, 9.45, 8.40]) },
      ],
      ['Цена за визитку 90×50 мм на матовой бумаге 300 г/м². Другие тиражи рассчитываем индивидуально.'],
      sel => (sel.options.paper !== undefined && sel.options.paper !== 'matte') || sel.options.foil !== undefined
        ? 'Сохранённая конфигурация визиток отличается от текущего предложения.' : undefined,
    ),
  ],
};

type FlyerRow = { s: number[]; d: number[] };
const a5Paper = {
  thin: { s: [27, 24.75, 22.50, 20.25, 18], d: [40.50, 37.15, 33.75, 30.40, 27] },
  thick: { s: [47, 43, 39, 35, 31], d: [75, 69, 63, 56, 50] },
};
const flyerPrices = {
  a3: { label: 'А3', hint: '297 × 420 мм', first: 1, thin: { s: [75, 68.75, 62.50, 56.25, 45], d: [129, 118.25, 107.50, 96.75, 86] }, thick: { s: [150, 132, 120, 108, 96], d: [235, 215, 195, 175, 155] } },
  a4: { label: 'А4', hint: '210 × 297 мм', first: 2, thin: { s: [45, 41.30, 37.50, 33.80, 30], d: [72, 66, 60, 54, 48] }, thick: { s: [95, 85, 78, 70, 62], d: [150, 138, 125, 113, 100] } },
  a5: { label: 'А5', hint: '148 × 210 мм', first: 4, ...a5Paper },
  euro: { label: 'Еврофлаер', hint: '99 × 210 мм', first: 6, thin: { s: [18.90, 17.30, 15.75, 14.20, 12.60], d: [27, 24.75, 22.50, 20.25, 18] }, thick: { s: [31, 29, 26, 23, 21], d: [51, 47, 43, 38, 34] } },
  a6: { label: 'А6', hint: '105 × 148 мм', first: 8, ...a5Paper },
} satisfies Record<string, { label: string; hint: string; first: number; thin: FlyerRow; thick: FlyerRow }>;

const printSides: OptionGroup = {
  id: 'sides', label: 'Печать', type: 'one', default: 's',
  choices: [{ id: 's', label: 'Односторонняя' }, { id: 'd', label: 'Двусторонняя' }],
};

const flyerRows: PrintRow[] = [];
export const flyerDensity = (format: string, paper: string, sides: string): string => {
  if (paper === 'thin') return '80 г/м²';
  return format === 'a5' && sides === 'd' ? '115–200 г/м²' : '115–300 г/м²';
};
for (const [format, sheet] of Object.entries(flyerPrices)) {
  for (const paper of ['thin', 'thick'] as const) {
    for (const sides of ['s', 'd'] as const) {
      // А6 costs half the published whole-ruble А5 rate. For А4 the two-sheet rate also applies to one sheet.
      const rates = printRates([sheet.first, 20, 50, 100, 200], sheet[paper][sides]);
      if (format === 'a6') {
        for (const rate of rates) rate.price = Math.round(rate.price / 2);
      }
      if (format === 'a4') rates.unshift({ from: 1, price: rates[0].price });
      flyerRows.push({
        label: `${sheet.label}, ${flyerDensity(format, paper, sides)}, ${sides === 's' ? '1 сторона' : '2 стороны'}`,
        choices: { format, paper, sides },
        rates, orderMin: rates[0].from,
      });
    }
  }
}

const digitalPrint = fixedPrintProduct(
  { id: 'flyers', name: 'Листовки и флаеры', short: 'Цветная цифровая печать на одной или двух сторонах', image: '/img/print/baltic-flyers.webp' },
  [
    { id: 'format', label: 'Формат', type: 'one', default: 'a4', choices: Object.entries(flyerPrices).map(([id, { label, hint }]) => ({ id, label, hint })) },
    { id: 'paper', label: 'Бумага', type: 'one', default: 'thin', choices: [
      { id: 'thin', label: '80 г/м²' }, { id: 'thick', label: 'Плотная', hint: '115–300 г/м², при двусторонней печати А5 — 115–200 г/м²' },
    ] },
    printSides,
  ],
  flyerRows,
  ['Цены указаны за лист выбранного формата. Другие тиражи рассчитываем индивидуально.'],
  sel => sel.options.stock === 'legacy-115-300'
    ? 'Двустороннюю печать А5 на ранее выбранной бумаге 115–300 г/м² рассчитываем индивидуально.' : undefined,
);

const flyers: Category = {
  id: 'flyers',
  name: 'Листовки и полиграфия',
  page: '/poligrafiya',
  products: [
    digitalPrint,
    notebookPrint,
    tiered({
      id: 'office',
      name: 'Печать документов',
      short: 'ч/б и цветная, от 1 листа',
      qty: { min: 1, max: 500, default: 10 },
      variantLabel: 'Формат и цвет',
      variants: [
        { id: 'a4bw', label: 'А4 ч/б', tiers: tiers([1], [15]) },
        { id: 'a4c', label: 'А4 цветная', tiers: tiers([1], [25]) },
        { id: 'a3bw', label: 'А3 ч/б', tiers: tiers([1], [30]) },
        { id: 'a3c', label: 'А3 цветная', tiers: tiers([1], [40]) },
      ],
    }),
  ],
};

// ---------------------------------------------------------------- calendars

const calendars: Category = {
  id: 'calendars',
  name: 'Календари',
  page: '/kalendari',
  products: [
    (() => {
      // Розничные цены за один календарь по тиражам.
      const runs = [10, 50, 100, 200, 300, 500, 1000];
      const models: { id: string; label: string; hint: string; prices: number[] }[] = [
        { id: 'midi3', label: 'МИДИ, 3 рекламных поля', hint: '325 мм, 3 блока', prices: [740, 700, 645, 555, 515, 490, 460] },
        { id: 'midi1', label: 'МИДИ, 1 рекламное поле', hint: '325 мм, 3 блока', prices: [605, 555, 515, 475, 450, 420, 385] },
        { id: 'mini3', label: 'МИНИ, 3 рекламных поля', hint: '297 мм, 3 блока', prices: [540, 500, 490, 475, 460, 450, 435] },
        { id: 'mini1', label: 'МИНИ, 1 рекламное поле', hint: '297 мм, 3 блока', prices: [450, 420, 410, 395, 385, 370, 355] },
        { id: 'trio', label: '«3 в 1», 1 рекламное поле', hint: '335 мм, один большой блок', prices: [460, 420, 410, 395] },
      ];
      const STRIP = { none: 0, silver: 110, gold: 130 }; // owner, 04.11.2026
      const FOLD = 40; // owner, 04.11.2026
      const tiersOf = (m: (typeof models)[number]) => tiers(runs.slice(0, m.prices.length), m.prices);
      const model = (sel: Selection) => models.find((m) => m.id === one(sel, 'model', 'midi3')) ?? models[0];
      const extras = (sel: Selection) => {
        const strip = one(sel, 'strip', 'none') as keyof typeof STRIP;
        const fold = many(sel, 'fold').includes('fold');
        return { strip, stripPrice: STRIP[strip] ?? 0, fold, foldPrice: fold ? FOLD : 0 };
      };
      const p: Product = {
        id: 'cal-quarterly',
        name: 'Квартальный календарь',
        short: 'МИДИ, МИНИ и «3 в 1», от 10 шт',
        image: '/img/products/calendar-640.webp',
        qty: { min: 10, max: 5000, default: 50 },
        options: [
          { id: 'model', label: 'Модель', type: 'one', choices: models.map((m) => ({ id: m.id, label: m.label, hint: m.hint })), default: 'midi3' },
          {
            id: 'strip',
            label: 'Металлическая планка',
            type: 'one',
            choices: [
              { id: 'none', label: 'Без планки' },
              { id: 'silver', label: 'Серебро', hint: `+${STRIP.silver} ₽/шт` },
              { id: 'gold', label: 'Золото', hint: `+${STRIP.gold} ₽/шт` },
            ],
            default: 'none',
          },
          {
            id: 'fold',
            label: 'Постер',
            type: 'many',
            choices: [{ id: 'fold', label: 'Подгиб постера', hint: `+${FOLD} ₽/шт, верх плотнее` }],
            default: [],
          },
        ],
        fromPrice: Math.min(...models.map((m) => Math.min(...m.prices))),
        qtyFor: (sel) => model(sel).id === 'trio' ? { ...p.qty, max: 200, individualAbove: true } : p.qty,
        table: {
          columns: runs.map((r) => `от ${r} шт`),
          rows: [
            ...models.map((m) => ({ label: m.label, cells: runs.map((_, i) => (m.prices[i] ? rub(m.prices[i]) : '—')) })),
            { label: '+ металлическая планка: серебро / золото', cells: runs.map(() => `+${STRIP.silver} / +${STRIP.gold} ₽`) },
            { label: '+ подгиб постера', cells: runs.map(() => `+${rub(FOLD)}`) },
          ],
          note: 'Цена за 1 календарь. «3 в 1» — тиражом до 200 шт, больше — по запросу.',
        },
        ladder: (sel) => tiersOf(model(sel)),
        quote: (sel) => {
          const m = model(sel);
          const t = tiersOf(m);
          const base = tierPrice(t, sel.qty);
          const x = extras(sel);
          const unit = base + x.stripPrice + x.foldPrice;
          const breakdown: Quote['breakdown'] = [{ label: `Календарь ${m.label}`, amount: base, per: 'шт' }];
          if (x.stripPrice) breakdown.push({ label: `Металлическая планка (${x.strip === 'gold' ? 'золото' : 'серебро'})`, amount: x.stripPrice, per: 'шт' });
          if (x.foldPrice) breakdown.push({ label: 'Подгиб постера', amount: x.foldPrice, per: 'шт' });
          const nt = nextTier(t, sel.qty);
          const notes: string[] = [];
          if (m.id === 'trio' && sel.qty > 200) notes.push('«3 в 1» больше 200 шт — цену рассчитаем индивидуально, отправьте заявку.');
          return {
            unit,
            total: Math.round(unit * sel.qty),
            breakdown,
            next: nt ? { qty: nt.from, unit: unit - base + nt.price } : undefined,
            notes,
            error: m.id === 'trio' && sel.qty > 200 ? '«3 в 1» больше 200 шт — индивидуальный расчёт.' : undefined,
          };
        },
      };
      return p;
    })(),
    tiered({
      id: 'cal-wall',
      name: 'Настенный календарь',
      short: 'плакат или перекидной',
      qty: { min: 1, max: 1000, default: 10 },
      variantLabel: 'Вид',
      variants: [
        { id: 'poster', label: 'Плакат А3', hint: '1 лист', tiers: tiers([1, 21, 51, 101], [200, 195, 185, 180]) },
        { id: 'flip-a4', label: 'Перекидной А4', hint: '13 листов', tiers: tiers([1, 21, 51, 101], [765, 595, 530, 460]) },
        { id: 'flip-a3', label: 'Перекидной А3', hint: '13 листов', tiers: tiers([1, 21, 51, 101], [1530, 1190, 1055, 925]) },
      ],
    }),
    tiered({
      id: 'cal-desk',
      name: 'Настольный календарь «домик»',
      short: '200×95 мм',
      qty: { min: 1, max: 1000, default: 20 },
      variantLabel: 'Вид',
      variants: [
        { id: 'plain', label: 'Обычный домик', tiers: tiers([1, 50, 100], [80, 70, 60]) },
        { id: 'tearoff', label: 'С отрывными месяцами', tiers: tiers([1, 50, 100], [350, 345, 310]) },
      ],
    }),
    (() => {
      const packs: Tier[] = tiers([100, 200, 300, 500, 1000, 10000], [815, 1520, 2335, 2840, 5270, 22310]);
      const p: Product = {
        id: 'cal-pocket',
        name: 'Карманные календари',
        short: 'Двусторонняя печать, цена за весь тираж',
        qty: { min: 100, max: 10000, default: 100, presets: packs.map((t) => t.from) },
        fromPrice: Math.min(...packs.map(pack => round(pack.price / pack.from))),
        table: { columns: ['Цена за тираж'], rows: packs.map((t) => ({ label: `${t.from.toLocaleString('ru-RU')} шт`, cells: [rub(t.price)] })) },
        quote: (sel) => {
          const pack = packs.find((t) => t.from >= sel.qty) ?? packs[packs.length - 1];
          return {
            unit: round(pack.price / pack.from),
            total: pack.price,
            breakdown: [{ label: `Тираж ${pack.from.toLocaleString('ru-RU')} шт`, amount: pack.price, per: 'заказ' }],
            notes: ['Карманные календари печатаются тиражами. Цена указана за весь тираж.'],
          };
        },
      };
      return p;
    })(),
  ],
};

// ---------------------------------------------------------------- wide format (area)

const wideMaterials: Record<string, { label: string; perM2: number; from?: boolean }> = {
  film: { label: 'Плёнка с печатью', perM2: 1050 },
  'film-cut': { label: 'Плёнка с печатью и контурной резкой', perM2: 1350 },
  'film-mount': { label: 'Плёнка с резкой на монтажной плёнке', perM2: 2300 },
  banner: { label: 'Баннер', perM2: 1300 },
  pvc: { label: 'Таблички из ПВХ 3–10 мм', perM2: 4800, from: true },
};

const wide: Category = {
  id: 'wide',
  name: 'Широкоформатная печать',
  page: '/shirokoformatnaya-pechat',
  products: [
    {
      id: 'wide-print',
      name: 'Широкоформатная печать',
      short: 'Выберите материал и укажите ширину и высоту одного изделия в сантиметрах.',
      qty: { min: 1, max: 100, default: 1 },
      options: [
        { id: 'material', label: 'Материал', type: 'one', choices: Object.entries(wideMaterials).map(([id, m]) => ({ id, label: m.label, hint: `${m.from ? 'от ' : ''}${m.perM2.toLocaleString('ru-RU')} ₽/м²` })), default: 'film' },
      ],
      dims: [
        { id: 'w', label: 'Ширина', unit: 'см', min: 10, max: 500, default: 100 },
        { id: 'h', label: 'Высота', unit: 'см', min: 10, max: 500, default: 100 },
      ],
      fromPrice: wideMaterials.film.perM2,
      fromUnit: 'м²',
      table: { columns: ['Цена за м²'], rows: Object.values(wideMaterials).map((m) => ({ label: m.label, cells: [`${m.from ? 'от ' : ''}${rub(m.perM2)}`] })) },
      quote: (sel) => {
        const m = wideMaterials[one(sel, 'material', 'film')] ?? wideMaterials.film;
        const area = round(((sel.dims.w ?? 100) * (sel.dims.h ?? 100)) / 10000);
        const unit = Math.round(area * m.perM2);
        return {
          unit,
          total: unit * sel.qty,
          from: m.from,
          breakdown: [{ label: `${m.label}, ${String(area).replace('.', ',')} м²`, amount: unit, per: 'шт' }],
          notes: [`${m.from ? 'от ' : ''}${m.perM2.toLocaleString('ru-RU')} ₽ за м². Монтаж и сложная резка — по договорённости.`],
        };
      },
    },
  ],
};

// ---------------------------------------------------------------- photo gifts

export const photoGiftPrices = { paperBall: 550, metalBall: 800 } as const;

const giftQty: QtyConfig = { min: 1, max: 100, default: 1 };
const puzzleDetails = { short: 'Пазл с сублимационной печатью' };

function giftFinishes(price: number, labels: Record<string, string>) {
  return Object.entries(labels).map(([id, label]) => ({ id, label, tiers: [{ from: 1, price }] }));
}

// Розничный прайс заготовок Зенона, Калининград, 09.12.2026.
const stoneBlanks = [
  { id: 'square-200x200', label: 'Квадрат, 20 × 20 см', cost: 484 },
  { id: 'semicircle-200x200', label: 'Полукруг, 20 × 20 см', cost: 431 },
  { id: 'rect-200x300', label: 'Прямоугольник, 20 × 30 см', cost: 735 },
];

const gifts: Category = {
  id: 'gifts',
  name: 'Фотоподарки',
  page: '/fotopodarki',
  products: [
    fixed('puzzle-a3', 'Пазл А3', 1140, puzzleDetails),
    fixed('puzzle-a4', 'Пазл А4', 1020, puzzleDetails),
    fixed('puzzle-a5', 'Пазл А5', 780, puzzleDetails),
    fixed('puzzle-heart', 'Пазл «Сердце»', 1020, puzzleDetails),
    tiered({
      id: 'pillow', name: 'Подушка с фото', image: '/img/photo-gifts/cushion.webp',
      short: '40 × 40 см, габардиновая наволочка на молнии, наполнитель — синтепон. Сублимационная печать.',
      qty: giftQty,
      variants: [{ id: 'front', label: 'Печать с одной стороны', tiers: [{ from: 1, price: 1450 }] }],
      extras: [{ id: 'second-side', label: 'Печать со второй стороны', price: 500 }],
    }),
    fixed('mousepad', 'Коврик для мыши', 900, { short: '20 × 24 см, сублимационная печать' }),
    tiered({
      id: 'pennant', name: 'Вымпел', short: 'Сублимационная печать', qty: giftQty,
      variantLabel: 'Цвет шнура',
      variants: giftFinishes(1100, { gold: 'Золотой', tricolor: 'Триколор', blue: 'Синий' }),
    }),
    fixed('ball', 'Ёлочный шар Ø70 мм', photoGiftPrices.paperBall, {
      short: 'Прозрачный пластиковый шар с двусторонней полиграфической вставкой',
    }),
    tiered({
      id: 'ball-metal', name: 'Ёлочный шар Ø80 мм', qty: giftQty,
      short: 'Пластиковый шар с алюминиевой вставкой Ø50 мм для сублимационной печати',
      variantLabel: 'Цвет шара',
      variants: giftFinishes(photoGiftPrices.metalBall, {
        red: 'Красный', blue: 'Голубой', green: 'Зелёный', gold: 'Золотой', silver: 'Серебряный',
        'tinsel-gold': 'Прозрачный с золотой мишурой', 'tinsel-silver': 'Прозрачный с серебряной мишурой',
      }),
    }),
    tiered({
      id: 'stone', name: 'Фотокамень', short: 'Сублимационная печать на камне', qty: giftQty,
      variantLabel: 'Форма и размер',
      variants: stoneBlanks.map(({ id, label, cost }) => ({
        id, label, tiers: [{ from: 1, price: Math.round(cost * 4 / 10) * 10 }],
      })),
    }),
    fixed('mirror', 'Зеркальце с фото', 850),
    photoMagnet,
    acrylicKeychain,
    fixed('printed-socks', 'Пара носков с принтом', 600, {
      short: 'Фото или логотип на верхней части носков', image: '/img/photo-gifts/socks.webp',
    }),
  ],
};

// ---------------------------------------------------------------- prints without application (transfers)
// Sheets above the limit require an individual quote.
export const SHEET_MAX = 50;
// A4 costs half of A3 for every run. Through four sheets the retail rate stays flat.
const sheetTiers = [1, 4, 5, 10, 30];
const subSheetA3 = [220, 220, 180, 160, 120];

const transfers: Category = {
  id: 'transfers',
  name: 'DTF и сублимация без нанесения',
  page: '/dtf-pechat',
  products: [
    tiered({
      id: 'dtf-sheet',
      name: 'DTF-печать листами А3',
      short: 'готовые трансферы, поле 28×38 см',
      qty: { min: 1, max: SHEET_MAX, default: 1, individualAbove: true },
      variants: [{ id: 'a3', label: 'Лист А3 — 28×38 см', tiers: tiers([1, 4, 5, 7, 8, 9, 10, 13, 16, 19, 23, 26, 30], [900, 800, 700, 630, 580, 540, 500, 470, 450, 430, 420, 410, 400]) }],
      notes: ['Цена за лист: на одном листе можно разместить сколько угодно принтов, которые поместятся в поле 28×38 см.'],
    }),
    tiered({
      id: 'sub-sheet',
      smooth: true,
      name: 'Сублимационная печать листами',
      short: 'на сублимационной бумаге, А3 или А4',
      qty: { min: 1, max: SHEET_MAX, default: 1, individualAbove: true },
      variantLabel: 'Формат листа',
      variants: [
        { id: 'a3', label: 'А3', hint: '29,7 × 42 см', tiers: tiers(sheetTiers, subSheetA3) },
        { id: 'a4', label: 'А4', hint: '21 × 29,7 см', tiers: tiers(sheetTiers, subSheetA3.map((p) => p / 2)) },
      ],
      notes: ['Цена за лист: на листе можно разместить несколько принтов.'],
    }),
  ],
};

export const categories: Category[] = [textile, transfers, mugs, badges, keychains, magnets, stickers, cards, flyers, calendars, wide, gifts];

export const findCategory = (id: string) => categories.find((c) => c.id === id);
export const findProduct = (categoryId: string, productId?: string) => {
  const c = findCategory(categoryId);
  const match = c?.products.find((p) => p.id === productId);
  // A retired flyer or gift must not be quoted as the first product of its category.
  if ((categoryId === 'flyers' || categoryId === 'gifts') && productId) return match;
  return match ?? c?.products[0];
};

/** Lowest "от" price of a category, for cards and JSON-LD. */
export const categoryFrom = (id: string): { price: number; unit: string } => {
  const c = findCategory(id);
  if (!c) return { price: 0, unit: 'шт' };
  // "print on your own item" (DTF or sublimation) has no blank price, so it would make "от" misleadingly low
  const pool = c.products.filter((p) => p.id !== 'own-item' && p.id !== 'sub-print');
  const p = pool.reduce((a, b) => (b.fromPrice < a.fromPrice && !b.fromUnit ? b : a), pool[0]);
  return { price: p.fromPrice, unit: p.fromUnit ?? 'шт' };
};

export const defaultSelection = (p: Product): Selection => {
  const options: Selection['options'] = {};
  for (const g of p.options ?? []) options[g.id] = g.default ?? (g.type === 'many' ? [] : g.choices[0].id);
  // Persist the fixed stock so old orders with unspecified paper remain distinguishable.
  if (p.id === 'business-cards') options.paper = 'matte';
  const dims: Selection['dims'] = {};
  for (const d of p.dims ?? []) dims[d.id] = d.default;
  return { options, dims, qty: p.qty.default };
};


/**
 * The colours of a product (its `color` group) with the smallest run of each, taken from the pricing rules (minQty),
 * not from the chip hints.
 * Empty for an unknown product or one without colours.
 */
export function colorChoices(categoryId: string, productId: string): (Choice & { min: number })[] {
  const p = findCategory(categoryId)?.products.find((x) => x.id === productId);
  const g = p?.options?.find((x) => x.id === 'color');
  if (!p || !g) return [];
  return g.choices.map((c) => {
    const s = defaultSelection(p);
    s.options.color = c.id;
    return { ...c, min: Math.max(p.qty.min, p.minQty?.(s) ?? 1) };
  });
}
