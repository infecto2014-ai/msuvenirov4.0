import { clamp } from '../core/util.js';
import { editGrid } from '../elements/collage-layout.js';
import { blockBox } from '../elements/collage-presets.js';
import { moveCrop, boxes } from '../elements/collage-render.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const average = (a, b = a) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const relative = (p, r) => ({ x: (p.x - r.x) / r.w, y: (p.y - r.y) / r.h });

export function gestures(stage, scene, api) {
  const { s, paint, show, checkpoint, selectCell, selectBlock } = api;
  const pointers = new Map();
  let drag;
  stage.addEventListener('pointerdown', (ev) => {
    if (s.preview || s.busy || ev.button !== 0) return;
    if (drag && (!drag.slot || pointers.size !== 1)) return;
    const target = ev.target.closest('[data-cell],[data-add-cell],[data-block],[data-handle]');
    if (!target && !drag) {
      s.mode = null;
      if (s.tab >= 2) {
        s.block = -1;
        show();
      }
      return;
    }
    ev.preventDefault();
    stage.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, scene.point(ev));
    const e = s.element,
      c = e.composition;
    const start = pointers.get(ev.pointerId);
    if (drag) {
      const pts = [...pointers.values()];
      drag.pinch = Math.max(1, distance(...pts));
      drag.start = average(...pts);
      drag.slot = { ...e.slots[s.index] };
      return;
    }
    const { addCell, block, handle, at } = target.dataset;
    const cell = addCell ?? target.dataset.cell;
    drag = {
      clientX: ev.clientX,
      clientY: ev.clientY,
      start,
      handle,
      at: +at,
      rect: { ...c.rect },
      grid: c.grid,
      moved: false,
    };
    if (cell != null) {
      if (s.mode) {
        selectCell(+cell);
        drag.handled = true;
        return;
      }
      s.index = +cell;
      if (s.tab !== 1) s.tab = 0;
      if (e.slots[s.index].asset && !s.tab) {
        drag.slot = { ...e.slots[s.index] };
        drag.box = boxes(c)[s.index];
      }
      // В «Сетке» фон выбирает ячейку, а сам плюс открывает выбор снимка.
      drag.pick = (s.tab === 0 || addCell != null) && !e.slots[s.index].asset;
    }
    if (block != null) selectBlock(+block, true);
    if (block != null || handle === 'size') {
      drag.b = c.blocks[s.block];
      drag.box = blockBox(drag.b, c.rect);
      drag.size = drag.b.size;
    }
    show(true);
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!drag || drag.handled || !pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, scene.point(ev));
    const d = drag,
      pts = [...pointers.values()],
      p = average(...pts);
    const dx = p.x - d.start.x,
      dy = p.y - d.start.y;
    if (!d.moved && !d.pinch && Math.hypot(ev.clientX - d.clientX, ev.clientY - d.clientY) < 6) return;
    d.pick = false;
    if (!(d.slot || d.handle || (d.b && !d.b.locked))) return;
    if (!d.moved) {
      d.rollback = checkpoint();
      d.moved = true;
    }
    const e = s.element,
      c = e.composition,
      r = c.rect,
      lines = {};
    if (d.slot) {
      const zoom = d.slot.zoom * (d.pinch ? distance(...pts) / d.pinch : 1);
      e.slots[s.index] = moveCrop(
        d.box,
        s.assets[d.slot.asset],
        d.slot,
        zoom,
        relative(d.start, d.box),
        relative(p, d.box),
      );
    } else if (d.b && !d.b.locked) {
      if (d.handle === 'size') {
        d.b.size = clamp(Math.round(d.size * (1 + (2 * dx) / d.box.w)), 4, 1000);
      } else {
        const snap = (axis, v, mid) => {
          lines[axis] = Math.abs(v - mid) < 4;
          return lines[axis] ? mid : clamp(v, -1800, 1800);
        };
        Object.assign(d.b, {
          anchor: 'free',
          x: snap('x', d.box.cx + dx, r.w / 2),
          y: snap('y', d.box.cy + dy, r.h / 2),
        });
      }
    } else if (d.handle === 'x' || d.handle === 'y') {
      const delta = d.handle === 'x' ? dx / (r.w - 2 * c.padding) : dy / (r.h - 2 * c.padding);
      try {
        c.grid = editGrid(d.grid, { type: 'move', axis: d.handle, at: d.at, delta });
      } catch {
        return;
      }
    } else if (d.handle) {
      if (d.handle.includes('w')) r.w = clamp(Math.round(d.rect.w + dx), 60, 1200);
      if (d.handle.includes('h')) r.h = clamp(Math.round(d.rect.h + dy), 60, 1200);
    }
    paint(true, lines);
  });
  const end = (ev) => {
    if (!pointers.delete(ev.pointerId) || !drag) return;
    if (ev.type !== 'pointerup') {
      pointers.clear();
      drag.rollback?.();
      drag = null;
      show();
      return;
    }
    if (pointers.size) {
      drag.pinch = 0;
      drag.start = [...pointers.values()][0];
      drag.slot = { ...s.element.slots[s.index] };
      return;
    }
    const pick = drag.pick && !drag.moved && ev.type === 'pointerup';
    drag = null;
    show();
    if (pick) api.pick(s.index);
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(name, end);
  stage.addEventListener('dblclick', (ev) => {
    if (ev.target.closest('[data-block]')) api.focusText();
  });
}
