import { dev } from 'astro';
import { once } from 'node:events';
import { join } from 'node:path';
import { createChat } from '../server/chat.mjs';
import { createOrderServer } from '../server/orders.mjs';
import { apiPort, botId, dataDir, openSimulator, operatorChatId, operatorUserId, origin } from './chat-mock.mjs';

process.env.WORKSHOP_CHAT_LOCAL = '1';
process.env.PUBLIC_ORDER_INTAKE_ENABLED = 'false';
process.env.ASTRO_TELEMETRY_DISABLED = '1';
let site;
let api;
let simulator;
let chat;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await site?.stop();
  if (api?.listening) await new Promise(resolve => api.close(resolve));
  else chat?.close();
  simulator?.close();
}

try {
  site = await dev({
    server: { host: '127.0.0.1', port: 4321 },
    devToolbar: { enabled: false },
    vite: {
      cacheDir: 'node_modules/.vite-chat-local',
      server: { strictPort: true, proxy: { '/api/chat/': `http://127.0.0.1:${apiPort}` } },
    },
  });
  if (site.address.port !== 4321) throw new Error('Порт сайта занят.');
  simulator = openSimulator(true);
  chat = await createChat({
    origin, databasePath: join(dataDir, 'conversations.sqlite'), transport: simulator.transport,
    operatorChatId, operatorUserId, botId, webhookSecret: simulator.secret,
  });
  api = await createOrderServer({origin, dataDir: join(dataDir, 'order-test'), retentionDays: 1, chat});
  api.listen(apiPort, '127.0.0.1');
  await once(api, 'listening');
  console.log(`Локальная имитация готова: ${origin}/. Используйте вымышленные сообщения.`);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch {
  console.error('Локальный чат не запущен. Проверьте Node.js, права на временный каталог и порты 4321 и 4319.');
  await stop();
  process.exitCode = 1;
}
