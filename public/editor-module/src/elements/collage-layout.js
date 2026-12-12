import { clamp, uid } from '../core/util.js';

export const MAX_CELLS = 25;
export const styles = {
  equal: 'Сетка',
  columns: 'В ряд',
  rows: 'Столбик',
  left: 'Слева',
  right: 'Справа',
  top: 'Сверху',
  bottom: 'Снизу',
  center: 'В центре',
  diagonal: 'Диагональ',
  wave: 'Волна',
  heart: 'Сердце',
  circle: 'Секторы',
  star: 'Звезда',
  shards: 'Осколки',
};
const shapes = ['diagonal', 'wave', 'circle', 'shards', 'heart', 'star'];
export const shaped = (grid) => shapes.includes(grid.kind);
const rect = (x, y, w, h) => ({ id: uid('c'), x, y, w, h });
function tiles(n, box, cols = Math.ceil(Math.sqrt(n))) {
  if (!n) return [];
  const rows = Math.ceil(n / cols);
  const items = [];
  for (let j = 0; j < rows; j++) {
    const m = Math.floor(n / rows) + Number(j < n % rows);
    for (let i = 0; i < m; i++)
      items.push(rect(box.x + (box.w * i) / m, box.y + (box.h * j) / rows, box.w / m, box.h / rows));
  }
  return items;
}

export function buildGrid(n, kind = 'equal') {
  if (!Number.isInteger(n) || n < 1 || n > MAX_CELLS || !Object.hasOwn(styles, kind))
    throw Error('Выберите от 1 до 25 фотографий');
  const box = rect(0, 0, 1, 1);
  if (n === 1 && !['heart', 'star', 'circle'].includes(kind)) kind = 'equal';
  if (kind === 'center' && n < 3) kind = 'left';
  let cells;
  if (['left', 'right', 'top', 'bottom'].includes(kind)) {
    const side = n <= 4 ? 0.33 : 0.5;
    const flip = kind === 'left' || kind === 'top';
    cells = [
      rect(flip ? 0 : side, 0, 1 - side, 1),
      ...tiles(n - 1, rect(flip ? 1 - side : 0, 0, side, 1), Math.ceil(Math.sqrt((n - 1) / 3))),
    ];
    if (kind === 'top' || kind === 'bottom') cells = cells.map((c) => ({ ...c, x: c.y, y: c.x, w: c.h, h: c.w }));
  } else if (kind === 'center') {
    const count = Math.floor((n - 1) / 2);
    cells = [
      rect(0.25, 0, 0.5, 1),
      ...tiles(count, rect(0, 0, 0.25, 1), Math.ceil(count / 5)),
      ...tiles(n - 1 - count, rect(0.75, 0, 0.25, 1), Math.ceil((n - 1 - count) / 5)),
    ];
  } else cells = tiles(n, box, kind === 'rows' ? 1 : kind === 'columns' ? n : undefined);
  return { kind, cells };
}

const near = (a, b) => Math.abs(a - b) < 1e-6;
export function validateGrid(grid) {
  const cells = grid?.cells;
  if (
    typeof grid?.kind !== 'string' ||
    !Array.isArray(cells) ||
    !cells.length ||
    cells.length > MAX_CELLS ||
    !(grid.kind === 'custom' || Object.hasOwn(styles, grid.kind))
  )
    return false;
  const ids = new Set();
  let sum = 0;
  for (const [i, c] of cells.entries()) {
    if (!c || typeof c.id !== 'string' || !/^c[a-z0-9]{1,16}$/.test(c.id) || ids.has(c.id)) return false;
    ids.add(c.id);
    if (
      ![c.x, c.y, c.w, c.h].every(Number.isFinite) ||
      c.x < 0 ||
      c.y < 0 ||
      c.w < 0.025 ||
      c.h < 0.025 ||
      c.x + c.w > 1.000001 ||
      c.y + c.h > 1.000001
    )
      return false;
    if (
      cells
        .slice(0, i)
        .some(
          (b) =>
            Math.min(c.x + c.w, b.x + b.w) - Math.max(c.x, b.x) > 1e-6 &&
            Math.min(c.y + c.h, b.y + b.h) - Math.max(c.y, b.y) > 1e-6,
        )
    )
      return false;
    sum += c.w * c.h;
  }
  return near(sum, 1);
}

