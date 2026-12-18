import { findProduct } from './pricing';
import { applyPreset, type CalcPreset } from '../lib/calc-preset';
import { priceCalcUrl } from '../lib/price-links';

function example(category: string, id: string, title: string, detail: string, path: string, qty: number, options: CalcPreset['options'] = {}) {
  const product = findProduct(category, id);
  if (!product || product.id !== id) throw new Error(`Нет товара ${id} в прайсе`);
  const selection = applyPreset(product, { qty, options });
  const quote = product.quote(selection);
  if (selection.qty !== qty || quote.error || quote.from || !quote.total) throw new Error(`Проверьте пример расчёта для ${id}`);
  const unit = category === 'transfers' ? 'лист' : 'шт.';
  return { title, detail, path: priceCalcUrl(path, category, id, options, qty), qty, unit, total: quote.total };
}

export const singleExamples = {
  shirt: example('textile', 'tshirt-unisex', 'Футболка мастерской', 'Белая взрослая, принт А6 на груди', '/pechat-na-futbolkah#tshirt-calc', 1, { blank: 'ours', color: 'white', print1: 'a6' }),
  own: example('textile', 'tshirt-unisex', 'Своя футболка', 'Одно нанесение А6', '/pechat-na-futbolkah#tshirt-calc', 1, { blank: 'own', print1: 'a6' }),
  mug: example('mugs', 'mug', 'Кружка с печатью', 'Белая, 330 мл, без коробки', '/pechat-na-kruzhkah#calc', 1, { variant: 'white' }),
};

export const priceGroups = [
  {
    title: 'Одежда и трансферы',
    items: [
      singleExamples.shirt,
      singleExamples.own,
      example('textile', 'hoodie', 'Худи мастерской', 'Белое, один принт А4', '/pechat-na-hudi#g-calc-title', 1, { blank: 'ours', color: 'white', print1: 'a4' }),
      example('transfers', 'dtf-sheet', 'DTF-трансфер', 'Поле 28 × 38 см, без переноса на ткань', '/dtf-pechat#g-calc-title', 1),
    ],
  },
  {
    title: 'Сувениры',
    items: [
      singleExamples.mug,
      example('badges', 'badge-roll', 'Закатные значки', 'Диаметр 38 мм, на булавке', '/znachki#calc', 10, { variant: 'd38' }),
    ],
  },
  {
    title: 'Полиграфия',
    items: [
      example('cards', 'business-cards', 'Визитки', '90 × 50 мм, матовые, одна сторона', '/vizitki#paper-calc-title', 96, { variant: 's1' }),
      example('flyers', 'notebook', 'Блокноты А5', 'На пружине, цветная обложка', '/bloknoty#paper-calc-title', 20, { variant: 'a5' }),
      example('calendars', 'cal-pocket', 'Карманные календари', 'Двусторонняя печать', '/kalendari#calc', 100),
    ],
  },
];
