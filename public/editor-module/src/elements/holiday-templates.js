// Композиции в миллиметрах, с общей системой координат для карточки и изделия.
import { createShape } from './shapes.js';
import { createText, measureText } from './text.js';
import { uid } from '../core/util.js';
import { scaled } from '../editor/geometry.js';

const cream = '#fff0d3';
const red = '#912945';
const gold = '#e9b86c';
const spruce = '#163f39';
const snow = '#d1ebed';

const shape = (kind, x, y, w, h, fill, props = {}) => ({ kind, x, y, w, h, fill, ...props });
const text = (value, x, y, size, font, fill, props = {}) => ({ text: value, x, y, size, font, fill, ...props });

export const HOLIDAY_TEMPLATES = [
  {
    id: 'ornament', title: 'С Новым годом!', paper: '#f5ded9',
    w: 188, h: 184,
    layers: [
      shape('holiday-ornament', 94, 92, 176, 176, cream),
      shape('ellipse', 94, 110, 169, 133, red),
      shape('ellipse', 94, 110, 156, 120, 'none', { stroke: cream, strokeWidth: 1.1 }),
      shape('ellipse', 94, 110, 148, 112, 'none', { stroke: gold, strokeWidth: 0.8 }),
      shape('line', 94, 34, 29, 0.8, 'none', { stroke: red, strokeWidth: 1.3 }),
      shape('polar', 35, 101, 12, 12, gold), shape('glimmer', 49, 88, 6, 6, cream),
      shape('polar', 152, 117, 12, 12, gold), shape('glimmer', 140, 132, 6, 6, cream),
      shape('snowflake', 94, 69, 13, 13, gold), shape('glimmer', 94, 150, 7, 7, gold),
      text('С Новым\nгодом!', 94, 111, 32, 'Great Vibes', cream, { lineHeight: 0.84, editFirst: true, maxWidth: 108 }),
    ],
  },
  {
    id: 'forest', title: 'Зимний лес', paper: '#dceae3',
    w: 162, h: 185,
    layers: [
      shape('arch', 81, 92, 156, 178, snow),
      shape('arch', 81, 92, 151, 173, '#193945'),
      shape('arch', 81, 92, 141, 163, 'none', { stroke: '#71a7a5', strokeWidth: 1.25 }),
      shape('moon', 112, 50, 23, 29, cream),
      shape('polar', 52, 50, 12, 12, cream), shape('glimmer', 69, 38, 6, 6, snow),
      shape('diamond', 48, 69, 3.5, 3.5, snow), shape('diamond', 100, 34, 4, 4, gold),
      shape('glimmer', 123, 80, 8, 8, snow), shape('diamond', 33, 91, 4, 4, cream),
      shape('holiday-snowbank', 85, 114, 118, 39, '#609795'),
      shape('holiday-fir', 57, 97, 39, 61, '#a4cebd'),
      shape('holiday-fir', 83, 91, 48, 78, '#d0e5c4'),
      shape('holiday-fir', 107, 108, 27, 44, '#8cb6aa'),
      shape('holiday-snowbank', 80, 123, 116, 22, snow, { flipX: true }),
      text('ЗИМНИЙ ЛЕС', 81, 148, 19, 'Oswald', snow, { weight: 700, spacing: 0.06, maxWidth: 126 }),
      text('ТЕПЛА И ЧУДЕС', 81, 165, 7.7, 'Golos Text', cream, { weight: 700, spacing: 0.12, editFirst: true, maxWidth: 108 }),
    ],
  },
  {
    id: 'mail', title: 'Почта Деда Мороза', paper: '#eaded0',
    w: 192, h: 170,
    layers: [
      shape('ticket-label', 96, 85, 185, 164, cream),
      shape('rounded', 96, 85, 148, 146, 'none', { stroke: spruce, strokeWidth: 1.5, radius: 5 }),
      shape('dotted', 96, 23, 142, 1, 'none', { stroke: red, strokeWidth: 1.7 }),
      shape('dotted', 96, 148, 142, 1, 'none', { stroke: red, strokeWidth: 1.7 }),
      shape('ellipse', 55, 60, 42, 42, 'none', { stroke: red, strokeWidth: 1.2 }),
      shape('ellipse', 55, 60, 35, 35, 'none', { stroke: red, strokeWidth: 0.8 }),
      shape('snowflake', 55, 60, 22, 22, red),
      shape('holiday-postmark', 121, 61, 69, 28, 'none', { stroke: red, strokeWidth: 1.25, rotation: -7 }),
      text('ПОЧТА\nДЕДА МОРОЗА', 96, 104, 18, 'Oswald', spruce, { weight: 700, spacing: 0.04, lineHeight: 0.95, maxWidth: 145 }),
      shape('line', 96, 122, 64, 1, 'none', { stroke: red, strokeWidth: 0.9 }),
      text('Для Саши', 96, 134, 15, 'Marck Script', red, { editFirst: true, maxWidth: 126 }),
    ],
  },
];

const products = new Set(['tshirt', 'hoodie', 'shopper']);
const areas = new Set(['chest', 'back', 'front']);

export const holidayProduct = productId => products.has(productId);
export const holidayArea = (productId, area) => holidayProduct(productId) && areas.has(area?.id);

export async function createHolidayPrint(template, area, measure = measureText) {
  const scale = Math.min(1, area.w * 0.9 / template.w, area.h * 0.88 / template.h);
  const x = (area.w - template.w * scale) / 2;
  const y = (area.h - template.h * scale) / 2;
  const group = uid('g');
  const elements = [];
  let editId;
  for (const layer of template.layers) {
    const { x: layerX, y: layerY, editFirst, maxWidth, ...style } = layer;
    let element;
    if (style.text) {
      // Measuring the original before scaling preserves the typography in smaller zones.
      element = createText({ w: 300, h: 200 }, style);
      const box = await measure(element);
      element.tbox = box;
      element.lineW = box.lineW;
      element.stretchX = Math.min(1, maxWidth / box.w);
      element.w = box.w * element.stretchX;
      element.h = box.h;
    } else {
      element = { ...createShape(style.kind, area), ...style };
    }
    elements.push({ ...scaled(element, scale), group, x: x + layerX * scale, y: y + layerY * scale });
    if (editFirst) editId = element.id;
  }
  return { elements, editId };
}
