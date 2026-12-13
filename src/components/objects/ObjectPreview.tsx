import { useId, useState } from 'preact/hooks';
import { MODELS, type CalendarType } from '@/components/calendar/calendar-geometry';
import type { Product, Selection } from '@/data/pricing';
import { objectGroups, type ObjectKind } from './object-model';

interface PreviewProps { kind: ObjectKind; product: Product; selection: Selection }
const value = (selection: Selection, id: string) => String(selection.options[id] ?? '');
const number = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
const art = '#c8ff00';

function CoastPrint({ x, y, width, height, dark = false }: { x: number; y: number; width: number; height: number; dark?: boolean }) {
  return <svg x={x} y={y} width={width} height={height} viewBox="0 0 100 62">
    <circle cx="27" cy="33" r="21" fill={art} />
    <g stroke={dark ? '#fff' : '#171717'} fill="none" stroke-linecap="round">
      <path stroke-width="3.5" d="M11 9q23 22 41 19 16-3 36-18M29 17q13 28 31 15l10 .5" />
      <path stroke-width="1.4" d="M0 43q15-5 33 0t36 0 31 0M1 50q17-4 34 0t36 0 27-.5M10 56q14-3 28 .5t41-1" />
    </g>
  </svg>;
}

export function mugPhoto(product: Product, selection: Selection, hot: boolean) {
  const variant = value(selection, 'variant');
  const model = { 'coffee-set': 'coffee', 'beer-mug': 'beer', 'mug-big': 'large' }[product.id];
  if (model) return model;
  if (variant === 'chameleon') return hot ? 'heated' : 'cold';
  const group = { color: 'inner', glitter: 'glitter', marble: 'marble', gold: 'surface' }[variant];
  return group ? group + '-' + value(selection, group) : 'white';
}

function Badge({ product, selection, back }: { product: Product; selection: Selection; back: boolean }) {
  const diameter = Number(value(selection, 'variant').replace('d', '')) || 38;
  const roll = product.id === 'badge-roll';
  const radius = diameter * 1.7;
  const shape = useId() + '-badge';
  return <>
    <defs><radialGradient id={shape} cx=".28" cy=".18"><stop stop-color="#fcfcfc" /><stop offset="1" stop-color="#a6a6a6" /></radialGradient></defs>
    <ellipse cx="180" cy="248" rx={radius * .92} ry={6} fill="#000" opacity=".13" />
    <g class="oc-badge-geometry">
      <circle cx="180" cy="130" r={radius + 3} fill="#aaa" stroke="#707070" />
      <circle cx="180" cy="130" r={radius} fill={back ? 'url(#' + shape + ')' : roll ? art : '#e9e9e9'} stroke="#5e5e5e" />
      <circle cx="180" cy="130" r={radius - 5} fill="none" stroke={back ? '#f4f4f4' : '#1c1c1c'} stroke-opacity=".32" />
      {back ? roll ? <g transform="translate(180 130)" stroke="#4e4e4e" stroke-width="3" fill="#e1e1e1">
        <rect x={-radius * .57} y="-8" width={radius * 1.14} height="15" rx="4" />
        <path d={"M" + (-radius * .49) + " 3H" + (radius * .41) + "q8 0 4-7"} fill="none" />
      </g> : <g transform="translate(180 130)" fill="#c7c7c7" stroke="#4d4d4d" stroke-width="1.8">
        <path d="M-4 0c-19-24-29 3-13 12 5 3 10 1 17-7 7 8 12 10 17 7C33 3 23-24 4 0Z" />
        <circle r="6" fill="#f5f5f5" />
      </g> : <svg x={180 - radius * .81} y={130 - radius * .81} width={radius * 1.62} height={radius * 1.62} viewBox="0 0 100 100">
        <path d="M50 0l13 35 37 2-29 24 9 37-30-21-30 21 9-37L0 37l37-2Z" fill="#171717" />
        {!roll && <path d="M50 24l8 20 21 1-16 14 5 21-18-12-18 12 5-21-16-14 21-1Z" fill={art} />}
      </svg>}
    </g>
    <path d={"M" + (180 - radius) + " 263h" + radius * 2} stroke="#6a6a6a" />
    <path d={"M" + (180 - radius) + " 258v10M" + (180 + radius) + " 258v10"} stroke="#6a6a6a" />
  </>;
}

