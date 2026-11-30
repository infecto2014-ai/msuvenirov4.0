import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ESTIMATE_EVENT,
  ORDER_OPEN_EVENT,
  clearEstimate,
  dismissRetiredCards,
  estimateTotal,
  flyerOrderMinimum,
  flyerRunError,
  getEstimate,
  hasRetiredCards,
  removeFromEstimate,
  FILES_EVENT,
  getOrderFiles,
  restoreOrderFiles,
  savedOrderFiles,
  setOrderFiles,
  setEstimateQty,
  stepQty,
  type EstimateItem,
} from '@/lib/estimate';
import { ACCEPT, MAX_FILES, orderIntakeEnabled, sendOrder, validateFiles, type ContactMethod } from '@/lib/order';
import { validateContact } from '@/lib/order-contact';
import { findProduct, rub } from '@/data/pricing';
import { site } from '@/data/site';
import { getDesignFiles } from '@/lib/estimate-design';
import DesignLink from './DesignLink';
import ConsentField from './ConsentField';
import './OrderDialog.css';

const methods = {
  phone: { label: 'Телефон', placeholder: '+7 (___) ___-__-__', type: 'tel', error: 'Проверьте номер телефона.', reply: 'Позвоним вам' },
  telegram: { label: 'Telegram', placeholder: '@username, t.me/username или телефон', type: 'text', error: 'Укажите имя пользователя, ссылку t.me или телефон.', reply: 'Ответим в Telegram' },
  email: { label: 'Почта', placeholder: 'name@example.ru', type: 'email', error: 'Проверьте адрес электронной почты.', reply: 'Ответим по почте' },
  max: { label: 'MAX', placeholder: 'Телефон или ссылка max.ru/u/…', type: 'text', error: 'Укажите номер телефона или ссылку на профиль MAX.', reply: 'Ответим в MAX' },
} as const;

const methodIds = Object.keys(methods) as ContactMethod[];

