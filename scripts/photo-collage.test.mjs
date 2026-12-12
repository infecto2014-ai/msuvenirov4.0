import { describe, it, expect } from 'vitest';
import { projectFromFile, projectToBlob } from '../public/editor-module/src/core/storage.js';
import {
  createPhotoTemplate,
  photoTemplateMarkup,
  photoTemplateDpi,
} from '../public/editor-module/src/elements/photo-template.js';

const area = { w: 300, h: 400 };
const assets = { f: { src: 'data:image/png;base64,AAAA', w: 1200, h: 1800 } };
const doc = (e) => ({ productId: 'tshirt', assets, elements: [{ ...e, side: 'front', area: 'chest' }] });
const reopen = (e) => projectFromFile(projectToBlob(doc(e)));
describe('Совместимость фотопринтов', () => {
  for (const kind of ['poster', 'strip', 'letters', 'archive'])
    it(kind, async () => {
      const e = createPhotoTemplate(kind, area);
      e.rotation = 12;
      e.slots.forEach((s) => Object.assign(s, { asset: 'f', x: 0.2, zoom: 2 }));
      expect((await reopen(e)).elements[0]).toMatchObject({
        slots: e.slots,
        word: e.word,
        rotation: 12,
        w: e.w,
        h: e.h,
      });
    });
});

it('Серия постеров и самостоятельная сетка', async () => {
  const { createCollage } = await import('../public/editor-module/src/elements/collage-presets.js');
  for (const [id, n] of Object.entries({ 'only-you': 1, 'best-dad': 3, girlfriend: 4, boyfriend: 4, blank: 4 })) {
    const e = createCollage(id, area);
    expect(e.slots).toHaveLength(n);
    e.slots.forEach((s) => (s.asset = 'f'));
    expect((await reopen(e)).elements[0].composition).toEqual(e.composition);
    expect(photoTemplateMarkup(e, assets)).toContain('data:image/png');
    expect(photoTemplateDpi(e, assets)).toBeGreaterThan(0);
  }
});
it('Произвольное количество кадров, разделение, объединение', async () => {
  const { buildGrid, resolveCells, editGrid } =
    await import('../public/editor-module/src/elements/collage-layout.js');
  for (let n = 1; n <= 25; n++) {
    const grid = buildGrid(n, 'equal'),
      cells = resolveCells(grid, { x: 0, y: 0, w: 360, h: 270 }, 0);
    expect(cells).toHaveLength(n);
    expect(cells.reduce((sum, c) => sum + c.w * c.h, 0)).toBeCloseTo(360 * 270);
  }
  const split = editGrid(buildGrid(1), { type: 'split', i: 0, axis: 'x' });
  expect(split.cells).toHaveLength(2);
  expect(editGrid(split, { type: 'merge', i: 0, j: 1 }).cells).toHaveLength(1);
  expect(() => buildGrid(5000)).toThrow();
});

it('Три строки с обводкой не касаются друг друга', async () => {
  const { layoutTitle } = await import('../public/editor-module/src/elements/collage-type.js');
  const rows = layoutTitle(
    { width: 700, ascent: 84, descent: 3, left: 0 },
    { size: 49, repeat: 3, spacing: 0, stroke: 1.6 },
    360,
  );
  expect(rows).toHaveLength(3);
  for (const [i, row] of rows.entries()) {
    if (i) expect(row.top - rows[i - 1].bottom).toBeGreaterThanOrEqual(2);
    expect(row.width).toBeLessThanOrEqual(360);
  }
});
it('Перестроение 9 → 4 → 9 возвращает обрезку, в заказ попадают только активные файлы', async () => {
  const { remapSlots, commitDraft } = await import('../public/editor-module/src/ui/collage-draft.js');
  const { buildGrid } = await import('../public/editor-module/src/elements/collage-layout.js');
  const { createCollage } = await import('../public/editor-module/src/elements/collage-presets.js');
  const draft = { element: createCollage('blank', area), reserve: [], assets: {} };
  remapSlots(draft, buildGrid(9));
  draft.element.slots.forEach((s, i) => {
    s.asset = 'a' + i;
    s.zoom = 1 + i / 4;
    draft.assets[s.asset] = assets.f;
  });
  const initial = structuredClone(draft.element.slots);
  remapSlots(draft, buildGrid(4));
  expect(Object.keys(commitDraft(draft).assets)).toHaveLength(4);
  remapSlots(draft, buildGrid(9));
  expect(draft.element.slots).toEqual(initial);
});

