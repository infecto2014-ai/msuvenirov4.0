import { collageMarkup, collageDpi } from './collage-render.js';
import { editorAsset } from '../asset-url.js';

// Фотопринт хранит кадрирование каждого снимка. Один и тот же SVG используется
// в мастере, на изделии и в производственном файле.
import { uid, esc, clamp } from '../core/util.js';

import { letterScene } from './photo-lettering.js';
import { printCodeMarkup } from './print-codes.js';

export const LETTER_MIN_ZOOM = .05;
export const PHOTO_MAX_ZOOM = 8;
export const PHOTO_LAYOUTS = {
  letters: { title: 'Фото внутри букв', word: 'ПАПА' },
  archive: { title: 'Отчество и детское фото', word: 'АЛЕКСАНДРОВИЧ' },
  strip: { title: 'Семейная фотополоса', word: 'PAPA' },
  poster: { title: 'Коллаж с заголовком', word: 'BEST DAD' },
};
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789';
export const PHOTO_TYPEFACES = ['Rubik Mono One', 'Oswald', 'Russo One', 'Roboto Condensed'];
const posterFont = 'Oswald';
const serifFont = 'Playfair Display';
export const CAPTION_FONTS = ['Montserrat', ...PHOTO_TYPEFACES];
export function headingFont(e) {
  return e.typeface || (e.layout === 'poster' ? posterFont : serifFont);
}
export function availableTypefaces(e) {
  if (e.layout === 'letters') return [];
  return [...new Set([e.layout === 'poster' ? posterFont : serifFont, ...PHOTO_TYPEFACES])];
}
export function photoFonts(e) {
  if(e.layout==='collage') return [...new Set(e.composition.blocks.map(b=>b.font).filter(Boolean))];
  if (e.layout === 'letters') return [];
  const fonts = [headingFont(e)];
  if (e.caption || e.date) fonts.push(e.captionFont || CAPTION_FONTS[0]);
  return [...new Set(fonts)];
}
function lettersOf(word) {
  return Array.from(String(word).toUpperCase()).filter(ch => alphabet.includes(ch));
}
export function photoSlots(layout, word) {
  if (layout === 'letters') return lettersOf(word).map((ch,i) => `Буква ${ch} · ${i + 1}`);
  if (layout === 'archive') return ['Детский портрет'];
  return Array.from({length:4}, (_,i) => layout === 'poster' && !i ? 'Главное фото' : 'Фото ' + (i+1));
}

function composition(e) {
  if (e.layout === 'letters') return letterScene(e.word, e.outlineWidth);
  if (e.layout === 'archive') return { w: 360, h: 400, boxes: [{x:36,y:70,w:288,h:330}] };
  if (e.layout === 'strip') return { w: 360, h: 226, boxes: Array.from({length:4}, (_,i)=>({x:i*91,y:84,w:87,h:142})) };
  return { w: 360, h: 410, boxes: [{x:111,y:123,w:249,h:287}, ...[0,1,2].map(i=>({x:0,y:123+i*97,w:107,h:93}))] };
}
function footerHeight(e, w) {
  if (e.layout === 'letters') return 0;
  if (e.layout === 'poster' && e.codeKind && e.codeKind !== 'none') return w * (e.codeKind === 'qr' ? .26 : .18);
  return e.caption || e.date ? w * .078 : 0;
}
export function fitPhotoTemplate(e, area, width=e.w) {
  const box = composition(e);
  const aspect = (box.h+footerHeight(e,box.w))/box.w;
  e.w = Math.min(width, area.w, area.h / aspect);
  e.h = e.w * aspect;
  return e;
}
// У старых фотобукв другая геометрия и мог быть нижний текст. Вписываем
// новое слово в прежние габариты, сохраняя центр, кадрирование и фотографии.
export function upgradePhotoLetters(e) {
  if (e.type !== 'photoPrint' || e.layout !== 'letters') return;
  if (e.outlineWidth === undefined) {
    e.outlineWidth = 0;
    fitPhotoTemplate(e, { w: e.w, h: e.h });
  }
  e.caption = e.date = '';
  delete e.typeface;
  delete e.captionFont;
}

