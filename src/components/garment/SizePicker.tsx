import { sizeLabels, sizeSummary, type Sizes } from '@/lib/order-options';
import './SizePicker.css';

export default function SizePicker({ ready, product, qty, value, onChange }: {
  ready: boolean; product: string; qty: number; value: Sizes; onChange: (value: Sizes) => void;
}) {
  const labels = sizeLabels(product);
  if (!labels.length) return null;
  const count = Object.values(value).reduce((a, b) => a + b, 0);
  const invalid = sizeSummary(product, value, qty) === null;
  return <fieldset class="garment-sizes" disabled={!ready} aria-busy={!ready}>
    <legend>{product === 'tshirt-kids' ? 'Рост, см' : qty === 1 ? 'Размер изделия' : 'Количество по размерам'}</legend>
    {qty === 1 ? <div class="garment-options">{labels.map(label =>
      <button key={label} type="button" aria-pressed={value[label] === 1}
        onClick={() => onChange(value[label] === 1 ? {} : { [label]: 1 })}>{label}</button>)}</div>
    : <div class="garment-grid">{labels.map(label => <label key={label}>{label}
      <input type="number" min="0" max={qty} step="1" inputMode="numeric" placeholder="0"
        value={value[label] ?? ''} onInput={e => {
          const input = e.currentTarget;
          const next = { ...value };
          if (input.value === '' || input.valueAsNumber === 0) delete next[label];
          else next[label] = input.valueAsNumber;
          onChange(next);
        }} /></label>)}</div>}
    <small role="status" class={invalid ? 'size-error' : ''}>
      {!ready ? 'Загружаем размеры…' : invalid ? 'Указано ' + count + ' из ' + qty + ' шт. Распределите весь тираж целыми числами.'
        : !count ? 'Если не уверены, подберём размер при согласовании.' : qty > 1 ? 'Распределено ' + qty + ' шт.' : 'Размер выбран'}
    </small>
  </fieldset>;
}
