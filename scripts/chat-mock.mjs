// Local Telegram simulator. Only the operator CLI and loopback runner import this module.
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const origin = 'http://127.0.0.1:4321';
export const apiPort = 4319;
// Fictitious local identities. No Telegram account or bot token is used.
export const botId = 900001;
export const operatorUserId = 900002;
export const operatorChatId = operatorUserId;
const day = 86_400_000;
const checkout = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const suffix = createHash('sha256').update(checkout + '\0' + homedir()).digest('hex').slice(0, 20);
export const dataDir = join(await realpath(tmpdir()), 'msuvenirov-chat-' + suffix);

export function openSimulator(start = false) {
  if (start) mkdirSync(dataDir, { mode: 0o700, recursive: true });
  const dir = lstatSync(dataDir);
  if (!dir.isDirectory() || (process.getuid && (dir.uid !== process.getuid() || (dir.mode & 0o077)))) {
    throw new Error('Для имитации нужен закрытый каталог текущего пользователя.');
  }
  const db = new DatabaseSync(join(dataDir, 'simulator.sqlite'));
  db.exec('PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000');
  if (start) {
    db.exec(`CREATE TABLE IF NOT EXISTS inbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS runtime (
      id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL, next TEXT NOT NULL, update_id INTEGER NOT NULL
    );`);
    db.prepare(`INSERT INTO runtime VALUES (1, ?, 'ok', 0)
      ON CONFLICT(id) DO UPDATE SET secret=excluded.secret, next='ok'`).run(randomBytes(32).toString('hex'));
  }
  const purge = () => db.prepare('DELETE FROM inbox WHERE expires <= ?').run(Date.now());
  purge();
  const secret = db.prepare('SELECT secret FROM runtime WHERE id=1').get()?.secret;
  if (!secret) { db.close(); throw new Error('Сначала запустите чат.'); }
  const timer = start ? setInterval(() => {
    try { purge(); }
    catch { console.error('Не удалось очистить истёкшие записи имитатора.'); }
  }, 60_000).unref() : null;
  const chat = { type: 'private', id: operatorChatId };
  const asMessage = ({id, text}) => ({ message_id: id, text, chat, from: {id: botId, is_bot: true} });
  return {
    secret,
    transport: {
      sendMessage({chat_id, text}) {
        if (chat_id !== chat.id) throw new Error('Неизвестный тестовый диалог.');
        db.exec('BEGIN IMMEDIATE');
        let next;
        try {
          ({next} = db.prepare('SELECT next FROM runtime WHERE id=1').get());
          db.exec("UPDATE runtime SET next='ok'; COMMIT");
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        if (next === 'rejected') return {ok: false, error_code: 429};
        const {lastInsertRowid} = db.prepare('INSERT INTO inbox(text, expires) VALUES(?, ?)').run(text, Date.now() + day);
        if (next === 'unknown') throw new Error('Подтверждение имитации потеряно.');
        return {ok: true, result: asMessage({id: Number(lastInsertRowid), text})};
      },
    },
    list() { return db.prepare('SELECT id, text FROM inbox ORDER BY id').all().map(asMessage); },
    next(mode) {
      if (!['ok', 'rejected', 'unknown'].includes(mode)) throw new Error('Неизвестный режим.');
      db.prepare('UPDATE runtime SET next=?').run(mode);
    },
    async reply(id, text) {
      if (!text.trim() || text.length > 1500) throw new Error('Ответ должен содержать от 1 до 1500 символов.');
      const source = db.prepare('SELECT id, text FROM inbox WHERE id=?').get(id);
      if (!source) throw new Error('Сообщение отсутствует или истекло.');
      const {update_id} = db.prepare('UPDATE runtime SET update_id=update_id+1 RETURNING update_id').get();
      const response = await fetch(`http://127.0.0.1:${apiPort}/api/chat/webhook`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret},
        body: JSON.stringify({update_id, message: {
          message_id: update_id, chat, from: {id: operatorUserId, is_bot: false},
          reply_to_message: asMessage(source), text,
        }}),
      });
      if (!response.ok) throw new Error('Локальный webhook отклонил запрос.');
    },
    close() {
      clearInterval(timer);
      if (start) db.exec("UPDATE runtime SET secret='', next='ok'");
      db.close();
    },
  };
}
