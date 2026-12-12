import { uid } from '../core/util.js';
import { buildGrid } from './collage-layout.js';
import { layoutTitle } from './collage-type.js';

export const presets = {
  'only-you': ['ONLY YOU', 1, 'equal', 124],
  'best-dad': ['BEST DAD', 3, 'left', 274],
  girlfriend: ['GIRLFRIEND', 4, 'right', 286],
  boyfriend: ['BOYFRIEND', 4, 'left', 286],
  blank: ['', 4, 'equal', 360],
};
export const names = {
  title: 'Заголовок',
  caption: 'Подпись',
  date: 'Дата',
  line: 'Полоса',
  heart: 'Сердце',
  star: 'Звезда',
  barcode: 'Штрихкод',
  qr: 'QR-код',
};
export const emptySlot = () => ({ asset: null, x: 0.5, y: 0.5, zoom: 1, turn: 0, mirror: false, mono: false });

export function makeBlock(kind, ink, text = '') {
  const title = kind === 'title',
    date = kind === 'date';
  const b = {
    id: uid('b'),
    kind,
    ink,
    text,
    x: 180,
    y: 0,
    anchor: title ? 'above' : 'below',
    locked: false,
    size: { title: 74, line: 360, qr: 82, barcode: 180, star: 38, heart: 38 }[kind] || 21,
  };
  if (['caption', 'date', 'title'].includes(kind))
    Object.assign(b, {
      font: title ? 'Oswald' : 'Montserrat',
      repeat: title ? 3 : 1,
      stroke: title ? 1.1 : 0,
      tracking: 0,
      spacing: 0,
      align: title ? 'center' : date ? 'right' : 'left',
      outline: false,
    });
  return b;
}

export function blockBox(b, rect) {
  const { w, h } = rect;
  const rows = b.font
    ? layoutTitle(b.metrics || { width: Math.max(1, b.text.length) * 61, ascent: 81, descent: 5, left: 0 }, b, w)
    : null;
  const width = rows ? rows[0].width : b.size;
  const height = rows ? rows.at(-1).bottom : b.size * (b.kind === 'line' ? 0.032 : b.kind === 'barcode' ? 0.23 : 1);
  const cx =
    b.anchor === 'free' ? b.x : b.align === 'left' ? width / 2 : b.align === 'right' ? w - width / 2 : w / 2;
  const cy = b.anchor === 'above' ? -height / 2 - 10 : b.anchor === 'below' ? h + height / 2 + 10 + b.y : b.y;
  return { x: cx - width / 2, y: cy - height / 2, w: width, h: height, cx, cy, rows };
}

export function frameOf(c) {
  const { rect, blocks } = c;
  let x = 0,
    y = 0,
    right = rect.w,
    bottom = rect.h;
  for (const block of blocks) {
    const box = blockBox(block, rect);
    x = Math.min(x, box.x);
    y = Math.min(y, box.y);
    right = Math.max(right, box.x + box.w);
    bottom = Math.max(bottom, box.y + box.h);
  }
  return { x, y, w: right - x, h: bottom - y };
}

export function createCollage(preset, area, ink = '#101010') {
  const [word, n, kind, h] = presets[preset];
  const blocks = word ? [makeBlock('title', ink, word)] : [];
  if (preset === 'only-you') blocks.push(makeBlock('line', ink));
  const composition = {
    version: 1,
    preset,
    rect: { x: 0, y: 0, w: 360, h },
    grid: buildGrid(n, kind),
    gap: 4,
    padding: 0,
    radius: 0,
    background: 'none',
    blocks,
  };
  const frame = frameOf(composition);
  const scale = Math.min(280 / frame.w, (area.w * 0.88) / frame.w, (area.h * 0.94) / frame.h);
  const mono = ['girlfriend', 'boyfriend'].includes(preset);
  return {
    type: 'photoPrint',
    layout: 'collage',
    id: uid(),
    word,
    caption: '',
    date: '',
    ink,
    mono,
    x: area.w / 2,
    y: area.h / 2,
    w: frame.w * scale,
    h: frame.h * scale,
    rotation: 0,
    opacity: 1,
    slots: Array.from({ length: n }, () => ({ ...emptySlot(), mono })),
    composition,
  };
}

// Старая работа преобразуется только по явной команде. Исходный слой остаётся до «Готово».
export function convertPoster(old, area) {
  const base = createCollage('blank', area, old.ink);
  const c = base.composition;
  c.grid = buildGrid(4, old.layout === 'strip' ? 'columns' : 'right');
  c.rect.h = old.layout === 'strip' ? 142 : 287;
  const title = makeBlock('title', old.ink, old.word);
  title.font = old.typeface || (old.layout === 'strip' ? 'Playfair Display' : 'Oswald');
  if (old.layout === 'strip') title.repeat = 1;
  c.blocks.push(title);
  for (const key of ['caption', 'date'])
    if (old[key]) {
      const b = makeBlock(key, old.ink, old[key]);
      b.font = old.captionFont || 'Montserrat';
      c.blocks.push(b);
    }
  if (old.codeKind && old.codeKind !== 'none') {
    const b = makeBlock(old.codeKind, old.ink, old.codeValue);
    b.y = 42;
    c.blocks.push(b);
  }
  const slots = old.slots.map((s) => ({ ...emptySlot(), ...s, mono: old.mono }));
  return { ...base, ...old, layout: 'collage', composition: c, slots };
}

// Проверяем пересечение рамок надписей и декора. Размещение на самой
// фотографии допустимо. Перемещённый вручную блок сам не переставляем.
export function overlaps(c) {
  const boxes = c.blocks.map((b) => blockBox(b, c.rect));
  return boxes.some((a, i) =>
    boxes
      .slice(0, i)
      .some(
        (b) =>
          Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 &&
          Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01,
      ),
  );
}

export function bottomOffset(c, skip) {
  return Math.max(
    0,
    ...c.blocks
      .filter((b) => b !== skip)
      .map((b) => {
        const box = blockBox(b, c.rect);
        return box.y + box.h - c.rect.h;
      }),
  );
}

export function arrangeBlocks(c) {
  // Сохранить порядок наложения и положение закреплённых деталей.
  const fixed = c.blocks.filter((b) => b.locked);
  const title = c.blocks.find((b) => b.kind === 'title' && !b.locked);
  if (title && fixed.every((b) => blockBox(b, c.rect).y >= 0)) {
    Object.assign(title, { anchor: 'above', y: 0 });
    fixed.push(title);
  }
  for (const b of c.blocks.filter((b) => !fixed.includes(b))) {
    const y = bottomOffset({ ...c, blocks: fixed });
    if (y > 1800) throw Error('Недостаточно места. Уменьшите элементы или уберите лишние.');
    Object.assign(b, { anchor: 'below', y });
    fixed.push(b);
  }
}
