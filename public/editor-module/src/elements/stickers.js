import { editorAsset } from '../asset-url.js';
import { prepareImage } from './image.js';
import { STICKERS } from './sticker-data.js';

export { STICKERS };
export const STICKER_ITEMS = STICKERS.map(s=>({...s,id:'art-'+s.id,stickerId:s.id}));
const catalog = new Map(STICKERS.map(s=>[s.id,s]));

export function stickerURL(id,preview = false) {
  if (!catalog.has(id)) throw new Error('Рисунок не найден');
  return editorAsset('../assets/stickers/'+(preview?'thumb':'print')+'/'+id+'.webp');
}

export async function loadSticker(id) {
  const res = await fetch(stickerURL(id));
  if (!res.ok) throw new Error('Рисунок не загрузился');
  const file = new File([await res.blob()],catalog.get(id).title+'.webp',{type:'image/webp'});
  return prepareImage(file);
}
