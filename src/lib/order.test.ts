import { afterEach, expect, test, vi } from 'vitest';
import { sendOrder, type OrderPayload } from './order';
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
  name: 'Иван',
  phone: '+7 900 000-00-00',
  contactMethod: 'phone',
  items: [item(500), item(300, 'индивидуально')],
  files: [],
  website: '',
  consent: true,
  compact: false,
};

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
  const rows = JSON.parse(String(body.get('estimate')));
  expect(rows[0]).toMatchObject({ total: 500 });
  expect(rows[1]).toMatchObject({ details: 'индивидуально · А4', total: 0, unitPrice: 0 });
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
