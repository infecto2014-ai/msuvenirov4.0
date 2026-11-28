import type { Product } from '@/data/pricing';

export type GarmentKind = 'hoodie' | 'shopper' | 'cap' | 'workwear' | 'sport';
export type Zone = { id: string; label: string };

const chest = { id: 'front', label: 'Грудь' };
const back = { id: 'back', label: 'Спина' };
const sleeve = { id: 'sleeve', label: 'Рукав' };
const zones: Record<GarmentKind, Zone[]> = {
  hoodie: [chest, back, sleeve, { id: 'hood', label: 'Капюшон' }],
  shopper: [{ id: 'front', label: 'Сторона 1' }, { id: 'back', label: 'Сторона 2' }],
  cap: [{ id: 'front', label: 'Спереди' }, { id: 'side', label: 'Сбоку' }, { id: 'back', label: 'Сзади над застёжкой' }],
  workwear: [chest, back, sleeve],
  sport: [back, chest, { id: 'shorts', label: 'Шорты' }],
};

export const zoneList = (kind: GarmentKind, product: string): Zone[] => {
  if (product === 'tshirt-sub') return [chest, back];
  if (product === 'tshirt-unisex') return [back, chest, sleeve];
  return zones[kind];
};

export const printGroups = (product: Product) => (product.options ?? []).filter(group => /^print\d+$/.test(group.id));
