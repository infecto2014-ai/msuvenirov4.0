import { expect, test } from 'vitest';
import { layout, printMm, sheet } from './dtf-layout';

test('учитывает поворот, зазор, число листов и остаток', () => {
  expect(layout(280, 380, 5, 1)?.boxes).toHaveLength(1);
  expect(layout(380, 280, 5, 3)?.sheets).toBe(3);
  expect(layout(281, 281, 5, 1)).toBeUndefined();
  expect(layout(140, 190, 0, 4)?.sheets).toBe(1);
  expect(layout(140, 190, 1, 4)?.sheets).toBeGreaterThan(1);

  const labels = layout(50, 50, 5, 65)!;
  expect(labels.boxes).toHaveLength(35);
  expect(labels.sheets).toBe(2);
  expect(labels.last).toBe(30);

  const larger = layout(100, 150, 5, 12)!;
  expect(larger.boxes).toHaveLength(5);
  expect(larger.sheets).toBe(3);
  expect(larger.last).toBe(2);
});

test('12 принтов 8 × 9,5 см при зазоре 5 мм помещаются на один лист', () => {
  const mixed = layout(80, 95, 5, 12)!;
  expect(mixed.boxes).toHaveLength(12);
  expect(mixed.sheets).toBe(1);
  expect(mixed.last).toBe(12);
  expect(mixed.boxes.filter(box => box.x + box.w <= 180 && box.y + box.h <= 180)).toHaveLength(4);
  expect(mixed.boxes.filter(box => box.x >= 185 && box.y < 185)).toHaveLength(2);
  expect(mixed.boxes.filter(box => box.y >= 185)).toHaveLength(6);
});

test('раскладки помещаются на лист, сохраняют зазор и не уступают обычной сетке', () => {
  for (const w of [11, 50, 77, 80, 100, 141, 229, 380]) for (const h of [32, 90, 95, 144, 280]) {
    for (const gap of [0, 5, 12]) {
      const result = layout(w, h, gap, 247)!;
      const count = (span: number, size: number) => Math.floor((span + gap) / (size + gap));
      expect(result.boxes.length).toBeGreaterThanOrEqual(
        Math.max(count(sheet.w, w) * count(sheet.h, h), count(sheet.w, h) * count(sheet.h, w)),
      );
      expect(result.last + (result.sheets - 1) * result.boxes.length).toBe(247);
      expect(result.boxes.every((b, i) =>
        b.x >= 0 && b.y >= 0 && b.x + b.w <= sheet.w && b.y + b.h <= sheet.h &&
        (b.w === w && b.h === h || b.w === h && b.h === w) && result.boxes.slice(i + 1).every(a =>
          b.x + b.w + gap <= a.x || b.y + b.h + gap <= a.y || a.x + a.w + gap <= b.x || a.y + a.h + gap <= b.y
        ))).toBe(true);
    }
  }
});

test('принимает десятые доли сантиметра и отклоняет неверные данные', () => {
  expect(printMm(' 12,5 ')).toBe(125);
  expect(printMm('1.2')).toBe(12);
  for (const bad of ['1.55', '0,001', '3e2', '-2', '']) expect(printMm(bad)).toBeNaN();
  for (const bad of [NaN, 0, -1, 100001, 1.5, Infinity]) expect(layout(50, 50, 5, bad)).toBeUndefined();
  expect(layout(9, 50, 5, 1)).toBeUndefined();
  expect(layout(10, 10, -1, 1)).toBeUndefined();
  expect(layout(10, 10, 1.5, 1)).toBeUndefined();
});
