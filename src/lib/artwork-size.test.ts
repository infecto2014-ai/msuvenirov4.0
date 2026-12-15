import { expect, test } from 'vitest';
import { inspectSize, printLimitAt300Dpi, printWidth } from './artwork-size';

test('эффективное разрешение и пропорции без обрезки', () => {
  expect(inspectSize(3000, 1500, 25.4)).toMatchObject({
    height: 12.7,
    dpi: 300,
    level: 'ok',
  });
  expect(inspectSize(100, 300, 10)?.height).toBe(30);
  expect([3000, 1500, 100, 300].map(printLimitAt300Dpi)).toEqual([25.4, 12.7, 0.8, 2.5]);
});

test('пороги разрешения совпадают со шкалой редактора', () => {
  for (const [pixels, dpi, level] of [
    [2494, 249, 'mid'],
    [2495, 250, 'ok'],
    [1495, 150, 'mid'],
    [1494, 149, 'low'],
  ] as const) {
    expect(inspectSize(pixels, 1000, 25.4)).toMatchObject({ dpi, level });
  }
});

test('ширина с запятой и допустимые границы', () => {
  expect(printWidth(' 10,5 ')).toBe(10.5);
  expect(printWidth('0.1')).toBe(0.1);
  expect(printWidth('100')).toBe(100);
  for (const raw of ['', '0', '-1', '1e2', 'NaN', '101', '15 см']) {
    expect(printWidth(raw)).toBeUndefined();
  }
  for (const value of [0, -1, 101, Infinity, NaN]) {
    expect(inspectSize(100, 200, value)).toBeUndefined();
  }
  expect(inspectSize(0, 200, 4)).toBeUndefined();
});
