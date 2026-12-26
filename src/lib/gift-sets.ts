import { findProduct, NOTEBOOK_SHEETS, type Selection } from '@/data/pricing';
import { applyPreset } from './calc-preset';
import type { EstimateItem } from './estimate';
import { initialConfig, tshirtOrder } from './tshirt-order';

type Row = Omit<EstimateItem, 'id'>;

function item(cat: string, id: string, qty: number, options: Selection['options'], details: string): Row | undefined {
  const product = findProduct(cat, id)!;
  const sel = applyPreset(product, { options, qty });
  if (sel.qty !== qty || (product.qty.presets && !product.qty.presets.includes(qty))) return;
  if (id === 'notebook') sel.options.sheets = String(NOTEBOOK_SHEETS);
  if (id === 'shopper') sel.options.place1 = 'front';
  const quote = product.quote(sel);
  if (quote.error || quote.from || !quote.total) return;
  return { title: product.name, details, qty, unitPrice: quote.unit, total: quote.total, calc: { cat, product: id, sel } };
}

export function giftQuote(set: string, qty: number, budget?: number) {
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1_000_000) return;
  const rows: Row[] = [];
  if (set === 'team') {
    const bag = item('textile', 'shopper', qty, { blank: 'ours', color: 'natural', print1: 'a4' }, 'Натуральный · А4 спереди');
    const shirt = tshirtOrder({ ...initialConfig, qty, prints: [{ format: 'a4', place: 'front' }] });
    if (!bag || !shirt.quote || shirt.item.qty !== qty) return;
    rows.push(shirt.item, bag);
  } else if (set === 'company' || set === 'photo') {
    const box = set === 'photo';
    const mug = item('mugs', 'mug', qty, { variant: 'white', extras: box ? ['mug-box'] : [] },
      'Белая 330 мл' + (box ? ' · Белая коробка' : ''));
    if (!mug) return;
    rows.push(mug);
    if (!box) {
      const notebook = item('flyers', 'notebook', qty, { variant: 'a5' }, 'А5 · ' + NOTEBOOK_SHEETS + ' листов · Цветная обложка');
      if (!notebook) return;
      rows.push(notebook);
    }
  } else return;
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const average = Math.round(total / (qty * 10)) * 10;
  return { rows, total, average, within: budget === undefined ? undefined : total <= budget * qty };
}

const boxed = (qty: number) => giftQuote('photo', qty)!.rows;
export const personalSets = [
  { name: 'Паре', copy: 'Две белые кружки в коробках', rows: boxed(2) },
  { name: 'Папе', copy: 'Кружка в коробке и брелок с фото',
    rows: [...boxed(1), item('gifts', 'keychain-acrylic', 1, { variant: 'std' }, '40 × 56 мм')!] },
  { name: 'Учителю', copy: 'Кружка в коробке и фотомагнит',
    rows: [...boxed(1), item('gifts', 'photo-magnet', 1, { variant: 'square' }, '105 × 105 мм')!] },
];
