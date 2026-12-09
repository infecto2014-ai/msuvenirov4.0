import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import DesignLink from '../islands/DesignLink';
import PrintStudioLink from '../islands/PrintStudioLink';
import { calculatorReturnState, editorForSelection } from '@/lib/editor-links';
import { findCategory, notebookStockError, rub, type DimInput, type OptionGroup, type Product, type Selection } from '@/data/pricing';
import { CALC_APPLY_EVENT, takeCalcPreset, type CalcApplyDetail } from '@/lib/calc-preset';
import { ESTIMATE_EVENT, addToEstimate, flyerRunError, getEstimate, openOrder, stepQty, updateEstimateItem, type EstimateItem } from '@/lib/estimate';
import CalculatorFiles from '../islands/CalculatorFiles';
import ObjectPreview from './ObjectPreview';
import CalcPicker from './CalcPicker';
import { mugFinishes, selectedMugFinish } from '@/data/mug-finishes';
import { calendarDescriptions, objectDescriptions, objectDetails, objectGroups, objectLabels, objectQuote, objectRules, objectSelection, objectUnit, parseObjectDimension, type ObjectKind } from './object-model';
import './ObjectCalculator.css';
import '../islands/catalog-calculator.css';

type RestoreDetail = CalcApplyDetail & { itemId?: string };
const formatNumber = (n: number) => n.toLocaleString('ru-RU');

interface OptionFieldProps {
  group: OptionGroup;
  value: string | string[];
  name: string;
  select?: boolean;
  label?: string;
  onChange: (value: string | string[]) => void;
}

function OptionField({ group, value, name, select, label = group.label, onChange }: OptionFieldProps) {
  const selected = group.choices.find(choice => value === choice.id);
  if (select) return <CalcPicker groupId={group.id} label={label} choices={group.choices} value={value}
    onChange={onChange} />;

  const swatches = group.choices.every(choice => choice.swatch);
  return <>
    {!swatches && group.type !== 'many' && group.choices.length > 1 && <div class="oc-mobile-option">
      <CalcPicker groupId={group.id + '-mobile'} label={label}
        choices={group.choices.map(choice => choice.hint?.startsWith('+') ? { ...choice, label: choice.label + ' ' + choice.hint } : choice)}
        value={value} onChange={onChange} />
    </div>}
    <fieldset class="oc-setting" data-group={group.id}>
      <legend class={group.type === 'many' ? 'oc-hidden' : undefined}>
        {label}{swatches && <span class="oc-selected">{selected?.label}</span>}
      </legend>
      <div class="oc-choices">
        {group.choices.map(choice => {
          const checked = Array.isArray(value) ? value.includes(choice.id) : value === choice.id;
          return <label class={swatches ? 'oc-choice oc-swatch' : group.type === 'many' ? 'oc-check' : 'oc-choice'} key={choice.id}>
            <input type={group.type === 'many' ? 'checkbox' : 'radio'} name={name} value={choice.id} checked={checked}
              onChange={() => onChange(Array.isArray(value) ? checked ? value.filter(id => id !== choice.id) : [...value, choice.id] : choice.id)} />
            {swatches ? <span title={choice.label}><i style={{ backgroundColor: choice.swatch }} /><span class="oc-hidden">{choice.label}</span></span>
              : <span>{choice.label}{choice.hint?.startsWith('+') && <small>{choice.hint}</small>}</span>}
          </label>;
        })}
      </div>
    </fieldset>
  </>;
}

type CalculatorProps = { kind: ObjectKind } | {
  kind: 'flyers' | 'cards' | 'gifts';
  products: Product[];
  pickProduct?: (productId: string, choose: (id: string) => void) => ComponentChildren;
  preview: (product: Product, selection: Selection) => ComponentChildren;
};