function StickerUnit({ x, y, w, h, complex, fill, glossy, motif = 0 }: {
  x: number; y: number; w: number; h: number; complex: boolean; fill: string; glossy: boolean; motif?: number;
}) {
  const path = 'M8 43 20 36 15 22 31 19 40 3 52 16 68 8 73 24 91 23 86 42 99 53 84 65 89 84 70 82 61 96 48 83 32 95 27 80 10 83 16 65 2 56Z';
  return <svg x={x} y={y} width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">
    {complex ? <path d={path} fill={fill} stroke="#aaa" stroke-width="1.5" /> :
      <rect x="1" y="1" width="98" height="98" rx="11" fill={fill} stroke="#aaa" stroke-width="1.5" />}
    {motif % 3 === 0 ? <path d="M57 18 28 54h22L41 82l32-41H52Z" fill="#151515" /> :
      motif % 3 === 1 ? <g stroke="#171717" stroke-width="4" stroke-linecap="round">
        <path fill="white" d="M18 51q32-32 64 0-32 27-64 0Z" />
        <circle cx="50" cy="49" r="13" fill={art} />
        <circle cx="50" cy="49" r="4" fill="#171717" />
        <path d="M25 40l-5-6m16 0-3-6m17 4v-8m13 10 4-7m7 12 6-5" />
      </g> : <path fill="#171717" d="M52 11q1 24 6 28t28 12q-23 3-29 10t-5 27q-5-23-11-28t-27-9q24-4 29-10t9-30Z" />}
    {glossy && <path d="M15 35Q22 17 52 17" fill="none" stroke="#fff" stroke-width="3" opacity=".8" stroke-linecap="round" />}
  </svg>;
}

function Stickers({ product, selection }: { product: Product; selection: Selection }) {
  const pack = product.id === 'sticker-pack' || product.id === 'vinyl-pack';
  const sample = product.id === 'sticker-set';
  const sheet = product.id === 'vinyl-pack';
  const large = value(selection, 'variant') === 'a5';
  const complex = value(selection, 'cut') === 'complex';
  const glossy = value(selection, 'film') !== 'matte';
  const custom = selection.options.layout?.includes('custom');
  const w = selection.dims.w ?? 3;
  const h = selection.dims.h ?? 3;
  const fitted = Math.min(184 / w, 162 / h) * Math.min(1, .54 + Math.sqrt(w * h) / 20);
  const count = sheet ? 6 : Number(value(selection, 'count')) || 3;
  const columns = count === 3 || count > 8 ? 3 : 2;
  const rows = Math.ceil(count / columns);
  const paperW = sheet ? (large ? 142 : 111) : 147;
  const paperH = sheet ? (large ? 203 : 163) : 187;
  return <>
    <path stroke="#dedede" stroke-width="1" d="M65 60h230M65 100h230M65 140h230M65 180h230M65 220h230M100 45v190m40-190v190m40-190v190m40-190v190m40-190v190" />
    {pack ? <>
      <rect x={180 - paperW / 2 + 5} y={140 - paperH / 2 + 5} width={paperW} height={paperH} fill="#c9c9c9" />
      <rect x={180 - paperW / 2} y={140 - paperH / 2} width={paperW} height={paperH} fill="#fafafa" stroke="#a9a9a9" />
      {Array.from({ length: count }, (_, i) => {
        const cellW = (paperW - 18) / columns;
        const cellH = (paperH - 18) / rows;
        const fit = Math.min(cellW * .81 / w, cellH * .8 / h);
        const sampleW = custom ? cellW * (i % 2 ? .54 : .9) : w * fit;
        const sampleH = custom ? cellH * (i % 3 ? .57 : .86) : h * fit;
        return <StickerUnit key={i} x={189 - paperW / 2 + i % columns * cellW + (cellW - sampleW) / 2}
          y={149 - paperH / 2 + Math.floor(i / columns) * cellH + (cellH - sampleH) / 2}
          w={sampleW} h={sampleH} complex={complex || sheet && i % 2 === 1} fill={i % 3 === 0 ? art : '#d7d7d7'} glossy={glossy} motif={i} />;
      })}
    </> : sample ? <>
      <StickerUnit x={87} y={89} w={104} h={104} complex={false} fill="#d9d9d9" glossy />
      <StickerUnit x={172} y={119} w={103} h={103} complex={false} fill={art} glossy motif={1} />
      <StickerUnit x={133} y={59} w={103} h={103} complex={false} fill="#f1f1f1" glossy motif={2} />
    </> : <StickerUnit x={180 - w * fitted / 2} y={140 - h * fitted / 2} w={w * fitted} h={h * fitted} complex={complex} fill={art} glossy={glossy} />}
  </>;
}

