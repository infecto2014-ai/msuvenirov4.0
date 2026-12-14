import { expect, test } from 'vitest';
import { objectSelection } from '@/components/objects/object-model';
import { giftCards, giftOffer } from '@/data/photo-gifts';
import { findProduct } from '@/data/pricing';
import { site } from '@/data/site';
import { businessOffer, businessOffers } from './business-offers';
import { configuredProduct } from './catalog-schema';
import { initialConfig, tshirtOrder } from './tshirt-order';

test('розничная футболка в фиде воспроизводится в калькуляторе, все тиражи оплачиваются целиком', () => {
  const tee = businessOffers.find(o => o.key === 'tshirt-unisex')!;
  expect(tee.price).toBe(tshirtOrder(initialConfig).quote!.total);
  expect(tee.selection.options.print1).toBe(initialConfig.prints[0].format);
  expect(new Set(businessOffers.map(o => o.id)).size).toBe(businessOffers.length);
  for (const o of businessOffers) {
    const p = findProduct(o.source, o.key)!;
    const q = p.quote(o.selection);
    expect(q.error).toBeFalsy();
    expect(o.price).toBe(q.total);
    expect(o.qty).toBeGreaterThanOrEqual(o.min);
    if (o.qty > 1) expect(o.name).toContain(o.qty + ' шт.');
  }
});

test('фотоподарки не обещают наличие и совпадают с выбором в карточке', () => {
  const options = giftCards.flatMap(card => card.options.map(giftOffer));
  for (const o of businessOffers.filter(item => item.source === 'gifts')) {
    expect(o.confirm).toBe(true);
    const option = options.find(item => site.url + item.url + '#calc' === o.url)!;
    expect(o.price).toBe(option.price);
    expect(o.selection).toEqual(option.selection);
  }
});

test('подмена товара, округление количества, неверный вариант и ориентировочная цена блокируют выгрузку', () => {
  const offer = { id: 'check', category: 12, kind: 'product', name: 'Шоппер', source: 'textile',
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
