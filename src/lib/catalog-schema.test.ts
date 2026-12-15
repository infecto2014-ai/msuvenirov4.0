import { expect, test } from 'vitest';
import { cap } from '@/data/garments/cap';
import { shopper } from '@/data/garments/shopper';
import { hoodie } from '@/data/garments/hoodie';
import { transfers } from '@/data/garments/transfers';
import { workwear } from '@/data/garments/workwear';
import { giftCards, giftOffer } from '@/data/photo-gifts';
import { defaultSelection, findProduct } from '@/data/pricing';
import { site } from '@/data/site';
import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { catalogProducts, configuredProduct } from './catalog-schema';
import { BUSINESS_ID, localBusiness, productSchema } from './schema';

test('у изделия есть абсолютные ссылки и предложение мастерской за выбранную комплектацию', () => {
  const product = findProduct('textile', 'hoodie')!;
  const image = '/img/objects/hoodie-hero-1440.webp';
  const [schema] = catalogProducts(hoodie, 'hoodie', image);
  const url = site.url + hoodie.slug;
  expect(schema).toMatchObject({
    '@context': 'https://schema.org', '@type': 'Product', '@id': url + '#product',
    brand: { '@type': 'Brand', name: site.name },
    name: hoodie.hero.priceLabel, image: site.url + image, url,
    offers: {
      '@type': 'Offer', seller: { '@id': BUSINESS_ID }, url, priceCurrency: 'RUB',
      availability: 'https://schema.org/InStock',
      availableAtOrFrom: { '@id': BUSINESS_ID },
      description: expect.stringMatching(/Калининграду.*Яндекса.*дороже 5\s000 ₽/),
      availableDeliveryMethod: ['https://schema.org/OnSitePickup', 'https://schema.org/ParcelService'],
      price: product.quote(defaultSelection(product)).total,
    },
  });
  expect(schema.offers).not.toHaveProperty('shippingDetails');
  expect(schema.offers).not.toHaveProperty('priceSpecification');
  expect(schema).not.toHaveProperty('aggregateRating');
  expect(schema).not.toHaveProperty('review');
});

test('условия возврата ведут на оферту мастерской без общего запрета на возврат', () => {
  expect(localBusiness().hasMerchantReturnPolicy).toEqual({
    '@type': 'MerchantReturnPolicy', merchantReturnLink: site.url + '/public-offer',
  });
});

test('готовый DTF-лист имеет свою цену, печать на спецодежде заказчика остаётся услугой', () => {
  const sheet = findProduct('transfers', 'dtf-sheet')!;
  const image = '/img/catalog/transfers-hero.webp';
  const schema = configuredProduct({ url: transfers.slug, description: transfers.description, image }, sheet);
  expect(catalogProducts(transfers, undefined, image)).toEqual([]);
  expect(catalogProducts(shopper, 'shopper', image)).toEqual([]);
  expect(schema).not.toHaveProperty('brand');
  expect(schema.offers).not.toHaveProperty('availability');
  expect(schema.offers.price).toBe(sheet.quote(defaultSelection(sheet)).total);
  expect(catalogProducts(workwear, 'workwear', '/img/catalog/workwear-hero.webp')).toEqual([]);
});

test.each([
  ['badges', 'badge-roll'], ['stickers', 'sticker-3d'], ['calendars', 'cal-pocket'],
  ['flyers', 'notebook'], ['cards', 'business-cards'],
])('для %s цена относится ко всему указанному тиражу', (category, id) => {
  const product = findProduct(category, id)!;
  const selection = objectSelection(product);
  const page = { url: '/' + category, description: product.name, image: product.image! };
  const schema = configuredProduct(page, product);
  expect(selection.qty).toBeGreaterThan(1);
  expect(schema.name).toContain(selection.qty + ' шт.');
  expect(schema.offers.name).toBe(schema.name);
  if (id === 'business-cards') expect(schema.name).toContain('односторонняя печать');
  if (id === 'notebook') expect(schema.name).toContain('А5');
  const { total } = product.quote(selection);
  expect(schema.offers.price).toBe(total);
  expect(schema.offers.description).toContain('за весь тираж ' + selection.qty + ' шт.');
  expect(schema.offers.priceSpecification).toEqual({
    '@type': 'UnitPriceSpecification', price: total, priceCurrency: 'RUB',
    referenceQuantity: { '@type': 'QuantitativeValue', value: selection.qty, unitCode: 'H87', unitText: 'шт.' },
  });
});

test('предварительная цена не становится точной ценой товара', () => {
  const product = findProduct('textile', 'oversize')!;
  expect(() => configuredProduct({ url: '/test', description: product.name, image: product.image! }, product))
    .toThrow('Нет точной цены');
});

test('ссылка каждого фотоподарка открывает вариант с ценой из карточки', () => {
  const urls = new Set<string>();
  for (const option of giftCards.flatMap(card => card.options)) {
    const { product, url, price } = giftOffer(option);
    expect(urls.has(url)).toBe(false);
    urls.add(url);
    const preset = objectUrlPreset(new URL(url, site.url).search, 'gifts', [product]);
    expect(preset?.product).toBe(option.product);
    if (option.variant) expect(preset?.options.variant).toBe(option.variant);
    expect(product.quote(objectSelection(product, preset)).total).toBe(price);
  }
});

test('марка кепки из характеристик, наличие указывается только явно', () => {
  const [hat] = catalogProducts(cap, 'cap', '/img/catalog/cap-hero.webp');
  expect(hat.brand).toEqual({ '@type': 'Brand', name: 'TEXTILLER' });
  const details = { name: 'Test', description: 'Test', url: '/test', image: '/test.webp', price: 1 };
  expect(productSchema(details).offers).not.toHaveProperty('availability');
  expect(productSchema(details)).not.toHaveProperty('brand');
  expect(productSchema({ ...details, availability: 'OutOfStock' }).offers.availability)
    .toBe('https://schema.org/OutOfStock');
  for (const url of ['/test/', '/test.html', '/test?calc=1', '/test#calc', '/test?', '/test#', 'https://example.org/test']) {
    expect(() => productSchema({ ...details, url })).toThrow('канонический URL');
  }
  for (const price of [0, -1, NaN, Infinity]) expect(() => productSchema({ ...details, price })).toThrow('цену');
});

test('нельзя подписать округлённый тираж исходным количеством или принять индивидуальный расчёт за цену', () => {
  const page = { url: '/test', description: 'Test', image: '/test.webp' };
  const pocket = findProduct('calendars', 'cal-pocket')!;
  const selection = objectSelection(pocket, { qty: 101 });
  expect(selection.qty).toBe(200);
  const run = configuredProduct(page, pocket, selection);
  expect(run.name).toContain('200 шт.');
  expect(run.offers.price).toBe(pocket.quote(selection).total);
  expect(() => configuredProduct(page, pocket, { ...selection, qty: 101 })).toThrow('Нет точной цены');
  const cards = findProduct('cards', 'business-cards')!;
  expect(() => configuredProduct(page, cards, objectSelection(cards, { qty: 49 }))).toThrow('Нет точной цены');
});

test('нельзя незаметно подставить другой подарок или вариант', () => {
  const example = giftCards[0].options[0];
  expect(() => giftOffer({ ...example, product: 'missing' })).toThrow('Нет подарка');
  expect(() => giftOffer({ ...example, product: 'stone', variant: 'missing' })).toThrow('Нет варианта');
});
