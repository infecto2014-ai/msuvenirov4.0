import { spawn } from 'node:child_process';
import { constants, createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute } from 'node:path';
import { pipeline } from 'node:stream/promises';

const recipient = 'msuvenirov39@yandex.ru';
const maxAttachmentBytes = 15 * 1024 * 1024;
const boundary = '=_order_attachments';
const crlf = '\r\n';
const alternatives = '=_order_versions';
const channels = new Map([
  ['phone', 'Телефон'],
  ['email', 'Электронная почта'],
  ['telegram', 'Telegram'],
  ['max', 'MAX'],
  ['whatsapp', 'WhatsApp'],
  ['vk', 'ВКонтакте'],
]);
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const money = value => `${number.format(value)} ₽`;
const dimensions = p => `${number.format(p.w)} × ${number.format(p.h)} мм`;
const offset = p => `слева ${number.format(p.x)} мм, сверху ${number.format(p.y)} мм`;
const date = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Kaliningrad', dateStyle: 'long', timeStyle: 'short' });

function base64Lines(bytes) {
  return bytes.toString('base64').replace(/.{1,76}/g, '$&\r\n');
}

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/\r\n?|\n/g, '<br>');
}

function formatOrder(order, attachments, attachFiles) {
  const title = order.kind === 'compact' ? 'Новая заявка' : 'Заявка со сметой';
  const subject = title + ' № ' + order.id.slice(0, 8);
  const channel = channels.get(order.contactMethod) ?? order.contactMethod;
  const sections = [['Как связаться с клиентом', [channel + ': ' + order.contact]]];
  const summary = [];
  const individual = order.estimate.some(row => row.individual);
  if (order.estimate.some(row => !row.individual)) {
    const label = individual ? 'Сумма рассчитанных позиций' : 'Предварительная сумма';
    summary.push(label + ': ' + money(order.estimateTotal));
  }
  if (individual) summary.push('Стоимость позиций с индивидуальным расчётом уточнит мастер.');
  if (summary.length) sections.push(['Стоимость заказа', summary]);
  if (order.comment) sections.push(['Комментарий клиента', [order.comment]]);

  const items = [];
  const prints = [];
  const proofs = [];
  const printNames = new Map();
  order.estimate.forEach((row, i) => {
    const price = row.individual ? row.qty + ' шт. · индивидуальный расчёт'
      : row.qty + ' шт. × ' + money(row.unitPrice) + ' = ' + money(row.total);
    items.push([`${i + 1}. ${row.title}`, row.details, price].filter(Boolean).join('\n'));
    (row.proofs ?? []).forEach((p, j) => {
      const file = 'Эскиз ' + (i + 1) + '-' + (j + 1) + '.png';
      printNames.set(p.file, file);
      proofs.push(row.title + ' · ' + p.side + ' / ' + p.area + ' — ' + file);
    });
    (row.prints ?? []).forEach((p, j) => {
      const file = 'Макет ' + (i + 1) + '-' + (j + 1) + '.png';
      printNames.set(p.file, file);
      const lines = [
        row.title + ' · ' + p.side + ' / ' + p.area,
        'Файл: ' + file,
        'Размер рисунка: ' + dimensions(p) + '. Отступ от края зоны: ' + offset(p) + '.',
        'Зона печати: ' + dimensions({ w: p.zoneW, h: p.zoneH }) + ', ' + number.format(p.dpi) + ' точек на дюйм.',
      ];
      const names = new Map();
      for (const [k, a] of (p.applications ?? []).entries()) {
        const name = a.name || 'Нанесение ' + (k + 1);
        names.set(a.id, name);
        lines.push(name + ': ' + dimensions(a) + ', ' + offset(a) + '.');
      }
      const groups = new Map();
      for (const o of p.objects) {
        const parts = [o.label + ': ' + dimensions(o), 'центр: ' + offset(o)];
        if (o.rotation) parts.push('поворот ' + number.format(o.rotation) + '°');
        if (o.placement) parts.push('нанесение «' + names.get(o.placement) + '»');
        if (o.group) {
          if (!groups.has(o.group)) groups.set(o.group, groups.size + 1);
          parts.push('группа ' + groups.get(o.group));
        }
        lines.push(parts.join(', ') + '.');
      }
      prints.push(lines.join('\n'));
    });
  });
  if (items.length) sections.push(['Состав заказа', items]);

  const files = attachments.map((file, i) => ({
    ...file, displayName: printNames.get(file.name) ?? ('Файл ' + (i + 1) + file.storedAs.slice(file.storedAs.lastIndexOf('.'))),
  }));
  if (files.length) {
    const lines = files.map(f => {
      const label = printNames.has(f.name) ? f.displayName : `${f.displayName} — ${f.name}`;
      return attachFiles ? label : `${label} (на сервере: ${f.storedAs})`;
    });
    if (!attachFiles) {
      lines.unshift('Общий размер файлов превышает 15 МиБ. Они сохранены на сервере в папке заявки.');
      lines.push('Папка заявки: ' + basename(dirname(files[0].path)));
    }
    lines.push('Хранятся на сервере до ' + date.format(new Date(order.expiresAt)) + ' по Калининграду.');
    sections.push([attachFiles ? 'Вложения' : 'Файлы на сервере', lines]);
  }
  if (prints.length) sections.push(['Параметры для печати', prints]);
  if (proofs.length) sections.push(['Эскизы для сверки с заготовкой', proofs]);
  const plain = [subject, ...sections.map(([heading, paragraphs]) => heading + '\n' + paragraphs.join('\n\n'))].join('\n\n');
  if (Buffer.byteLength(plain) > 256 * 1024) throw new Error('Превышен размер текста заявки для почты.');
  const html = '<!doctype html><html lang="ru"><meta charset="utf-8"><body style="margin:0;background:#f4f5f2;color:#20251d;font:16px/1.5 Arial,sans-serif">' +
    '<div style="max-width:620px;margin:auto;background:white;padding:24px;overflow-wrap:anywhere">' +
    '<p style="margin:0;color:#53634a">Мастерская сувениров</p><h1 style="font-size:24px;margin:4px 0 20px">' + escapeHtml(subject) + '</h1>' +
    sections.map(([heading, paragraphs]) => '<div style="border-top:1px solid #dfe4da;padding:12px 0">' +
      '<h2 style="margin:0 0 6px;font-size:17px">' + heading + '</h2>' +
      paragraphs.map(p => '<p style="margin:0 0 8px">' + escapeHtml(p) + '</p>').join('') + '</div>').join('') +
    '</div></body></html>';
  return { subject, plain, html, files };
}

