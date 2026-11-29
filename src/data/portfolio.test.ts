import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { portfolio } from './portfolio';
import dimensions from './portfolio-images.json';

test('у каждой работы есть оригинал, превью и размеры для стабильной сетки', () => {
  expect(new Set(portfolio.map(work => work.src)).size).toBe(portfolio.length);
  for (const work of portfolio) {
    const file = work.src.split('/').pop()!;
    expect(existsSync(resolve('public', work.src.slice(1))), work.src).toBe(true);
    expect(existsSync(resolve('public/portfolio/scroll', file)), file).toBe(true);
    const size = dimensions[file as keyof typeof dimensions];
    expect(size?.every(value => value > 0), file).toBe(true);
  }
});
