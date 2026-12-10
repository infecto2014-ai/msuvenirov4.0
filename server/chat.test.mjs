import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { createChat } from './chat.mjs';
import { createOrderServer } from './orders.mjs';

const origin = 'https://workshop.example';
const operator = 101;
const bot = 102;
const secret = randomUUID();
let directory, databasePath, server, base, sendMessage, now;

const accepted = (messageId) => ({
  ok: true, result: { chat: { id: operator, type: 'private' }, message_id: messageId },
});

async function start() {
  directory ??= await mkdtemp(join(await realpath(tmpdir()), 'workshop-chat-test-'));
  databasePath = join(directory, 'chat.sqlite');
  now ??= Date.now();
  let sequence = 0;
  sendMessage ??= vi.fn(async () => accepted(++sequence));
  const chat = await createChat({
    origin, databasePath, transport: { sendMessage }, operatorChatId: operator, operatorUserId: operator,
    botId: bot, webhookSecret: secret, now: () => now,
  });
  server = await createOrderServer({ origin, dataDir: directory, retentionDays: 1, mailer: { isReady: () => true }, chat });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api/chat`;
}

async function stop() {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
}

afterEach(async () => {
  await stop();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = sendMessage = now = undefined;
  vi.useRealTimers();
});

function post(path, body, headers = {}) {
  return fetch(base + path, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

async function session() {
  const response = await post('/session', {});
  expect(response.status).toBe(200);
  const cookie = response.headers.get('set-cookie');
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Strict/i);
  expect(cookie).toMatch(/Secure/i);
  const { dialogId } = await response.json();
  return { cookie: cookie.split(';')[0], path: '/dialogs/' + dialogId, dialogId };
}
const send = (s, body) => post(s.path, body, { cookie: s.cookie });
const question = (text = 'Тестовый вопрос') => ({ submissionId: randomUUID(), text });
const history = async (s) => (await (await fetch(base + s.path, { headers: { cookie: s.cookie } })).json()).messages;
const update = (updateId, messageId, text = 'Тестовый ответ') => ({
  update_id: updateId, message: {
    chat: { id: operator, type: 'private' }, from: { id: operator, is_bot: false }, text,
    reply_to_message: { message_id: messageId, chat: { id: operator, type: 'private' }, from: { id: bot, is_bot: true } },
  },
});
const webhook = (body, headers = { 'x-telegram-bot-api-secret-token': secret }) => post('/webhook', body, headers);

test('два диалога получают ответы по исходным сообщениям, независимо от порядка и повтора update_id', async () => {
  await start();
  const a = await session();
  const b = await session();
  const first = question('Вопрос A');
  expect(await (await send(a, first)).json()).toMatchObject({ status: 'accepted' });
  await send(b, question('Вопрос B'));
  expect(sendMessage.mock.calls[0][0]).toMatchObject({ chat_id: operator, text: expect.stringContaining(first.text) });
  expect(sendMessage.mock.calls[0][0].text).toContain(a.dialogId.slice(0, 8));
  await webhook(update(2, 2, 'Ответ B'));
  await Promise.all([webhook(update(1, 1, 'Ответ A')), webhook(update(1, 1, 'Ответ A'))]);
  await stop();
  await start();
  expect(await (await post('/session', {}, { cookie: a.cookie, 'x-chat-history': '1' })).json()).toEqual({
    dialogId: a.dialogId, expiresAt: now + 24 * 3600_000, messages: await history(a),
  });
  expect((await history(a)).map(m => m.text)).toEqual(['Вопрос A', 'Ответ A']);
  expect((await history(b)).map(m => m.text)).toEqual(['Вопрос B', 'Ответ B']);
  expect(await (await send(a, first)).json()).toMatchObject({ status: 'accepted' });
  expect(sendMessage).toHaveBeenCalledTimes(2);
});

test('счётчик посетителя возвращает только число ответов в его действующем диалоге', async () => {
  await start();
  const a = await session();
  const b = await session();
  const path = a.path + '/replies';
  const read = headers => fetch(base + path, { headers });
  await send(a, question());
  expect(await (await read({ cookie: a.cookie })).json()).toEqual({ replies: 0 });
  await webhook(update(17, 1));
  await webhook(update(17, 1));
  const result = await read({ cookie: a.cookie });
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(await result.json()).toEqual({ replies: 1 });
  expect((await read({})).status).toBe(404);
  expect((await read({ cookie: b.cookie })).status).toBe(404);
  expect((await read({ cookie: a.cookie, origin: 'https://other.example' })).status).toBe(403);
  expect((await post(path, {}, { cookie: a.cookie })).status).toBe(405);
  now += 24 * 3600_000;
  expect((await read({ cookie: a.cookie })).status).toBe(404);
});

test('проверяет владельца, origin, секрет webhook и принадлежность исходного сообщения боту', async () => {
  await start();
  const a = await session();
  const b = await session();
  await send(a, question());
  expect((await fetch(base + a.path, { headers: { cookie: b.cookie } })).status).toBe(404);
  expect((await post(a.path, question(), { cookie: b.cookie })).status).toBe(404);
  expect((await post(a.path, question(), { cookie: a.cookie, origin: 'https://elsewhere.example' })).status).toBe(403);
  expect((await webhook(update(1, 1), {})).status).toBe(403);
  expect((await webhook(update(1, 1), { 'x-telegram-bot-api-secret-token': 'invalid' })).status).toBe(403);
  for (const change of [
    m => { delete m.reply_to_message; },
    m => { m.reply_to_message.message_id = 999; },
    m => { m.reply_to_message.from.id++; },
    m => { m.reply_to_message.from.is_bot = false; },
    m => { m.reply_to_message.chat.id++; },
    m => { m.from.id++; },
    m => { m.chat.id++; },
    m => { m.chat.type = 'group'; },
    m => { delete m.text; m.caption = 'Подпись'; },
  ]) {
    const body = update(10, 1, a.dialogId.slice(0, 8));
    change(body.message);
    expect((await webhook(body)).status).toBe(200);
  }
  expect(await history(a)).toHaveLength(1);
  expect(await history(b)).toHaveLength(0);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test('дубликаты в ходе отправки и после потери подтверждения не отправляются ещё раз', async () => {
  await start();
  const a = await session();
  const body = question();
  const entered = Promise.withResolvers();
  const delivery = Promise.withResolvers();
  sendMessage.mockImplementationOnce(() => { entered.resolve(); return delivery.promise; });
  const pending = send(a, body);
  await entered.promise;
  expect(await (await send(a, body)).json()).toMatchObject({ status: 'sending' });
  delivery.reject(new Error('test timeout'));
  expect(await (await pending).json()).toMatchObject({ status: 'unknown' });
  await stop();
  await start();
  expect(await (await send(a, { ...body, retry: true, retryToken: randomUUID() })).json()).toMatchObject({ status: 'unknown' });
  expect((await send(a, { ...body, text: 'Другой текст' })).status).toBe(409);
  expect(await history(a)).toHaveLength(1);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test.each(['accepted', 'unknown'])('ранний webhook ждёт привязки и учитывает итог отправки %s', async (outcome) => {
  await start();
  const a = await session();
  const entered = Promise.withResolvers();
  const receipt = Promise.withResolvers();
  sendMessage.mockImplementationOnce(() => { entered.resolve(); return receipt.promise; });
  const pending = send(a, question());
  await entered.promise;
  const early = update(3, 5);
  try {
    const wrongSender = update(4, 5);
    wrongSender.message.from.id++;
    expect((await webhook(wrongSender)).status).toBe(200);
    expect((await webhook(early)).status).toBe(503);
    expect(await history(a)).toHaveLength(1);
  } finally {
    if (outcome === 'accepted') receipt.resolve(accepted(5));
    else receipt.reject(new Error('test timeout'));
    await pending;
  }
  expect((await webhook(early)).status).toBe(200);
  expect((await webhook(early)).status).toBe(200);
  const rows = await history(a);
  expect(rows[0].status).toBe(outcome);
  expect(rows.filter(m => m.role === 'operator').map(m => m.text))
    .toEqual(outcome === 'accepted' ? [early.message.text] : []);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test('подтверждённый отказ можно повторить вручную ровно раз для каждой попытки', async () => {
  await start();
  const a = await session();
  const body = question();
  const rejected = { ok: false, error_code: 429 };
  sendMessage.mockResolvedValueOnce(rejected).mockResolvedValueOnce(rejected);
  const first = await (await send(a, body)).json();
  expect(first).toMatchObject({ status: 'failed', retryToken: expect.any(String) });
  expect(await (await send(a, body)).json()).toEqual(first);
  expect((await history(a))[0].retryToken).toBe(first.retryToken);
  const retry = { ...body, retry: true, retryToken: first.retryToken };
  const second = await (await send(a, retry)).json();
  expect(second.status).toBe('failed');
  expect(second.retryToken).not.toBe(first.retryToken);
  expect(await (await send(a, retry)).json()).toEqual(second);
  expect(await (await send(a, { ...retry, retryToken: second.retryToken })).json()).toEqual({ status: 'accepted' });
  expect(sendMessage).toHaveBeenCalledTimes(3);
  expect(await history(a)).toHaveLength(1);
});

test('ограничивает длину текста и частоту отправок и создания сессий', async () => {
  await start();
  const a = await session();
  expect((await send(a, question('а'.repeat(1501)))).status).toBe(400);
  for (let i = 0; i < 6; i++) expect((await send(a, question())).status).toBe(200);
  expect((await send(a, question())).status).toBe(429);
  for (let i = 1; i < 12; i++) await session();
  expect((await post('/session', {})).status).toBe(429);
  expect((await post('/session', {}, { 'x-real-ip': '192.0.2.3' })).status).toBe(200);
  expect((await post('/session', {}, { 'x-real-ip': 'invalid' })).status).toBe(429);
  now += 60_001;
  expect((await send(a, question())).status).toBe(200);
});

test('задержавшиеся подтверждения транспорта оставляют обработчик заявок доступным', async () => {
  await start();
  const a = await session();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  let count = 0;
  sendMessage.mockImplementation(async () => {
    const id = ++count;
    if (count === 4) entered.resolve();
    await release.promise;
    return accepted(id);
  });
  const pending = Array.from({ length: 4 }, () => send(a, question()));
  await entered.promise;
  try {
    expect((await send(a, question())).status).toBe(503);
    const health = await fetch(new URL('/api/orders/health', base));
    expect(await health.json()).toMatchObject({ ready: true });
  } finally { release.resolve(); await Promise.all(pending); }
});

test('через 24 часа удаляет историю, привязку, идентификаторы доставок и доступ сессии', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  await start();
  const a = await session();
  await send(a, question());
  await webhook(update(7, 1));
  now += 24 * 3600_000;
  await vi.advanceTimersByTimeAsync(60_000);
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    for (const table of ['dialogs', 'messages']) expect(db.prepare('SELECT count(*) AS n FROM ' + table).get().n).toBe(0);
  } finally { db.close(); }
  expect((await fetch(base + a.path, { headers: { cookie: a.cookie } })).status).toBe(404);
  expect((await send(a, question())).status).toBe(404);
  await webhook(update(8, 1));
});

test('после остановки до записи подтверждения восстанавливает неопределённый исход без повтора', async () => {
  await start();
  const a = await session();
  const body = question();
  await stop();
  // State on disk if a process stopped after reserving the send, before persisting its receipt.
  const db = new DatabaseSync(databasePath);
  try {
    db.prepare(`INSERT INTO messages (dialogId, role, text, status, submissionId, startedAt)
      VALUES (?, 'client', ?, 'sending', ?, ?)`).run(a.dialogId, body.text, body.submissionId, now);
  } finally { db.close(); }
  await start();
  expect((await history(a))[0].status).toBe('sending');
  now += 13_000;
  expect((await history(a))[0].status).toBe('unknown');
  expect(await (await send(a, body)).json()).toEqual({ status: 'unknown' });
  expect(sendMessage).not.toHaveBeenCalled();
});

test('статус приёма требует известного адресата и достоверного подтверждения', async () => {
  await start();
  const a = await session();
  for (const receipt of [{ ok: false, error_code: 500 }, { ok: true }, accepted(0),
    { ok: true, result: { chat: { id: operator + 1, type: 'private' }, message_id: 1 } }]) {
    sendMessage.mockResolvedValueOnce(receipt);
    expect(await (await send(a, question())).json()).toEqual({ status: 'unknown' });
  }
  expect((await history(a)).every(m => m.status === 'unknown')).toBe(true);
});
