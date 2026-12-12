import { ensureFont, FONTS } from '../fonts/fonts.js';

export const families = [
  'Oswald',
  'Russo One',
  'Unbounded',
  'Roboto Condensed',
  'Rubik Mono One',
  'Geologica',
  'Play',
  'Montserrat',
  'Golos Text',
  'Manrope',
  'Marmelad',
  'Playfair Display',
  'Literata',
  'Caveat',
  'Marck Script',
  'Shantell Sans',
];
export const weight = (font) => {
  const f = FONTS.find((item) => item.family === font);
  return f?.bold || f?.variable ? 700 : 400;
};

// Измеряем на одном кегле. Результат входит в проект, включая выносы за начало строки.
let ctx;
export function measureTitle(text, style) {
  ctx ||= document.createElement('canvas').getContext('2d');
  ctx.font = weight(style.font) + ' 100px "' + style.font + '"';
  const m = ctx.measureText(text || 'М');
  return {
    width: Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight),
    left: m.actualBoundingBoxLeft,
    ascent: Math.max(1, m.actualBoundingBoxAscent),
    descent: Math.max(0, m.actualBoundingBoxDescent),
  };
}
export async function prepareType(block) {
  const { font, text } = block;
  if (!font) return;
  const result = await ensureFont(font, (text || '') + 'АаAa', weight(font));
  if (!result?.length) throw Error('Шрифт не загрузился. Повторите выбор или выберите другой.');
  if (font === block.font && text === block.text) block.metrics = measureTitle(text, block);
}

export function layoutTitle(metrics, style, limit) {
  const { width, ascent, descent, left } = metrics;
  const tracking = (style.tracking || 0) * Math.max(0, Array.from(style.text || '').length - 1);
  const k = Math.min(style.size / 100, (limit - style.stroke) / (width + tracking));
  const h = (ascent + descent) * k + style.stroke;
  const gap = Math.max(2, 0.08 * h) + style.spacing;
  return Array.from({ length: style.repeat }, (_, i) => {
    const top = i * (h + gap);
    return {
      top,
      bottom: top + h,
      baseline: top + ascent * k + style.stroke / 2,
      width: (width + tracking) * k + style.stroke,
      dx: left * k + style.stroke / 2,
      size: 100 * k,
    };
  });
}
