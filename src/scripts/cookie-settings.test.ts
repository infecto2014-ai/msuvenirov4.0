import { afterEach, expect, test, vi } from 'vitest';

class StubElement extends EventTarget {
  hidden = true;
  checked = false;
  id = 'cookie-settings';
  dataset: Record<string, string> = {};
  fields = new Map<string, StubElement>();
  buttons: StubElement[] = [];
  contentWindow = { postMessage: vi.fn() };
  remove = vi.fn();
  setAttribute = vi.fn();
  focus = vi.fn();
  href = '';
  closest() { return this.href ? this : null; }
  getAttribute() { return this.href; }
  querySelector(selector: string) { return this.fields.get(selector)!; }
  querySelectorAll() { return this.buttons; }
  contains() { return false; }
}

async function setup(choice?: 'on' | 'off', origin = 'https://msuvenirov.ru') {
  vi.resetModules();
  const banner = new StubElement();
  banner.dataset = { analyticsPage: 'https://msuvenirov.ru/', analyticsFrame: '/analytics-frame/', analyticsCounter: '108361089', productionOrigin: 'https://msuvenirov.ru' };
  for (const key of ['summary', 'details', 'analytics', 'customize', 'cancel', 'save']) banner.fields.set(`[data-cookie-${key}]`, new StubElement());
  banner.buttons = ['on', 'off'].map(choice => { const b = new StubElement(); b.dataset.cookieChoice = choice; return b; });
  const frames: StubElement[] = [];
  const document = Object.assign(new EventTarget(), {
    cookie: '', querySelector: () => banner, querySelectorAll: () => [],
    createElement: () => { const frame = new StubElement(); frames.push(frame); return frame; },
    body: { append: vi.fn() },
  });
  const window = Object.assign(new EventTarget(), { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
  const store = new Map(choice ? [['msuvenirov:analytics-consent:v3', JSON.stringify({ choice, at: Date.now() })]] : []);
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) });
  vi.stubGlobal('sessionStorage', { removeItem: vi.fn() });
  vi.stubGlobal('document', document); vi.stubGlobal('window', window);
  vi.stubGlobal('location', { origin, hostname: new URL(origin).hostname, href: origin + '/' });
  vi.stubGlobal('Element', StubElement); vi.stubGlobal('HTMLElement', StubElement);
  await import('./cookie-settings');
  const goal = (name = 'order_success') => window.dispatchEvent(new CustomEvent('msuvenirov:analytics-goal', { detail: name }));
  return { banner, frames, window, document, goal, store };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each(['on', 'off'] as const)('подтверждение заявки и согласие на аналитику независимы (%s)', async choice => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const request = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', request);
  const f = await setup(choice);
  const { sendOrder } = await import('../lib/order');
  const { trackGoal } = await import('../lib/analytics');
  trackGoal('order_open');
  trackGoal('order_start');
  trackGoal('order_submit');
  const result = await sendOrder({
    contactMethod: 'email', contact: 'test@example.org', comment: 'private',
    items: [], files: [], website: '', consent: true, compact: true,
  });
  expect(result.ok).toBe(true);
  expect(request).toHaveBeenCalledOnce();
  if (choice === 'off') {
    expect(f.frames).toHaveLength(0);
    return;
  }
  const frame = f.frames[0];
  frame.dispatchEvent(new Event('load'));
  f.window.dispatchEvent(new Event('pageshow'));
  expect(frame.contentWindow.postMessage.mock.calls.map(args => args[0])).toEqual([
    { type: 'analytics:view', page: 'https://msuvenirov.ru/', counter: 108361089 },
    ...['order_open', 'order_start', 'order_submit', 'order_success'].map(goal => ({ type: 'analytics:goal', goal })),
  ]);
});

test.each([undefined, 'off'] as const)('без согласия (%s) нет iframe и целей', async choice => {
  const f = await setup(choice); f.goal();
  expect(f.frames).toHaveLength(0);
});

test('прежнее согласие версии 2 не разрешает новые события', async () => {
  const f = await setup();
  f.store.set('msuvenirov:analytics-consent:v2', JSON.stringify({ choice: 'on', at: Date.now() }));
  f.window.dispatchEvent(new Event('pageshow')); f.goal();
  expect(f.frames).toHaveLength(0);
  expect(f.banner.hidden).toBe(false);
});

test('локальная копия не загружает рабочий счётчик даже с согласием', async () => {
  const f = await setup('on', 'http://localhost:4321'); f.goal();
  expect(f.frames).toHaveLength(0);
});

test('согласие создаёт один iframe; цель дожидается load и не создаёт лишний view', async () => {
  const f = await setup('on');
  f.goal('phone_click');
  f.window.dispatchEvent(new Event('pageshow'));
  expect(f.frames).toHaveLength(1);
  const frame = f.frames[0]; frame.dispatchEvent(new Event('load'));
  f.goal('max_click'); f.goal('private@example.test');
  expect(frame.contentWindow.postMessage.mock.calls.map(args => args[0])).toEqual([
    { type: 'analytics:view', page: 'https://msuvenirov.ru/', counter: 108361089 },
    { type: 'analytics:goal', goal: 'phone_click' },
    { type: 'analytics:goal', goal: 'max_click' },
  ]);
});

test('отзыв согласия уничтожает iframe и очередь; старый load ничего не отправляет', async () => {
  const f = await setup('on'); f.goal();
  const old = f.frames[0];
  f.banner.buttons[1].dispatchEvent(new Event('click'));
  old.dispatchEvent(new Event('load')); f.goal();
  expect(old.remove).toHaveBeenCalledOnce();
  expect(old.contentWindow.postMessage).not.toHaveBeenCalled();
  f.banner.buttons[0].dispatchEvent(new Event('click'));
  const fresh = f.frames[1]; fresh.dispatchEvent(new Event('load'));
  expect(fresh.contentWindow.postMessage.mock.calls.map(args => args[0])).toEqual([
    { type: 'analytics:view', page: 'https://msuvenirov.ru/', counter: 108361089 },
  ]);
});

test('клик по ссылке отправляет цель, предотвращённый fallback телефона не считается звонком', async () => {
  const f = await setup('on'); const frame = f.frames[0]; frame.dispatchEvent(new Event('load'));
  const link = new StubElement(); link.href = 'https://t.me/msuvenirov39zakaz';
  const click = new Event('click', { cancelable: true }); Object.defineProperty(click, 'target', { value: link });
  f.window.dispatchEvent(click);
  link.href = 'tel:+79521142350';
  const prevented = new Event('click', { cancelable: true }); Object.defineProperty(prevented, 'target', { value: link }); prevented.preventDefault();
  f.window.dispatchEvent(prevented);
  expect(frame.contentWindow.postMessage.mock.calls.map(args => args[0])).toEqual([
    { type: 'analytics:view', page: 'https://msuvenirov.ru/', counter: 108361089 },
    { type: 'analytics:goal', goal: 'telegram_click' },
  ]);
});
