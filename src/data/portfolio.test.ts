import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { portfolio } from './portfolio';
import dimensions from './portfolio-images.json';
import sources from './portfolio-sources.json';

test('у каждой работы есть оригинал, превью и размеры для стабильной сетки', () => {
  expect(new Set(portfolio.map(work => work.src)).size).toBe(portfolio.length);
  for (const work of portfolio) {
    expect(work.alt?.trim(), work.src).toBeTruthy();
    expect(work.alt!.length, work.src).toBeLessThanOrEqual(125);
    const file = work.src.split('/').pop()!;
    expect(existsSync(resolve('public', work.src.slice(1))), work.src).toBe(true);
    expect(existsSync(resolve('public/portfolio/scroll', file)), file).toBe(true);
    const size = dimensions[file as keyof typeof dimensions];
    expect(size?.every(value => value > 0), file).toBe(true);
  }
});

test('все 96 исходников учтены, повтор кадра не дублирует галерею', () => {
  const originals = sources.flatMap(work => work.sources);
  expect(originals).toHaveLength(96);
  expect(new Set(originals).size).toBe(96);
  expect(sources).toHaveLength(95);
  for (const work of sources) {
    expect(work.sources, work.src).toContain(work.source);
    expect(portfolio.some(item => item.src === work.src), work.src).toBe(true);
  }
});
