import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChat } from './chat.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));

async function privateDatabasePath(path, mustExist = false) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Проверьте путь базы чата.');
  const target = resolve(path);
  const directory = dirname(target);
  const inProject = relative(await realpath(project), target);
  if (!(inProject.startsWith('..' + sep) || isAbsolute(inProject)) || directory !== await realpath(directory)) {
    throw new Error('Для чата нужен отдельный закрытый каталог.');
  }
  const dir = await lstat(directory);
  if (!dir.isDirectory() || (process.getuid && (dir.uid !== process.getuid() || (dir.mode & 0o077)))) {
    throw new Error('Каталог чата должен принадлежать пользователю службы и иметь режим 0700.');
  }
  const file = await lstat(target).catch(error => {
    if (!mustExist && error.code === 'ENOENT') return null;
    throw error;
  });
  if (file && (!file.isFile() || file.nlink !== 1 || (process.getuid && (file.uid !== process.getuid() || (file.mode & 0o077))))) {
    throw new Error('База чата должна быть закрытым файлом пользователя службы.');
  }
  return target;
}

export function createTelegramTransport(token, request = fetch) {
  const parts = /^(\d+):[A-Za-z0-9_-]+$/.exec(token ?? '');
  if (!parts || !Number.isSafeInteger(Number(parts[1])) || Number(parts[1]) < 1) throw new Error('Проверьте настройки бота.');
  const botId = Number(parts[1]);
  return {
    botId,
    async sendMessage({ chat_id, text }) {
      try {
        const response = await request(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id, text, link_preview_options: { is_disabled: true } }),
        });
        const data = await response.json();
        if (response.ok && data?.ok === true && data.result?.from?.id === botId && data.result.from.is_bot === true) return data;
        if (response.status >= 400 && response.status < 500 && data?.ok === false && data.error_code === response.status) {
          return { ok: false, error_code: data.error_code };
        }
      } catch { /* Do not expose a URL, response body, token or fetch error. */ }
      throw new Error('Подтверждение недоступно.');
    },
  };
}

export async function createConfiguredChat(env, request = fetch) {
  if (env.WORKSHOP_CHAT_MODE !== 'telegram') return;
  try {
    if (new URL(env.ORDER_ORIGIN).protocol !== 'https:') throw new Error();
    const transport = createTelegramTransport(env.CHAT_BOT_TOKEN, request);
    return await createChat({
      origin: env.ORDER_ORIGIN, databasePath: await privateDatabasePath(env.CHAT_DATABASE_PATH),
      transport, botId: transport.botId, webhookSecret: env.CHAT_WEBHOOK_SECRET,
      operatorChatId: env.CHAT_OPERATOR_CHAT_ID, operatorUserId: env.CHAT_OPERATOR_USER_ID,
    });
  } catch {
    console.error('Чат недоступен. Проверьте конфигурацию чата и доступ к базе.');
  }
}

export async function purgeExpiredChat(path) {
  const target = await privateDatabasePath(path, true);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(target);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000');
    db.prepare('DELETE FROM dialogs WHERE expiresAt <= ?').run(Date.now());
  } finally { db.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== '--purge-expired') throw new Error();
    await purgeExpiredChat(process.env.CHAT_DATABASE_PATH);
  } catch {
    console.error('Очистка базы чата не выполнена. Проверьте CHAT_DATABASE_PATH и параметр --purge-expired.');
    process.exitCode = 1;
  }
}
