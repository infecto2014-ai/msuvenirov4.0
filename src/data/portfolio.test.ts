import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { portfolio, portfolioCalculator, portfolioCalculators, portfolioWorkId } from './portfolio';
import dimensions from './portfolio-images.json';
import { portfolioCases } from './portfolio-cases';
import { findProduct } from './pricing';
import sources from './portfolio-sources.json';

test('шесть разборов связывают разные услуги с реальными работами и расчётом', () => {
  expect(portfolioCases).toHaveLength(6);
  expect(new Set(portfolioCases.map(c => c.service)).size).toBe(6);
  for (const item of portfolioCases) {
    expect(portfolio).toContain(item.work);
    expect(portfolioWorkId(item.work.src)).toBe(item.photoId);
    const url = new URL(item.calculator, 'https://msuvenirov.ru');
    expect(url.pathname + url.hash).toBe(item.work.example!.href);
    expect(item.result.trim()).toBeTruthy();
    expect(item.advice.trim()).toBeTruthy();
    if (item.service === '/pechat-na-shopperah') {
      expect(url.searchParams.get('calc')).toBe('textile:shopper-sub');
      expect(url.searchParams.get('qty')).toBe(String(findProduct('textile', 'shopper-sub')!.qty.min));
    }
  }
});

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

test('калькулятор соответствует изделию или отсутствует у неоднозначной работы', () => {
  const examples = {
    'constructivism-hoodie': '/pechat-na-hudi#g-calc-title',
    'sad-pamyati-cap-batch': '/pechat-na-kepkah#g-calc-title',
    'betcity-tshirt': '/pechat-na-futbolkah#tshirt-calc',
    'v-pole-mug-batch': '/pechat-na-kruzhkah#calc',
    'illustrated-tote': '/pechat-na-shopperah#g-calc-title',
    'sport-jersey': '/pechat-na-sportivnoy-forme#g-calc-title',
    'asc-workwear-pocket': '/pechat-na-specodezhde#g-calc-title',
    'blue-logo-sticker': '/nakleyki#calc',
    'kaliningrad-kran-calendar': '/kalendari#calc',
    'full-works-notebooks': '/bloknoty#paper-calc-title',
    'baltic-fleet-pennants': '/fotopodarki?calc=gifts:pennant#calc',
    'portfolio-26': '/fotopodarki?calc=gifts:pennant#calc',
    'portfolio-6': '/fotopodarki?calc=gifts:ball#calc',
    'alfa-bank-pillows': '/fotopodarki?calc=gifts:pillow#calc',
    'kyokushin-karate-bag': undefined,
    'portfolio-1': undefined,
    'portfolio-8': undefined,
    'portfolio-12': undefined,
    'grandma-pillow-and-mug': undefined,
    'sublimation-anime': undefined,
  };
  for (const [file, href] of Object.entries(examples)) {
    const work = portfolio.find(item => item.src === `/portfolio/${file}.webp`);
    expect(work, file).toBeDefined();
    expect(portfolioCalculator(work!)?.href, file).toBe(href);
  }
  const hrefs = Object.values(portfolioCalculators).map(calculator => calculator.href);
  for (const work of portfolio) {
    const calculator = portfolioCalculator(work);
    if (calculator) expect(hrefs, work.src).toContain(calculator.href);
  }
});

test('названия однозначно обозначают все 107 примеров в заявке', () => {
  expect(portfolio).toHaveLength(107);
  const titles = portfolio.map(work => work.title.trim());
  expect(titles.every(Boolean)).toBe(true);
  expect(new Set(titles).size).toBe(titles.length);
});
