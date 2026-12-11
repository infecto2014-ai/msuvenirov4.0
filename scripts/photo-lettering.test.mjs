import { describe, expect, it } from 'vitest';
import { projectFromFile, projectToBlob } from '../public/editor-module/src/core/storage.js';
import { letterScene, OUTLINE_WIDTHS } from '../public/editor-module/src/elements/photo-lettering.js';
import { createPhotoTemplate, photoCropViewBox, positionLetterPhoto, photoSlots, photoTemplateMarkup } from '../public/editor-module/src/elements/photo-template.js';

const area = { w: 105, h: 70 };
const alphabet = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

describe('Фото внутри букв', () => {
  it('вписывает каждый глиф и его обводку в область печати', () => {
    for (const width of OUTLINE_WIDTHS) {
      const scene = letterScene(alphabet + ' -', width);
      expect(scene.boxes.map(box => box.ch).join('')).toBe(alphabet);
      expect(scene.boxes).toHaveLength(photoSlots('letters', alphabet + ' -').length);
      expect(scene.hyphens).toHaveLength(1);
      const pad = width / 2;
      for (const box of [...scene.boxes, ...scene.hyphens]) {
        expect(box.path).toBeTruthy();
        expect(box.x - pad).toBeGreaterThanOrEqual(0);
        expect(box.y - pad).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w + pad).toBeLessThanOrEqual(scene.w);
        expect(box.y + box.h + pad).toBeLessThanOrEqual(scene.h);
      }
    }
  });

  it('переносит прежнее кадрирование без скачка и держит фото под пальцами при зуме', () => {
    const box = { w: 80, h: 140 }, asset = { w: 300, h: 200 };
    const start = { zoom: 2, x: .25, y: .8 };
    const from = { x: .3, y: .42 }, to = { x: .6, y: .65 };
    const crop = slot => photoCropViewBox(box, asset, slot).split(' ').map(Number);
    const original = crop(start);
    const moved = crop(positionLetterPhoto(box, asset, start, 2, from, from));
    moved.forEach((value, i) => expect(value).toBeCloseTo(original[i]));
    const [x, y, w, h] = crop(positionLetterPhoto(box, asset, start, .3, from, to));
    expect(x + w * to.x).toBeCloseTo(original[0] + original[2] * from.x);
    expect(y + h * to.y).toBeCloseTo(original[1] + original[3] * from.y);
    expect(h).toBeGreaterThan(asset.h);
  });

  it('открывает старый проект с новым шрифтом и сохраняет кадрирование', async () => {
    const e = createPhotoTemplate('letters', area, 'Ё-А');
    delete e.outlineWidth;
    delete e.letterColor;
    Object.assign(e, { side: 'front', area: 'front', typeface: 'Oswald', caption: 'Подпись', date: '01.01', captionFont: 'Montserrat' });
    e.slots.forEach(slot => Object.assign(slot, { asset: 'a1', zoom: 2, x: .25 }));
    const doc = { elements: [e], productId: 'magnet', assets: { a1: { w: 200, h: 100, src: 'data:image/png;base64,AAAA' } } };
    const restored = await projectFromFile(projectToBlob(doc));
    const letters = restored.elements[0];
    expect(letters).toMatchObject({ slots: e.slots, x: e.x, y: e.y, outlineWidth: 0, caption: '', date: '' });
    expect(letters.typeface).toBeUndefined();
    expect(letters.w).toBeLessThanOrEqual(e.w);
    expect(letters.h).toBeLessThanOrEqual(e.h);
    expect(photoTemplateMarkup(letters, doc.assets)).not.toContain('<text');
    letters.outlineWidth = 20;
    expect((await projectFromFile(projectToBlob(restored))).elements[0]).toEqual(letters);
    Object.assign(letters.slots[0], { free: true, zoom: .25, x: 0, y: 1 });
    letters.letterColor = '#288844';
    expect((await projectFromFile(projectToBlob(restored))).elements[0]).toEqual(letters);
    expect(photoTemplateMarkup(letters, doc.assets)).toContain('fill="#288844"');
    letters.outlineWidth = -1;
    await expect(projectFromFile(projectToBlob(restored))).rejects.toThrow();
  });
});
