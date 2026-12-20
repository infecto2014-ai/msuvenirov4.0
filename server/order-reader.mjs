import { createHash, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const route = /^\/internal\/orders(?:\/([a-f0-9-]{36})(?:\/files\/([1-9]|10))?|\?version=([a-f0-9]{64})|\/(recent))?$/;
const missing = error => ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code);

// Only the intake process can read the original storage. Never use a client filename as a path.
async function regular(path, maxSize) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxSize) return null;
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  const actual = await file.stat();
  if (actual.ino === stat.ino && actual.dev === stat.dev && actual.size === stat.size) return file;
  await file.close();
  return null;
}

export function orderReader({ dir, expiresIn, recordDir, key, respond }) {
  const expected = /^[0-9a-f]{64}$/.test(key) ? Buffer.from('Bearer ' + key) : null;

  async function entries(id, recent) {
    const records = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const match = entry.isDirectory() && recordDir.exec(entry.name);
      if (!match || (id && match[3] !== id)) continue;
      const at = Number(match[1]);
      const until = Math.min(Number(match[2]), at + expiresIn);
      if (until <= Date.now() || (recent && at < Date.now() - 3600000)) continue;
      const path = join(dir, entry.name);
      // The rename precedes mail delivery. A rejected or unfinished submission has no receipt.
      const sent = await lstat(join(path, '.sent')).catch(error => {
        if (!missing(error)) throw error;
      });
      if (sent?.isFile() && sent.nlink === 1 && sent.size === 64) records.push({ path, id: match[3], at, until });
    }
    return records.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  }

  async function read(entry) {
    const file = await regular(join(entry.path, 'order.json'), 1024 * 1024);
    if (!file) return;
    try {
      const record = JSON.parse(await file.readFile('utf8'));
      if (record.id === entry.id && record.consent?.confirmed && Array.isArray(record.attachments)
        && Array.isArray(record.estimate) && entry.until > Date.now()) return record;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    } finally { await file.close(); }
  }

  return async (request, response) => {
    const deny = (status = 404) => respond(response, status, { ok: false });
    const auth = Buffer.from(request.headers.authorization || '');
    const match = route.exec(request.url);
    if (!match || request.method !== 'GET' || !expected || auth.length !== expected.length ||
        !timingSafeEqual(auth, expected)) return deny();
    const [, id, index, version, recent] = match;
    try {
      const records = await entries(id, recent);
      if (recent) return respond(response, 200, { events: records.map(({ id, at }) => ({ id, at })) });
      if (!id) {
        const hash = createHash('sha256').update(records.map(entry => entry.id).join()).digest('hex');
        if (hash === version) return respond(response, 200, { version });
        const orders = [];
        for (const entry of records) {
          const order = await read(entry).catch(error => { if (!missing(error)) throw error; });
          if (!order) continue;
          const { id, contact, comment, estimate, attachments } = order;
          orders.push({ id, at: entry.at, contact, title: estimate[0]?.title || comment.slice(0, 100),
            files: attachments.length, items: estimate.length });
        }
        return respond(response, 200, { orders, version: hash });
      }
      const entry = records[0];
      const order = entry && await read(entry);
      if (!order) return deny();
      const { contact, contactMethod, comment, estimate, estimateTotal, attachments } = order;
      if (!index) return respond(response, 200, { id, at: entry.at, contact, contactMethod, comment, estimate,
        estimateTotal, attachments: attachments.map(({ name, size }) => ({ name, size })) });

      const item = attachments[Number(index) - 1];
      if (!item || !/^attachment-(?:[1-9]|10)\.[a-z0-9]{2,5}$/.test(item.storedAs) ||
          !item.storedAs.startsWith('attachment-' + index + '.')) return deny();
      const file = await regular(join(entry.path, item.storedAs), 20 * 1024 * 1024);
      if (!file) return deny();
      try {
        if ((await file.stat()).size !== item.size || entry.until <= Date.now()) return deny();
        const name = item.name.replace(/[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]/g, '_');
        const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream', 'Content-Length': item.size,
          'Content-Disposition': 'attachment; filename="' + item.storedAs + '"; filename*=UTF-8\'\'' + encoded,
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        });
        await pipeline(file.createReadStream(), response);
      } finally { await file.close(); }
    } catch (error) {
      if (response.headersSent) response.destroy();
      else deny(missing(error) ? 404 : 503);
    }
  };
}
