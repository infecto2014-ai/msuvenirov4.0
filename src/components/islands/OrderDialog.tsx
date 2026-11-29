import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ESTIMATE_EVENT,
  ORDER_OPEN_EVENT,
  clearEstimate,
  estimateTotal,
  getEstimate,
  removeFromEstimate,
  FILES_EVENT,
  getOrderFiles,
  setOrderFiles,
  setEstimateQty,
  stepQty,
  type EstimateItem,
} from '@/lib/estimate';
import { ACCEPT, IMAGE_ACCEPT, MAX_FILES, orderIntakeEnabled, phoneDigits, sendOrder, validateFiles, type ContactMethod } from '@/lib/order';
import { formatPhone } from '@/lib/phone';
import { findProduct, rub } from '@/data/pricing';
import { site } from '@/data/site';
import ConsentField from './ConsentField';
import './OrderDialog.css';

const methods: { id: ContactMethod; label: string }[] = [
  { id: 'phone', label: 'Звонок' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'max', label: 'MAX' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'vk', label: 'ВКонтакте' },
];

const Cross = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);
const Warn = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 7.5v5.5M12 16.6h.01" />
  </svg>
);
const Clip = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
  </svg>
);
const Tick = () => (
  <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done' } | { kind: 'error'; message: string };

export default function OrderDialog({ compact: compactDefault = false }: { compact?: boolean }) {
  const [showEstimate, setShowEstimate] = useState(false);
  const compact = compactDefault && !showEstimate;
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState<ContactMethod>('phone');
  const [email, setEmail] = useState('');
  const [comment, setComment] = useState('');
  const [product, setProduct] = useState('');
  const [files, setFilesState] = useState<File[]>([]);
  // files live in a shared store so a calculator can attach them before the form opens
  const setFiles = (f: File[]) => setOrderFiles(f);
  useEffect(() => {
    setFilesState(getOrderFiles());
    const on = (e: Event) => setFilesState([...(e as CustomEvent<File[]>).detail]);
    window.addEventListener(FILES_EVENT, on);
    return () => window.removeEventListener(FILES_EVENT, on);
  }, []);
  const [fileError, setFileError] = useState('');
  const [website, setWebsite] = useState('');
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [drag, setDrag] = useState(false);
  // where focus goes after closing: the opener, or the «Меню» button when the opener was inside the closed mobile sheet
  const returnTo = useRef<HTMLElement | null>(null);
  // bumped by a submit with errors; the effect below focuses the first invalid field after it is rendered
  const [invalidTry, setInvalidTry] = useState(0);
  useEffect(() => {
    if (invalidTry) dialog.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [invalidTry]);
  useEffect(() => {
    const dlg = dialog.current;
    if (!dlg) return;
    const onClose = () => {
      const el = returnTo.current;
      returnTo.current = null;
      // the browser returns focus to the opener itself; only a hidden opener needs help
      if (el && el.isConnected && el.getClientRects().length) el.focus();
    };
    dlg.addEventListener('close', onClose);
    return () => dlg.removeEventListener('close', onClose);
  }, []);

  useEffect(() => {
    setItems(getEstimate());
    const onChange = (e: Event) => setItems([...(e as CustomEvent<EstimateItem[]>).detail]);
    const onOpen = (opener?: Element | null, selectedProduct = '', estimate = false) => {
      setShowEstimate(estimate);
      const from = (opener ?? document.activeElement) as HTMLElement | null;
      const sheet = from?.closest('details.mnav');
      returnTo.current = sheet ? sheet.querySelector<HTMLElement>('summary') : from;
      setProduct(selectedProduct);
      setItems(getEstimate());
      // the mobile menu sheet lies under the dialog: close it so it does not hang behind
      document.querySelectorAll<HTMLDetailsElement>('details.mnav[open]').forEach((d) => (d.open = false));
      const dlg = dialog.current;
      if (dlg && !dlg.open) {
        setStatus((previous) => previous.kind === 'done' ? { kind: 'idle' } : previous);
        setConsent(false);
        setTouched(false);
        dlg.showModal();
        // Keep the keyboard closed when the compact sheet opens on a phone.
        if (!compactDefault || matchMedia('(pointer: fine)').matches) dlg.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const el = target.closest<HTMLElement>('[data-order]');
      if (el) {
        e.preventDefault();
        // buttons like «Заказать» on a popular item pass what is ordered: data-order="Футболка с принтом А4, 1 шт"
        const what = el.dataset.order?.trim();
        // plain «Заявка» buttons use data-order=""; a bare `data-order` would be rendered by Astro as "true" — not an item
        if (what && what !== 'true') setComment((c) => (c.includes(what) ? c : c ? `${c}\n${what}` : what));
        const selectedProduct = el.dataset.orderProduct ?? '';
        onOpen(selectedProduct ? document.activeElement : el, selectedProduct);
      }
    };
    window.addEventListener(ESTIMATE_EVENT, onChange);
    const onOpenEvent = (event: Event) => onOpen(null, '', Boolean((event as CustomEvent).detail?.estimate));
    window.addEventListener(ORDER_OPEN_EVENT, onOpenEvent);
    document.addEventListener('click', onClick);
    if (location.hash === '#zakaz') onOpen(null);
    return () => {
      window.removeEventListener(ESTIMATE_EVENT, onChange);
      window.removeEventListener(ORDER_OPEN_EVENT, onOpenEvent);
      document.removeEventListener('click', onClick);
    };
  }, [compactDefault]);

  const close = () => dialog.current?.close();

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const incoming = Array.from(list);
    const next = [...files, ...incoming];
    const err = validateFiles(next, compact);
    setFileError(err ?? '');
    if (!err) {
      setFiles(next);
    }
  };

  const nameOk = name.trim().length >= 2;
  const phoneOk = /^7\d{10}$/.test(phoneDigits(phone));
  const emailOk = compact || !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const total = estimateTotal(items);
  const hasFrom = items.some((i) => i.from);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (status.kind === 'sending' || !orderIntakeEnabled) return;
    setTouched(true);
    if (!nameOk || !phoneOk || !emailOk || !consent) {
      // move focus to the first field with an error (after the render that marks it), so it is seen and announced
      setInvalidTry((n) => n + 1);
      return;
    }
    const invalidFiles = validateFiles(files, compact);
    if (invalidFiles) {
      setFileError(invalidFiles);
      dialog.current?.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
      return;
    }
    setStatus({ kind: 'sending' });
    const description = [product, comment.trim()].filter(Boolean).join('\n');
    const orderItems = compact ? [] : items;
    const res = await sendOrder({ name, phone, contactMethod: method, email, comment: description, items: orderItems, files, website, consent, compact });
    if (res.ok) {
      setStatus({ kind: 'done' });
      if (!compact) clearEstimate();
      setFiles([]);
      setName('');
      setPhone('');
      setEmail('');
      setComment('');
      setMethod('phone');
      setConsent(false);
    } else {
      setStatus({ kind: 'error', message: res.message });
    }
  };

  return (
    <>
      <dialog
        ref={dialog}
        class={compact ? 'order order--compact' : 'order'}
        aria-labelledby="order-title"
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <div class="order-box">
          <button type="button" class="order-close" aria-label="Закрыть" onClick={close}>
            <Cross />
          </button>

          {status.kind === 'done' ? (
            <div class="order-done">
              <div class="order-done-mark">
                <Tick />
              </div>
              <h2 id="order-title">Заявка отправлена</h2>
              <p>Менеджер свяжется с вами в рабочее время ({site.hours.toLowerCase()}). Если срочно — позвоните: <a href={site.phoneHref}>{site.phone}</a>.</p>
              <button type="button" class="order-btn" onClick={close}>
                Хорошо
              </button>
            </div>
          ) : (
            <form method="post" action="/api/orders" onSubmit={submit} noValidate>
              <h2 id="order-title">{compact ? 'Обсудим заказ' : items.length ? 'Ваша смета' : 'Заявка на расчёт'}</h2>
              {!compact && items.length === 0 && <p class="order-empty">В смете пока пусто</p>}
              {compact && product && <p class="order-product">{product}</p>}
              <p class="order-sub">
                {compact ? 'Оставьте номер — позвоним и уточним детали заказа.' : items.length
                  ? 'Проверьте позиции и оставьте контакты — уточним детали и подтвердим цену.'
                  : 'Опишите задачу и приложите макет — рассчитаем стоимость и подскажем лучший вариант.'}
              </p>

              {!compact && items.length > 0 && (
                <div class="order-items">
                  {items.map((i) => {
                    const p = i.calc ? findProduct(i.calc.cat, i.calc.product) : undefined;
                    const rules = p && i.calc ? p.qtyFor?.(i.calc.sel) ?? p.qty : undefined;
                    const minQty = rules && i.calc ? Math.max(rules.min, p?.minQty?.(i.calc.sel) ?? 0) : undefined;
                    const less = rules ? stepQty(rules, i.qty, -1, minQty) : i.qty;
                    const more = rules ? stepQty(rules, i.qty, 1, minQty) : i.qty;
                    const sheets = i.calc?.cat === 'transfers' || i.calc?.product === 'vinyl-pack';
                    const packs = i.calc?.product === 'sticker-pack';
                    const fixedRun = i.calc?.product === 'cal-pocket';
                    const unit = sheets ? 'л.' : packs ? 'наб.' : 'шт';
                    const qtyLabel = sheets ? 'Количество листов' : packs ? 'Количество наборов' : 'Количество';
                    return (
                      <div class="order-item">
                        <div class="order-item-text">
                          <b>{i.title}</b>
                          <span>
                            {i.details}
                            {!rules && `${i.details ? ' · ' : ''}${i.qty.toLocaleString('ru-RU')} ${unit}`}
                            {!i.note && (fixedRun ? ' · Цена за тираж' : ` · ${i.from ? 'от ' : ''}${rub(i.unitPrice)} / ${sheets ? 'лист' : packs ? 'набор' : 'шт'}`)}
                          </span>
                          {i.note && <span class="order-item-note">{i.note}</span>}
                          {rules && (
                            <span class="order-qty" role="group" aria-label={`${qtyLabel}: ${i.title}`}>
                              <button type="button" aria-label="Меньше" disabled={less >= i.qty} onClick={() => setEstimateQty(i.id, less)}>
                                −
                              </button>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={minQty}
                                max={rules.individualAbove ? undefined : rules.max}
                                value={i.qty}
                                aria-label={sheets || packs ? qtyLabel : 'Количество, шт'}
                                onChange={(e) => {
                                  const input = e.currentTarget;
                                  input.value = String(setEstimateQty(i.id, Number(input.value)) ?? i.qty);
                                }}
                              />
                              <span>{unit}</span>
                              <button type="button" aria-label="Больше" disabled={more <= i.qty || !Number.isSafeInteger(more)} onClick={() => setEstimateQty(i.id, more)}>
                                +
                              </button>
                            </span>
                          )}
                        </div>
                        <span class="order-item-sum">
                          {i.note ? '—' : `${i.from ? 'от ' : ''}${rub(i.total)}`}
                        </span>
                        <button type="button" class="order-item-del" aria-label={`Удалить: ${i.title}`} onClick={() => removeFromEstimate(i.id)}>
                          <Cross />
                        </button>
                      </div>
                    );
                  })}
                  <div class="order-items-total">
                    <span>Итого по смете</span>
                    <b>
                      {hasFrom ? 'от ' : ''}
                      {items.every(i => i.note) ? 'Индивидуально' : rub(total)}
                    </b>
                  </div>
                  <a class="order-more" href="/price" onClick={close}>
                    + Добавить ещё изделие
                  </a>
                </div>
              )}

              <div class="order-fields">
                <label class="order-field">
                  <span class="order-label">Имя *</span>
                  <input
                    class="order-input"
                    name="name"
                    required
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    aria-invalid={touched && !nameOk}
                    aria-describedby={touched && !nameOk ? 'order-name-err' : undefined}
                    onInput={(e) => setName((e.target as HTMLInputElement).value)}
                  />
                  {touched && !nameOk && (
                    <span class="order-err" id="order-name-err" role="alert">
                      <Warn />
                      Как к вам обращаться?
                    </span>
                  )}
                </label>
                <label class="order-field">
                  <span class="order-label">Телефон *</span>
                  <input
                    class="order-input"
                    name="phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    inputMode="tel"
                    placeholder="+7 (___) ___-__-__"
                    value={phone}
                    aria-invalid={touched && !phoneOk}
                    aria-describedby={touched && !phoneOk ? 'order-phone-err' : undefined}
                    onInput={(e) => setPhone(formatPhone((e.target as HTMLInputElement).value))}
                  />
                  {touched && !phoneOk && (
                    <span class="order-err" id="order-phone-err" role="alert">
                      <Warn />
                      Проверьте номер: нужно 11 цифр
                    </span>
                  )}
                </label>
              </div>

              {!compact && <div class="order-field">
                <span class="order-label" id="order-method">Как удобнее связаться?</span>
                <div class="order-chips" role="radiogroup" aria-labelledby="order-method">
                  {methods.map((m) => (
                    <button type="button" class="order-chip" role="radio" aria-checked={method === m.id} onClick={() => setMethod(m.id)}>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>}

              <label class="order-field">
                <span class="order-label">
                  {compact ? <>Описание заказа <span class="order-opt">(по желанию)</span></> : 'Комментарий'}
                </span>
                <textarea
                  class="order-input"
                  name="comment"
                  maxLength={2000}
                  placeholder="Что печатаем, к какой дате, размеры, цвета…"
                  value={comment}
                  onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)}
                />
              </label>

              {!compact && <label class="order-field">
                <span class="order-label">E-mail <span class="order-opt">(необязательно)</span></span>
                <input class="order-input" name="email" type="email" autoComplete="email" maxLength={120} value={email} aria-invalid={touched && !emailOk} aria-describedby={touched && !emailOk ? 'order-email-err' : undefined} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
                {touched && !emailOk && <span class="order-err" id="order-email-err" role="alert">Проверьте адрес электронной почты.</span>}
              </label>}

              <div
                class={`order-drop${drag ? ' is-drag' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  addFiles(e.dataTransfer?.files ?? null);
                }}
              >
                <label class="order-drop-label">
                  <span class="order-drop-ic">
                    <Clip />
                  </span>
                  <input
                    type="file"
                    multiple
                    accept={compact ? IMAGE_ACCEPT : ACCEPT}
                    class="order-file"
                    onChange={(e) => {
                      addFiles(e.currentTarget.files);
                      e.currentTarget.value = '';
                    }}
                  />
                  <span class="order-drop-text">
                    <span>
                      {compact ? <b>Прикрепить изображения</b> : <><b>Прикрепить макет</b> или перетащите файлы сюда</>}
                    </span>
                    <small>{compact
                      ? files.length ? `Прикреплено: ${files.length} из ${MAX_FILES}` : `До ${MAX_FILES} изображений · по желанию`
                      : 'До 10 файлов, до 20 МБ каждый и до 50 МБ вместе'}</small>
                  </span>
                </label>
                {files.length > 0 && (
                  <ul class="order-files">
                    {files.map((f, idx) => (
                      <li>
                        <span>{f.name}</span>
                        <button type="button" aria-label={`Убрать файл ${f.name}`} onClick={() => {
                          setFiles(files.filter((_, j) => j !== idx));
                          setFileError('');
                        }}>
                          <Cross />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {fileError && (
                  <p class="order-err" role="alert">
                    <Warn />
                    {fileError}
                  </p>
                )}
              </div>

              {/* honeypot: hidden from people, bots fill it */}
              <label class="order-hp" aria-hidden="true">
                Сайт
                <input tabIndex={-1} autoComplete="off" value={website} onInput={(e) => setWebsite((e.target as HTMLInputElement).value)} />
              </label>

              {status.kind === 'error' && (
                <p class="order-fail" role="alert">
                  <Warn />
                  {status.message}
                </p>
              )}

              <ConsentField id="order-consent" checked={consent} invalid={touched && !consent} onChange={setConsent} />
              {!orderIntakeEnabled && <p class="order-legal">Онлайн-заявки пока недоступны. <a href={site.phoneHref}>Позвоните нам</a>.</p>}
              <button type="submit" class="order-btn" disabled={!orderIntakeEnabled || status.kind === 'sending'}>
                {status.kind === 'sending' ? 'Отправляем…' : !compact && items.length ? 'Отправить смету' : 'Отправить заявку'}
              </button>
              {!compact && <p class="order-legal">Частным лицам — предоплата 50%, организациям — оплата по счёту.</p>}
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
