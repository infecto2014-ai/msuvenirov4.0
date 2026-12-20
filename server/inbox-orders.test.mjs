import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { startInbox } from './inbox.mjs';
import { createOrderServer } from './orders.mjs';

test('кабинет читает принятые заявки и только их файлы после входа, без копирования в чат', async () => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'orders-inbox-'));
  const dataDir = join(dir, 'orders');
  const origin = 'https://workshop.example';
  const bridgeKey = randomBytes(32).toString('hex');
  const password = randomUUID();
  await writeFile(join(dir, 'operator-password'), password);
  const intake = await createOrderServer({ origin, dataDir, bridgeKey, retentionDays: 2, mailer: {} });
  intake.listen(0, '127.0.0.1');
  await once(intake, 'listening');
  const local = 'http://127.0.0.1:' + intake.address().port + '/internal/orders';
  const record = async ({ age = 50, sent = true, storedAs = 'attachment-1.txt' } = {}) => {
    const id = randomUUID(), at = Date.now() - age;
    const path = join(dataDir, [at, at + 864000000, id].join('-'));
    await mkdir(path);
    await writeFile(join(path, 'order.json'), JSON.stringify({ id, comment: 'Вопрос', contact: 'a@example.org',
      contactMethod: 'email', estimate: [], consent: { confirmed: true },
      attachments: [{ name: 'макет.txt', size: 3, storedAs }] }));
    await writeFile(join(path, 'attachment-1.txt'), 'abc');
    if (sent) await writeFile(join(path, '.sent'), 'a'.repeat(64));
    return { id, path };
  };
  const existing = await record();
  const expired = await record({ age: 3 * 86400000 });
  const incomplete = await record({ sent: false });
  const inbox = await startInbox({
    CREDENTIALS_DIRECTORY: dir, CHAT_ORIGIN: origin, CHAT_DATABASE_PATH: join(dir, 'inbox.sqlite'),
    CHAT_ADMIN_SECRET: randomBytes(32).toString('hex'), CHAT_PORT: '0',
    ORDER_BRIDGE_KEY: bridgeKey, ORDER_BRIDGE_PORT: String(intake.address().port),
  });
  const base = 'http://127.0.0.1:' + inbox.address().port + '/operator/api/';
  const get = (path, headers) => fetch(base + 'orders' + path, { headers });
  const path = '/' + existing.id;
  const download = path + '/files/1';
  try {
    expect((await fetch(local)).status).toBe(404);
    expect((await fetch(local, { headers: { authorization: 'Bearer ' + '0'.repeat(64) } })).status).toBe(404);
    const events = await fetch(local + '/recent', { headers: { authorization: 'Bearer ' + bridgeKey } });
    expect((await events.json()).events).toEqual([{ id: existing.id, at: expect.any(Number) }]);
    for (const suffix of ['', path, download]) {
      expect((await get(suffix, { 'x-workshop-operator': bridgeKey })).status).toBe(401);
    }
    const login = await fetch(base + 'login', { method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'pavel', password }) });
    const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
    expect((await get(download, { ...headers, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    const { orders, version } = await (await get('', headers)).json();
    expect(orders.map(o => o.id)).toEqual([existing.id]);
    expect(await (await get('?version=' + version, headers)).json()).toEqual({ version });
    const detail = await (await get(path, headers)).json();
    expect(detail.attachments).toEqual([{ name: 'макет.txt', size: 3 }]);
    expect(detail).not.toHaveProperty('consent');
    const response = await get(download, headers);
    expect(response.headers.get('content-disposition')).toContain(encodeURIComponent('макет.txt'));
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.text()).toBe('abc');
    const unsafe = await record({ storedAs: '../order.json' });
    for (const suffix of ['/recent', '/' + expired.id, '/' + incomplete.id, '/' + unsafe.id + '/files/1',
      path + '/files/2', path + '/files/order.json', path + '/files/1?name=other']) {
      expect((await get(suffix, headers)).status).toBe(404);
    }
    expect((await (await get('?version=' + version, headers)).json()).orders).toHaveLength(2);
    await rm(existing.path, { recursive: true });
    expect((await get(download, headers)).status).toBe(404);
    await fetch(base + 'logout', { method: 'POST', headers: { origin, ...headers } });
    expect((await get('/' + unsafe.id, headers)).status).toBe(401);
  } finally {
    for (const server of [inbox, intake]) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await rm(dir, { recursive: true, force: true });
  }
});