function Months({ x, y, w, h, cols = 1, rows = 1 }: { x: number; y: number; w: number; h: number; cols?: number; rows?: number }) {
  const cellW = w / cols;
  const cellH = h / rows;
  return <g fill="#929292">
    {Array.from({ length: cols * rows }, (_, i) => {
      const tx = x + i % cols * cellW;
      const ty = y + Math.floor(i / cols) * cellH;
      return <g key={i} transform={'translate(' + tx + ' ' + ty + ')'}>
        <rect width={cellW * .53} height={Math.min(3, cellH * .14)} fill="#202020" />
        {[.23, .41, .59, .77].map(offset => <path key={offset} d={'M0 ' + cellH * offset + 'H' + cellW * .86}
          stroke="#a8a8a8" stroke-width=".9" stroke-dasharray="2 2" />)}
      </g>;
    })}
  </g>;
}

function Calendar({ product, selection, back }: { product: Product; selection: Selection; back: boolean }) {
  const variant = value(selection, 'variant');
  const strip = value(selection, 'strip');
  const fold = selection.options.fold?.includes('fold');
  const model = (MODELS[value(selection, 'model') as CalendarType] ?? MODELS.midi3);
  const qtr = product.id === 'cal-quarterly';
  const desk = product.id === 'cal-desk';
  const pocket = product.id === 'cal-pocket';
  const poster = product.id === 'cal-wall' && variant === 'poster';
  const width = qtr ? model.headerW * .27 : desk ? 172 : pocket ? 140 : variant === 'flip-a4' ? 108 : 134;
  const height = qtr ? (model.headerH + model.blocks * model.blockH + model.adH * (model.adEach ? model.blocks : 1)) * .27 :
    desk ? 101 : pocket ? 90 : variant === 'flip-a4' ? 144 : 199;
  const x = 180 - width / 2;
  const y = 140 - height / 2;
  const header = qtr ? model.headerH * .27 : desk ? 30 : pocket ? 23 : poster ? 80 : 44;
  const monthBlocks = qtr ? model.blocks : 1;
  const block = qtr ? model.blockH * .27 : (height - header);
  const ad = qtr ? model.adH * .27 : 0;
  return <>
    <ellipse cx="185" cy="266" rx={width * .67} ry="7" fill="#000" opacity=".1" />
    {desk && <path d={"M" + x + " " + y + "l-22 " + height + "h22Z"} fill="#c7c7c7" stroke="#9a9a9a" />}
    <rect x={x + 5} y={y + 5} width={width} height={height} fill="#ccc" />
    <rect x={x} y={y} width={width} height={height} fill="#fefefe" stroke="#9e9e9e" />
    {pocket && !back ? <>
      <rect x={x + 4} y={y + 4} width={width - 8} height={height - 8} fill={art} />
      <CoastPrint x={x + 13} y={y + 16} width={70} height={52} />
      <text x={x + 94} y={y + 63} font-size="16" font-weight="750" fill="#171717">2027</text>
    </> : <>
      <rect x={x + 4} y={y + 4} width={width - 8} height={header - 6} fill={art} />
      <text x={x + 12} y={y + Math.min(32, header - 5)} font-size={pocket ? 12 : 20} font-weight="750" fill="#171717">2027</text>
      {Array.from({ length: monthBlocks }, (_, i) => {
        const top = y + header + i * (block + (model.adEach ? ad : 0));
        return <g key={i}>
          <Months x={x + 7} y={top + 6} w={width - 14} h={block - 9}
            cols={pocket ? 4 : poster ? 3 : model.trio && qtr ? 3 : 1} rows={pocket ? 3 : poster ? 4 : 1} />
          {qtr && (model.adEach || i === monthBlocks - 1) && <>
            <rect x={x + 1} y={top + block} width={width - 2} height={ad - 1} fill="#e7e7e7" />
            <path d={"M" + (x + 7) + " " + (top + block + ad / 2) + "h" + (width * .47)} stroke="#757575" stroke-width="1.5" />
          </>}
          {(qtr || variant.startsWith('flip') || variant === 'tearoff') && <path
            d={"M" + (x + 5) + " " + (top + 2) + "h" + (width - 10)} stroke="#333" stroke-width="2.5" stroke-dasharray="2 3" />}
        </g>;
      })}
    </>}
    {qtr && fold && <path d={"M" + (x + width - 12) + " " + y + "h12v12Z"} fill="#c8c8c8" />}
    {qtr && strip && strip !== 'none' && <rect x={x - 2} y={y - 3} width={width + 4} height="5"
      fill={strip === 'gold' ? '#b29143' : '#b7b9bb'} stroke="#737373" stroke-width=".8" />}
  </>;
}