export function createPhotoTemplate(layout, area, word = PHOTO_LAYOUTS[layout].word) {
  const e = { id:uid(), type:'photoPrint', layout, word, caption:'', date:'', mono:layout !== 'letters', ink:'#171717',
    slots:photoSlots(layout,word).map(()=>({asset:null,zoom:1,x:.5,y:.5})),
    x:area.w/2,y:area.h/2,rotation:0,opacity:1 };
  if (layout === 'letters') {
    e.outlineWidth = 0;
    e.letterColor = '#171717';
  }
  if (layout === 'poster' && ['GIRLFRIEND', 'BOYFRIEND'].includes(word)) {
    e.caption = 'ONLY YOU';
    e.codeKind = 'barcode';
    e.codeValue = word;
  }
  return fitPhotoTemplate(e,area,Math.min(280,area.w*.88));
}
const family = ['family-1','family-2','family-3','family-4'];
function demoPhoto(e,i) {
  let name;
  if (e.layout === 'archive') name = 'archive';
  else if (/ONLY YOU|GIRLFRIEND|BOYFRIEND/i.test(e.word)) name = ['couple','couple-2','couple-3','couple-4'][i%4];
  else if (/МАМА|MAMA/.test(e.word)) name = ['mother','family-3','mother','family-4'][i%4];
  else if (/БАБУШКА/.test(e.word)) name = ['grandma','family-3','grandma','family-4'][i%4];
  else name = family[i%family.length];
  return { src:editorAsset('../assets/photo-templates/' + name + '.webp'), w:508, h:508 };
}
export function photoRotation(asset, slot) {
  const angle = Number.isFinite(slot?.angle) ? slot.angle : 0;
  return angle ? `rotate(${angle} ${asset.w / 2} ${asset.h / 2})` : '';
}

function fittedPhoto(box, asset, slot) {
  const zoom = clamp(slot?.zoom || 1, slot?.free ? LETTER_MIN_ZOOM : 1, PHOTO_MAX_ZOOM);
  const radians = (slot?.angle || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians));
  // При 100% все углы рамки должны попадать на повёрнутую фотографию.
  const scale = Math.max((box.w*cos + box.h*sin)/asset.w, (box.h*cos + box.w*sin)/asset.h)*zoom;
  const w = box.w/scale, h = box.h/scale;
  if (slot?.free) {
    const spanX = asset.w*cos + asset.h*sin + w, spanY = asset.h*cos + asset.w*sin + h;
    return { x: (asset.w-w)/2 + (.5-slot.x)*spanX, y: (asset.h-h)/2 + (.5-slot.y)*spanY, w, h, spanX, spanY };
  }
  return { x:(asset.w-w)*clamp(slot?.x ?? .5,0,1),y:(asset.h-h)*clamp(slot?.y ?? .5,0,1),w,h };
}

// from и to — точки относительно рамки буквы. При зуме пиксель под
// серединой жеста остаётся между пальцами. Старое кадрирование читается как есть.
export function positionLetterPhoto(box, asset, start, zoom, from, to, angle = start.angle ?? 0) {
  const before = fittedPhoto(box, asset, start);
  const next = { free: true, zoom: clamp(zoom, LETTER_MIN_ZOOM, PHOTO_MAX_ZOOM), x: .5, y: .5, angle };
  const after = fittedPhoto(box, asset, next);
  // Поворачиваем выбранную точку вокруг центра исходника в системе координат SVG.
  const delta = (angle - (start.angle ?? 0)) * Math.PI / 180;
  const dx = before.x + from.x * before.w - asset.w / 2;
  const dy = before.y + from.y * before.h - asset.h / 2;
  const x = dx * Math.cos(delta) - dy * Math.sin(delta);
  const y = dx * Math.sin(delta) + dy * Math.cos(delta);
  next.x = clamp(.5 + ((to.x-.5)*after.w - x) / after.spanX, 0, 1);
  next.y = clamp(.5 + ((to.y-.5)*after.h - y) / after.spanY, 0, 1);
  return next;
}

export function photoCropViewBox(box, asset, slot) {
  const c = fittedPhoto(box, asset, slot);
  return `${c.x} ${c.y} ${c.w} ${c.h}`;
}

export function photoTemplateDpi(e, assets) {
  if(e.layout==='collage') return collageDpi(e,assets);
  const scene = composition(e);
  const scaleX = e.w/scene.w, scaleY = e.h/(scene.h+footerHeight(e,scene.w));
  let dpi = Infinity;
  scene.boxes.forEach((box,i) => {
    const slot=e.slots[i], asset=assets[slot?.asset];
    if (!asset) return;
    const crop=fittedPhoto(box,asset,slot);
    dpi=Math.min(dpi,25.4*crop.w/(box.w*scaleX),25.4*crop.h/(box.h*scaleY));
  });
  return Number.isFinite(dpi) ? Math.round(dpi) : 0;
}

