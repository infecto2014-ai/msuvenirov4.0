// Client-side estimate ("смета"): several calculator lines sent as one order.
// Stored in localStorage; every change is broadcast with a window event.
import { sizedDetails, sizeSummary, type Sizes } from './order-options';
import { trackGoal } from './analytics';
import { ESTIMATE_EVENT, ESTIMATE_KEY, ESTIMATE_MAX_LINES, retiredItemKind, savedCard } from './estimate-count';
import { editorPriceFields } from './editor-price';
import { editorVariants } from './editor-catalog';
import type { EstimateDesign } from './estimate-design';
import { readExtras, removeDesign, updateExtras, type OrderAttachment } from './editor-storage';
export type { OrderAttachment } from './editor-storage';
import { rub, findProduct, notebookStockError, NOTEBOOK_SHEETS, type Product, type QtyConfig, type Selection } from '@/data/pricing';

export interface EstimateItem {
  id: string;
  design?: EstimateDesign;
  sizes?: Sizes;
  title: string;
  details: string;
  qty: number;
  unitPrice: number;
  total: number;
  /** price is a lower bound */
  from?: boolean;
  /** what the calculator had selected — lets the estimate recalculate when the quantity changes */
  calc?: { cat: string; product: string; sel: Selection };
  /** quantity outside the product's limits (price is individual) */
  note?: string;
}

const KEY = ESTIMATE_KEY;
export { ESTIMATE_EVENT };
export const ORDER_OPEN_EVENT = 'order:open';

/** an old or broken `calc` (no options object, no numeric qty) is dropped; the line itself stays */
const sane = (i: EstimateItem): EstimateItem => {
  const c = i.calc as unknown as { cat?: unknown; product?: unknown; sel?: { options?: unknown; qty?: unknown } } | undefined;
  const ok =
    !!c && typeof c === 'object' && typeof c.cat === 'string' && typeof c.product === 'string' &&
    !!c.sel && typeof c.sel === 'object' && !!c.sel.options && typeof c.sel.options === 'object' && typeof c.sel.qty === 'number';
  if (ok || i.calc === undefined) return i;
  const { calc: _drop, ...rest } = i;
  return rest;
};

/** Historical text-only lines may have a printed format but no calculator state. */
export function flyerOrderMinimum(item: EstimateItem): number | undefined {
  const calc = item.calc;
  const product = findProduct('flyers', 'flyers')!;
  if (calc) {
    if (calc.cat !== 'flyers' || calc.product !== 'flyers') return;
    return product.qtyFor!(calc.sel).orderMin;
  }
  if (!/листов(?:к|ок)|флай?ер/i.test(item.title)) return;
  const text = [item.title, item.details].join(' ');
  const format = /евро|1\s*\/\s*3\s*[аa]4/i.test(text) ? 'euro' : text.match(/[аa]\s*([3-6])(?:\D|$)/i)?.[1];
  if (!format) return;
  return product.qtyFor!({ options: { format: format === 'euro' ? format : 'a' + format }, qty: item.qty, dims: {} }).orderMin;
}

export function shopperOrderMinimum(item: EstimateItem): number | undefined {
  const product = findProduct('textile', 'shopper')!;
  if (item.design?.productId === 'shopper') {
    return product.minQty!({ qty: item.qty, options: { color: item.design.color || 'natural' }, dims: {} });
  }
  if (item.calc?.cat === 'textile' && item.calc.product === 'shopper') return product.minQty!(item.calc.sel);
}

export function shopperRunError(item: EstimateItem) {
  const min = shopperOrderMinimum(item);
  if (min && item.qty < min) return `Для шоппера этого цвета минимальный тираж — ${min} шт.`;
}

export function flyerRunError(item: EstimateItem) {
  const minimum = flyerOrderMinimum(item);
  if (minimum !== undefined && (!Number.isSafeInteger(item.qty) || item.qty < minimum)) {
    return `В корзине ${item.qty} шт. Минимальный тираж этого формата — ${minimum} шт.`;
  }
}

// Only these former fixed-price gifts changed price. An exact old title can identify a text-only line.
const oldGiftTitles = new Map([
  ['Ёлочный шар 70 мм', 'ball'], ['Коврик для мыши', 'mousepad'],
  ['Пазл А3', 'puzzle-a3'], ['Пазл А4', 'puzzle-a4'], ['Пазл А5', 'puzzle-a5'], ['Пазл «Сердце»', 'puzzle-heart'],
]);

