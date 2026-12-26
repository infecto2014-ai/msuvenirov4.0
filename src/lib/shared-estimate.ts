import { defaultSelection, findProduct, NOTEBOOK_SHEETS, type Selection } from '@/data/pricing';
import { sizeSummary, sizedDetails, type Sizes } from './order-options';
import { editorQuote } from './editor-price';
import { ESTIMATE_MAX_LINES, retiredItemKind } from './estimate-count';
import type { EstimateItem } from './estimate';

type Row = Omit<EstimateItem, 'id'>;
const zones = new Map(Object.entries({
  front: 'Спереди', back: 'Сзади', left: 'Левое плечо', right: 'Правое плечо',
  sleeve: 'Рукав', 'right-sleeve': 'Правый рукав', hood: 'Капюшон', side: 'Сбоку', shorts: 'Шорты',
}));
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// Both directions use the same allowlist. No title, price, arbitrary strings or artwork identifiers.
function restore(raw: unknown): Row | null {
  if (!Array.isArray(raw) || (raw.length !== 5 && raw.length !== 6)) return null;
  const [cat, id, qty, options, dims] = raw;
  if (typeof cat !== 'string' || typeof id !== 'string' || !id || !Number.isSafeInteger(qty) ||
      qty < 1 || qty > 1_000_000 || !isObject(options) || !isObject(dims)) return null;
  const p = findProduct(cat, id);
  if (!p || p.id !== id) return null;
  const sel = defaultSelection(p);
  sel.qty = qty;
  const details: string[] = [];
  if ((id === 'notebook' || id === 'business-cards') && p.short) details.push(p.short);
  if (id === 'notebook') sel.options.sheets = String(NOTEBOOK_SHEETS);
  for (const [k, v] of Object.entries(options)) {
    const group = p.options?.find(g => g.id === k);
    if (!group) {
      if (id === 'notebook' && k === 'sheets' && v === String(NOTEBOOK_SHEETS)) continue;
      if (id === 'business-cards' && k === 'paper' && v === 'matte') continue;
      if (cat !== 'textile' || typeof v !== 'string' || !/^((place)|(pair))[1-5]$/.test(k) ||
          !p.options?.some(g => g.id === 'print' + k.at(-1))) return null;
      if (k.startsWith('pair') ? v !== 'both' : !zones.has(v)) return null;
    } else {
      const values = Array.isArray(v) ? v : [v];
      if ((group.type === 'many') !== Array.isArray(v) || new Set(values).size !== values.length ||
          !values.every(value => group.choices.some(c => c.id === value))) return null;
    }
    sel.options[k] = v as Selection['options'][string];
  }
  for (const [k, value] of Object.entries(dims)) {
    const d = p.dims?.find(input => input.id === k);
    if (!d || typeof value !== 'number' || !Number.isFinite(value) || value < d.min || value > d.max) return null;
    sel.dims[k] = value;
  }
  for (const g of p.options ?? []) {
    if (!Object.hasOwn(options, g.id)) return null;
    if (g.hideWhen && sel.options[g.hideWhen.group] === g.hideWhen.value) continue;
    if (g.showWhen && sel.options[g.showWhen.group] !== g.showWhen.value) continue;
    const value = sel.options[g.id];
    const place = /^print\d$/.test(g.id) && sel.options['place' + g.id.at(-1)];
    if ((place === 'left' || place === 'right') && value !== 'a6') return null;
    for (const c of g.choices) {
      if (c.id !== 'none' && (Array.isArray(value) ? value.includes(c.id) : value === c.id))
        details.push((typeof place === 'string' ? zones.get(place) + ' · ' : '') + c.label);
    }
  }
  for (const d of p.dims ?? []) {
    if (!Object.hasOwn(dims, d.id)) return null;
    details.push(d.label + ' ' + sel.dims[d.id] + ' ' + d.unit);
  }
  const calc = { cat, product: p.id, sel };
  if (retiredItemKind({ calc })) return null;
  const rules = p.qtyFor?.(sel) ?? p.qty;
  if (qty < Math.max(rules.orderMin ?? rules.min, p.minQty?.(sel) ?? 0) ||
      (qty > rules.max && !rules.individualAbove)) return null;
  const quote = qty > rules.max ? null : p.quote(sel);
  if (quote?.error && !rules.individualOther) return null;
  const note = !quote || quote.error ? 'Индивидуальный расчёт тиража' : undefined;
  if (!note && (!quote || !Number.isFinite(quote.total) || quote.total <= 0)) return null;
  let sizes = '';
  if (raw.length === 6) {
    if (cat !== 'textile' || sel.options.blank === 'own' || !isObject(raw[5])) return null;
    const valid = sizeSummary(id, raw[5] as Sizes, qty);
    if (!valid) return null;
    sizes = valid;
  }
  return { title: p.name, ...(sizes && { sizes: raw[5] as Sizes }), details: sizedDetails(sizes, details.join(' · ')), calc, qty, note, from: quote?.from,
    total: note ? 0 : quote!.total, unitPrice: note ? 0 : quote!.unit };
}

function pack(item: Row) {
  const d = item.design;
  const c = d ? editorQuote({ doc: d, placements: d.placements, quantity: item.qty })?.calc : item.calc;
  if (!c) return null;
  const raw = [c.cat, c.product, item.qty, c.sel.options, c.sel.dims];
  if (item.sizes) raw.push(item.sizes);
  const checked = restore(raw);
  if (!checked?.calc || checked.total !== item.total || !!checked.note !== !!item.note) return null;
  const { cat, product, sel } = checked.calc;
  return [cat, product, sel.qty, sel.options, sel.dims, ...raw.slice(5)];
}

export function encodeEstimate(items: Row[]): string | null {
  if (!items.length || items.length > ESTIMATE_MAX_LINES) return null;
  try {
    const rows = items.map(pack);
    if (rows.includes(null)) return null;
    const bytes = new TextEncoder().encode(JSON.stringify(rows));
    if (bytes.length > 24000) return null;
    return 'v1.' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  } catch { return null; }
}

export function decodeEstimate(code: string): Row[] | null {
  if (code.length > 32003 || !/^v1\.[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const json = atob(code.slice(3).replaceAll('-', '+').replaceAll('_', '/'));
    const rows: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(json, s => s.charCodeAt(0))));
    if (!Array.isArray(rows) || !rows.length || rows.length > ESTIMATE_MAX_LINES) return null;
    const checked = rows.map(restore);
    return checked.every(row => row !== null) ? checked : null;
  } catch { return null; }
}

export const savedKey = 'msuvenirov:saved-estimates:v1';
export function readSaved(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(savedKey) || '[]');
    return Array.isArray(list) ? list.filter(code => typeof code === 'string').slice(0, 10) : [];
  } catch { return []; }
}
export function estimatePath(code: string) {
  return '/smeta#' + code;
}
