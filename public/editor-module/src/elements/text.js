// Надписи. Размер шрифта хранится в миллиметрах (высота кегля),
// габариты (tbox) измеряются в браузере после отрисовки.
// Эффекты: дуга (curve) — текст по окружности, жёсткая тень (shadow) без размытия.

import { uid, esc, round, SVGNS } from '../core/util.js';
import { DEFAULT_FONT, fontStack, ensureFont } from '../fonts/fonts.js';

export const PT_MM = 0.3528; // 1 пт в мм

export const DEFAULT_TEXT = { text:'Ваш текст', size:18, weight:400 };

/** Тень с безопасными значениями или null */
function normShadow(s) {
  if (!s) return null;
  return { dx: +s.dx || 0, dy: +s.dy || 0, color: s.color || '#16141b', opacity: s.opacity == null ? 1 : +s.opacity, blur: 0 };
}

/** Тень и обводка, умноженные на k (смена кегля) */
function scaleFx(p, k) {
  const out = {};
  if (p.strokeWidth != null) out.strokeWidth = round(p.strokeWidth * k, 2);
  const s = normShadow(p.shadow);
  if (s) out.shadow = { ...s, dx: round(s.dx * k, 2), dy: round(s.dy * k, 2) };
  return out;
}

/** Поля стиля под заданный кегль (мм): обводка и тень масштабируются пропорционально */
export function textStyleProps(style, size) {
  const p = style.props || style;
  const k = size && p.size ? size / p.size : 1;
  return { ...p, shadow: p.shadow ? normShadow(p.shadow) : null, ...scaleFx(p, k), size: size || p.size };
}

const STYLE_KEYS = ['font', 'italic', 'align', 'spacing', 'lineHeight', 'fill', 'stroke', 'strokeWidth', 'curve', 'shadow'];

/** preset: { text, size, weight } и необязательно любые поля из STYLE_KEYS */
export function createText(area, preset = DEFAULT_TEXT) {
  // кегль пресета рассчитан на грудь футболки (300 мм); на визитке — пропорционально мельче
  const k = Math.min(1, Math.min(area.w, area.h * 1.5) / 300);
  const e = {
    id: uid(),
    type: 'text',
    text: preset.text ?? 'Текст',
    font: DEFAULT_FONT,
    size: round(Math.max(1.5, (preset.size || 24) * k), 1),
    weight: preset.weight || 400,
    italic: false,
    align: 'center',
    spacing: 0, // межбуквенный, доля кегля (em)
    lineHeight: 1.2,
    fill: '#16141b',
    stroke: '#ffffff',
    strokeWidth: 0,
    curve: 0, // −100..100: >0 — аркой, <0 — улыбкой, ±100 — полный круг
    shadow: null, // { dx, dy, color, opacity } мм, без размытия
    lineW: 0, // ширина прямой строки (мм) — для радиуса дуги
    x: area.w / 2,
    y: area.h / 2,
    w: 10,
    h: 10,
    rotation: 0,
    opacity: 1,
    tbox: null,
  };
  for (const key of STYLE_KEYS) if (preset[key] !== undefined) e[key] = preset[key];
  e.shadow = normShadow(e.shadow);
  Object.assign(e, scaleFx(e, k));
  return e;
}

const ANCHOR = { left: 'start', center: 'middle', right: 'end' };

/** Кривизна в рабочем диапазоне; почти ноль — прямой текст */
const curveOf = (e) => {
  const c = Math.max(-100, Math.min(100, +e.curve || 0));
  return Math.abs(c) < 0.5 ? 0 : c;
};

/** Ширина прямой строки: измеренная, иначе грубая оценка */
function lineWidth(e, str) {
  const m = (e.tbox && e.tbox.lineW) || e.lineW;
  if (m > 0) return m;
  return Math.max(1, str.length * e.size * (0.56 + (e.spacing || 0)));
}

/**
 * Окружность для textPath: два оборота из дуг A, середина пути — верхняя точка
 * (арка, по часовой) или нижняя (улыбка, против часовой). Два оборота —
 * запас, чтобы надпись чуть длиннее окружности не обрезалась при |curve| = 100.
 */
function circlePath(R, arch) {
  const r = round(R, 3);
  const s = arch ? -r : r; // старт: верх для арки, низ для улыбки
  const sw = arch ? 1 : 0;
  const arc = (y) => `A${r},${r} 0 0 ${sw} 0,${round(y, 3)}`;
  return `M0,${s}${arc(-s)}${arc(s)}${arc(-s)}${arc(s)}`;
}

