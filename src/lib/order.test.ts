import { afterEach, expect, test, vi } from 'vitest';
import { sendOrder, type OrderPayload } from './order';
import { validateContact } from './order-contact';
import type { EstimateItem } from './estimate';
import { legalVersion } from '../data/legal-version.mjs';

const item = (total: number, note?: string): EstimateItem => ({
  id: String(total),
  title: 'Футболка',
  details: 'А4',
  qty: 1,
  unitPrice: total,
  total,
  note,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const p: OrderPayload = {
  contactMethod: 'phone',
  contact: '+7 900 000-00-00',
  items: [item(500), item(300, 'индивидуально')],
  files: [],
  website: '',
  consent: true,
  compact: false,
};

test('снятые визитки из устаревшей сметы не отправляются как листовки или индивидуальная заявка', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const row: EstimateItem = {
    ...item(500), title: 'Визитки', note: 'Цена по запросу',
    calc: { cat: 'flyers', product: 'gloss-cards', sel: { qty: 96, dims: {}, options: { foil: 'blue' } } },
  };
  expect((await sendOrder({ ...p, items: [row] })).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('заявка с тиражом листовок ниже минимума не отправляется, включая старую текстовую смету', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const old: EstimateItem = { ...item(50), title: 'Листовки', qty: 6, details: 'А6 · 80 г/м²', note: 'Индивидуально' };
  for (const row of [old, { ...old, calc: { cat: 'flyers', product: 'flyers', sel: { qty: 6, dims: {}, options: { format: 'a6', sides: 'd' } } } }]) {
    expect(await sendOrder({ ...p, items: [item(500), row] })).toMatchObject({ ok: false, message: expect.stringMatching(/6 шт.*8 шт/) });
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('отправляет согласие и позиции сметы на тот же сайт', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  expect((await sendOrder(p)).ok).toBe(true);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('/api/orders');
  expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
  const body = init.body as FormData;
  expect(body.get('consent')).toBe('yes');
  expect(body.get('consent_version')).toBe(legalVersion);
  expect(body.get('contact_method')).toBe('phone');
  expect(body.get('contact')).toBe('+79000000000');
  expect(body.has('name')).toBe(false);
  expect(body.has('phone')).toBe(false);
  const rows = JSON.parse(String(body.get('estimate')));
  expect(rows[0]).toMatchObject({ total: 500 });
  expect(rows[1]).toMatchObject({ details: 'индивидуально · А4', total: 0, unitPrice: 0 });
});

test('эскиз связан с файлом и не содержит производственных размеров в заявке', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  const row: EstimateItem = { ...item(200), details: 'Эскиз для сверки', design: {
    key: 'id', productId: 'keychain-acrylic', color: null, placements: [{
      sideId: 'front', areaId: 'insert', sideTitle: 'Лицевая сторона', areaTitle: 'Вставка',
      proofOnly: true, dpi: null, fileName: 'insert-proof.png', x: 1, y: 1, w: 12, h: 12, zoneW: 40, zoneH: 50, objects: [],
    }],
  } };
  expect((await sendOrder({ ...p, items: [row] })).ok).toBe(true);
  const form = fetch.mock.calls[0][1].body as FormData;
  const [submitted] = JSON.parse(String(form.get('estimate')));
  expect(submitted.prints).toBeUndefined();
  expect(submitted.preview).toBe('preview-id.jpg');
  expect(submitted.proofs).toEqual([{ side: 'Лицевая сторона', area: 'Вставка', file: 'insert-proof.png' }]);
});

test.each([
  [true, { success: true }, 1],
  [true, { success: false }, 0],
  [true, { success: 'true' }, 0],
  [true, {}, 0],
  [false, { success: true }, 0],
] as const)('цель заявки требует HTTP ok и строго success:true (%s, %j)', async (ok, data, count) => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => data })));
  const result = await sendOrder(p);
  expect(result.ok).toBe(count === 1);
  expect(dispatchEvent).toHaveBeenCalledTimes(count);
  if (count) expect(dispatchEvent.mock.calls[0][0]).toMatchObject({ type: 'msuvenirov:analytics-goal', detail: 'order_success' });
});

test('сетевая ошибка и некорректный JSON не отправляют цель заявки', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent });
  for (const fetch of [
    vi.fn(async () => { throw new Error('offline'); }),
    vi.fn(async () => ({ ok: true, json: async () => { throw new Error('invalid json'); } })),
  ]) {
    vi.stubGlobal('fetch', fetch);
    expect((await sendOrder(p)).ok).toBe(false);
  }
  expect(dispatchEvent).not.toHaveBeenCalled();
});