import {
  buildGrid,
  editGrid,
  styles,
  validateGrid,
  resolveCells,
} from '../public/editor-module/src/elements/collage-layout.js';
import { createCollage, makeBlock, convertPoster } from '../public/editor-module/src/elements/collage-presets.js';
import { remapSlots, commitDraft } from '../public/editor-module/src/ui/collage-draft.js';
import { origin, resizeLayer } from '../public/editor-module/src/ui/collage-scene.js';
import { moveCrop } from '../public/editor-module/src/elements/collage-render.js';

it('Не смещает снимок из девятой ячейки в пятую при частично заполненной сетке', () => {
  const d = { element: createCollage('blank', area), reserve: [], assets };
  remapSlots(d, buildGrid(9));
  d.element.slots[8].asset = 'f';
  const cells = structuredClone(d.element.composition.grid.cells);
  remapSlots(d, buildGrid(4));
  remapSlots(d, buildGrid(9));
  expect(d.element.slots[8].asset).toBe('f');
  expect(d.element.composition.grid.cells).toEqual(cells);
  expect(() => commitDraft(d)).toThrow();
});

it('Все схемы от 1 до 25 фото дают положительные рамки, включая узкие полосы', () => {
  for (let n = 1; n <= 25; n++)
    for (const kind of Object.keys(styles)) {
      const g = buildGrid(n, kind);
      expect(validateGrid(g)).toBe(true);
      expect(resolveCells(g, { x: 24, y: 24, w: 12, h: 12 }, 30).every((v) => v.w > 0 && v.h > 0)).toBe(true);
    }
  expect(() => editGrid(buildGrid(4), { type: 'merge', i: 0, j: 3 })).toThrow();
  expect(() => editGrid(buildGrid(4), { type: 'move', axis: 'x', at: 0.5, delta: 1 })).toThrow();
  const g = editGrid(buildGrid(4), { type: 'move', axis: 'x', at: 0.5, delta: 0.25 });
  expect(g.cells[0].w).toBe(0.75);
  expect(g.cells[1].w).toBe(0.25);
});

it('Редактирование подписи не сдвигает сетку на повёрнутом отражённом слое', () => {
  const e = createCollage('only-you', area);
  e.rotation = 34;
  e.flipY = true;
  const before = origin(e);
  e.composition.blocks.push({ ...makeBlock('caption', e.ink, 'Мама'), anchor: 'free', x: -13, y: 380 });
  resizeLayer(e, before);
  for (const key of ['x', 'y', 'k']) expect(origin(e)[key]).toBeCloseTo(before[key]);
});

it('DPI учитывает приближение, содержимое SVG не включает кнопки, фото не дублируется', () => {
  const e = createCollage('girlfriend', area);
  e.slots.forEach((s) => (s.asset = 'f'));
  const box = { w: 270, h: 160 },
    from = { x: 0.25, y: 0.75 },
    start = e.slots[0],
    dpi = photoTemplateDpi(e, assets);
  const slot = moveCrop(box, assets.f, start, 2, from, from);
  expect(slot.x).toBeCloseTo(0.25);
  e.slots[0] = slot;
  expect(Math.abs(photoTemplateDpi(e, assets) - dpi / 2)).toBeLessThan(1);
  const svg = photoTemplateMarkup(e, assets);
  expect(svg).not.toMatch(/data-cell|data-block|data-handle|photo-templates|blob:/);
  expect(svg.match(/data:image/g)).toHaveLength(1);
});

it('Преобразование старых постеров сохраняет кадры и оставляет исходник неизменным', () => {
  for (const layout of ['poster', 'strip']) {
    const e = createPhotoTemplate(layout, area);
    e.slots.forEach((s) => (s.asset = 'f'));
    const before = structuredClone(e);
    const copy = convertPoster(e, area);
    copy.slots[0].zoom = 2;
    expect(e).toEqual(before);
    expect(copy.slots.map((v) => v.asset)).toEqual(['f', 'f', 'f', 'f']);
    expect(copy.composition.blocks[0].text).toBe(e.word);
  }
});

