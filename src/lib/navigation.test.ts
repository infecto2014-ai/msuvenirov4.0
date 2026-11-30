import { statSync } from 'node:fs';
import { join } from 'node:path';
import { services } from '../data/services';
import { expect, test } from 'vitest';
import { flatLinks, infoNav, mainNav, serviceNav } from '../data/site';
import { merchFaq } from '../data/merch-faq';
import { categories } from '../data/pricing';

test('готовое портфолио доступно в меню по собственному адресу', () => {
  expect(mainNav.some(link => link.href === '/portfolio')).toBe(true);
  expect(mainNav.some(link => link.href === '/#portfolio')).toBe(false);
});

test('визитки, листовки и блокноты открываются из каталога по своим адресам', () => {
  const links = serviceNav.find(group => group.group === 'Полиграфия')?.links;
  expect(links).toEqual(expect.arrayContaining([
    { href: '/vizitki', label: 'Визитки' },
    { href: '/poligrafiya', label: 'Листовки и флаеры' },
    { href: '/bloknoty', label: 'Блокноты' },
  ]));
});

test('внутренние ссылки меню, FAQ и категорий открывают существующие страницы', () => {
  const pages = import.meta.glob('../pages/*.astro');
  const menu = flatLinks(serviceNav.flatMap(group => group.links));
  const questions = merchFaq.flatMap(question => question.links ?? []);
  const hrefs = [...menu, ...mainNav, ...infoNav, ...questions].map(link => link.href);
  for (const category of categories) if (category.page) hrefs.push(category.page);
  for (const href of hrefs) {
    const route = href.split(/[?#]/)[0];
    expect(Object.hasOwn(pages, `../pages/${route.slice(1) || 'index'}.astro`), href).toBe(true);
  }
});

test('изображения услуг и товаров доступны в статической сборке', () => {
  const products = categories.flatMap(category => category.products);
  for (const { image } of [...services, ...products]) {
    if (image) expect(statSync(join('public', image), { throwIfNoEntry: false })?.isFile(), image).toBe(true);
  }
});