function heading(text,font,x,y,width,size,ink,outlined=false) {
  if (!text) return '';
  return `<text x="${x}" y="${y}" font-family="${font}" font-weight="700" font-size="${size}" textLength="${width}" lengthAdjust="spacingAndGlyphs" fill="${outlined?'none':ink}"${outlined?' stroke="'+ink+'" stroke-width=".8"':''}>${esc(text)}</text>`;
}
let serial=0;
export function photoTemplateMarkup(e,assets,{demo=false, editable=false, focusLetter}={}) {
  if(e.layout==='collage') return collageMarkup(e,assets,demo?demoPhoto:null);
  const scene = composition(e), footer = footerHeight(e,scene.w), height=scene.h+footer;
  const focus = editable && e.layout === 'letters' && scene.boxes[focusLetter];
  const key = 'photo-print-'+(++serial), ink=esc(e.ink);
  let markup = '';
  if (e.layout === 'archive') markup+=heading(e.word,headingFont(e),0,54,360,61,ink);
  if (e.layout === 'strip') markup+=heading(e.word,headingFont(e),0,72,360,94,ink);
  if (e.layout === 'poster') {
    for (let i=0;i<3;i++) markup+=heading(e.word,headingFont(e),0,38+i*38,360,49,ink,i>0);
  }
  if (e.mono) markup+=`<defs><filter id="${key}-bw" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter></defs>`;
  const stroke = e.layout === 'letters' && e.outlineWidth
    ? ` stroke="${ink}" stroke-width="${e.outlineWidth}" stroke-linejoin="round"` : '';
  const letterFill = esc(e.letterColor || e.ink);
  for (const mark of focus ? [] : scene.hyphens || []) {
    markup += `<path d="${mark.path}" transform="${mark.transform}" fill="${letterFill}"${stroke}/>`;
  }
  const sources = new Map();
  scene.boxes.forEach((b,i) => {
    if (focus && b !== focus) return;
    const slot=e.slots[i], asset=assets[slot?.asset] || (demo ? demoPhoto(e,i) : null);
    if (!asset) return;
    // Один снимок может заполнять много букв. В SVG встраиваем оригинал один раз.
    const source = slot?.asset || asset.src;
    if (!sources.has(source)) {
      const id = key + '-img-' + sources.size;
      sources.set(source, id);
      markup += `<defs><image id="${id}" width="${asset.w}" height="${asset.h}" href="${esc(asset.src)}"/></defs>`;
    }
    const filter = e.mono ? ` filter="url(#${key}-bw)"` : '';
    const marker = editable ? ` data-photo-slot="${i}"` : '';
    const cropId = focus ? ` id="${key}-crop"` : '';
    const rotation = photoRotation(asset, slot);
    const transform = rotation ? ` transform="${rotation}"` : '';
    let image = `<svg${marker}${cropId} x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" viewBox="${photoCropViewBox(b,asset,slot)}" preserveAspectRatio="none" overflow="hidden"><use href="#${sources.get(source)}"${transform}${filter}/></svg>`;
    if (b.path) {
      const clip = key + '-' + i;
      const shape = `d="${b.path}" transform="${b.transform}"`;
      markup += `<defs><clipPath id="${clip}"><path ${shape}/></clipPath></defs>`;
      const base = e.letterColor || slot?.free ? `<path ${shape} fill="${letterFill}"/>` : '';
      const guide = focus ? `<use href="#${key}-crop" opacity=".25"/>` : '';
      image = `${guide}${base}<g clip-path="url(#${clip})">${image}</g>`;
      if (stroke) image += `<path ${shape} fill="none"${stroke}/>`;
      if (editable) image += `<rect data-letter-slot="${i}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent"/>`;
    }
    markup+=image;
  });
  if (focus) {
    const pad = (e.outlineWidth || 0) / 2;
    return `<svg width="100%" height="100%" viewBox="${focus.x-pad} ${focus.y-pad} ${focus.w+2*pad} ${focus.h+2*pad}">${markup}</svg>`;
  }
  if (footer) {
    const size=scene.w*.040, y=height-size*.23;
    const note=(value,x,baseline,width,anchor) => {
      if(!value) return '';
      const fit = Math.min(width,Array.from(value).length*size*.66);
      return `<text x="${x}" y="${baseline}" text-anchor="${anchor}" font-size="${size}" font-family="${e.captionFont || CAPTION_FONTS[0]}" font-weight="700" textLength="${fit}" lengthAdjust="spacingAndGlyphs" fill="${ink}">${esc(value)}</text>`;
    };
    if (e.layout === 'poster' && e.codeKind && e.codeKind !== 'none') {
      const pad = 6;
      const codeH = footer - 2*pad;
      const codeW = e.codeKind === 'qr' ? codeH : scene.w*.58;
      // При раздельной настройке ширины и высоты постера модули QR остаются квадратными на бумаге.
      const sx = e.w / scene.w, sy = e.h / height;
      const code = printCodeMarkup(e.codeKind, e.codeValue, 0, 0, codeW*sx, codeH*sy);
      markup += `<g transform="translate(0 ${scene.h+pad}) scale(${1/sx} ${1/sy})">${code}</g>`;
      const noteW = scene.w-codeW-2*pad;
      const center = scene.h+footer/2+size*.3;
      markup += note(e.caption, scene.w, center-(e.date ? size*.65 : 0), noteW, 'end');
      markup += note(e.date, scene.w, center+(e.caption ? size*.65 : 0), noteW, 'end');
    } else {
      markup += note(e.caption,0,y,scene.w*(e.date ? .63 : 1),'start');
      markup += note(e.date,scene.w,y,scene.w*(e.caption ? .32 : 1),'end');
    }
  }
  return `<svg x="${-e.w/2}" y="${-e.h/2}" width="${e.w}" height="${e.h}" viewBox="0 0 ${scene.w} ${height}" preserveAspectRatio="none" overflow="hidden">${markup}</svg>`;
}
