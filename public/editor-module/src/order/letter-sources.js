import { elementAABB } from '../core/util.js';

// Only the active photo slots of a visible, ordered lettering layer belong to the workshop.
export function letterSources(doc, placements) {
  const sources = new Set();
  for (const e of doc.elements) {
    if (e.type !== 'photoPrint' || e.layout !== 'letters' || e.hidden || e.opacity === 0) continue;
    const area = placements.find(p => p.sideId === e.side && p.areaId === e.area);
    if (!area) continue;
    const box = elementAABB(e);
    if (box.x >= area.x + area.w || box.x2 <= area.x || box.y >= area.y + area.h || box.y2 <= area.y) continue;
    for (const slot of e.slots) {
      if (!slot.asset) continue;
      const source = doc.assets[slot.asset]?.src;
      if (!source) throw new Error('Не удалось восстановить фотографию для букв. Откройте макет и добавьте снимок заново.');
      sources.add(source);
    }
  }
  return [...sources];
}
