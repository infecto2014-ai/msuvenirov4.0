import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { rub } from '@/data/pricing';
import { CALC_APPLY_EVENT, type CalcApplyDetail } from '@/lib/calc-preset';
import {
  estimateAmount, estimateQuantity, flyerRunError, openOrder, removeFromEstimate,
  setEstimateQty, shopperRunError, type EstimateItem,
} from '@/lib/estimate';
import DesignLink from './DesignLink';
import './CalculatorEstimate.css';

type Props = {
  items: EstimateItem[];
  editingId: string;
  onQuantity: (qty: number) => void;
  canEdit: (item: EstimateItem) => boolean;
  onEdit?: (preset: CalcApplyDetail, id: string) => void;
};

function restore(preset: CalcApplyDetail, itemId: string) {
  window.dispatchEvent(new CustomEvent(CALC_APPLY_EVENT, { detail: { ...preset, itemId } }));
}

export default function CalculatorEstimate({ items, editingId, onQuantity, canEdit, onEdit = restore }: Props) {
  const [removing, setRemoving] = useState('');
  const [error, setError] = useState('');
  const summary = useRef<HTMLElement>(null);
  const current = items.find(row => row.id === editingId);
  const previous = useRef(current);
  // A change in the list or order dialog must not be overwritten on the next save.
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = current;
    if (current && current.id === last?.id && current.qty !== last.qty) onQuantity(current.qty);
  }, [current]);

  if (!items.length) return null;
  const partial = items.some(row => row.note) && items.some(row => !row.note);
  const invalid = items.some(row => flyerRunError(row) || shopperRunError(row));

  function remove(id: string) {
    try {
      const calculator = summary.current?.closest<HTMLElement>('[tabindex="-1"]');
      removeFromEstimate(id);
      setRemoving('');
      setError('');
      (items.length === 1 ? calculator : summary.current)?.focus({ preventScroll: true });
    } catch {
      setError('Не удалось удалить позицию. Проверьте свободное место в браузере.');
    }
  }

  return <details class="calc-estimate" open onToggle={e => { if (!e.currentTarget.open) setRemoving(''); }}>
    <summary ref={summary}>
      <span class="ce-heading">Ваша смета <span>{items.length}</span></span>
      <span class="ce-total" aria-live="polite">
        <small>{partial ? 'По рассчитанным позициям' : 'Итого'}</small>
        <strong>{estimateAmount(items, invalid)}</strong>
      </span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 9 7 7 7-7" /></svg>
    </summary>
    <ol>
      {items.map((item, index) => {
        const { calc, qty, id } = item;
        const { rules, minQty, less, more, unit } = estimateQuantity(item);
        const note = flyerRunError(item) || shopperRunError(item) || item.note;
        const label = item.title + ', ' + item.details + ', позиция ' + (index + 1);
        const change = (next: number) => {
          try {
            setError('');
            if (Number.isSafeInteger(next) && next > 0) return setEstimateQty(id, Math.max(minQty ?? 1, next));
          } catch {
            setError('Не удалось обновить тираж. Проверьте свободное место в браузере.');
          }
        };
        return <li key={id}>
          <div class="ce-info">
            <b>{item.title}</b>
            {item.details && <small>{item.details}</small>}
            {note && <small>{note}</small>}
          </div>
          {rules ? <div class="ce-qty" role="group" aria-label={'Тираж, ' + label}>
            <button type="button" aria-label="Уменьшить тираж" disabled={less >= qty} onClick={() => change(less)}>−</button>
            <input type="number" inputMode="numeric" min={minQty} max={rules.individualAbove ? undefined : rules.max}
              aria-label={'Количество, ' + unit} value={qty} style={{ width: Math.max(5, String(qty).length + 1) + 'ch' }}
              onKeyDown={e => {
                if (e.key === 'Escape') e.currentTarget.value = String(qty);
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
              }}
              onChange={e => {
                const input = e.currentTarget;
                input.value = String(change(input.valueAsNumber) ?? qty);
              }} />
            <span>{unit}</span>
            <button type="button" aria-label="Увеличить тираж" disabled={more <= qty || !Number.isSafeInteger(more)} onClick={() => change(more)}>+</button>
          </div> : <span class="ce-fixed">{qty.toLocaleString('ru-RU')} {unit}</span>}
          <div class="ce-price">
            <b>{note ? 'По запросу' : (item.from ? 'от ' : '') + rub(item.total)}</b>
            {!note && calc?.product !== 'cal-pocket' && item.unitPrice > 0 &&
              <small>{item.from && 'от '}{rub(item.unitPrice)} / {unit === 'пар' ? 'пара' : unit}</small>}
          </div>
          <div class="ce-tools">
            {removing === id ? <>
              <button type="button" class="ce-edit" onClick={() => setRemoving('')}>Отмена</button>
              <button type="button" class="ce-confirm" onClick={() => remove(id)}>Удалить</button>
            </> : <>
              <DesignLink item={item} />
              {!item.design && calc && canEdit(item) &&
                <button type="button" class="ce-edit" aria-label={'Изменить позицию «' + item.title + '», ' + item.details + ', №' + (index + 1)}
                  onClick={() => onEdit({ product: calc.product, ...calc.sel }, id)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4" />
                  </svg>Изменить
                </button>}
              <button type="button" class="ce-remove" title="Убрать из сметы" aria-label={'Убрать из сметы, ' + label}
                onClick={() => setRemoving(id)}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                  <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                </svg>
              </button>
            </>}
          </div>
        </li>;
      })}
    </ol>
    {error && <p role="alert">{error}</p>}
    <div class="ce-footer">
      <button type="button" class="ce-order" onClick={() => openOrder({ estimate: true, source: 'calculator' })}>
        Оформить заявку <span aria-hidden="true">↗</span>
      </button>
    </div>
  </details>;
}
