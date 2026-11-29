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
  name: 'Иван',
  phone: '+79001234567',
  email: 'customer@example.org',
  contactMethod: 'telegram',
  comment: 'Макет для команды\nBcc: outsider@example.org',
  estimate: [{ title: 'Футболка', details: 'А4 на спине', qty: 2, unitPrice: 800, total: 1600 }],
  estimateTotal: 1600,
  expiresAt: '2027-01-01T00:00:00.000Z',
};

const crlf = '\r\n';
const separator = crlf + crlf;
let dir;
let output;
let attachment;

function captureTransport(executable, args, options) {
  expect(executable).toBe(env.ORDER_SENDMAIL_PATH);
  expect(args).toEqual(['-i', '-f', env.ORDER_MAIL_FROM, '--', 'msuvenirov39@yandex.ru']);
  expect(options.shell).toBe(false);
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
    await mailer.send(order, [{ ...attachment, size: file.length }]);
    const message = await readFile(output, 'utf8');
    const headers = message.split(separator)[0];
    expect(headers).toContain('To: msuvenirov39@yandex.ru');
    expect(headers).not.toMatch(/customer@example\.org|outsider@example\.org|Bcc:/);
    const boundary = /boundary="([^"]+)"/.exec(headers)[1];
    const [, text, binary, end] = message.split(`--${boundary}`);
    const decoded = Buffer.from(text.split(separator)[1], 'base64').toString('utf8');
    for (const expected of [order.id, 'Иван', 'Telegram', order.phone, order.email, 'Макет для команды',
      'А4 на спине', '800,00', '1\u00a0600,00', 'Макет.png', basename(dir), 'Файлы приложены']) {
      expect(decoded).toContain(expected);
    }
    expect(decoded).not.toContain(dir);
    expect(binary).toContain('Content-Disposition: attachment; filename="attachment-1.png"');
    expect(Buffer.from(binary.split(separator)[1], 'base64')).toEqual(file);
    expect(end).toBe('--' + crlf);
  });

  it('uses a private storage reference when files exceed the MIME limit', async () => {
    const mailer = createOrderMailer(env, { spawnProcess: captureTransport });
    await mailer.send(order, [{ ...attachment, size: 15 * 1024 * 1024 + 1 }]);
    const [headers, body] = (await readFile(output, 'utf8')).split(separator);
    expect(headers).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(headers).not.toContain('multipart');
    const decoded = Buffer.from(body, 'base64').toString('utf8');
    expect(decoded).toContain(order.id);
    expect(decoded).toContain(basename(dir));
    expect(decoded).toContain('Макет.png');
    expect(decoded).toContain('в письмо не вложены');
    expect(decoded).not.toContain(dir);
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
    await expect(hanging.send(order, [])).rejects.toThrow('не принял');
  });
});
