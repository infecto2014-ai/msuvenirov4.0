import { afterEach, expect, test, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOrderServer, installOrderShutdown } from './orders.mjs';
import { createOrderMailer } from './order-mail.mjs';
import { legalVersion } from '../src/data/legal-version.mjs';
import { letterPhotoArchives } from '../src/lib/editor-photo-files';
import { unzipSync } from 'fflate';

const origin = 'https://example.test';
let dir;
let server;

async function start(seed, mailer = { send: async () => {}, isReady: async () => true }) {
  dir ??= await mkdtemp(join(await realpath(tmpdir()), 'msuvenirov-test-'));
  await seed?.(dir);
  server = await createOrderServer({ origin, dataDir: dir, retentionDays: 7, mailer });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}/api/orders`;
}

async function stop() {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server = undefined;
  }
}

afterEach(async () => {
  await stop();
  if (dir) {
    await rm(dir, { recursive: true, force: true });
    dir = undefined;
  }
  vi.restoreAllMocks();
});

function order(extra = {}) {
  const fd = new FormData();
  const values = {
    contact_method: 'phone', contact: '+7 (900) 000-00-00', kind: 'compact',
    comment: 'Пробная заявка', consent: 'yes', consent_version: legalVersion, ...extra,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) fd.set(key, value);
  }
  return fd;
}

const send = (url, body, source = origin) => fetch(url, { method: 'POST', headers: { Origin: source }, body });

test('сохраняет согласие и закрытый файл и передаёт их почтовому транспорту', async () => {
  const log = vi.spyOn(console, 'error');
  const sendMail = vi.fn(async (_, [file]) => readFile(file.path));
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  const content = Buffer.from('%PDF-test', 'utf8');
  const form = order({ comment: null });
  form.append('files', new File([content], 'макет.pdf', { type: 'application/pdf' }));
  const response = await send(url, form);
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({
    id, kind: 'compact', contactMethod: 'phone', contact: '+79000000000',
    consent: {
      confirmed: true, method: 'checkbox', version: legalVersion, document: '/consent',
      purpose: 'Рассмотрение заявки и связь с заявителем', form: 'compact',
    },
    attachments: [{ name: 'макет.pdf', storedAs: 'attachment-1.pdf', size: content.length }],
  });
  expect(Date.parse(record.expiresAt) - Date.parse(record.consent.at)).toBe(7 * 86400_000);
  expect(sendMail).toHaveBeenCalledWith(record, [{ ...record.attachments[0], path: join(dir, saved, 'attachment-1.pdf') }]);
  expect(await sendMail.mock.results[0].value).toEqual(content);
  expect((await fetch(`${url}/${id}`)).status).toBe(404);
  expect(await (await fetch(`${url}/health`)).json()).toEqual({ ready: true, legalVersion, retentionDays: 7 });
  expect(log).not.toHaveBeenCalled();
});

test('отклоняет чужой сайт, пропуск согласия, старую версию, спам и неверный телефон', async () => {
  const url = await start();
  expect((await send(url, order(), 'https://other.test')).status).toBe(403);
  expect((await send(url, order({ consent: null }))).status).toBe(400);
  expect((await send(url, order({ consent_version: 'old' }))).status).toBe(409);
  expect((await send(url, order({ website: 'spam' }))).status).toBe(400);
  expect((await send(url, order({ contact: 'abc+79000000000' }))).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('отвергает активные форматы и подмену расширения, удаляет частичную запись', async () => {
  const url = await start();
  const svg = order();
  svg.append('files', new File(['<svg/>'], 'test.svg', { type: 'image/svg+xml' }));
  expect((await send(url, svg)).status).toBe(400);
  const fakeImage = order();
  fakeImage.append('files', new File(['<svg/>'], 'test.png', { type: 'image/png' }));
  expect((await send(url, fakeImage)).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('ошибки в форме не расходуют лимит заявок, но массовые ошибки ограничены', async () => {
  const url = await start();
  const estimate = JSON.stringify([{ title: 'Футболка', details: 'А4', qty: 2, unitPrice: 250, total: 500 }]);
  const form = order({ kind: 'estimate', contact_method: 'telegram', contact: '@example_user', comment: null, estimate });
  expect((await send(url, form)).status).toBe(201);
  const [saved] = await readdir(dir);
  const record = JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8'));
  expect(record).toMatchObject({ contactMethod: 'telegram', contact: '@example_user', estimateTotal: 500, estimate: JSON.parse(estimate) });
  for (let attempt = 0; attempt < 6; attempt++) {
    expect((await send(url, order({ consent: null }))).status).toBe(400);
  }
  expect((await send(url, form)).status).toBe(201);
  for (let attempt = 6; attempt < 28; attempt++) {
    expect((await send(url, order({ consent: null }))).status).toBe(400);
  }
  expect((await send(url, form)).status).toBe(429);
});

test('ограничивает шесть новых заявок, сохраняя защиту от повторной доставки', async () => {
  const url = await start();
  for (let index = 0; index < 6; index++) {
    expect((await send(url, order({ comment: `Заявка ${index}` }))).status).toBe(201);
  }
  const response = await send(url, order({ comment: 'Седьмая заявка' }));
  expect(response.status).toBe(429);
  expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
});

test('после шестой заявки повтор получает тот же id без нового письма', async () => {
  const sendMail = vi.fn(async () => {});
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  for (let index = 0; index < 5; index++) await send(url, order({ comment: `Заявка ${index}` }));
  const result = await (await send(url, order())).json();
  const retry = await send(url, order());
  expect(retry.status).toBe(201);
  expect(await retry.json()).toEqual(result);
  expect(sendMail).toHaveBeenCalledTimes(6);
});

test('повторы тоже ограничены общим бюджетом запросов', async () => {
  const url = await start();
  for (let index = 0; index < 30; index++) expect((await send(url, order())).status).toBe(201);
  expect((await send(url, order())).status).toBe(429);
  expect(await readdir(dir)).toHaveLength(1);
});

test('две параллельные новые заявки не превышают квоту шести', async () => {
  const url = await start();
  for (let index = 0; index < 5; index++) await send(url, order({ comment: `Заявка ${index}` }));
  async function partial(comment) {
    const encoded = new Request(url, { method: 'POST', body: order({ comment }) });
    const bytes = Buffer.from(await encoded.arrayBuffer());
    const entered = once(server, 'request');
    let outgoing;
    const result = new Promise((resolve, reject) => {
      outgoing = httpRequest(url, { method: 'POST', headers: {
        Origin: origin, 'Content-Type': encoded.headers.get('content-type'), 'Content-Length': bytes.length,
      } }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
      outgoing.on('error', reject);
      outgoing.write(bytes.subarray(0, 1));
    });
    await entered;
    return () => { outgoing.end(bytes.subarray(1)); return result; };
  }
  const first = await partial('Шестая');
  const second = await partial('Седьмая');
  expect((await Promise.all([first(), second()])).sort()).toEqual([201, 429]);
});

test.each(['9216137620', '89216137620', '79216137620'])('принимает только телефон и нормализует его на сервере: %s', async contact => {
  const sendMail = vi.fn(async () => {});
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  expect((await send(url, order({ contact, comment: null }))).status).toBe(201);
  expect(sendMail.mock.calls[0][0]).toMatchObject({ contactMethod: 'phone', contact: '+79216137620', comment: '' });
});

test('принимает только email без описания или файла', async () => {
  const url = await start();
  expect((await send(url, order({ contact_method: 'email', contact: 'user@example.ru', comment: null }))).status).toBe(201);
});

test('связывает каждый печатный PNG с нанесением в заявке', async () => {
  const sendMail = vi.fn(async () => {});
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  const application = { id: 'front:chest', name: 'Знак', x: 5, y: 2, w: 120, h: 210 };
  const print = { side: 'Перед', area: 'Грудь', file: 'front.png', x: 5, y: 2, w: 120, h: 210, zoneW: 280, zoneH: 380, dpi: 300,
    applications: [application], objects: [{ label: 'Логотип', x: 65, y: 107, w: 120, h: 210, rotation: 0, placement: application.id }] };
  const row = { title: 'Футболка', details: 'Размер M', qty: 1, total: 1550, unitPrice: 1550, prints: [print], preview: 'preview-shirt.jpg' };
  const fd = order({ kind: 'estimate', estimate: JSON.stringify([row]) });
  const [photos] = await letterPhotoArchives(['data:image/jpeg;base64,/9j/2Q=='], 1);
  fd.append('files', photos);
  fd.append('files', new File([Buffer.from('ffd8ffe0', 'hex')], row.preview));
  expect((await send(url, fd)).status).toBe(400);
  fd.append('files', new File([Buffer.from('89504e470d0a1a0a', 'hex')], print.file));
  expect((await send(url, fd)).status).toBe(201);
  const [saved] = await readdir(dir);
  expect(JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8')).estimate).toEqual([row]);
  const [, delivered] = sendMail.mock.calls[0];
  expect(delivered.map(file => file.name)).toEqual([photos.name, row.preview, print.file]);
  expect(Buffer.from(unzipSync(await readFile(delivered[0].path))['photo-01.jpg'])).toEqual(Buffer.from('ffd8ffd9', 'hex'));
  fd.set('estimate', JSON.stringify([{ ...row, prints: [print, print] }]));
  expect((await send(url, fd)).status).toBe(400);
  fd.set('estimate', JSON.stringify([{ ...row, prints: [{ ...print, applications: [{ ...application, id: 'other' }] }] }]));
  expect((await send(url, fd)).status).toBe(400);
});

test('проверяет связь эскиза с вложением и сохраняет сторону без размеров печати', async () => {
  const url = await start();
  const proof = { side: 'Спереди', area: 'Вставка', file: 'front-proof.png' };
  const row = { title: 'Брелок', details: 'Эскиз для сверки', qty: 1, total: 200, unitPrice: 200, proofs: [proof], preview: 'preview-key.jpg' };
  const form = order({ kind: 'estimate', estimate: JSON.stringify([row]) });
  expect((await send(url, form)).status).toBe(400);
  form.append('files', new File([Buffer.from('89504e470d0a1a0a', 'hex')], proof.file));
  expect((await send(url, form)).status).toBe(400);
  form.append('files', new File([Buffer.from('ffd8ffe0', 'hex')], row.preview));
  expect((await send(url, form)).status).toBe(201);
  const [saved] = await readdir(dir);
  expect(JSON.parse(await readFile(join(dir, saved, 'order.json'), 'utf8')).estimate).toEqual([row]);
  form.set('estimate', JSON.stringify([{ ...row, proofs: [proof, proof] }]));
  expect((await send(url, form)).status).toBe(400);
});

test('требует ровно один корректный контакт и согласие', async () => {
  const url = await start();
  expect((await send(url, order({ contact_method: null }))).status).toBe(400);
  expect((await send(url, order({ email: 'old@example.test' }))).status).toBe(400);
  expect((await send(url, order({ contact_method: 'max', contact: 'https://max.ru.example.test/u/user' }))).status).toBe(400);
  const duplicate = order();
  duplicate.append('contact', '+79990000000');
  expect((await send(url, duplicate)).status).toBe(400);
  expect(await readdir(dir)).toEqual([]);
});

test('при отказе хранилища журнал указывает на запись, после восстановления возможен повтор', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const sendMail = vi.fn(async () => {});
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  await rmdir(dir);
  const failed = await send(url, order());
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'Приём заявок временно недоступен. Позвоните нам.' });
  expect(log.mock.calls).toEqual([['stage=storage reason=write_failed']]);
  expect(sendMail).not.toHaveBeenCalled();
  await mkdir(dir, { mode: 0o700 });
  expect((await send(url, order())).status).toBe(201);
});

test.each([
  ['rejected', "process.stdin.resume(); process.stdin.on('end', () => { console.error('private stderr'); process.exitCode = 75 })"],
  ['timeout', 'process.stdin.resume(); setInterval(() => {}, 1000)'],
  ['unavailable', null],
])('при сбое транспорта %s форма получает безопасный ответ, а журнал только причину', async (reason, script) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const mailer = createOrderMailer({
    ORDER_SENDMAIL_PATH: script ? process.execPath : '',
    ORDER_MAIL_FROM: 'workshop@example.org',
  }, {
    spawnProcess: (exe, _args, options) => spawn(exe, ['-e', script], options),
    timeout: reason === 'timeout' ? 200 : 10_000,
  });
  const url = await start(undefined, mailer);
  const form = order();
  form.append('files', new File(['private content'], 'private-name.txt'));
  const response = await send(url, form);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'Приём заявок временно недоступен. Позвоните нам.' });
  expect(log.mock.calls).toEqual([[`stage=transport reason=${reason}`]]);
  expect(await readdir(dir)).toEqual([]);
});

test('сбой почты не создаёт успешную заявку, повтор после успеха не отправляет письмо снова', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const sendMail = vi.fn(async () => {}).mockRejectedValueOnce(new Error('Нет почтовой связи'));
  const isReady = vi.fn(async () => false);
  const mailer = { send: sendMail, isReady };
  const url = await start(undefined, mailer);
  expect((await fetch(`${url}/health`)).status).toBe(503);
  const failed = await send(url, order());
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: 'Приём заявок временно недоступен. Позвоните нам.' });
  expect(await readdir(dir)).toEqual([]);
  isReady.mockResolvedValue(true);
  expect((await fetch(`${url}/health`)).status).toBe(200);
  const accepted = await send(url, order());
  expect(accepted.status).toBe(201);
  const result = await accepted.json();
  expect(await (await send(url, order())).json()).toEqual(result);
  await stop();
  const restarted = await start(undefined, mailer);
  expect(await (await send(restarted, order())).json()).toEqual(result);
  expect(sendMail).toHaveBeenCalledTimes(2);
  expect(await readdir(dir)).toHaveLength(1);
});

test('одновременная повторная отправка ждёт подтверждения первого письма', async () => {
  const { promise: entered, resolve: enter } = Promise.withResolvers();
  const { promise: confirmation, resolve: accept } = Promise.withResolvers();
  const sendMail = vi.fn(async () => {
    enter();
    await confirmation;
  });
  const url = await start(undefined, { send: sendMail, isReady: async () => true });
  const first = send(url, order());
  await entered;
  const second = send(url, order());
  accept();
  const responses = await Promise.all([first, second]);
  expect(responses.map(({ status }) => status)).toEqual([201, 201]);
  expect(await responses[0].json()).toEqual(await responses[1].json());
  expect(sendMail).toHaveBeenCalledTimes(1);
});

test('при остановке завершает отправку активной заявки и сохраняет подтверждение', async () => {
  const { promise: sending, resolve: startSending } = Promise.withResolvers();
  const { promise: confirmation, resolve: confirm } = Promise.withResolvers();
  const url = await start(undefined, {
    send: async () => {
      startSending();
      await confirmation;
    },
    isReady: async () => true,
  });
  const signals = new EventEmitter();
  installOrderShutdown(server, signals);
  const closed = once(server, 'close');
  const pending = fetch(url, { method: 'POST', headers: { Origin: origin, Connection: 'close' }, body: order() });
  await sending;
  signals.emit('SIGTERM');
  signals.emit('SIGINT');
  confirm();
  expect(server.listening).toBe(false);
  const response = await pending;
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ success: true });
  await closed;
  const [saved] = await readdir(dir);
  expect(await readFile(join(dir, saved, '.sent'), 'utf8')).toMatch(/^[a-f\d]{64}$/);
});

test('при запуске убирает истёкшую и незавершённую запись', async () => {
  const now = Date.now();
  const record = (start, end) => `${start}-${end}-11111111-1111-1111-1111-111111111111`;
  const expired = record(now - 8 * 86400_000, now + 1_000_000);
  const current = record(now - 1000, now + 1_000_000);
  await start(async (directory) => {
    await Promise.all(['.pending-orphan', expired, current].map((name) => mkdir(join(directory, name))));
  });
  expect(await readdir(dir)).toEqual([current]);
});
