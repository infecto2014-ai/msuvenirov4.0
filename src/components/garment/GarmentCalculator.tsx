import { useEffect, useLayoutEffect, useId, useRef, useState } from 'preact/hooks';
import DesignLink from '../islands/DesignLink';
import PrintStudioLink from '../islands/PrintStudioLink';
import { calculatorReturnState, editorForSelection, syncEditorLinks } from '@/lib/editor-links';
import { extraPrintFactor, findProduct, OWN_PRINT_SURCHARGE_PERCENT, rub, type Choice, type Product, type Selection } from '@/data/pricing';
import { activeTile, CALC_APPLY_EVENT, takeCalcPreset, tileItemName, type CalcApplyDetail, type CalcTile } from '@/lib/calc-preset';
import { addToEstimate, ESTIMATE_EVENT, getEstimate, openOrder, updateEstimateItem, type EstimateItem } from '@/lib/estimate';
import GarmentPreview from './GarmentPreview';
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

type RestoreDetail = CalcApplyDetail & { itemId?: string };

const smallestRun = (product: Product, sel: Selection) => Math.max(product.qty.min, product.minQty?.(sel) ?? 1);
const quantityLabel = (qty: number) => qty.toLocaleString('ru-RU');

export default function GarmentCalculator({ category, tiles, kind }: Props) {
  const getProduct = (id: string) => findProduct(category, id)!;
  const [productId, setProductId] = useState(tiles[0].product);
  const product = getProduct(productId);
  const [selection, setSelection] = useState(() => applyGarmentPreset(kind, product, { options: tiles[0].preset }));
  const tile = activeTile(tiles, product.id, selection.options);
  const zones = zoneList(kind, product.id);
  const groups = printGroups(product);
  const formats = printFormats(product);
  const [active, setActive] = useState(0);
  const [savedId, setSavedId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [quantityInput, setQuantityInput] = useState<string>();
  const [quantityRaised, setQuantityRaised] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const id = useId();

  const colorChoices = tile?.own ? [] : product.options?.find(group => group.id === 'color')?.choices ?? [];
  const color = colorChoices.find(choice => choice.id === selection.options.color);
  const prints = groups.flatMap((group, index) => {
    const format = formats.find(choice => choice.id === selection.options[group.id]);
    const zone = zones.find(zone => zone.id === selection.options[`place${index + 1}`]) ?? zones[index % zones.length];
    return format ? [{ format, zone, index }] : [];
  });
  const print = prints[active];
  const editor = !tile?.own && editorForSelection(product.id, selection.options, selection.qty, { side: print?.zone.id, format: print?.format.id });
  useLayoutEffect(() => syncEditorLinks(editor), [editor]);
  const activeFormats = printFormats(product, print?.zone);
  const minimum = smallestRun(product, selection);
  const isIndividual = product.qty.individualAbove && selection.qty > product.qty.max;
  const quote = prints.length && !isIndividual ? product.quote(selection) : undefined;
  const itemName = tileItemName(tile, product);
  const sublimation = product.id.endsWith('-sub');
  const linenShopper = product.id === 'shopper-sub';
  const sample = tile?.own || kind === 'workwear';
  const needsSizing = kind === 'polo' || kind === 'hoodie' || kind === 'workwear' || kind === 'sport';
  const separateSides = singlePrintPerSide(kind, product.id);
  const total = quote ? `${quote.from ? 'от ' : ''}${rub(quote.total)}` : isIndividual && prints.length ? 'Индивидуально' : '—';
  const orderable = !!prints.length && !quote?.error;
  const saved = items.some(matchesSaved);

  function matchesSaved(item: EstimateItem) {
    const calc = item.calc;
    return item.id === (editingId || savedId) && item.qty === selection.qty && calc?.cat === category &&
      calc.product === product.id &&
      product.options?.every(group => calc.sel.options[group.id] === selection.options[group.id]) &&
      prints.every(({ zone, index }) => calc.sel.options[`place${index + 1}`] === zone.id);
  }

  function select(next: Selection, announce = false, target = product) {
    const min = smallestRun(target, next);
    const qty = Math.max(min, target.qty.individualAbove ? next.qty : Math.min(next.qty, target.qty.max));
    setSelection({ ...next, qty });
    setQuantityRaised(announce && qty > next.qty);
    setSavedId('');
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
    requestAnimationFrame(() => {
      const tabs = root.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      const button = tabs?.[index];
      if (!button) {
        addButton.current?.focus({ preventScroll: true });
        return;
      }
      button.focus({ preventScroll: true });
      const strip = button.parentElement!;
      const offset = button.getBoundingClientRect().left - strip.getBoundingClientRect().left;
      if (offset < 0) strip.scrollLeft += offset;
      else if (offset + button.offsetWidth > strip.clientWidth) strip.scrollLeft += offset + button.offsetWidth - strip.clientWidth;
    });
  }

  function pickTile(next: CalcTile) {
    if (next.id === tile?.id) return;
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

  function save(order: boolean) {
    if (!orderable) return;
    if (!getEstimate().some(matchesSaved)) {
      const sel = { ...selection, options: { ...selection.options } };
      prints.forEach(({ zone, index }) => { sel.options[`place${index + 1}`] = zone.id; });
      const details = [tile?.own ? 'Только нанесение' : color?.label, sublimation ? 'Сублимация' : 'Печать DTF',
        ...prints.map(({ zone, format }) => `${zone.label} · ${format.label}`)].filter(Boolean).join(' · ');
      const item: Omit<EstimateItem, 'id'> = {
        title: itemName, details, qty: sel.qty, unitPrice: quote?.unit ?? 0, total: quote?.total ?? 0, from: quote?.from,
        note: isIndividual ? 'Индивидуальный расчёт тиража' : undefined,
        calc: { cat: category, product: product.id, sel },
      };
      setSavedId(editingId && updateEstimateItem(editingId, item) ? editingId : addToEstimate(item));
      setEditingId('');
    }
    if (order) openOrder({ estimate: true, source: 'calculator' });
  }

  useEffect(() => {
    const refresh = () => {
      const rows = getEstimate();
      setItems(rows);
      setSavedId(saved => rows.some(row => row.id === saved) ? saved : '');
      setEditingId(editing => rows.some(row => row.id === editing) ? editing : '');
    };
    const apply = (preset?: RestoreDetail) => {
      if (!preset || !tiles.some(tile => tile.product === preset.product)) return false;
      const target = getProduct(preset.product);
      const next = applyGarmentPreset(kind, target, preset);
      setProductId(target.id);
      select(next, false, target);
      const row = preset.itemId ? getEstimate().find(item => item.id === preset.itemId) : undefined;
      const calc = row && garmentEstimateSelection(row, category, tiles);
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
    const [cat, product] = new URLSearchParams(window.location.search).get('calc')?.split(':') ?? [];
    if (cat === category && product) apply({ product, options: {}, qty: findProduct(cat, product)?.qty.default ?? 1 });
    apply(calculatorReturnState()?.studioPreset);
    apply(takeCalcPreset(window));
    refresh();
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
  const sizeLabel = (format: Choice) => format.hint ?? format.label;
  const quantityHint = quantityRaised ? `Тираж увеличен до ${minimum} шт.` : product.minQtyNote?.(selection) || (minimum > 1 ? `Заказ от ${minimum} шт.` : '');
  const ownNote = sublimation ? 'Для сублимации подходит светлая ткань с полиэстером.' : 'Проверим ткань, швы и место печати.';
  return <div ref={root} id="calc" tabIndex={-1} class="tc garment-calc">
    <div class="tc-grid">
      <fieldset class="tc-model tc-field">
        <legend>Изделие</legend>
        <div class="gc-pills gc-models">
          {tiles.map(option => <button key={option.id} type="button" aria-pressed={tile?.id === option.id} onClick={() => pickTile(option)}>{option.label}</button>)}
        </div>
      </fieldset>
      <figure class="tc-preview">
        <GarmentPreview kind={kind} product={product.id} zone={print?.zone} format={print?.format} color={color} />
        <figcaption>
          <b>{print ? `${print.zone.label} · ${kind === 'cap' ? 'тариф ' + print.format.label : sizeLabel(print.format)}` : 'Без нанесений'}</b>
          <PrintStudioLink href={editor} remember={() => ({ studioPreset: { product: product.id, ...selection, itemId: editingId } })} />
        </figcaption>
      </figure>
      <div class="tc-settings">
        <div class="gc-top">
          {colorChoices.length ? <CalcPicker groupId="color" label={kind === 'shopper' ? 'Цвет шоппера' : 'Цвет изделия'}
            choices={colorChoices.map(choice => ({ ...choice, label: choice.hint ? choice.label + ' · ' + choice.hint : choice.label }))}
            value={color?.id ?? ''} onChange={value => select({ ...selection, options: { ...selection.options, color: value } }, true)} />
            : <div class="gc-stock-note">{tile?.own ? `Печать на вашей вещи (+${OWN_PRINT_SURCHARGE_PERCENT}%)` : linenShopper ? 'Шоппер цвета льна' : itemName}</div>}
          <div class="gc-quantity"><span>Количество, шт.</span>
          <div class="tc-qty">
            <button type="button" aria-label="Уменьшить тираж" disabled={selection.qty <= minimum} onClick={() => setQuantity(selection.qty - 1)}>−</button>
            <input type="number" aria-label="Тираж, штук" min={minimum} max={product.qty.individualAbove ? undefined : product.qty.max}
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
              disabled={selection.qty >= (product.qty.individualAbove ? Number.MAX_SAFE_INTEGER : product.qty.max)}
              onClick={() => setQuantity(selection.qty + 1)}>+</button>
          </div>
          </div>
        </div>
        <p id={`${id}-qty-hint`} class="tc-hint" aria-live="polite">{quantityHint}</p>
        <section class="tc-prints" aria-label="Принты">
          {prints.length > 1 && <>
            <div class="tc-print-tabs" role="tablist" aria-label="Принты">
              {prints.map(({ zone, format }, i) => <button key={i} type="button" class="tc-print-tab" role="tab"
                id={`${id}-tab-${i}`} aria-controls={`${id}-editor-${i}`} aria-selected={active === i} tabIndex={active === i ? 0 : -1}
                onClick={() => setActive(i)} onKeyDown={event => {
                  const index = { ArrowRight: (i + 1) % prints.length, ArrowLeft: (i + prints.length - 1) % prints.length,
                    Home: 0, End: prints.length - 1 }[event.key as 'ArrowRight' | 'ArrowLeft' | 'Home' | 'End'];
                  if (index === undefined) return;
                  event.preventDefault();
                  focusPrint(index);
                }}><b>Принт {i + 1}</b><small>{zone.label} · {format.label}</small></button>)}
            </div>

            {prints.map((_, i) => i !== active && <div key={i} id={`${id}-editor-${i}`} role="tabpanel" aria-labelledby={`${id}-tab-${i}`} hidden />)}
          </>}
          {print ? <div class="tc-editor gc-editor" id={`${id}-editor-${active}`} role={prints.length > 1 ? 'tabpanel' : undefined} aria-labelledby={prints.length > 1 ? `${id}-tab-${active}` : undefined}>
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
            <button ref={addButton} type="button" class="tc-add gc-text-button" aria-label="Добавить принт" disabled={prints.length >= groups.length}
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
          {prints.length > 1 && <p class="tc-hint">{sublimation ? 'Каждая сторона — по цене выбранного формата.' : `Самое дорогое нанесение — по полной цене, остальные со скидкой ${Math.round((1 - extraPrintFactor[1]) * 100)}%.`}</p>}
        </section>
        {(sample || needsSizing || linenShopper) && <details class="gc-note"><summary>Особенности печати</summary><p>{tile?.own ? ownNote : linenShopper ? 'Светлая ткань для сублимации, 330 г/м².' : 'Размеры на фото ориентировочные. Перед печатью проверим место между швами, карманами и застёжками.'}</p></details>}
        <CalculatorFiles />
      </div>
      <aside class="tc-result" id={`${id}-result`} aria-label="Расчёт стоимости" tabIndex={-1}>
        <div class="tc-total" aria-live="polite"><span>Итого за {quantityLabel(selection.qty)} шт.</span>
          <strong class={isIndividual ? 'tc-individual' : undefined}>{total}</strong></div>
        <div class="tc-actions">
          <button type="button" class="tc-save" disabled={!orderable || saved} onClick={() => save(false)}>
            {saved ? 'В смете' : editingId ? 'Сохранить' : 'В смету'}
          </button>
          <button type="button" class="tc-order" disabled={!orderable} onClick={() => save(true)}>Оставить заявку ↗</button>
        </div>
        {quote && !quote.error ? <details class="gc-breakdown"><summary>{selection.qty === 1 ? 'Детали расчёта' : `${rub(quote.unit)} за штуку`}</summary>
          <dl>{quote.breakdown.map((row, i) => <div key={i}><dt>{sublimation ? row.label.replace(/ \([^)]*\)$/, '') : row.label}</dt><dd>{rub(row.amount)}</dd></div>)}</dl></details> :
          <p class="gc-breakdown">{quote?.error || (isIndividual ? `Для тиража больше ${product.qty.max} шт. подготовим индивидуальный расчёт.` : 'Добавьте принт для расчёта стоимости.')}</p>}
      </aside>
    </div>
    {items.length > 0 && <details class="tc-estimate">
      <summary>Ваша смета ({items.length})</summary>
      <ul>{items.map(row => {
        const calc = garmentEstimateSelection(row, category, tiles);
        return <li class="gc-estimate-row" key={row.id}>
          <span><b>{row.title}</b> · {row.details} · {quantityLabel(row.qty)} {row.calc?.cat === 'transfers' ? 'л.' : 'шт.'} · {row.note || rub(row.total)}</span>
          <DesignLink item={row} />
          {calc && <button type="button" aria-label={`Редактировать позицию «${row.title}»`} onClick={() => {
            window.dispatchEvent(new CustomEvent<RestoreDetail>(CALC_APPLY_EVENT, {
              detail: { ...calc.sel, product: calc.product, itemId: row.id },
            }));
          }}>Редактировать</button>}
        </li>;
      })}</ul>
      <button type="button" onClick={() => openOrder({ estimate: true })}>Открыть смету и оформить заявку</button>
    </details>}
  </div>;
}
