import { emptySlot } from '../elements/collage-presets.js';
import { prepareImage } from '../elements/image.js';
import { uid } from '../core/util.js';

// История содержит только ссылки на снимки. Перестройка сетки не удаляет файлы.
export function remapSlots(draft, grid) {
  const e = draft.element,
    old = e.composition.grid.cells;
  const byId = new Map(old.map((c, i) => [c.id, e.slots[i]]));
  const retains = grid.cells.some((v) => byId.has(v.id));
  const ids = new Set(grid.cells.map((c) => c.id));
  const pool = old.filter((v) => !ids.has(v.id)).map((c) => ({ ...byId.get(c.id), cellId: c.id }));
  pool.push(...draft.reserve);
  // При смене схемы сохраняем позиции, в том числе пустые между фотографиями.
  // При разделении/слиянии привязка остальных снимков идёт по ID ячейки.
  grid = structuredClone(grid);
  e.slots = grid.cells.map((cell) => {
    if (byId.has(cell.id)) return byId.get(cell.id);
    const item = pool.shift();
    if (!item) return { ...emptySlot(), mono: e.mono };
    const { cellId, ...slot } = item;
    if (cellId && !retains) cell.id = cellId;
    return slot;
  });
  e.composition.grid = grid;
  while (pool.length && !pool.at(-1).asset) pool.pop();
  draft.reserve = pool;
  return draft;
}

export async function placeFiles(draft, files, startId) {
  const { slots, mono } = draft.element;
  const order = slots.map((_, i) => (i + startId) % slots.length).filter((i) => !slots[i].asset);
  if (files.length === 1 && slots[startId].asset) order.unshift(startId);
  let added = 0;
  const errors = [];
  for (const file of files) {
    if (!order.length) {
      errors.push('Свободные кадры закончились.');
      break;
    }
    try {
      const asset = await prepareImage(file);
      const id = uid('a');
      draft.assets[id] = asset;
      const i = order.shift();
      slots[i] = { ...emptySlot(), mono: slots[i].asset ? slots[i].mono : mono, asset: id };
      added++;
    } catch (err) {
      errors.push(err.message);
    }
  }
  return { added, errors };
}

export function commitDraft(draft) {
  const element = structuredClone(draft.element);
  const assets = {};
  for (const s of element.slots) {
    if (!s.asset || !draft.assets[s.asset]) throw Error('Заполните пустые кадры');
    assets[s.asset] = draft.assets[s.asset];
  }
  element.word = element.composition.blocks.find((b) => b.kind === 'title')?.text || '';
  element.caption = element.date = '';
  delete element.codeKind;
  delete element.codeValue;
  return { element, assets };
}
