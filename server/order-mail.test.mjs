import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createOrderMailer } from './order-mail.mjs';

const env = { ORDER_SENDMAIL_PATH: process.execPath, ORDER_MAIL_FROM: 'workshop@example.org' };
const order = {
  id: 'ec4871d5-81c1-4c13-9f52-fe24f2b239ec',
  kind: 'estimate',
  contact: '@customer_example',
  contactMethod: 'telegram',
  comment: 'Макет для команды\nBcc: outsider@example.org',
  estimate: [{ title: 'Футболка', details: 'А4 на спине', qty: 2, unitPrice: 800, total: 1600 }],
  estimateTotal: 1600,
  expiresAt: '2027-01-01T00:00:00.000Z',
};

const crlf = '\r\n';
const separator = crlf + crlf;

function bodyPart(message, type) {
  const match = new RegExp('Content-Type: text/' + type + '; charset=UTF-8' + crlf +
    'Content-Transfer-Encoding: base64' + separator + '([A-Za-z0-9+/=\\r\\n]+)').exec(message);
  return Buffer.from(match[1], 'base64').toString('utf8');
}
let dir;
let output;
let attachment;

function captureTransport(executable, args, options) {
  expect(executable).toBe(env.ORDER_SENDMAIL_PATH);
  expect(args).toEqual(['-i', '-f', env.ORDER_MAIL_FROM, '--', 'msuvenirov39@yandex.ru']);
  expect(options.shell).toBe(false);
  expect(options.stdio).toEqual(['pipe', 'ignore', 'ignore']);
  return spawn(executable, ['-e', `
    const output = require('node:fs').createWriteStream(process.argv[1]);
    process.stdin.pipe(output);
  `, output], options);
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'order-mail-test-'));
  output = join(dir, 'mail.eml');
  attachment = { name: 'Макет.png', storedAs: 'attachment-1.png', path: join(dir, 'attachment-1.png') };
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('order mail', () => {
  it('uses the local process to submit UTF-8 text and an intact binary attachment', async () => {
    const file = Buffer.alloc(58 * 1024, 13);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(file);
    await writeFile(attachment.path, file);
    const mailer = createOrderMailer(env, { spawnProcess: captureTransport });
    await expect(mailer.isReady()).resolves.toBe(true);
    await mailer.send({ ...order, estimate: [...order.estimate,
      { title: 'Кружки', qty: 4, unitPrice: 460, total: 1850 },
      { title: 'Винил', qty: 5000, unitPrice: 0.2, total: 1000 }] }, [{ ...attachment, size: file.length }]);
    const message = await readFile(output, 'utf8');
    const headers = message.split(separator)[0];
    expect(headers).toContain('To: msuvenirov39@yandex.ru');
    expect(headers).not.toMatch(/customer@example\.org|outsider@example\.org|Bcc:/);
    const boundary = /boundary="([^"]+)"/.exec(headers)[1];
    const [, text, binary, end] = message.split(`--${boundary}`);
    const decoded = bodyPart(text, 'plain');
    const html = bodyPart(text, 'html');
    for (const expected of [order.id.slice(0, 8), 'Telegram', order.contact, 'Макет для команды',
      'А4 на спине', '4 шт. · за тираж 1\u00a0850 ₽', '5000 шт. · за тираж 1\u00a0000 ₽', '2 шт. × 800 ₽ = 1\u00a0600 ₽', 'Макет.png', 'Вложения']) {
      expect(decoded).toContain(expected);
      expect(html).toContain(expected);
    }
    expect(decoded).not.toContain(basename(dir));
    expect(binary).toContain("filename*=UTF-8''" + encodeURIComponent('Файл 1.png'));
    expect(Buffer.from(binary.split(separator)[1], 'base64')).toEqual(file);
    expect(end).toBe('--' + crlf);
  });

  it('uses a private storage reference when files exceed the MIME limit', async () => {
    const estimate = [{ ...order.estimate[0], individual: true, total: 0, prints: [{
      side: 'Рукав', area: 'Левый', x: 5, y: 6, w: 10, h: 20, zoneW: 80, zoneH: 360, dpi: 300,
      file: attachment.name, applications: [{ id: 'badge-1', name: 'Нашивка', x: 5, y: 6, w: 10, h: 20 }],
      objects: [{ label: 'Звезда', x: 10, y: 16, w: 10, h: 20, rotation: 8, placement: 'badge-1' }],
    }] }];
    const mailer = createOrderMailer(env, { spawnProcess: captureTransport });
    await mailer.send({ ...order, contactMethod: 'email', contact: 'example@example.test', estimate }, [{ ...attachment, size: 15 * 1024 * 1024 + 1 }]);
    const message = await readFile(output, 'utf8');
    expect(message).not.toContain('multipart/mixed');
    const decoded = bodyPart(message, 'plain');
    expect(decoded).toContain(order.id.slice(0, 8));
    expect(decoded).toContain(basename(dir));
    expect(decoded).toContain('Макет 1-1.png');
    expect(decoded).toContain('Файлы на сервере');
    expect(decoded).toContain(attachment.storedAs);
    expect(decoded).not.toContain('badge-1');
    expect(decoded).not.toMatch(/слева|сверху|поворот|центр:/);
    for (const text of ['example@example.test', 'Рукав / Левый', '10 × 20 мм', '80 × 360 мм', '300 точек на дюйм', 'Нашивка', 'индивидуальный расчёт']) {
      expect(decoded).toContain(text);
    }
    expect(decoded).not.toContain('0,00');
    expect(decoded).not.toContain(dir);
  });

  it('delivers the labelled JPEG even when large originals stay in private storage', async () => {
    const preview = { name: 'preview-id.jpg', storedAs: 'attachment-2.jpg', path: join(dir, 'attachment-2.jpg') };
    const jpeg = Buffer.from('ffd8ffe000', 'hex');
    await writeFile(preview.path, jpeg);
    const archive = { name: 'Фото для букв — позиция 1, часть 1.zip', storedAs: 'attachment-3.zip',
      path: join(dir, 'attachment-3.zip'), size: 1024 };
    const estimate = [{ ...order.estimate[0], preview: preview.name }];
    await createOrderMailer(env, { spawnProcess: captureTransport }).send({ ...order, estimate }, [
      { ...attachment, size: 16 * 1024 * 1024 }, { ...preview, size: jpeg.length }, archive,
    ]);
    const message = await readFile(output, 'utf8');
    expect(bodyPart(message, 'plain')).toContain('Футболка — Превью 1.jpg');
    expect(bodyPart(message, 'plain')).toContain('attachment-1.png');
    expect(bodyPart(message, 'plain')).toContain(archive.name + ' (на сервере: ' + archive.storedAs + ')');
    expect(message).toContain('Content-Type: image/jpeg');
    expect(message).toContain("filename*=UTF-8''" + encodeURIComponent('Превью 1.jpg'));
    expect(message).toContain(jpeg.toString('base64'));
  });

  it('keeps a compact request readable with escaped multiline customer text', async () => {
    const mailer = createOrderMailer(env, { spawnProcess: captureTransport });
    await mailer.send({ ...order, kind: 'compact', estimate: [], comment: 'Первая строка\n<пример> & текст' }, []);
    const message = await readFile(output, 'utf8');
    const html = bodyPart(message, 'html');
    expect(html).toContain('Первая строка<br>&lt;пример&gt; &amp; текст');
    expect(html).not.toMatch(/Стоимость заказа|Параметры для печати|Вложения/);
    expect(bodyPart(message, 'plain')).toContain('Первая строка\r\n<пример> & текст');
  });

  it('identifies proof attachments without reporting production dimensions', async () => {
    const estimate = [{ ...order.estimate[0], proofs: [{ side: 'Спереди', area: 'Вставка', file: attachment.name }] }];
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    await writeFile(attachment.path, png);
    const mailer = createOrderMailer(env, { spawnProcess: captureTransport });
    await mailer.send({ ...order, estimate }, [{ ...attachment, size: png.length }]);
    const plain = bodyPart(await readFile(output, 'utf8'), 'plain');
    expect(plain).toContain('Эскизы для сверки с заготовкой');
    expect(plain).toContain('Спереди / Вставка — Эскиз 1-1.png');
    expect(plain).not.toMatch(/Зона печати|точек на дюйм|Размер рисунка/);
  });

  it('rejects unavailable transports and unsafe sender configuration', async () => {
    for (const config of [
      { ...env, ORDER_SENDMAIL_PATH: 'sendmail' },
      { ...env, ORDER_SENDMAIL_PATH: join(dir, 'missing') },
      { ...env, ORDER_SENDMAIL_PATH: dir },
      { ...env, ORDER_MAIL_FROM: env.ORDER_MAIL_FROM + '\n' },
    ]) {
      const mailer = createOrderMailer(config);
      await expect(mailer.isReady()).resolves.toBe(false);
      await expect(mailer.send(order, [])).rejects.toThrow('недоступен');
    }
  });

  it('rejects a nonzero exit and a transport that hangs', async () => {
    const launch = (code) => (executable, _args, options) => spawn(executable, ['-e', code], options);
    const failing = createOrderMailer(env, {
      spawnProcess: launch("process.stdin.resume(); process.stdin.on('end', () => process.exit(75))"),
    });
    await expect(failing.send(order, [])).rejects.toThrow('не принял');
    const hanging = createOrderMailer(env, {
      spawnProcess: launch('process.stdin.resume(); setInterval(() => {}, 1000)'),
      timeout: 200,
    });
    await expect(hanging.send(order, [])).rejects.toMatchObject({ code: 'MAIL_TIMEOUT' });
  });
});
