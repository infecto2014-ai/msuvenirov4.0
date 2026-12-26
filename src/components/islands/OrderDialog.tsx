import { orderPreferences } from '@/lib/order-options';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ESTIMATE_EVENT,
  ORDER_OPEN_EVENT,
  clearEstimate,
  dismissRetiredCards,
  estimateAmount,
  estimateQuantity,
  estimateUnit,
  flyerOrderMinimum,
  flyerRunError,
  shopperRunError,
  getEstimate,
  hasRetiredCards,
  hasRetiredGifts,
  removeFromEstimate,
  FILES_EVENT,
  addOrderFiles,
  getOrderFiles,
  removeOrderFiles,
  restoreOrderFiles,
  setEstimateQty,
  type EstimateItem,
  type OrderAttachment,
} from '@/lib/estimate';
import { trackGoal } from '@/lib/analytics';
import { intentForTrigger, orderTrigger, ORDER_INTENT, ORDER_READY, type OrderIntent } from '@/scripts/order-intent';
import { giftInquiry, ACCEPT, MAX_FILES, orderIntakeEnabled, sendOrder, validateFiles } from '@/lib/order';
import { editContactInput, formatPhone, orderContact, validateContact } from '@/lib/order-contact';
import { rub } from '@/data/pricing';
import { site } from '@/data/site';
import { getDesignFiles } from '@/lib/estimate-design';
import EstimateTools from './EstimateTools';
import { encodeEstimate } from '@/lib/shared-estimate';
import DesignLink from './DesignLink';
import FileLimits from './FileLimits';
import ConsentField from './ConsentField';
import './OrderDialog.css';

const methods = {
  phone: { reply: 'Позвоним вам' },
  email: { reply: 'Ответим по почте' },
} as const;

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

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done'; method: keyof typeof methods; cleanupFailed: boolean } | { kind: 'error'; message: string };

