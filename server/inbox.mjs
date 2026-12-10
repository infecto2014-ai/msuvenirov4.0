import { once } from 'node:events';
import { lstat, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChat } from './chat.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));

async function privateDatabasePath(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Проверьте путь базы чата.');
  const target = resolve(path);
  const directory = dirname(target);
  const inProject = relative(await realpath(project), target);
  if (!(inProject.startsWith('..' + sep) || isAbsolute(inProject)) || directory !== await realpath(directory)) {
    throw new Error('Для чата нужен отдельный закрытый каталог.');
  }
  const dir = await lstat(directory);
  const privateToService = stat => !process.getuid || (stat.uid === process.getuid() && !(stat.mode & 0o077));
  if (!dir.isDirectory() || !privateToService(dir)) throw new Error('Проверьте владельца и права каталога чата.');
  const file = await lstat(target).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (file && (!file.isFile() || file.nlink !== 1 || !privateToService(file))) {
    throw new Error('Проверьте владельца и права базы чата.');
  }
  return target;
}

export async function startInbox(env) {
  const port = env.CHAT_PORT ?? '4332';
  if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Error('Проверьте локальный порт чата.');
  const chat = await createChat({
    mode: 'inbox', origin: env.CHAT_ORIGIN, adminSecret: env.CHAT_ADMIN_SECRET,
    databasePath: await privateDatabasePath(env.CHAT_DATABASE_PATH),
  });
  const server = createServer(chat.handle);
  server.once('close', chat.close);
  try {
    server.listen(Number(port), '127.0.0.1');
    await once(server, 'listening');
    return server;
  } catch (error) {
    chat.close();
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = await startInbox(process.env);
    const stop = () => server.close();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch {
    console.error('Чат не запущен. Проверьте конфигурацию, права базы и локальный порт.');
    process.exitCode = 1;
  }
}
