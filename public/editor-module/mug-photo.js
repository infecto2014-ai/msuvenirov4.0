import { createDoc } from './src/core/store.js';
import { saveProject } from './src/core/storage.js';
import { uid } from './src/core/util.js';
import { createImage, prepareImage } from './src/elements/image.js';
import mug from './src/products/souvenirs/mug.js';

export async function saveMugPhoto(file) {
  const asset = await prepareImage(file);
  const doc = createDoc(mug);
  const side = mug.sides[0], area = side.areas[0], preview = mug.preview;
  // При ручке справа передняя сторона находится в трёх четвертях развёртки.
  const center = preview.handleAt + 0.75 * preview.circumference - preview.areaOffset;
  const assetId = uid('a');
  const image = createImage(assetId, asset, { w: preview.diameter, h: area.h });
  Object.assign(image, { side: side.id, area: area.id, x: center });
  doc.assets[assetId] = asset;
  doc.elements.push(image);
  doc.id = crypto.randomUUID?.() ?? uid('p');
  try {
    await saveProject(doc, null);
  } catch {
    throw new Error('Не удалось сохранить фото в браузере. Проверьте свободное место и попробуйте ещё раз.');
  }
  return doc.id;
}
