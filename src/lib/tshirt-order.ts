import { defaultSelection, dtfPrint, findProduct, GARMENT_COLORS } from '@/data/pricing';
import type { CalcApplyDetail } from './calc-preset';
import type { EstimateItem } from './estimate';

export const models = { adult: 'Взрослая', kids: 'Детская', own: 'Своя футболка' } as const;
export const places = { front: 'На груди', back: 'На спине' } as const;
export type Model = keyof typeof models;
export type Format = keyof typeof dtfPrint;
export type Print = { format: Format; place: keyof typeof places };
export type TshirtConfig = { model: Model; color: string; qty: number; prints: Print[] };
export const initialConfig: TshirtConfig = { model: 'adult', color: 'white', qty: 1, prints: [{ format: 'a6', place: 'front' }] };

export function fromPreset(preset: CalcApplyDetail): TshirtConfig {
  const prints: Print[] = [];
  for (let index = 1; index <= 5; index++) {
    const format = preset.options[`print${index}`];
    if (typeof format === 'string' && Object.hasOwn(dtfPrint, format)) {
      prints.push({ format: format as Format, place: preset.options[`place${index}`] === 'back' ? 'back' : 'front' });
    }
  }
  return {
    model: preset.options.blank === 'own' ? 'own' : preset.product === 'tshirt-kids' ? 'kids' : 'adult',
    color: GARMENT_COLORS.find(c => c.id === preset.options.color)?.id ?? 'white',
    qty: preset.qty,
    prints: prints.length ? prints : initialConfig.prints,
  };
}

export function tshirtOrder(config: TshirtConfig) {
  const own = config.model === 'own';
  const product = findProduct('textile', config.model === 'kids' ? 'tshirt-kids' : 'tshirt-unisex')!;
  const sel = defaultSelection(product);
  if (config.model !== 'kids') sel.options.blank = own ? 'own' : 'ours';
  if (!own) sel.options.color = config.color;
  config.prints.forEach(({ format, place }, i) => {
    sel.options[`print${i + 1}`] = format;
    sel.options[`place${i + 1}`] = place;
  });
  const min = product.minQty!(sel);
  sel.qty = Math.max(min, Number.isSafeInteger(config.qty) ? config.qty : min);
  const quote = sel.qty <= product.qty.max ? product.quote(sel) : undefined;
  const blank = own ? 0 : quote?.breakdown[0].amount ?? 0;
  const color = GARMENT_COLORS.find(c => c.id === config.color)?.label;
  const details = [
    own ? 'Только нанесение' : color,
    ...config.prints.map(({ format, place }) => `${dtfPrint[format].label} ${places[place].toLowerCase()}`),
  ].filter(Boolean).join(' · ');
  const item: Omit<EstimateItem, 'id'> = {
    title: own ? models.own : `${models[config.model]} футболка`,
    details, qty: sel.qty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0,
    calc: { cat: 'textile', product: product.id, sel },
    ...(quote ? {} : { note: 'Индивидуальный расчёт тиража' }),
  };
  return { item, min, blank, printsCost: quote ? quote.unit - blank : 0 };
}
