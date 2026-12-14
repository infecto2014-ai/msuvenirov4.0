import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createChat } from './chat.mjs';
import { startInbox } from './inbox.mjs';

const origin = 'https://workshop.example';
const adminSecret = randomBytes(32).toString('hex');
const operator = { 'x-workshop-operator': adminSecret };
const list = '/operator/api/dialogs';
let directory, databasePath, server, chat, base, now;

async function start() {
  chat = await createChat({ mode: 'inbox', origin, databasePath, adminSecret, now: () => now });
  server = createServer(chat.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
}

async function stop() {
  if (server) await new Promise(resolve => server.close(resolve));
  server = undefined;
  chat?.close();
}

beforeEach(async () => {
  directory = await mkdtemp(join(await realpath(tmpdir()), 'workshop-inbox-test-'));
  databasePath = join(directory, 'chat.sqlite');
  now = Date.now();
  await start();
});

afterEach(async () => {
  await stop();
  await rm(directory, { recursive: true, force: true });
});

const get = (path, headers) => fetch(base + path, { headers });
const post = (path, body, headers = {}) => fetch(base + path, {
  method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const message = text => ({ text, submissionId: randomUUID() });

async function session() {
  const response = await post('/api/chat/session', {});
  expect(response.status).toBe(200);
  const { dialogId: id } = await response.json();
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return { id, headers: { cookie }, client: '/api/chat/dialogs/' + id, operator: list + '/' + id };
}

test('две сессии получают свои ответы после перезапуска, повторы не дублируют сообщения', async () => {
  const a = await session(), b = await session();
  await session();
  const question = message('Вопрос A'), answer = message('Ответ A');
  for (const response of await Promise.all([post(a.client, question, a.headers), post(a.client, question, a.headers)])) {
    expect(await response.json()).toEqual({ status: 'accepted', sentAt: now });
  }
  expect((await post(a.client, { ...question, text: 'Другой вопрос' }, a.headers)).status).toBe(409);
  expect((await post(b.client, message('Вопрос Б'), b.headers)).status).toBe(200);
  const dialogs = async () => (await (await get(list, operator)).json()).dialogs;
  expect(await dialogs()).toEqual([
    expect.objectContaining({ id: b.id, label: expect.any(String), lastText: 'Вопрос Б', needsReply: true }),
    expect.objectContaining({ id: a.id, lastText: 'Вопрос A', needsReply: true }),
  ]);
  expect((await post(b.operator, message('Ответ Б'), operator)).status).toBe(200);
  for (const response of await Promise.all([post(a.operator, answer, operator), post(a.operator, answer, operator)])) {
    expect(await response.json()).toEqual({ status: 'accepted' });
  }
  expect((await post(a.operator, { ...answer, text: 'Другой ответ' }, operator)).status).toBe(409);
  await stop();
  await start();
  expect(await dialogs()).toEqual([
    expect.objectContaining({ id: a.id, lastText: 'Ответ A', needsReply: false }),
    expect.objectContaining({ id: b.id, lastText: 'Ответ Б', needsReply: false }),
  ]);
  for (const [dialog, texts] of [[a, ['Вопрос A', 'Ответ A']], [b, ['Вопрос Б', 'Ответ Б']]]) {
    for (const [path, headers] of [[dialog.client, dialog.headers], [dialog.operator, operator]]) {
      const { messages } = await (await get(path, headers)).json();
      expect(messages.map(m => [m.role, m.text, m.status])).toEqual([['client', texts[0], 'accepted'], ['operator', texts[1], 'accepted']]);
      expect(messages[1]).not.toHaveProperty('submissionId');
    }
  }
  expect((await get(a.client, b.headers)).status).toBe(404);
  expect((await post(b.client, question, a.headers)).status).toBe(404);
});

test('чтение и запись требуют серверного заголовка, запись — origin и JSON', async () => {
  const a = await session();
  for (const headers of [{}, a.headers, { 'x-workshop-operator': 'incorrect' }]) {
    expect((await get(list, headers)).status).toBe(403);
    expect((await get(a.operator, headers)).status).toBe(403);
    expect((await post(a.operator, message('Ответ'), headers)).status).toBe(403);
  }
  for (const value of ['', 'https://other.example']) {
    expect((await post(a.operator, message('Ответ'), { ...operator, origin: value })).status).toBe(403);
  }
  expect((await post(a.operator, message('Ответ'), { ...operator, 'content-type': 'text/plain' })).status).toBe(415);
  expect((await post(a.operator, message('а'.repeat(1501)), operator)).status).toBe(400);
  expect((await post(a.operator, { text: 'Ответ', submissionId: 'invalid' }, operator)).status).toBe(400);
  expect((await post('/api/chat/webhook', {}, operator)).status).toBe(404);
  expect((await (await get(a.client, a.headers)).json()).messages).toEqual([]);
});

test('ограничивает частоту сообщений клиента и через сутки закрывает диалог обеим сторонам', async () => {
  const a = await session();
  for (let i = 0; i < 6; i++) expect((await post(a.client, message('Вопрос'), a.headers)).status).toBe(200);
  expect((await post(a.client, message('Вопрос'), a.headers)).status).toBe(429);
  expect((await post(a.operator, message('Ответ'), operator)).status).toBe(200);
  now += 24 * 3600_000;
  expect(await (await get(list, operator)).json()).toEqual({ dialogs: [] });
  expect((await get(a.operator, operator)).status).toBe(404);
  expect((await post(a.operator, message('Ответ'), operator)).status).toBe(404);
  expect((await get(a.client, a.headers)).status).toBe(404);
});

test('отдельная служба привязывается к loopback и принимает только конфигурацию с закрытой базой', async () => {
  const password = randomBytes(32).toString('hex');
  await writeFile(join(directory, 'operator-password'), password + '\n', { mode: 0o600 });
  const env = {
    CREDENTIALS_DIRECTORY: directory, CHAT_ORIGIN: origin, CHAT_DATABASE_PATH: join(directory, 'service.sqlite'),
    CHAT_ADMIN_SECRET: adminSecret, CHAT_PORT: '0',
  };
  await expect(startInbox({ ...env, CHAT_ADMIN_SECRET: '' })).rejects.toThrow();
  await expect(startInbox({ ...env, CHAT_DATABASE_PATH: 'chat.sqlite' })).rejects.toThrow();
  await expect(startInbox({ ...env, CHAT_DATABASE_PATH: join(process.cwd(), 'service.sqlite') })).rejects.toThrow();
  await expect(startInbox({ ...env, CHAT_PORT: '65536' })).rejects.toThrow();
  await expect(startInbox({ ...env, CREDENTIALS_DIRECTORY: undefined })).rejects.toThrow();
  let service = await startInbox(env);
  const state = new DatabaseSync(env.CHAT_DATABASE_PATH);
  const api = (path, method, data, headers) => fetch('http://127.0.0.1:' + service.address().port + '/operator/api/' + path, {
    method, headers: { origin, 'content-type': 'application/json', ...headers },
    body: data && JSON.stringify(data),
  });
  const login = (data, headers) => api('login', 'POST', data, headers);
  const credentials = { username: 'pavel', password };
  const cookieOf = response => response.headers.get('set-cookie').split(';')[0];
  const restart = async () => {
    await new Promise(resolve => service.close(resolve));
    service = await startInbox(env);
  };
  try {
    expect(service.address().address).toBe('127.0.0.1');
    for (const path of ['dialogs', 'dialogs/' + randomUUID() + '/photos/1', 'push']) {
      const guest = await api(path, 'GET', null, operator);
      expect(guest.status).toBe(401);
      expect(guest.headers.get('www-authenticate')).toBeNull();
      expect(guest.headers.get('cache-control')).toBe('no-store');
    }
    expect((await login(credentials, { origin: 'https://other.example' })).status).toBe(403);
    expect((await login(credentials, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await login({ username: 'unknown', password })).status).toBe(401);
    expect((await login({ username: 'pavel', password: 'wrong' })).status).toBe(401);
    const success = await login(credentials);
    expect(success.status).toBe(200);
    expect(success.headers.get('set-cookie')).toMatch(/Path=\/operator; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict/);
    const device = { cookie: cookieOf(success) };
    const second = { cookie: cookieOf(await login(credentials)) };
    await restart();
    expect(await (await api('dialogs', 'GET', null, device)).json()).toEqual({ dialogs: [] });
    expect((await api('logout', 'POST', null, { ...device, origin: 'https://other.example' })).status).toBe(403);
    const endpoints = ['https://fcm.googleapis.com/current-test', 'https://fcm.googleapis.com/other-test'];
    const seed = state.prepare('INSERT INTO push_subscriptions(endpoint,p256dh,auth,vapidKey,expiresAt) VALUES(?,?,?,?,?)');
    for (const endpoint of endpoints) seed.run(endpoint, 'test', 'test', 'test', Date.now() + 60000);
    const bye = await api('logout', 'POST', { endpoint: endpoints[0] }, device);
    expect(state.prepare('SELECT endpoint FROM push_subscriptions').all().map(row => row.endpoint)).toEqual([endpoints[1]]);
    expect(bye.status).toBe(200);
    expect(bye.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await api('dialogs', 'GET', null, device)).status).toBe(401);
    expect((await api('dialogs', 'GET', null, second)).status).toBe(200);
    state.prepare('UPDATE operator_sessions SET expiresAt=?').run(Date.now() - 1);
    expect((await api('dialogs', 'GET', null, second)).status).toBe(401);
    const beforeRotation = { cookie: cookieOf(await login(credentials)) };
    await writeFile(join(directory, 'operator-password'), randomBytes(32).toString('hex'));
    await restart();
    expect((await api('dialogs', 'GET', null, beforeRotation)).status).toBe(401);
    for (let i = 0; i < 8; i++) expect((await login(credentials)).status).toBe(401);
    expect((await login(credentials)).status).toBe(429);
  } finally {
    state.close();
    await new Promise(resolve => service.close(resolve));
  }
});

test('чат в сети с 10:00 до полуночи по Калининграду', async () => {
  now = Date.parse('2026-12-14T07:59:59Z');
  const a = await session();
  const status = async () => (await get(a.client, a.headers)).json();
  expect((await status()).online).toBe(false);
  now += 1000;
  expect((await status()).online).toBe(true);

  now = Date.parse('2026-12-14T21:59:59Z');
  expect((await status()).online).toBe(true);
  await get(list, operator);
  now += 1000;
  expect((await status()).online).toBe(false);
});

test('набор виден только собеседнику и истекает без обновлений', async () => {
  now = Date.parse('2026-12-14T12:00:00Z');
  const a = await session(), b = await session();
  const status = async user => (await get(user.client, user.headers)).json();
  expect(await status(a)).toMatchObject({ online: true, typing: false });
  expect((await post(a.operator + '/typing', { typing: true }, a.headers)).status).toBe(403);
  await get(list, operator);
  expect((await post(a.operator + '/typing', { typing: 'да' }, operator)).status).toBe(400);
  await post(a.operator + '/typing', { typing: true }, operator);
  expect(await status(a)).toMatchObject({ online: true, typing: true });
  expect(await status(b)).toMatchObject({ online: true, typing: false });
  now += 6001;
  expect(await status(a)).toMatchObject({ online: true, typing: false });
  await post(a.operator + '/typing', { typing: true }, operator);
  await post(a.operator, message('Ответ'), operator);
  expect((await status(a)).typing).toBe(false);
  now += 6000;
  expect(await status(a)).toMatchObject({ online: true, typing: false });
});

test('решение сохраняется до нового сообщения и не скрывает новый вопрос при гонке', async () => {
  const a = await session();
  const first = async () => (await (await get(list, operator)).json()).dialogs[0];
  await post(a.client, message('Вопрос'), a.headers);
  const { lastId } = await first();
  const resolve = (resolved, headers = operator) => post(a.operator + '/resolve', { lastId, resolved }, headers);
  expect((await resolve(true, a.headers)).status).toBe(403);
  expect((await resolve(1)).status).toBe(400);
  expect((await resolve(true)).status).toBe(200);
  await stop();
  await start();
  expect(await first()).toMatchObject({ resolved: true, needsReply: false });
  await resolve(false);
  expect(await first()).toMatchObject({ resolved: false, needsReply: true });
  await resolve(true);
  await post(a.client, message('Ещё вопрос'), a.headers);
  expect((await resolve(true)).status).toBe(409);
  expect(await first()).toMatchObject({ resolved: false, needsReply: true });
  now += 24 * 3600_000;
  expect((await resolve(true)).status).toBe(404);
  expect(await first()).toBeUndefined();
});

test('набор до первого сообщения не раскрывает текст и прекращается по таймеру или после отправки', async () => {
  const a = await session(), b = await session();
  const typing = value => post(a.client + '/typing', { typing: value }, a.headers);
  const dialogs = async () => (await (await get(list, operator)).json()).dialogs;
  expect((await post(a.client + '/typing', { typing: true }, b.headers)).status).toBe(404);
  expect((await post(a.client + '/typing', { typing: true, text: 'черновик' }, a.headers)).status).toBe(400);
  expect((await typing(true)).status).toBe(200);
  expect(await dialogs()).toEqual([expect.objectContaining({ id: a.id, typing: true, lastId: null, resolved: false, needsReply: false })]);
  expect((await (await get(a.operator, operator)).json()).typing).toBe(true);
  expect((await (await get(b.operator, operator)).json()).typing).toBe(false);
  await typing(false);
  expect(await dialogs()).toEqual([]);
  await typing(true);
  now += 6001;
  expect(await dialogs()).toEqual([]);
  await typing(true);
  await post(a.client, message('Первое сообщение'), a.headers);
  expect(await dialogs()).toEqual([expect.objectContaining({ typing: false, needsReply: true })]);
});

test('сервер отмечает отправку и первое получение только адресатом, включая повтор и перезапуск', async () => {
  const a = await session(), b = await session();
  const history = async (path, headers) => (await (await get(path, headers)).json()).messages;
  const question = message('Вопрос');
  const sentAt = now;
  await post(a.client, question, a.headers);
  now += 1000;
  expect((await (await post(a.client, question, a.headers)).json()).sentAt).toBe(sentAt);
  await post(a.client, message('Второй вопрос'), a.headers);
  const [first, second] = await history(a.operator, operator);
  expect(first).toMatchObject({ sentAt, receivedAt: null });
  const receipt = { lastId: first.id };
  expect((await post(a.client + '/received', receipt, a.headers)).status).toBe(404);
  expect((await post(b.operator + '/received', receipt, operator)).status).toBe(404);
  expect((await post(a.operator + '/received', receipt, a.headers)).status).toBe(403);
  expect((await post(a.operator + '/received', { ...receipt, receivedAt: 1 }, operator)).status).toBe(400);
  const at = now;
  expect(await (await post(a.operator + '/received', receipt, operator)).json()).toEqual({ receivedAt: at });
  expect((await history(a.client, a.headers))[1].receivedAt).toBeNull();
  now += 2000;
  await post(a.operator + '/received', { lastId: second.id }, operator);
  await post(a.operator, message('Ответ'), operator);
  const [, , reply] = await history(a.client, a.headers);
  expect(reply).toMatchObject({ sentAt: now, receivedAt: null });
  now += 1000;
  expect((await post(a.client + '/received', { lastId: reply.id }, b.headers)).status).toBe(404);
  expect((await post(a.client + '/received', { lastId: reply.id }, a.headers)).status).toBe(200);
  await stop();
  await start();
  expect(await (await post(a.operator + '/received', receipt, operator)).json()).toEqual({ receivedAt: at });
  for (const [path, headers] of [[a.client, a.headers], [a.operator, operator]]) {
    expect((await history(path, headers)).map(m => m.receivedAt)).toEqual([at, at + 2000, now]);
  }
});