test('быстрая форма отправляет выбранный контакт и файл без комментария', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  const file = new File(['Макет'], 'макет.txt');
  const compact: OrderPayload = { ...p, compact: true, contactMethod: 'email', contact: ' user@example.test ', items: [] };
  expect((await sendOrder(compact)).ok).toBe(true);
  expect((await sendOrder({ ...compact, files: [file] })).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  const body = fetch.mock.calls[1][1].body as FormData;
  expect(body.get('kind')).toBe('compact');
  expect(body.get('contact_method')).toBe('email');
  expect(body.get('contact')).toBe('user@example.test');
  expect((body.get('files') as File).name).toBe(file.name);
});

test('отправляет только телефон из десяти цифр без комментария и файлов', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  expect(await sendOrder({ ...p, contact: '9216137620', items: [], compact: true })).toEqual({ ok: true });
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.get('contact')).toBe('+79216137620');
  expect(body.has('comment')).toBe(false);
});

test.each([
  [{ direction: 'Новогодние подарки для класса или коллег', quantity: '25', date: '2026-12-24' }, '',
    'Расчёт подарков для группы\nНаправление: Новогодние подарки для класса или коллег\nТираж: 25\nДата готовности: 2026-12-24'],
  [{ direction: '', quantity: '', date: '' }, '', 'Запрос КП для компании'],
  [{ direction: 'Мерч', quantity: 'около 50', date: '2026-12-20' }, 'Печать логотипа',
    'Запрос КП для компании\nНаправление: Мерч\nТираж: около 50\nДата готовности: 2026-12-20\nПечать логотипа'],
] as const)('добавляет данные запроса КП в комментарий заявки', async (corporate, comment, expected) => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  expect((await sendOrder({ ...p, items: [], compact: true, corporate, comment })).ok).toBe(true);
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.get('comment')).toBe(expected);
  expect(body.get('consent')).toBe('yes');
});

test.each([
  ['phone', '8 (900) 000-00-00', true],
  ['phone', '+49 30 123456', true],
  ['phone', 'abc+79000000000', false],
  ['telegram', '@example_user', true],
  ['telegram', 't.me/example_user', true],
  ['telegram', 'https://t.me/example_user', true],
  ['telegram', 'https://t.me.example.test/example_user', false],
  ['telegram', '+79000000000', true],
  ['telegram', 'user@example.test', false],
  ['email', 'user+order@example.test', true],
  ['email', 'user@example', false],
  ['max', 'max.ru/u/Abc_123', true],
  ['max', 'https://max.ru/u/Abc_123', true],
  ['max', '+79000000000', true],
  ['max', 'https://max.ru.attacker.test/u/Abc_123', false],
  ['max', 'https://max.ru@attacker.test/u/Abc_123', false],
  ['whatsapp', '+79000000000', false],
] as const)('проверяет контакт %s %s', (method, contact, valid) => {
  expect(validateContact(method, contact)).toBe(valid);
});

test('отключённая форма и форма без согласия не отправляют данные', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'false');
  expect((await sendOrder(p)).ok).toBe(false);
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  expect((await sendOrder({ ...p, consent: false })).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('снятые фотоподарки и устаревшие цены останавливают отправку до запроса', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  const base = { ...item(450), title: 'Ёлочный шар 70 мм' };
  const gift = (product: string) => ({ ...base, calc: { cat: 'gifts', product, sel: { qty: 1, dims: {}, options: {} } } });
  for (const row of [gift('medal'), gift('car-sticker'), { ...base, title: 'Медаль' }, { ...base, title: 'Наклейка на авто' }]) {
    expect(await sendOrder({ ...p, items: [item(300), row] })).toMatchObject({ ok: false, message: expect.stringMatching(/снят/i) });
  }
  for (const row of [base, gift('ball')]) {
    expect(await sendOrder({ ...p, items: [row] })).toMatchObject({ ok: false, message: expect.stringMatching(/цен/i) });
  }
  expect(fetch).not.toHaveBeenCalled();
  expect((await sendOrder({ ...p, items: [{ ...gift('ball'), unitPrice: 550, total: 550 }] })).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('форма передаёт желаемую дату, получение, канал связи и размер без запроса в сеть', async () => {
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  const { orderPreferences } = await import('./order-options');
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', fetch);
  const comment = orderPreferences('2027-01-03', 'Самовывоз', 'Telegram');
  await sendOrder({ ...p, comment, items: [{ ...item(1350), details: 'Размер: L · Белый · А6 на груди' }] });
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.get('comment')).toBe('Нужно к 03.01.2027\nПолучение: Самовывоз\nСвязь: Telegram');
  expect(JSON.parse(String(body.get('estimate')))[0].details).toContain('Размер: L');
});
