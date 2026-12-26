import { useState } from 'preact/hooks';
import { deliveryMessage } from '@/lib/order-options';
import { objectDetails } from '../objects/object-model';
import { findProduct, mugBoxPrice, rub } from '@/data/pricing';
import { personalSets } from '@/lib/gift-sets';
import { appendCalculation, setEstimateQty, updateEstimateItem, clearEstimate, estimateAmount, estimateTotal, flyerRunError, openOrder, shopperRunError, type EstimateItem } from '@/lib/estimate';
import { pluralLines } from '@/lib/estimate-count';
import { encodeEstimate } from '@/lib/shared-estimate';
import { CartLines } from './CalculatorEstimate';
import EstimateTools from './EstimateTools';
import CartThumbnail from './CartThumbnail';
import CalculatorFiles from './CalculatorFiles';
import './CalculatorFiles.css';
import './Cart.css';

export default function Cart({ items, onSaved }: { items: EstimateItem[]; onSaved: () => void }) {
  const [confirm, setConfirm] = useState<EstimateItem[]>();
  const [error, setError] = useState('');
  const invalid = items.some(item => flyerRunError(item) || shopperRunError(item));
  const pending = items.filter(item => item.note).length;
  const code = encodeEstimate(items);

  const mug = items.find(row => row.calc?.cat === 'mugs' && row.calc.product === 'mug' && !row.design && !row.note && !row.from &&
    (row.qty === 1 || !row.calc.sel.options.extras?.includes('mug-box')));
  const boxed = mug?.calc?.sel.options.extras?.includes('mug-box');
  function addBox() {
    if (!mug?.calc || boxed) return;
    const product = findProduct('mugs', 'mug')!;
    const { sel } = mug.calc;
    const extras = Array.isArray(sel.options.extras) ? sel.options.extras : [];
    const next = { ...sel, qty: mug.qty, options: { ...sel.options, extras: [...extras, 'mug-box'] } };
    const quote = product.quote(next);
    if (quote.error || !updateEstimateItem(mug.id, { ...mug, calc: { ...mug.calc, sel: next },
      details: objectDetails(product, next), total: quote.total, unitPrice: quote.unit })) setError('Проверьте параметры кружки.');
  }

  function clear() {
    if (!confirm) return;
    try {
      clearEstimate(confirm, true);
      setConfirm(undefined);
      setError('');
      document.querySelector<HTMLElement>('.et-page h1')?.focus();
    } catch {
      setError('Не удалось очистить корзину. Проверьте свободное место в браузере.');
    }
  }

  if (!items.length) return <>
    <div class="cart-empty">
      <svg viewBox="0 0 48 48" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" aria-hidden="true">
        <path d="M7 16h34l2 27H5z" fill="var(--merch-lime)" /><path d="M16 22v-9a8 8 0 0 1 16 0v9" />
      </svg>
      <h2>В корзине пока пусто</h2>
      <p>Выберите изделие, настройте печать и нажмите «В корзину».</p>
      <a class="cart-cta" href="/#print-series">Перейти в каталог <span aria-hidden="true">↗</span></a>
    </div>
    <div class="cart-files cart-files-empty"><CalculatorFiles /></div>
  </>;

  return <div class="cart-layout">
    <div class="cart-content">
      <div class="cart-toolbar">
        <b>{items.length} {pluralLines(items.length)}</b>
        {confirm !== items && <button type="button" onClick={() => setConfirm(items)}>Очистить корзину</button>}
      </div>
      {confirm === items && <div class="cart-confirm" role="group" aria-label="Очистить корзину">
        <span>Удалить все позиции{items.some(i => i.design) && ' и их макеты из конструктора'}? Отдельно прикреплённые файлы останутся.</span>
        <button type="button" onClick={() => setConfirm(undefined)}>Отмена</button>
        <button type="button" onClick={clear}>Удалить всё</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      <div class="calc-estimate cart-lines">
        <CartLines items={items} Thumbnail={CartThumbnail} />
      </div>
      {mug && (!boxed || mug.qty === 1) && <div class="cart-gifts">
        <b>{mug.details}</b>
        {!boxed && <button type="button" onClick={addBox}>{mug.qty === 1 ? 'Добавить коробку' : 'Коробка для каждой кружки'} · +{rub(mugBoxPrice * mug.qty)}</button>}
        {mug.qty === 1 && <button type="button" onClick={() => setEstimateQty(mug.id, 2)}>Добавить вторую такую же кружку</button>}
      </div>}
      <details class="cart-sets">
        <summary>Добавить готовый подарок</summary>
        {personalSets.map(set => <button type="button" key={set.name} onClick={() => {
          try {
            appendCalculation(set.rows, 'set');
            setError('');
          } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось добавить набор.'); }
        }}>
          <span><b>{set.name}</b> · {set.copy}</span>
          <strong>+{rub(estimateTotal(set.rows))}</strong>
        </button>)}
      </details>
      <a class="cart-more" href="/#print-series"><span aria-hidden="true">＋</span> Добавить ещё изделие</a>
    </div>
    <aside class="cart-side" aria-label="Итого по заказу">
      <div class="cart-checkout">
        <div class="cart-amount" aria-live="polite">
          <span>{pending && pending < items.length ? 'Итого по рассчитанным позициям' : 'Итого'}</span>
          <strong>{estimateAmount(items, invalid)}</strong>
        </div>
        <p>{invalid ? 'Проверьте минимальный тираж перед отправкой заявки.' : pending
          ? 'Цену позиций по запросу и срок уточнит мастер.' : 'Мастер подтвердит стоимость и срок перед печатью.'}</p>
        {!invalid && !pending && items.every(i => !i.from) && estimateTotal(items) > 0 &&
          <p class="cart-delivery"><a href="/dostavka">{deliveryMessage(estimateTotal(items))}</a></p>}
        <button type="button" class="cart-cta" onClick={() => openOrder({ estimate: true })}>
          Оформить заявку <span aria-hidden="true">↗</span>
        </button>
      </div>
      <details class="et-toggle">
        <summary>Сохранить или поделиться</summary>
        <EstimateTools key={code ?? ''} code={code} preview onSaved={onSaved} />
      </details>
    </aside>
    <div class="cart-files"><CalculatorFiles /></div>
  </div>;
}
