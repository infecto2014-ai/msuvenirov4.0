import { useEffect, useRef, useState } from 'preact/hooks';
import { COLOR_FREE, COLOR_MIN, dtfPrint, GARMENT_COLORS, GARMENT_MAX, rub } from '@/data/pricing';
import { addToEstimate, ESTIMATE_EVENT, getEstimate, openOrder, type EstimateItem } from '@/lib/estimate';
import { fromPreset, initialConfig, isShoulder, MAX_PRINTS, models, places, printCount, tshirtOrder, type Format, type Model, type Print, type TshirtConfig } from '@/lib/tshirt-order';
import './TshirtPreview.css';

type Photo = { src: string; srcSet: string[]; width: number; height: number };
const formats = Object.keys(dtfPrint) as Format[];
const colorGroups = [
  { label: 'Белые и чёрные', min: 1, colors: GARMENT_COLORS.filter(c => COLOR_FREE.includes(c.id)) },
  { label: 'Цветные', min: COLOR_MIN.tshirt, colors: GARMENT_COLORS.filter(c => !COLOR_FREE.includes(c.id)) },
];
const zoneGroups = [
  { label: 'Грудь и спина', zones: ['front', 'back'] },
  { label: 'Плечи', zones: ['left', 'right', 'both'] },
] as const;
const quantities = [...dtfPrint.a6.tiers.map(tier => tier.from), GARMENT_MAX];

function photoProps(photo: Photo) {
  return { ...photo, srcSet: photo.srcSet.join(', ') };
}

function ZoneIcon({ place }: { place: Print['place'] }) {
  return <svg class="tc-zone-icon" viewBox="0 0 40 36" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
    <path d="M15 3h10l7 3 6 9-7 4-3-3v17H12V16l-3 3-7-4 6-9 7-3Z" />
    <path d={place === 'back' ? 'M15 3q5 2 10 0' : 'M15 3q0 5 5 5t5-5'} />
    <g fill="currentColor" stroke="none">
      {place === 'front' && <rect x="15" y="11" width="5" height="6" rx="1" />}
      {place === 'back' && <rect x="16" y="11" width="8" height="10" rx="1" />}
      {(place === 'right' || place === 'both') && <path d="M9 8l4 2.5-3.5 5L6 13Z" />}
      {(place === 'left' || place === 'both') && <path d="M31 8l-4 2.5 3.5 5L34 13Z" />}
    </g>
  </svg>;
}

