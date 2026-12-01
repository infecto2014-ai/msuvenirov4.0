import { afterEach, expect, test, vi } from 'vitest';
import { EventEmitter, once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOrderServer, installOrderShutdown } from './orders.mjs';
import { legalVersion } from '../src/data/legal-version.mjs';

const origin = 'https://example.test';
let dir;
let server;

async function start(seed, mailer = { send: async () => {}, isReady: async () => true }) {
  dir ??= await mkdtemp(join(await realpath(tmpdir()), 'msuvenirov-test-'));
  await seed?.(dir);
  server = await createOrderServer({ origin, dataDir: dir, retentionDays: 7, mailer });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}/api/orders`;
}

async function stop() {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server = undefined;
  }
}

afterEach(async () => {
  await stop();
  if (dir) {
    await rm(dir, { recursive: true, force: true });
    dir = undefined;
  }
  vi.restoreAllMocks();
});

function order(extra = {}) {
  const fd = new FormData();
  const values = {
    contact_method: 'phone', contact: '+7 (900) 000-00-00', kind: 'compact',
    comment: 'Пробная заявка', consent: 'yes', consent_version: legalVersion, ...extra,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) fd.set(key, value);
  }
  return fd;
}

const send = (url, body, source = origin) => fetch(url, { method: 'POST', headers: { Origin: source }, body });

test('сохраняет согласие и закрытый файл и передаёт их почтовому транспорту', async () => {
  const sendMail = vi.fn(async (_, [file]) => readFile(file.path));
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  const content = Buffer.from('%PDF-test', 'utf8');
  const form = order({ comment: null });
  form.append('files', new File([content], 'макет.pdf', { type: 'application/pdf' }));
  const response = await send(url, form);
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({
    id, kind: 'compact', contactMethod: 'phone', contact: '+7 (900) 000-00-00',
    consent: {
      confirmed: true, method: 'checkbox', version: legalVersion, document: '/consent',
      purpose: 'Рассмотрение заявки и связь с заявителем', form: 'compact',
    },
    attachments: [{ name: 'макет.pdf', storedAs: 'attachment-1.pdf', size: content.length }],
  });
  expect(Date.parse(record.expiresAt) - Date.parse(record.consent.at)).toBe(7 * 86400_000);
  expect(sendMail).toHaveBeenCalledWith(record, [{ ...record.attachments[0], path: join(dir, saved, 'attachment-1.pdf') }]);
  expect(await sendMail.mock.results[0].value).toEqual(content);
  expect((await fetch(`${url}/${id}`)).status).toBe(404);
  expect(await (await fetch(`${url}/health`)).json()).toEqual({ ready: true, legalVersion, retentionDays: 7 });
});

test('отклоняет чужой сайт, пропуск согласия, старую версию, спам и неверный телефон', async () => {
  const url = await start();
  expect((await send(url, order(), 'https://other.test')).status).toBe(403);
  expect((await send(url, order({ consent: null }))).status).toBe(400);
  expect((await send(url, order({ consent_version: 'old' }))).status).toBe(409);
  expect((await send(url, order({ website: 'spam' }))).status).toBe(400);
  expect((await send(url, order({ contact: 'abc+79000000000' }))).status).toBe(400);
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
  const form = order({ kind: 'estimate', contact_method: 'telegram', contact: '@example_user', comment: null, estimate });
  expect((await send(url, form)).status).toBe(201);
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({ contactMethod: 'telegram', contact: '@example_user', estimateTotal: 500, estimate: JSON.parse(estimate) });
  for (let attempt = 0; attempt < 5; attempt++) {
    expect((await send(url, order({ consent: null }))).status).toBe(400);
  }
  expect((await send(url, form)).status).toBe(429);
});

test('связывает каждый печатный PNG с нанесением в заявке', async () => {
  const url = await start();
  const application = { id: 'front:chest', name: 'Знак', x: 5, y: 2, w: 120, h: 210 };
  const print = { side: 'Перед', area: 'Грудь', file: 'front.png', x: 5, y: 2, w: 120, h: 210, zoneW: 280, zoneH: 380, dpi: 300,
    applications: [application], objects: [{ label: 'Логотип', x: 65, y: 107, w: 120, h: 210, rotation: 0, placement: application.id }] };
  const row = { title: 'Футболка', details: 'Размер M', qty: 1, total: 1550, unitPrice: 1550, prints: [print] };
  const fd = order({ kind: 'estimate', estimate: JSON.stringify([row]) });
  expect((await send(url, fd)).status).toBe(400);
  fd.append('files', new File([Buffer.from('89504e470d0a1a0a', 'hex')], print.file));
  expect((await send(url, fd)).status).toBe(201);
  const [saved] = await readdir(dir);
  expect(JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8')).estimate).toEqual([row]);
  fd.set('estimate', JSON.stringify([{ ...row, prints: [print, print] }]));
  expect((await send(url, fd)).status).toBe(400);
  fd.set('estimate', JSON.stringify([{ ...row, prints: [{ ...print, applications: [{ ...application, id: 'other' }] }] }]));
  expect((await send(url, fd)).status).toBe(400);
});

test('требует содержимое заявки и ровно один контакт', async () => {
  const url = await start();
  expect((await send(url, order({ comment: '   ', estimate: '[]' }))).status).toBe(400);
  expect((await send(url, order({ contact_method: null }))).status).toBe(400);
  expect((await send(url, order({ email: 'old@example.test' }))).status).toBe(400);
  expect((await send(url, order({ contact_method: 'max', contact: 'https://max.ru.example.test/u/user' }))).status).toBe(400);
  const duplicate = order();
  duplicate.append('contact', '+79990000000');
  expect((await send(url, duplicate)).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('сбой почты не создаёт успешную заявку, повтор после успеха не отправляет письмо снова', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const sendMail = vi.fn(async () => {}).mockRejectedValueOnce(new Error('Нет почтовой связи'));
  const isReady = vi.fn(async () => false);
  const mailer = { send: sendMail, isReady };
  const url = await start(undefined, mailer);
  expect((await fetch(`${url}/health`)).status).toBe(503);
  const failed = await send(url, order());
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'Приём заявок временно недоступен. Позвоните нам.' });
  expect(await readdir(dir)).toEqual([]);
  isReady.mockResolvedValue(true);
  expect((await fetch(`${url}/health`)).status).toBe(200);
  const accepted = await send(url, order());
  expect(accepted.status).toBe(201);
  const result = await accepted.json();
  expect(await (await send(url, order())).json()).toEqual(result);
  await stop();
  const restarted = await start(undefined, mailer);
  expect(await (await send(restarted, order())).json()).toEqual(result);
  expect(sendMail).toHaveBeenCalledTimes(2);
  expect(await readdir(dir)).toHaveLength(1);
});

test('одновременная повторная отправка ждёт подтверждения первого письма', async () => {
  const { promise: entered, resolve: enter } = Promise.withResolvers();
  const { promise: confirmation, resolve: accept } = Promise.withResolvers();
  const sendMail = vi.fn(async () => {
    enter();
    await confirmation;
  });
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  const first = send(url, order());
  await entered;
  const second = send(url, order());
  accept();
  const responses = await Promise.all([first, second]);
  expect(responses.map(({ status }) => status)).toEqual([201, 201]);
  expect(await responses[0].json()).toEqual(await responses[1].json());
  expect(sendMail).toHaveBeenCalledTimes(1);
});

test('при остановке завершает отправку активной заявки и сохраняет подтверждение', async () => {
  const { promise: sending, resolve: startSending } = Promise.withResolvers();
  const { promise: confirmation, resolve: confirm } = Promise.withResolvers();
  const url = await start(undefined, {
    send: async () => {
      startSending();
      await confirmation;
    },
    isReady: async () => true,
  });
  const signals = new EventEmitter();
  installOrderShutdown(server, signals);
  const closed = once(server, 'close');
  const pending = fetch(url, { method: 'POST', headers: { Origin: origin, Connection: 'close' }, body: order() });
  await sending;
  signals.emit('SIGTERM');
  signals.emit('SIGINT');
  confirm();
  expect(server.listening).toBe(false);
  const response = await pending;
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ success: true });
  await closed;
  const [saved] = await readdir(dir);
  expect(await readFile(join(dir, saved, '.sent'), 'utf8')).toMatch(/^[a-f\d]{64}$/);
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