it('Повреждённые или небезопасные параметры коллажа отклоняются при импорте', async () => {
  for (const mutate of [
    (e) => (e.composition.blocks[0].text = 'А\u0000Б'),
    (e) => (e.composition.blocks[0].font = 'external'),
    (e) => (e.composition.blocks[0].ink = 'url(#bad)'),
    (e) => (e.composition.blocks[0].metrics = { width: -3 }),
    (e) => e.composition.blocks.push(makeBlock('barcode', e.ink, 'КИРИЛЛИЦА')),
    (e) => (e.composition.grid.cells[0].x = -1),
    (e) => (e.composition.grid.cells[0].id = e.composition.grid.cells[1].id),
    (e) => (e.composition.rect.w = 0),
    (e) => (e.slots[0].turn = 4),
    (e) => (e.slots[0].asset = 'missing'),
    (e) => (e.slots[0].zoom = 12),
    (e) => e.slots.pop(),
  ]) {
    const e = createCollage('girlfriend', area);
    e.slots.forEach((s) => (s.asset = 'f'));
    mutate(e);
    await expect(reopen(e)).rejects.toThrow();
  }
});

it('Новое украшение размещается под перемещённой подписью, при выравнивании закреплённое остаётся на месте', async () => {
  const { bottomOffset, overlaps, arrangeBlocks } =
    await import('../public/editor-module/src/elements/collage-presets.js');
  const e = createCollage('only-you', area),
    c = e.composition;
  const caption = { ...makeBlock('caption', e.ink, 'Мама'), anchor: 'free', x: 180, y: 200, locked: true };
  const star = makeBlock('star', e.ink);
  c.blocks.push(caption);
  star.y = bottomOffset(c);
  c.blocks.push(star);
  expect(overlaps(c)).toBe(false);
  star.y = 0;
  expect(overlaps(c)).toBe(true);
  arrangeBlocks(c);
  expect(overlaps(c)).toBe(false);
  expect(caption.y).toBe(200);
});

import { gestures } from '../public/editor-module/src/ui/collage-gestures.js';

it('В сетке плюс открывает выбор файла для своего кадра, а фон выбирает ячейку', () => {
  const s = { element: createCollage('blank', area), tab: 1, index: 0 };
  const handlers = {},
    picked = [],
    selected = [];
  const stage = { addEventListener: (name, fn) => (handlers[name] = fn), setPointerCapture() {} };
  gestures(
    stage,
    { point: () => ({ x: 0, y: 0 }) },
    {
      s,
      show() {},
      pick: (i) => picked.push(i),
      selectCell: (i) => selected.push(i),
    },
  );
  const tap = (dataset, end = 'pointerup') => {
    const ev = { pointerId: 1, button: 0, preventDefault() {}, target: { closest: () => ({ dataset }) } };
    handlers.pointerdown(ev);
    handlers[end]({ ...ev, type: end });
  };
  tap({ cell: '1' });
  expect(s.index).toBe(1);
  tap({ addCell: '2' }, 'pointercancel');
  expect(picked).toEqual([]);
  tap({ addCell: '3' });
  expect(picked).toEqual([3]);
  expect(s.tab).toBe(1);
  s.mode = 'merge';
  tap({ addCell: '1' });
  expect(selected).toEqual([1]);
  expect(picked).toEqual([3]);
  s.mode = null;
  s.tab = 0;
  tap({ cell: '0' });
  expect(picked).toEqual([3, 0]);
});

it('ONLY YOU использует наклонные штрихи в редакторе и печати, другие полосы не меняются', async () => {
  const { collageContent } = await import('../public/editor-module/src/elements/collage-render.js');
  const e = createCollage('only-you', area);
  e.slots[0].asset = 'f';
  for (const svg of [collageContent(e, assets, { interactive: true }), photoTemplateMarkup(e, assets)]) {
    expect(svg).not.toContain('stroke-dasharray');
    expect(svg.match(/l[\d.]+ -[\d.]+h[\d.]+l-[\d.]+ [\d.]+Z/g)?.length).toBeGreaterThan(20);
  }
  const other = createCollage('blank', area);
  other.composition.blocks.push(makeBlock('line', other.ink));
  expect(photoTemplateMarkup(other, assets)).toContain('stroke-dasharray');
});

it('Плюсы в узкой сетке ONLY YOU не перекрывают соседние кнопки', async () => {
  const { addTargets } = await import('../public/editor-module/src/ui/collage-scene.js');
  const { boxes } = await import('../public/editor-module/src/elements/collage-render.js');
  const c = createCollage('only-you', area).composition;
  for (const kind of ['equal', 'shards', 'circle', 'wave']) {
    c.grid = buildGrid(25, kind);
    const targets = addTargets(c, boxes(c), 1.25);
    expect(targets).toHaveLength(25);
    for (const [i, a] of targets.entries()) {
      expect(a.scale).toBeGreaterThan(0);
      for (const b of targets.slice(0, i)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(22 * (a.scale + b.scale));
      }
    }
  }
});
