import { useEffect, useId, useRef, useState } from 'preact/hooks';
import DesignLink from '../islands/DesignLink';
import GarmentViews from '../garment/GarmentViews';
import { findProduct, OWN_PRINT_NOTE, rub, type Choice, type Product, type Selection } from '@/data/pricing';
import { CALC_APPLY_EVENT, takeCalcPreset, tileItemName, type CalcApplyDetail, type CalcTile } from '@/lib/calc-preset';
import { ESTIMATE_EVENT, flyerRunError, getEstimate, openOrder, saveCalculation, type EstimateItem } from '@/lib/estimate';
import CalculationSummary, { printSizeHint } from '../islands/CalculationSummary';
import CalculatorFiles from '../islands/CalculatorFiles';
import CalcPicker from '../objects/CalcPicker';
import { applyServicePreset, serviceRun } from './service-selection';
import './ServiceCalculator.css';
import '../islands/catalog-calculator.css';

interface Props {
  kind: 'sublimation' | 'transfers';
  category: string;
  tiles: CalcTile[];
}

type RestoreDetail = CalcApplyDetail & { itemId?: string };

const tileLabels: Record<string, string> = {
  'dtf-sheet': 'DTF',
  'sub-sheet': 'Сублимация',
  'tshirt-sub': 'Наша футболка',
  'shopper-sub': 'Наш шоппер',
};

const dtfFormat: Choice = { id: 'a3', label: 'А3', hint: '28 × 38 см' };
const formatGroups = (product: Product) => (product.options ?? []).filter(group =>
  group.id === 'variant' || group.id === 'print1' || group.id === 'print2',
);
const sideLabel = (label: string) => label.split(' · ')[0];
const numberLabel = (qty: number) => qty.toLocaleString('ru-RU');

function ServiceVisual({ sheets, format, dtf }: { sheets: boolean; format?: Choice; dtf: boolean }) {
  if (!sheets) return (
    <figure class="sc-visual sc-visual--application">
      <picture>
        <source media="(max-width: 48rem)" srcSet="/img/catalog/sublimation-hero-mobile.webp" />
        <img src="/img/catalog/sublimation-hero.webp" alt="Футболка, кружка и лист для переноса с одним рисунком ласточки" loading="lazy" decoding="async" />
      </picture>
      <figcaption>Нанесение в мастерской</figcaption>
    </figure>
  );

  return <figure class="sc-visual sc-visual--sheet">
    <div class="sc-blueprint" aria-hidden="true">
      <div class="sc-paper" data-format={dtf ? 'dtf' : format?.id}>
        <div class="sc-paper-layout"><i /><i /><i /><i /><i /></div>
      </div>
    </div>
    <figcaption>
      <span>{dtf ? 'Поле печати DTF' : 'Сублимационная бумага'}</span>
      <strong>{format?.hint}</strong>
    </figcaption>
  </figure>;
}

