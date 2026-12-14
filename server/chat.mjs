import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { open } from 'node:fs/promises';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { createPhotos, photoSchema, PhotoError } from './photo.mjs';

const day = 24 * 3600_000;
const minute = 60_000;
const deliveryTimeout = 12_000;
const kaliningradHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Kaliningrad', hour: '2-digit', hourCycle: 'h23',
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sessionCookie = 'workshop_chat';
const hash = (value) => createHash('sha256').update(value).digest();
const positiveId = (value) => Number.isSafeInteger(value) && value > 0;
const validText = (text) => typeof text === 'string' && text.trim().length > 0 && text.length <= 1500;

export function rateAddress(request) {
  const peer = request.socket.remoteAddress ?? '';
  const ipv4 = peer.replace(/^::ffff:/i, '');
  const loopback = peer === '::1' || (isIP(ipv4) === 4 && ipv4.startsWith('127.'));
  const forwarded = request.headers['x-real-ip'];
  return loopback && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : peer;
}

class ChatError extends Error {
  constructor(status) { super(); this.status = status; }
}

export function respond(response, status, data, headers) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...(status >= 400 && { Connection: 'close' }),
    ...(status === 429 && { 'Retry-After': '60' }), ...headers,
  });
  response.end(JSON.stringify(data));
}

export async function readJson(request, maxBytes) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) throw new ChatError(415);
  if (+request.headers['content-length'] > maxBytes) throw new ChatError(413);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new ChatError(413);
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* Invalid JSON or UTF-8. */ }
  throw new ChatError(400);
}

function statusOf(message) {
  return message.retryToken ? { status: message.status, retryToken: message.retryToken } : { status: message.status };
}

