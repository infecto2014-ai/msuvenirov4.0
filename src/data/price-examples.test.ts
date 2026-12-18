import { expect, test } from 'vitest';
import { hoodieBatch, priceGroups, shirtBatch, singleExamples } from './price-examples';
import { merchFaq } from './merch-faq';
import { corporateLanding } from './corporate-landing';
import { mugs } from './garments/mugs';
import { ownClothing } from './garments/own';
import { services } from './services';
import { businessOffers } from '../lib/business-offers';
import { applyPreset } from '../lib/calc-preset';
import { defaultSelection, findProduct, rub } from './pricing';
import { reviews } from './reviews';
import { site } from './site';

test('суммы на странице цен совпадают с расчётом за весь тираж', () => {
  const rows = priceGroups.flatMap(group => group.items);
  expect(new Set(rows.map(row => row.path)).size).toBe(rows.length);
  const shirt = findProduct('textile', 'tshirt-unisex')!;
  const selection = defaultSelection(shirt);
  for (const [index, blank] of ['ours', 'own'].entries()) {
    const quote = shirt.quote({ ...selection, qty: 1, options: { ...selection.options, blank, color: 'white', print1: 'a6' } });
    expect(rows[index].total).toBe(quote.total);
  }
  expect(new URL(rows[1].path, site.url).searchParams.get('blank')).toBe('own');
  expect(rows[1].path.endsWith('#tshirt-calc')).toBe(true);
  for (const row of rows) {
    expect(row.total).toBeGreaterThan(0);
    const params = new URL(row.path, site.url).searchParams;
    expect(params.get('qty')).toBe(String(row.qty));
    const [category, id] = params.get('calc')!.split(':');
    const product = findProduct(category, id)!;
    expect(product.id).toBe(id);
    const selected = applyPreset(product, { qty: Number(params.get('qty')), options: Object.fromEntries(params) });
    expect(product.quote(selected).total).toBe(row.total);
  }
});

test('главная и прайс разделяют нанесение на вещь заказчика, готовое изделие и тираж', () => {
  const { own, sublimation, shirt, mug } = singleExamples;
  const answer = (part: string) => merchFaq.find(f => f.q.includes(part))!;
  const print = answer('своей футболке');
  expect(print.a).toContain(`DTF А6 на вашей футболке стоит ${rub(own.total)}`);
  expect(print.a).toContain(`Сублимация А4 на вашей вещи из светлой синтетики стоит ${rub(sublimation.total)}`);
  expect(print.links?.some(l => l.href === sublimation.path)).toBe(true);
  const batch = answer('партия с логотипом');
  expect(batch.a).toContain(rub(shirt.total));
  expect(batch.a).toContain(`${shirtBatch.qty} таких футболок стоит ${rub(shirtBatch.total)}`);
  expect(batch.links?.some(l => l.href === shirtBatch.path)).toBe(true);
  expect(answer('кружка с фото').a).toContain(rub(mug.total));
  const hoodie = services.find(s => s.slug === '/pechat-na-hudi')!.faq.find(f => f.q.includes('два принта'))!;
  expect(hoodie.a).toContain(`на ${hoodieBatch.qty} ваших худи печать DTF А6 на груди и А4 на спине стоит ${rub(hoodieBatch.total)} за весь заказ`);
  expect(Object.fromEntries(new URL(hoodieBatch.path, site.url).searchParams)).toMatchObject({
    calc: 'textile:hoodie', qty: '5', blank: 'own', print1: 'a6', print2: 'a4',
  });
});

test('условия самовывоза и пример заказа для сотрудников соответствуют данным мастерской', () => {
  for (const page of [ownClothing, mugs]) {
    const pickup = page.faq?.find(f => f.a.includes(site.address.street));
    expect(pickup?.a).toContain(site.address.place);
    expect(pickup?.a).toContain(site.hours);
  }
  const invoice = corporateLanding.faq.find(f => f.q.includes('для сотрудников'));
  expect(invoice?.a).toContain('счёт без НДС');
  expect(invoice?.a).toContain(rub(shirtBatch.total));
  expect(merchFaq.find(f => f.q.includes('для сотрудников'))?.links?.some(l => l.href === '/korporativnym-klientam')).toBe(true);
});

test('цены в коротких описаниях Яндекс Бизнеса совпадают с расчётом за одно нанесение', () => {
  for (const id of ['tshirt-own-a6', 'sweatshirt-own-a6', 'longsleeve-own-a6', 'sub-print-a4']) {
    const offer = businessOffers.find(o => o.id === id)!;
    const sample = id === 'sub-print-a4' ? singleExamples.sublimation : singleExamples.own;
    expect(offer.price).toBe(sample.total);
    expect(offer.shortDescription).toContain(rub(sample.total));
    expect(offer.name).toContain(id === 'sub-print-a4' ? 'А4' : 'А6');
  }
});

test('мерч в Яндекс Бизнесе открывает тот же расчёт, что и пример для сотрудников', () => {
  const offer = businessOffers.find(o => o.id === 'staff-tshirts-a6-30')!;
  expect(offer.url).toBe(new URL(shirtBatch.path, site.url).href);
  expect(offer.price * offer.qty).toBe(shirtBatch.total);
  expect(offer.shortDescription).toContain(rub(shirtBatch.total));
  expect(offer.shortDescription).toContain('счёт без НДС');
});

test('каждый опубликованный отзыв связан с площадкой и датой, у оценок есть дата сверки', () => {
  for (const review of reviews) {
    expect(review.date?.trim()).toBeTruthy();
    expect(site.ratings.some(item => item.platform === review.source)).toBe(true);
  }
  for (const rating of site.ratings) {
    expect(new Date(rating.checked).toISOString().slice(0, 10)).toBe(rating.checked);
    expect(new URL(rating.href).protocol).toBe('https:');
  }
});
