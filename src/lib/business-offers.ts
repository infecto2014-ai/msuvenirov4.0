import { objectQuote, objectRules, objectSelection } from '@/components/objects/object-model';
import { businessCards, businessCategories, type BusinessCard } from '@/data/business-cards';
import { findProduct, rub, per100cm2, OWN_PRINT_SURCHARGE_PERCENT, STICKER_RATE_UNIT, STICKER_MIN_SUM, stickerRate, vinylTiers, workshopRates } from '@/data/pricing';
import { site } from '@/data/site';
import { priceCalcUrl } from './price-links';

export { businessCategories };

export function businessProduct(source: string, key: string) {
  const product = source === 'workshop' ? workshopRates.find(p => p.id === key) : findProduct(source, key);
  if (!product || product.id !== key) throw Error('Нет позиции ' + source + '/' + key);
  return product;
}

// В Яндекс Бизнесе цена может относиться к штуке, площади или целому комплекту.
// Условие тиража дублируем в названии, чтобы оно было видно и без описания.
export function businessOffer(entry: BusinessCard) {
  const { id, source, product: key, qty, category, path, options, dims } = entry;
  const product = businessProduct(source, key);
  const selection = objectSelection(product, { qty, options, dims });
  const min = objectRules(product, selection).min;
  const run = objectQuote(product, selection, String(qty));
  const url = path ? new URL(path, site.url) : undefined;
  if (!businessCategories[category] || !Number.isSafeInteger(qty) || qty < min || selection.qty !== qty ||
      Object.entries(options ?? {}).some(([k,v]) => JSON.stringify(selection.options[k]) !== JSON.stringify(v)) ||
      Object.entries(dims ?? {}).some(([k,v]) => selection.dims[k] !== v) ||
      run.status !== 'priced' || run.qty !== qty || Boolean(run.quote.from) !== Boolean(entry.starting) ||
      !(run.quote.total > 0) || (url && url.origin !== site.url)) throw Error('Проверьте комплектацию ' + id);

  // Open the same textile, run and print as the offer, including print-only services.
  if (url && source === 'textile') {
    const anchor = url.pathname === '/pechat-na-futbolkah' ? '#tshirt-calc' : '#calc';
    url.href = site.url + priceCalcUrl(url.pathname + anchor, source, key, options, qty);
  }

  const { total, unit } = run.quote;
  let price = unit;
  let suffix = '';
  let summary = 'Цена за 1 шт.';
  let details = entry.details;
  if (key === 'cal-pocket') {
    price = total;
    summary = 'Цена за тираж ' + qty + ' шт.';
  } else if (key === 'vinyl-sticker' || key === 'sticker-3d') {
    const vinyl = key === 'vinyl-sticker';
    price = vinyl ? per100cm2(vinylTiers[0].price) : stickerRate.simple;
    suffix = (vinyl ? 'за ' + STICKER_RATE_UNIT : 'за 1 см²') + ' при тираже ' + qty + ' шт.';
    summary = 'Цена ' + suffix + ' Заказ от ' + rub(STICKER_MIN_SUM) + '.';
    details += vinyl ? ' Стоимость зависит от площади и тиража.'
      : ' До тиражных скидок простая форма стоит ' + rub(stickerRate.simple) + ' за см², сложная — ' + rub(stickerRate.complex) + ' за см².';
  } else if (qty > 1 && unit * qty !== total) {
    price = total;
    suffix = 'за тираж ' + qty + ' шт.';
    summary = qty + ' шт. стоят ' + rub(total) + '. Цена указана за весь тираж.';
  } else if (qty > 1) {
    suffix = 'за 1 шт. при заказе ' + qty + ' шт.';
    summary = qty + ' шт. стоят ' + rub(total) + '. Цена указана за штуку.';
  } else if (source === 'wide' || key === 'onevision') {
    summary = 'Цена за 1 м².';
  }
  if (key === 'own-item' || key === 'sub-print') {
    summary = 'Цена за одно нанесение на вашей вещи. Надбавка ' + OWN_PRINT_SURCHARGE_PERCENT + '% уже включена.';
  }
  if (entry.starting) summary = summary.replace('Цена', 'Начальная цена');
  // В профиле принимаются заказы на изготовление. Наличие заготовки уточняется отдельно.
  if (source === 'gifts' || key === 'sequin-pillow') summary += ' Наличие заготовки уточним при заказе.';
  const name = entry.name.replaceAll('{price}', rub(price)) + (suffix ? ' — ' + suffix : '');
  if (!(price > 0) || (entry.starting && !name.includes('от ' + rub(price)))) throw Error('Проверьте цену ' + id);
  const description = summary + ' ' + details.replaceAll('{price}', rub(price));
  return {
    id, category, name, url: url?.href, price, total, starting: Boolean(entry.starting),
    vendor: site.name, min, qty, source, key, selection, popular: Boolean(entry.popular),
    picture: site.url + '/yandex-business/' + id + '.jpg',
    shortDescription: description.length <= 250 ? description : name + '. ' + summary, description,
  };
}

export const businessOffers = businessCards.filter(card => card.enabled !== false).map(businessOffer);

// Пять товарных страниц сравниваются с полной суммой их начальной комплектации.
// Поло на сайте — изделие мастерской, в Картах — нанесение на поло заказчика.
export const configurations = [
  ...businessOffers.filter(o => ['cap-white-a6', 'hoodie-white-a4', 'cards-matte-one-48', 'notebook-a5-20'].includes(o.id)),
  businessOffer({ id: 'polo-white-a4', source: 'textile', product: 'polo', qty: 1, category: 50,
    options: { blank: 'ours', color: 'white', print1: 'a4' }, path: '/pechat-na-polo',
    name: 'Белое поло с принтом А4', details: 'Поло мастерской из пике и одно нанесение А4.' }),
];