/** Один слой надписи (основной или тень) */
function textLayer(e, { fill, stroke, curve, lines, pathId }) {
  const lh = e.size * (e.lineHeight || 1.2);
  const st = e.strokeWidth > 0 ? ` stroke="${stroke}" stroke-width="${round(e.strokeWidth, 2)}" stroke-linejoin="round" paint-order="stroke"` : '';
  const anchor = curve ? 'middle' : ANCHOR[e.align] || 'middle';
  const body = curve
    ? `<textPath href="#${pathId}" startOffset="50%" text-anchor="middle">${esc(lines.join(' ')) || ' '}</textPath>`
    : lines.map((l, i) => `<tspan x="0" ${i ? `dy="${round(lh, 3)}"` : 'y="0"'}>${esc(l) || ' '}</tspan>`).join('');
  return (
    `<text font-family="${esc(fontStack(e.font))}" font-size="${round(e.size, 3)}" font-weight="${e.weight || 400}"` +
    `${e.italic ? ' font-style="italic"' : ''} letter-spacing="${round((e.spacing || 0) * e.size, 3)}" text-anchor="${anchor}"` +
    ` fill="${fill}"${st} xml:space="preserve">${body}</text>`
  );
}

/** Разметка надписи: одна группа <g>, центр габаритов — в (0,0), если tbox измерен */
export function textMarkup(e) {
  const lines = String(e.text || ' ').split('\n');
  const curve = curveOf(e);
  const tb = e.tbox;
  const shift = tb ? ` transform="scale(${e.stretchX || 1} 1) translate(${round(-tb.x - tb.w / 2, 3)} ${round(-tb.y - tb.h / 2, 3)})"` : '';
  const pathId = 'kzc-' + e.id;
  let defs = '';
  if (curve) {
    const R = lineWidth(e, lines.join(' ')) / ((2 * Math.PI * Math.abs(curve)) / 100);
    defs = `<defs><path id="${pathId}" d="${circlePath(R, curve > 0)}"/></defs>`;
  }
  const opt = { curve, lines, pathId };
  const sh = normShadow(e.shadow);
  const shadow = sh
    ? `<g transform="translate(${round(sh.dx, 3)} ${round(sh.dy, 3)})"${sh.opacity < 1 ? ` opacity="${round(sh.opacity, 3)}"` : ''}>` +
      textLayer(e, { ...opt, fill: sh.color, stroke: sh.color }) + '</g>'
    : '';
  return `<g${shift}>${defs}${shadow}${textLayer(e, { ...opt, fill: e.fill, stroke: e.stroke })}</g>`;
}

let probe;

function getProbe() {
  if (!probe) {
    probe = document.createElementNS(SVGNS, 'svg');
    probe.setAttribute('style', 'position:absolute;left:-9999px;top:0;width:10px;height:10px;visibility:hidden');
    document.body.append(probe);
  }
  return probe;
}

/**
 * Измерить габариты надписи (вместе с тенью и обводкой) и ширину прямой
 * строки lineW — из неё считается радиус дуги. Ждёт загрузку шрифта.
 */
export async function measureText(e) {
  await ensureFont(e.font, e.text, e.weight);
  const p = getProbe();
  // 1) прямая строка: склеенные строки, как их кладёт дуга
  const flat = { ...e, text: String(e.text || ' ').replace(/\n/g, ' '), curve: 0, shadow: null, tbox: null };
  p.innerHTML = textMarkup(flat);
  const t0 = p.querySelector('text');
  let lineW = 0;
  try {
    lineW = t0.getComputedTextLength();
  } catch {
    lineW = t0.getBBox().width;
  }
  lineW = Math.max(lineW, 0.5);
  // 2) сама надпись с найденным радиусом
  p.innerHTML = textMarkup({ ...e, lineW, tbox: null, shadow: null });
  const b = p.querySelector('text').getBBox();
  // контур надписи выходит за габариты глифов
  const pad = e.strokeWidth > 0 ? e.strokeWidth / 2 : 0;
  let x = b.x - pad, y = b.y - pad, x2 = b.x + b.width + pad, y2 = b.y + b.height + pad;
  const sh = normShadow(e.shadow);
  if (sh) {
    x = Math.min(x, x + sh.dx);
    y = Math.min(y, y + sh.dy);
    x2 = Math.max(x2, x2 + sh.dx);
    y2 = Math.max(y2, y2 + sh.dy);
  }
  p.innerHTML = '';
  return { x, y, w: Math.max(x2 - x, 0.5), h: Math.max(y2 - y, 0.5), lineW: round(lineW, 3) };
}
