import { SVGNS, uid } from '../core/util.js';
import { transformOf } from '../elements/index.js';
import { frameOf, blockBox } from '../elements/collage-presets.js';
import { boxes, maskMarkup, collageContent } from '../elements/collage-render.js';
import { shaped } from '../elements/collage-layout.js';

export const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// Фиксированная точка отсчёта — центр сетки. Расширение границ за счёт
// надписей меняет рамку итогового слоя, оставляя фотографии на месте.
function offset(e, frame, k) {
  const { x, y } = center(frame),
    a = ((e.rotation || 0) * Math.PI) / 180;
  const dx = x * k * (e.flipX ? -1 : 1),
    dy = y * k * (e.flipY ? -1 : 1);
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dy * Math.cos(a) + dx * Math.sin(a) };
}
export function origin(e) {
  const f = frameOf(e.composition),
    k = e.w / f.w,
    d = offset(e, f, k);
  return { x: e.x - d.x, y: e.y - d.y, k };
}
export function resizeLayer(e, base) {
  const f = frameOf(e.composition),
    d = offset(e, f, base.k);
  Object.assign(e, { x: base.x + d.x, y: base.y + d.y, w: f.w * base.k, h: f.h * base.k });
  return f;
}
export function fitLayer(e, area) {
  const f = frameOf(e.composition),
    a = ((e.rotation || 0) * Math.PI) / 180;
  const w = Math.abs(f.w * Math.cos(a)) + Math.abs(f.h * Math.sin(a));
  const h = Math.abs(f.h * Math.cos(a)) + Math.abs(f.w * Math.sin(a));
  const k = Math.min((area.w * 0.88) / w, (area.h * 0.94) / h, 280 / w);
  Object.assign(e, {
    x: area.w / 2,
    y: area.bottomInset == null ? area.h / 2 : Math.max((h * k) / 2, area.h - area.bottomInset - (h * k) / 2),
    w: f.w * k,
    h: f.h * k,
  });
  return origin(e);
}

// У секторов точки контура сосредоточены у внешнего края. Сдвигаем
// кнопки внутрь фигуры и ограничиваем их размер расстоянием до соседей.
export function addTargets(c, cells, pixel) {
  const radial = c.grid.kind === 'circle' || c.grid.kind === 'shards';
  const mid = center(c.rect);
  const points = cells.map((b) => {
    if (radial) return { x: mid.x + (b.cx - mid.x) * 0.72, y: mid.y + (b.cy - mid.y) * 0.72 };
    return b.cx == null ? center(b) : { x: b.cx, y: b.cy };
  });
  return points.map(({ x, y }, i) => {
    const nearest = Math.min(...points.map((p, j) => (i === j ? Infinity : Math.hypot(x - p.x, y - p.y))));
    return { x, y, scale: Math.min(pixel, Math.min(cells[i].w, cells[i].h, nearest) / 49) };
  });
}

