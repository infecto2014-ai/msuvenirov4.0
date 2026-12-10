import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { createConfiguredChat, createTelegramTransport, purgeExpiredChat } from './chat-telegram.mjs';

let dir;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
  vi.restoreAllMocks();
});

test('транспорт отправляет простой текст только фиксированным методом и принимает согласованный ответ', async () => {
  const token = '100:' + randomBytes(24).toString('base64url');
  const receipt = { ok: true, result: { from: { id: 100, is_bot: true }, message_id: 3, chat: { id: 101, type: 'private' } } };
  const fetchMock = vi.fn(async () => Response.json(receipt));
  const transport = createTelegramTransport(token, fetchMock);
  const input = { chat_id: 101, text: 'Тестовый текст' };
  expect(await transport.sendMessage(input)).toEqual(receipt);
  const [url, options] = fetchMock.mock.calls[0];
  const target = new URL(url);
  expect(target.origin).toBe('https://api.telegram.org');
  expect(target.pathname.endsWith('/sendMessage')).toBe(true);
  expect(options).toMatchObject({ method: 'POST', redirect: 'error' });
  expect(options.signal).toBeInstanceOf(AbortSignal);
  expect(JSON.parse(options.body)).toEqual({ ...input, link_preview_options: { is_disabled: true } });
  const rejection = { ok: false, error_code: 429 };
  fetchMock.mockResolvedValueOnce(Response.json(rejection, { status: 429 }));
  expect(await transport.sendMessage(input)).toEqual(rejection);
  for (const response of [
    Response.json(rejection, { status: 500 }), Response.json(receipt, { status: 400 }),
    new Response('Ответ сервера недоступен', { status: 502 }),
  ]) {
    fetchMock.mockResolvedValueOnce(response);
    await expect(transport.sendMessage(input)).rejects.toThrow('Подтверждение недоступно.');
  }
});

test('при выключенном режиме или ошибке конфигурации обработчик заявок продолжает работу', async () => {
  const fetchMock = vi.fn();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await createConfiguredChat({}, fetchMock)).toBeUndefined();
  expect(log).not.toHaveBeenCalled();
  const env = { WORKSHOP_CHAT_MODE: 'telegram', ORDER_ORIGIN: 'http://127.0.0.1:4321' };
  expect(await createConfiguredChat(env, fetchMock)).toBeUndefined();
  expect(log).toHaveBeenCalledTimes(1);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('закрытая база открывается без сетевого вызова и очищается отдельно от webhook и транспорта', async () => {
  dir = await mkdtemp(join(await realpath(tmpdir()), 'workshop-telegram-test-'));
  const databasePath = join(dir, 'chat.sqlite');
  const env = {
    WORKSHOP_CHAT_MODE: 'telegram', ORDER_ORIGIN: 'https://workshop.example',
    CHAT_BOT_TOKEN: '201:' + randomBytes(24).toString('base64url'),
    CHAT_OPERATOR_CHAT_ID: '101', CHAT_OPERATOR_USER_ID: '101',
    CHAT_WEBHOOK_SECRET: randomUUID(), CHAT_DATABASE_PATH: databasePath,
  };
  const fetchMock = vi.fn();
  const chat = await createConfiguredChat(env, fetchMock);
  chat.close();
  chat.close();
  const db = new DatabaseSync(databasePath);
  try {
    db.prepare('INSERT INTO dialogs (id, sessionHash, expiresAt) VALUES (?, ?, ?)')
      .run('expired-dialog', 'expired-session', Date.now() - 1);
    db.prepare("INSERT INTO messages (dialogId, role, text, status) VALUES ('expired-dialog','operator','Тест','accepted')").run();
    await purgeExpiredChat(databasePath);
    expect(db.prepare('SELECT count(*) AS n FROM messages').get().n).toBe(0);
    expect(db.prepare('SELECT count(*) AS n FROM dialogs').get().n).toBe(0);
  } finally { db.close(); }
  expect(fetchMock).not.toHaveBeenCalled();
});