export default function ObjectCalculator(props: CalculatorProps) {
  const { kind } = props;
  const products = 'products' in props ? props.products : findCategory(kind)!.products;
  const [productId, setProductId] = useState(products[0].id);
  const product = products.find(item => item.id === productId) ?? products[0];
  const [selection, setSelection] = useState(() => objectSelection(product));
  const [quantity, setQuantity] = useState(() => String(selection.qty));
  const [dimensionText, setDimensionText] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [estimate, setEstimate] = useState<EstimateItem[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const id = useId();

  const groups = objectGroups(product, selection);
  const rules = objectRules(product, selection);
  const unit = objectUnit(productId);
  const result = objectQuote(product, selection, quantity);
  const quote = result.status === 'priced' ? result.quote : undefined;
  const request = result.status === 'request' ? result.note : '';
  const qty = 'qty' in result ? result.qty : undefined;
  const exactRuns = rules.individualOther ? rules.presets : undefined;
  const discrete = rules.presets && !rules.freeFrom && !rules.individualOther ? rules.presets : undefined;
  const dims = product.dims ?? [];
  const customLayout = selection.options.layout?.includes('custom');
  const dimText = (dim: DimInput) => dimensionText[dim.id] ?? String(selection.dims[dim.id]).replace('.', ',');
  const invalidDims = !customLayout && dims.some(dim => parseObjectDimension(dimText(dim), dim) === undefined);
  const qtyError = result.status === 'invalid' ? 'Укажите тираж целым числом.' :
    result.status === 'below' ? 'Минимальный тираж — ' + formatNumber(rules.orderMin ?? rules.min) + ' ' + unit.short :
    result.status === 'above' ? 'Максимальный тираж в калькуляторе — ' + formatNumber(rules.max) + ' ' + unit.short : '';
  const orderable = qty !== undefined && !invalidDims;
  const editor = kind === 'mugs' && orderable && editorForSelection(productId, selection.options, qty!);
  const currentOptions = JSON.stringify(selection.options);
  const currentDims = JSON.stringify(selection.dims);
  const matches = (item: EstimateItem) => item.id === savedId && item.qty === qty &&
    item.calc?.product === productId && JSON.stringify(item.calc.sel.options) === currentOptions &&
    JSON.stringify(item.calc.sel.dims) === currentDims;
  const saved = estimate.some(matches);
  const more = rules.moreIn;
  const next = quote?.next;
  const nextQuote = next && next.qty <= rules.max ? product.quote({ ...selection, qty: next.qty }) : undefined;
  const minNote = 'От ' + formatNumber(rules.min) + ' ' + unit.short;
  const currentQty = qty ?? rules.min;
  const lessQty = stepQty(rules, currentQty, -1);
  const moreQty = stepQty(rules, currentQty, 1);

  function show(target: Product, next: Selection, itemId = '') {
    setProductId(target.id);
    setSelection(next);
    setQuantity(String(next.qty));
    setDimensionText({});
    setSavedId(itemId);
  }

  useEffect(() => {
    const refresh = () => {
      const rows = getEstimate();
      setEstimate(rows);
      setEditingId(current => rows.some(row => row.id === current) ? current : '');
    };
    const restore = (preset?: RestoreDetail) => {
      const target = products.find(item => item.id === preset?.product);
      if (!preset || !target) return false;
      if (preset.itemId && !getEstimate().some(item => item.id === preset.itemId)) return false;
      if (target.id === 'business-cards' && (preset.options?.foil !== undefined ||
          (preset.options?.paper !== undefined && preset.options.paper !== 'matte'))) return false;
      show(target, objectSelection(target, preset), preset.itemId);
      setEditingId(preset.itemId ?? '');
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
    const [cat, wanted] = new URLSearchParams(window.location.search).get('calc')?.split(':') ?? [];
    const target = cat === kind ? products.find(item => item.id === wanted) : undefined;
    if (target) {
      const variant = kind === 'gifts' && new URLSearchParams(window.location.search).get('variant');
      restore({ product: target.id, qty: target.qty.default, options: variant ? { variant } : {} });
    }
    restore(calculatorReturnState()?.studioPreset);
    restore(takeCalcPreset(window));
    refresh();
    window.addEventListener(ESTIMATE_EVENT, refresh);
    window.addEventListener(CALC_APPLY_EVENT, onPreset);
    return () => {
      window.removeEventListener(ESTIMATE_EVENT, refresh);
      window.removeEventListener(CALC_APPLY_EVENT, onPreset);
    };
  }, [kind, products]);

  function setRun(value: string) {
    if (value !== quantity) {
      setQuantity(value);
      setSavedId('');
    }
  }

  function updateSelection(next: Selection) {
    setSelection(next);
    setSavedId('');
    if (/^\d+$/.test(quantity.trim()) && Number.isSafeInteger(Number(quantity))) {
      const adjusted = objectSelection(product, { ...next, qty: Number(quantity) }).qty;
      if (Number(quantity) !== adjusted) setQuantity(String(adjusted));
    }
  }

  function updateDimension(dim: DimInput, value: string) {
    setDimensionText(text => ({ ...text, [dim.id]: value }));
    setSavedId('');
    const parsed = parseObjectDimension(value, dim);
    if (parsed !== undefined) updateSelection({ ...selection, dims: { ...selection.dims, [dim.id]: parsed } });
  }

  function save(order: boolean) {
    if (!orderable || qty === undefined) return;
    if (!getEstimate().some(matches)) {
      const sel = { ...selection, qty };
      const item: Omit<EstimateItem, 'id'> = {
        title: product.name,
        details: objectDetails(product, sel),
        qty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0, from: quote?.from,
        note: request || undefined,
        calc: { cat: kind, product: productId, sel },
      };
      setSavedId(editingId && updateEstimateItem(editingId, item) ? editingId : addToEstimate(item));
    }
    if (order) openOrder({ source: 'calculator', estimate: true });
  }

  const showMoreProduct = () => {
    const target = products.find(item => item.id === more?.product);
    if (target && more) show(target, objectSelection(target, { qty: Math.max(rules.max, Number(quantity)), dims: more.dims }));
  };

  const hintId = id + '-quantity-hint';
  const mugFinish = kind === 'mugs' && selectedMugFinish(productId, selection);
  const descriptions = kind === 'mugs' ? mugFinishes : kind === 'calendars' ? calendarDescriptions : products.map(item => ({
    id: item.id, name: objectLabels[item.id] ?? item.name, text: objectDescriptions[item.id] ?? item.short,
  }));
  const descriptionId = kind === 'calendars' && selection.options.variant
    ? `${productId}:${selection.options.variant}` : mugFinish ? mugFinish.id : productId;
  return <div id="calc" class={'oc oc--' + kind} role="region" aria-label="Калькулятор стоимости" tabIndex={-1} ref={root}>
    {'pickProduct' in props && props.pickProduct ? props.pickProduct(productId, id => {
      const target = products.find(item => item.id === id);
      if (target) show(target, objectSelection(target));
    }) : products.length > 1 && <fieldset class="oc-product">
      <legend>{kind === 'badges' ? 'Крепление' : kind === 'stickers' ? 'Вид стикеров' : kind === 'flyers' ? 'Что печатаем' : 'Модель'}</legend>
      <div class="oc-choices">
        {products.map(item => <label class="oc-choice" key={item.id}>
          <input type="radio" name={id + '-product'} value={item.id} checked={item.id === productId}
            onChange={() => show(item, objectSelection(item))} />
          <span>{objectLabels[item.id] ?? item.name}</span>
        </label>)}
      </div>
    </fieldset>}

    <div class="oc-main">
      <div class="oc-preview">
        {'preview' in props ? props.preview(product, selection) :
          <ObjectPreview key={productId} kind={props.kind} product={product} selection={selection} />}
        {productId === 'mug' && <PrintStudioLink class="oc-studio" href={editor}
          remember={() => ({ studioPreset: { product: productId, ...selection, qty, itemId: editingId } })} />}
      </div>
      <div class="oc-controls">
        <div class="oc-copy">
          {descriptions.map(item => <div key={item.id} class="oc-description"
            aria-hidden={item.id !== descriptionId || undefined}>
            <h3>{item.name}</h3><p>{item.text}</p>
          </div>)}
        </div>
        <div class="oc-run">
          {discrete ? <span class="oc-run-label">Тираж</span> : <label class="oc-run-label" for={id + '-quantity'}>Тираж</label>}
          {exactRuns && <div class="paper-runs" role="group" aria-label="Тиражи по прайсу">
            {exactRuns.map(value => <button key={value} type="button" aria-pressed={qty === value}
              onClick={() => setRun(String(value))}>{formatNumber(value)} шт.</button>)}
          </div>}
          {discrete ? <CalcPicker groupId="quantity" label="Тираж" id={id + '-quantity'} describedBy={hintId} compact
            choices={discrete.map(run => ({ id: String(run), label: formatNumber(run) + ' ' + unit.short }))}
            value={quantity} onChange={setRun} /> : <div class="oc-stepper">
            <button type="button" aria-label="Уменьшить тираж" disabled={qty === undefined || lessQty >= currentQty}
              onClick={() => setRun(String(lessQty))}>−</button>
            <input type="text" inputMode="numeric" id={id + '-quantity'} data-object-qty value={quantity}
              aria-label={unit.label} aria-describedby={hintId} aria-invalid={qtyError ? 'true' : undefined}
              onInput={event => setRun(event.currentTarget.value)} />
            <small aria-hidden="true">{unit.short}</small>
            <button type="button" aria-label="Увеличить тираж" disabled={qty !== undefined && (moreQty <= currentQty || !Number.isSafeInteger(moreQty))}
              onClick={() => setRun(String(qty === undefined ? rules.min : moreQty))}>+</button>
          </div>}
          <p class="oc-muted" id={hintId} aria-live="polite">{qtyError || request || (exactRuns ? 'Другой тираж можно ввести вручную. Стоимость уточнит мастерская.' : discrete ? 'Выберите один из печатных тиражей.' : minNote)}</p>
          <div class="oc-tier">
            {more && (qty === rules.max || result.status === 'above')
              ? <button type="button" onClick={showMoreProduct}>Рассчитать больший тираж {more.label}</button>
              : result.status === 'above'
                ? <button type="button" data-order={product.name + ', ' + formatNumber(Number(quantity)) + ' ' + unit.short +
                  (objectDetails(product, selection) ? ', ' + objectDetails(product, selection) : '')}
                  data-order-product={product.name}>Уточнить стоимость тиража</button>
              : !invalidDims && next && nextQuote && !nextQuote.error && qty !== undefined
                ? <button type="button" onClick={() => setRun(String(next.qty))}>
                  {formatNumber(next.qty)} {unit.short} по {rub(nextQuote.unit)} {unit.per}
                </button>
                : null}
          </div>
        </div>
        <div class="oc-configuration">
          <div class="oc-options">
            {groups.map(group => {
              const changeOption = (value: string | string[]) =>
                updateSelection({ ...selection, options: { ...selection.options, [group.id]: value } });

              const title = kind === 'mugs' && group.id === 'variant' ? 'Покрытие' : group.id === 'model' && productId === 'cal-quarterly' ? 'Квартальная модель' : group.label;
              return <OptionField key={group.id} group={group} name={id + '-' + group.id}
                label={title} select={group.id === 'model' || group.id === 'count' || (kind === 'mugs' && group.id === 'variant')}
                value={selection.options[group.id]} onChange={changeOption} />;
            })}
            {dims.length > 0 && <fieldset class="oc-setting oc-dimensions" disabled={customLayout}>
              <legend>Размер стикера</legend>
              <div class="oc-dimensions-inner">
                {dims.map(dim => {
                  const invalid = parseObjectDimension(dimText(dim), dim) === undefined;
                  return <label key={dim.id}>
                    <span>{dim.label.replace(' стикера', '')}</span>
                    <span class="oc-measure">
                      <input type="text" inputMode="decimal" data-object-dim={dim.id} value={dimText(dim)}
                        aria-label={dim.label + ', ' + dim.unit} aria-invalid={invalid && !customLayout ? 'true' : undefined}
                        aria-describedby={id + '-dimensions-hint'} onInput={event => updateDimension(dim, event.currentTarget.value)} />
                      <small>{dim.unit}</small>
                    </span>
                  </label>;
                })}
              </div>
              <p id={id + '-dimensions-hint'} class="oc-muted" aria-live="polite">
                {customLayout ? 'Уточним размеры при заказе.' :
                  invalidDims ? 'Укажите размеры от ' + dims[0].min + ' до ' + dims[0].max + ' см.' :
                  'От ' + dims[0].min + ' до ' + dims[0].max + ' см по каждой стороне.'}
              </p>
            </fieldset>}
          </div>

          {kind === 'mugs' && ['glitter', 'marble', 'gold'].includes(String(selection.options.variant)) &&
            <p class="oc-muted">Для этого покрытия рекомендуем чёрную иллюстрацию. Если хотите чёрно-белое фото, проверим контраст по снимку.</p>}
        </div>
      </div>
    </div>

    {editingId && <button type="button" class="oc-new" onClick={() => {
      setEditingId('');
      setSavedId('');
      if (orderable) saveButton.current?.focus();
      else root.current?.focus();
    }}>Новая позиция</button>}
    <CalculatorFiles />
    <div class="oc-order">
      <div class="oc-amount" aria-live="polite" aria-atomic="true">
        <span>Стоимость тиража</span>
        <strong data-request={!!request}>{orderable && request ? 'По запросу' :
          orderable && quote ? (quote.from ? 'от ' : '') + rub(quote.total) : '—'}</strong>
        <small>{orderable && quote ? discrete ? 'за тираж ' + formatNumber(qty!) + ' ' + unit.short :
          (quote.from ? 'от ' : '') + rub(quote.unit) + ' ' + unit.per : ''}</small>
      </div>
      <div class="oc-actions">
        <div>
          <button type="button" class="oc-save" ref={saveButton} disabled={!orderable} aria-disabled={saved || undefined}
            onClick={() => save(false)}>{saved ? 'В смете ✓' : editingId ? 'Сохранить изменения' : 'В смету'}</button>
          <button type="button" class="oc-submit" disabled={!orderable} onClick={() => save(true)}>
            <span>{request && orderable ? 'Запросить стоимость' : 'Оставить заявку'} <span aria-hidden="true">↗</span></span>
          </button>
        </div>
      </div>
    </div>

    {(kind === 'stickers' || kind === 'calendars' || 'preview' in props) && <div class="oc-price-note">
      <details>
        <summary>Детали расчёта</summary>
        <div class="oc-breakdown" tabIndex={0} role="region" aria-label="Состав стоимости">
          {quote && orderable ? <>
            <ul>{quote.breakdown.map(line => <li key={line.label}>
              <span>{line.label}</span><strong>{rub(line.amount)} {line.per === 'шт' ? unit.per : 'за тираж'}</strong>
            </li>)}</ul>
            {quote.notes.map(note => <p key={note}>{note}</p>)}
          </> : <p>{qtyError || request || (invalidDims ? 'Укажите размеры стикера в допустимом диапазоне.' : 'Укажите тираж для расчёта.')}</p>}
        </div>
      </details>
    </div>}

    {estimate.length > 0 && <details class="oc-estimate">
      <summary>Смета · {estimate.length}</summary>
      <ul>{estimate.map(item => {
        const calc = item.calc;
        const retiredStock = (calc?.product === 'notebook' && notebookStockError(calc.sel.options)) ||
          calc?.sel.options.stock === 'legacy-115-300';
        const canRestore = calc?.cat === kind && !retiredStock && products.some(entry => entry.id === calc.product);
        const rowUnit = calc?.cat === 'transfers' ? 'л.' : objectUnit(calc?.product ?? '').short;
        return <li key={item.id}>
          <div><strong>{item.title}</strong>{item.details && <small>{item.details}</small>}</div>
          <span>{formatNumber(item.qty)} {rowUnit} · {item.note ? flyerRunError(item) ?? 'По запросу' : (item.from ? 'от ' : '') + rub(item.total)}</span>
          <DesignLink item={item} />
          {canRestore && calc && <button type="button" aria-label={'Восстановить расчёт: ' + item.title}
            onClick={() => window.dispatchEvent(new CustomEvent<RestoreDetail>(CALC_APPLY_EVENT, {
              detail: { ...calc.sel, product: calc.product, itemId: item.id },
            }))}>В калькулятор ↑</button>}
        </li>;
      })}</ul>
      <button type="button" onClick={() => openOrder({ source: 'calculator', estimate: true })}>Открыть смету ↗</button>
    </details>}
  </div>;
}
