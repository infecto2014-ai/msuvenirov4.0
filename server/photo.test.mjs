import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createChat } from './chat.mjs';

const sharp = createRequire(import.meta.url)('./photo-runtime/node_modules/sharp');

const origin = 'https://workshop.example';
const adminSecret = randomBytes(32).toString('hex');
const operator = { 'x-workshop-operator': adminSecret };
let now, directory, databasePath, chat, server, base;

beforeEach(async () => {
  now = Date.now();
  directory = await mkdtemp(join(tmpdir(), 'workshop-photo-'));
  databasePath = join(directory, 'chat.sqlite');
  chat = await createChat({ mode: 'inbox', origin, adminSecret, databasePath, now: () => now });
  server = createServer(chat.handle).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  chat.close();
  await rm(directory, { recursive: true, force: true });
});

async function session() {
  const response = await fetch(base + '/api/chat/session', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}',
  });
  const { dialogId } = await response.json();
  return { cookie: response.headers.get('set-cookie').split(';')[0],
    client: base + '/api/chat/dialogs/' + dialogId, operator: base + '/operator/api/dialogs/' + dialogId };
}
function upload(a, bytes, type = 'image/jpeg', submissionId = randomUUID()) {
  return fetch(a.client + '/photo', { method: 'POST',
    headers: { origin, cookie: a.cookie, 'content-type': type, 'x-submission-id': submissionId }, body: bytes });
}
const get = (url, headers) => fetch(url, { headers });
const raster = () => sharp({ create: { width: 1800, height: 900, channels: 3, background: '#34a' } });
const sendText = (a, submissionId, text) => fetch(a.client, { method: 'POST',
  headers: { origin, cookie: a.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ text, submissionId }) });

test('автоповорот, удаление метаданных, сжатие и закрытая выдача обеим сторонам', async () => {
  const a = await session(), b = await session();
  const bytes = await raster().withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const key = randomUUID();
  for (const result of await Promise.all([upload(a, bytes, 'image/jpeg', key), upload(a, bytes, 'image/jpeg', key)])) {
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ status: 'accepted' });
  }
  expect((await upload(a, bytes, 'image/jpeg', key)).status).toBe(200);
  expect((await upload(a, await raster().png().toBuffer(), 'image/png', key)).status).toBe(409);
  expect((await sendText(a, key, 'Фото')).status).toBe(409);
  for (const [url, headers] of [[a.client, { cookie: a.cookie }], [a.operator, operator]]) {
    const { messages } = await (await get(url, headers)).json();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ role: 'client', photo: true, text: 'Фото', status: 'accepted' });
    const path = '/photos/' + messages[0].id;
    const photo = await get(url + path, headers);
    expect(photo.status).toBe(200);
    expect(photo.headers.get('content-type')).toBe('image/jpeg');
    expect(photo.headers.get('cache-control')).toContain('no-store');
    const stored = await sharp(Buffer.from(await photo.arrayBuffer())).metadata();
    expect(stored.exif).toBeUndefined();
    expect(stored.orientation).toBeUndefined();
    expect(stored.height).toBeLessThan(1800);
    expect(stored.height).toBe(stored.width * 2);
    expect((await get(a.client + path, { cookie: b.cookie })).status).toBe(404);
    expect((await get(b.client + path, { cookie: b.cookie })).status).toBe(404);
    expect((await get(b.operator + path, operator)).status).toBe(404);
    expect((await get(a.operator + path, {})).status).toBe(403);
  }
  now += 86_400_000;
  expect((await get(a.operator + '/photos/1', operator)).status).toBe(404);
  const db = new DatabaseSync(databasePath);
  try { expect(db.prepare('SELECT COUNT(*) AS n FROM chat_photos').get().n).toBe(0); }
  finally { db.close(); }
});

test('JPEG, PNG и WebP, проверка содержимого и лимитов, текст с номером телефона', async () => {
  const a = await session();
  expect((await upload(a, Buffer.from('not a photo'))).status).toBe(400);
  const png = await raster().png().toBuffer();
  expect((await upload(a, png, 'image/jpeg')).status).toBe(400);
  expect((await upload(a, png, 'image/gif')).status).toBe(415);
  expect((await upload(a, png, 'image/png', 'invalid')).status).toBe(400);
  const oversized = request(a.client + '/photo', { method: 'POST', headers: {
    origin, cookie: a.cookie, 'content-type': 'image/png', 'content-length': 8 * 1024 * 1024 + 1, 'x-submission-id': randomUUID(),
  } });
  const received = once(oversized, 'response');
  oversized.flushHeaders();
  const [rejected] = await received;
  expect(rejected.statusCode).toBe(413);
  rejected.resume();
  oversized.end();
  const key = randomUUID();
  expect((await sendText(a, key, '+7 (000) 000-00-00')).status).toBe(200);
  expect((await upload(a, png, 'image/png', key)).status).toBe(409);
  expect((await upload(a, png, 'image/png')).status).toBe(200);
  const webp = await raster().webp().toBuffer();
  expect((await upload(a, webp, 'image/webp')).status).toBe(200);
});

test('отклоняет чужую загрузку, битый файл и изображение сверх лимита пикселей', async () => {
  now = Date.parse('2026-12-14T09:00:00+02:00');
  const a = await session(), b = await session();
  const png = await raster().png().toBuffer();
  expect((await upload({ ...a, cookie: b.cookie }, png, 'image/png')).status).toBe(404);
  expect((await upload(a, png.subarray(0, Math.floor(png.length / 2)), 'image/png')).status).toBe(400);
  const large = await sharp({ create: { width: 6000, height: 4001, channels: 3, background: '#fff' } }).png().toBuffer();
  expect((await upload(a, large, 'image/png')).status).toBe(400);
  expect(await (await get(a.client, { cookie: a.cookie })).json()).toEqual({ messages: [], online: false, typing: false });
});

test('действует лимит числа фото одного диалога за срок хранения', async () => {
  const a = await session();
  const png = await raster().png().toBuffer();
  for (let i = 0; i < 12; i++) {
    now += 60_001;
    expect((await upload(a, png, 'image/png')).status).toBe(200);
  }
  now += 60_001;
  expect((await upload(a, png, 'image/png')).status).toBe(429);
});
