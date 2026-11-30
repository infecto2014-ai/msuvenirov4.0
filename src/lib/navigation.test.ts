import { expect, test } from 'vitest';
import { catalogNav, isAvailableHref, pageNav } from './navigation';

test('готовое портфолио доступно в меню по собственному адресу', () => {
  expect(isAvailableHref('/portfolio')).toBe(true);
  expect(pageNav.some(link => link.href === '/portfolio')).toBe(true);
  expect(pageNav.some(link => link.href === '/#portfolio')).toBe(false);
});

test('визитки, листовки и блокноты открываются из каталога по своим адресам', () => {
  const links = catalogNav.find(group => group.group === 'Полиграфия')?.links;
  expect(links).toEqual(expect.arrayContaining([
    { href: '/vizitki', label: 'Визитки' },
    { href: '/poligrafiya', label: 'Листовки и флаеры' },
    { href: '/bloknoty', label: 'Блокноты' },
  ]));
});
