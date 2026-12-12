import type { Choice } from '@/data/pricing';
import type { GarmentKind, Zone } from './garment-prints';
import GarmentPreview from './GarmentPreview';
import '@/styles/print-views.css';

type Props = {
  kind: GarmentKind | 'cotton';
  product: string;
  color?: Choice;
  prints: { zone: Zone; format: Choice }[];
  active: number;
  onSelect: (index: number) => void;
};

export default function GarmentViews({ prints, active, onSelect, ...garment }: Props) {
  if (prints.length < 2) return <GarmentPreview {...garment} zone={prints[active]?.zone} format={prints[active]?.format} />;

  return <div class="calc-print-views" role="group" aria-label="Предпросмотр принтов">
    {prints.map(({ zone, format }, index) => <div class="calc-print-view" key={index}>
      <GarmentPreview {...garment} zone={zone} format={format} />
      <button type="button" aria-pressed={index === active} onClick={() => onSelect(index)}>
        {index + 1}. {zone.label} · {format.label}
      </button>
    </div>)}
  </div>;
}