export default function ObjectPreview({ kind, product, selection }: PreviewProps) {
  const [alternate, setAlternate] = useState(false);
  const groups = objectGroups(product, selection);
  const labels = groups.flatMap(group => group.choices.filter(choice => choice.id === selection.options[group.id]).map(choice => choice.label));
  const mugChameleon = kind === 'mugs' && value(selection, 'variant') === 'chameleon';
  const pocket = product.id === 'cal-pocket';
  const flip = kind === 'badges' || pocket || mugChameleon;
  const button = mugChameleon ? 'Показать горячую кружку' : kind === 'badges' ? 'Показать крепление' : 'Показать оборот';
  const caption = kind === 'mugs' ? mugChameleon ? alternate ? 'Горячая · рисунок виден' : 'Холодная · рисунок скрыт' : product.id === 'mug' ? labels.at(-1) ?? 'Белая' : product.name :
    kind === 'badges' ? 'Ø ' + (labels[0] ?? '') + ' · ' + (product.id === 'badge-roll' ? 'Булавка' : 'Цанга') :
    kind === 'stickers' ? selection.options.layout?.includes('custom') ? 'Разные размеры' :
      (product.dims?.length ? number(selection.dims.w) + ' × ' + number(selection.dims.h) + ' см' : labels[0] ?? '3 × 3 см') :
      labels[0] ?? 'Сетка на 2027 год';
  return <figure class={'oc-figure oc-figure--' + kind}>
    <div class="oc-stage">
      {kind === 'mugs' ? <img class="oc-art oc-mug-photo" alt={caption} src={'/img/mug-finishes/' + mugPhoto(product, selection, alternate) + '.png'} width="480" height="480" /> : <svg viewBox="0 0 360 280" aria-hidden="true" class="oc-art">
        {kind === 'badges' && <Badge product={product} selection={selection} back={alternate} />}
        {kind === 'stickers' && <Stickers product={product} selection={selection} />}
        {kind === 'calendars' && <Calendar product={product} selection={selection} back={alternate} />}
      </svg>}
    </div>
    <figcaption>
      <div><strong>{caption}</strong><span>{kind === 'badges' ? alternate ? 'Вид с обратной стороны' : 'Пример оформления' : kind === 'mugs' ? product.id === 'coffee-set' ? 'Печать только на чашке' : 'Пример модели' : 'Схема изделия'}</span></div>
      {flip && <button type="button" aria-pressed={alternate} onClick={() => setAlternate(state => !state)}>{button}</button>}
    </figcaption>
  </figure>;
}
