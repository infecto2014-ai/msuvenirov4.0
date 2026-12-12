import { MASKS } from './library.js';

const decorations = [
  ['instant','Моментальный снимок','rect','полароид'],
  ['film','Плёнка','rect','кино'],
  ['stamp','Марка','rect','почта'],
  ['corners','Уголки','rect','бумага'],
  ['tape','Скотч','rect','лента'],
  ['double','Двойной контур','rounded','линия'],
  ['laurel','Венок','ellipse','лавр'],
  ['stardust','Звёзды','ellipse','искра звезда'],
];
export const FRAMES = [
  ...MASKS.map(({kind,title},i)=>({id:kind,kind,title,categories:[['Основные','Геометрия','Мягкие формы','Акцентные'][i<10?0:1+Math.floor((i-10)/6)]]})),
  ...decorations.map(([id,title,kind,tag])=>({id,title,kind,tags:[tag],categories:['С декором'],frameId:id})),
];

export function framePatch(frame) {
  return frame ? {mask:frame.kind,frameId:frame.frameId || null} : {mask:null,frameId:null,border:null};
}

const repeat = (n, fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
const star = '<path fill="#ffd349" stroke="#382353" stroke-width=".7" d="M0 -7Q1 -1 6 0Q1 1 0 7Q-1 1 -6 0Q-1 -1 0 -7Z"/>';
const art = {
  instant:()=>'<path fill="#fffcf2" fill-rule="evenodd" d="M0 0H100V100H0Z M5 5H95V81H5Z"/>',
  film:()=>'<path fill="#211e25" d="M0 0H100V11H0Z M0 89H100V100H0Z"/>'+
    repeat(10,i=>[3,92].map(y=>`<rect x="${2+i*10}" y="${y}" width="6" height="5" rx="1" fill="#fff5da"/>`).join('')),
  stamp:()=>'<rect width="100" height="100" fill="none" stroke="#fff4e1" stroke-width="14"/><rect x="4" y="4" width="92" height="92" stroke="#9e2733" fill="none" stroke-width="1.5" stroke-dasharray="3 2"/>',
  corners:()=>repeat(4,i=>`<path transform="rotate(${i*90} 50 50)" fill="#fff3cd" stroke="#b69669" stroke-width=".7" d="M0 0H23L0 23Z"/>`),
  tape:()=>repeat(2,i=>`<path transform="rotate(${i*180} 50 50)" d="M0 16L16 0H34L0 34Z" fill="#ffe2a6" opacity=".92"/>`),
  double:()=>[2,6].map((v,i)=>`<rect x="${v}" y="${v}" width="${100-2*v}" height="${100-2*v}" rx="${20-v}" stroke="${i?'#fff5cf':'#342653'}" stroke-width="${i?1.5:4}" fill="none"/>`).join(''),
  laurel:()=>repeat(2,j=>`<g transform="translate(${j*100} 0) scale(${j?-1:1} 1)">`+
    repeat(13,i=>`<path transform="rotate(${i*12+4} 50 50)" d="M50 97Q43 98 39 90Q48 88 50 97Z" fill="${i%2?'#f7d67a':'#ffeeb9'}" stroke="#745327" stroke-width=".6"/>`)+'</g>'),
  stardust:()=>repeat(15,i=>`<g transform="rotate(${i*24} 50 50) translate(50 8) scale(${[1,.5,.75][i%3]})">${star}</g>`),
};
export const validFrame = id => Object.hasOwn(art,id);
export function frameMarkup(id,w,h) {
  if (!validFrame(id)) return '';
  return `<g transform="translate(${-w/2} ${-h/2}) scale(${w/100} ${h/100})">${art[id]()}</g>`;
}
