import { useEffect, useLayoutEffect, useId, useRef, useState } from 'preact/hooks';
import PrintStudioLink from '../islands/PrintStudioLink';
import DesignLink from '../islands/DesignLink';
import { calculatorReturnState, editorForSelection, syncEditorLinks } from '@/lib/editor-links';
import { COLOR_FREE, extraPrintFactor, findProduct, rub, type Choice, type Product, type Selection } from '@/data/pricing';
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const paletteButton = useRef<HTMLButtonElement>(null);
  const id = useId();

  const colorChoices = tile?.own ? [] : product.options?.find(group => group.id === 'color')?.choices ?? [];
  const color = colorChoices.find(choice => choice.id === selection.options.color);
  const extraColor = color && !COLOR_FREE.includes(color.id) ? color : undefined;
  const colorMinimum = colorChoices.find(choice => choice.hint)?.hint;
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
  const shopper = kind === 'shopper';
  const sample = tile?.own || kind === 'workwear';
  const needsSizing = kind === 'hoodie' || kind === 'workwear' || kind === 'sport';
  const separateSides = singlePrintPerSide(kind, product.id);
  const total = quote ? `${quote.from ? 'от ' : ''}${rub(quote.total)}` : isIndividual && prints.length ? 'Индивидуально' : '—';
  const orderable = !!prints.length && !quote?.error;
  const saved = items.some(matchesSaved);
  const runs = [...new Set([minimum, ...(product.ladder?.(selection).map(tier => tier.from) ?? []), product.qty.max])]
    .filter(qty => qty >= minimum && qty <= product.qty.max).sort((a, b) => a - b);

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
    setPaletteOpen(false);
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
      setPaletteOpen(false);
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

  function chooseColor(choice: Choice) {
    if (choice.id !== color?.id) select({ ...selection, options: { ...selection.options, color: choice.id } }, true);
    if (paletteOpen) {
      setPaletteOpen(false);
      paletteButton.current?.focus({ preventScroll: true });
    }
  }

  const colorButton = (choice: Choice) => <button key={choice.id} type="button" class="gc-color"
    aria-pressed={color?.id === choice.id} onClick={() => chooseColor(choice)}>
    <span class="gc-color-dot" style={{ backgroundColor: choice.swatch }} aria-hidden="true" />{choice.label}
  </button>;
  const setQuantity = (qty: number) => {
    const next = Math.max(minimum, product.qty.individualAbove ? qty : Math.min(qty, product.qty.max));
    if (next !== selection.qty) select({ ...selection, qty: next });
  };

  const studioLink = <PrintStudioLink product={product.id} href={editor} remember={() => ({ studioPreset: { product: product.id, ...selection, itemId: editingId } })} />;
  const breakdown = quote && <dl>
    {quote.breakdown.map((row, i) => <div key={i}><dt>{sublimation ? row.label.replace(/ \([^)]*\)$/, '') : row.label}</dt><dd>{rub(row.amount)}</dd></div>)}
    <div><dt>Цена за штуку</dt><dd>{quote.from ? 'от ' : ''}{rub(quote.unit)}</dd></div>
  </dl>;
  return <div ref={root} id="calc" tabIndex={-1} class={shopper ? 'tc garment-calc gc-shopper' : 'tc garment-calc'}>
    <div class="tc-grid">
      <fieldset class="tc-model tc-field">
        <legend>Изделие</legend>
        <div class="tc-options gc-models">
          {tiles.map(option => <button key={option.id} type="button" aria-pressed={tile?.id === option.id} onClick={() => pickTile(option)}>{option.label}</button>)}
        </div>
        {!shopper && !tile?.own && <p class="tc-hint">{product.short}</p>}
      </fieldset>
      <figure class="tc-preview">
        <GarmentPreview kind={kind} product={product.id} zone={print?.zone} format={print?.format} color={color} />
        <figcaption>
          <span class="tc-preview-caption">{print ? `Принт ${active + 1} · ${print.zone.label} · ${kind === 'cap' ? 'тариф ' : ''}${print.format.label}` : 'Без нанесений'}</span>
          {!shopper && sample && <small class="gc-preview-note">Пример изделия. Место печати согласуем по вашей вещи.</small>}
          <a class="tc-preview-total" href={`#${id}-result`}>
            <span>{shopper ? 'К расчёту' : `К расчёту за ${quantityLabel(selection.qty)} шт.`} <span aria-hidden="true">↘</span></span>
            <strong key={total}>{total}</strong>
          </a>
        </figcaption>
      </figure>
      <div class="tc-settings">
        <div class="tc-garment">
          {shopper ? <>
            {colorChoices.length > 0 ? <CalcPicker groupId="color" label="Цвет шоппера"
              choices={colorChoices.map(choice => ({ ...choice, label: choice.label + ' · ' + (choice.hint ?? 'от 1 шт.') }))}
              value={color?.id ?? ''} onChange={value => {
                const choice = colorChoices.find(option => option.id === value);
                if (choice) chooseColor(choice);
              }} /> : <div class="gc-stock-note">
                <strong>{linenShopper ? 'Шоппер цвета льна' : 'Печать на вашем шоппере'}</strong>
                <p>{linenShopper ? 'Светлая ткань для сублимации, 330 г/м². Заказ от 10 штук.' :
                  'Считаем только нанесение. Проверим ткань, швы и доступное место для печати.'}</p>
              </div>}
            {studioLink}
          </> : colorChoices.length > 0 ? <fieldset class="tc-field">
            <legend>Цвет изделия</legend>
            <div class="gc-basic-colors">
              {colorChoices.filter(choice => COLOR_FREE.includes(choice.id)).map(colorButton)}
              <small>От 1 шт.</small>
            </div>
            <button ref={paletteButton} class="gc-palette-trigger" type="button" aria-expanded={paletteOpen} aria-controls={`${id}-palette`}
              onClick={() => setPaletteOpen(open => !open)}>
              <span>Другие цвета {extraColor && <small><span class="gc-color-dot" style={{ backgroundColor: extraColor.swatch }} />{extraColor.label}</small>}</span>
              <span>{colorMinimum} <span aria-hidden="true">{paletteOpen ? '▴' : '▾'}</span></span>
            </button>
            <div class="gc-palette" id={`${id}-palette`} hidden={!paletteOpen} onKeyDown={event => {
              if (event.key === 'Escape') {
                setPaletteOpen(false);
                paletteButton.current?.focus({ preventScroll: true });
              }
            }}>
              {colorChoices.filter(choice => !COLOR_FREE.includes(choice.id)).map(colorButton)}
            </div>
          </fieldset> : tile?.own ? <p class="tc-hint tc-own">{sublimation ? 'Считаем только нанесение. Для сублимации подходит светлая ткань с полиэстером.' : 'Считаем только нанесение. Для DTF проверим ткань, швы и доступное место.'}</p> : null}
        </div>
        <section class="tc-prints" aria-labelledby={`${id}-prints`}>
          <div class="tc-prints-head">
            <h3 id={`${id}-prints`}>Принты ({prints.length})</h3>
            <span class="tc-print-count">{prints.length} из {groups.length} нанесений</span>
          </div>
          <div class="tc-print-nav">
            <div class="tc-print-tabs" role={prints.length ? 'tablist' : undefined} aria-label={prints.length ? 'Принты' : undefined}>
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
            <button ref={addButton} type="button" class="tc-add" aria-label="Добавить принт" title="Добавить принт" disabled={prints.length === groups.length}
              onClick={() => {
                const zone = zones.find(zone => !prints.some(print => print.zone.id === zone.id)) ?? zones[0];
                changePrints([...prints, { zone, format: formats[0] }]);
                focusPrint(prints.length);
              }}>+</button>
          </div>
          {prints.map((_, i) => i !== active && <div key={i} id={`${id}-editor-${i}`} role="tabpanel" aria-labelledby={`${id}-tab-${i}`} hidden />)}
          {print ? <div key={active} class="tc-editor" id={`${id}-editor-${active}`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`}>
            <div class="tc-editor-head">
              <h4>Принт {active + 1}</h4>
              <button type="button" class="tc-remove" aria-label={`Удалить принт ${active + 1}`} onClick={() => {
                changePrints(prints.filter((_, index) => index !== active));
                focusPrint(Math.max(0, Math.min(active, prints.length - 2)));
              }}>Удалить</button>
            </div>
            <div role="group" aria-label="Зона нанесения">
              <p class="tc-zone-heading">Зона нанесения</p>
              <div class="tc-zone-grid">
                {zones.map(zone => <button key={zone.id} type="button" class="tc-zone" aria-pressed={zone.id === print.zone.id}
                  disabled={separateSides && prints.some((entry, index) => index !== active && entry.zone.id === zone.id)}
                  onClick={() => replacePrint(zone, print.format)}><span class="tc-zone-label">{zone.label}</span></button>)}
              </div>
            </div>
            {kind === 'cap' ? <p class="tc-format-note"><b>Тариф {print.format.label}</b> {print.zone.note}</p> : activeFormats.length === 1 ?
              <p class="tc-format-note"><b>{print.format.label}</b> {print.format.hint}</p> :
              <div class="tc-formats" role="group" aria-label="Формат принта">
                <span class="tc-format-label">Формат</span>
                {activeFormats.map(format => <button key={format.id} type="button" aria-pressed={format.id === print.format.id}
                  onClick={() => replacePrint(print.zone, format)}><b>{format.label}</b><small>{format.hint}</small></button>)}
              </div>}
          </div> : <div class="tc-editor tc-empty"><p>Добавьте принт, чтобы выбрать место и формат печати.</p></div>}
          {print && needsSizing && <p class="tc-hint">Размеры на фото ориентировочные. Перед печатью проверим, сколько места остаётся между швами, карманами и застёжками.</p>}
          <p class="tc-hint">{sublimation ? 'Каждая сторона — по цене выбранного формата.' : `Самое дорогое нанесение — по полной цене, остальные со скидкой ${Math.round((1 - extraPrintFactor[1]) * 100)}%.`}</p>
        </section>
        {!shopper && studioLink}
        <fieldset class="tc-field tc-qty-field">
          <legend>Тираж</legend>
          <div class="tc-qty-presets tc-options" role="group" aria-label="Готовые тиражи">
            {runs.map(qty => <button key={qty} type="button" aria-pressed={selection.qty === qty} onClick={() => setQuantity(qty)}>{quantityLabel(qty)} шт.</button>)}
          </div>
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
          <p id={`${id}-qty-hint`} class="tc-hint" aria-live="polite">
            {quantityRaised ? `Тираж увеличен до ${minimum} шт.` : product.minQtyNote?.(selection) || (minimum > 1 ? `Заказ от ${minimum} шт.` : 'Можно ввести своё количество.')}
          </p>
        </fieldset>
      </div>
      <aside class="tc-result" id={`${id}-result`} aria-label="Расчёт стоимости" tabIndex={-1}>
        <h3>{shopper ? 'Стоимость тиража' : 'Ваш расчёт'}</h3>
        {!shopper && <p>{itemName}{color && ` · ${color.label.toLowerCase()} цвет`}</p>}
        {!shopper && breakdown}
        <div class="tc-total" aria-live="polite">
          <span>Итого за {quantityLabel(selection.qty)} шт.</span>
          <strong key={total} class={isIndividual ? 'tc-individual' : undefined}>{total}</strong>
        </div>
        {shopper ? <div class="gc-price-note">
          <details>
            <summary>Детали расчёта{quote && !quote.error && ` · ${rub(quote.unit)} за штуку`}</summary>
            <div class="gc-detail-body">
              {quote && !quote.error ? breakdown : <p>{!prints.length ? 'Добавьте принт для расчёта стоимости.' :
                quote?.error || `Для тиража больше ${product.qty.max} шт. подготовим индивидуальный расчёт.`}</p>}
            </div>
          </details>
        </div> : <>
          {!prints.length && <p>Добавьте принт для расчёта стоимости.</p>}
          {isIndividual && <p>Для тиража больше {product.qty.max} шт. подготовим индивидуальный расчёт.</p>}
          {quote?.error && <p role="alert">{quote.error}</p>}
        </>}
        <div class="tc-actions">
          <button type="button" class="tc-order" disabled={!orderable} onClick={() => save(true)}>Оформить заявку <span aria-hidden="true">↗</span></button>
          <button type="button" class="tc-save" disabled={!orderable || saved} onClick={() => save(false)}>
            {saved ? 'Добавлено в смету' : editingId ? 'Сохранить изменения' : 'Добавить в смету'}
          </button>
        </div>
        <CalculatorFiles />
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
