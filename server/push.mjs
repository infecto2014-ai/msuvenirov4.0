import { createECDH, createHash, ECDH } from 'node:crypto';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const day = 86_400_000;
const maxSubscriptions = 32;
const maxPending = 2048;
const maxAge = 3600_000;
const retryDelays = [15_000, 60_000, 300_000, 900_000];
const runtime = createRequire(new URL('./push-runtime/package.json', import.meta.url));

const ok = { status: 200, data: { ok: true } };
const failure = status => ({ status, data: { error: 'Запрос уведомлений не выполнен.' } });
export const unavailablePush = {
  request: method => method === 'GET' ? { status: 200, data: { publicKey: null } } : failure(503),
  close() {},
};

function validEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !/^https:\/\/[!-~]+$/.test(endpoint)) return false;
  try {
    const url = new URL(endpoint);
    if (url.href !== endpoint || url.username || url.password || url.port || endpoint.includes('#') ||
        (url.pathname === '/' && !url.search)) return false;
    return url.hostname === 'fcm.googleapis.com' || url.hostname === 'updates.push.services.mozilla.com' ||
      url.hostname.endsWith('.push.apple.com') || url.hostname.endsWith('.notify.windows.com');
  } catch { return false; }
}

function keyBytes(key, size) {
  if (typeof key !== 'string' || key.length !== Math.ceil(size * 4 / 3)) return null;
  const bytes = Buffer.from(key, 'base64url');
  return bytes.length === size && bytes.toString('base64url') === key ? bytes : null;
}

function validSubscription(body, at) {
  const { keys, expirationTime } = body;
  if (!keys || typeof keys !== 'object' || Object.keys(keys).some(k => k !== 'auth' && k !== 'p256dh') ||
      Object.keys(body).some(k => !['endpoint', 'expirationTime', 'keys'].includes(k)) ||
      (expirationTime != null && (!Number.isSafeInteger(expirationTime) || expirationTime <= at)) ||
      !keyBytes(keys.auth, 16)) return false;
  const point = keyBytes(keys.p256dh, 65);
  if (point?.[0] !== 4) return false;
  try { ECDH.convertKey(point, 'prime256v1'); return true; } catch { return false; }
}

async function configuredSender(env, fetchImpl) {
  const { CHAT_VAPID_PUBLIC: publicKey, CHAT_VAPID_PRIVATE: privateKey, CHAT_VAPID_SUBJECT: subject } = env;
  if (!publicKey && !privateKey && !subject) return null;
  const secret = keyBytes(privateKey, 32);
  if (!secret || !keyBytes(publicKey, 65) || typeof subject !== 'string' || subject.length > 512 ||
      !/^(?:mailto:[^\s@?]+@[^\s@?]+|https:\/\/[^\s]+)$/.test(subject)) throw new Error('Проверьте VAPID.');
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(secret);
  if (curve.getPublicKey().toString('base64url') !== publicKey) throw new Error('Проверьте VAPID.');
  const { generateRequestDetails } = await import(pathToFileURL(runtime.resolve('web-push')).href);
  const vapidDetails = { publicKey, privateKey, subject };
  return async (job, signal, ttl) => {
    const subscription = { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth } };
    const topic = createHash('sha256').update(job.orderId ?? (job.dialogId + ':' + job.messageId)).digest('base64url').slice(0, 32);
    const { headers, body } = generateRequestDetails(subscription, JSON.stringify(job.orderId ? { orderId: job.orderId } : { dialogId: job.dialogId }), {
      vapidDetails, TTL: ttl, urgency: 'high', topic,
    });
    const result = await fetchImpl(job.endpoint, {
      method: 'POST', headers, body, redirect: 'manual', signal,
    });
    const retryAfter = result.headers.get('retry-after');
    await result.body?.cancel();
    return { status: result.status, retryAfter };
  };
}

