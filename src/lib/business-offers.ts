import { objectQuote, objectRules, objectSelection } from '@/components/objects/object-model';
import { giftCards, giftImage, giftOffer } from '@/data/photo-gifts';
import { findProduct, type Selection } from '@/data/pricing';
import { site } from '@/data/site';

// Business category IDs and offer IDs survive reordering and repricing. Never use array indices.
export const businessCategories = {
  10: 'Футболки с печатью', 11: 'Худи с печатью', 12: 'Шопперы', 13: 'Бейсболки',
  14: 'Печать на спортивной форме', 15: 'Поло', 20: 'Кружки с фотографией',
  21: 'Фотоподарки', 22: 'Новогодние подарки', 30: 'Значки', 31: 'Стикеры и наклейки',
  32: 'Визитки', 33: 'Календари', 34: 'Блокноты', 35: 'Листовки', 40: 'DTF-печать',
} as const;

type Entry = {
  id: string;
  category: keyof typeof businessCategories;
  kind: 'product' | 'service';
  source: string;
  product: string;
  path: string;
  name: string;
  details: string;
  image?: string;
  qty: number;
  options?: Selection['options'];
  dims?: Selection['dims'];
  confirm?: boolean;
  enabled?: boolean;
};

// Only fixed, reproducible configurations. A run is sold as a whole, not at its unit rate.
const entries: Entry[] = [
  { id: 'adult-white-a6', category: 10, kind: 'service', source: 'textile', product: 'tshirt-unisex',
    path: '/pechat-na-futbolkah', qty: 1, options: { blank: 'ours', color: 'white', print1: 'a6' },
    name: 'Белая футболка с принтом А6', details: 'Взрослая футболка мастерской и один принт А6 спереди.' },
  { id: 'hoodie-white-a4', category: 11, kind: 'service', source: 'textile', product: 'hoodie',
    path: '/pechat-na-hudi', image: '/img/catalog/previews/hoodie-front.webp',
    qty: 1, options: { blank: 'ours', color: 'white', print1: 'a4' },
    name: 'Белое худи с принтом А4', details: 'Худи мастерской и одно нанесение А4 на одной стороне.' },
  { id: 'cotton-natural-a4', category: 12, kind: 'service', source: 'textile', product: 'shopper',
    path: '/pechat-na-shopperah', image: '/img/new-year/new-year-shopper-960.webp',
    qty: 1, options: { blank: 'ours', color: 'natural', print1: 'a4' },
    name: 'Шоппер натурального цвета с принтом А4', details: 'Хлопковый шоппер мастерской и один принт А4 с одной стороны.' },
  { id: 'cap-white-a6', category: 13, kind: 'service', source: 'textile', product: 'cap',
    path: '/pechat-na-kepkah', qty: 1, options: { blank: 'ours', color: 'white', print1: 'a6' },
    name: 'Печать на белой бейсболке TEXTILLER', details: 'Бейсболка мастерской и один принт по тарифу А6 на передней панели.' },
  { id: 'sport-own-a4', category: 14, kind: 'service', source: 'textile', product: 'own-item',
    path: '/pechat-na-sportivnoy-forme', image: '/img/catalog/sport-hero.webp', qty: 1, options: { print1: 'a4' },
    name: 'Печать А4 на спортивной форме заказчика', details: 'Один принт А4 на вашей форме. Изделие в стоимость не входит.' },
  { id: 'polo-white-a4', category: 15, kind: 'service', source: 'textile', product: 'polo',
    path: '/pechat-na-polo', qty: 1, options: { blank: 'ours', color: 'white', print1: 'a4' },
    name: 'Белое поло с принтом А4', details: 'Поло мастерской из пике и одно нанесение А4 с одной стороны.' },
  { id: 'white-mug-330', category: 20, kind: 'service', source: 'mugs', product: 'mug',
    path: '/pechat-na-kruzhkah', qty: 1, options: { variant: 'white' },
    name: 'Белая кружка 330 мл с фото', details: 'Кружка и сублимационная печать вашего снимка без подарочной коробки.' },
  { id: 'roll-38-25', category: 30, kind: 'product', source: 'badges', product: 'badge-roll',
    path: '/znachki', qty: 25, options: { variant: 'd38' },
    name: 'Закатные значки 38 мм', details: 'Круглые значки с вашим изображением, крепление на булавке.' },
  { id: 'epoxy-4x4-50', category: 31, kind: 'product', source: 'stickers', product: 'sticker-3d',
    path: '/nakleyki', qty: 50, dims: { w: 4, h: 4 }, options: { cut: 'simple' },
    name: 'Объёмные стикеры 4 × 4 см', details: 'Печать объёмных наклеек простой формы с эпоксидной линзой.' },
  { id: 'cards-matte-one-48', category: 32, kind: 'product', source: 'cards', product: 'business-cards',
    path: '/vizitki', qty: 48, options: { variant: 's1' },
    name: 'Односторонние визитки 90 × 50 мм', details: 'Цветная печать на матовой бумаге 300 г/м².' },
  { id: 'wall-flip-a4', category: 33, kind: 'product', source: 'calendars', product: 'cal-wall',
    path: '/kalendari?calc=calendars%3Acal-wall&qty=1&variant=flip-a4#calc', image: '/img/new-year/calendar.webp',
    qty: 1, options: { variant: 'flip-a4' },
    name: 'Перекидной настенный календарь А4', details: 'Календарь на пружине, 13 листов с вашими фотографиями.' },
  { id: 'notebook-a5-20', category: 34, kind: 'product', source: 'flyers', product: 'notebook',
    path: '/bloknoty', qty: 20, options: { variant: 'a5' },
    name: 'Блокноты А5 с цветной обложкой', details: 'Блокноты на металлической пружине. Печать спереди на обложке.' },
  { id: 'leaflet-a4-one', category: 35, kind: 'service', source: 'flyers', product: 'flyers',
    path: '/poligrafiya', qty: 1, options: { format: 'a4', sides: 's', paper: 'thin' },
    name: 'Цветная печать листовки А4', details: 'Односторонняя печать на бумаге 80 г/м².' },
  { id: 'dtf-sheet-a3', category: 40, kind: 'service', source: 'transfers', product: 'dtf-sheet',
    path: '/dtf-pechat', image: '/img/catalog/transfers-hero.webp', qty: 1,
    name: 'DTF-печать на плёнке, лист А3', details: 'Поле печати 28 × 38 см. Перенос рисунка на изделие не входит в стоимость.' },
];

