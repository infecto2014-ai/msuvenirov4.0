import type { Product } from '@/data/pricing';
import { activeTile, applyPreset, type CalcApplyDetail, type CalcPreset, type CalcTile } from '@/lib/calc-preset';
import type { EstimateItem } from '@/lib/estimate';

export type GarmentKind = 'polo' | 'hoodie' | 'shopper' | 'cap' | 'workwear' | 'sport' | 'own';
export type Zone = { id: string; label: string; note?: string };

const chest = { id: 'front', label: 'Грудь' };
const back = { id: 'back', label: 'Спина' };
const sleeve = { id: 'sleeve', label: 'Рукав' };
const leftShoulder = { id: 'left', label: 'Левое плечо' };
const rightShoulder = { id: 'right', label: 'Правое плечо' };

const zones: Record<GarmentKind, Zone[]> = {
  hoodie: [chest, back, { id: 'sleeve', label: 'Левый рукав' }, { id: 'right-sleeve', label: 'Правый рукав' }, { id: 'hood', label: 'Капюшон' }],
  shopper: [{ id: 'front', label: 'Сторона 1' }, { id: 'back', label: 'Сторона 2' }],
  cap: [
    { id: 'front', label: 'Спереди', note: 'Панель около 11 × 6 см.' },
    { id: 'side', label: 'Сбоку', note: 'Размер зависит от боковой панели.' },
    { id: 'back', label: 'Над застёжкой', note: 'Небольшая зона, размер зависит от модели.' },
  ],
  polo: [chest, back],
  own: [chest, back, sleeve],
  workwear: [chest, back, sleeve],
  sport: [back, chest, { id: 'shorts', label: 'Шорты' }],
};

export const zoneList = (kind: GarmentKind, product: string): Zone[] => {
  if (product === 'tshirt-sub') return [chest, back];
  if (product === 'tshirt-unisex') return [back, chest, leftShoulder, rightShoulder];
  return zones[kind];
};

export const printGroups = (product: Product) => (product.options ?? []).filter(group => /^print\d+$/.test(group.id));
export function printFormats(product: Product, zone?: Zone) {
  const shoulder = product.id === 'tshirt-unisex' && (zone?.id === leftShoulder.id || zone?.id === rightShoulder.id);
  return printGroups(product)[0].choices.filter(choice => choice.id !== 'none' && (!shoulder || choice.id === 'a6'));
}

export const singlePrintPerSide = (kind: GarmentKind, product: string) => kind === 'shopper' || product.endsWith('-sub');

export function applyGarmentPreset(kind: GarmentKind, product: Product, preset: CalcPreset & Pick<CalcApplyDetail, 'printZones'>) {
  const selection = applyPreset(product, preset);
  const choices = zoneList(kind, product.id);
  const used = new Set<string>();
  const unique = singlePrintPerSide(kind, product.id);

  printGroups(product).forEach((group, index) => {
    if (preset.options?.[group.id] === 'none') selection.options[group.id] = 'none';
    if (selection.options[group.id] === 'none') return;
    const key = `place${index + 1}`;
    const findZone = (id: unknown) => {
      const place = product.id === 'tshirt-unisex' && id === 'sleeve' ? leftShoulder.id : id;
      return choices.find(zone => zone.id === place && (!unique || !used.has(zone.id)));
    };
    const zone = findZone(preset.printZones?.[index]) ?? findZone(preset.options?.[key])
      ?? findZone(choices[index % choices.length].id)
      ?? choices.find(zone => !used.has(zone.id));
    if (!zone) return;
    selection.options[key] = zone.id;
    const formats = printFormats(product, zone);
    if (!formats.some(format => format.id === selection.options[group.id])) selection.options[group.id] = formats[0].id;
    used.add(zone.id);
  });

  if (product.qty.individualAbove && typeof preset.qty === 'number' &&
      Number.isSafeInteger(preset.qty) && preset.qty > product.qty.max) selection.qty = preset.qty;

  return selection;
}

export function garmentEstimateSelection(item: EstimateItem, category: string, tiles: CalcTile[]) {
  const calc = item.calc;
  if (calc?.cat !== category) return;
  const tile = activeTile(tiles, calc.product, calc.sel.options);
  if (!tile || (!tile.own && calc.sel.options.blank === 'own')) return;
  // The same print-only product is used by different garment pages with different zones.
  if (calc.product === 'own-item' && item.title !== tile.label) return;
  return calc;
}