export default function OrderDialog({ audienceOrderLabel, deferred }: { audienceOrderLabel?: string; deferred?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draftItems, setItems] = useState<EstimateItem[]>([]);
  const [flyerDrafts, setFlyerDrafts] = useState<Record<string, string>>({});
  const [contactInput, setContactInput] = useState('');
  const [comment, setComment] = useState('');
  const [product, setProduct] = useState('');
  const [direction, setDirection] = useState<string | undefined>();
  const [corporateComment, setCorporateComment] = useState('');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState('');
  const [receipt, setReceipt] = useState('');
  const [channel, setChannel] = useState('');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kaliningrad' }).format(new Date());
  const [draftFiles, setFilesState] = useState<OrderAttachment[]>([]);
  // A standalone quote never writes to the shared estimate or its IndexedDB attachments.
  const [standalone, setStandalone] = useState(false);
  const [quoteFiles, setQuoteFiles] = useState<OrderAttachment[]>([]);
  const separate = direction !== undefined && standalone;
  const items = separate ? [] : draftItems;
  const files = separate ? quoteFiles : draftFiles;
  const refreshFiles = () => restoreOrderFiles().catch(() => setFileNotice('В этом браузере вложения доступны до закрытия вкладки.'));
  // Files live in a shared store so a calculator can attach them before the form opens.
  useEffect(() => {
    setFilesState(getOrderFiles());
    const on = (e: Event) => setFilesState([...(e as CustomEvent<OrderAttachment[]>).detail]);
    window.addEventListener(FILES_EVENT, on);
    void refreshFiles();
    window.addEventListener('focus', refreshFiles);
    return () => {
      window.removeEventListener(FILES_EVENT, on);
      window.removeEventListener('focus', refreshFiles);
    };
  }, []);
  const [fileError, setFileError] = useState('');
  const [fileNotice, setFileNotice] = useState('');
  const [website, setWebsite] = useState('');
  const [consent, setConsent] = useState(false);
  const started = useRef(false);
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
      setQuoteFiles([]);
      setStatus(previous => previous.kind === 'done' ? { kind: 'idle' } : previous);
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
      const sheet = from?.closest('details:is(.mnav, .mobile-menu)');
      returnTo.current = sheet ? sheet.querySelector<HTMLElement>('summary') : from;
      setProduct(selectedProduct);
      setDirection(corporateDirection);
      setStandalone(corporateDirection === giftInquiry);
      setQuoteFiles([]);
      setFileError('');
      setFlyerDrafts({});
      setItems(getEstimate());
      // the mobile menu sheet lies under the dialog: close it so it does not hang behind
      document.querySelectorAll<HTMLDetailsElement>('details:is(.mnav, .mobile-menu)[open]').forEach((d) => (d.open = false));
      const dlg = dialog.current;
      if (dlg && !dlg.open) {
        void refreshFiles();
        setConsent(false);
        setTouched(false);
        dlg.showModal();
        started.current = false;
        trackGoal('order_open');
        const focusTarget = dlg.querySelector<HTMLElement>('.order-done h2') ?? dlg.querySelector<HTMLElement>('.order-close');
        focusTarget?.focus();
      }
    };
    const openFromIntent = ({ opener, comment, product, corporateDirection }: OrderIntent) => {
      // A bare data-order attribute can render as "true" in Astro.
      if (corporateDirection === undefined && comment && comment !== 'true') {
        setComment(current => current.includes(comment) ? current : current ? `${current}\n${comment}` : comment);
      }
      onOpen(opener, product, corporateDirection);
    };
    const onClick = (e: MouseEvent) => {
      const trigger = orderTrigger(e);
      if (!trigger) return;
      e.preventDefault();
      openFromIntent(intentForTrigger(trigger));
    };
    window.addEventListener(ESTIMATE_EVENT, onChange);
    const onOpenEvent = () => onOpen(null);
    window.addEventListener(ORDER_OPEN_EVENT, onOpenEvent);
    document.addEventListener('click', onClick);
    const onIntent = (event: Event) => openFromIntent((event as CustomEvent<OrderIntent>).detail);
    window.addEventListener(ORDER_INTENT, onIntent);
    if (deferred) window.dispatchEvent(new Event(ORDER_READY));
    else if (location.hash === '#zakaz') onOpen(null);
    return () => {
      window.removeEventListener(ESTIMATE_EVENT, onChange);
      window.removeEventListener(ORDER_OPEN_EVENT, onOpenEvent);
      window.removeEventListener(ORDER_INTENT, onIntent);
      document.removeEventListener('click', onClick);
    };
  }, []);

  const close = () => dialog.current?.close();

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const incoming = Array.from(list);
    const next = [...files.map(f => f.file), ...incoming];
    const err = validateFiles(next);
    setFileError(err ?? '');
    if (!err) {
      if (separate) {
        setQuoteFiles(previous => [...previous, ...incoming.map(file => ({ id: crypto.randomUUID(), file }))]);
        return;
      }
      void addOrderFiles(incoming).catch(() => setFileNotice('Файлы прикреплены. Отправьте заявку до закрытия этой вкладки.'));
    }
  };

  const { method, contact } = orderContact(contactInput);
  const contactOk = validateContact(method, contact);
  const hasEstimate = items.length > 0;
  const tshirtsOnly = hasEstimate && items.every(({ calc }) =>
    calc?.cat === 'textile' && (calc.product === 'tshirt-unisex' || calc.product === 'tshirt-kids'));
  const showTshirtHint = direction === undefined && (product === '' || product === 'Футболка') &&
    (hasEstimate ? tshirtsOnly : product === 'Футболка');
  const fixRun = items.some(item => flyerDrafts[item.id] !== undefined || flyerRunError(item) || shopperRunError(item));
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
  const groupGift = direction === giftInquiry;
  const corporateTitle = audienceOrderLabel || groupGift ? 'Рассчитать тираж' : 'Запросить КП';
  const preferences = orderPreferences(corporate ? '' : date, receipt, channel);
  const description = [preferences, corporate ? '' : product, (corporate ? corporateComment : comment).trim()].filter(Boolean).join('\n');
  const shareCode = useMemo(() => hasEstimate && !fixRun ? encodeEstimate(items) : null, [items, fixRun]);
  const amount = estimateAmount(items, fixRun);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (status.kind === 'sending' || !orderIntakeEnabled || fixRun) return;
    setTouched(true);
    if (!contactOk || !consent) {
      setInvalidTry((n) => n + 1);
      return;
    }
    if (!dialog.current?.querySelector<HTMLInputElement>('input[type="date"]')?.reportValidity()) return;
    if (description.length > 2000) {
      setStatus({ kind: 'error', message: 'Сократите комментарий на ' + (description.length - 2000) + ' симв.' });
      return;
    }
    const selectedFiles = files.map(f => f.file);
    const invalidFiles = validateFiles(selectedFiles);
    if (invalidFiles) {
      setFileError(invalidFiles);
      dialog.current?.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
      return;
    }
    trackGoal('order_submit');
    setStatus({ kind: 'sending' });
    let res: Awaited<ReturnType<typeof sendOrder>>;
    try {
      if (!separate) await refreshFiles();
      const current = separate ? quoteFiles : getOrderFiles();
      if (current.length !== files.length || current.some((f, index) => f.id !== files[index].id)) {
        throw new Error('Список вложений изменился. Проверьте файлы и отправьте заявку ещё раз.');
      }
      const designFiles = await getDesignFiles(items);
      const attachments = [...selectedFiles, ...designFiles];
      const combinedError = validateFiles(attachments);
      if (combinedError) throw new Error(combinedError + ' Уберите лишние файлы или измените позиции в корзине.');
      res = await sendOrder({ contactMethod: method, contact, comment: description, corporate, items, files: attachments, website, consent, compact: !hasEstimate });
    } catch (error) {
      res = { ok: false, message: error instanceof Error ? error.message : 'Не удалось загрузить файлы заявки.' };
    }
    if (res.ok) {
      if (hasEstimate) clearEstimate(items);
      let cleanupFailed = false;
      if (separate) setQuoteFiles([]);
      else if (files.length) {
        try { await removeOrderFiles(files); }
        catch { cleanupFailed = true; }
      }
      setStatus({ kind: 'done', method, cleanupFailed });
      setContactInput('');
      setDate('');
      setReceipt('');
      setChannel('');
      if (corporate) {
        setCorporateComment('');
        setQuantity('');
      } else {
        setComment('');
      }
      setProduct('');
      setConsent(false);
      setFileError('');
      setFileNotice('');
    } else {
      trackGoal('order_error');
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
        <img class="order-brand" src="/img/logo-white.svg" alt={site.name} width="152" height="40" />
        {status.kind !== 'done' && <div class="order-intro">
          <h2 id="order-title">{corporate ? corporateTitle : 'Обсудить заказ'}</h2>
          {corporate && audienceOrderLabel && <p class="order-product">{audienceOrderLabel}</p>}
        </div>}
        <div class="order-workshop">
          <a href={site.phoneHref}>{site.phone}</a>
          <span>{site.hours}</span>
        </div>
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
            {status.cleanupFailed && <p role="alert">Не удалось удалить локальные копии вложений. Обновите страницу и уберите оставшиеся файлы из формы или очистите данные сайта в настройках браузера.</p>}
            <button type="button" class="order-btn" onClick={close}>Хорошо</button>
          </div>
        ) : (
          <form method="post" action="/api/orders" onSubmit={submit} noValidate
            onInput={e => {
              if (started.current || !(e.target instanceof Element) || !e.target.matches('.order-input, input[type="file"]')) return;
              started.current = true;
              trackGoal('order_start');
            }}>
            {corporate && (draftItems.length > 0 || draftFiles.length > 0) && (
              <div class="order-scope">
                <label>
                  <input type="checkbox" checked={separate} disabled={status.kind === 'sending'}
                    onChange={event => {
                      setStandalone(event.currentTarget.checked);
                      setConsent(false);
                      setFileError('');
                      setStatus({ kind: 'idle' });
                    }} />
                  Отдельный запрос без товаров из корзины и файлов
                </label>
                <p class="order-hint" aria-live="polite">
                  {separate
                    ? 'Товары и файлы останутся в корзине. Для этого запроса прикрепите файлы ниже.'
                    : `В запрос войдут позиции корзины (${draftItems.length}) и прикреплённые файлы (${draftFiles.length}). Проверьте состав перед отправкой.`}
                </p>
              </div>
            )}
            {!separate && hasRetiredGifts() && <aside class="order-card-notice" aria-label="Изменение в корзине">
              <p>Часть фотоподарков из вашей корзины снята с заказа. Эти позиции сохранены в браузере и исключены из суммы заявки.</p>
            </aside>}
            {!separate && hasRetiredCards() && <aside class="order-card-notice" aria-label="Изменение в корзине">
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
                    <span>Корзина</span>
                    <b>{amount}</b>
                  </span>
                  <span class="order-estimate-summary">
                    {items.map((item) => (
                      <span key={item.id}>
                        <b>{item.title}</b> · {item.qty.toLocaleString('ru-RU')} {estimateUnit(item)}
                        {item.details && ` · ${item.details}`}
                      </span>
                    ))}
                  </span>
                  {fixRun && <span class="order-item-note">Проверьте минимальный тираж позиции перед отправкой.</span>}
                </summary>
                {items.map((i) => {
                  const { rules, minQty, shopperMin, unit, less, more } = estimateQuantity(i);
                  const flyerMin = flyerOrderMinimum(i);
                  const draft = flyerDrafts[i.id];
                  const shortRun = flyerRunError(i);
                  const changeQty = (qty: number) => flyerMin !== undefined ? editFlyerQty(i, String(qty)) : setEstimateQty(i.id, qty);
                  const sheets = unit === 'л.';
                  const packs = unit === 'наб.';
                  const fixedRun = i.calc?.product === 'cal-pocket' || !Number.isInteger(i.unitPrice) || i.unitPrice * i.qty !== i.total;
                  const qtyLabel = sheets ? 'Количество листов' : packs ? 'Количество наборов' : unit === 'пар' ? 'Количество пар' : 'Количество';
                  return (
                    <div class="order-item" key={i.id}>
                      <div class="order-item-text">
                        <b>{i.title}</b>
                        <span>
                          {i.details}
                          {!rules && `${i.details ? ' · ' : ''}${i.qty.toLocaleString('ru-RU')} ${unit}`}
                          {!i.note && (fixedRun ? ' · Цена за тираж' : ` · ${i.from ? 'от ' : ''}${rub(i.unitPrice)} / ${sheets ? 'лист' : packs ? 'набор' : unit === 'пар' ? 'пара' : 'шт'}`)}
                        </span>
                        {i.note && <span class="order-item-note">{i.note}</span>}
                        {shopperMin && i.qty < shopperMin && <button class="order-run-fix" type="button" onClick={() => changeQty(shopperMin)}>Установить {shopperMin} шт.</button>}
                        {draft !== undefined && <span class="order-item-note">Введите целый тираж от {flyerMin} шт.</span>}
                        {(shortRun || draft !== undefined) && flyerMin !== undefined && (
                          rules ? <button class="order-run-fix" type="button" onClick={() => changeQty(flyerMin)}>Установить {flyerMin} шт.</button> :
                            <a class="order-run-fix" href="/poligrafiya#calc" onClick={close}>Рассчитать листовки заново</a>
                        )}
                        {i.design && <>
                          {i.design.placements.map(p => <span key={p.fileName}>
                            {p.sideTitle} · {p.areaTitle}
                            {p.proofOnly ? <span>Эскиз для сверки с заготовкой</span> : (p.applications?.length ? p.applications : [p]).map((a, index) =>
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
                              aria-label={unit === 'шт.' ? 'Количество, шт' : qtyLabel}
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
                  <span>{items.some(item => item.note) && items.some(item => !item.note) ? 'Итого по рассчитанным позициям' : 'Итого в корзине'}</span>
                  <b>
                    {amount}
                  </b>
                </div>
                <a class="order-more" href="/#print-series" onClick={close}>
                  + Добавить ещё изделие
                </a>
              </details>
            )}

            {hasEstimate && !fixRun && <details class="et-toggle">
              <summary>Поделиться, сохранить или распечатать</summary>
              <EstimateTools code={shareCode} key={shareCode || ''} />
            </details>}
            {items.some(i => i.design && !i.note) && <p class="order-hint">Цена предварительная. Менеджер подтвердит итоговую стоимость после проверки макета. Она может быть ниже.</p>}
            <label class="order-contact">
              <span class="order-label">Телефон или email</span>
              <input
                class="order-input order-contact-input"
                name="contact"
                type="text"
                required
                autoComplete={method === 'phone' ? 'tel' : 'email'}
                autoCapitalize="none"
                spellcheck={false}
                placeholder="+7 или ваша почта"
                maxLength={254}
                value={contactInput}
                aria-invalid={touched && !contactOk}
                aria-describedby={touched && !contactOk ? 'order-contact-err' : undefined}
                onInput={(e) => {
                  const input = e.currentTarget;
                  const next = editContactInput(input.value, contactInput, input.selectionStart ?? input.value.length, e.inputType);
                  setContactInput(next.value);
                  if (input.value !== next.value) {
                    input.value = next.value;
                    input.setSelectionRange(next.caret, next.caret);
                  }
                }}
                onBlur={() => { if (contactOk) setContactInput(method === 'phone' ? formatPhone(contact) : contact); }}
              />
              {touched && !contactOk && <span class="order-err" id="order-contact-err" role="alert"><Warn />Укажите телефон из 10 цифр или email, например name@example.ru.</span>}
            </label>

            {corporate && <div class="order-corporate-fields">
              {direction && !audienceOrderLabel && <p class="order-product">Направление: {direction}</p>}
              <label class="order-field">
                <span class="order-label">{groupGift ? 'Сколько человек' : 'Примерный тираж'} <small>необязательно</small></span>
                <input class="order-input" type="text" maxLength={40} value={quantity} onInput={(e) => setQuantity(e.currentTarget.value)} />
              </label>
              <label class="order-field">
                <span class="order-label">{groupGift ? 'К какой дате нужны подарки' : 'Дата готовности'} <small>необязательно</small></span>
                <input class="order-input" type="date" name="corporate_date" min={today} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
              </label>
            </div>}

            <div class="order-corporate-fields order-options">
              {!corporate && <label class="order-field">
                <span class="order-label">К какой дате нужен заказ</span>
                <input class="order-input" type="date" name="needed_by" min={today} value={date} onInput={e => setDate(e.currentTarget.value)} />
              </label>}
              <label class="order-field">
                <span class="order-label">Как получить заказ</span>
                <select class="order-input" name="receipt" value={receipt} onChange={e => setReceipt(e.currentTarget.value)}>
                  <option value="">Решу позже</option><option>Самовывоз</option><option>Доставка</option>
                </select>
              </label>
              <label class="order-field">
                <span class="order-label">Как с вами связаться</span>
                <select class="order-input" name="reply" value={channel} onChange={e => setChannel(e.currentTarget.value)}>
                  <option value="">Любым способом</option><option>Звонок</option><option>Telegram</option><option>MAX</option>
                </select>
              </label>
            </div>
            {channel && method === 'email' && <p class="order-hint">Укажите номер телефона для связи в комментарии или в поле контакта.</p>}
            {['2027-01-01','2027-01-02'].includes(date) && <p class="order-hint">1 и 2 января мастерская закрыта. Согласуем выдачу до праздников или с 3 января.</p>}

            <label class="order-field order-message">
              <span class="order-label">{hasEstimate ? 'Комментарий к заказу' : 'Что хотите напечатать?'} <small>необязательно</small></span>
              {product && <span class="order-product">{product}</span>}
              <textarea
                class="order-input"
                name="comment"
                maxLength={2000}
                placeholder={groupGift ? 'Например, по кружке каждому ученику, у всех разные имена' : corporate ? 'Например, футболки с логотипом для команды' : hasEstimate ? 'Например, тираж нужен к пятнице' : 'Например, логотип на 10 футболках'}
                value={corporate ? corporateComment : comment}
                onInput={(e) => (corporate ? setCorporateComment : setComment)(e.currentTarget.value)}
              />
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
                  aria-describedby={showTshirtHint ? 'order-tshirt-hint order-file-hint' : 'order-file-hint'}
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
              {showTshirtHint && <p class="order-hint" id="order-tshirt-hint">
                Прикрепите исходное изображение. Если есть только скриншот или картинка нечёткая, присылайте её — поможем улучшить качество.{' '}
                <a href="/pechat-na-futbolkah#foto-dlya-pechati" target="_blank" rel="noopener noreferrer">Какое фото подойдёт?</a>
              </p>}
              <div class="order-hint" id="order-file-hint">
                <FileLimits />
                {separate ? 'Эти файлы доступны до закрытия формы.' : 'Файлы сохраняются в этом браузере. Их можно убрать из черновика.'}
              </div>
              {files.length > 0 && (
                <ul class="order-files">
                  {files.map(f => (
                    <li key={f.id}>
                      <span>{f.file.name}</span>
                      <button type="button" aria-label={`Убрать файл ${f.file.name}`} onClick={() => {
                        if (separate) {
                          setQuoteFiles(previous => previous.filter(entry => entry.id !== f.id));
                          setFileError('');
                          return;
                        }
                        void removeOrderFiles([f]).catch(() => setFileNotice('Файл убран в этой вкладке. После перезагрузки он может появиться снова.'));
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
            {!separate && fileNotice && <p class="order-hint" role="status">{fileNotice}</p>}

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
            {!orderIntakeEnabled && (import.meta.env.PUBLIC_ORDER_DEMO === 'true' && items.some(i => i.design)
              ? <p class="order-legal">Это демонстрационная версия. Для переноса выберите «Редактировать макет», затем «В корзину» и «Скачать проект». На основном сайте файл можно открыть в разделе «Проекты». <a href="https://msuvenirov.ru/konstruktor">Открыть рабочий конструктор</a>.</p>
              : <p class="order-legal">Онлайн-заявки пока недоступны. <a href={site.phoneHref}>Позвоните нам</a>.</p>)}
            <button type="submit" class="order-btn" disabled={!orderIntakeEnabled || status.kind === 'sending' || fixRun}>
              {status.kind === 'sending' ? 'Отправляем…' : <>Отправить заявку <span aria-hidden="true">↗</span></>}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
