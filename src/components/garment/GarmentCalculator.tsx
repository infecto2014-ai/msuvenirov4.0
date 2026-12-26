import SizePicker from './SizePicker';
import { withEditorSizes, sizedDetails, sizeSummary, type Sizes } from '@/lib/order-options';
import { textileUrlPreset } from '@/lib/textile-url';
import CartButton from '../islands/CartButton';
import { cartPreset } from '@/lib/cart-edit';
import { useEffect, useLayoutEffect, useId, useRef, useState } from 'preact/hooks';
import CalculatorEstimate from '../islands/CalculatorEstimate';
import PrintStudioLink from '../islands/PrintStudioLink';
import { calculatorReturnState, editorForSelection, syncEditorLinks } from '@/lib/editor-links';
import { findProduct, rub, type Choice, type Product, type Selection } from '@/data/pricing';
import { activeTile, CALC_APPLY_EVENT, takeCalcPreset, tileItemName, type CalcApplyDetail, type CalcTile } from '@/lib/calc-preset';
import { ESTIMATE_EVENT, getEstimate, openOrder, saveCalculation, type EstimateItem } from '@/lib/estimate';
import GarmentViews from './GarmentViews';
import CalculationSummary, { printSizeHint } from '../islands/CalculationSummary';
import CalculatorFiles from '../islands/CalculatorFiles';
import CalcPicker from '../objects/CalcPicker';
import { applyGarmentPreset, garmentEstimateSelection, type GarmentKind, type Zone, printFormats, printGroups, singlePrintPerSide, zoneList } from './garment-prints';
import '@/styles/tshirt-calc.css';
import './GarmentCalculator.css';

interface Props {
  category: string;
  tiles: CalcTile[];
  kind: GarmentKind;
}

type RestoreDetail = CalcApplyDetail & { itemId?: string; sizes?: Sizes };

const smallestRun = (product: Product, sel: Selection) => Math.max(product.qty.min, product.minQty?.(sel) ?? 1);
const quantityLabel = (qty: number) => qty.toLocaleString('ru-RU');

