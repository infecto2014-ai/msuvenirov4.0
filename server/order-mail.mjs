import { spawn } from 'node:child_process';
import { constants, createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute } from 'node:path';
import { pipeline } from 'node:stream/promises';

const recipient = 'msuvenirov39@yandex.ru';
const maxAttachmentBytes = 15 * 1024 * 1024;
const boundary = '=_order_attachments';
const crlf = '\r\n';
const subject = Buffer.from('Новая заявка с сайта').toString('base64');
const channels = new Map([
  ['phone', 'Телефон'],
  ['email', 'Электронная почта'],
  ['telegram', 'Telegram'],
  ['max', 'MAX'],
  ['whatsapp', 'WhatsApp'],
  ['vk', 'ВКонтакте'],
]);
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });

function base64Lines(bytes) {
  return bytes.toString('base64').replace(/.{1,76}/g, '$&\r\n');
}

function textFor(order, attachments, attachFiles) {
  const lines = [
    `Заявка ${order.id}`,
    order.kind === 'compact' ? 'Короткая форма' : 'Смета',
    `Способ связи: ${channels.get(order.contactMethod) ?? order.contactMethod}`,
    `Контакт: ${order.contact}`,
    '',
    'Идея и комментарий',
    order.comment || 'Без комментария',
  ];
  if (order.estimate.length) {
    lines.push('', 'Позиции сметы');
    for (const row of order.estimate) {
      lines.push(row.individual ? `- ${row.title} · ${row.qty} шт. · стоимость уточнит мастер`
        : `- ${row.title} · ${row.qty} × ${rubles.format(row.unitPrice)} = ${rubles.format(row.total)}`);
      if (row.details) lines.push(`  ${row.details}`);
      const mm = n => Number(n.toFixed(2));
      for (const p of row.prints ?? []) {
        lines.push(`  ${p.side} / ${p.area}: ${mm(p.w)} × ${mm(p.h)} мм, от левого верхнего угла зоны (${mm(p.x)}, ${mm(p.y)}) мм.`,
          `  Печатный PNG ${mm(p.zoneW)} × ${mm(p.zoneH)} мм, ${mm(p.dpi)} dpi: ${p.file}`);
        for (const a of p.applications ?? []) {
          lines.push(`    Нанесение ${a.name ? a.name + ' (' + a.id + ')' : a.id}: ${mm(a.w)} × ${mm(a.h)} мм, начало (${mm(a.x)}, ${mm(a.y)}) мм`);
        }
        for (const o of p.objects) lines.push(`    ${o.label}: ${mm(o.w)} × ${mm(o.h)} мм, центр (${mm(o.x)}, ${mm(o.y)}) мм, поворот ${mm(o.rotation)}°${o.placement ? ', нанесение ' + o.placement : ''}${o.group ? ', группа ' + o.group : ''}`);
      }
    }
    if (order.estimate.some(row => !row.individual)) {
      lines.push(`Ориентировочная стоимость${order.estimate.some(row => row.individual) ? ' рассчитанных позиций' : ''}: ${rubles.format(order.estimateTotal)}`);
    }
  }
  lines.push('', `Файлы: ${attachments.length}`);
  if (attachments.length) {
    lines.push(
      attachFiles
        ? 'Файлы приложены к письму. Оригиналы также хранятся в закрытом каталоге на сервере.'
        : 'Файлы хранятся в закрытом каталоге на сервере и в письмо не вложены.',
      `Папка в ORDER_DATA_DIR: ${basename(dirname(attachments[0].path))}`,
      'Доступ через служебную учётную запись на сервере.',
      `Срок хранения до: ${order.expiresAt}`,
    );
    for (const file of attachments) {
      lines.push(`- ${file.name} · ${file.size} байт · имя на сервере ${file.storedAs}`);
    }
  }
  const body = Buffer.from(lines.join('\n').replace(/\r\n?|\n/g, '\r\n'));
  if (body.length > 256 * 1024) throw new Error('Превышен размер текста заявки для почты.');
  return base64Lines(body);
}

async function* messageParts(from, attachments, attachFiles, body) {
  yield [
    `From: ${from}`,
    `To: ${recipient}`,
    `Subject: =?UTF-8?B?${subject}?=`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
  ].join(crlf) + crlf;
  if (attachFiles) {
    yield `Content-Type: multipart/mixed; boundary="${boundary}"${crlf}${crlf}--${boundary}${crlf}`;
  }
  yield `Content-Type: text/plain; charset=UTF-8${crlf}Content-Transfer-Encoding: base64${crlf}${crlf}${body}`;
  if (!attachFiles) return;
  for (const file of attachments) {
    yield [
      `--${boundary}`,
      'Content-Type: application/octet-stream',
      `Content-Disposition: attachment; filename="${file.storedAs}"`,
      'Content-Transfer-Encoding: base64',
      '',
      '',
    ].join(crlf);
    let pending = Buffer.alloc(0);
    let readBytes = 0;
    for await (const chunk of createReadStream(file.path, { highWaterMark: 57 * 1024, end: file.size })) {
      readBytes += chunk.length;
      if (readBytes > file.size) throw new Error('Размер вложения изменился.');
      const bytes = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      const complete = bytes.length - bytes.length % 57;
      if (complete) yield base64Lines(bytes.subarray(0, complete));
      pending = bytes.subarray(complete);
    }
    if (readBytes !== file.size) throw new Error('Размер вложения изменился.');
    if (pending.length) yield base64Lines(pending);
  }
  yield `--${boundary}--${crlf}`;
}

export function createOrderMailer(env, { spawnProcess = spawn, timeout = 10_000 } = {}) {
  const path = env.ORDER_SENDMAIL_PATH ?? '';
  const from = env.ORDER_MAIL_FROM ?? '';
  const configured = isAbsolute(path) && from === from.trim() && from.length <= 254 &&
    /^[a-z0-9][a-z0-9._+-]*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]{2,63}$/i.test(from);

  async function isReady() {
    if (!configured) return false;
    try {
      if (!(await stat(path)).isFile()) return false;
      await access(path, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  async function send(order, attachments) {
    if (!await isReady()) throw new Error('Почтовый транспорт недоступен.');
    if (attachments.some((file) => !isAbsolute(file.path) ||
      !/^attachment-\d+\.[a-z\d]+$/.test(file.storedAs) || file.storedAs !== basename(file.path) ||
      file.storedAs !== file.storedAs.trim() ||
      !Number.isSafeInteger(file.size) || file.size < 1)) {
      throw new Error('Некорректные метаданные вложений.');
    }
    const attachFiles = attachments.length > 0 &&
      attachments.reduce((sum, file) => sum + file.size, 0) <= maxAttachmentBytes;
    const body = textFor(order, attachments, attachFiles);
    const child = spawnProcess(path, ['-i', '-f', from, '--', recipient], {
      shell: false,
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout,
      killSignal: 'SIGKILL',
    });
    const accepted = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => code === 0 ? resolve() : reject(new Error('Ненулевой код завершения.')));
    });
    try {
      await Promise.all([accepted, pipeline(messageParts(from, attachments, attachFiles, body), child.stdin)]);
    } catch {
      child.kill('SIGKILL');
      throw new Error('Почтовый транспорт не принял заявку.');
    }
  }

  return { isReady, send };
}