// Разделитель общий для всех ячеек, которые заканчиваются или начинаются на этой линии.
export function editGrid(grid, { type, i, j, axis = 'x', at, delta }) {
  if (shaped(grid)) throw Error('Для ручного деления выберите прямоугольную сетку');
  const cells = structuredClone(grid.cells),
    a = cells[i],
    b = cells[j];
  const size = axis === 'x' ? 'w' : 'h';
  if (type === 'split') {
    if (cells.length >= MAX_CELLS) throw Error('Уже 25 кадров');
    a[size] /= 2;
    cells.splice(i + 1, 0, { ...a, id: uid('c'), [axis]: a[axis] + a[size] });
  } else if (type === 'merge') {
    if (!b || a === b) throw Error('Выберите соседний кадр');
    const x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y);
    const w = Math.max(a.x + a.w, b.x + b.w) - x,
      h = Math.max(a.y + a.h, b.y + b.h) - y;
    if (!near(w * h, a.w * a.h + b.w * b.h)) throw Error('Можно объединить только соседние кадры с общей стороной');
    Object.assign(a, { x, y, w, h });
    cells.splice(j, 1);
  } else if (type === 'move') {
    for (const c of cells) {
      if (near(c[axis], at)) {
        c[axis] += delta;
        c[size] -= delta;
      } else if (near(c[axis] + c[size], at)) c[size] += delta;
    }
  } else throw Error('Выберите действие с сеткой');
  const next = { kind: 'custom', cells };
  if (!validateGrid(next)) throw Error('Слишком узкая ячейка');
  return next;
}

function polygon(points, gap) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  const cx = xs.reduce((a, b) => a + b) / xs.length,
    cy = ys.reduce((a, b) => a + b) / ys.length;
  const k = 1 - Math.min(0.25, gap / Math.min(w, h));
  return {
    x,
    y,
    w,
    h,
    cx,
    cy,
    path: 'M' + points.map(([a, b]) => [cx + (a - cx) * k, cy + (b - cy) * k].join(' ')).join('L') + 'Z',
  };
}

export function resolveCells(grid, box, gap = 0) {
  const { x, y, w, h } = box,
    n = grid.cells.length;
  return grid.cells.map((c, i) => {
    if (grid.kind === 'circle' || grid.kind === 'shards') {
      const point = (t) => {
        const angle = (2 * Math.PI * t) / n - Math.PI / 2;
        const a = Math.cos(angle),
          b = Math.sin(angle);
        const k = grid.kind === 'shards' ? 1 / Math.max(Math.abs(a), Math.abs(b)) : 1;
        return [x + (w * (1 + k * a)) / 2, y + (h * (1 + k * b)) / 2];
      };
      const start = i + (grid.kind === 'shards' ? 0.13 : 0);
      const points = [[x + w / 2, y + h / 2], ...Array.from({ length: 41 }, (_, j) => point(start + j / 40))];
      return polygon(points, gap);
    }
    if (grid.kind === 'diagonal' || grid.kind === 'wave') {
      const line = (k) =>
        Array.from({ length: 33 }, (_, j) => {
          const t = j / 32,
            offset = grid.kind === 'wave' ? Math.sin(t * 2 * Math.PI) * 0.3 : (0.5 - t) * 0.85;
          return [x + (w * (k + (k === 0 || k === n ? 0 : offset))) / n, y + t * h];
        });
      return polygon([...line(i), ...line(i + 1).reverse()], gap);
    }
    const pad = Math.min(gap / 2, c.w * w * 0.3, c.h * h * 0.3);
    const left = c.x > 0 ? pad : 0,
      top = c.y > 0 ? pad : 0;
    return {
      x: x + w * c.x + left,
      y: y + h * c.y + top,
      w: w * c.w - left - (c.x + c.w < 0.999999 ? pad : 0),
      h: h * c.h - top - (c.y + c.h < 0.999999 ? pad : 0),
    };
  });
}
