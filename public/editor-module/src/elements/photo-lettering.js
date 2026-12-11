import { photoGlyphs } from '../fonts/photo-glyphs.js';

// Все размеры, включая толщину обводки, заданы в единицах шрифта (1000/em).
export const OUTLINE_WIDTHS = [0, 10, 20, 32];

export function letterScene(word, outlineWidth = 0) {
  const boxes = [], hyphens = [];
  const pad = outlineWidth / 2;
  let cursor = 0, left = 0, right = 0, top = -761, bottom = 0;
  for (const ch of String(word ?? '').normalize('NFC').toUpperCase()) {
    const glyph = photoGlyphs[ch];
    if (!glyph) continue;
    const [advance, bearing, y, w, h, path] = glyph;
    if (path) {
      const x = cursor + bearing;
      (ch === '-' ? hyphens : boxes).push({ ch, x, y, w, h, path });
      left = Math.min(left, x - pad);
      right = Math.max(right, x + w + pad);
      top = Math.min(top, y - pad);
      bottom = Math.max(bottom, y + h + pad);
    }
    cursor += advance;
  }
  for (const box of [...boxes, ...hyphens]) {
    box.x -= left;
    box.y -= top;
    box.transform = 'translate(' + box.x + ' ' + box.y + ')';
  }
  return { w: Math.max(1, cursor, right) - left, h: bottom - top, boxes, hyphens };
}