export function currentGiftPrice(item: EstimateItem): EstimateItem | undefined {
  if (item.design) return;
  let calc = item.calc;
  if (!calc && !item.note && !item.from) {
    const product = oldGiftTitles.get(item.title);
    if (product) calc = { cat: 'gifts', product, sel: { qty: item.qty, options: {}, dims: {} } };
  }
  if (calc?.cat === 'gifts' && calc.sel?.options && typeof calc.sel.options === 'object') return refreshCatalogPrice(item, calc);
}

// Retain the specifications of historical orders when refreshing catalogue prices.
function refreshEstimatePrice(item: EstimateItem, stored: boolean): EstimateItem {
  const gift = currentGiftPrice(item);
  if (gift) return gift;
  const shortRun = flyerRunError(item);
  let calc = item.calc;
  const card = savedCard(item);
  const fortySheets = /(?:^|\D)40\s+(?:чистых\s+)?лист/i.test(item.details);
  if (card === 'retired') return item;
  if (card) {
    calc = { cat: 'cards', product: 'business-cards', sel: { qty: item.qty, dims: {}, options: { variant: card.variant, paper: 'matte' } } };
  } else if (calc?.cat !== 'flyers' || !['flyers', 'notebook'].includes(calc.product)) {
    if (!calc && /блокнот/i.test(item.title) && fortySheets) {
      return { ...item, note: notebookStockError({ sheets: '40' }), unitPrice: 0, total: 0 };
    }
    return shortRun ? { ...item, note: shortRun, unitPrice: 0, total: 0 } : item;
  }
  const product = findProduct(calc.cat, calc.product);
  if (product?.id !== calc.product) return item;
  let sel = { ...calc.sel, qty: item.qty };
  if (stored && calc.product === 'flyers' && sel.options.format === 'a5' && sel.options.sides === 'd' &&
      sel.options.paper === 'thick' && /115\s*[–—-]\s*300/.test(item.details)) {
    sel = { ...sel, options: { ...sel.options, stock: 'legacy-115-300' } };
  }
  if (calc.product === 'notebook') {
    const options = { ...sel.options };
    if (fortySheets) options.sheets = '40';
    else options.sheets ??= stored ? 'legacy' : String(NOTEBOOK_SHEETS);
    sel = { ...sel, options };
  }
  const quote = product.quote(sel);
  const note = shortRun ?? quote.error;
  return {
    ...item, calc: { ...calc, sel }, note, from: quote.from,
    unitPrice: note ? 0 : quote.unit, total: note ? 0 : quote.total,
  };
}

function partitionEstimate(items: EstimateItem[]) {
  const groups: Record<'active' | 'card' | 'gift', EstimateItem[]> = { active: [], card: [], gift: [] };
  for (const item of items) groups[retiredItemKind(item) ?? 'active'].push(item);
  return groups;
}

let retiredGifts: EstimateItem[] = [];
export const hasRetiredGifts = () => retiredGifts.length > 0;
let retiredCards: EstimateItem[] = [];
export const hasRetiredCards = () => retiredCards.length > 0;

function refreshStoredPrice(item: EstimateItem): EstimateItem {
  const { calc, design, qty } = item;
  if (design && Array.isArray(design.placements) && (['tshirt', 'hoodie', 'shopper', 'cap', 'mug', 'mug-chameleon', 'magnet'].includes(design.productId) ||
      editorVariants.some(variant => variant.model === design.productId))) {
    const price = editorPriceFields({ doc: design, quantity: qty, placements: design.placements });
    return { ...item, ...price, note: shopperRunError(item) ?? price.note };
  }
  return calc && (['textile', 'mugs', 'badges', 'transfers', 'keychains', 'magnets', 'stickers', 'calendars', 'wide'].includes(calc.cat) || calc.product === 'office') ? refreshCatalogPrice(item, calc) : refreshEstimatePrice(item, true);
}

