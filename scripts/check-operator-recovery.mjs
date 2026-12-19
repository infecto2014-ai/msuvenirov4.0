import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const ui = new URL('../deploy/operator-ui/', import.meta.url);
const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json' };
const id = '12345678-0000-4000-8000-000000000001';
let failScript = true, state = 'down', replies = 0, requests = 0;
const server = createServer(async (req, res) => {
  const name = req.url.split('?')[0].replace(/^\/operator\//, '') || 'index.html';
  const reply = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  if (name === 'api/dialogs') {
    requests++;
    if (state === 'down') return reply(503, {});
    if (state === 'locked') return reply(401, {});
    if (state === 'slow') return;
    return reply(200, { dialogs: [{ id, label: 'Тест', lastText: 'Вопрос', lastId: 1 }] });
  }
  if (name === 'api/dialogs/' + id) {
    if (req.method === 'POST') replies++;
    return reply(state === 'thread' ? 503 : 200, { messages: [{ id: 1, role: 'client', text: 'Вопрос' }] });
  }
  if (name === 'app.js' && failScript) {
    failScript = false;
    return reply(503, {});
  }
  if (!/^(brand\/)?[\w-]+\.[\w]+$/.test(name)) return reply(404, {});
  try {
    const body = await readFile(new URL(name, ui));
    res.writeHead(200, {
      'Content-Type': types[extname(name)], 'Cache-Control': 'private, no-cache',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
    });
    res.end(body);
  } catch { reply(404, {}); }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port + '/operator/?dialog=' + id;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const visible = selector => page.locator(selector).waitFor({ state: 'visible' });
  const hidden = selector => page.locator(selector).waitFor({ state: 'hidden' });
  await page.goto(url);
  await visible('#retry');
  assert.ok(requests > 0 && !failScript);
  state = 'ok';
  await page.click('#retry');
  await visible('#reply');
  await hidden('#recovery');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.fill('#reply', 'Черновик');
  await context.setOffline(true);
  await visible('#recovery');
  assert.equal(await page.textContent('#connection'), 'Нет сети');
  state = 'thread';
  await context.setOffline(false);
  await page.waitForFunction(() => document.querySelector('#thread-status').textContent.includes('Не удалось'));
  await visible('#retry');
  state = 'ok';
  await hidden('#recovery');
  assert.equal(await page.inputValue('#reply'), 'Черновик');
  assert.equal(replies, 0);
  for (const width of [320, 360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const keys = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(n => n.startsWith('msuv-operator-static-')));
    return (await cache.keys()).map(request => request.url);
  });
  assert.ok(keys.some(k => k.endsWith('/operator/app.js')));
  assert.ok(keys.every(k => !k.includes('/api/') && !k.includes('?') && !k.includes(id)));
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto(url);
  await hiddenWorkspace(offline);
  await offline.close();
  state = 'slow';
  await context.setOffline(false);
  await visible('#retry');
  state = 'locked';
  await page.click('#retry');
  await visible('#login-form');
  await hidden('#workspace');
  assert.equal(await page.inputValue('#reply'), '');
  assert.equal(await page.locator('#messages').innerText(), '');
  assert.equal(replies, 0);
  assert.deepEqual(errors, []);
  console.log('OK: script retry, 503, offline, drafts, cache isolation, timed retry, 401');
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}

async function hiddenWorkspace(page) {
  await page.getByText(/Нет сети/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
  assert.equal(await page.isVisible('#workspace'), false);
  assert.equal(await page.locator('#messages').innerText(), '');
}
