import { expect, test } from 'vitest';
import { ACCEPT, formatsLabel, MAX_FILE_MB, MAX_FILES, MAX_TOTAL_MB, validateFiles } from './order-files';

const file = (name: string, size = 1) => ({ name, size }) as File;
const mb = 1024 * 1024;

test('форматы в подсказке совпадают с разрешёнными расширениями', () => {
  for (const ext of ACCEPT.split(',')) {
    expect(formatsLabel()).toContain(ext.slice(1).toUpperCase());
    expect(validateFiles([file('print' + ext)])).toBeNull();
  }
  expect(validateFiles([file('x.xyz')])).toContain(formatsLabel());
  expect(validateFiles([file('x.pdf')], true)).not.toContain('PDF');
});

test('форма учитывает число, размер и общий объём вложений', () => {
  expect(validateFiles([file('a.png', 0)])).toMatch(/Пустой/);
  expect(validateFiles(Array(MAX_FILES).fill(file('a.pdf')))).toBeNull();
  expect(validateFiles(Array(MAX_FILES + 1).fill(file('a.pdf')))).toMatch(/не больше/);
  const max = file('b.ai', MAX_FILE_MB * mb);
  expect(validateFiles([file('b.ai', max.size + 1)])).toMatch(/одного файла/);
  const total = [max, max, file('c.pdf', (MAX_TOTAL_MB - 2 * MAX_FILE_MB) * mb)];
  expect(validateFiles(total)).toBeNull();
  expect(validateFiles([...total, file('d.jpg')])).toMatch(/Общий размер/);
});
