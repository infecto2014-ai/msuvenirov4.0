import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { access, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { legalVersion } from '../src/data/legal-version.mjs';
import { fileExtension, MAX_TOTAL_MB, validateFiles } from '../src/lib/order-files.ts';

const day = 24 * 60 * 60 * 1000;
const maxBody = (MAX_TOTAL_MB * 1024 + 128) * 1024;
const rateWindow = 15 * 60 * 1000;
const contactMethods = ['phone', 'telegram', 'max', 'whatsapp', 'vk'];
const consentPurpose = 'Рассмотрение заявки и связь с заявителем';
const pendingPrefix = '.pending-';
const recordDir = /^(\d{13})-(\d{13})-([a-f\d-]{36})$/;
const project = fileURLToPath(new URL('..', import.meta.url));

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = () => new RequestError(400, 'Проверьте поля заявки и попробуйте ещё раз.');

function textField(form, field, max, required = false) {
  const values = form.getAll(field);
  const value = values[0] ?? '';
  if (values.length > 1 || typeof value !== 'string' || value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || (required && !value.trim())) throw invalid();
  return value.trim();
}

function estimateRows(value) {
  if (!value) return [];
  let rows;
  try {
    rows = JSON.parse(value);
  } catch {
    throw invalid();
  }
  if (!Array.isArray(rows) || rows.length > 100) throw invalid();
  return rows.map((row) => {
    if (!row || typeof row !== 'object') throw invalid();
    const { title, details, qty, unitPrice, total } = row;
    if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
      typeof details !== 'string' || details.length > 300 ||
      !Number.isSafeInteger(qty) || qty < 1 || qty > 1_000_000 ||
      ![unitPrice, total].every((amount) => Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000)) throw invalid();
    return { title, details, qty, unitPrice, total };
  });
}

function validateOrder(form) {
  const allowed = new Set(['name', 'phone', 'kind', 'contact_method', 'email', 'comment', 'estimate',
    'website', 'consent', 'consent_version', 'files']);
  if ([...form.keys()].some((field) => !allowed.has(field)) || textField(form, 'website', 120)) throw invalid();
  if (textField(form, 'consent', 5) !== 'yes') {
    throw new RequestError(400, 'Подтвердите согласие на обработку персональных данных.');
  }
  if (textField(form, 'consent_version', 40) !== legalVersion) {
    throw new RequestError(409, 'Текст согласия обновился. Обновите страницу и отправьте заявку ещё раз.');
  }
  const kind = textField(form, 'kind', 10, true);
  if (kind !== 'compact' && kind !== 'estimate') throw invalid();
  const compact = kind === 'compact';
  const name = textField(form, 'name', 80, true);
  const rawPhone = textField(form, 'phone', 32, true);
  const phone = rawPhone.replace(/\D/g, '');
  const email = textField(form, 'email', 120);
  const contactMethod = textField(form, 'contact_method', 10) || 'phone';
  const comment = textField(form, 'comment', 2200);
  const estimate = estimateRows(textField(form, 'estimate', 64 * 1024));
  if (name.length < 2 || /[\r\n\t]/.test(name) ||
    !/^[0-9+() -]+$/.test(rawPhone) || !/^7\d{10}$/.test(phone) ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    !contactMethods.includes(contactMethod) ||
    (compact && ['email', 'contact_method', 'estimate'].some((field) => form.has(field)))) throw invalid();
  const files = form.getAll('files');
  if (files.some((file) => typeof file === 'string' || file.name.length > 180 ||
    /[\u0000-\u001f\u007f/\\]/.test(file.name))) throw invalid();
  const fileError = validateFiles(files, compact);
  if (fileError) throw new RequestError(400, fileError);
  const estimateTotal = estimate.reduce((sum, row) => sum + row.total, 0);
  return { order: { kind, name, phone: `+${phone}`, contactMethod, email, comment, estimate, estimateTotal }, files };
}