export default function GarmentCalculator({ category, tiles, kind }: Props) {
  const getProduct = (id: string) => findProduct(category, id)!;
  const [productId, setProductId] = useState(tiles[0].product);
  const product = getProduct(productId);
  const [selection, setSelection] = useState(() => applyGarmentPreset(kind, product, { options: kind === 'own' ? { print1: 'a6' } : tiles[0].preset }));
  const tile = activeTile(tiles, product.id, selection.options);
  const zones = zoneList(kind, product.id);
  const groups = printGroups(product);
  const formats = printFormats(product);
  const [active, setActive] = useState(0);
  const [editingId, setEditingId] = useState('');
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [quantityInput, setQuantityInput] = useState<string>();
  const [quantityRaised, setQuantityRaised] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  const colorChoices = tile?.own ? [] : product.options?.find(group => group.id === 'color')?.choices ?? [];
  const color = colorChoices.find(choice => choice.id === selection.options.color);
  const prints = groups.flatMap((group, index) => {
    const format = formats.find(choice => choice.id === selection.options[group.id]);
    const zone = zones.find(zone => zone.id === selection.options[`place${index + 1}`]) ?? zones[index % zones.length];
    return format ? [{ format, zone, index }] : [];
  });
  const print = prints[active];
  const [ready, setReady] = useState(false);
  const [sizes, setSizes] = useState<Sizes>({});
  const editor = withEditorSizes(!tile?.own && editorForSelection(product.id, selection.options, selection.qty, { side: print?.zone.id, format: print?.format.id }), product.id, sizes, selection.qty);
  useLayoutEffect(() => syncEditorLinks(editor), [editor]);
  const activeFormats = printFormats(product, print?.zone);
  const minimum = smallestRun(product, selection);
  const isIndividual = product.qty.individualAbove && selection.qty > product.qty.max;
  const quote = prints.length && !isIndividual ? product.quote(selection) : undefined;
  const itemName = tileItemName(tile, product);
  const sublimation = product.id.endsWith('-sub');
  const linenShopper = product.id === 'shopper-sub';
  const sample = tile?.own || kind === 'workwear';
  const needsSizing = kind === 'own' || kind === 'polo' || kind === 'hoodie' || kind === 'workwear' || kind === 'sport';
  const separateSides = singlePrintPerSide(kind, product.id);
  const total = quote ? `${quote.from ? 'от ' : ''}${rub(quote.total)}` : isIndividual && prints.length ? 'Индивидуально' : '—';
  const summary = tile?.own ? '' : sizeSummary(product.id, sizes, selection.qty);
  const orderable = !!prints.length && !quote?.error && summary !== null;
  const details = [tile?.own ? 'Только нанесение' : color?.label, sublimation ? 'Сублимация' : 'Печать DTF',
    ...prints.map(({ zone, format }) => `${zone.label} · ${format.label}`)].filter(Boolean).join(' · ');
  const saved = items.some(matchesSaved);

  function matchesSaved(item: EstimateItem) {
    const calc = item.calc;
    return item.id === editingId && item.details === sizedDetails(summary, details) && item.qty === selection.qty && calc?.cat === category &&
      calc.product === product.id &&
      product.options?.every(group => calc.sel.options[group.id] === selection.options[group.id]) &&
      prints.every(({ zone, index }) => calc.sel.options[`place${index + 1}`] === zone.id);
  }

  function select(next: Selection, announce = false, target = product) {
    const min = smallestRun(target, next);
    const qty = Math.max(min, target.qty.individualAbove ? next.qty : Math.min(next.qty, target.qty.max));
    if (qty === 1 && selection.qty !== 1) setSizes({});
    setSelection({ ...next, qty });
    setQuantityRaised(announce && qty > next.qty);
  }

  function changePrints(next: { format: Choice; zone: Zone }[]) {
    const options = { ...selection.options };
    groups.forEach((group, i) => {
      options[group.id] = next[i]?.format.id ?? 'none';
      if (next[i]) options[`place${i + 1}`] = next[i].zone.id;
      else delete options[`place${i + 1}`];
    });
    select({ ...selection, options });
  }

  function replacePrint(zone: Zone, format: Choice) {
    const allowed = printFormats(product, zone);
    const nextFormat = allowed.find(choice => choice.id === format.id) ?? allowed[0];
    changePrints(prints.map((entry, i) => i === active ? { zone, format: nextFormat } : entry));
  }

  function focusPrint(index: number) {
    setActive(index);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(
      matchMedia('(max-width: 719px)').matches ? '.gc-location summary' : '.gc-location button[aria-pressed=true]'
    )?.focus());
  }

  function pickTile(next: CalcTile) {
    if (next.id === tile?.id) return;
    setSizes({});
    const target = getProduct(next.product);
    const nextGroups = printGroups(target);
    const options = Object.fromEntries(nextGroups.map((group, index) => {
      const entry = prints[index];
      const allowed = group.choices.some(choice => choice.id === entry?.format.id);
      return [group.id, allowed ? entry.format.id : entry ? nextGroups[0].choices[0].id : group.default ?? group.choices[0].id];
    }));
    const nextSelection = applyGarmentPreset(kind, target, {
      options: { ...options, ...next.preset, ...(!prints.length && { print1: 'none' }) },
      printZones: prints.map(entry => entry.zone.id),
      qty: selection.qty,
    });
    if (target.qty.individualAbove) nextSelection.qty = selection.qty;
    setProductId(target.id);
    select(nextSelection, true, target);
    setActive(0);
  }

  const sel = { ...selection, options: { ...selection.options } };
  prints.forEach(({ zone, index }) => { sel.options[`place${index + 1}`] = zone.id; });

  function save(order: boolean, separate = false) {
    if (!orderable) return;
    if (separate || !getEstimate().some(matchesSaved)) {
      const item: Omit<EstimateItem, 'id'> = {
        title: itemName, sizes: summary ? sizes : undefined, details: sizedDetails(summary, details), qty: sel.qty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0, from: quote?.from,
        note: isIndividual ? 'Индивидуальный расчёт тиража' : undefined,
        calc: { cat: category, product: product.id, sel },
      };
      setEditingId(saveCalculation(separate ? '' : editingId, item));
    }
    if (order) openOrder({ estimate: true, source: 'calculator' });
  }

  useEffect(() => {
    const refresh = () => {
      const rows = getEstimate();
      setItems(rows);
      setEditingId(editing => rows.some(row => row.id === editing) ? editing : '');
    };
    const apply = (preset?: RestoreDetail) => {
      if (!preset || !tiles.some(tile => tile.product === preset.product)) return false;
      const target = getProduct(preset.product);
      const next = applyGarmentPreset(kind, target, preset);
      setProductId(target.id);
      select(next, false, target);
      const row = preset.itemId ? getEstimate().find(item => item.id === preset.itemId) : undefined;
      setSizes(preset.sizes ?? row?.sizes ?? {});
      const calc = row && !row.design ? garmentEstimateSelection(row, category, tiles) : undefined;
      setEditingId(row && calc?.product === target.id ? row.id : '');
      setQuantityInput(undefined);
      setActive(0);
      return true;
    };
    const handlePreset = (event: Event) => {
      if (!apply((event as CustomEvent<RestoreDetail>).detail)) return;
      takeCalcPreset(window);
      root.current?.focus({ preventScroll: true });
      root.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    };
    if (category === 'textile') apply(textileUrlPreset(location.search));
    apply(calculatorReturnState()?.studioPreset ?? cartPreset());
    apply(takeCalcPreset(window));
    refresh();
    setReady(true);
    window.addEventListener(ESTIMATE_EVENT, refresh);
    window.addEventListener(CALC_APPLY_EVENT, handlePreset);
    return () => {
      window.removeEventListener(ESTIMATE_EVENT, refresh);
      window.removeEventListener(CALC_APPLY_EVENT, handlePreset);
    };
  }, [category, kind, tiles]);

  const setQuantity = (qty: number) => {
    const next = Math.max(minimum, product.qty.individualAbove ? qty : Math.min(qty, product.qty.max));
    if (next !== selection.qty) select({ ...selection, qty: next });
  };

  const availableZones = zones.filter(zone => !separateSides || !prints.some((entry, index) => index !== active && entry.zone.id === zone.id));
  const sizeLabel = (format: Choice) => format.hint ? format.label + ' · ' + format.hint : format.label;
  const quantityHint = quantityRaised ? `Тираж увеличен до ${minimum} шт.` : product.minQtyNote?.(selection) || (minimum > 1 ? `Заказ от ${minimum} шт.` : '');
  const ownNote = sublimation ? 'Для сублимации подходит светлая ткань с полиэстером.' : 'Проверим ткань, швы и место печати.';
  return <div ref={root} id="calc" tabIndex={-1} class="tc garment-calc">
    <div class="tc-grid">
      <fieldset class="tc-model tc-field" disabled={!ready}>
        <legend>Изделие</legend>
        <div class="gc-pills gc-models">
          {tiles.map(option => <button key={option.id} type="button" aria-pressed={tile?.id === option.id} onClick={() => pickTile(option)}>{option.label}</button>)}
        </div>
      </fieldset>
      <div class="gc-choice">
        <div class="gc-top">
          {colorChoices.length ? <CalcPicker groupId="color" label={kind === 'shopper' ? 'Цвет шоппера' : 'Цвет изделия'}
            choices={colorChoices.map(choice => ({ ...choice, label: choice.hint ? choice.label + ' · ' + choice.hint : choice.label }))}
            value={color?.id ?? ''} onChange={value => select({ ...selection, options: { ...selection.options, color: value } }, true)} />
            : <div class="gc-stock-note">{tile?.own ? 'Печать на вашей вещи' : linenShopper ? 'Шоппер цвета льна' : itemName}</div>}
          <div class="gc-quantity"><span>Количество, шт.</span>
          <div class="tc-qty">
            <button type="button" aria-label="Уменьшить тираж" disabled={!ready || selection.qty <= minimum} onClick={() => setQuantity(selection.qty - 1)}>−</button>
            <input type="number" disabled={!ready} aria-label="Тираж, штук" min={minimum} max={product.qty.individualAbove ? undefined : product.qty.max}
              step="1" inputMode="numeric" value={quantityInput ?? selection.qty} aria-describedby={`${id}-qty-hint`}
              onInput={event => {
                const { value, valueAsNumber } = event.currentTarget;
                setQuantityInput(value);
                if (Number.isSafeInteger(valueAsNumber) && valueAsNumber >= minimum &&
                    (product.qty.individualAbove || valueAsNumber <= product.qty.max)) setQuantity(valueAsNumber);
              }}
              onBlur={event => {
                const qty = Math.round(event.currentTarget.valueAsNumber);
                if (Number.isSafeInteger(qty)) setQuantity(qty);
                event.currentTarget.value = String(Number.isSafeInteger(qty) ? Math.max(minimum, product.qty.individualAbove ? qty : Math.min(qty, product.qty.max)) : selection.qty);
                setQuantityInput(undefined);
              }} />
            <button type="button" aria-label="Увеличить тираж"
              disabled={!ready || selection.qty >= (product.qty.individualAbove ? Number.MAX_SAFE_INTEGER : product.qty.max)}
              onClick={() => setQuantity(selection.qty + 1)}>+</button>
          </div>
          </div>
        </div>
        <p id={`${id}-qty-hint`} class="tc-hint" aria-live="polite">{quantityHint}</p>
        {!tile?.own && <SizePicker ready={ready} product={product.id} qty={selection.qty} value={sizes} onChange={setSizes} />}
      </div>
      <figure class="tc-preview">
        <GarmentViews kind={kind} product={product.id} prints={prints} active={active} onSelect={setActive} color={color} />
        <figcaption>
          <b>{print ? `${print.zone.label} · ${kind === 'cap' ? 'тариф ' + print.format.label : sizeLabel(print.format)}` : 'Без нанесений'}</b>
          <PrintStudioLink href={editor} remember={() => ({ studioPreset: { product: product.id, ...selection, itemId: editingId, sizes } })} />
        </figcaption>
      </figure>
      <div class="tc-settings">
        <section class="tc-prints" aria-label="Принты">
          {print ? <div class="tc-editor gc-editor">
            <div class="gc-location">
              <fieldset class="tc-field gc-wide"><legend>Место печати</legend><div class="gc-pills">
                {zones.map(zone => <button key={zone.id} type="button" aria-pressed={zone.id === print.zone.id} disabled={!availableZones.includes(zone)}
                  onClick={() => replacePrint(zone, print.format)}>{zone.label}</button>)}
              </div></fieldset>
              <div class="gc-narrow"><CalcPicker label="Место печати" groupId="place" choices={availableZones} value={print.zone.id}
                onChange={value => { const zone = availableZones.find(zone => zone.id === value); if (zone) replacePrint(zone, print.format); }} /></div>
            </div>
            {kind === 'cap' || activeFormats.length === 1 ? <p class="gc-format-note"><b>{kind === 'cap' ? 'Тариф ' + print.format.label : sizeLabel(print.format)}</b>{kind === 'cap' && <small>{print.zone.note}</small>}</p> :
              <div><fieldset class="tc-field gc-wide"><legend>Размер принта</legend><div class="gc-pills">
                {activeFormats.map(format => <button key={format.id} type="button" aria-pressed={format.id === print.format.id}
                  onClick={() => replacePrint(print.zone, format)}>{sizeLabel(format)}</button>)}
              </div></fieldset><div class="gc-narrow"><CalcPicker label="Размер принта" groupId="size" value={print.format.id}
                choices={activeFormats.map(format => ({ ...format, label: sizeLabel(format) }))} onChange={value => {
                  const format = activeFormats.find(format => format.id === value);
                  if (format) replacePrint(print.zone, format);
                }} /></div></div>}
          </div> : <p class="tc-hint">Добавьте принт для расчёта стоимости.</p>}
          <div class="gc-print-actions">
            <button type="button" class="tc-add gc-text-button" aria-label="Добавить принт" disabled={prints.length >= groups.length}
              onClick={() => {
                const zone = zones.find(zone => !prints.some(print => print.zone.id === zone.id)) ?? zones[0];
                changePrints([...prints, { zone, format: formats[0] }]);
                focusPrint(prints.length);
              }}>+ Добавить принт</button>
            {prints.length > 1 && <button type="button" class="gc-text-button" aria-label={`Удалить принт ${active + 1}`} onClick={() => {
              changePrints(prints.filter((_, index) => index !== active));
              focusPrint(Math.min(active, prints.length - 2));
            }}>Удалить принт {active + 1}</button>}
          </div>
          {print && kind !== 'cap' && <p class="tc-hint">{printSizeHint(print.format.id)} · {sizeLabel(print.format)}</p>}
        </section>
        {(sample || needsSizing || linenShopper) && <details class="gc-note"><summary>Особенности печати</summary><p>{tile?.own ? ownNote : linenShopper ? 'Светлая ткань для сублимации, 330 г/м².' : 'Размеры на фото ориентировочные. Перед печатью проверим место между швами, карманами и застёжками.'}</p></details>}
        <CalculationSummary category={category} quote={quote} product={product} selection={sel} onQuantity={setQuantity}
          chatQuote={{ title: itemName, details: sizedDetails(summary, details) }}
          prints={prints.map(({ zone, format }, index) => ({
            label: zone.label, size: kind === 'cap' ? 'Тариф ' + format.label : sizeLabel(format),
            edit: () => focusPrint(index),
          }))}
          editing={!!editingId && orderable} saved={saved} onSeparate={() => saved ? setEditingId('') : save(false, true)} />
        <CalculatorFiles />
      </div>
      <aside class="tc-result" id={`${id}-result`} aria-label="Расчёт стоимости" tabIndex={-1}>
        <div class="tc-total" aria-live="polite"><span>{ready ? `Итого за ${quantityLabel(selection.qty)} шт.` : 'Расчёт загружается…'}</span>
          <strong class={isIndividual ? 'tc-individual' : undefined}>{total}</strong></div>
        <div class="tc-actions">
          <CartButton class="tc-save" disabled={!ready || !orderable} editingId={editingId} saved={saved} save={() => save(false)} />
          <button type="button" class="tc-order" disabled={!ready || !orderable} onClick={() => save(true)}>Оставить заявку ↗</button>
        </div>
        {quote && !quote.error ? <p class="gc-breakdown">{quote.from ? 'от ' : ''}{quote.unit * selection.qty !== quote.total ? '≈ ' : ''}{rub(quote.unit)} за штуку</p> :
          <p class="gc-breakdown">{quote?.error || (isIndividual ? `Для тиража больше ${product.qty.max} шт. подготовим индивидуальный расчёт.` : 'Добавьте принт для расчёта стоимости.')}</p>}
      </aside>
    </div>
    <CalculatorEstimate items={items} editingId={editingId} onQuantity={(qty, row) => {
        setQuantity(qty);
        setSizes(row.sizes ?? {});
      }}
      canEdit={row => !!garmentEstimateSelection(row, category, tiles)} />
  </div>;
}
