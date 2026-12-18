import { expect, test } from 'vitest';
import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { businessCards, businessCategories } from '@/data/business-cards';
import { findProduct } from '@/data/pricing';
import { businessOffer, businessOffers, businessProduct } from './business-offers';
import { configuredProduct } from './catalog-schema';
import { textileUrlPreset } from './textile-url';
import { initialConfig, tshirtOrder } from './tshirt-order';

test('розничная футболка в фиде воспроизводится в калькуляторе, условия заказа указаны явно', () => {
  const tee = businessOffers.find(o => o.key === 'tshirt-unisex')!;
  expect(tee.price).toBe(tshirtOrder(initialConfig).quote!.total);
  expect(tee.selection.options.print1).toBe(initialConfig.prints[0].format);
  expect(new Set(businessOffers.map(o => o.id)).size).toBe(businessOffers.length);
  for (const o of businessOffers) {
    const p = businessProduct(o.source, o.key);
    const q = p.quote(o.selection);
    expect(q.error).toBeFalsy();
    expect(o.total).toBe(q.total);
    expect(o.qty).toBeGreaterThanOrEqual(o.min);
    if (o.qty > 1) expect(o.name).toContain(o.qty + ' шт.');
  }
});

test('фотоподарки из фида открывают калькулятор с указанным изделием и вариантом', () => {
  for (const offer of businessOffers.filter(o => o.source === 'gifts')) {
    const url = new URL(offer.url!);
    expect(url.pathname + url.hash, offer.id).toBe('/fotopodarki#calc');
    const product = businessProduct(offer.source, offer.key);
    const preset = objectUrlPreset(url.search, offer.source, [product]);
    expect(preset?.product, offer.id).toBe(offer.key);
    expect(objectSelection(product, preset), offer.id).toEqual(offer.selection);
  }
});

test('ссылки Яндекса открывают указанный тираж, изделие и формат печати на текстиле', () => {
  const textiles = businessOffers.filter(o => o.source === 'textile');
  for (const offer of textiles) {
    const url = new URL(offer.url!);
    const preset = textileUrlPreset(url.search);
    const product = businessProduct(offer.source, offer.key);
    expect(preset?.product, offer.id).toBe(offer.key);
    expect(objectSelection(product, preset), offer.id).toEqual(offer.selection);
    expect(url.hash).toBe(url.pathname === '/pechat-na-futbolkah' ? '#tshirt-calc' : '#calc');
  }
  for (const id of ['tshirt-own-a6', 'sweatshirt-own-a6', 'longsleeve-own-a6']) {
    const offer = textiles.find(o => o.id === id)!;
    expect(new URL(offer.url!).pathname).toBe('/pechat-na-svoey-odezhde');
    expect(offer.selection.options.print1).toBe('a6');
  }
});

test('сохраняем 89 карточек из профиля и единицы расчёта', () => {
  expect(businessOffers).toHaveLength(89);
  expect(new Set(businessOffers.map(o => o.category)).size).toBe(27);
  expect(new Set(businessOffers.map(o => o.picture)).size).toBe(businessOffers.length);
  expect(businessOffers.filter(o => o.popular)).toHaveLength(8);
  for (const o of businessOffers) {
    expect(businessCategories[o.category]).toBeTruthy();
    expect(o.name + o.description).not.toContain('{price}');
    expect(o.description).not.toMatch(/шт\.\.|25–49|от одной до четырёх|от 1 до 20 экземпляров|от 1 до 3 листов/);
    if (o.key === 'own-item' || o.key === 'sub-print') {
      expect(o.description).toContain('Цена за одно нанесение на вашей вещи.');
      expect(o.description).not.toMatch(/надбавк|15\s*%/i);
    }
    if (o.qty > 1 && o.price === o.total) expect(o.name).toContain('тираж ' + o.qty + ' шт.');
    if (o.qty > 1 && o.price !== o.total) expect(o.name).toContain(' ' + o.qty + ' шт.');
    if (o.source === 'gifts') expect(o.description).toContain('Наличие заготовки уточним');
    if (o.starting) expect(o.name).toMatch(/от .+ ₽/);
  }
  for (const [id, price, total] of [
    ['cards-matte-one-48', 380, 380], ['notebook-a5-20', 150, 3000], ['roll-38-25', 70, 1750],
    ['pocket-100', 820, 820], ['vinyl-100cm2', 25, 2500], ['epoxy-cm2', 5, 2400],
    ['sport-own-a4', 920, 920], ['sub-print-a4', 460, 460], ['workwear-own-a6', 690, 690],
    ['tshirt-own-a6', 690, 690], ['staff-tshirts-a6-30', 830, 24900],
  ]) expect(businessOffers.find(o => o.id === id)).toMatchObject({ price, total });
  const base = businessCards.find(c => c.id === 'wide-pvc')!;
  expect(() => businessOffer({ ...base, starting: false })).toThrow();
});

test('подмена товара, округление количества, неверный вариант и ориентировочная цена блокируют выгрузку', () => {
  const offer = { id: 'check', category: 12, name: 'Шоппер', source: 'textile',
    product: 'shopper', qty: 1, path: '/pechat-na-shopperah', details: 'Принт А4' } as const;
  expect(businessOffer({ ...offer, options: { color: 'natural' } }).min).toBe(1);
  expect(businessOffer({ ...offer, qty: 10, options: { color: 'white' } }).min).toBe(10);
  expect(() => businessOffer({ ...offer, qty: 9, options: { color: 'white' } })).toThrow();
  expect(() => businessOffer({ ...offer, options: { color: 'missing' } })).toThrow();
  expect(() => businessOffer({ ...offer, product: 'unknown' })).toThrow();
  expect(() => businessOffer({ ...offer, product: 'oversize' })).toThrow();
  expect(() => businessOffer({ ...offer, source: 'cards', product: 'business-cards', qty: 49 })).toThrow();
});

test('подтверждение наличия начального изделия не переносится на другой тираж', () => {
  const p = findProduct('textile', 'hoodie')!;
  const different = objectSelection(p, { qty: 5, options: { color: 'black' } });
  const result = configuredProduct({ url: '/pechat-na-hudi', image: p.image!, description: p.name }, p, different);
  expect(result.offers).not.toHaveProperty('availability');
  expect(result.additionalProperty?.value).toBe(5);
});