function matchesFormat(extension, data) {
  const textAt = (part, offset = 0) => data.toString('ascii', offset, offset + part.length) === part;
  const hex = (prefix) => data.subarray(0, prefix.length / 2).toString('hex') === prefix;
  switch (extension) {
    case '.png': return hex('89504e470d0a1a0a');
    case '.jpg':
    case '.jpeg': return hex('ffd8ff');
    case '.webp': return textAt('RIFF') && textAt('WEBP', 8);
    case '.heic': {
      const brands = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'];
      return textAt('ftyp', 4) && brands.includes(data.toString('ascii', 8, 12));
    }
    case '.tif':
    case '.tiff': return hex('49492a00') || hex('4d4d002a') || hex('49492b00') || hex('4d4d002b');
    case '.pdf': return textAt('%PDF-');
    case '.ai': return textAt('%PDF-') || textAt('%!PS-Adobe');
    case '.eps': return textAt('%!PS-Adobe') || hex('c5d0d3c6');
    case '.cdr': return (textAt('RIFF') && textAt('CDR', 8)) || hex('504b0304');
    case '.psd': return textAt('8BPS');
    case '.zip':
    case '.docx':
    case '.xlsx': return hex('504b0304');
    case '.rar': return hex('526172211a0700') || hex('526172211a070100');
    case '.7z': return hex('377abcaf271c');
    case '.txt': {
      try {
        return !/[\u0000-\u0008\u000e-\u001f]/.test(new TextDecoder('utf-8', { fatal: true }).decode(data));
      } catch {
        return false;
      }
    }
    default: return false;
  }
}

function respond(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(status === 429 ? { 'Retry-After': String(rateWindow / 1000) } : {}),
    ...(status >= 400 ? { Connection: 'close' } : {}),
  });
  response.end(JSON.stringify(body));
}

async function readForm(request) {
  const length = Number(request.headers['content-length']);
  if (length > maxBody) throw new RequestError(413, 'Слишком большой запрос.');
  const contentType = request.headers['content-type'];
  if (!contentType || !/^multipart\/form-data\s*;\s*boundary=/i.test(contentType)) throw invalid();
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) throw new RequestError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  try {
    return await new Response(Buffer.concat(chunks), { headers: { 'content-type': contentType } }).formData();
  } catch {
    throw invalid();
  }
}

const under = (base, target) => {
  const difference = relative(base, target);
  return difference === '' || (!difference.startsWith('..') && !isAbsolute(difference));
};