function createSchema(db, enabled) {
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    PRAGMA busy_timeout=1000;
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS push_subscriptions(
      id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL,
      auth TEXT NOT NULL, vapidKey TEXT NOT NULL, expiresAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_outbox(
      subscriptionId INTEGER NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
      messageId INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      nextAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(subscriptionId, messageId)
    );
    CREATE TABLE IF NOT EXISTS order_events(id TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS order_outbox(
      subscriptionId INTEGER NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
      orderId TEXT NOT NULL REFERENCES order_events(id) ON DELETE CASCADE,
      nextAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(subscriptionId, orderId)
    );
    CREATE INDEX IF NOT EXISTS order_due ON order_outbox(nextAt);
    CREATE INDEX IF NOT EXISTS push_due ON push_outbox(nextAt);
    CREATE INDEX IF NOT EXISTS push_message ON push_outbox(messageId);
    DROP TRIGGER IF EXISTS push_new_client;
    DROP TRIGGER IF EXISTS push_accepted_client;
  `);
  if (enabled) {
    // All subscriptions for a message are queued in the same commit as the message.
    // Under sustained provider outage, keep the most recent pending notifications.
    const enqueue = `
      INSERT OR IGNORE INTO push_outbox(subscriptionId,messageId,nextAt,expiresAt)
      SELECT id, NEW.id, NEW.startedAt, NEW.startedAt + ${maxAge}
      FROM push_subscriptions WHERE expiresAt > NEW.startedAt;
      DELETE FROM push_outbox WHERE rowid IN (SELECT rowid FROM push_outbox ORDER BY rowid DESC LIMIT -1 OFFSET ${maxPending});
    `;
    db.exec(`
      CREATE TRIGGER push_new_client AFTER INSERT ON messages
      WHEN NEW.role='client' AND NEW.status='accepted' BEGIN ${enqueue} END;
      CREATE TRIGGER push_accepted_client AFTER UPDATE OF status ON messages
      WHEN NEW.role='client' AND NEW.status='accepted' AND OLD.status<>'accepted' BEGIN ${enqueue} END;
    `);
  } else db.exec('DELETE FROM push_outbox');
  db.exec('COMMIT');
}

export async function createPush(databasePath, env, { fetchImpl = fetch, now = Date.now, autoStart = true } = {}) {
  let send;
  try { send = await configuredSender(env, fetchImpl); }
  catch { console.error('Уведомления отключены. Проверьте VAPID и установку зависимости web-push.'); }
  const publicKey = send ? env.CHAT_VAPID_PUBLIC : null;
  const db = new DatabaseSync(databasePath);
  const controller = new AbortController();
  let active = false;
  let timer;

  function prune(at) {
    db.prepare('DELETE FROM push_subscriptions WHERE expiresAt <= ?').run(at);
    db.prepare('DELETE FROM push_outbox WHERE expiresAt <= ?').run(at);
    db.prepare('DELETE FROM order_events WHERE expiresAt <= ?').run(at);
  }
  try {
    createSchema(db, Boolean(send));
    if (send) db.prepare('DELETE FROM push_subscriptions WHERE vapidKey <> ?').run(publicKey);
    prune(now());
  } catch (error) {
    db.close();
    throw error;
  }

  function request(method, body) {
    if (method === 'GET') return { status: 200, data: { publicKey } };
    if (!body || !validEndpoint(body.endpoint)) return failure(400);
    if (method === 'DELETE') {
      if (Object.keys(body).length !== 1) return failure(400);
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(body.endpoint);
      return ok;
    }
    if (method !== 'POST') return failure(405);
    if (!send) return failure(503);
    const at = now();
    if (!validSubscription(body, at)) return failure(400);
    prune(at);
    const old = db.prepare('SELECT id,p256dh,auth FROM push_subscriptions WHERE endpoint=?').get(body.endpoint);
    const expiresAt = Math.min(body.expirationTime ?? Infinity, at + 90 * day);
    if (old && old.p256dh === body.keys.p256dh && old.auth === body.keys.auth) {
      db.prepare('UPDATE push_subscriptions SET expiresAt=? WHERE id=?').run(expiresAt, old.id);
      return ok;
    }
    if (!old && db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n >= maxSubscriptions) return failure(429);
    db.prepare('INSERT OR REPLACE INTO push_subscriptions(endpoint,p256dh,auth,vapidKey,expiresAt) VALUES(?,?,?,?,?)')
      .run(body.endpoint, body.keys.p256dh, body.keys.auth, publicKey, expiresAt);
    return ok;
  }

  const enabledAt = Number(env.ORDER_BRIDGE_SINCE) || now();
  // Remember only opaque IDs for the retry window, even after successful delivery.
  // The first activation sets a lower bound so importing old orders never alerts the operator.
  function orders(events) {
    if (!events.length) return;
    const at = now();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const event of events) {
        if (event.at < enabledAt || event.at + maxAge <= at || event.at > at || !/^[a-f0-9-]{36}$/.test(event.id)) continue;
        const expiry = event.at + maxAge;
        if (!db.prepare('INSERT OR IGNORE INTO order_events VALUES(?,?)').run(event.id, expiry).changes) continue;
        db.prepare(`INSERT INTO order_outbox(subscriptionId,orderId,nextAt,expiresAt)
          SELECT id,?,?,? FROM push_subscriptions WHERE expiresAt > ?`).run(event.id, at, expiry, at);
      }
      db.exec(`DELETE FROM order_outbox WHERE rowid IN
        (SELECT rowid FROM order_outbox ORDER BY rowid DESC LIMIT -1 OFFSET ${maxPending})`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async function drain() {
    if (active || controller.signal.aborted) return;
    active = true;
    try {
      prune(now());
      for (let i = 0; send && i < 32; i++) {
        const at = now();
        const message = db.prepare(`SELECT q.subscriptionId,q.messageId,q.attempts,q.expiresAt,d.id AS dialogId,d.expiresAt AS dialogExpiry,
          s.endpoint,s.p256dh,s.auth FROM push_outbox q JOIN push_subscriptions s ON s.id=q.subscriptionId
          JOIN messages m ON m.id=q.messageId JOIN dialogs d ON d.id=m.dialogId
          WHERE q.nextAt <= ? AND q.expiresAt > ? AND s.expiresAt > ? AND d.expiresAt > ? ORDER BY q.nextAt,q.rowid LIMIT 1`).get(at, at, at, at);
        const order = db.prepare(`SELECT q.subscriptionId,q.orderId,q.attempts,q.expiresAt,q.expiresAt AS dialogExpiry,
          s.endpoint,s.p256dh,s.auth FROM order_outbox q JOIN push_subscriptions s ON s.id=q.subscriptionId
          WHERE q.nextAt <= ? AND q.expiresAt > ? AND s.expiresAt > ? ORDER BY q.nextAt,q.rowid LIMIT 1`).get(at, at, at);
        const job = order || message;
        if (!job) break;
        const table = order ? 'order_outbox' : 'push_outbox';
        const where = order ? 'subscriptionId=? AND orderId=?' : 'subscriptionId=? AND messageId=?';
        const key = [job.subscriptionId, job.orderId ?? job.messageId];
        // Reserve the attempt before any network I/O so restarts cannot cause an unbounded retry loop.
        db.prepare(`UPDATE ${table} SET attempts=attempts+1,nextAt=? WHERE ${where}`)
          .run(at + (retryDelays[job.attempts] ?? maxAge), ...key);
        let status = 400, retryAfter;
        if (validEndpoint(job.endpoint)) {
          try {
            const ttl = Math.min(300, Math.max(0, Math.floor((Math.min(job.expiresAt, job.dialogExpiry) - at) / 1000)));
            ({ status, retryAfter } = await send(job, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]), ttl));
          } catch { status = 503; }
        }
        if (controller.signal.aborted) return;
        if (status === 404 || status === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(job.subscriptionId);
        } else if ((status === 408 || status === 429 || status >= 500) && job.attempts < retryDelays.length) {
          if (retryAfter) {
            const until = /^\d+$/.test(retryAfter) ? at + Number(retryAfter) * 1000 : Date.parse(retryAfter);
            if (Number.isFinite(until)) db.prepare(`UPDATE ${table} SET nextAt=MAX(nextAt,?) WHERE ${where}`)
              .run(Math.min(until, job.expiresAt), ...key);
          }
        } else {
          db.prepare(`DELETE FROM ${table} WHERE ${where}`).run(...key);
        }
      }
    } finally { active = false; }
  }

  if (autoStart) {
    timer = setInterval(() => drain().catch(() => console.error('Не удалось обработать очередь уведомлений.')), send ? 2000 : 60_000);
    timer.unref();
  }
  function close() {
    if (controller.signal.aborted) return;
    controller.abort();
    clearInterval(timer);
    db.close();
  }
  return { request, drain, close, orders: send ? orders : undefined };
}