const gifts = giftCards.flatMap(card => card.options.map((option): Entry => {
  const { product, url, selection } = giftOffer(option);
  return {
    id: ['gift', product.id, option.variant].filter(Boolean).join('-'),
    category: card.id === 'shary' ? 22 : 21, kind: 'product', confirm: true,
    source: 'gifts', product: product.id, path: url + '#calc', image: giftImage(option.image),
    qty: selection.qty, options: selection.options, name: card.title + ', ' + option.label, details: option.copy,
  };
}));

export function businessOffer(entry: Entry) {
  const { id, source, product: key, qty, category, path, options, dims } = entry;
  const product = findProduct(source, key);
  if (!product || product.id !== key) throw Error('Нет позиции ' + id);
  const selection = objectSelection(product, { qty, options, dims });
  const min = objectRules(product, selection).min;
  const run = objectQuote(product, selection, String(qty));
  const image = entry.image ?? product.image;
  if (!image || !image.startsWith('/') || image.includes('..') || !businessCategories[category] ||
      !Number.isSafeInteger(qty) || qty < min || selection.qty !== qty ||
      Object.entries(options ?? {}).some(([k,v]) => JSON.stringify(selection.options[k]) !== JSON.stringify(v)) ||
      Object.entries(dims ?? {}).some(([k,v]) => selection.dims[k] !== v) ||
      run.status !== 'priced' || run.qty !== qty || run.quote.from || run.quote.total <= 0 ||
      new URL(path, site.url).origin !== site.url) throw Error('Проверьте комплектацию ' + id);

  const name = entry.name + (qty > 1 ? ', ' + qty + ' шт.' : '');
  const unit = key === 'printed-socks' ? '1 пару' : qty + ' шт.';
  const condition = entry.confirm ? ' Наличие заготовки уточним при заказе.' : '';
  const summary = 'Цена за ' + unit + ' на заказ.' + condition;
  return {
    id, category, name, image, enabled: entry.enabled !== false, url: new URL(path, site.url).href, price: run.quote.total,
    // The workshop provides the printing service or produces the finished custom item.
    vendor: site.name, confirm: entry.confirm, kind: entry.kind, min, qty, source, key, selection,
    picture: site.url + '/yandex-business/' + id + '.jpg',
    shortDescription: name + '. ' + summary, description: summary + ' ' + entry.details,
  };
}

export const configurations = [...entries, ...gifts].map(businessOffer);
export const businessOffers = configurations.filter(o => o.enabled);
