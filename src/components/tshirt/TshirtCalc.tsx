import { useEffect, useRef, useState } from 'preact/hooks';
import { COLOR_MIN, dtfPrint, GARMENT_COLORS, rub } from '@/data/pricing';
import { addToEstimate, ESTIMATE_EVENT, getEstimate, openOrder, type EstimateItem } from '@/lib/estimate';
import { fromPreset, initialConfig, models, places, tshirtOrder, type Format, type Model, type Print, type TshirtConfig } from '@/lib/tshirt-order';
import './TshirtPreview.css';

type Photo = { src: string; srcSet: string[]; width: number; height: number };
const formats = Object.keys(dtfPrint) as Format[];
function photoProps(photo: Photo) {
  return { ...photo, srcSet: photo.srcSet.join(', ') };
}

export default function TshirtCalc({ front, back }: { front: Photo; back: Photo }) {
  const [config, setConfig] = useState(initialConfig);
  const [active, setActive] = useState(0);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const modified = useRef(false);
  const [savedId, setSavedId] = useState('');
  const section = useRef<HTMLElement>(null);
  const { item, min, blank, printsCost } = tshirtOrder(config);
  const color = GARMENT_COLORS.find(c => c.id === config.color)!;
  const tinted = config.model !== 'own' && color.id !== 'white';
  const channels = color.swatch!.slice(1).match(/../g)!.map(hex => {
    const tone = parseInt(hex, 16) / 255;
    // The clean studio fabric has a median luminance of 0.90. Retain its fold contrast even for black cotton.
    const slope = .48 + .75 * tone;
    return { slope, intercept: tone - .9 * slope };
  });
  const print = config.prints[active] ?? config.prints[0];
  const format = dtfPrint[print.format];
  const [width, height] = format.size.split(' ')[0].split('×').map(Number);

  function update(next: TshirtConfig) {
    modified.current = true;
    setSavedId('');
    setConfig({ ...next, qty: tshirtOrder(next).item.qty });
  }
  function setPrint(index: number, patch: Partial<Print>) {
    update({ ...config, prints: config.prints.map((p, i) => i === index ? { ...p, ...patch } : p) });
    setActive(index);
  }
  function save(thenOrder: boolean) {
    if (!getEstimate().some(row => row.id === savedId)) setSavedId(addToEstimate(item));
    if (thenOrder) openOrder({ estimate: true, source: 'tshirt-calc' });
  }
  useEffect(() => {
    const refresh = () => {
      const items = getEstimate();
      setItems(items);
      setSavedId(id => items.some(i => i.id === id) ? id : '');
    };
    refresh();
    const presetClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = (e.target as Element).closest<HTMLElement>('[data-tshirt-config], [data-tshirt-order]');
      if (!a) return;
      const data = a.dataset.tshirtConfig ?? a.dataset.tshirtOrder;
      if (!data) return;
      const next = fromPreset(JSON.parse(data));
      e.preventDefault();
      update(next);
      setActive(0);
      if (a.hasAttribute('data-tshirt-order')) {
        setSavedId(addToEstimate(tshirtOrder(next).item));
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
      if (!modified.current && !getEstimate().length) return;
      event.preventDefault();
      event.stopPropagation();
      if (modified.current) save(true);
      else openOrder({ estimate: true });
    };
    document.addEventListener('click', inquiry, true);
    return () => document.removeEventListener('click', inquiry, true);
  }, [config, savedId]);
  return <section id="tshirt-calc" class="tc" aria-labelledby="tc-title" tabIndex={-1} ref={section}>
    <h2 class="tc-title" id="tc-title">Рассчитать печать</h2>
    <div class="tc-grid">
      <fieldset class="tc-model tc-field"><legend>Футболка</legend><div class="tc-options">
        {(Object.keys(models) as Model[]).map(model => <button type="button" aria-pressed={model === config.model}
          onClick={() => update({ ...config, model })}>{models[model]}</button>)}
      </div></fieldset>
      <figure class="tc-preview">
        <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
          <defs><filter id="tc-fabric" color-interpolation-filters="sRGB">
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="linear" {...channels[0]} /><feFuncG type="linear" {...channels[1]} /><feFuncB type="linear" {...channels[2]} />
            </feComponentTransfer>
          </filter></defs>
        </svg>
        <div class="tc-stage" aria-hidden="true">
          <div class="tc-turn" data-show={print.place}>
            {(['front', 'back'] as const).map(side => <div class="tc-face" data-side={side}>
              <img {...photoProps(side === 'front' ? front : back)} style={{ filter: tinted ? 'url(#tc-fabric)' : undefined }} sizes="(max-width: 767px) 70vw, 32vw" alt="" decoding="async" loading="lazy" />
              <span class="tc-frame" style={{ width: `${width / 52 * 57}%`, aspectRatio: `${width}/${height}` }}><b>{format.label}</b></span>
            </div>)}
          </div>
        </div>
        <figcaption>Принт {active + 1} · {places[print.place]} · {format.label}, {format.size}</figcaption>
      </figure>
      <div class="tc-settings">
        {config.model === 'own' ? <p class="tc-hint">Считаем только нанесение. Принесите чистую футболку из хлопка, синтетики или смесовой ткани. Место под принт должно быть без толстых швов и карманов.</p> :
        <fieldset class="tc-field"><legend>Цвет <span>· {color.label}</span></legend><div class="tc-colors">
          {GARMENT_COLORS.map(c => <button type="button" class="tc-swatch" title={c.label} aria-label={c.label} aria-pressed={c.id === config.color}
            style={{ '--swatch': c.swatch }} onClick={() => update({ ...config, color: c.id })} />)}
        </div><p class="tc-hint">Белые и чёрные — от 1 шт., остальные цвета — от {COLOR_MIN.tshirt} шт.</p></fieldset>}
        {config.prints.map((p, i) => <fieldset class="tc-field tc-print" onFocusIn={() => setActive(i)}>
          <legend>Принт {i + 1}</legend>
          <div class="tc-options" role="group" aria-label={`Расположение принта ${i + 1}`}>
            {(Object.keys(places) as Print['place'][]).map(place => <button type="button" aria-pressed={p.place === place}
              onClick={() => setPrint(i, { place })}>{places[place]}</button>)}
          </div>
          <div class="tc-formats" role="group" aria-label={`Формат принта ${i + 1}`}>
            {formats.map(f => <button type="button" aria-pressed={p.format === f} onClick={() => setPrint(i, { format: f })}>
              <b>{dtfPrint[f].label}</b><small>{dtfPrint[f].size}</small></button>)}
          </div>
          {i > 0 && <button type="button" class="tc-remove" onClick={() => {
            update({ ...config, prints: config.prints.filter((_, j) => i !== j) });
            setActive(i - 1);
            section.current?.querySelectorAll<HTMLButtonElement>('.tc-print')[i-1]?.querySelector('button')?.focus();
          }}>Убрать принт {i + 1}</button>}
        </fieldset>)}
        {config.prints.length < 5 && <button type="button" class="tc-add" onClick={() => {
          update({ ...config, prints: [...config.prints, { format: 'a6', place: config.prints.length === 1 ? 'back' : 'front' }] });
          setActive(config.prints.length);
          requestAnimationFrame(() => section.current?.querySelectorAll('.tc-print')[config.prints.length]?.querySelector('button')?.focus({ preventScroll: true }));
        }}>+ Добавить принт</button>}
        <p class="tc-hint">До пяти принтов. Самый дорогой — по полной цене, каждый дополнительный — со скидкой 30%.</p>
        <fieldset class="tc-field"><legend>Тираж</legend><div class="tc-qty">
          <button type="button" aria-label="Уменьшить тираж" disabled={item.qty <= min} onClick={() => update({ ...config, qty: item.qty - 1 })}>−</button>
          <input type="number" aria-label="Тираж, штук" min={min} step="1" inputMode="numeric" value={item.qty}
            onInput={e => { const q = e.currentTarget.valueAsNumber; if (Number.isSafeInteger(q) && q >= min) update({ ...config, qty: q }); }}
            onBlur={e => { const q = e.currentTarget.valueAsNumber; e.currentTarget.value = String(item.qty); if (Number.isFinite(q) && Math.round(q) !== item.qty) update({ ...config, qty: Math.round(q) }); }} />
          <button type="button" aria-label="Увеличить тираж" onClick={() => update({ ...config, qty: item.qty + 1 })}>+</button>
        </div></fieldset>
      </div>
      <aside class="tc-result" aria-label="Расчёт стоимости">
        <h3>Ваш расчёт</h3>
        <p>{item.title}{config.model !== 'own' && ` · ${color.label.toLowerCase()} цвет`}</p>
        <dl>
          <div><dt>Изделие</dt><dd>{config.model === 'own' ? 'Своё' : item.note ? 'По запросу' : rub(blank)}</dd></div>
          <div><dt>Нанесение{config.prints.length > 1 && ` × ${config.prints.length}`}</dt><dd>{item.note ? 'По запросу' : rub(printsCost)}</dd></div>
          <div><dt>Цена за штуку</dt><dd>{item.note ? 'По запросу' : rub(item.unitPrice)}</dd></div>
        </dl>
        <div class="tc-total" aria-live="polite"><span>Итого за {item.qty} шт.</span><strong class={item.note ? 'tc-individual' : undefined}>{item.note ? 'Индивидуально' : rub(item.total)}</strong></div>
        {item.note && <p>Для тиража больше 50 шт. мастерская подготовит индивидуальный расчёт.</p>}
        <button type="button" class="tc-order" onClick={() => save(true)}>Оформить заявку <span aria-hidden="true">↗</span></button>
        <button type="button" class="tc-save" disabled={!!savedId} onClick={() => save(false)}>{savedId ? 'Добавлено в смету' : 'Добавить в смету'}</button>
      </aside>
    </div>
    {items.length > 0 && <details class="tc-estimate">
      <summary>Ваша смета ({items.length})</summary>
      <ul>{items.map(row => <li key={row.id}><b>{row.title}</b> · {row.details} · {row.qty} шт. · {row.note || rub(row.total)}</li>)}</ul>
      <button type="button" onClick={() => openOrder({ estimate: true })}>Открыть смету и оформить заявку</button>
    </details>}
  </section>;
}
