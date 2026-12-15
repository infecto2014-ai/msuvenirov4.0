// Run with npm run check:pricing. Check every allowed quantity, with sample dimensions
// near minimums, small-sticker surcharges, common presets and production limits.
import { categories, defaultSelection, STICKER_MIN_SUM, workshopRates } from '../src/data/pricing.ts';

const products = new Set([...categories.flatMap(c => c.products), ...workshopRates]);
const stickers = new Set(['vinyl-sticker', 'sticker-3d', 'sticker-pack']);
let combinations = 0, quotes = 0;

function dimensions(p) {
  if (!p.dims) return [{}];
  const sizes = [[1, 1], [1.5, 2.5], [2, 2], [2.7, 4.3], [3, 3], [4, 4], [5, 5], [10, 10], [12.3, 8.7],
    [33, 33], [60, 40], p.dims.map(d => d.default), p.dims.map(d => d.max)];
  return sizes.map(([w, h]) => ({ w, h })).filter((d, i, all) =>
    p.dims.every(g => d[g.id] >= g.min && d[g.id] <= g.max) && all.findIndex(x => x.w === d.w && x.h === d.h) === i);
}

function checkRuns(p, sel) {
  const rules = p.qtyFor?.(sel) ?? p.qty;
  const min = Math.max(p.minQty?.(sel) ?? 0, rules.min);
  let prev;
  for (let n = min; n <= rules.max; n++) {
    if (rules.presets && !rules.presets.includes(n) && (!rules.freeFrom || n < rules.freeFrom)) continue;
    sel.qty = n;
    const q = p.quote(sel);
    quotes++;
    const sum = q.breakdown.reduce((x, b) => x + b.amount * (b.per === 'заказ' ? 1 : n), 0);
    // Compare averages allowing at most half a rounding step on either payable total.
    if (q.error || !Number.isSafeInteger(q.total) || !(q.total > 0) || q.total % 10 ||
      !Number.isFinite(q.unit) || q.unit <= 0 || !Number.isFinite(sum) || Math.abs(sum - q.total) > 0.001 ||
      (q.unit >= 1 && !Number.isInteger(q.unit)) || (q.next && !Number.isInteger(q.next.unit)) ||
      q.breakdown.some(line => !Number.isInteger(line.amount)) ||
      (stickers.has(p.id) && q.total < STICKER_MIN_SUM) ||
      (prev && (q.total < prev.total || q.unit > prev.unit ||
        (q.total - 5) * prev.qty > (prev.total + 5) * n))) {
      throw new Error(JSON.stringify({ product: p.id, sel, prev, q, sum }));
    }
    prev = { qty: n, total: q.total, unit: q.unit };
  }
  if (!prev) throw new Error('Нет доступных тиражей для ' + p.id);
  combinations++;
}

function variants(p, sel, i = 0) {
  const group = p.options?.[i];
  if (!group) {
    for (const dims of dimensions(p)) checkRuns(p, { ...sel, dims });
    return;
  }
  const { id, hideWhen, showWhen, choices } = group;
  if (id === 'layout' || (hideWhen && sel.options[hideWhen.group] === hideWhen.value) ||
    (showWhen && sel.options[showWhen.group] !== showWhen.value)) {
    variants(p, sel, i + 1);
    return;
  }
  let values = choices.map(c => c.id);
  if (group.type === 'many') values = values.reduce((sets, v) => [...sets, ...sets.map(s => [...s, v])], [[]]);
  // The DTF calculator sorts the prints by price. Check each multiset once.
  if (/^print[2-5]$/.test(id)) {
    const previous = sel.options['print' + (Number(id.at(-1)) - 1)];
    if (previous === 'none') values = ['none'];
    else if (!p.id.endsWith('-sub')) values = values.filter(v => v === 'none' || v <= previous);
  }
  for (const value of values) variants(p, { ...sel, options: { ...sel.options, [id]: value } }, i + 1);
}

for (const product of products) {
  if (!Number.isInteger(product.fromPrice) || /\d[.,]\d+\s*₽/.test(JSON.stringify(product.table))) {
    throw new Error('В таблице или стартовой цене есть копейки у ' + product.id);
  }
  variants(product, defaultSelection(product));
}
console.log('Проверено позиций ' + products.size + ', комплектаций ' + combinations + ', расчётов ' + quotes + '.');