export default function TshirtCalc({ front, back }: { front: Photo; back: Photo }) {
  const [config, setConfig] = useState(initialConfig);
  const [active, setActive] = useState(0);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [qtyRaised, setQtyRaised] = useState(false);
  const modified = useRef(false);
  const [savedId, setSavedId] = useState('');
  const section = useRef<HTMLElement>(null);
  const { item, min, blank, printsCost } = tshirtOrder(config);
  const applications = printCount(config.prints);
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
  const previewSide = print.place === 'back' ? 'back' : 'front';
  const frames = print.place === 'both' ? ['left', 'right'] : [print.place];

  function update(next: TshirtConfig, announceMinimum = false) {
    const qty = tshirtOrder(next).item.qty;
    modified.current = true;
    setSavedId('');
    if (announceMinimum || next.qty !== config.qty) setQtyRaised(announceMinimum && qty > next.qty);
    setConfig({ ...next, qty });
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
      setQtyRaised(false);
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
      <fieldset class="tc-model tc-field"><legend>Модель футболки</legend><div class="tc-options">
        {(Object.keys(models) as Model[]).map(model => <button key={model} type="button" aria-pressed={model === config.model}
          onClick={() => update({ ...config, model }, true)}>{models[model]}</button>)}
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
          <div class="tc-turn" data-show={previewSide}>
            {(['front', 'back'] as const).map(side => <div key={side} class="tc-face" data-side={side}>
              <img {...photoProps(side === 'front' ? front : back)} style={{ filter: tinted ? 'url(#tc-fabric)' : undefined }} sizes="(max-width: 767px) 70vw, 32vw" alt="" decoding="async" loading="lazy" />
              {side === previewSide && frames.map(place => <span key={place} class="tc-frame" data-place={place}
                style={{ width: `${width / 52 * 57}%`, aspectRatio: `${width}/${height}` }}><b>{format.label}</b></span>)}
            </div>)}
          </div>
        </div>
        <figcaption>
          Принт {active + 1} · {places[print.place]} · {format.label}, {format.size}
          <a class="tc-preview-total" href="#tc-result">
            <span>К расчёту за {item.qty} шт. <span aria-hidden="true">↘</span></span>
            <strong>{item.note ? 'По запросу' : rub(item.total)}</strong>
          </a>
        </figcaption>
      </figure>
      <div class="tc-settings">
        {config.model === 'own' ? <p class="tc-hint">Считаем только нанесение. Принесите чистую футболку из хлопка, синтетики или смесовой ткани. Место под принт должно быть без толстых швов и карманов.</p> :
        <fieldset class="tc-field tc-palette"><legend>Цвет футболки</legend>
          <div class="tc-color-groups">
            {colorGroups.map(group => <div class="tc-color-group" key={group.min} role="group" aria-labelledby={`tc-colors-${group.min}`}>
              <p class="tc-color-heading" id={`tc-colors-${group.min}`}><strong>{group.label}</strong> <span>от {group.min} шт.</span></p>
              <div class="tc-colors">
                {group.colors.map(c => <button key={c.id} type="button" class="tc-swatch" aria-pressed={c.id === config.color}
                  style={{ '--swatch': c.swatch }} onClick={() => update({ ...config, color: c.id }, true)}>
                  <span class="tc-color-chip" aria-hidden="true" /><span>{c.label}</span>
                </button>)}
              </div>
            </div>)}
          </div>
          <div class="tc-adjustment" role="status">
            {qtyRaised && `Тираж увеличен до ${min} шт. для цветной футболки.`}
          </div>
        </fieldset>}
        {config.prints.map((p, i) => <fieldset class="tc-field tc-print" key={i} onFocusIn={() => setActive(i)}>
          <legend>Принт {i + 1}</legend>
          <div class="tc-zones">
            {zoneGroups.map(({ label, zones }, group) => <div class="tc-zone-group" key={label} role="group" aria-labelledby={`tc-zones-${i}-${group}`}>
              <p class="tc-zone-heading" id={`tc-zones-${i}-${group}`}>{label}{group === 1 && <span>Только {dtfPrint.a6.label}</span>}</p>
              <div class="tc-zone-grid">
                {zones.map(place => <button key={place} type="button" class="tc-zone" aria-pressed={p.place === place}
                  disabled={place === 'both' && p.place !== 'both' && applications + 1 > MAX_PRINTS}
                  onClick={() => setPrint(i, isShoulder(place) ? { place, format: 'a6' } : { place })}>
                  <ZoneIcon place={place} />
                  <span class="tc-zone-label">{places[place]}{place === 'both' && <small>2 нанесения</small>}</span>
                </button>)}
              </div>
            </div>)}
          </div>
          {isShoulder(p.place) ?
            <p class="tc-format-note"><b>{dtfPrint.a6.label}</b> {dtfPrint.a6.size}{p.place === 'both' && ' на каждом плече'}</p> :
            <div class="tc-formats" role="group" aria-label={`Формат принта ${i + 1}`}>
              <span class="tc-format-label">Формат {places[p.place].toLowerCase()}</span>
              {formats.map(f => <button key={f} type="button" aria-pressed={p.format === f} onClick={() => setPrint(i, { format: f })}>
                <b>{dtfPrint[f].label}</b><small>{dtfPrint[f].size}</small></button>)}
            </div>}
          {i > 0 && <button type="button" class="tc-remove" onClick={() => {
            update({ ...config, prints: config.prints.filter((_, j) => i !== j) });
            setActive(i - 1);
            section.current?.querySelectorAll('.tc-print')[i - 1]?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
          }}>Убрать принт {i + 1}</button>}
        </fieldset>)}
        {applications < MAX_PRINTS && <button type="button" class="tc-add" onClick={() => {
          update({ ...config, prints: [...config.prints, { format: 'a6', place: config.prints.length === 1 ? 'back' : 'front' }] });
          setActive(config.prints.length);
          requestAnimationFrame(() => section.current?.querySelectorAll('.tc-print')[config.prints.length]?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
        }}>+ Добавить принт</button>}
        <p class="tc-hint">До {MAX_PRINTS} нанесений. Самое дорогое — по полной цене, остальные со скидкой 30%.</p>
        <fieldset class="tc-field tc-qty-field"><legend>Тираж</legend>
          <div class="tc-qty-presets tc-options" role="group" aria-label="Готовые варианты тиража">
            {quantities.filter(q => q >= min).map(q => <button key={q} type="button" aria-pressed={q === item.qty}
              onClick={() => { setQtyRaised(false); update({ ...config, qty: q }); }}>{q} шт.</button>)}
          </div>
          <div class="tc-qty">
            <button type="button" aria-label="Уменьшить тираж" disabled={item.qty <= min} onClick={() => update({ ...config, qty: item.qty - 1 })}>−</button>
            <input type="number" aria-label="Тираж, штук" aria-describedby="tc-qty-hint" min={min} step="1" inputMode="numeric" value={item.qty}
              onInput={e => { const q = e.currentTarget.valueAsNumber; if (Number.isSafeInteger(q) && q >= min) update({ ...config, qty: q }); }}
              onBlur={e => {
                const q = Math.max(min, Math.round(e.currentTarget.valueAsNumber));
                e.currentTarget.value = String(item.qty);
                if (Number.isSafeInteger(q) && q !== item.qty) update({ ...config, qty: q });
              }} />
            <button type="button" aria-label="Увеличить тираж" disabled={item.qty === Number.MAX_SAFE_INTEGER} onClick={() => update({ ...config, qty: item.qty + 1 })}>+</button>
          </div>
          <p class="tc-hint" id="tc-qty-hint">Можно ввести своё количество</p>
        </fieldset>
      </div>
      <aside class="tc-result" id="tc-result" aria-label="Расчёт стоимости" tabIndex={-1}>
        <h3>Ваш расчёт</h3>
        <p>{item.title}{config.model !== 'own' && ` · ${color.label.toLowerCase()} цвет`}</p>
        <dl>
          <div><dt>Изделие</dt><dd>{config.model === 'own' ? 'Своё' : item.note ? 'По запросу' : rub(blank)}</dd></div>
          <div><dt>{applications === 1 ? 'Нанесение' : `Нанесения × ${applications}`}</dt><dd>{item.note ? 'По запросу' : rub(printsCost)}</dd></div>
          <div><dt>Цена за штуку</dt><dd>{item.note ? 'По запросу' : rub(item.unitPrice)}</dd></div>
        </dl>
        <div class="tc-total" aria-live="polite"><span>Итого за {item.qty} шт.</span><strong class={item.note ? 'tc-individual' : undefined}>{item.note ? 'Индивидуально' : rub(item.total)}</strong></div>
        {item.note && <p>Для тиража больше 50 шт. мастерская подготовит индивидуальный расчёт.</p>}
        <div class="tc-actions">
          <button type="button" class="tc-order" onClick={() => save(true)}>Оформить заявку <span aria-hidden="true">↗</span></button>
          <button type="button" class="tc-save" disabled={!!savedId} onClick={() => save(false)}>{savedId ? 'Добавлено в смету' : 'Добавить в смету'}</button>
        </div>
      </aside>
    </div>
    {items.length > 0 && <details class="tc-estimate">
      <summary>Ваша смета ({items.length})</summary>
      <ul>{items.map(row => <li key={row.id}><b>{row.title}</b> · {row.details} · {row.qty} шт. · {row.note || rub(row.total)}</li>)}</ul>
      <button type="button" onClick={() => openOrder({ estimate: true })}>Открыть смету и оформить заявку</button>
    </details>}
  </section>;
}
