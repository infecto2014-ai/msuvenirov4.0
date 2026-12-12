import { esc, clamp, uid } from '../core/util.js';
import { printCodeMarkup } from './print-codes.js';
import { resolveCells } from './collage-layout.js';
import { frameOf, blockBox } from './collage-presets.js';
import { weight } from './collage-type.js';

export function boxes(c) {
  const p = c.padding;
  return resolveCells(c.grid, { x: p, y: p, w: c.rect.w - 2 * p, h: c.rect.h - 2 * p }, c.gap);
}

// Размер видимого фрагмента в пикселях повернутого оригинала.
export function crop(box, asset, s) {
  const W = s.turn % 2 ? asset.h : asset.w,
    H = s.turn % 2 ? asset.w : asset.h;
  const scale = Math.max(box.w / W, box.h / H) * s.zoom;
  const w = box.w / scale,
    h = box.h / scale;
  return { x: (W - w) * s.x, y: (H - h) * s.y, w, h, W, H, scale };
}
export function moveCrop(box, asset, start, zoom, from, to) {
  zoom = clamp(zoom, 1, 8);
  const a = crop(box, asset, start),
    b = crop(box, asset, { ...start, zoom });
  const axis = (v, span) => (span < 1e-6 ? 0.5 : clamp(v / span, 0, 1));
  return {
    ...start,
    zoom,
    x: axis(a.x + from.x * a.w - to.x * b.w, b.W - b.w),
    y: axis(a.y + from.y * a.h - to.y * b.h, b.H - b.h),
  };
}

export function collageDpi(e, assets) {
  const c = e.composition,
    factor = frameOf(c).w / e.w;
  const values = boxes(c).map((b, i) => {
    const slot = e.slots[i],
      asset = assets[slot.asset];
    return asset ? (25.4 * factor) / crop(b, asset, slot).scale : Infinity;
  });
  const min = Math.min(...values);
  return isFinite(min) ? Math.round(min) : 0;
}
const silhouettes = {
  heart: 'M50 99C42 88 1 61 1 30C1 0 34 -9 50 15C66 -9 99 0 99 30C99 61 58 88 50 99Z',
  star: 'M50 0L64 34L100 37L72 61L81 98L50 78L19 98L28 61L0 37L36 34Z',
};
export function maskMarkup(b, kind, radius = 0) {
  if (b.path) return `<path d="${b.path}"/>`;
  if (Object.hasOwn(silhouettes, kind))
    return `<path d="${silhouettes[kind]}" transform="translate(${b.x} ${b.y}) scale(${b.w / 100} ${b.h / 100})"/>`;
  return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${Math.min(radius, b.w / 2, b.h / 2)}"/>`;
}

// Полоса ONLY YOU. Векторные штрихи наклонены как «/» и не зависят от шрифта.
const slashes = Array.from({ length: 45 }, (_, i) => `M${i * 8} 11l5 -11h3l-5 11Z`).join('');

function blockMarkup(b, box, preset) {
  const { w, h, rows } = box;
  if (rows)
    return rows
      .map((r, i) => {
        const outline = i > 0 || b.outline;
        return `<text x="${r.dx}" y="${r.baseline}" font-family="${esc(b.font)}" font-weight="${weight(b.font)}" font-size="${r.size}" letter-spacing="${(b.tracking * r.size) / 100}" fill="${outline ? 'none' : b.ink}" stroke="${outline ? b.ink : 'none'}" stroke-linejoin="round" stroke-width="${b.stroke}">${esc(b.text)}</text>`;
      })
      .join('');
  if (b.kind === 'line' && preset === 'only-you')
    return `<path d="${slashes}" fill="${b.ink}" transform="scale(${w / 360} ${h / 11})"/>`;
  if (b.kind === 'line')
    return `<path d="M2 ${h / 2} H${w - 2}" stroke-width="${h * 0.8}" stroke="${b.ink}" stroke-dasharray="${w / 165} ${w / 100}"/>`;
  if (b.kind === 'barcode' || b.kind === 'qr') return printCodeMarkup(b.kind, b.text, 0, 0, w, h);
  return `<g fill="${b.ink}">${maskMarkup({ x: 0, y: 0, w, h }, b.kind)}</g>`;
}

// Сцена в координатах сетки. Выделение и кнопки создаёт только контроллер редактора.
export function collageContent(e, assets, { example, interactive = false } = {}) {
  const c = e.composition,
    key = uid('collage'),
    sources = new Map();
  let svg = `<defs><filter id="${key}-bw" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter></defs>`;
  if (c.background !== 'none') svg += `<rect width="${c.rect.w}" height="${c.rect.h}" fill="${c.background}"/>`;
  boxes(c).forEach((box, i) => {
    const s = e.slots[i],
      asset = assets[s.asset] || example?.(e, i);
    const id = key + '-' + i,
      shape = maskMarkup(box, c.grid.kind, c.radius);
    svg += `<defs><clipPath id="${id}">${shape}</clipPath></defs><g clip-path="url(#${id})"${interactive ? ' data-cell="' + i + '"' : ''}>`;
    if (asset) {
      const src = s.asset || asset.src;
      if (!sources.has(src)) {
        const ref = key + '-img-' + i;
        sources.set(src, ref);
        svg += `<defs><image id="${ref}" width="${asset.w}" height="${asset.h}" href="${esc(asset.src)}"/></defs>`;
      }
      const a = crop(box, asset, s);
      svg += `<g transform="translate(${box.x} ${box.y}) scale(${a.scale}) translate(${a.W / 2 - a.x} ${a.H / 2 - a.y}) scale(${s.mirror ? -1 : 1} 1) rotate(${90 * s.turn}) translate(${-asset.w / 2} ${-asset.h / 2})"><use href="#${sources.get(src)}"${s.mono ? ' filter="url(#' + key + '-bw)"' : ''}/></g>`;
    } else if (interactive) svg += `<g data-empty="" fill="${i % 2 ? '#dedfd9' : '#e9eae5'}">${shape}</g>`;
    svg += '</g>';
  });
  for (const [i, b] of c.blocks.entries()) {
    if (b.hidden) continue;
    const box = blockBox(b, c.rect);
    svg += `<g transform="translate(${box.x} ${box.y})"${interactive ? ' data-block="' + i + '"' : ''}>${blockMarkup(b, box, c.preset)}${interactive ? '<rect width="' + box.w + '" height="' + box.h + '" fill="transparent"/>' : ''}</g>`;
  }
  return svg;
}

export function collageMarkup(e, assets, example) {
  const box = frameOf(e.composition);
  return `<g transform="translate(${-e.w / 2} ${-e.h / 2}) scale(${e.w / box.w}) translate(${-box.x} ${-box.y})">${collageContent(e, assets, { example })}</g>`;
}
