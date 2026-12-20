import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { createChat } from './chat.mjs';
import { createPush } from './push.mjs';

const runtime = createRequire(new URL('./push-runtime/package.json', import.meta.url));
const ece = createRequire(runtime.resolve('web-push'))('http_ece');
const origin = 'https://workshop.example';
const path = '/operator/api/push';
const adminSecret = randomBytes(32).toString('hex');
const operator = { 'x-workshop-operator': adminSecret };
let now, directory, databasePath, chat, server, base, db, send, push, env, device, sub;

function curve() {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return key;
}
async function startPush() {
  push = await createPush(databasePath, env, { now: () => now, fetchImpl: send, autoStart: false });
}
beforeEach(async () => {
  now = Date.now();
  directory = await mkdtemp(join(tmpdir(), 'workshop-push-'));
  databasePath = join(directory, 'chat.sqlite');
  const app = curve();
  env = { CHAT_VAPID_PUBLIC: app.getPublicKey().toString('base64url'),
    CHAT_VAPID_PRIVATE: app.getPrivateKey().toString('hex').padStart(64, '0'),
    CHAT_VAPID_SUBJECT: 'mailto:operator@example.org' };
  env.CHAT_VAPID_PRIVATE = Buffer.from(env.CHAT_VAPID_PRIVATE, 'hex').toString('base64url');
  device = curve();
  sub = { endpoint: 'https://web.push.apple.com/test-only', expirationTime: null,
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: device.getPublicKey().toString('base64url') } };
  send = vi.fn(async () => new Response(null, { status: 201 }));
  chat = await createChat({ mode: 'inbox', origin, adminSecret, databasePath, now: () => now,
    push: { request: (method, body) => push.request(method, body) } });
  await startPush();
  db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys=ON');
  server = createServer(chat.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
afterEach(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  db?.close();
  push?.close();
  chat?.close();
  await rm(directory, { recursive: true, force: true });
});

const http = (method, url, body, headers = operator) => fetch(base + url, {
  method, headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
test('старая заявка не уведомляет, новая отправляет только свой ID один раз даже после перезапуска', async () => {
  push.request('POST', sub);
  const event = { id: randomUUID(), at: now };
  push.orders([{ id: randomUUID(), at: now - 1 }, event]);
  push.orders([event]);
  expect(count('order_outbox')).toBe(1);
  send.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await push.drain();
  now += 16000;
  await push.drain();
  push.close();
  env.ORDER_BRIDGE_SINCE = String(event.at);
  await startPush();
  push.orders([event]);
  await push.drain();
  expect(send).toHaveBeenCalledTimes(2);
  const payload = ece.decrypt(send.mock.calls[1][1].body, { version: 'aes128gcm', privateKey: device, authSecret: sub.keys.auth });
  expect(JSON.parse(payload.toString())).toEqual({ orderId: event.id });
  expect(count('order_outbox')).toBe(0);
  now += 3600000;
  await push.drain();
  expect(count('order_events')).toBe(0);
});

function dialog() {
  const id = randomUUID();
  db.prepare('INSERT INTO dialogs(id,sessionHash,expiresAt) VALUES(?,?,?)').run(id, randomUUID(), now + 86_400_000);
  return id;
}
const insert = (id, role = 'client') => db.prepare(
  "INSERT INTO messages(dialogId,role,text,status,startedAt) VALUES(?,?,?,'accepted',?)"
).run(id, role, 'Вымышленный текст', now);
const count = name => db.prepare('SELECT COUNT(*) AS n FROM ' + name).get().n;

test('доступ к подписке требует операторский секрет, точный origin для обоих методов записи и ограниченный JSON', async () => {
  expect((await http('GET', path, undefined, {})).status).toBe(403);
  expect(await (await http('GET', path)).json()).toEqual({ publicKey: env.CHAT_VAPID_PUBLIC });
  for (const method of ['POST', 'DELETE']) {
    const body = method === 'POST' ? sub : { endpoint: sub.endpoint };
    for (const invalidOrigin of ['', 'https://other.example']) {
      expect((await http(method, path, body, { ...operator, origin: invalidOrigin })).status).toBe(403);
    }
    expect((await http(method, path, body, {})).status).toBe(403);
    expect((await http(method, path, body, { ...operator, 'content-type': 'text/plain' })).status).toBe(415);
    expect((await http(method, path, { endpoint: 'a'.repeat(5000) })).status).toBe(413);
  }
  expect((await http('POST', path, sub)).status).toBe(200);
  expect((await http('DELETE', path, { endpoint: sub.endpoint })).status).toBe(200);
  expect(count('push_subscriptions')).toBe(0);
});

test('сообщение и подписки переживают перезапуск, повтор сообщения и ответ оператора не дают новых доставок', async () => {
  expect(push.request('POST', sub).status).toBe(200);
  expect(push.request('POST', sub).status).toBe(200);
  const session = await http('POST', '/api/chat/session', {}, {});
  const { dialogId: id } = await session.json();
  const client = { cookie: session.headers.get('set-cookie').split(';')[0] };
  const msg = { text: 'Вымышленный вопрос', submissionId: randomUUID() };
  for (let i = 0; i < 2; i++) expect((await http('POST', '/api/chat/dialogs/' + id, msg, client)).status).toBe(200);
  expect((await http('POST', '/operator/api/dialogs/' + id, { ...msg, submissionId: randomUUID() })).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(0);
  expect(count('push_outbox')).toBe(1);
  push.close();
  await startPush();
  await Promise.all([push.drain(), push.drain()]);
  expect(send).toHaveBeenCalledTimes(1);
  const [endpoint, request] = send.mock.calls[0];
  expect(endpoint).toBe(sub.endpoint);
  expect(request.redirect).toBe('manual');
  expect(request.headers.Authorization).toMatch(/^vapid /);
  expect(request.headers['Content-Encoding']).toBe('aes128gcm');
  const payload = ece.decrypt(request.body, { version: 'aes128gcm', privateKey: device, authSecret: sub.keys.auth });
  expect(JSON.parse(payload.toString())).toEqual({ dialogId: id });
  expect(count('push_outbox')).toBe(0);
});

test('проверяет HTTPS, домен службы, ключи эллиптической кривой, срок и число устройств', () => {
  for (const endpoint of ['https://example.org/a', 'http://web.push.apple.com/a', 'https://127.0.0.1/a',
    'https://web.push.apple.com.example.org/a', 'https://a@web.push.apple.com/a', 'https://web.push.apple.com:444/a',
    'https://fcm.googleapis.com/a#b', 'https://web.push.apple.com/']) {
    expect(push.request('POST', { ...sub, endpoint }).status).toBe(400);
  }
  expect(push.request('POST', { ...sub, expirationTime: now }).status).toBe(400);
  expect(push.request('POST', { ...sub, keys: { ...sub.keys, p256dh: Buffer.alloc(65, 4).toString('base64url') } }).status).toBe(400);
  expect(push.request('POST', { ...sub, keys: { ...sub.keys, auth: 'abc' } }).status).toBe(400);
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a',
    'https://wns2-by3p.notify.windows.com/?token=test']) {
    expect(push.request('POST', { ...sub, endpoint }).status).toBe(200);
    expect(push.request('DELETE', { endpoint }).status).toBe(200);
  }
  for (let i = 0; i < 32; i++) expect(push.request('POST', { ...sub, endpoint: sub.endpoint + i }).status).toBe(200);
  expect(push.request('POST', sub).status).toBe(429);
});

test('учитывает Retry-After после перезапуска, отписывает исчезнувшие устройства и не следует перенаправлениям', async () => {
  push.request('POST', sub);
  const id = dialog();
  insert(id);
  send.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '120' } }));
  await push.drain();
  push.close();
  await startPush();
  now += 60_000;
  await push.drain();
  expect(send).toHaveBeenCalledTimes(1);
  now += 60_000;
  send.mockResolvedValueOnce(new Response(null, { status: 410 }));
  await push.drain();
  expect(send.mock.calls[0][1].headers.Topic).toEqual(send.mock.calls[1][1].headers.Topic);
  expect(count('push_outbox')).toBe(0);
  expect(count('push_subscriptions')).toBe(0);
  push.request('POST', sub);
  insert(id);
  send.mockResolvedValueOnce(new Response(null, { status: 307, headers: { Location: 'https://example.org' } }));
  await push.drain();
  expect(send).toHaveBeenCalledTimes(3);
  expect(count('push_outbox')).toBe(0);
});

test('ограничивает очередь, откатывает её с сообщением и очищает просроченные устройства и доставки', async () => {
  push.request('POST', { ...sub, expirationTime: now + 120_000 });
  const id = dialog();
  db.exec('BEGIN');
  insert(id);
  db.exec('ROLLBACK');
  expect(count('push_outbox')).toBe(0);
  db.exec('BEGIN');
  for (let i = 0; i < 2050; i++) insert(id);
  db.exec('COMMIT');
  expect(count('push_outbox')).toBe(2048);
  now += 120_000;
  await push.drain();
  expect(send).toHaveBeenCalledTimes(0);
  expect(count('push_outbox')).toBe(0);
  expect(count('push_subscriptions')).toBe(0);
});

test('без VAPID чат принимает сообщения, кабинет получает статус отключённых уведомлений', async () => {
  push.close();
  env = {};
  await startPush();
  expect(push.request('GET').data).toEqual({ publicKey: null });
  expect(push.request('POST', sub).status).toBe(503);
  insert(dialog());
  expect(count('messages')).toBe(1);
  expect(count('push_outbox')).toBe(0);
});
