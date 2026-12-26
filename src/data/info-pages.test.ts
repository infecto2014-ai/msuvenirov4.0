import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { relatedProducts } from './related-products';
import { site } from './site';

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('обе версии подвала ведут на три открытые страницы и редактор сохраняет noindex', () => {
  const links = source('components/InfoFooterLinks.astro');
  for (const route of ['dostavka', 'kontakty', 'konstruktor-printov']) {
    const page = source(`pages/${route}.astro`);
    expect(links).toContain(`href="/${route}"`);
    expect(page).toContain(`path="/${route}"`);
    expect(page).not.toContain('noindex');
  }
  for (const footer of ['Footer', 'home-concept/MerchFooter']) {
    expect(source(`components/${footer}.astro`)).toContain('<InfoFooterLinks />');
  }
  expect(source(`pages${site.constructorUrl}.astro`)).toMatch(/<BaseLayout\b[^>]*\bnoindex\b/);
});

test('условия доставки, адрес и график приходят из общих данных', () => {
  expect(source('pages/dostavka.astro')).toContain('{DELIVERY_NOTE}');
  expect(source('pages/kontakty.astro')).toContain('<HolidayHours />');
  expect(source('pages/kontakty.astro')).toContain('<MerchLocation />');
});

test('на информационных страницах нет блока сопутствующих товаров', () => {
  for (const route of ['/dostavka', '/kontakty', '/konstruktor-printov']) {
    expect(relatedProducts(route)).toEqual([]);
  }
  expect(relatedProducts('/pechat-na-futbolkah').length).toBeGreaterThan(0);
});
