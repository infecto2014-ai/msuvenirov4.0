import { useId } from 'preact/hooks';
import { SHAPES } from '@/data/garments/shapes';
import type { Choice } from '@/data/pricing';
import type { GarmentKind, Zone } from './garment-prints';

type Props = { kind: GarmentKind; product: string; zone?: Zone; format?: Choice; color?: Choice };

const capOutline = {
  front: 'M-17 29C-16 2 2-15 26-15S68 2 69 29Q49 44 26 44T-17 29Z',
  side: 'M-15 29C-15 2 5-15 26-15C54-15 63 6 65 29Q19 38-15 29Z',
  back: 'M-17 36C-17 6 2-15 26-15S69 6 69 36H41C40 16 12 16 11 36Z',
};
const capExtra = {
  front: 'M-17 30Q-23 39-14 48Q26 58 66 48Q75 39 69 30M26-15V26',
  side: 'M65 29Q83 36 77 43Q54 49 34 34',
  back: 'M11 36H41M26-15V18',
};
const shorts = 'M-2 1H54L60 55H30L26 29L22 55H-8ZM-3 7H55';
const jacket = 'M17 0H35L48 3L69 48L59 54L52 36V67H0V36L-7 54L-17 48L4 3Z';

export default function GarmentPreview({ kind, product, zone, format, color }: Props) {
  const clipId = useId();
  const place = zone?.id ?? 'front';
  const cap = kind === 'cap';
  const capSide = place === 'side' || place === 'back' ? place : 'front';
  const shape = kind === 'hoodie' ? SHAPES.hoodie : kind === 'shopper' ? SHAPES.shopper : SHAPES.tshirt;
  const isShorts = place === 'shorts';
  const isBack = place === 'back';
  const outline = cap ? capOutline[capSide] : isShorts ? shorts : kind === 'workwear' ? jacket : shape.path;
  const seams = cap ? capExtra[capSide] :
    kind === 'hoodie' && isBack ? shape.extra.split('ZM')[0] + 'Z' :
      kind === 'workwear' ? (isBack ? 'M4 3L0 36M48 3L52 36' : 'M17 0L26 11L35 0M26 11V67M7 24H19M33 24H45') :
        kind === 'sport' && !isShorts && isBack ? 'M18 2Q26 5 34 2' : shape.extra;
  const swatch = color?.swatch ?? (product === 'shopper-sub' ? '#ebdfc4' : '#fafafa');
  const coordinates = (format?.hint ?? '').match(/([\d,.]+)\s*×\s*([\d,.]+)/);
  const w = coordinates ? Number(coordinates[1].replace(',', '.')) : 10;
  const h = coordinates ? Number(coordinates[2].replace(',', '.')) : 15;
  const detail = ['sleeve', 'hood', 'shorts'].includes(place);
  const width = cap ? (isBack ? 16 : 23) : detail ? Math.min(w * .75, place === 'hood' ? 12 : 14) : w;
  const height = cap ? (isBack ? 6 : 12) : detail ? width * h / w * (place === 'hood' ? .52 : .8) : h;
  const x = place === 'sleeve' ? (kind === 'sport' ? 57 : 53) : place === 'shorts' ? 42 : shape.center;
  const top = kind === 'shopper' ? Math.min(shape.top, Math.max(0, (42 - height) / 2)) : shape.top;
  const y = cap ? (isBack ? 10 : 16) : place === 'hood' ? -1 : place === 'shorts' ? 23 : place === 'sleeve' ? (kind === 'sport' ? 14 : 20) : top + height / 2;
  const viewBox = cap ? '-26 -22 108 87' : shape.viewBox;
  const hood = kind === 'hoodie' ? shape.extra.split('ZM')[0] + 'Z' : undefined;

  return <div class="tc-stage gc-stage" aria-hidden="true">
    <svg viewBox={viewBox} focusable="false">
      <defs><clipPath id={clipId}><path d={outline} />{hood && <path d={hood} />}</clipPath></defs>
      <g key={`${place}-${product}`} class="gc-preview-shape">
        <path class="gc-outline" d={outline} style={{ fill: swatch }} />
        {hood && <path class="gc-outline" d={hood} style={{ fill: swatch }} />}
        {seams && <path class="gc-seam" d={seams} fill="none" />}
      </g>
      {zone && format && <g class="gc-print-frame" clipPath={`url(#${clipId})`}>
        <rect x={x - width / 2} y={y - height / 2} width={width} height={height} rx=".7" />
        {!detail && <text x={x} y={y} dominantBaseline="central" textAnchor="middle" fontSize={Math.min(width, height) * .32}>{format.label}</text>}
      </g>}
    </svg>
  </div>;
}