function refreshCatalogPrice(item: EstimateItem, calc: NonNullable<EstimateItem['calc']>): EstimateItem {
  const { qty } = item;
  const product = findProduct(calc.cat, calc.product);
  if (product?.id !== calc.product || !Number.isSafeInteger(qty) || qty < 1) return item;
  const sel = { ...calc.sel, qty };
  const rules = product.qtyFor?.(sel) ?? product.qty;
  if (qty < rules.min || qty > rules.max) return { ...item, note: 'Индивидуальный расчёт тиража', unitPrice: 0, total: 0 };
  const quote = product.quote(sel);
  return { ...item, calc: { ...calc, sel }, note: quote.error, from: quote.from,
    unitPrice: quote.error ? 0 : quote.unit, total: quote.error ? 0 : quote.total };
}

const read = (): EstimateItem[] => {
  retiredCards = [];
  retiredGifts = [];
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.filter((i): i is EstimateItem => !!i && typeof i === 'object' && typeof i.id === 'string');
    const groups = partitionEstimate(rows);
    retiredCards = groups.card.slice(0, ESTIMATE_MAX_LINES);
    retiredGifts = groups.gift;
    return groups.active.slice(0, ESTIMATE_MAX_LINES)
      .map(item => refreshStoredPrice(savedCard(item) ? item : sane(item)));
  } catch {
    return [];
  }
};

const write = (items: EstimateItem[], persistent = false) => {
  const groups = partitionEstimate(items);
  const active = groups.active.slice(-ESTIMATE_MAX_LINES);
  const cards = [...retiredCards, ...groups.card].slice(-ESTIMATE_MAX_LINES);
  const gifts = [...retiredGifts, ...groups.gift];
  try {
    localStorage.setItem(KEY, JSON.stringify([...active, ...cards, ...gifts]));
  } catch {
    if (persistent) throw new Error('Не удалось сохранить корзину в браузере. Скачайте проект и освободите место.');
    /* private mode or storage full — the estimate still lives in memory for this page */
  }
  retiredCards = cards;
  retiredGifts = gifts;
  memory = active;
  window.dispatchEvent(new CustomEvent(ESTIMATE_EVENT, { detail: active }));
  return groups.active.slice(0, -ESTIMATE_MAX_LINES);
};

let memory: EstimateItem[] | null = null;
if (typeof window !== 'undefined' && window.addEventListener) {
  const refresh = () => {
    memory = read();
    window.dispatchEvent(new CustomEvent(ESTIMATE_EVENT, { detail: memory }));
  };
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  window.addEventListener('storage', event => { if (event.key === KEY || event.key === null) refresh(); });
}

export const getEstimate = (refresh = false): EstimateItem[] => {
  if (typeof window === 'undefined') return [];
  if (!memory || refresh) memory = read();
  return memory;
};

export function dismissRetiredCards() {
  const active = getEstimate();
  retiredCards = [];
  write(active);
}

export const addToEstimate = (item: Omit<EstimateItem, 'id'>, persistent = false) => {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const next = [...getEstimate(), refreshEstimatePrice({ ...item, id }, false)];
  for (const stale of write(next, persistent)) if (stale.design) void removeDesign(stale.design.key).catch(() => {});
  trackGoal('estimate_add');
  return id;
};

/** Add a reviewed calculation atomically. Never evict another draft or its artwork. */
export function appendCalculation(rows: Omit<EstimateItem, 'id'>[], source: 'repeat' | 'set' = 'repeat') {
  const active = getEstimate();
  if (!rows.length || active.length + rows.length > ESTIMATE_MAX_LINES) {
    throw new Error('В корзине не хватает места. Можно добавить до ' + ESTIMATE_MAX_LINES + ' позиций.');
  }
  write([...active, ...rows.map(row => ({ ...row, id: crypto.randomUUID() }))], true);
  if (source === 'repeat') trackGoal('estimate_repeat');
  trackGoal('estimate_add');
}

export const updateEstimateItem = (id: string, item: Omit<EstimateItem, 'id'>, persistent = false): boolean => {
  const items = getEstimate();
  const index = items.findIndex(row => row.id === id);
  if (index === -1) return false;
  const next = items.slice();
  next[index] = refreshEstimatePrice({ ...item, id }, false);
  write(next, persistent);
  return true;
};

/** Only replace the calculator row being edited. Studio designs have their own editor. */
export function saveCalculation(id: string, item: Omit<EstimateItem, 'id'>) {
  const row = id && getEstimate().find(entry => entry.id === id);
  if (row && !row.design && row.calc && row.calc.cat === item.calc?.cat && updateEstimateItem(id, item)) return id;
  return addToEstimate(item);
}

