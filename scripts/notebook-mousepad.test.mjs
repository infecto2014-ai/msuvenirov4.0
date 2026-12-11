import { expect, test } from 'vitest';
import { createDoc, createStore } from '../public/editor-module/src/core/store.js';
import { projectFromFile, projectToBlob } from '../public/editor-module/src/core/storage.js';
import { areaSVG, mockupSVG } from '../public/editor-module/src/export/export.js';
import { estimatePayload } from '../public/editor-module/src/order/order.js';
import { notebook } from '../public/editor-module/src/products/souvenirs/stationery.js';
import { mousepad } from '../public/editor-module/src/products/souvenirs/photo-gifts.js';

for (const size of ['a5', 'a6']) {
  test('Обе обложки, варианты переплёта и старый макет ' + size, async () => {
    const product = notebook(size);
    const doc = createDoc(product);
    const store = createStore();
    doc.elements = product.sides.map((side, i) => ({
      id: side.id, type: 'shape', kind: 'rectangle', side: side.id, area: side.id,
      fill: i ? '#ff8040' : '#4080ff', x: i ? 46 : 4, y: 62, w: 12, h: 20, rotation: 12,
    }));
    store.load(product, doc);
    const positions = doc.elements.map(e => e.y);
    expect(positions).toEqual(Array(2).fill(size === 'a5' ? 83 : 77));
    for (const finish of product.colors) {
      store.change(d => { d.color = finish.id; });
      const restored = await projectFromFile(projectToBlob(store.state.doc));
      store.load(product, restored);
      expect(restored.elements.map(e => e.y)).toEqual(positions);
      expect(restored.color).toBe(finish.id);
      expect(estimatePayload(restored, product, 20).colorName).toContain(finish.name);
      expect(product.finishWarning(restored) !== '').toBe(finish.binding === 'left');
      for (const side of product.sides) {
        const svg = await mockupSVG(restored, product, side.id);
        expect(svg).toContain('notebook-' + finish.id + '.webp');
        expect(svg.includes('scale(-1 1)')).toBe(finish.binding === 'left' && side.id === 'back');
        expect(svg).toContain(side.id === 'back' ? '#ff8040' : '#4080ff');
      }
    }
  });
}

test('Строчка коврика видна на эскизе и исключена из печатного файла', async () => {
  const doc = createDoc(mousepad);
  doc.backgrounds['front:front'] = '#121212';
  const proof = await mockupSVG(doc, mousepad, 'front');
  expect(proof.indexOf('mousepad-rim')).toBeGreaterThan(proof.indexOf('#121212'));
  const print = await areaSVG(doc, mousepad, 'front', 'front');
  expect(print).toContain('#121212');
  expect(print).not.toContain('mousepad-rim');
  expect(print).not.toContain('mousepad.webp');
});
