import SizePicker from '../garment/SizePicker';
import { withEditorSizes, sizedDetails, sizeSummary, type Sizes } from '@/lib/order-options';
import { textileUrlPreset } from '@/lib/textile-url';
import CartButton from '../islands/CartButton';
import { cartPreset } from '@/lib/cart-edit';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import CalculationSummary, { printSizeHint } from '../islands/CalculationSummary';
import TshirtViews from './TshirtViews';
import CalcPicker from '../objects/CalcPicker';
import CalculatorEstimate from '../islands/CalculatorEstimate';
import PrintStudioLink from '../islands/PrintStudioLink';
import { calculatorReturnState, editorForSelection, syncEditorLinks } from '@/lib/editor-links';
import { COLOR_FREE, COLOR_MIN, dtfPrint, GARMENT_COLORS, rub } from '@/data/pricing';
import { saveCalculation, ESTIMATE_EVENT, getEstimate, openOrder, type EstimateItem } from '@/lib/estimate';
import { fromPreset, initialConfig, isShoulder, MAX_PRINTS, models, places, printCount, tshirtOrder, type Format, type Model, type Print, type TshirtConfig } from '@/lib/tshirt-order';
import './TshirtCompact.css';
import './TshirtPreview.css';

type Photo = { src: string; srcSet: string[]; width: number; height: number };
const formats = Object.keys(dtfPrint) as Format[];
const shortPlaces = { left: 'Левое плечо', right: 'Правое плечо', both: 'Оба плеча' } as const;
const maxDesigns = 4;
const colorChoices = GARMENT_COLORS.map(color => COLOR_FREE.includes(color.id) ? color : { ...color, label: `${color.label} · от ${COLOR_MIN.tshirt} шт.` });
const shoulders = ['left', 'right', 'both'] as const;

function Pill<T extends string>({ value, current, onSelect, children }: {
  value: T; current: T; onSelect: (value: T) => void; children: string;
}) {
  return <button type="button" class="stc-pill" aria-pressed={current === value} onClick={() => onSelect(value)}>{children}</button>;
}

// Quantity constraints depend on the garment even while its print editor is empty.
function garmentQuote(config: TshirtConfig) {
  return tshirtOrder(config.prints.length ? config : { ...config, prints: initialConfig.prints });
}