const estimateUnit = (item: EstimateItem) => item.calc?.cat === 'transfers' || item.calc?.product === 'vinyl-pack'
  ? 'л.' : item.calc?.product === 'sticker-pack' ? 'наб.' : 'шт.';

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
    <path d="m20.5 11.5-9 9a5 5 0 0 1-7-7l10-10a3.5 3.5 0 0 1 5 5l-10 10a2 2 0 0 1-3-3l9-9" />
  </svg>
);
const Tick = () => (
  <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done'; method: ContactMethod } | { kind: 'error'; message: string };

export default function OrderDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [flyerDrafts, setFlyerDrafts] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<ContactMethod>('phone');
  const [contacts, setContacts] = useState<Partial<Record<ContactMethod, string>>>({});
  const [comment, setComment] = useState('');
  const [product, setProduct] = useState('');
  const [direction, setDirection] = useState<string | undefined>();
  const [corporateComment, setCorporateComment] = useState('');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState('');
  const [files, setFilesState] = useState<File[]>([]);
  // Files live in a shared store so a calculator can attach them before the form opens.
  useEffect(() => {
    setFilesState(getOrderFiles());
    const on = (e: Event) => setFilesState([...(e as CustomEvent<File[]>).detail]);
    window.addEventListener(FILES_EVENT, on);
    void restoreOrderFiles().catch(() => setFileError('Не удалось открыть хранилище вложений браузера.'));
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
    const viewport = window.visualViewport;
    const updateViewport = () => {
      if (!viewport) return;
      dlg.style.setProperty('--order-height', `${viewport.height}px`);
      dlg.style.setProperty('--order-top', `${viewport.offsetTop}px`);
      dlg.style.setProperty('--order-bottom', `${Math.max(0, document.documentElement.clientHeight - viewport.offsetTop - viewport.height)}px`);
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    dlg.addEventListener('close', onClose);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      dlg.removeEventListener('close', onClose);
    };
  }, []);

  useEffect(() => {
    if (status.kind === 'done') dialog.current?.querySelector<HTMLElement>('.order-done h2')?.focus();
  }, [status]);

  useEffect(() => {
    setItems(getEstimate());
    const onChange = (e: Event) => setItems([...(e as CustomEvent<EstimateItem[]>).detail]);
    const onOpen = (opener?: Element | null, selectedProduct = '', corporateDirection?: string) => {
      const from = (opener ?? document.activeElement) as HTMLElement | null;
      const sheet = from?.closest('details.mnav');
      returnTo.current = sheet ? sheet.querySelector<HTMLElement>('summary') : from;
      setProduct(selectedProduct);
      setDirection(corporateDirection);
      setFlyerDrafts({});
      setItems(getEstimate());
      // the mobile menu sheet lies under the dialog: close it so it does not hang behind
      document.querySelectorAll<HTMLDetailsElement>('details.mnav[open]').forEach((d) => (d.open = false));
      const dlg = dialog.current;
      if (dlg && !dlg.open) {
        setStatus((previous) => previous.kind === 'done' ? { kind: 'idle' } : previous);
        setConsent(false);
        setTouched(false);
        dlg.showModal();
        dlg.querySelector<HTMLElement>('.order-close')?.focus();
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
        const corporateDirection = el.dataset.corporateInquiry;
        if (corporateDirection === undefined && what && what !== 'true') setComment((c) => (c.includes(what) ? c : c ? `${c}\n${what}` : what));
        const selectedProduct = el.dataset.orderProduct ?? '';
        onOpen(el.closest('[data-product-dialog]') ? document.activeElement : el, selectedProduct, corporateDirection);
      }
    };
    window.addEventListener(ESTIMATE_EVENT, onChange);
    const onOpenEvent = () => onOpen(null);
    window.addEventListener(ORDER_OPEN_EVENT, onOpenEvent);
    document.addEventListener('click', onClick);
    if (location.hash === '#zakaz') onOpen(null);
    return () => {
      window.removeEventListener(ESTIMATE_EVENT, onChange);
      window.removeEventListener(ORDER_OPEN_EVENT, onOpenEvent);
      document.removeEventListener('click', onClick);
    };
  }, []);

  const close = () => dialog.current?.close();

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const incoming = Array.from(list);
    const next = [...files, ...incoming];
    const err = validateFiles(next);
    setFileError(err ?? '');
    if (!err) {
      void setOrderFiles(next).catch(() => setFileError('Файлы доступны в этой вкладке. Сохранить их после перезагрузки не удалось.'));
    }
  };

  const contact = contacts[method] ?? '';
  const channel = methods[method];
  const contactOk = validateContact(method, contact.trim());
  const hasEstimate = items.length > 0;
  const fixRun = items.some(item => flyerDrafts[item.id] !== undefined || flyerRunError(item));
  useEffect(() => {
    const summary = dialog.current?.querySelector<HTMLDetailsElement>('.order-items');
    if (fixRun && summary) summary.open = true;
  }, [fixRun]);
  function editFlyerQty(item: EstimateItem, raw: string) {
    const updated = /^\d+$/.test(raw) ? setEstimateQty(item.id, Number(raw)) : undefined;
    setFlyerDrafts(previous => {
      const next = { ...previous };
      if (updated === undefined) next[item.id] = raw;
      else delete next[item.id];
      return next;
    });
  }
  const corporate = direction === undefined ? undefined : { direction, quantity, date };
  const description = corporate ? corporateComment : [product, comment.trim()].filter(Boolean).join('\n').slice(0, 2000);
  const contentOk = Boolean(corporate || comment.trim() || files.length || hasEstimate);
  const estimateAmount = fixRun ? 'Проверьте тираж' : items.every((item) => item.note)
    ? 'Индивидуально'
    : `${items.some((item) => item.from) ? 'от ' : ''}${rub(estimateTotal(items))}`;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (status.kind === 'sending' || !orderIntakeEnabled || fixRun) return;
    setTouched(true);
    if (!contentOk || !contactOk || !consent) {
      setInvalidTry((n) => n + 1);
      return;
    }
    if (corporate && !dialog.current?.querySelector<HTMLInputElement>('[name="corporate_date"]')?.reportValidity()) return;
    const invalidFiles = validateFiles(files);
    if (invalidFiles) {
      setFileError(invalidFiles);
      dialog.current?.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
      return;
    }
    setStatus({ kind: 'sending' });
    let res: Awaited<ReturnType<typeof sendOrder>>;
    try {
      const designFiles = await getDesignFiles(items);
      const attachments = [...await savedOrderFiles(), ...designFiles];
      const combinedError = validateFiles(attachments);
      if (combinedError) throw new Error(combinedError + ' Уберите лишние файлы или измените позиции сметы.');
      res = await sendOrder({ contactMethod: method, contact, comment: description, corporate, items, files: attachments, website, consent, compact: !hasEstimate });
    } catch (error) {
      res = { ok: false, message: error instanceof Error ? error.message : 'Не удалось загрузить файлы заявки.' };
    }
    if (res.ok) {
      setStatus({ kind: 'done', method });
      if (hasEstimate) clearEstimate(items);
      void setOrderFiles([]).catch(() => setFileError('Не удалось очистить прикреплённые файлы в браузере.'));
      setContacts({});
      if (corporate) {
        setCorporateComment('');
        setQuantity('');
        setDate('');
      } else {
        setComment('');
      }
      setProduct('');
      setMethod('phone');
      setConsent(false);
      setFileError('');
    } else {
      setStatus({ kind: 'error', message: res.message });
    }
  };

  return (
    <dialog
      ref={dialog}
      class="order"
      aria-labelledby="order-title"
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <header class="order-head">
        {status.kind !== 'done' && <h2 id="order-title">{corporate ? 'Запросить КП' : 'Обсудить заказ'}</h2>}
        <button type="button" class="order-close" aria-label="Закрыть" onClick={close}>
          <Cross />
        </button>
      </header>
      <div class="order-box">
        {status.kind === 'done' ? (
          <div class="order-done">
            <div class="order-done-mark"><Tick /></div>
            <h2 id="order-title" tabIndex={-1}>Заявка отправлена</h2>
            <p>{methods[status.method].reply} в рабочее время ({site.hours.toLowerCase()}).</p>
            <button type="button" class="order-btn" onClick={close}>Хорошо</button>
          </div>
        ) : (
          <form method="post" action="/api/orders" onSubmit={submit} noValidate>
            {hasRetiredCards() && <aside class="order-card-notice" aria-label="Изменение в смете">
              <p>Прежний вариант визиток снят с заказа. Теперь визитки печатаем на матовой бумаге 300 г/м².</p>
              <div>
                <a href="/vizitki#calc" onClick={() => { dismissRetiredCards(); close(); }}>Выбрать матовые визитки</a>
                <button type="button" onClick={dismissRetiredCards}>Понятно</button>
              </div>
            </aside>}
            {hasEstimate && (
              <details class="order-items">
                <summary>
                  <span class="order-estimate-heading">
                    <span>Смета</span>
                    <b>{estimateAmount}</b>
                  </span>
                  <span class="order-estimate-summary">
                    {items.map((item) => (
                      <span key={item.id}>
                        <b>{item.title}</b> · {item.qty.toLocaleString('ru-RU')} {estimateUnit(item)}
                        {item.details && ` · ${item.details}`}
                      </span>
                    ))}
                  </span>
                  {fixRun && <span class="order-item-note">Исправьте тираж листовок или удалите позицию перед отправкой.</span>}
                </summary>
                {items.map((i) => {
                  const p = i.calc ? findProduct(i.calc.cat, i.calc.product) : undefined;
                  const rules = i.design ? { min: 1, max: 1_000_000, default: 1 } : p && i.calc ? p.qtyFor?.(i.calc.sel) ?? p.qty : undefined;
                  const minQty = rules && i.calc ? Math.max(rules.orderMin ?? rules.min, p?.minQty?.(i.calc.sel) ?? 0) : undefined;
                  const flyerMin = flyerOrderMinimum(i);
                  const draft = flyerDrafts[i.id];
                  const shortRun = flyerRunError(i);
                  const changeQty = (qty: number) => flyerMin !== undefined ? editFlyerQty(i, String(qty)) : setEstimateQty(i.id, qty);
                  const less = rules ? stepQty(rules, i.qty, -1, minQty) : i.qty;
                  const more = rules ? stepQty(rules, i.qty, 1, minQty) : i.qty;
                  const sheets = i.calc?.cat === 'transfers' || i.calc?.product === 'vinyl-pack';
                  const packs = i.calc?.product === 'sticker-pack';
                  const fixedRun = i.calc?.product === 'cal-pocket';
                  const unit = estimateUnit(i);
                  const qtyLabel = sheets ? 'Количество листов' : packs ? 'Количество наборов' : 'Количество';
                  return (
                    <div class="order-item" key={i.id}>
                      <div class="order-item-text">
                        <b>{i.title}</b>
                        <span>
                          {i.details}
                          {!rules && `${i.details ? ' · ' : ''}${i.qty.toLocaleString('ru-RU')} ${unit}`}
                          {!i.note && (fixedRun ? ' · Цена за тираж' : ` · ${i.from ? 'от ' : ''}${rub(i.unitPrice)} / ${sheets ? 'лист' : packs ? 'набор' : 'шт'}`)}
                        </span>
                        {i.note && <span class="order-item-note">{i.note}</span>}
                        {draft !== undefined && <span class="order-item-note">Введите целый тираж от {flyerMin} шт.</span>}
                        {(shortRun || draft !== undefined) && flyerMin !== undefined && (
                          rules ? <button class="order-run-fix" type="button" onClick={() => changeQty(flyerMin)}>Установить {flyerMin} шт.</button> :
                            <a class="order-run-fix" href="/poligrafiya#calc" onClick={close}>Рассчитать листовки заново</a>
                        )}
                        {i.design && <>
                          {i.design.placements.map(p => <span key={p.fileName}>
                            {p.sideTitle} · {p.areaTitle}
                            {(p.applications?.length ? p.applications : [p]).map((a, index) =>
                              <span key={index}>{'name' in a && a.name ? a.name : 'Нанесение ' + (index + 1)} · {Number((a.w / 10).toFixed(2))} × {Number((a.h / 10).toFixed(2))} см
                                {' · '}{p.objects.filter(o => !('id' in a) || o.placement === a.id).map(o => o.label).join(', ') || 'Фон зоны'}
                              </span>)}
                          </span>)}
                          <DesignLink item={i} />
                        </>}
                        {rules && (
                          <span class="order-qty" role="group" aria-label={`${qtyLabel}: ${i.title}`}>
                            <button type="button" aria-label="Меньше" disabled={less >= i.qty} onClick={() => changeQty(less)}>
                              −
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={minQty}
                              max={rules.individualAbove ? undefined : rules.max}
                              value={draft ?? i.qty}
                              aria-invalid={draft !== undefined || !!shortRun || undefined}
                              aria-label={sheets || packs ? qtyLabel : 'Количество, шт'}
                              onInput={flyerMin === undefined ? undefined : (e) => editFlyerQty(i, e.currentTarget.value)}
                              onChange={flyerMin !== undefined ? undefined : (e) => {
                                const input = e.currentTarget;
                                input.value = String(setEstimateQty(i.id, Number(input.value)) ?? i.qty);
                              }}
                            />
                            <span>{unit}</span>
                            <button type="button" aria-label="Больше" disabled={more <= i.qty || !Number.isSafeInteger(more)} onClick={() => changeQty(more)}>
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
                  <span>{items.some(item => item.note) && items.some(item => !item.note) ? 'Итого по рассчитанным позициям' : 'Итого по смете'}</span>
                  <b>
                    {estimateAmount}
                  </b>
                </div>
                <a class="order-more" href="/#print-series" onClick={close}>
                  + Добавить ещё изделие
                </a>
              </details>
            )}

            {corporate && <div class="order-corporate-fields">
              {direction && <p class="order-product">Направление: {direction}</p>}
              <label class="order-field">
                <span class="order-label">Примерный тираж (необязательно)</span>
                <input class="order-input" type="text" maxLength={40} value={quantity} onInput={(e) => setQuantity(e.currentTarget.value)} />
              </label>
              <label class="order-field">
                <span class="order-label">Дата готовности (необязательно)</span>
                <input class="order-input" type="date" name="corporate_date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
              </label>
            </div>}
            <label class="order-field">
              <span class="order-label">{corporate ? 'Описание задачи (необязательно)' : hasEstimate ? 'Что добавить к заказу?' : 'Что хотите напечатать?'}</span>
              {product && <span class="order-product">{product}</span>}
              <textarea
                class="order-input"
                name="comment"
                maxLength={2000}
                placeholder={corporate ? 'Например, футболки с логотипом для команды' : hasEstimate ? 'Например, тираж нужен к пятнице' : 'Например, логотип на 10 футболках'}
                value={corporate ? corporateComment : comment}
                aria-invalid={touched && !contentOk}
                aria-describedby={touched && !contentOk ? 'order-content-err' : undefined}
                onInput={(e) => (corporate ? setCorporateComment : setComment)(e.currentTarget.value)}
              />
              {touched && !contentOk && <span class="order-err" id="order-content-err" role="alert"><Warn />Опишите задачу или прикрепите файл.</span>}
            </label>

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
                  accept={`${ACCEPT},image/jpeg,image/png,image/webp,image/heic,image/tiff`}
                  class="order-file"
                  onChange={(e) => {
                    addFiles(e.currentTarget.files);
                    e.currentTarget.value = '';
                  }}
                />
                <span class="order-drop-text">
                  <b>Прикрепить файл или фото</b>
                  {files.length > 0 && <small>Прикреплено {files.length} из {MAX_FILES}</small>}
                </span>
              </label>
              {files.length > 0 && (
                <ul class="order-files">
                  {files.map((f, idx) => (
                    <li key={`${idx}-${f.name}`}>
                      <span>{f.name}</span>
                      <button type="button" aria-label={`Убрать файл ${f.name}`} onClick={() => {
                        void setOrderFiles(files.filter((_, j) => j !== idx)).catch(() => setFileError('Не удалось убрать файл.'));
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

            <fieldset class="order-contact">
              <legend class="order-label">Как с вами связаться?</legend>
              <div class="order-chips">
                {methodIds.map((id) => (
                  <label class="order-chip" key={id}>
                    <input type="radio" name="contact_method" value={id} checked={method === id} onChange={() => setMethod(id)} />
                    <span>{methods[id].label}</span>
                  </label>
                ))}
              </div>
              <input
                key={method}
                class="order-input order-contact-input"
                name="contact"
                type={channel.type}
                required
                autoComplete={method === 'phone' ? 'tel' : method === 'email' ? 'email' : 'off'}
                autoCapitalize="none"
                spellcheck={false}
                aria-label={method === 'email' ? 'Электронная почта' : channel.label}
                placeholder={channel.placeholder}
                maxLength={254}
                value={contact}
                aria-invalid={touched && !contactOk}
                aria-describedby={touched && !contactOk ? 'order-contact-err' : undefined}
                onInput={(e) => {
                  const value = e.currentTarget.value;
                  setContacts((previous) => ({ ...previous, [method]: value }));
                }}
              />
              {touched && !contactOk && <span class="order-err" id="order-contact-err" role="alert"><Warn />{channel.error}</span>}
            </fieldset>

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
            <button type="submit" class="order-btn" disabled={!orderIntakeEnabled || status.kind === 'sending' || fixRun}>
              {status.kind === 'sending' ? 'Отправляем…' : <>Отправить заявку <span aria-hidden="true">↗</span></>}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