/** next allowed quantity up (dir = 1) or down (dir = -1), following presets where the product has them;
 * `min` — smallest run for the current selection (Product.minQty), default q.min */
export const stepQty = (q: QtyConfig, cur: number, dir: 1 | -1, min: number = q.orderMin ?? q.min): number => {
  if (q.individualOther) return Math.max(min, cur + dir);
  if (q.presets && (!q.freeFrom || cur + dir < q.freeFrom)) {
    const list = q.freeFrom ? [...q.presets.filter((x) => x < q.freeFrom!), q.freeFrom] : q.presets;
    if (dir > 0) return list.find((x) => x > cur) ?? (q.freeFrom ? cur + 1 : cur);
    return [...list].reverse().find((x) => x < cur) ?? cur;
  }
  return Math.max(min, q.individualAbove && cur >= q.max ? cur + dir : Math.min(q.max, cur + dir));
};

export function estimateUnit({ calc }: EstimateItem) {
  if (calc?.cat === 'transfers' || calc?.product === 'vinyl-pack') return 'л.';
  if (calc?.product === 'sticker-pack') return 'наб.';
  return calc?.product === 'printed-socks' ? 'пар' : 'шт.';
}

/** Keep the calculator list and the order dialog on the same quantity steps. */
export function estimateQuantity(item: EstimateItem) {
  const { calc, qty } = item;
  const product = calc && findProduct(calc.cat, calc.product);
  const shopperMin = shopperOrderMinimum(item);
  const rules: QtyConfig | undefined = Object.keys(item.sizes ?? {}).length > 1 ? undefined : item.design
    ? { min: shopperMin ?? 1, max: 1_000_000, default: 1 }
    : calc && product?.id === calc.product ? product.qtyFor?.(calc.sel) ?? product.qty : undefined;
  const minQty = rules && Math.max(rules.orderMin ?? rules.min, calc ? product?.minQty?.(calc.sel) ?? 0 : 0);
  const unit = estimateUnit(item);
  return {
    rules, minQty, shopperMin, unit,
    less: rules ? stepQty(rules, qty, -1, minQty) : qty,
    more: rules ? stepQty(rules, qty, 1, minQty) : qty,
  };
}

export const roundUpFixedRun = (rules: QtyConfig, qty: number): number =>
  rules.presets && !rules.freeFrom && !rules.individualOther ? rules.presets.find(run => run >= qty) ?? rules.max : qty;

/** Change the quantity of one line and recalculate its price with the same rules as the calculator. */
export const setEstimateQty = (id: string, qty: number) => {
  const items = getEstimate();
  const it = items.find((i) => i.id === id);
  if (it?.design) {
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1_000_000) return;
    qty = Math.max(qty, shopperOrderMinimum(it) ?? 1);
    const price = editorPriceFields({ doc: it.design, quantity: qty, placements: it.design.placements });
    const updated = { ...it, ...price, qty };
    const labels = Object.keys(it.sizes ?? {});
    if (labels.length > 1 && qty !== it.qty) return;
    if (labels.length === 1 && qty !== it.qty) {
      updated.sizes = { [labels[0]]: qty };
      const product = it.design.productId === 'tshirt' ? 'tshirt-unisex' : it.design.productId;
      updated.details = sizedDetails(sizeSummary(product, updated.sizes, qty), it.details.split(' · ').slice(1).join(' · '));
    }
    return updateEstimateItem(id, updated, true) ? qty : undefined;
  }
  if (!it?.calc) return;
  const p: Product | undefined = findProduct(it.calc.cat, it.calc.product);
  if (p?.id !== it.calc.product) return;
  if (!Number.isSafeInteger(Math.round(qty))) return;
  const rules = p.qtyFor?.(it.calc.sel) ?? p.qty;
  const minimum = Math.max(rules.orderMin ?? rules.min, p.minQty?.(it.calc.sel) ?? 0);
  if (p.id === 'flyers' && (!Number.isSafeInteger(qty) || qty < minimum)) return;
  const requested = Math.max(Math.round(qty), minimum);
  const q = roundUpFixedRun(rules, rules.individualAbove ? requested : Math.min(requested, rules.max));
  const sizes = Object.keys(it.sizes ?? {});
  if (sizes.length > 1 && q !== it.qty) return; // Edit mixed runs in the size grid.
  const sel = { ...it.calc.sel, qty: q };
  const quote = q > rules.max ? undefined : p.quote(sel);
  const next: EstimateItem = quote && !quote.error
    ? { ...it, qty: q, unitPrice: quote.unit, total: quote.total, from: quote.from, note: undefined, calc: { ...it.calc, sel } }
    : { ...it, qty: q, unitPrice: 0, total: 0, from: undefined,
      note: quote?.error ?? 'Цена за такой тираж — индивидуально, менеджер посчитает', calc: { ...it.calc, sel } };
  if (sizes.length === 1 && q !== it.qty) {
    next.sizes = { [sizes[0]]: q };
    next.details = sizedDetails(sizeSummary(p.id, next.sizes, q), it.details.split(' · ').slice(1).join(' · '));
  }
  if (p.id === 'dtf-sheet' && q !== it.qty) {
    next.details = it.details.split(' · ').filter(part => !part.startsWith('Раскладка DTF на ')).join(' · ');
  }
  return updateEstimateItem(id, next) ? q : undefined;
};

