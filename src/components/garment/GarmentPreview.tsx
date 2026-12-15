import { useId } from 'preact/hooks';
import type { Choice } from '@/data/pricing';
import type { GarmentKind, Zone } from './garment-prints';
import './GarmentPreview.css';

type Props = { kind: GarmentKind | 'cotton'; product: string; zone?: Zone; format?: Choice; color?: Choice };
type Area = {
  view?: 'front' | 'back' | 'side' | 'shorts';
  x: number;
  y: number;
  maxWidth: number;
  maxHeight: number;
  scale?: number;
  angle?: number;
};

// Coordinates are percentages of each square image. The sleeve and hood areas
// stay inside the fabric panels, away from cuffs, pockets and the hood seam.
const areas: Record<Exclude<GarmentKind, 'own'> | 'cotton', Record<string, Area>> = {
  polo: {
    front: { x: 63, y: 40, maxWidth: 18, maxHeight: 24 },
    back: { view: 'back', x: 50, y: 46, maxWidth: 38, maxHeight: 45 },
  },
  hoodie: {
    front: { x: 50, y: 40, scale: .95, maxWidth: 33, maxHeight: 38 },
    back: { view: 'back', x: 50, y: 52, scale: .95, maxWidth: 38, maxHeight: 45 },
    sleeve: { x: 82.2, y: 58, scale: .95, maxWidth: 10, maxHeight: 30, angle: -17 },
    'right-sleeve': { x: 17.7, y: 58, scale: .95, maxWidth: 10, maxHeight: 30, angle: 17 },
    hood: { view: 'back', x: 39.5, y: 13.8, scale: .95, maxWidth: 12, maxHeight: 16, angle: -11 },
  },
  shopper: {
    front: { x: 50, y: 68, scale: 1.36, maxWidth: 47, maxHeight: 49 },
    back: { view: 'back', x: 50, y: 68, scale: 1.36, maxWidth: 47, maxHeight: 49 },
  },
  cap: {
    front: { x: 50, y: 39, maxWidth: 51, maxHeight: 28 },
    side: { view: 'side', x: 62, y: 50, maxWidth: 25, maxHeight: 13 },
    back: { view: 'back', x: 50, y: 42, maxWidth: 27, maxHeight: 10 },
  },
  workwear: {
    front: { x: 64.7, y: 42.4, scale: .95, maxWidth: 13, maxHeight: 12.5 },
    back: { view: 'back', x: 50.2, y: 46, scale: .95, maxWidth: 38, maxHeight: 48 },
    sleeve: { x: 81.4, y: 53, scale: .95, maxWidth: 10, maxHeight: 29, angle: -17 },
  },
  sport: {
    front: { x: 61, y: 31, scale: 1.02, maxWidth: 19, maxHeight: 26 },
    back: { view: 'back', x: 50.2, y: 45, scale: 1.02, maxWidth: 38, maxHeight: 48 },
    shorts: { view: 'shorts', x: 68, y: 63, scale: 1.38, maxWidth: 24, maxHeight: 25 },
  },
  cotton: {
    front: { x: 50, y: 45, scale: 1.09, maxWidth: 36, maxHeight: 43 },
    back: { view: 'back', x: 50, y: 44, scale: 1.09, maxWidth: 36, maxHeight: 43 },
    left: { x: 84.5, y: 35.5, scale: 1.09, maxWidth: 11, maxHeight: 17, angle: -33 },
    right: { x: 15, y: 35.5, scale: 1.09, maxWidth: 11, maxHeight: 17, angle: 33 },
  },
};

function frameSize(area: Area, format: Choice, isCap: boolean) {
  if (isCap) return { width: area.maxWidth, height: area.maxHeight };
  const dimensions = format.hint?.match(/([\d,.]+)\s*×\s*([\d,.]+)/);
  const width = dimensions ? Number(dimensions[1].replace(',', '.')) : 10;
  const height = dimensions ? Number(dimensions[2].replace(',', '.')) : 15;
  const scale = Math.min(area.scale ?? 1, area.maxWidth / width, area.maxHeight / height);
  return { width: width * scale, height: height * scale };
}

export default function GarmentPreview({ kind, product, zone, format, color }: Props) {
  const filterId = useId();
  const model = product === 'tshirt-unisex' || product === 'tshirt-sub' ? 'cotton' : kind === 'own' ? 'hoodie' : kind;
  const centeredPolo = model === 'polo' && zone?.id === 'front' && format && format.id !== 'a6';
  const area: Area = centeredPolo
    ? { x: 50, y: 55, maxWidth: 32, maxHeight: 36 }
    : areas[model][zone?.id ?? 'front'] ?? areas[model].front;
  const view = area.view ?? 'front';
  const src = `/img/catalog/previews/${model}-${view}.webp`;
  const isCap = kind === 'cap';
  const frame = zone && format ? frameSize(area, format, isCap) : undefined;
  const tint = product === 'shopper-sub' ? '#e7dbc0' : color?.id !== 'white' ? color?.swatch : undefined;
  const channels = tint?.slice(1).match(/../g)?.map(hex => {
    const tone = parseInt(hex, 16) / 255;
    // Match the T-shirt preview's fabric tint and retain definition in the folds.
    const slope = .48 + .75 * tone;
    return { slope, intercept: tone - .9 * slope };
  });

  return <div class="tc-stage gc-stage" aria-hidden="true">
    {channels && <svg width="0" height="0" class="gc-tint-defs">
      <defs><filter id={filterId} color-interpolation-filters="sRGB">
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncR type="linear" {...channels[0]} /><feFuncG type="linear" {...channels[1]} /><feFuncB type="linear" {...channels[2]} />
        </feComponentTransfer>
      </filter></defs>
    </svg>}
    <div class="gc-preview-photo" key={src}>
      <img src={src} alt="" width={720} height={720} decoding="async" loading="lazy"
        style={channels ? { filter: `url("#${filterId}")` } : undefined} />
      {channels && isCap && view === 'back' && <img class="gc-cap-clasp" src={src} alt="" width={720} height={720} decoding="async" loading="lazy" />}
      {frame && <span key={`${zone?.id}-${format?.id}`} class="gc-print-frame" style={{
        left: `${area.x}%`, top: `${area.y}%`, width: `${frame.width}%`, height: `${frame.height}%`,
        '--gc-angle': `${area.angle ?? 0}deg`,
      }}>{!isCap && <b>{format?.label}</b>}</span>}
    </div>
  </div>;
}
