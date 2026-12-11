import { area } from '../_lib.js';
import { photo } from '../_photo.js';
import { elementAABB } from '../../core/util.js';

const bindings = [{ id: 'top', name: 'Пружина сверху' }, { id: 'left', name: 'Пружина слева' }];
const wires = [{ id: 'white', label: 'белая', hex: '#ffffff' }, { id: 'black', label: 'чёрная', hex: '#1b1b1d' }];
// Верхние варианты сохраняют прежние идентификаторы проектов и ссылок из каталога.
const finishes = bindings.flatMap(binding => wires.map(wire => ({
  id: wire.id + (binding.id === 'top' ? '' : '-left'), wire: wire.id, binding: binding.id,
  hex: wire.hex, label: wire.label, name: wire.label + (binding.id === 'top' ? ', сверху' : ', слева'),
})));

export function notebook(format) {
  const [width, height] = format === 'a5' ? [148, 215] : [105, 153];
  const oldTop = format === 'a5' ? 23 : 17;
  const sideMargin = width * .116;
  function paper(side, binding) {
    const inset = binding === 'left' ? sideMargin : 2;
    const top = binding === 'left' ? 2 : oldTop;
    return { x: side === 'front' ? inset : 2, y: top, w: width - inset - 2, h: height - top - 2 };
  }
  function cover(id, title) {
    return {
      id, title, width, height,
      areas: [area(id, title, 2, 2, width - 4, height - 4, { proofOnly: true })],
      mockup({ colorId } = {}) {
        const finish = finishes.find(f => f.id === colorId) || finishes[0];
        const mirror = finish.binding === 'left' && id === 'back';
        const layers = photo('notebook-' + finish.id, [0, 0, width, height], undefined, mirror);
        const zone = paper(id, finish.binding);
        layers.printClip = `<rect x="${zone.x}" y="${zone.y}" width="${zone.w}" height="${zone.h}"/>`;
        return layers;
      },
    };
  }

  return {
    id: 'notebook-' + format, title: 'Блокнот А' + format.slice(1), category: 'stationery',
    colors: finishes, bindings, defaultColor: 'white', colorLabel: 'Пружина', printSurface: '#ffffff', defaultQuantity: 20,
    measurementNote: '30 листов. Мастер сверит отступ печати от перфорации по шаблону обложки.',
    prepareDocument(doc) {
      if (doc.coverOrigin === 'paper') return;
      for (const e of doc.elements) e.y += oldTop - 2;
      doc.coverOrigin = 'paper';
    },
    finishWarning(doc) {
      const binding = finishes.find(f => f.id === doc.color)?.binding;
      const overlap = doc.elements.some(e => {
        if (e.hidden) return false;
        const box = elementAABB(e);
        const zone = paper(e.side, binding);
        if (binding !== 'left') return box.y + 2 < zone.y;
        if (e.side === 'back') return box.x2 + 2 > zone.x + zone.w;
        return box.x + 2 < zone.x;
      });
      return overlap ? 'Часть рисунка попала под пружину. Подвиньте рисунок от края обложки.' : '';
    },
    sides: [cover('front', 'Передняя обложка'), cover('back', 'Задняя обложка')],
  };
}
