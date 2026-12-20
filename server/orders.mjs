import { orderReader } from './order-reader.mjs';
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { access, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { legalVersion } from '../src/data/legal-version.mjs';
import { fileExtension, MAX_TOTAL_MB, validateFiles } from '../src/lib/order-files.ts';
import { normalizePhone, validateContact } from '../src/lib/order-contact.ts';

const day = 24 * 60 * 60 * 1000;
const maxBody = (MAX_TOTAL_MB * 1024 + 128) * 1024;
const rateWindow = 15 * 60 * 1000;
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
const intakeUnavailable = 'Приём заявок временно недоступен. Позвоните нам.';
const transportReasons = new Map([['MAIL_UNAVAILABLE', 'unavailable'], ['MAIL_TIMEOUT', 'timeout']]);

function textField(form, field, max, required = false) {
  const values = form.getAll(field);
  const value = values[0] ?? '';
  if (values.length > 1 || typeof value !== 'string' || value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || (required && !value.trim())) throw invalid();
  return value.trim();
}

const label = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max &&
  !/[\u0000-\u001f\u007f]/.test(value);
const coordinate = value => Number.isFinite(value) && Math.abs(value) <= 100_000;
const positive = value => coordinate(value) && value > 0;

function printAreas(prints) {
  if (!Array.isArray(prints) || !prints.length || prints.length > 10) throw invalid();
  return prints.map(p => {
    if (!p || !label(p.side, 100) || !label(p.area, 100) || !label(p.file, 180) || !/\.png$/i.test(p.file) ||
      ![p.x, p.y].every(coordinate) || ![p.w, p.h, p.zoneW, p.zoneH, p.dpi].every(positive) ||
      !Array.isArray(p.objects)) throw invalid();
    let applications;
    if (p.applications !== undefined) {
      if (!Array.isArray(p.applications) || !p.applications.length) throw invalid();
      applications = p.applications.map(a => {
        if (!a || !label(a.id, 100) || (a.name !== undefined && !label(a.name, 80)) ||
          ![a.x, a.y].every(coordinate) || ![a.w, a.h].every(positive)) throw invalid();
        const { id, name, x, y, w, h } = a;
        return { id, name, x, y, w, h };
      });
      if (new Set(applications.map(a => a.id)).size !== applications.length) throw invalid();
    }
    const objects = p.objects.map(o => {
      if (!o || !label(o.label, 80) || ![o.x, o.y, o.rotation].every(coordinate) || ![o.w, o.h].every(positive) ||
        (o.group !== undefined && !label(o.group, 100)) ||
        (o.placement !== undefined && !applications?.some(a => a.id === o.placement))) throw invalid();
      const { label: name, x, y, w, h, rotation, group, placement } = o;
      return { label: name, x, y, w, h, rotation, group, placement };
    });
    const { side, area, x, y, w, h, zoneW, zoneH, dpi, file } = p;
    return { side, area, x, y, w, h, zoneW, zoneH, dpi, file, objects, applications };
  });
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
    if (row.individual !== undefined && row.individual !== true) throw invalid();
    const prints = row.prints === undefined ? undefined : printAreas(row.prints);
    if (row.preview !== undefined && (!label(row.preview, 180) || !/\.jpg$/i.test(row.preview))) throw invalid();
    let proofs;
    if (row.proofs !== undefined) {
      if (!Array.isArray(row.proofs) || !row.proofs.length || row.proofs.length + (prints?.length ?? 0) > 10) throw invalid();
      proofs = row.proofs.map(p => {
        if (!p || !label(p.side, 100) || !label(p.area, 100) || !label(p.file, 180) || !/\.png$/i.test(p.file)) throw invalid();
        return { side: p.side, area: p.area, file: p.file };
      });
    }
    return { title, details, qty, unitPrice, total, ...(row.individual && { individual: true }),
      ...(prints && { prints }), ...(proofs && { proofs }), ...(row.preview && { preview: row.preview }) };
  });
}

