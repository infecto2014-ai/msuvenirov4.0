import { mockupSVG, rasterize } from '../export/export.js';
import { renderMug } from '../editor/mug.js';
import { loadProduct } from '../products/index.js';
import { createStore } from '../core/store.js';

// One labelled sheet per item keeps every side together, including undecorated sides.
export async function orderPreview(doc, product) {
  if (!product) {
    product = await loadProduct(doc.productId);
    if (!product) throw new Error('Не удалось восстановить изделие для превью.');
    const store = createStore();
    store.load(product, doc);
    product = store.state.product;
  }
  const tile = 800, caption = 56;
  const views = product.sides.map(side => ({
    title: side.title,
    draw: async () => {
      const k = tile / Math.max(side.width, side.height);
      return rasterize(await mockupSVG(doc, product, side.id), side.width * k, side.height * k);
    },
  }));
  if (product.preview?.type === 'mug') {
    for (const [view, title] of [['left', 'Ручка слева'], ['right', 'Ручка справа']]) {
      views.push({ title, draw: () => renderMug(doc, product, { view, hot: true, scale: 6 }) });
    }
  }
  const columns = Math.min(2, views.length);
  const sheet = document.createElement('canvas');
  sheet.width = columns * tile;
  sheet.height = Math.ceil(views.length / columns) * (tile + caption);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = '#222';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  try {
    for (const [i, view] of views.entries()) {
      const image = await view.draw();
      const scale = (tile - 32) / Math.max(image.width, image.height);
      const w = image.width * scale, h = image.height * scale;
      const x = (i % columns + 0.5) * tile;
      const y = Math.floor(i / columns) * (tile + caption);
      ctx.drawImage(image, x - w / 2, y + (tile - h) / 2, w, h);
      image.width = image.height = 1;
      ctx.fillText(view.title, x, y + tile + 32, tile - 32);
    }
    for (const quality of [.86, .65, .42]) {
      const blob = await new Promise(resolve => sheet.toBlob(resolve, 'image/jpeg', quality));
      if (blob?.size && blob.type === 'image/jpeg' && blob.size <= 1024 * 1024) return blob;
    }
    throw new Error('Не удалось подготовить компактное превью изделия. Попробуйте ещё раз.');
  } finally {
    sheet.width = sheet.height = 1;
  }
}
