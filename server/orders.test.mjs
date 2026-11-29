import { afterEach, expect, test } from 'vitest';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOrderServer } from './orders.mjs';
import { legalVersion } from '../src/data/legal-version.mjs';

const origin = 'https://example.test';
let dir;
let server;

async function start(seed) {
  dir = await mkdtemp(join(await realpath(tmpdir()), 'msuvenirov-test-'));
  await seed?.(dir);
  server = await createOrderServer({ origin, dataDir: dir, retentionDays: 7 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}/api/orders`;
}

afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server = undefined;
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});

function order(extra = {}) {
  const fd = new FormData();
  const values = {
    name: 'Тест', phone: '+7 (900) 000-00-00', kind: 'compact',
    consent: 'yes', consent_version: legalVersion, ...extra,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) fd.set(key, value);
  }
  return fd;
}

const send = (url, body, source = origin) => fetch(url, { method: 'POST', headers: { Origin: source }, body });

test('сохраняет заявку, её подтверждение и закрытый файл одной записью', async () => {
  const url = await start();
  const image = Buffer.from('89504e470d0a1a0a0000000049454e44ae426082', 'hex');
  const form = order({ comment: 'Пробная заявка' });
  form.append('files', new File([image], 'макет.png', { type: 'image/png' }));
  const response = await send(url, form);
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({
    id, kind: 'compact', name: 'Тест', phone: '+79000000000',
    consent: {
      confirmed: true, method: 'checkbox', version: legalVersion, document: '/consent',
      purpose: 'Рассмотрение заявки и связь с заявителем', form: 'compact',
    },
    attachments: [{ name: 'макет.png', storedAs: 'attachment-1.png', size: image.length }],
  });
  expect(Date.parse(record.expiresAt) - Date.parse(record.consent.at)).toBe(7 * 86400_000);
  expect(await readFile(join(dir, saved, 'attachment-1.png'))).toEqual(image);
  expect((await fetch(`${url}/${id}`)).status).toBe(404);
  expect(await (await fetch(`${url}/health`)).json()).toEqual({ ready: true, legalVersion, retentionDays: 7 });
});

test('отклоняет чужой сайт, пропуск согласия, старую версию, спам и неверный телефон', async () => {
  const url = await start();
  expect((await send(url, order(), 'https://other.test')).status).toBe(403);
  expect((await send(url, order({ consent: null }))).status).toBe(400);
  expect((await send(url, order({ consent_version: 'old' }))).status).toBe(409);
  expect((await send(url, order({ website: 'spam' }))).status).toBe(400);
  expect((await send(url, order({ phone: 'abc+79000000000' }))).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('отвергает активные форматы и подмену расширения, удаляет частичную запись', async () => {
  const url = await start();
  const svg = order();
  svg.append('files', new File(['<svg/>'], 'test.svg', { type: 'image/svg+xml' }));
  expect((await send(url, svg)).status).toBe(400);
  const fakeImage = order();
  fakeImage.append('files', new File(['<svg/>'], 'test.png', { type: 'image/png' }));
  expect((await send(url, fakeImage)).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('сохраняет смету и контакты, после шести запросов ограничивает частоту', async () => {
  const url = await start();
  const estimate = JSON.stringify([{ title: 'Футболка', details: 'А4', qty: 2, unitPrice: 250, total: 500 }]);
  const form = order({ kind: 'estimate', contact_method: 'telegram', email: 'test@example.test', estimate });
  expect((await send(url, form)).status).toBe(201);
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({ contactMethod: 'telegram', email: 'test@example.test', estimateTotal: 500, estimate: JSON.parse(estimate) });
  for (let attempt = 0; attempt < 5; attempt++) {
    expect((await send(url, order({ consent: null }))).status).toBe(400);
  }
  expect((await send(url, form)).status).toBe(429);
});

test('при запуске убирает истёкшую и незавершённую запись', async () => {
  const now = Date.now();
  const record = (start, end) => `${start}-${end}-11111111-1111-1111-1111-111111111111`;
  const expired = record(now - 8 * 86400_000, now + 1_000_000);
  const current = record(now - 1000, now + 1_000_000);
  await start(async (directory) => {
    await Promise.all(['.pending-orphan', expired, current].map((name) => mkdir(join(directory, name))));
  });
  expect(await readdir(dir)).toEqual([current]);
});
