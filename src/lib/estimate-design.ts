import { sizeSummary, sizedDetails, type Sizes } from './order-options';
import { addToEstimate, getEstimate, savedOrderFiles, updateEstimateItem, type EstimateItem } from './estimate';
import { editorPriceFields, type EditorDoc, type Placement } from './editor-price';
import { readDesign, removeDesign, writeDesign } from './editor-storage';
import { previewName, validateFiles } from './order-files';
import { letterPhotoArchives } from './editor-photo-files';
import { site } from '@/data/site';

export interface EditorPayload {
  doc: EditorDoc;
  sizes?: Sizes;
  productTitle: string;
  colorName?: string;
  quantity: number;
  placements: Placement[];
  files: File[];
  preview: Blob;
}

// localStorage contains only the estimate summary. The full document, placements and PNGs share an IndexedDB record.
export interface EstimateDesign {
  key: string;
  productId: string;
  color: string | null;
  placements: Placement[];
}

async function photoFiles(doc: EditorDoc, placements: Placement[], position: number): Promise<File[]> {
  if (!doc.elements?.some(e => e.type === 'photoPrint' && e.layout === 'letters')) return [];
  const editor = new URL(site.constructorUrl, location.href);
  const moduleUrl = new URL('editor-module/src/order/letter-sources.js', editor).href;
  const { letterSources } = await import(/* @vite-ignore */ moduleUrl);
  return letterPhotoArchives(letterSources(doc, placements), position);
}

export async function getDesignFiles(items: EstimateItem[]) {
  const files: File[] = [];
  for (const [index, item] of items.entries()) {
    if (!item.design) continue;
    const saved = await readDesign(item.design.key);
    if (!saved || saved.files.length !== item.design.placements.length ||
      !item.design.placements.every((p, index) => saved.files[index]?.name === p.fileName)) {
      throw new Error('Не удалось восстановить макет позиции «' + item.title + '». Откройте её и добавьте проект в смету ещё раз.');
    }
    let preview = saved.preview;
    if (!preview) {
      const editor = new URL(site.constructorUrl, location.href);
      const moduleUrl = new URL('editor-module/src/order/preview.js', editor).href;
      const { orderPreview } = await import(/* @vite-ignore */ moduleUrl);
      preview = await orderPreview(saved.doc) as Blob;
    }
    files.push(...saved.files, new File([preview], previewName(item.design.key), { type: 'image/jpeg' }),
      ...await photoFiles(saved.doc, item.design.placements, index + 1));
  }
  return files;
}

export async function saveEstimateDesign(payload: EditorPayload, itemId: string | null, oldKey?: string) {
  const { doc, quantity, placements, files } = payload;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000) throw new Error('Проверьте тираж.');
  if (!placements.length || placements.length !== files.length) throw new Error('Для каждой заполненной зоны нужен файл PNG.');
  const key = crypto.randomUUID();
  if (!payload.preview?.size || payload.preview.type !== 'image/jpeg') throw new Error('Не удалось подготовить превью изделия.');
  const preview = new File([payload.preview], previewName(key), { type: 'image/jpeg' });
  const storedFiles = placements.map((p, index) => {
    const file = files.find(f => f.name === p.fileName);
    if (!file || !file.name.toLowerCase().endsWith('.png')) throw new Error('Не найден файл PNG для зоны «' + p.areaTitle + '».');
    return new File([file], key + '-' + (index + 1) + '-' + file.name.slice(-128), { type: 'image/png' });
  });
  const mapped = placements.map((p, index) => ({ ...p, fileName: storedFiles[index].name }));
  const design: EstimateDesign = {
    key, productId: doc.productId, color: doc.color,
    placements: mapped,
  };
  const summary = payload.sizes && sizeSummary(doc.productId === 'tshirt' ? 'tshirt-unisex' : doc.productId, payload.sizes, quantity);
  const item = {
    sizes: payload.sizes,
    title: ({ mug: 'Кружка белая 330 мл', 'mug-chameleon': 'Кружка-хамелеон 330 мл', tshirt: 'Футболка унисекс' }[doc.productId])
      || payload.productTitle || doc.productId,
    details: sizedDetails(summary ?? null, [payload.colorName, !summary && doc.order.size, placements.some(p => p.proofOnly) && 'Эскиз для сверки № ' + key.slice(0, 8),
      ...placements.map(p => p.sideTitle + ' · ' + p.areaTitle), doc.name && doc.name !== payload.productTitle ? doc.name : null].filter(Boolean).join(', ')),
    qty: quantity, ...editorPriceFields(payload), design,
  };
  const commit = async () => {
    const items = getEstimate(true);
    const old = items.find(i => i.id === itemId);
    if (itemId && (!old?.design || old.design.key !== oldKey)) {
      throw new Error('Эта позиция была изменена или удалена. Откройте смету заново.');
    }
    if (!itemId && items.length >= 30) throw new Error('В смете уже 30 позиций. Удалите лишнюю позицию или оформите заказ.');
    const others = await getDesignFiles(items.filter(i => i.id !== itemId));
    const photos = await photoFiles(doc, mapped, items.length + 1);
    const error = validateFiles([...await savedOrderFiles(), ...others, ...storedFiles, preview, ...photos]);
    if (error) throw new Error(error + ' Разделите смету на несколько заявок или позвоните в мастерскую.');
    await writeDesign(key, { doc, placements: mapped, files: storedFiles, preview });
    try {
      const latest = getEstimate(true);
      if (JSON.stringify(latest) !== JSON.stringify(items)) throw new Error('Смета изменилась в другой вкладке. Проверьте позиции и повторите сохранение.');
      if (itemId) {
        if (!updateEstimateItem(itemId, item, true)) throw new Error('Позиция удалена из сметы.');
      } else {
        itemId = addToEstimate(item, true);
      }
    } catch (error) {
      await removeDesign(key);
      throw error;
    }
    if (old?.design) await removeDesign(old.design.key).catch(() => {});
    return itemId;
  };
  return navigator.locks ? navigator.locks.request('msuv-estimate-design', commit) : commit();
}

