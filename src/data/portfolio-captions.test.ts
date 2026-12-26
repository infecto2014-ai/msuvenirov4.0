import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { corporatePortfolioWorks, portfolio, portfolioCaption } from './portfolio';

test('работы без подтверждённой технологии получают конкретную подпись', () => {
  const described = portfolio.filter(work => !work.tech);
  expect(described).toHaveLength(69);
  expect(new Set(described.map(portfolioCaption)).size).toBe(described.length);
  for (const work of portfolio) {
    const caption = portfolioCaption(work);
    expect(caption.trim(), work.src).toBeTruthy();
    expect(caption, work.src).not.toContain('Печать на заказ');
    expect(caption, work.src).not.toBe(work.title);
    if (work.tech) expect(caption, work.src).toContain(work.tech);
  }
});

test('подборка для компаний содержит пять разных работ из портфолио с описаниями и фото', () => {
  expect(corporatePortfolioWorks).toHaveLength(5);
  expect(new Set(corporatePortfolioWorks.map(work => work.src)).size).toBe(5);
  for (const work of corporatePortfolioWorks) {
    expect(portfolio).toContain(work);
    expect(work.caption ?? work.example?.caption, work.src).toBeTruthy();
    expect(existsSync('public' + work.src), work.src).toBe(true);
  }
});
