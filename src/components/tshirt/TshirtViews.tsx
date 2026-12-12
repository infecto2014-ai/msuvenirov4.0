import { dtfPrint } from '@/data/pricing';
import { places, type Print, type TshirtConfig } from '@/lib/tshirt-order';
import '@/styles/print-views.css';

type Photo = { src: string; srcSet: string[]; width: number; height: number };
type StageProps = { front: Photo; back: Photo; tinted: boolean; fabric: string; print?: Print; compact?: boolean };
type Props = Omit<StageProps, 'print' | 'compact'> & {
  prints: TshirtConfig['prints'];
  active: number;
  onSelect: (index: number) => void;
};

function TshirtStage({ front, back, tinted, fabric, print, compact }: StageProps) {
  const format = dtfPrint[print?.format ?? 'a6'];
  const [width, height] = format.size.split(' ')[0].split('×').map(Number);
  const previewSide = print?.place === 'back' ? 'back' : 'front';
  const frames = !print ? [] : print.place === 'both' ? ['left', 'right'] : [print.place];
  const sides = compact ? [previewSide] : (['front', 'back'] as const);
  const sizes = compact ? '(max-width: 767px) 48vw, 18vw' : '(max-width: 767px) 70vw, 32vw';

  return <div class="tc-stage" aria-hidden="true">
    <div class="tc-turn" data-show={previewSide}>
      {sides.map(side => {
        const { src, srcSet, width: photoWidth, height: photoHeight } = side === 'front' ? front : back;
        return <div key={side} class="tc-face" data-side={side}>
          <img key={fabric} src={src} srcSet={srcSet.join(', ')} width={photoWidth} height={photoHeight}
            style={{ filter: tinted ? 'url(#tc-fabric)' : undefined }} sizes={sizes} alt="" decoding="async" loading="lazy" />
          {side === previewSide && frames.map(place => <span key={place + '-' + format.label} class="tc-frame" data-place={place}
            style={{ width: (width / 52 * 57) + '%', aspectRatio: width + '/' + height }}><b>{format.label}</b></span>)}
        </div>;
      })}
    </div>
  </div>;
}

export default function TshirtViews({ prints, active, onSelect, ...photos }: Props) {
  if (prints.length < 2) return <TshirtStage {...photos} print={prints[active]} />;

  return <div class="calc-print-views" role="group" aria-label="Предпросмотр принтов">
    {prints.map((print, index) => <div class="calc-print-view" key={index}>
      <TshirtStage {...photos} print={print} compact />
      <button type="button" aria-pressed={index === active} onClick={() => onSelect(index)}>
        {index + 1}. {places[print.place]} · {dtfPrint[print.format].label}
      </button>
    </div>)}
  </div>;
}
