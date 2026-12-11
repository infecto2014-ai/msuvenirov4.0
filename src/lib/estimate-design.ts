import { addToEstimate, getEstimate, savedOrderFiles, updateEstimateItem, type EstimateItem } from './estimate';
import { editorPriceFields, type EditorDoc, type Placement } from './editor-price';
import { readDesign, removeDesign, writeDesign } from './editor-storage';
import { validateFiles } from './order-files';

export interface EditorPayload {
  doc: EditorDoc;
  productTitle: string;
  colorName?: string;
  quantity: number;
  placements: Placement[];
  files: File[];
}

// localStorage contains only the estimate summary. The full document, placements and PNGs share an IndexedDB record.
export interface EstimateDesign {
  key: string;
  productId: string;
  color: string | null;
  placements: Placement[];
}

export async function getDesignFiles(items: EstimateItem[]) {
  const bundles = await Promise.all(items.map(async item => {
    if (!item.design) return [];
    const saved = await readDesign(item.design.key);
    if (!saved || saved.files.length !== item.design.placements.length ||
      !item.design.placements.every((p, index) => saved.files[index]?.name === p.fileName)) {
      throw new Error('Не удалось восстановить макет позиции «' + item.title + '». Откройте её и добавьте проект в смету ещё раз.');
    }
    return saved.files;
  }));
  return bundles.flat();
}

export async function saveEstimateDesign(payload: EditorPayload, itemId: string | null, oldKey?: string) {
  const { doc, quantity, placements, files } = payload;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000) throw new Error('Проверьте тираж.');
  if (!placements.length || placements.length !== files.length) throw new Error('Для каждой заполненной зоны нужен файл PNG.');
  const key = crypto.randomUUID();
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
  const item = {
    title: ({ mug: 'Кружка белая 330 мл', 'mug-chameleon': 'Кружка-хамелеон 330 мл', tshirt: 'Футболка унисекс' }[doc.productId])
      || payload.productTitle || doc.productId,
    details: [payload.colorName, doc.order.size, placements.some(p => p.proofOnly) && 'Эскиз для сверки № ' + key.slice(0, 8),
      ...placements.map(p => p.sideTitle + ' · ' + p.areaTitle), doc.name && doc.name !== payload.productTitle ? doc.name : null].filter(Boolean).join(', '),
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
    const error = validateFiles([...await savedOrderFiles(), ...others, ...storedFiles]);
    if (error) throw new Error(error + ' Разделите смету на несколько заявок или позвоните в мастерскую.');
    await writeDesign(key, { doc, placements: mapped, files: storedFiles });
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

