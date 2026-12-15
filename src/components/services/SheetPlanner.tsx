import { useEffect, useRef, useState } from 'preact/hooks';
import { rub } from '@/data/pricing';
import { layout, printMm, sheet } from '@/lib/dtf-layout';
import './SheetPlanner.css';

interface Props {
  cost: (sheets: number) => number | undefined;
  onApply: (sheets: number, details: string) => void;
}

const fields = [
  { key: 'width', label: 'Ширина, см', mode: 'decimal' },
  { key: 'height', label: 'Высота, см', mode: 'decimal' },
  { key: 'copies', label: 'Принтов, шт.', mode: 'numeric' },
  { key: 'gap', label: 'Зазор, мм', mode: 'numeric' },
] as const;

const formatNumber = (value: number) => value.toLocaleString('ru-RU');
const whole = (value: string) => /^\d+$/.test(value.trim()) ? Number(value) : NaN;
export const dtfLayoutPrefix = (sheets: number) => 'Раскладка DTF на ' + formatNumber(sheets) + ' л., ';

export default function SheetPlanner({ cost, onApply }: Props) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ width: '5', height: '5', copies: '100', gap: '5' });

  useEffect(() => {
    const openFromHash = () => {
      if (panel.current && location.hash === '#raskladka') panel.current.open = true;
    };
    openFromHash();
    setOpen(panel.current?.open ?? false);
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const w = printMm(values.width);
  const h = printMm(values.height);
  const copies = whole(values.copies);
  const gap = whole(values.gap);
  const invalid = {
    width: !(w >= 10 && w <= sheet.h),
    height: !(h >= 10 && h <= sheet.h),
    copies: !(copies >= 1 && copies <= 100_000),
    gap: !(gap >= 0 && gap <= 30),
  };
  const error = invalid.width || invalid.height ? 'Укажите стороны от 1 до 38 см с точностью до 0,1 см.'
    : invalid.copies ? 'Введите целое число принтов от 1 до 100 000.'
    : invalid.gap ? 'Введите целый зазор от 0 до 30 мм.'
    : Math.min(w, h) > sheet.w ? 'Уменьшите одну из сторон до 28 см, чтобы принт поместился.'
    : '';
  const result = open && !error ? layout(w, h, gap, copies) : undefined;
  const total = result ? cost(result.sheets) : undefined;
  const capacity = result?.boxes.length ?? 0;
  const onFirst = Math.min(capacity, copies);

  function apply() {
    if (!result) return;
    if (panel.current) panel.current.open = false;
    const details = dtfLayoutPrefix(result.sheets) + formatNumber(copies) + ' шт. ' +
      formatNumber(w / 10) + ' × ' + formatNumber(h / 10) + ' см, зазор ' + gap + ' мм';
    onApply(result.sheets, details);
  }

  return <details class="sheet-plan" id="raskladka" ref={panel} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Сколько листов DTF понадобится для моих принтов?</summary>
    {open && <div class="sheet-plan-body">
      <div>
        <div class="sheet-plan-fields">
          {fields.map(({ key, label, mode }) => <label key={key}>
            {label}
            <input value={values[key]} inputMode={mode} aria-invalid={invalid[key] || undefined}
              onInput={event => setValues({ ...values, [key]: event.currentTarget.value })} />
          </label>)}
        </div>
        <div class="sheet-plan-result" role="status" aria-atomic="true">
          {result ? <>
            <strong>Листов — {formatNumber(result.sheets)} · {total === undefined ? 'стоимость по запросу' : rub(total)}</strong>
            <p>На одном листе до {formatNumber(capacity)} шт. На последнем листе {formatNumber(result.last)} шт.</p>
          </> : <p>{error}</p>}
        </div>
        {result && <button class="sheet-plan-apply" type="button" onClick={apply}>
          Использовать в расчёте
        </button>}
        <p class="sc-hint">Предварительная раскладка для одинаковых прямоугольников с поворотом на 90°. Мастерская проверит её по вашему макету.</p>
      </div>
      {result && <figure class="sheet-plan-figure">
        <div class="sheet-plan-preview" role="img" aria-label={'Раскладка первого листа, принтов ' + formatNumber(onFirst)}>
          {result.boxes.slice(0, onFirst).map(({ x, y, w, h }) =>
            <span key={x + '-' + y} style={{
              left: 100 * x / sheet.w + '%', top: 100 * y / sheet.h + '%',
              width: 100 * w / sheet.w + '%', height: 100 * h / sheet.h + '%',
            }} />)}
        </div>
        <figcaption class="sc-hint">Первый лист · 28 × 38 см</figcaption>
      </figure>}
    </div>}
  </details>;
}
