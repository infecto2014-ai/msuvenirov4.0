import { expect, test } from 'vitest';
import { hoodie } from '@/data/garments/hoodie';
import { transfers } from '@/data/garments/transfers';
import { workwear } from '@/data/garments/workwear';
import { giftCards, giftOffer } from '@/data/photo-gifts';
import { defaultSelection, findProduct } from '@/data/pricing';
import { site } from '@/data/site';
import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { catalogProducts, configuredProduct } from './catalog-schema';
import { BUSINESS_ID, localBusiness, workshopOffer } from './schema';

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
      availableDeliveryMethod: [
        'https://schema.org/OnSitePickup',
        { '@type': 'ParcelService', description: expect.stringMatching(/Калининграду.*Яндекса.*дороже 5\s000 ₽/) },
      ],
      price: product.quote(defaultSelection(product)).total,
    },
  });
  expect(schema.offers).not.toHaveProperty('shippingDetails');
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
  const [schema] = catalogProducts(transfers, undefined, '/img/catalog/transfers-hero.webp');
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
  expect(schema.offers.price).toBe(product.quote(selection).total);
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
    expect(workshopOffer(url, price)).toMatchObject({
      '@type': 'Offer', url: site.url + url, price, priceCurrency: 'RUB', availability: 'https://schema.org/InStock',
    });
    expect(urls.has(url)).toBe(false);
    urls.add(url);
    const preset = objectUrlPreset(new URL(url, site.url).search, 'gifts', [product]);
    expect(preset?.product).toBe(option.product);
    if (option.variant) expect(preset?.options.variant).toBe(option.variant);
    expect(product.quote(objectSelection(product, preset)).total).toBe(price);
  }
});