async function* messageParts(from, { subject, plain, html, files }, attachFiles) {
  yield [
    `From: ${from}`,
    `To: ${recipient}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
  ].join(crlf) + crlf;
  if (attachFiles) {
    yield `Content-Type: multipart/mixed; boundary="${boundary}"${crlf}${crlf}--${boundary}${crlf}`;
  }
  yield `Content-Type: multipart/alternative; boundary="${alternatives}"${crlf}${crlf}`;
  for (const [type, content] of [['plain', plain], ['html', html]]) {
    yield `--${alternatives}${crlf}Content-Type: text/${type}; charset=UTF-8${crlf}Content-Transfer-Encoding: base64${crlf}${crlf}`;
    yield base64Lines(Buffer.from(content.replace(/\r\n?|\n/g, crlf)));
  }
  yield `--${alternatives}--${crlf}`;
  if (!attachFiles) return;
  for (const file of files) {
    yield [
      `--${boundary}`,
      'Content-Type: application/octet-stream',
      `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(file.displayName)}`,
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
    if (!await isReady()) {
      throw Object.assign(new Error('Почтовый транспорт недоступен.'), { code: 'MAIL_UNAVAILABLE' });
    }
    if (attachments.some((file) => !isAbsolute(file.path) ||
      !/^attachment-\d+\.[a-z\d]+$/.test(file.storedAs) || file.storedAs !== basename(file.path) ||
      file.storedAs !== file.storedAs.trim() ||
      !Number.isSafeInteger(file.size) || file.size < 1)) {
      throw new Error('Некорректные метаданные вложений.');
    }
    const attachFiles = attachments.length > 0 &&
      attachments.reduce((sum, file) => sum + file.size, 0) <= maxAttachmentBytes;
    const message = formatOrder(order, attachments, attachFiles);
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
      await Promise.all([accepted, pipeline(messageParts(from, message, attachFiles), child.stdin)]);
    } catch {
      // Before our cleanup below, only the spawn timeout can have killed this child.
      if (child.killed) {
        throw Object.assign(new Error('Истёк таймаут почтового транспорта.'), { code: 'MAIL_TIMEOUT' });
      }
      child.kill('SIGKILL');
      throw new Error('Почтовый транспорт не принял заявку.');
    }
  }

  return { isReady, send };
}