export async function createOrderServer({ origin, dataDir, retentionDays }) {
  const parsed = new URL(origin);
  const local = parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1';
  if (parsed.origin !== origin || (parsed.protocol !== 'https:' && !local)) {
    throw new Error('ORDER_ORIGIN должен содержать точный HTTPS origin.');
  }
  if (!isAbsolute(dataDir ?? '')) throw new Error('Укажите абсолютный ORDER_DATA_DIR.');
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 36500) {
    throw new Error('Укажите утверждённый ORDER_RETENTION_DAYS целым положительным числом.');
  }
  const dir = resolve(dataDir);
  if (under(project, dir) || under(dir, project)) throw new Error('Каталог заявок должен быть вне проекта.');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (await realpath(dir) !== dir) throw new Error('Каталог заявок должен быть указан по реальному пути.');
  const storage = await lstat(dir);
  if (!storage.isDirectory() || (process.platform !== 'win32' && (storage.mode & 0o077))) {
    throw new Error('Каталог заявок доступен только пользователю сервиса (0700).');
  }
  const probe = await mkdtemp(join(dir, pendingPrefix));
  await rm(probe, { recursive: true });

  const expiresIn = retentionDays * day;
  async function purge(now, startup = false) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const date = recordDir.exec(entry.name);
      if ((date && Math.min(Number(date[2]), Number(date[1]) + expiresIn) <= now) ||
        (entry.name.startsWith(pendingPrefix) && (startup || active === 0))) {
        await rm(join(dir, entry.name), { recursive: true, force: true });
      }
    }
  }
  let active = 0;
  await purge(Date.now(), true);
  let ready = true;
  let purging = false;
  const attempts = new Map();
  const pruneAttempts = (now) => {
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  };
  const timer = setInterval(async () => {
    pruneAttempts(Date.now());
    if (purging) return;
    purging = true;
    try {
      await purge(Date.now());
      ready = true;
    } catch {
      ready = false;
      console.error('Не удалось удалить заявки с истекшим сроком.');
    } finally {
      purging = false;
    }
  }, 60_000);
  timer.unref();
  const server = createServer({ requestTimeout: 45_000, headersTimeout: 10_000 }, async (request, response) => {
    if (request.method === 'GET' && request.url === '/api/orders/health') {
      const available = ready && await access(dir, 2).then(() => true, () => false);
      return respond(response, available ? 200 : 503, { ready: available, legalVersion, retentionDays });
    }
    if (request.url !== '/api/orders') return respond(response, 404, { error: 'Страница не найдена.' });
    if (request.method !== 'POST') return respond(response, 405, { error: 'Допустим только POST.' });
    if (request.headers.origin !== origin || (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')) {
      return respond(response, 403, { error: 'Откройте форму на сайте мастерской.' });
    }
    const now = Date.now();
    pruneAttempts(now);
    const proxyIP = String(request.headers['x-real-ip'] ?? '');
    const key = isIP(proxyIP) ? proxyIP : request.socket.remoteAddress;
    const attempt = attempts.get(key) ?? { count: 0, until: now + rateWindow };
    if (attempt.count >= 6 || attempts.size >= 10_000) {
      return respond(response, 429, { error: 'Слишком много попыток. Попробуйте позже.' });
    }
    attempt.count++;
    attempts.set(key, attempt);
    if (!ready || active >= 2) return respond(response, 503, { error: 'Приём заявок временно недоступен.' });
    active++;
    let pending;
    try {
      const { order, files } = validateOrder(await readForm(request));
      const at = Date.now();
      const id = randomUUID();
      pending = await mkdtemp(join(dir, pendingPrefix));
      const attachments = [];
      for (const [index, file] of files.entries()) {
        const extension = fileExtension(file.name);
        const data = Buffer.from(await file.arrayBuffer());
        if (!matchesFormat(extension, data)) throw new RequestError(400, 'Содержимое файла не соответствует его расширению.');
        const storedAs = `attachment-${index + 1}${extension}`;
        await writeFile(join(pending, storedAs), data, { flag: 'wx', mode: 0o600 });
        attachments.push({ name: file.name, storedAs, size: file.size });
      }
      const expiresAt = at + expiresIn;
      const consent = {
        confirmed: true,
        version: legalVersion,
        method: 'checkbox',
        document: '/consent',
        purpose: consentPurpose,
        at: new Date(at).toISOString(),
        form: order.kind,
      };
      await writeFile(join(pending, 'order.json'), JSON.stringify({
        id, ...order, attachments, consent, expiresAt: new Date(expiresAt).toISOString(),
      }, null, 2), { flag: 'wx', mode: 0o600 });
      await rename(pending, join(dir, `${at}-${expiresAt}-${id}`));
      pending = undefined;
      respond(response, 201, { success: true, id });
    } catch (error) {
      if (pending) await rm(pending, { recursive: true, force: true }).catch(() => {
        ready = false;
        console.error('Не удалось удалить неполную заявку.');
      });
      if (error instanceof RequestError) {
        respond(response, error.status, { error: error.message });
      } else {
        console.error('Ошибка при сохранении заявки.');
        respond(response, 503, { error: 'Приём заявок временно недоступен. Позвоните нам.' });
      }
    } finally {
      active--;
    }
  });
  server.on('close', () => clearInterval(timer));
  server.maxConnections = 24;
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await createOrderServer({
    origin: process.env.ORDER_ORIGIN,
    dataDir: process.env.ORDER_DATA_DIR,
    retentionDays: Number(process.env.ORDER_RETENTION_DAYS),
  });
  server.listen(Number(process.env.ORDER_PORT ?? 4310), '127.0.0.1');
}