export default function ServiceCalculator({ kind, category, tiles }: Props) {
  const [productId, setProductId] = useState(tiles[0].product);
  const product = findProduct(category, productId)!;
  const tile = tiles.find(item => item.product === productId)!;
  const [selection, setSelection] = useState(() => applyServicePreset(product, { options: tile.preset }));
  const [quantity, setQuantity] = useState(() => String(selection.qty));
  const [editingSide, setEditingSide] = useState(0);
  const [editingId, setEditingId] = useState('');
  const [rows, setRows] = useState<EstimateItem[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  const sheets = kind === 'transfers';
  const dtf = productId === 'dtf-sheet';
  const groups = formatGroups(product);
  const group = groups[editingSide] ?? groups[0];
  // Keep the four format buttons in place when a second side adds the opt-out.
  const formats = group?.choices[0]?.id === 'none' ? [...group.choices.slice(1), group.choices[0]] : group?.choices;
  const groupValue = group && group.choices.find(choice => choice.id === selection.options[group.id]);
  const sheetFormat = dtf ? dtfFormat : groupValue;
  const prints = sheets ? [] : groups.flatMap((option, index) => {
    const format = option.choices.find(value => value.id === selection.options[option.id] && value.id !== 'none');
    const zone = { id: index === 0 ? 'front' : 'back', label: groups.length > 1 ? sideLabel(option.label) : 'Сублимация' };
    return format ? [{ zone, format, index }] : [];
  });
  const formatLabel = sheets ? 'Формат листа' : 'Формат принта';
  function chooseFormat(value: string) {
    if (!group) return;
    setSelection({ ...selection, options: { ...selection.options, [group.id]: value } });
  }
  const qtyRules = product.qtyFor?.(selection) ?? product.qty;
  const minimum = Math.max(qtyRules.min, product.minQty?.(selection) ?? 0);
  const run = serviceRun(quantity, { ...qtyRules, min: minimum });
  const individual = run.status === 'individual';
  const requestedQty = 'qty' in run ? run.qty : undefined;
  const quote = run.status === 'priced' ? product.quote({ ...selection, qty: run.qty }) : undefined;
  const error = quote?.error ?? (
    run.status === 'invalid' ? 'Введите количество целым числом.' :
    run.status === 'below' ? 'Минимальный тираж — ' + numberLabel(minimum) + (sheets ? ' л.' : ' шт.') :
    run.status === 'above' ? 'Максимальный тираж — ' + numberLabel(qtyRules.max) + (sheets ? ' л.' : ' шт.') : ''
  );
  const orderable = individual || (quote !== undefined && !quote.error);
  const tiers = sheets ? product.ladder?.(selection) ?? [] : [];
  const title = tileItemName(tile, product);
  const details = sheets ? [sheetFormat?.label, sheetFormat?.hint, 'Без нанесения'] : [
    tile.own ? 'Нанесение на вашей вещи' : 'Изделие с нанесением',
    ...groups.flatMap(option => {
      const choice = option.choices.find(value => value.id === selection.options[option.id] && value.id !== 'none');
      return choice ? [sideLabel(option.label) + ' ' + choice.label] : [];
    }),
  ];
  const detailText = details.filter(Boolean).join(' · ');
  const saved = rows.some(matchesSaved);
  const serviceHint = sheets ? 'Готовые листы для самостоятельного переноса. Без нанесения.' :
    productId === 'shopper-sub' ? 'Синтетическая ткань цвета небелёного льна, 330 г/м², от ' + numberLabel(minimum) + ' шт.' : product.short;

  function matchesSaved(item: EstimateItem) {
    const calc = item.calc;
    return item.id === editingId && item.qty === requestedQty && calc?.cat === category && calc.product === productId &&
      groups.every(option => calc.sel.options[option.id] === selection.options[option.id]);
  }

  function updateQuantity(value: string) {
    if (value === quantity) return;
    setQuantity(value);
  }

  function apply(nextProduct: string, next: Selection, itemId = '') {
    setProductId(nextProduct);
    setSelection(next);
    setQuantity(String(next.qty));
    setEditingSide(0);
    setEditingId(itemId);
  }

  function pickTile(nextTile: CalcTile) {
    if (nextTile.product === productId) return;
    const nextProduct = findProduct(category, nextTile.product)!;
    const next = applyServicePreset(nextProduct, {
      options: { ...selection.options, ...nextTile.preset },
      qty: run.status === 'invalid' ? undefined : Number(quantity),
    });
    apply(nextProduct.id, next);
  }

  useEffect(() => {
    const refresh = () => {
      const estimate = getEstimate();
      setRows(estimate);
      setEditingId(current => estimate.some(item => item.id === current) ? current : '');
    };
    const restore = (preset?: RestoreDetail) => {
      if (!preset || !tiles.some(item => item.product === preset.product)) return false;
      const target = findProduct(category, preset.product);
      if (!target) return false;
      apply(target.id, applyServicePreset(target, preset), preset.itemId);
      return true;
    };
    const onPreset = (event: Event) => {
      if (!restore((event as CustomEvent<RestoreDetail>).detail)) return;
      takeCalcPreset(window);
      root.current?.focus({ preventScroll: true });
      root.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    };
    const [presetCategory, presetProduct] = new URLSearchParams(window.location.search).get('calc')?.split(':') ?? [];
    const target = presetCategory === category ? findProduct(category, presetProduct) : undefined;
    if (target) restore({ product: target.id, options: {}, qty: target.qty.default });
    restore(takeCalcPreset(window));
    refresh();
    window.addEventListener(CALC_APPLY_EVENT, onPreset);
    window.addEventListener(ESTIMATE_EVENT, refresh);
    return () => {
      window.removeEventListener(CALC_APPLY_EVENT, onPreset);
      window.removeEventListener(ESTIMATE_EVENT, refresh);
    };
  }, [category, tiles]);

  function save(order: boolean, separate = false) {
    if (!orderable || requestedQty === undefined) return;
    if (separate || !getEstimate().some(matchesSaved)) {
      const item: Omit<EstimateItem, 'id'> = {
        title, details: detailText,
        qty: requestedQty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0, from: quote?.from,
        note: individual ? 'Индивидуальный расчёт тиража' : undefined,
        calc: { cat: category, product: productId, sel: { ...selection, qty: requestedQty } },
      };
      setEditingId(saveCalculation(separate ? '' : editingId, item));
    }
    if (order) openOrder({ source: 'calculator', estimate: true });
  }

  const qtyId = id + '-qty';
  const qtyHintId = id + '-qty-hint';
  const adjustQty = (direction: -1 | 1) => {
    const value = requestedQty === undefined ? minimum : requestedQty + direction;
    if (Number.isSafeInteger(value) && value >= minimum) updateQuantity(String(value));
  };

  return <div class="sc" id="calc" ref={root} tabIndex={-1} role="region" aria-label="Калькулятор услуги">
    <fieldset class="sc-field sc-service">
      <legend>{sheets ? 'Вид печати' : 'На чём печатаем'}</legend>
      <div class="sc-options">
        {tiles.map(option => <label class="sc-option" key={option.id}>
          <input type="radio" name={id + '-service'} checked={option.id === tile.id} onChange={() => pickTile(option)} />
          <span>{tileLabels[option.product] ?? option.label}</span>
        </label>)}
      </div>
      <p class="sc-hint">{serviceHint}{tile.own && ` ${OWN_PRINT_NOTE}`}</p>
    </fieldset>
    <div class="sc-grid">
      {prints.length > 1
        ? <GarmentViews kind={productId === 'tshirt-sub' ? 'cotton' : 'shopper'} product={productId}
            prints={prints} active={editingSide} onSelect={setEditingSide} />
        : <ServiceVisual sheets={sheets} dtf={dtf} format={sheetFormat} />}

      <div class="sc-controls">
        <div class="sc-quantity">
          <label for={qtyId}>{sheets ? 'Количество листов' : 'Тираж'}</label>
          <div class="sc-stepper">
            <button type="button" disabled={requestedQty === undefined || requestedQty <= minimum}
              aria-label="Уменьшить количество на один" onClick={() => adjustQty(-1)}>−</button>
            <input id={qtyId} type="text" inputMode="numeric" value={quantity}
              aria-describedby={qtyHintId} aria-invalid={error ? 'true' : undefined}
              onInput={event => updateQuantity(event.currentTarget.value)} />
            <button type="button" disabled={requestedQty === Number.MAX_SAFE_INTEGER || (!qtyRules.individualAbove && requestedQty === qtyRules.max)}
              aria-label="Увеличить количество на один" onClick={() => adjustQty(1)}>+</button>
          </div>
          <p class="sc-hint" id={qtyHintId} aria-live="polite" data-invalid={!!error}>
            {error || (individual ? 'Стоимость тиража уточнит мастерская.' : 'От ' + numberLabel(minimum) + (sheets ? ' л.' : ' шт.'))}
          </p>
        </div>

        {!sheets && <fieldset class="sc-field">
          <legend>Сторона нанесения</legend>
          <div class="sc-options sc-sides">
            {groups.length === 1 ? <span class="sc-fixed-format">Одна сторона</span> : groups.map((option, index) => {
              const chosen = option.choices.find(choice => choice.id === selection.options[option.id]);
              return <label class="sc-option" key={option.id}>
                <input type="radio" name={id + '-side'} checked={editingSide === index} onChange={() => setEditingSide(index)} />
                <span>{sideLabel(option.label)} <small>{chosen?.id === 'none' ? 'Без печати' : chosen?.label}</small></span>
              </label>;
            })}
          </div>
        </fieldset>}

        {group && formats && formats.length > 1 && <div class="sc-mobile-format">
          <CalcPicker groupId="format-mobile" label={formatLabel} choices={formats.map(format =>
            format.id === 'none' ? { ...format, label: 'Без печати' } : format)}
            value={groupValue?.id ?? ''} onChange={chooseFormat} />
        </div>}
        <fieldset class="sc-field sc-format-field">
          <legend>{formatLabel}</legend>
          <div class="sc-options sc-formats">
            {group && formats ? formats.map(format => <label class="sc-option" key={group.id + format.id}>
              <input type="radio" name={id + '-format-' + group.id} checked={groupValue?.id === format.id}
                onChange={() => chooseFormat(format.id)} />
              <span>{format.id === 'none' ? 'Без печати' : format.label}</span>
            </label>) : <span class="sc-fixed-format">{dtfFormat.label}</span>}
          </div>
          <p class="sc-hint">{!sheets && groupValue && printSizeHint(groupValue.id) && printSizeHint(groupValue.id) + ' · '}{dtf ? dtfFormat.hint : groupValue?.hint ?? 'Перенос только на первую сторону.'}</p>
        </fieldset>

        {tiers.length > 0 && <fieldset class="sc-field sc-tiers">
          <legend>Цена за лист по тиражам</legend>
          <div class="sc-tier-list">
            {tiers.map((tier, index) => {
              const last = (tiers[index + 1]?.from ?? qtyRules.max + 1) - 1;
              const active = run.status === 'priced' && run.qty >= tier.from && run.qty <= last;
              const range = tier.from === last ? String(last) : tier.from + '–' + last;
              return <button type="button" key={tier.from} data-active={active}
                aria-label={range + ' л. по ' + rub(tier.price) + ' за лист. Выбрать ' + tier.from + ' л.'}
                aria-current={active ? 'true' : undefined} onClick={() => updateQuantity(String(tier.from))}>
                <small>{range} л.</small>
                <strong>{rub(tier.price)}</strong>
              </button>;
            })}
          </div>
        </fieldset>}
      </div>
    </div>

    <CalculationSummary category={category} quote={quote} product={product} selection={{ ...selection, qty: requestedQty ?? minimum }}
      chatQuote={{ title, details: detailText }}
      unit={sheets ? { short: 'л.', per: 'за лист' } : undefined} onQuantity={qty => updateQuantity(String(qty))}
      prints={prints.map(({ zone, format, index }) => ({
          label: zone.label,
          size: [format.label, format.hint].filter(Boolean).join(' · '),
          edit: () => {
            setEditingSide(index);
            requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(
              matchMedia('(max-width: 719px)').matches ? '.sc-mobile-format summary' : '.sc-formats input:checked'
            )?.focus());
          },
      }))}
      editing={!!editingId && orderable} saved={saved} onSeparate={() => saved ? setEditingId('') : save(false, true)} />
    <CalculatorFiles />
    <div class="sc-order">
      <div class="sc-total" aria-live="polite" aria-atomic="true">
        <span>{orderable ? 'Итого за ' + numberLabel(requestedQty!) + (sheets ? ' л.' : ' шт.') : 'Стоимость тиража'}</span>
        <strong>{individual ? 'По запросу' : quote && !quote.error ? (quote.from ? 'от ' : '') + rub(quote.total) : '—'}</strong>
        <small>{quote && !quote.error ? rub(quote.unit) + (sheets ? ' за лист' : ' за штуку') : ''}</small>
      </div>
      <div class="sc-order-controls">
        <div class="sc-actions">
          <button type="button" class="sc-save" disabled={!orderable} aria-disabled={saved || undefined} onClick={() => save(false)}>
            <span aria-live="polite">{saved ? 'В смете ✓' : editingId ? 'Обновить' : 'В смету'}</span>
          </button>
          <button type="button" class="sc-submit" disabled={!orderable} onClick={() => save(true)}>
            Оставить заявку <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>
    </div>

    {rows.length > 0 && <details class="sc-estimate">
      <summary>Смета · {rows.length}</summary>
      <ul>
        {rows.map(item => {
          const calc = item.calc;
          const canRestore = !item.design && calc && calc.cat === category && tiles.some(option => option.product === calc.product);
          return <li key={item.id}>
            <div><strong>{item.title}</strong><small>{item.details}</small></div>
            <span>{numberLabel(item.qty)} {calc?.cat === 'transfers' ? 'л.' : 'шт.'} · {item.note ? flyerRunError(item) ?? 'Индивидуально' : (item.from ? 'от ' : '') + rub(item.total)}</span>
            <DesignLink item={item} />
            {canRestore && calc && <button type="button" aria-label={'Восстановить расчёт: ' + item.title + ', ' + item.details}
              onClick={() => window.dispatchEvent(new CustomEvent<RestoreDetail>(CALC_APPLY_EVENT, {
                detail: { ...calc.sel, product: calc.product, itemId: item.id },
              }))}>В калькулятор ↑</button>}
          </li>;
        })}
      </ul>
      <button type="button" onClick={() => openOrder({ estimate: true, source: 'calculator' })}>Открыть смету и оформить заявку ↗</button>
    </details>}
  </div>;
}
