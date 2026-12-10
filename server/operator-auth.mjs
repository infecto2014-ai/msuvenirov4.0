import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { rateAddress, readJson, respond } from './chat.mjs';

const cookieName = '__Secure-workshop_operator';
const lifetime = 30 * 24 * 3600;
const cooldown = 15 * 60_000;
const digest = value => createHash('sha256').update(value).digest();
const cookie = (value, seconds) =>
  `${cookieName}=${value}; Path=/operator; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;

export async function createOperatorAuth(env, databasePath, removePush) {
  if (!env.CREDENTIALS_DIRECTORY || !isAbsolute(env.CREDENTIALS_DIRECTORY)) throw new Error('Проверьте credential для кабинета.');
  const password = (await readFile(join(env.CREDENTIALS_DIRECTORY, 'operator-password'), 'utf8')).replace(/\r?\n$/, '');
  if (!password || password.length > 1024 || /[\r\n\0]/.test(password)) throw new Error('Проверьте credential для кабинета.');
  const expected = digest(password);
  const scope = createHmac('sha256', env.CHAT_ADMIN_SECRET).update(env.CHAT_ORIGIN).update('\0').update(expected).digest('hex');
  const db = new DatabaseSync(databasePath);
  try {
    db.exec(`PRAGMA busy_timeout=1000;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS operator_sessions (tokenHash BLOB PRIMARY KEY, expiresAt INTEGER NOT NULL, scope TEXT NOT NULL)`);
    db.prepare('DELETE FROM operator_sessions WHERE scope <> ? OR expiresAt <= ?').run(scope, Date.now());
  } catch (error) {
    db.close();
    throw error;
  }
  const lookup = db.prepare('SELECT 1 FROM operator_sessions WHERE tokenHash=? AND scope=? AND expiresAt>?');
  const revoke = db.prepare('DELETE FROM operator_sessions WHERE tokenHash=?');
  const insert = db.prepare('INSERT INTO operator_sessions(tokenHash, expiresAt, scope) VALUES(?,?,?)');
  const attempts = new Map();

  function tokenHash(request) {
    const candidate = (request.headers.cookie || '').split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    return candidate && /^[A-Za-z0-9_-]{43}$/.test(candidate) ? digest(candidate) : null;
  }

  async function handle(request, response, next) {
    // The loopback listener grants authority only after checking the session itself.
    delete request.headers['x-workshop-operator'];
    if (!request.url.startsWith('/operator/api/')) return next(request, response);
    const deny = status => respond(response, status, { ok: false });
    try {
      const origin = request.headers.origin;
      const site = request.headers['sec-fetch-site'];
      if ((site && site !== 'same-origin') || (origin && origin !== env.CHAT_ORIGIN) ||
          (!['GET', 'HEAD'].includes(request.method) && origin !== env.CHAT_ORIGIN)) return deny(403);

      if (request.url === '/operator/api/login') {
        if (request.method !== 'POST') return deny(405);
        const { username, password: supplied } = await readJson(request, 8192);
        const now = Date.now();
        const address = rateAddress(request);
        for (const [ip, record] of attempts) if (now >= record.until) attempts.delete(ip);
        const record = attempts.get(address) || { count: 0, until: now + cooldown };
        if (record.count >= 8 || attempts.size >= 2048 && !attempts.has(address)) {
          return respond(response, 429, { ok: false }, { 'Retry-After': String(Math.ceil((record.until - now) / 1000)) });
        }
        if (typeof supplied !== 'string' || !timingSafeEqual(expected, digest(supplied)) || username !== 'pavel') {
          record.count++;
          attempts.set(address, record);
          return deny(401);
        }
        attempts.delete(address);
        const token = randomBytes(32).toString('base64url');
        db.prepare('DELETE FROM operator_sessions WHERE expiresAt <= ?').run(now);
        const old = tokenHash(request);
        if (old) revoke.run(old);
        insert.run(digest(token), now + lifetime * 1000, scope);
        return respond(response, 200, { ok: true }, { 'Set-Cookie': cookie(token, lifetime) });
      }
      const hash = tokenHash(request);
      if (request.url === '/operator/api/logout') {
        if (request.method !== 'POST') return deny(405);
        if (hash && lookup.get(hash, scope, Date.now()) && (Number(request.headers['content-length']) > 0 || request.headers['transfer-encoding'])) {
          const { endpoint } = await readJson(request, 4096);
          if (endpoint) removePush(endpoint);
        }
        if (hash) revoke.run(hash);
        return respond(response, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
      }
      if (!hash || !lookup.get(hash, scope, Date.now())) return deny(401);
      request.headers['x-workshop-operator'] = env.CHAT_ADMIN_SECRET;
      return next(request, response);
    } catch (error) {
      return deny(error.status || 500);
    }
  }
  return { handle, close: () => db.close() };
}
