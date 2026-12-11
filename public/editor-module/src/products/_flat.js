import { area } from './_lib.js';
import { photo } from './_photo.js';

// Подложки плоских изделий кадрированы по внешнему контуру. Координаты — мм.
export function flatSide(id, title, frame, file, field, options = {}) {
  const [width, height] = frame;
  return {
    id, title, width, height,
    areas: [area(id, title, ...field)],
    mockup(selection = {}) {
      const name = typeof file === 'function' ? file(selection) : file;
      const bounds = options.imageBounds?.(name) ?? [0, 0, width, height];
      const layers = photo(name, bounds, options.tint ? selection.color : undefined, options.flip);
      if (options.overlay) layers.over = options.overlay(layers.under);
      return layers;
    },
  };
}

export function finishFile(prefix, palette) {
  return ({ colorId, color }) => {
    const finish = palette.find(item => item.id === colorId) ?? palette.find(item => item.hex === color) ?? palette[0];
    return prefix + finish.id;
  };
}
