import { findProduct } from '@/data/pricing';
import { applyPreset } from './calc-preset';
import { priceCalcUrl } from './price-links';

// This runs only at build time. The homepage needs no client copy of the full catalogue.
function option(label: string, detail: string, path: string, category: string, id: string, options: Record<string, string>) {
  const product = findProduct(category, id)!;
  const sel = applyPreset(product, { options, qty: product.qty.min });
  const min = sel.qty;
  const totals = Array.from({ length: product.qty.max - min + 1 }, (_, i) => {
    const quote = product.quote({ ...sel, qty: min + i });
    if (quote.error || quote.from || !quote.total) throw new Error('Проверьте быстрый расчёт для ' + label);
    return quote.total;
  });
  return { label, detail, href: priceCalcUrl(path, category, id, options), min, totals };
}

export const quickPrices = [
  option('Футболка', 'Белая взрослая, принт А6 на груди', '/pechat-na-futbolkah#tshirt-calc', 'textile', 'tshirt-unisex', { blank: 'ours', color: 'white', print1: 'a6' }),
  option('Кружка', 'Белая, 330 мл, с печатью, без коробки', '/pechat-na-kruzhkah#calc', 'mugs', 'mug', { variant: 'white' }),
  option('Шоппер', 'Натуральный хлопок, принт А4 с одной стороны', '/pechat-na-shopperah#g-calc-title', 'textile', 'shopper', { blank: 'ours', color: 'natural', print1: 'a4' }),
  option('Худи', 'Чёрное, один принт А4', '/pechat-na-hudi#g-calc-title', 'textile', 'hoodie', { blank: 'ours', color: 'black', print1: 'a4' }),
  option('Своя футболка', 'Только принт А6 на груди, надбавка уже учтена', '/pechat-na-futbolkah#tshirt-calc', 'textile', 'tshirt-unisex', { blank: 'own', print1: 'a6' }),
  option('Значок', 'Закатной, 38 мм, на булавке', '/znachki#calc', 'badges', 'badge-roll', { variant: 'd38' }),
];
