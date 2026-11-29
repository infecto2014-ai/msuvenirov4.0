import { expect, test } from 'vitest';
import { isAvailableHref, pageNav } from './navigation';

test('готовое портфолио доступно в меню по собственному адресу', () => {
  expect(isAvailableHref('/portfolio')).toBe(true);
  expect(pageNav.some(link => link.href === '/portfolio')).toBe(true);
  expect(pageNav.some(link => link.href === '/#portfolio')).toBe(false);
});
