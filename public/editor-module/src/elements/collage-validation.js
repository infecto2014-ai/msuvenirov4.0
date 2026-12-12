import { validateGrid } from './collage-layout.js';
import { families } from './collage-type.js';
import { names, presets, frameOf } from './collage-presets.js';
import { printCodeError } from './print-codes.js';

const between = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export function validBlock(b) {
  if (
    !b ||
    typeof b.kind !== 'string' ||
    !Object.hasOwn(names, b.kind) ||
    typeof b.id !== 'string' ||
    !/^b[a-z0-9]{1,16}$/.test(b.id) ||
    !['above', 'below', 'free'].includes(b.anchor) ||
    !between(b.x, -2000, 2000) ||
    !between(b.y, -2000, 2000) ||
    !between(b.size, 1, 1000) ||
    !color(b.ink) ||
    typeof b.locked !== 'boolean' ||
    typeof b.text !== 'string' ||
    b.hidden != null ||
    (b.home != null && !between(b.home, 0, 1800))
  )
    return false;
  if (['title', 'caption', 'date'].includes(b.kind)) {
    const m = b.metrics;
    return (
      !/[\u0000-\u001f\ufffe\uffff]/.test(b.text) &&
      families.includes(b.font) &&
      b.text.trim().length > 0 &&
      b.text.length <= 80 &&
      (!b.series || (typeof b.series === 'string' && /^b[a-z0-9]{1,16}$/.test(b.series))) &&
      [1, 2, 3].includes(b.repeat) &&
      (b.repeat === 1 || b.stroke > 0) &&
      between(b.tracking, 0, 32) &&
      between(b.spacing, 0, 80) &&
      between(b.stroke, 0, 6) &&
      typeof b.outline === 'boolean' &&
      (!b.outline || b.stroke > 0) &&
      ['left', 'right', 'center'].includes(b.align) &&
      (!m ||
        (between(m.width, 1, 20000) &&
          between(m.left, -500, 500) &&
          between(m.ascent, 1, 500) &&
          between(m.descent, 0, 500)))
    );
  }
  if (b.font != null) return false;
  return b.kind === 'qr' || b.kind === 'barcode' ? !printCodeError(b.kind, b.text) : b.text === '';
}

export function validCollage(e, assets) {
  const c = e.composition;
  if (
    !c ||
    c.version !== 1 ||
    typeof c.preset !== 'string' ||
    !Object.hasOwn(presets, c.preset) ||
    !validateGrid(c.grid) ||
    !Array.isArray(e.slots) ||
    e.slots.length !== c.grid.cells.length ||
    c.rect?.x !== 0 ||
    c.rect.y !== 0 ||
    ![c.rect.w, c.rect.h].every((n) => between(n, 60, 1200)) ||
    !between(c.padding, 0, 24) ||
    !between(c.gap, 0, 30) ||
    !between(c.radius, 0, 80) ||
    !(c.background === 'none' || color(c.background)) ||
    !color(e.ink) ||
    typeof e.mono !== 'boolean' ||
    !Array.isArray(c.blocks) ||
    c.blocks.length > 32 ||
    !c.blocks.every(validBlock) ||
    new Set(c.blocks.map((b) => b.id)).size !== c.blocks.length ||
    e.w <= 0 ||
    e.h <= 0 ||
    [e.word, e.caption, e.date].some((s) => typeof s !== 'string' || s.length > 80)
  )
    return false;
  const frame = frameOf(c);
  if (Math.abs((e.w * frame.h) / frame.w - e.h) > 0.01) return false;
  return e.slots.every(
    (s) =>
      s &&
      typeof s.asset === 'string' &&
      Object.hasOwn(assets, s.asset) &&
      between(s.x, 0, 1) &&
      between(s.y, 0, 1) &&
      between(s.zoom, 1, 8) &&
      [0, 1, 2, 3].includes(s.turn) &&
      typeof s.mono === 'boolean' &&
      typeof s.mirror === 'boolean',
  );
}
