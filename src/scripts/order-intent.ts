import type { ClientDirective } from 'astro';

export const ORDER_READY = 'order:ready';
export const ORDER_INTENT = 'order:intent';

export interface OrderIntent {
  opener: Element | null;
  comment?: string;
  product?: string;
  corporateDirection?: string;
  estimate?: boolean;
  source?: string;
}

export function orderTrigger(event: Event) {
  const trigger = event.target instanceof Element && event.target.closest<HTMLElement>('[data-order]');
  return trigger && !trigger.hasAttribute('data-cart-link') ? trigger : null;
}

export function intentForTrigger(trigger: HTMLElement): OrderIntent {
  return {
    opener: trigger.closest('[data-product-dialog], #workshop-chat') ? document.activeElement : trigger,
    comment: trigger.dataset.order?.trim(),
    product: trigger.dataset.orderProduct,
    corporateDirection: trigger.dataset.corporateInquiry,
  };
}

const orderIntent: ClientDirective = (load, _, island) => {
  const events = new AbortController();
  const options = { signal: events.signal };
  const host = island.parentElement;
  const notice = host?.querySelector<HTMLElement>('[data-order-loading]');
  const text = notice?.querySelector<HTMLElement>('[data-order-loading-text]');
  const actions = notice?.querySelector<HTMLElement>('[data-order-loading-actions]');
  let started = false;
  let pending: OrderIntent | undefined;
  let failed: OrderIntent | undefined;

  const start = async () => {
    if (started) return;
    started = true;
    try {
      const hydrate = await load();
      await hydrate();
    } catch {
      started = false;
      if (!pending) return;
      failed = pending;
      pending = undefined;
      if (text) text.textContent = 'Не удалось открыть форму заказа.';
      if (actions) actions.hidden = false;
    }
  };

  const request = (intent: OrderIntent) => {
    pending = intent;
    if (notice) notice.hidden = false;
    if (text) text.textContent = 'Открываем форму заказа…';
    if (actions) actions.hidden = true;
    void start();
  };

  window.addEventListener(ORDER_READY, () => {
    events.abort();
    if (notice) notice.hidden = true;
    if (pending) window.dispatchEvent(new CustomEvent(ORDER_INTENT, { detail: pending }));
  }, options);

  const preload = (event: PointerEvent | FocusEvent) => {
    const trigger = orderTrigger(event);
    if (trigger && !(event.relatedTarget instanceof Node && trigger.contains(event.relatedTarget))) {
      void start();
    }
  };
  document.addEventListener('pointerover', preload, options);
  document.addEventListener('focusin', preload, options);
  document.addEventListener('click', event => {
    const trigger = orderTrigger(event);
    if (!trigger) return;
    event.preventDefault();
    request(intentForTrigger(trigger));
  }, options);
  // Matches the public event dispatched by openOrder() in the estimate store.
  window.addEventListener('order:open', event => {
    const detail = (event as CustomEvent<Pick<OrderIntent, 'source' | 'estimate'>>).detail;
    request({ ...detail, opener: document.activeElement });
  }, options);
  notice?.querySelector('[data-order-retry]')?.addEventListener('click', () => {
    if (failed) request(failed);
  }, options);
  notice?.querySelector('[data-order-reload]')?.addEventListener('click', () => location.reload(), options);
  if (location.hash === '#zakaz') request({ opener: null });
};

export default orderIntent;