export const removeFromEstimate = (id: string) => {
  const removed = getEstimate().find(item => item.id === id);
  write(getEstimate().filter(i => i.id !== id), !!removed?.design);
  if (removed?.design) void removeDesign(removed.design.key).catch(() => {});
};

export const clearEstimate = (submitted?: EstimateItem[], persistent = false) => {
  const items = getEstimate();
  const removed = submitted ? items.filter(i => submitted.some(s => s.id === i.id && JSON.stringify(s) === JSON.stringify(i))) : items;
  write(items.filter(i => !removed.includes(i)), persistent);
  for (const item of removed) if (item.design) void removeDesign(item.design.key).catch(() => {});
};

export const estimateTotal = (items: Pick<EstimateItem, 'total' | 'note'>[]) => items.reduce((a, i) => a + (i.note ? 0 : i.total), 0);

export function estimateAmount(items: EstimateItem[], fixRun: boolean) {
  if (fixRun) return 'Проверьте тираж';
  if (items.every(item => item.note)) return 'Индивидуально';
  return (items.some(item => item.from) ? 'от ' : '') + rub(estimateTotal(items));
}

/** Client-supplied attachments are shared by calculators and the order form across page loads. */
export const FILES_EVENT = 'orderfiles:change';
let orderFiles: OrderAttachment[] = [];
export const getOrderFiles = () => orderFiles;
const publishFiles = (files: OrderAttachment[]) => {
  orderFiles = files;
  window.dispatchEvent(new CustomEvent(FILES_EVENT, { detail: files }));
};
let pendingFiles = Promise.resolve();
function queueFiles(operation: () => Promise<void>) {
  const result = pendingFiles.then(operation);
  pendingFiles = result.catch(() => {});
  return result;
}

// Keep unsaved edits usable in this tab when browser storage is unavailable.
const additions = new Map<string, OrderAttachment>();
const removals = new Set<string>();
function applyFileEdits(current: OrderAttachment[]) {
  return [...current.filter(f => !removals.has(f.id) && !additions.has(f.id)), ...additions.values()];
}

export function restoreOrderFiles() {
  return queueFiles(async () => publishFiles(applyFileEdits(await readExtras())));
}

function changeOrderFiles(added: File[], removed: OrderAttachment[]) {
  return queueFiles(async () => {
    for (const { id } of removed) {
      additions.delete(id);
      removals.add(id);
    }
    for (const file of added) {
      const id = crypto.randomUUID();
      additions.set(id, { id, file });
    }
    try {
      const saved = await updateExtras(applyFileEdits);
      additions.clear();
      removals.clear();
      publishFiles(saved);
    } catch (error) {
      publishFiles(applyFileEdits(orderFiles));
      throw error;
    }
  });
}
export const addOrderFiles = (files: File[]) => changeOrderFiles(files, []);
export const removeOrderFiles = (files: OrderAttachment[]) => changeOrderFiles([], files);

export async function savedOrderFiles() {
  await restoreOrderFiles().catch(() => {});
  return getOrderFiles().map(entry => entry.file);
}

/** Open the order dialog from anywhere: buttons with [data-order] or code. */
export const openOrder = (detail: { source?: string; estimate?: boolean } = {}) =>
  window.dispatchEvent(new CustomEvent(ORDER_OPEN_EVENT, { detail }));
