import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { portfolio, portfolioWorkId } from './portfolio';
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

test('подборки работ ведут к расчётам по изделию и имеют уникальные якоря', () => {
  const anchors = portfolio.map(work => portfolioWorkId(work.src));
  expect(new Set(anchors).size).toBe(portfolio.length);
  const links = {
    '/pechat-na-futbolkah#tshirt-calc': ['portfolio-28', 'landscape-tshirt-batch', 'spiral-lettering-tshirt'],
    '/pechat-na-kruzhkah#calc': ['portfolio-25', 'march-8-mugs', 'kiss-print-mugs'],
    '/pechat-na-polo#g-calc-title': ['corporate-polo'],
    '/pechat-na-shopperah#g-calc-title': ['portfolio-7'],
    '/pechat-na-kepkah#g-calc-title': ['branded-caps'],
    '/pechat-na-sportivnoy-forme#g-calc-title': ['sport-jersey'],
  };
  for (const [href, files] of Object.entries(links)) {
    for (const file of files) {
      const work = portfolio.find(item => item.src === `/portfolio/${file}.webp`);
      expect(work?.example?.href, file).toBe(href);
      expect(work?.example?.caption.trim(), file).toBeTruthy();
      expect(anchors).toContain(`work-${file}`);
    }
  }
});