export default function TshirtCalc({ front, back }: { front: Photo; back: Photo }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState(initialConfig);
  const [active, setActive] = useState(0);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [qtyRaised, setQtyRaised] = useState(false);
  const modified = useRef(false);
  const [editingId, setEditingId] = useState('');
  const section = useRef<HTMLElement>(null);
  const [sizes, setSizes] = useState<Sizes>({});
  const { item, min, quote, product } = garmentQuote(config);
  const summary = config.model === 'own' ? '' : sizeSummary(item.calc!.product, sizes, item.qty);
  item.details = sizedDetails(summary, item.details);
  if (summary) item.sizes = sizes;
  const matches = (row: EstimateItem) => row.id === editingId && row.qty === item.qty && row.details === item.details &&
    row.calc?.product === item.calc!.product && JSON.stringify(row.calc.sel.options) === JSON.stringify(item.calc!.sel.options);
  const saved = items.some(matches);
  const applications = printCount(config.prints);
  const color = GARMENT_COLORS.find(c => c.id === config.color)!;
  const print = config.prints[active];
  const editor = withEditorSizes(config.model === 'adult' && editorForSelection('tshirt-unisex', item.calc!.sel.options, item.qty, { side: print?.place, format: print?.format }), item.calc!.product, sizes, item.qty);
  useLayoutEffect(() => syncEditorLinks(editor), [editor]);
  const tinted = config.model !== 'own' && color.id !== 'white';
  const channels = color.swatch!.slice(1).match(/../g)!.map(hex => {
    const tone = parseInt(hex, 16) / 255;
    // The clean studio fabric has a median luminance of 0.90. Retain its fold contrast even for black cotton.
    const slope = .48 + .75 * tone;
    return { slope, intercept: tone - .9 * slope };
  });
  const format = dtfPrint[print?.format ?? 'a6'];
  const fabric = tinted ? color.id : 'white';

  function update(next: TshirtConfig, announceMinimum = false) {
    const qty = garmentQuote(next).item.qty;
    modified.current = true;
    if (announceMinimum || next.qty !== config.qty) setQtyRaised(announceMinimum && qty > next.qty);
    if (next.model !== config.model || (qty === 1 && config.qty !== 1)) setSizes({});
    setConfig({ ...next, qty });
  }
  function setPrint(index: number, patch: Partial<Print>) {
    update({ ...config, prints: config.prints.map((p, i) => i === index ? { ...p, ...patch } : p) });
    setActive(index);
  }
  function focusPrint(index: number) {
    setActive(index);
    requestAnimationFrame(() => section.current?.querySelector<HTMLElement>(
      matchMedia('(max-width: 47.99rem)').matches ? '.stc-editor select' : '.stc-editor button[aria-pressed=true]'
    )?.focus());
  }
  function save(thenOrder: boolean, separate = false) {
    if (!print || summary === null) return;
    if (separate || !getEstimate().some(matches)) setEditingId(saveCalculation(separate ? '' : editingId, item));
    if (thenOrder) openOrder({ estimate: true, source: 'tshirt-calc' });
  }
  useEffect(() => {
    const refresh = () => {
      const items = getEstimate();
      setItems(items);
      setEditingId(id => {
        if (!id || items.some(i => i.id === id)) return id;
        // A general inquiry must not silently add a deleted shirt back to the estimate.
        modified.current = false;
        return '';
      });
    };
    const previous = calculatorReturnState()?.studioTshirt;
    const cart = cartPreset();
    if (cart && !previous) {
      setConfig(fromPreset(cart));
      setEditingId(cart.itemId);
    } else if (previous) { setConfig(previous.config); setActive(previous.active); setEditingId(previous.itemId ?? ''); modified.current = true; }
    else {
      const preset = textileUrlPreset(location.search);
      if (preset && ['tshirt-unisex', 'tshirt-kids'].includes(preset.product)) update(fromPreset(preset), true);
    }
    const edit = previous?.itemId ?? cart?.itemId;
    if (previous?.sizes) setSizes(previous.sizes);
    else if (edit) setSizes(getEstimate().find(row => row.id === edit)?.sizes ?? {});
    refresh();
    // Only accept edits after restoring a configuration on browser back.
    setReady(true);
    const presetClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = (e.target as Element).closest<HTMLElement>('[data-tshirt-config], [data-tshirt-order]');
      if (!a) return;
      const data = a.dataset.tshirtConfig ?? a.dataset.tshirtOrder;
      if (!data) return;
      const next = fromPreset(JSON.parse(data));
      e.preventDefault();
      update(next);
      setSizes({});
      setEditingId('');
      setActive(0);
      setQtyRaised(false);
      if (a.hasAttribute('data-tshirt-order')) {
        setEditingId(saveCalculation('', tshirtOrder(next).item));
        openOrder({ estimate: true, source: 'tshirt-preset' });
      } else {
        section.current?.focus({ preventScroll: true });
        section.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
    };
    document.addEventListener('click', presetClick);
    window.addEventListener(ESTIMATE_EVENT, refresh);
    return () => {
      document.removeEventListener('click', presetClick);
      window.removeEventListener(ESTIMATE_EVENT, refresh);
    };
  }, []);
  useEffect(() => {
    const inquiry = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-tshirt-inquiry]')) return;
      if ((!modified.current || !print) && !getEstimate().length) return;
      event.preventDefault();
      event.stopPropagation();
      if (summary === null) {
        section.current?.querySelector<HTMLInputElement>('.garment-grid input')?.focus();
        return;
      }
      if (modified.current && print) save(true);
      else openOrder({ estimate: true });
    };
    document.addEventListener('click', inquiry, true);
    return () => document.removeEventListener('click', inquiry, true);
  }, [config, editingId, active, sizes]);
  const canAdd = config.prints.length < maxDesigns && applications < MAX_PRINTS;
  const canPair = print?.place === 'both' || applications < MAX_PRINTS;
  function changePlace(place: Print['place']) {
    setPrint(active, isShoulder(place) ? { place, format: 'a6' } : { place });
  }
  return <section id="tshirt-calc" class="stc" aria-labelledby="tc-title" tabIndex={-1} ref={section}>
    <h2 class="tc-title" id="tc-title">Печать на футболке</h2>
    <div class="tc-grid stc-layout">
      <fieldset class="stc-model"><legend>Модель футболки</legend><div class="stc-pills">
        {(Object.keys(models) as Model[]).map(model => <Pill key={model} value={model} current={config.model} onSelect={model => update({ ...config, model }, true)}>{models[model]}</Pill>)}
      </div></fieldset>
      <div class="stc-work">
      <div class="stc-choice">
        <div class="stc-top">
          {config.model === 'own' ? <p class="stc-own">Принесите чистую футболку с ровным участком под принт, без карманов и толстых швов.</p> :
            <CalcPicker label="Цвет футболки" groupId="shirt-color" choices={colorChoices} value={config.color} onChange={color => update({ ...config, color }, true)} />}
          <div class="stc-qty"><label for="stc-qty">Количество, шт.</label><div>
            <button type="button" aria-label="Уменьшить тираж" disabled={!ready || item.qty <= min} onClick={() => update({ ...config, qty: item.qty - 1 })}>−</button>
            <input id="stc-qty" disabled={!ready} type="number" min={min} step="1" inputMode="numeric" value={item.qty}
              onInput={e => { const q = e.currentTarget.valueAsNumber; if (Number.isSafeInteger(q) && q >= min) update({ ...config, qty: q }); }}
              onBlur={e => {
                const q = Math.max(min, Math.round(e.currentTarget.valueAsNumber));
                e.currentTarget.value = String(item.qty);
                if (Number.isSafeInteger(q) && q !== item.qty) update({ ...config, qty: q });
              }} />
            <button type="button" aria-label="Увеличить тираж" disabled={!ready || item.qty === Number.MAX_SAFE_INTEGER} onClick={() => update({ ...config, qty: item.qty + 1 })}>+</button>
          </div></div>
        </div>
        {config.model !== 'own' && <SizePicker ready={ready} product={item.calc!.product} qty={item.qty} value={sizes} onChange={next => { modified.current = true; setSizes(next); }} />}
        {qtyRaised && <p class="stc-note" role="status">Для этого цвета тираж увеличен до {min} шт.</p>}
      </div>
      <figure class="stc-preview">
        <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
          <defs><filter id="tc-fabric" color-interpolation-filters="sRGB">
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="linear" {...channels[0]} /><feFuncG type="linear" {...channels[1]} /><feFuncB type="linear" {...channels[2]} />
            </feComponentTransfer>
          </filter></defs>
        </svg>
        <TshirtViews front={front} back={back} tinted={tinted} fabric={fabric} prints={config.prints} active={active} onSelect={setActive} />
        <figcaption>
          <b>{print ? `${places[print.place]} · ${format.size}` : 'Футболка без нанесений'}</b>
          <PrintStudioLink href={editor} remember={() => ({ studioTshirt: { config, active, itemId: editingId, sizes } })} />
        </figcaption>
      </figure>
      <div class="stc-settings">
        {print && <div class="stc-editor">
          <fieldset class="stc-desktop"><legend>Место печати</legend><div class="stc-pills">
            {(['front','back'] as const).map(place => <Pill key={place} value={place} current={print.place} onSelect={changePlace}>{places[place]}</Pill>)}
            <button type="button" class="stc-pill" aria-pressed={isShoulder(print.place)} onClick={() => changePlace(isShoulder(print.place) ? print.place : 'left')}>На плечах</button>
          </div></fieldset>
          {isShoulder(print.place) && <fieldset class="stc-desktop"><legend>Плечо</legend><div class="stc-pills">{shoulders.map(place =>
            <button key={place} type="button" class="stc-pill" aria-pressed={print.place === place} disabled={place === 'both' && !canPair} onClick={() => changePlace(place)}>{shortPlaces[place]}{place === 'both' && ' · 2 нанесения'}</button>
          )}</div></fieldset>}
          <fieldset class="stc-desktop"><legend>Размер принта</legend><div class="stc-pills">
            {(isShoulder(print.place) ? ['a6'] as const : formats).map(f => <Pill key={f} value={f} current={print.format} onSelect={format => setPrint(active, { format })}>{dtfPrint[f].label + ' · ' + dtfPrint[f].size}</Pill>)}
          </div></fieldset>
          <div class="stc-mobile">
            <label>Место печати<select value={print.place} onChange={e => changePlace(e.currentTarget.value as Print['place'])}>
              {(Object.keys(places) as Print['place'][]).map(place => <option key={place} value={place} disabled={place === 'both' && !canPair}>{places[place]}{place === 'both' && ' · 2 нанесения'}</option>)}
            </select></label>
            <label>Размер принта<select value={print.format} onChange={e => setPrint(active, {format: e.currentTarget.value as Format})}>
              {(isShoulder(print.place) ? ['a6'] as const : formats).map(f => <option key={f} value={f}>{dtfPrint[f].label} · {dtfPrint[f].size}</option>)}
            </select></label>
          </div>
        </div>}
        {print && <p class="stc-note">{printSizeHint(print.format)} · {format.size}</p>}
        <div class="stc-tools">
          <button type="button" class="stc-add" disabled={!canAdd}
            onClick={() => {
              update({ ...config, prints: [...config.prints, { format: 'a6', place: config.prints.some(p => p.place === 'back') ? 'front' : 'back' }] });
              focusPrint(config.prints.length);
            }}>+ Добавить принт</button>
          {config.prints.length > 1 && <button type="button" class="stc-remove" onClick={() => {
            const prints = config.prints.filter((_, index) => index !== active);
            update({ ...config, prints });
            focusPrint(Math.min(active, prints.length - 1));
          }}>Удалить принт {active + 1}</button>}
        </div>
        <CalculationSummary category="textile" quote={print ? quote : undefined} product={product} selection={item.calc!.sel} chatQuote={item}
          prints={config.prints.flatMap((entry, index) => {
            const size = dtfPrint[entry.format];
            const sides = entry.place === 'both' ? ['left', 'right'] as const : [entry.place];
            return sides.map(side => ({
              label: places[side], size: size.label + ' · ' + size.size,
              edit: () => focusPrint(index),
            }));
          })}
          onQuantity={qty => update({ ...config, qty })} editing={!!editingId} saved={saved}
          onSeparate={() => saved ? setEditingId('') : save(false, true)} />
      </div>
      </div>
      <aside class="stc-result" id="tc-result" aria-label="Расчёт стоимости">
        <div class="stc-amount" aria-live="polite"><small>{ready ? `Итого за ${item.qty} шт.` : 'Расчёт загружается…'}</small><strong class={item.note ? 'stc-individual' : undefined}>{!print ? '—' : item.note ? 'По запросу' : rub(item.total)}</strong></div>
        <p class="stc-detail">{!print ? 'Добавьте принт для расчёта' : item.note ? 'Для тиража свыше 50 шт. рассчитаем цену индивидуально.' :
          rub(item.unitPrice) + ' за штуку'}</p>
        <div class="stc-actions">
          <CartButton disabled={!ready || !print || summary === null} editingId={editingId} saved={saved} save={() => save(false)} />
          <button type="button" class="tc-order" disabled={!ready || !print || summary === null} onClick={() => save(true)}>Оставить заявку ↗</button>
        </div>
      </aside>
    </div>
    <CalculatorEstimate items={items} editingId={editingId} onQuantity={(qty, row) => {
        update({ ...config, qty });
        setSizes(row.sizes ?? {});
      }}
      canEdit={row => row.calc?.cat === 'textile' && ['tshirt-unisex', 'tshirt-kids'].includes(row.calc.product)}
      onEdit={(preset, id) => {
        update(fromPreset(preset));
        setSizes(items.find(row => row.id === id)?.sizes ?? {});
        setEditingId(id);
        setActive(0);
        setQtyRaised(false);
        section.current?.focus({ preventScroll: true });
        section.current?.scrollIntoView({ block: 'start' });
      }} />
  </section>;
}