export async function createChat({ mode = 'telegram', adminSecret, origin, databasePath, transport, operatorChatId, operatorUserId, botId, webhookSecret, push, now = Date.now }) {
  const site = new URL(origin);
  const secure = site.protocol === 'https:';
  if (site.origin !== origin || (!secure && (site.protocol !== 'http:' || site.hostname !== '127.0.0.1'))) {
    throw new Error('Для чата нужен точный origin сайта.');
  }
  const chatId = Number(operatorChatId), userId = Number(operatorUserId), senderId = Number(botId);
  const inbox = mode === 'inbox';
  if (inbox) {
    if (typeof adminSecret !== 'string' || !/^[\x21-\x7e]{32,256}$/.test(adminSecret)) {
      throw new Error('Проверьте серверный ключ оператора.');
    }
  } else if (mode !== 'telegram' || ![chatId, userId, senderId].every(positiveId) || typeof webhookSecret !== 'string' ||
      !/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret) || typeof transport?.sendMessage !== 'function') {
    throw new Error('Проверьте серверные настройки чата.');
  }
  if (!isAbsolute(databasePath)) throw new Error('Нужен абсолютный путь к закрытой базе чата.');
  const file = await open(databasePath, 'a', 0o600);
  await file.close();
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(databasePath);
  const expectedSecret = hash(inbox ? adminSecret : webhookSecret);
  const sessionRates = new Map();
  // Only a visible, authenticated operator workspace polls the list every four seconds.
  let operatorActiveUntil = 0;
  const typingUntil = new Map();
  const clientTyping = new Map();
  const isTyping = id => (clientTyping.get(id) ?? 0) > now();
  function presence(id) {
    if (!inbox) return {};
    const at = now();
    return {
      online: Number(kaliningradHour.format(at)) >= 10,
      typing: operatorActiveUntil > at && typingUntil.get(id) > at,
    };
  }

  let activeDeliveries = 0;
  let closed = false;
  const schema = `
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    PRAGMA secure_delete = ON;
    PRAGMA journal_mode = DELETE;
    CREATE TABLE IF NOT EXISTS dialogs (
      id TEXT PRIMARY KEY, sessionHash TEXT NOT NULL UNIQUE, expiresAt INTEGER NOT NULL,
      windowStart INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS dialog_expiry ON dialogs(expiresAt);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, dialogId TEXT NOT NULL REFERENCES dialogs(id) ON DELETE CASCADE,
      role TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL,
      submissionId TEXT, retryToken TEXT, startedAt INTEGER, chatId INTEGER, messageId INTEGER, updateId INTEGER UNIQUE,
      UNIQUE(dialogId, submissionId), UNIQUE(chatId, messageId)
    );
    CREATE TABLE IF NOT EXISTS chat_receipts (
      messageId INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      receivedAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS resolved_dialogs (
      dialogId TEXT PRIMARY KEY REFERENCES dialogs(id) ON DELETE CASCADE,
      lastId INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS message_history ON messages(dialogId, id);
    CREATE INDEX IF NOT EXISTS message_pending ON messages(startedAt) WHERE status = 'sending';
  `;

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function prune() {
    const at = now();
    db.prepare('DELETE FROM dialogs WHERE expiresAt <= ?').run(at);
    // A worker may have died after Telegram accepted the question. Never reclaim a send for replay.
    db.prepare("UPDATE messages SET status = 'unknown' WHERE status = 'sending' AND startedAt <= ?").run(at - deliveryTimeout);
    for (const [id, until] of clientTyping) if (until <= at) clientTyping.delete(id);
    for (const [id, until] of typingUntil) if (until <= at) typingUntil.delete(id);
    for (const [key, rate] of sessionRates) if (rate.until <= at) sessionRates.delete(key);
  }
  try {
    db.exec(schema);
    // Older databases and Telegram installations also use the shared history queries.
    db.exec(photoSchema);
    prune();
  } catch (error) {
    db.close();
    throw error;
  }
  const timer = setInterval(() => {
    try { prune(); } catch { console.error('Не удалось очистить истёкшие записи чата.'); }
  }, minute);
  timer.unref();

  const photos = inbox && createPhotos({ db, now, transaction, requireDialog, reserve });

  function getDialog(request) {
    const cookie = (request.headers.cookie ?? '').split(';').map(part => part.trim())
      .find(part => part.startsWith(sessionCookie + '='));
    const token = cookie?.slice(sessionCookie.length + 1);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
    return db.prepare('SELECT id, expiresAt FROM dialogs WHERE sessionHash = ? AND expiresAt > ?')
      .get(hash(token).toString('hex'), now());
  }

  // Acknowledge only incoming messages rendered by the other side. Repeated polls,
  // retries and additional devices must preserve the earliest receipt.
  function acknowledge(id, role, body) {
    const { lastId } = body;
    if (!Number.isSafeInteger(lastId) || lastId < 1 || Object.keys(body).length !== 1) throw new ChatError(400);
    return transaction(() => {
      requireDialog(id);
      const last = db.prepare(`SELECT id FROM messages WHERE dialogId = ? AND id = ?
        AND role = ? AND status = 'accepted'`).get(id, lastId, role);
      if (!last) throw new ChatError(404);
      db.prepare(`INSERT OR IGNORE INTO chat_receipts(messageId, receivedAt)
        SELECT id, MAX(?, COALESCE(startedAt, 0)) FROM messages
        WHERE dialogId = ? AND id <= ? AND role = ? AND status = 'accepted'`).run(now(), id, lastId, role);
      return db.prepare('SELECT receivedAt FROM chat_receipts WHERE messageId = ?').get(lastId);
    });
  }

  function visitorHistory(dialogId) {
    const rows = db.prepare(`SELECT m.id, m.role, m.text, m.status, m.submissionId, m.retryToken, m.startedAt AS sentAt, r.receivedAt, p.messageId AS photo
      FROM messages m LEFT JOIN chat_receipts r ON r.messageId = m.id LEFT JOIN chat_photos p ON p.messageId = m.id WHERE m.dialogId = ? ORDER BY m.id`)
      .all(dialogId);
    return rows.map(({ id, role, text, submissionId, photo, sentAt, receivedAt, ...state }) =>
      ({ id, role, text, ...statusOf(state), ...(inbox && { sentAt, receivedAt }), ...(photo && { photo: true }), ...(role === 'client' && submissionId && { submissionId }) }));
  }

  function session(request, response) {
    const existing = getDialog(request);
    const withHistory = request.headers['x-chat-history'] === '1';
    if (existing) return respond(response, 200, { dialogId: existing.id, expiresAt: existing.expiresAt,
      ...(withHistory && { messages: visitorHistory(existing.id), ...presence(existing.id) }) });
    const at = now();
    const address = rateAddress(request);
    const rate = sessionRates.get(address) ?? { count: 0, until: at + minute };
    if (rate.count >= 12 || (!sessionRates.has(address) && sessionRates.size >= 10_000)) throw new ChatError(429);
    rate.count++;
    sessionRates.set(address, rate);
    const token = randomBytes(32).toString('hex');
    const dialogId = randomUUID(), expiresAt = at + day;
    db.prepare('INSERT INTO dialogs (id, sessionHash, expiresAt) VALUES (?, ?, ?)')
      .run(dialogId, hash(token).toString('hex'), expiresAt);
    respond(response, 200, { dialogId, expiresAt, ...(withHistory && { messages: [], ...presence(dialogId) }) }, {
      'Set-Cookie': `${sessionCookie}=${token}; Path=/api/chat; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`,
    });
  }

  function reserve(dialogId, body) {
    const at = now();
    const dialog = db.prepare('SELECT windowStart, attempts FROM dialogs WHERE id = ? AND expiresAt > ?').get(dialogId, at);
    if (!dialog) throw new ChatError(404);
    const { text, submissionId, retry, retryToken } = body;
    if (!validText(text) || typeof submissionId !== 'string' || !uuid.test(submissionId) ||
        (retry !== undefined && typeof retry !== 'boolean') ||
        Object.keys(body).some(key => !['text', 'submissionId', 'retry', 'retryToken'].includes(key))) throw new ChatError(400);
    const previous = db.prepare(`SELECT m.id, m.text, m.status, m.retryToken, m.startedAt, p.messageId AS photo
      FROM messages m LEFT JOIN chat_photos p ON p.messageId = m.id WHERE m.dialogId = ? AND m.submissionId = ?`)
      .get(dialogId, submissionId);
    if (previous) {
      if (previous.photo || previous.text !== text) throw new ChatError(409);
      if (previous.status !== 'failed' || !retry || retryToken !== previous.retryToken) return { result: { ...statusOf(previous), ...(inbox && { sentAt: previous.startedAt }) } };
    } else if (retry) {
      throw new ChatError(409);
    }
    // Keep order intake responsive if several Telegram requests are waiting for a receipt.
    if (!inbox && activeDeliveries >= 4) throw new ChatError(503);
    const newWindow = at - dialog.windowStart >= minute;
    if (!newWindow && dialog.attempts >= 6) throw new ChatError(429);
    db.prepare('UPDATE dialogs SET windowStart = ?, attempts = ? WHERE id = ?')
      .run(newWindow ? at : dialog.windowStart, newWindow ? 1 : dialog.attempts + 1, dialogId);
    if (inbox) {
      if (previous) {
        db.prepare("UPDATE messages SET status = 'accepted', retryToken = NULL, chatId = NULL, startedAt = ? WHERE id = ?")
          .run(at, previous.id);
      } else {
        db.prepare(`INSERT INTO messages (dialogId, role, text, status, submissionId, startedAt)
          VALUES (?, 'client', ?, 'accepted', ?, ?)`).run(dialogId, text, submissionId, at);
      }
      clientTyping.delete(dialogId);
      return { result: { status: 'accepted', sentAt: at } };
    }
    if (previous) {
      db.prepare("UPDATE messages SET status = 'sending', retryToken = NULL, chatId = ?, startedAt = ? WHERE id = ?")
        .run(chatId, at, previous.id);
    } else {
      db.prepare(`INSERT INTO messages (dialogId, role, text, status, submissionId, startedAt, chatId)
        VALUES (?, 'client', ?, 'sending', ?, ?, ?)`).run(dialogId, text, submissionId, at, chatId);
    }
    return {};
  }

  async function send(dialogId, body) {
    const { result } = transaction(() => reserve(dialogId, body));
    if (result) return result;
    let delivery, timeout;
    activeDeliveries++;
    try {
      const expired = new Promise((resolve) => { timeout = setTimeout(resolve, deliveryTimeout); });
      delivery = await Promise.race([expired, transport.sendMessage({
        chat_id: chatId, text: `Диалог ${dialogId.slice(0, 8)}\n${body.text}`,
      })]);
    } catch { /* The remote side may already have received the message. */ }
    finally { clearTimeout(timeout); activeDeliveries--; }
    const message = delivery?.result;
    const confirmed = delivery?.ok === true && message?.chat?.type === 'private' &&
      message.chat.id === chatId && positiveId(message.message_id);
    const rejected = delivery?.ok === false && Number.isInteger(delivery.error_code) &&
      delivery.error_code >= 400 && delivery.error_code < 500;
    const status = confirmed ? 'accepted' : rejected ? 'failed' : 'unknown';
    const retryToken = rejected ? randomUUID() : null;
    // The pair and accepted status are committed together in one statement.
    const saved = db.prepare(`UPDATE messages SET status = ?, retryToken = ?, chatId = ?, messageId = ?
      WHERE dialogId = ? AND submissionId = ? AND EXISTS (SELECT 1 FROM dialogs WHERE id = ? AND expiresAt > ?)`)
      .run(status, retryToken, confirmed ? chatId : null, confirmed ? message.message_id : null,
        dialogId, body.submissionId, dialogId, now());
    if (!saved.changes) throw new ChatError(404);
    return statusOf({ status, retryToken });
  }

  function receive({ update_id: updateId, message }) {
    const reply = message?.reply_to_message;
    if (!positiveId(updateId) || message?.chat?.type !== 'private' || message.chat.id !== chatId ||
        message.from?.is_bot !== false || message.from.id !== userId || !validText(message.text) ||
        reply?.chat?.type !== 'private' || reply.chat.id !== chatId || reply.from?.is_bot !== true ||
        reply.from.id !== senderId || !positiveId(reply.message_id)) return;
    transaction(() => {
      if (db.prepare('SELECT id FROM messages WHERE updateId = ?').get(updateId)) return;
      const at = now();
      const inserted = db.prepare(`INSERT INTO messages (dialogId, role, text, status, updateId)
        SELECT m.dialogId, 'operator', ?, 'accepted', ? FROM messages m JOIN dialogs d ON d.id = m.dialogId
        WHERE m.chatId = ? AND m.messageId = ? AND m.status = 'accepted' AND d.expiresAt > ?`)
        .run(message.text, updateId, chatId, reply.message_id, at);
      if (inserted.changes) return;
      // Telegram can deliver a quick reply while the sendMessage receipt is still in flight.
      // Only ask Telegram to replay the webhook. A confirmed exact pair is always required to route it.
      const pending = db.prepare(`SELECT 1 FROM messages m JOIN dialogs d ON d.id = m.dialogId
        WHERE m.chatId = ? AND m.status = 'sending' AND m.startedAt > ? AND d.expiresAt > ? LIMIT 1`)
        .get(chatId, at - deliveryTimeout, at);
      if (pending) throw new ChatError(503);
    });
  }

  function listDialogs() {
    const rows = db.prepare(`SELECT d.id, m.text AS lastText, m.role, m.id AS lastId, r.lastId AS resolvedAt FROM dialogs d
      LEFT JOIN resolved_dialogs r ON r.dialogId = d.id
      LEFT JOIN messages m ON m.id = (SELECT id FROM messages WHERE dialogId = d.id AND status = 'accepted' ORDER BY id DESC LIMIT 1)
      WHERE d.expiresAt > ? AND (m.id IS NOT NULL OR d.id IN (SELECT value FROM json_each(?)))
      ORDER BY m.id IS NULL DESC, m.id DESC`).all(now(), JSON.stringify([...clientTyping.keys()].filter(isTyping)));
    return rows.map(({ id, lastText, role, lastId, resolvedAt }) => ({
      id, label: 'Диалог ' + id.slice(0, 8), lastText: lastText ?? '', lastId, typing: isTyping(id),
      resolved: lastId !== null && resolvedAt === lastId, needsReply: role === 'client' && resolvedAt !== lastId,
    }));
  }

  function setResolved(id, { lastId, resolved }) {
    if (!Number.isSafeInteger(lastId) || typeof resolved !== 'boolean') throw new ChatError(400);
    transaction(() => {
      requireDialog(id);
      // A new message reopens the thread, even if a stale tab tries to mark it done.
      const last = db.prepare("SELECT id FROM messages WHERE dialogId = ? AND status = 'accepted' ORDER BY id DESC LIMIT 1").get(id);
      if (last?.id !== lastId) throw new ChatError(409);
      if (resolved) db.prepare('INSERT OR REPLACE INTO resolved_dialogs(dialogId, lastId) VALUES (?, ?)').run(id, lastId);
      else db.prepare('DELETE FROM resolved_dialogs WHERE dialogId = ?').run(id);
    });
  }

  function requireDialog(id) {
    if (!db.prepare('SELECT 1 FROM dialogs WHERE id = ? AND expiresAt > ?').get(id, now())) throw new ChatError(404);
  }

  function reply(id, body) {
    const { text, submissionId } = body;
    if (!validText(text) || typeof submissionId !== 'string' || !uuid.test(submissionId) ||
        Object.keys(body).some(key => key !== 'text' && key !== 'submissionId')) throw new ChatError(400);
    return transaction(() => {
      requireDialog(id);
      // Each side owns a separate idempotency namespace, including after a restart.
      const key = 'operator:' + submissionId;
      const existing = db.prepare('SELECT text FROM messages WHERE dialogId = ? AND submissionId = ?').get(id, key);
      if (existing && existing.text !== text) throw new ChatError(409);
      if (!existing) db.prepare(`INSERT INTO messages (dialogId, role, text, status, submissionId, startedAt)
        VALUES (?, 'operator', ?, 'accepted', ?, ?)`).run(id, text, key, now());
      return { status: 'accepted' };
    });
  }

  async function operatorRoute(request, response) {
    if (request.url === '/operator/api/push') {
      if (!['GET', 'POST', 'DELETE'].includes(request.method)) throw new ChatError(405);
      const body = request.method === 'GET' ? undefined : await readJson(request, 4096);
      const { status, data } = push ? await push.request(request.method, body)
        : { status: 503, data: { error: 'Уведомления недоступны.' } };
      return respond(response, status, data);
    }
    const photo = request.url.match(/^\/operator\/api\/dialogs\/([a-f0-9-]+)\/photos\/([1-9][0-9]{0,15})$/);
    if (photo) {
      if (request.method !== 'GET') throw new ChatError(405);
      return photos.download(photo[1], photo[2], response);
    }
    if (request.url === '/operator/api/dialogs') {
      if (request.method !== 'GET') throw new ChatError(405);
      const dialogs = listDialogs();
      operatorActiveUntil = now() + 12000;
      return respond(response, 200, { dialogs });
    }
    const action = request.url.match(/^\/operator\/api\/dialogs\/([a-f0-9-]+)\/(typing|resolve|received)$/);
    if (action && uuid.test(action[1])) {
      if (request.method !== 'POST') throw new ChatError(405);
      const [, dialogId, name] = action;
      const body = await readJson(request, 512);
      if (name === 'received') return respond(response, 200, acknowledge(dialogId, 'client', body));
      if (name === 'typing') {
        if (typeof body.typing !== 'boolean' || Object.keys(body).length !== 1) throw new ChatError(400);
        requireDialog(dialogId);
        if (body.typing) typingUntil.set(dialogId, now() + 6000);
        else typingUntil.delete(dialogId);
      } else {
        if (Object.keys(body).length !== 2) throw new ChatError(400);
        setResolved(dialogId, body);
      }
      return respond(response, 200, { ok: true });
    }
    const id = request.url.match(/^\/operator\/api\/dialogs\/([a-f0-9-]+)$/)?.[1];
    if (!id || !uuid.test(id)) throw new ChatError(404);
    if (request.method === 'POST') {
      const body = await readJson(request, 16 * 1024);
      const result = reply(id, body);
      typingUntil.delete(id);
      return respond(response, 200, result);
    }
    if (request.method !== 'GET') throw new ChatError(405);
    requireDialog(id);
    const messages = db.prepare(`SELECT m.id, m.role, m.text, m.status, m.startedAt AS sentAt, r.receivedAt, p.messageId AS photo
      FROM messages m LEFT JOIN chat_receipts r ON r.messageId = m.id LEFT JOIN chat_photos p ON p.messageId = m.id
      WHERE m.dialogId = ? AND m.status = 'accepted' ORDER BY m.id`).all(id);
    return respond(response, 200, { typing: isTyping(id), messages: messages.map(({ photo, ...message }) => ({ ...message, ...(photo && { photo: true }) })) });
  }

  async function handle(request, response) {
    try {
      const operatorRequest = request.url.startsWith('/operator/api/');
      if (operatorRequest) {
        if (!inbox) throw new ChatError(404);
        const secret = request.headers['x-workshop-operator'];
        if (typeof secret !== 'string' || !timingSafeEqual(hash(secret), expectedSecret)) throw new ChatError(403);
      }
      if (request.url === '/api/chat/webhook') {
        if (inbox) throw new ChatError(404);
        if (request.method !== 'POST') throw new ChatError(405);
        const secret = request.headers['x-telegram-bot-api-secret-token'];
        if (typeof secret !== 'string' || !timingSafeEqual(hash(secret), expectedSecret)) throw new ChatError(403);
        const update = await readJson(request, 64 * 1024);
        prune();
        receive(update);
        return respond(response, 200, { ok: true });
      }
      const siteHeader = request.headers['sec-fetch-site'];
      const originHeader = request.headers.origin;
      if ((siteHeader && siteHeader !== 'same-origin') || (originHeader && originHeader !== origin) ||
          (['POST', 'DELETE'].includes(request.method) && originHeader !== origin)) throw new ChatError(403);
      prune();
      if (operatorRequest) return await operatorRoute(request, response);
      if (request.url === '/api/chat/session') {
        if (request.method !== 'POST') throw new ChatError(405);
        if (Object.keys(await readJson(request, 1024)).length) throw new ChatError(400);
        return session(request, response);
      }
      const route = request.url.match(/^\/api\/chat\/dialogs\/([a-f0-9-]+)(?:\/(photo|replies|received|typing)|\/photos\/([1-9][0-9]{0,15}))?$/);
      const dialogId = route?.[1];
      if (!dialogId || getDialog(request)?.id !== dialogId) throw new ChatError(404);
      if (route[2] === 'typing' || route[2] === 'received') {
        if (!inbox) throw new ChatError(404);
        if (request.method !== 'POST') throw new ChatError(405);
        const body = await readJson(request, 256);
        if (route[2] === 'received') return respond(response, 200, acknowledge(dialogId, 'operator', body));
        if (typeof body.typing !== 'boolean' || Object.keys(body).length !== 1) throw new ChatError(400);
        requireDialog(dialogId);
        if (body.typing) clientTyping.set(dialogId, now() + 6000);
        else clientTyping.delete(dialogId);
        return respond(response, 200, { ok: true });
      }
      if (route[2] === 'replies') {
        if (request.method !== 'GET') throw new ChatError(405);
        const count = db.prepare("SELECT COUNT(*) AS replies FROM messages WHERE dialogId = ? AND role = 'operator'").get(dialogId);
        return respond(response, 200, count);
      }
      if (route[2] || route[3]) {
        if (!photos) throw new ChatError(404);
        if (route[3]) {
          if (request.method !== 'GET') throw new ChatError(405);
          return photos.download(dialogId, route[3], response);
        }
        if (request.method !== 'POST') throw new ChatError(405);
        const submissionId = request.headers['x-submission-id'];
        if (!uuid.test(submissionId ?? '')) throw new ChatError(400);
        await photos.upload(dialogId, submissionId, request);
        return respond(response, 200, { status: 'accepted' });
      }
      if (request.method === 'GET') return respond(response, 200, { messages: visitorHistory(dialogId), ...presence(dialogId) });
      if (request.method !== 'POST') throw new ChatError(405);
      const body = await readJson(request, 16 * 1024);
      return respond(response, 200, await send(dialogId, body));
    } catch (error) {
      return respond(response, error instanceof ChatError || error instanceof PhotoError ? error.status : 503, { error: 'Запрос чата не выполнен.' });
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    db.close();
  }
  return { handle, close };
}
