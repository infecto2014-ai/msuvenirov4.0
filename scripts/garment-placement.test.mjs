import { describe, expect, it } from 'vitest';
import tshirt from '../public/editor-module/src/products/apparel/tshirt.js';
import magnet from '../public/editor-module/src/products/souvenirs/magnet.js';
import cap from '../public/editor-module/src/products/apparel/cap.js';
import { createDoc, createStore } from '../public/editor-module/src/core/store.js';
import { projectFromFile, projectToBlob } from '../public/editor-module/src/core/storage.js';
import { areaSVG, mockupSVG, printFrame } from '../public/editor-module/src/export/export.js';
import { estimatePayload } from '../public/editor-module/src/order/order.js';
import { scaleElements } from '../public/editor-module/src/editor/geometry.js';
import { createActions } from '../public/editor-module/src/editor/actions.js';

const shape = (side, area, i) => ({
  id: 'mark' + i, type: 'shape', kind: 'rect', fill: '#ff00ff',
  side: side.id, area: area.id, x: area.w / 2, y: area.h / 2, w: 42, h: 26, rotation: 8,
});

describe('Размещение на изделии', () => {
  it('восстанавливает все старые зоны одежды с прежними координатами и поворотом', async () => {
    const doc = createDoc(tshirt);
    doc.elements = tshirt.sides.flatMap((s, i) => s.areas.map((a, j) => shape(s, a, i * 2 + j)));
    const store = createStore();
    store.load(tshirt, await projectFromFile(projectToBlob(doc)));
    expect(store.state.doc.elements).toEqual(doc.elements);
    expect(estimatePayload(store.state.doc, tshirt, 1).placements).toHaveLength(5);
  });

  it('переносит и масштабирует нанесение за старой границей, считает его размер и экспортирует целиком', async () => {
    const side = tshirt.sides[0], a = side.areas[0], doc = createDoc(tshirt);
    const e = shape(side, a, 1);
    doc.elements = [e];
    const before = estimatePayload(doc, tshirt, 1).placements[0];
    const store = createStore();
    store.load(tshirt, doc);
    store.select([e.id]);
    createActions(store).moveTo('x', -32);
    expect(e.x).toBeCloseTo(-32);
    expect(scaleElements([e], 1.2)[0].x).toBeCloseTo(-32);
    const moved = estimatePayload(doc, tshirt, 1).placements[0];
    expect([moved.w, moved.h]).toEqual([before.w, before.h]);
    expect(moved.applications).toHaveLength(1);
    const f = printFrame(doc, side.id, a);
    expect(f.x).toBeLessThan(moved.x);
    expect(await areaSVG(doc, tshirt, side.id, a.id)).toContain(`viewBox="${f.x} ${f.y} ${f.w} ${f.h}"`);
    const proof = await mockupSVG(doc, tshirt, side.id);
    expect(proof).toContain('mask="url(#fabric)"');
    expect(proof).toContain('translate(-32 200)');
    store.undo();
    expect(store.state.doc.elements[0].x).toBe(a.w / 2);
  });

  it('кадрирует увеличенный принт на магните и сохраняет исходные координаты проекта', async () => {
    const doc = createDoc(magnet), side = magnet.sides[0], a = side.areas[0];
    const e = { ...shape(side, a, 1), rotation: 0 };
    doc.elements = [e];
    const store = createStore();
    store.load(magnet, doc);
    store.select([e.id]);
    const actions = createActions(store);
    actions.resize(20);
    actions.moveTo('x', -50);
    expect(e).toMatchObject({ x: -50, w: 840, h: 520 });
    expect(estimatePayload(doc, magnet, 100).placements[0]).toMatchObject({ w: a.w, h: a.h });
    expect(await areaSVG(doc, magnet, side.id, a.id)).toContain('clip-path="url(#clip)"');
    expect((await projectFromFile(projectToBlob(doc))).elements).toEqual([e]);
    actions.moveTo('x', -900);
    expect(estimatePayload(doc, magnet, 100).placements).toEqual([]);
    store.undo();
    expect(store.selected()[0].x).toBe(-50);
  });

  it('оставляет три зоны кепки, на старом проекте пропускает нанесение над застёжкой', () => {
    const doc = createDoc(cap);
    doc.elements = [shape({ id: 'back' }, { id: 'back', w: 76, h: 30 }, 0)];
    doc.backgrounds['back:back'] = '#ff00ff';
    createStore().load(cap, doc);
    expect(cap.sides.map(s => s.id)).toEqual(['front', 'left-panel', 'right-panel']);
    expect(cap.sides[0].areas[0]).toMatchObject({ x: 45, y: 55, w: 110, h: 60 });
    expect(estimatePayload(doc, cap, 1).placements).toEqual([]);
    expect(doc.elements).toHaveLength(1);
  });

  it('показывает встречный наклон на левом и правом боках бейсболки и сохраняет направление рисунка', async () => {
    const doc = createDoc(cap);
    const [left, right] = cap.sides.slice(1, 3);
    const [a, b] = [left.areas[0], right.areas[0]];
    expect(a.x + a.w + b.x).toBe(left.width);
    expect(a.rotate).toBeGreaterThan(0);
    expect(b.rotate).toBe(-a.rotate);
    doc.elements = [shape(left, a, 0), shape(right, b, 1)];
    const store = createStore();
    store.load(cap, doc);
    for (const side of [left, right]) {
      const field = side.areas[0];
      store.setUI({ side: side.id, area: field.id }, 'side');
      createActions(store).addShape('rect');
      const placed = store.selected()[0];
      expect(placed.y + placed.h / 2).toBe(field.h - field.bottomInset);
      const svg = await mockupSVG(doc, cap, side.id);
      const artwork = svg.slice(svg.indexOf('<clipPath'));
      expect(artwork).toContain('fill="#ff00ff"');
      expect(artwork).not.toContain('scale(-1');
    }
  });
});