function controls(state, pixel, lines) {
  const { element: e, tab, index, block } = state,
    c = e.composition,
    r = c.rect,
    cells = boxes(c);
  let html = '<g pointer-events="none">';
  // В узких ячейках зона захвата разделителя может доходить до центра.
  // Плюсы рисуем поверх неё, чтобы они оставались доступны касанием.
  const targets = e.slots.some((slot) => !slot.asset) ? addTargets(c, cells, pixel) : [];
  let addButtons = '';
  const stroke = 'stroke="#111" stroke-width="' + 2 * pixel + '" fill="none"';
  const handle = (
    x,
    y,
    type,
    attr = '',
  ) => `<g pointer-events="all" data-handle="${type}" ${attr} transform="translate(${x} ${y}) scale(${pixel})">
    <circle r="16" fill="transparent"/><circle r="7" fill="#c6ff00" stroke="#111" stroke-width="2"/></g>`;
  for (const [i, b] of cells.entries()) {
    if (!e.slots[i].asset) {
      const { x, y, scale: p } = targets[i];
      addButtons += `<g data-add-cell="${i}" pointer-events="all" transform="translate(${x} ${y}) scale(${p})"><circle r="22" fill="transparent"/><circle r="20" fill="white"/><path d="M-8 0H8M0 -8V8" stroke="#111" stroke-width="2.5" stroke-linecap="round"/></g>`;
    }
    if (i === index && (tab === 0 || tab === 1)) {
      const shape = maskMarkup(b, c.grid.kind, c.radius);
      html +=
        '<g ' +
        stroke +
        '>' +
        shape +
        '</g><g stroke="#c6ff00" stroke-width="' +
        pixel +
        '" fill="none">' +
        shape +
        '</g>';
    }
  }
  if (tab === 1) {
    html += `<rect width="${r.w}" height="${r.h}" ${stroke}/>`;
    if (!shaped(c.grid)) {
      const cell = c.grid.cells[index],
        p = c.padding;
      for (const axis of ['x', 'y']) {
        const size = axis === 'x' ? 'w' : 'h';
        for (const at of [cell[axis], cell[axis] + cell[size]]) {
          if (at < 0.00001 || at > 0.99999) continue;
          const x = p + (r.w - 2 * p) * (axis === 'x' ? at : cell.x + cell.w / 2);
          const y = p + (r.h - 2 * p) * (axis === 'y' ? at : cell.y + cell.h / 2);
          html += handle(x, y, axis, 'data-at="' + at + '"');
        }
      }
    }
    html += handle(r.w, r.h / 2, 'w') + handle(r.w / 2, r.h, 'h') + handle(r.w, r.h, 'wh');
  }
  if (tab >= 2 && c.blocks[block]) {
    const b = blockBox(c.blocks[block], r),
      m = 5 * pixel;
    html += `<rect x="${b.x - m}" y="${b.y - m}" width="${b.w + 2 * m}" height="${b.h + 2 * m}" rx="${m}" stroke="#78a200" stroke-width="${pixel * 2}" fill="none"/>`;
    if (!c.blocks[block].locked) html += handle(b.x + b.w + m, b.y + b.h + m, 'size');
  }
  if (lines?.x) html += `<path d="M${r.w / 2} -2000v4000" stroke="#83af00" stroke-width="${pixel}"/>`;
  if (lines?.y) html += `<path d="M-2000 ${r.h / 2}h4000" stroke="#83af00" stroke-width="${pixel}"/>`;
  return html + addButtons + '</g>';
}

export function createScene(app, stage, existing) {
  const side = app.store.side(),
    svg = app.canvas.svg.cloneNode(true);
  svg.removeAttribute('class');
  svg.removeAttribute('style');
  svg.setAttribute('aria-label', 'Макет коллажа на изделии');
  svg.querySelectorAll('.kz-guide,.kz-guides,.kz-overlay').forEach((n) => n.remove());
  // Изолировать локальные ссылки SVG от основной сцены.
  const key = uid('temp');
  for (const n of svg.querySelectorAll('*')) {
    if (n.id) n.id = key + n.id;
    for (const a of n.attributes) {
      if (a.value.startsWith('url(#')) a.value = 'url(#' + key + a.value.slice(5);
      if (a.localName === 'href' && a.value.startsWith('#')) a.value = '#' + key + a.value.slice(1);
    }
  }
  const area = [...svg.querySelectorAll('.kz-area')].find((a) => a.dataset.area === app.store.area().id);
  const old = existing && [...area.querySelectorAll('.kz-el')].find((n) => n.dataset.id === existing.id);
  const space = document.createElementNS(SVGNS, 'g');
  const parent = area.lastElementChild.lastElementChild;
  const next = old?.nextElementSibling;
  old?.remove();
  stage.append(svg);
  function paint(state, assets, freeze, lines) {
    const { element: e, base, preview, zoom } = state;
    const frame = resizeLayer(e, base);
    // В рабочем режиме доступны даже выступающие за область элементы.
    if (preview) parent.insertBefore(space, next || null);
    else if (space.parentNode !== area) area.append(space);
    space.setAttribute('transform', transformOf({ ...e, ...base }) + ' scale(' + base.k + ')');
    space.setAttribute('opacity', e.opacity ?? 1);
    if (!freeze) {
      const m = svg.getScreenCTM().inverse().multiply(space.getScreenCTM());
      const c = center(frame);
      if (zoom > 1 && state.tab === 0) Object.assign(c, center(boxes(e.composition)[state.index]));
      const mid = new DOMPoint(c.x, c.y).matrixTransform(m);
      const w = ((Math.abs(m.a) * frame.w + Math.abs(m.c) * frame.h) * 1.32) / zoom;
      const h = ((Math.abs(m.b) * frame.w + Math.abs(m.d) * frame.h) * 1.32) / zoom;
      svg.setAttribute(
        'viewBox',
        (preview ? [0, 0, side.width, side.height] : [mid.x - w / 2, mid.y - h / 2, w, h]).join(' '),
      );
    }
    const m = space.getScreenCTM(),
      pixel = 1 / Math.hypot(m.a, m.b);
    space.innerHTML =
      collageContent(e, assets, { interactive: !preview }) + (preview ? '' : controls(state, pixel, lines));
  }
  return {
    paint,
    point: (ev) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(space.getScreenCTM().inverse()),
  };
}