function validateOrder(form) {
  const allowed = new Set(['kind', 'contact_method', 'contact', 'comment', 'estimate',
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
  const contactMethod = textField(form, 'contact_method', 10, true);
  const rawContact = textField(form, 'contact', 254, true);
  const contact = contactMethod === 'phone' ? normalizePhone(rawContact) : rawContact;
  const comment = textField(form, 'comment', 2200);
  const estimate = estimateRows(textField(form, 'estimate', 64 * 1024));
  if (!validateContact(contactMethod, contact)) throw new RequestError(400, 'Проверьте контакт для связи.');
  const files = form.getAll('files');
  if (files.some((file) => typeof file === 'string' || file.name.length > 180 ||
    /[\u0000-\u001f\u007f/\\]/.test(file.name))) throw invalid();
  const fileError = validateFiles(files);
  if (fileError) throw new RequestError(400, fileError);
  const linked = estimate.flatMap(row => {
    const names = [...(row.prints ?? []), ...(row.proofs ?? [])].map(p => p.file);
    if (row.preview) {
      if (!files.some(f => f.name === row.preview && f.size <= 1024 * 1024)) {
        throw new RequestError(400, 'Для позиции нужен обзор изделия в JPEG до 1 МиБ.');
      }
      names.push(row.preview);
    }
    return names;
  });
  if (new Set(linked).size !== linked.length || linked.some(name => files.filter(f => f.name === name).length !== 1)) {
    throw new RequestError(400, 'Для каждой зоны печати нужен соответствующий файл PNG.');
  }
  const estimateTotal = estimate.reduce((sum, row) => sum + row.total, 0);
  return { order: { kind, contactMethod, contact, comment, estimate, estimateTotal }, files };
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

export async function createOrderServer({ origin, dataDir, retentionDays, mailer, chat, bridgeKey }) {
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
  const submissions = new Map();
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const date = entry.isDirectory() && recordDir.exec(entry.name);
    const until = date && Number(date[1]) + rateWindow;
    if (!until || until <= Date.now()) continue;
    const key = await readFile(join(dir, entry.name, '.sent'), 'utf8').catch(() => '');
    if (/^[a-f\d]{64}$/.test(key)) submissions.set(key, { until, result: Promise.resolve(date[3]) });
  }
  const pruneAttempts = (now) => {
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    for (const [key, entry] of submissions) if (entry.until <= now) submissions.delete(key);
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

  async function deliver(order, attachments, fingerprint) {
    const at = Date.now();
    const id = randomUUID();
    const expiresAt = at + expiresIn;
    const metadata = attachments.map(({ name, storedAs, size }) => ({ name, storedAs, size }));
    const record = {
      id, ...order, attachments: metadata,
      consent: {
        confirmed: true, version: legalVersion, method: 'checkbox', document: '/consent',
        purpose: consentPurpose, at: new Date(at).toISOString(), form: order.kind,
      },
      expiresAt: new Date(expiresAt).toISOString(),
    };
    let storage;
    let stage = 'storage';
    try {
      storage = await mkdtemp(join(dir, pendingPrefix));
      for (const { storedAs, data } of attachments) {
        await writeFile(join(storage, storedAs), data, { flag: 'wx', mode: 0o600 });
      }
      await writeFile(join(storage, 'order.json'), JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
      const saved = join(dir, `${at}-${expiresAt}-${id}`);
      await rename(storage, saved);
      storage = saved;
      stage = 'transport';
      await mailer.send(record, metadata.map((file) => ({ ...file, path: join(saved, file.storedAs) })));
    } catch (error) {
      const reason = stage === 'storage' ? 'write_failed' : (transportReasons.get(error?.code) ?? 'rejected');
      console.error(`stage=${stage} reason=${reason}`);
      if (storage) {
        await rm(storage, { recursive: true, force: true }).catch(() => {
          ready = false;
          console.error('Не удалось удалить неполную заявку.');
        });
      }
      throw new RequestError(503, intakeUnavailable);
    }
    await writeFile(join(storage, '.sent'), fingerprint, { flag: 'wx', mode: 0o600 }).catch(() => {
      console.error('Не удалось записать подтверждение почтовой доставки.');
    });
    return id;
  }

  const readOrders = orderReader({ dir, expiresIn, recordDir, key: bridgeKey, respond });
  const server = createServer({ requestTimeout: 45_000, headersTimeout: 10_000 }, async (request, response) => {
    if (request.url.startsWith('/internal/orders')) return readOrders(request, response);
    if (chat && request.url.startsWith('/api/chat/')) return chat.handle(request, response);
    if (request.method === 'GET' && request.url === '/api/orders/health') {
      const available = ready && !!mailer &&
        await access(dir, 2).then(() => true, () => false) &&
        await Promise.resolve().then(() => mailer.isReady()).catch(() => false);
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
    const attempt = attempts.get(key) ?? { count: 0, requests: 0, until: now + rateWindow };
    // Bound multipart work separately from the six new submissions, allowing corrections and retries.
    if (attempt.requests >= 30 || (!attempts.has(key) && attempts.size >= 10_000)) {
      return respond(response, 429, { error: 'Слишком много попыток. Попробуйте позже.' });
    }
    attempt.requests++;
    attempts.set(key, attempt);
    if (!ready || !mailer || active >= 2) return respond(response, 503, { error: 'Приём заявок временно недоступен.' });
    active++;
    let counted = false;
    try {
      const { order, files } = validateOrder(await readForm(request));
      const hash = createHash('sha256').update(JSON.stringify([legalVersion, order, key]));
      const attachments = [];
      for (const [index, file] of files.entries()) {
        const extension = fileExtension(file.name);
        const data = Buffer.from(await file.arrayBuffer());
        if (!matchesFormat(extension, data)) throw new RequestError(400, 'Содержимое файла не соответствует его расширению.');
        const storedAs = `attachment-${index + 1}${extension}`;
        attachments.push({ name: file.name, storedAs, size: file.size, data });
        hash.update(JSON.stringify([file.name, file.size])).update(data);
      }
      const fingerprint = hash.digest('hex');
      let submission = submissions.get(fingerprint);
      if (!submission) {
        if (attempt.count >= 6) throw new RequestError(429, 'Слишком много заявок. Попробуйте позже или позвоните нам.');
        attempt.count++;
        counted = true;
        const result = deliver(order, attachments, fingerprint).catch((error) => {
          submissions.delete(fingerprint);
          throw error;
        });
        submission = { until: Date.now() + rateWindow, result };
        submissions.set(fingerprint, submission);
      }
      const id = await submission.result;
      respond(response, 201, { success: true, id });
    } catch (error) {
      if (counted) attempt.count--;
      if (error instanceof RequestError) {
        respond(response, error.status, { error: error.message });
      } else {
        console.error('stage=request reason=unexpected');
        respond(response, 503, { error: intakeUnavailable });
      }
    } finally {
      active--;
    }
  });
  server.on('close', () => {
    clearInterval(timer);
    chat?.close();
  });
  server.maxConnections = 24;
  return server;
}

export function installOrderShutdown(server, signals = process) {
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    server.close();
  };
  signals.on('SIGTERM', shutdown);
  signals.on('SIGINT', shutdown);
  server.once('close', () => {
    signals.off('SIGTERM', shutdown);
    signals.off('SIGINT', shutdown);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { createOrderMailer } = await import('./order-mail.mjs');
  let chat;
  if (process.env.WORKSHOP_CHAT_MODE === 'telegram') {
    try {
      const { createConfiguredChat } = await import('./chat-telegram.mjs');
      chat = await createConfiguredChat(process.env);
    } catch {
      console.error('Модуль чата недоступен.');
    }
  }
  const server = await createOrderServer({
    origin: process.env.ORDER_ORIGIN,
    dataDir: process.env.ORDER_DATA_DIR,
    bridgeKey: process.env.ORDER_BRIDGE_KEY,
    retentionDays: Number(process.env.ORDER_RETENTION_DAYS),
    mailer: createOrderMailer(process.env),
    chat,
  });
  server.listen(Number(process.env.ORDER_PORT ?? 4310), '127.0.0.1');
  installOrderShutdown(server);
}
