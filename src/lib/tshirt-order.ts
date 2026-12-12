import { defaultSelection, dtfPrint, findProduct, GARMENT_COLORS } from '@/data/pricing';
import type { CalcApplyDetail } from './calc-preset';
import type { EstimateItem } from './estimate';

export const models = { adult: 'Взрослая', kids: 'Детская', own: 'Своя футболка' } as const;
export const places = { front: 'На груди', back: 'На спине', left: 'На левом плече', right: 'На правом плече', both: 'На двух плечах' } as const;
export type Model = keyof typeof models;
export type Format = keyof typeof dtfPrint;
export type Place = keyof typeof places;
export type Print = { format: Format; place: Place };
export const MAX_PRINTS = 5;
export const isShoulder = (place: Place) => place === 'left' || place === 'right' || place === 'both';
export const printCount = (prints: readonly Print[]) => prints.reduce((n, print) => n + (print.place === 'both' ? 2 : 1), 0);
export type TshirtConfig = { model: Model; color: string; qty: number; prints: Print[] };
export const initialConfig: TshirtConfig = { model: 'adult', color: 'white', qty: 1, prints: [{ format: 'a6', place: 'front' }] };

export function fromPreset(preset: CalcApplyDetail): TshirtConfig {
  const prints: Print[] = [];
  for (let index = 1; index <= MAX_PRINTS; index++) {
    const format = preset.options[`print${index}`];
    if (typeof format === 'string' && Object.hasOwn(dtfPrint, format)) {
      const stored = preset.options[`place${index}`];
      let place = typeof stored === 'string' && Object.hasOwn(places, stored) ? stored as Place : 'front';
      if (place === 'left' && preset.options[`pair${index}`] === 'both' &&
          preset.options[`place${index + 1}`] === 'right' && preset.options[`print${index + 1}`] === 'a6') {
        place = 'both';
        index++;
      }
      if (printCount(prints) + (place === 'both' ? 2 : 1) > MAX_PRINTS) break;
      prints.push({ format: isShoulder(place) ? 'a6' : format as Format, place });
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
  if (!config.prints.length || printCount(config.prints) > MAX_PRINTS) {
    throw new RangeError('Выберите от одного до пяти нанесений');
  }
  let slot = 1;
  const printDetails = config.prints.map(({ format, place }) => {
    const size = isShoulder(place) ? 'a6' : format;
    const sides = place === 'both' ? ['left', 'right'] : [place];
    if (place === 'both') sel.options[`pair${slot}`] = 'both';
    for (const side of sides) {
      sel.options[`print${slot}`] = size;
      sel.options[`place${slot}`] = side;
      slot++;
    }
    return `${dtfPrint[size].label} ${places[place].toLowerCase()}`;
  });
  const min = product.minQty!(sel);
  sel.qty = Math.max(min, Number.isSafeInteger(config.qty) ? config.qty : min);
  const quote = sel.qty <= product.qty.max ? product.quote(sel) : undefined;
  const blank = own ? 0 : quote?.breakdown[0].amount ?? 0;
  const color = GARMENT_COLORS.find(c => c.id === config.color)?.label;
  const details = [
    own ? 'Только нанесение' : color,
    ...printDetails,
  ].filter(Boolean).join(' · ');
  const item: Omit<EstimateItem, 'id'> = {
    title: own ? models.own : `${models[config.model]} футболка`,
    details, qty: sel.qty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0,
    calc: { cat: 'textile', product: product.id, sel },
    ...(quote ? {} : { note: 'Индивидуальный расчёт тиража' }),
  };
  return { item, product, quote, min, blank, printsCost: quote ? quote.unit - blank : 0 };
}
