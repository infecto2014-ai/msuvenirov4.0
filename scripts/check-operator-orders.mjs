import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const { chromium, webkit } = createRequire(import.meta.url)(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const ui = new URL('../deploy/operator-ui/', import.meta.url);

const id = '12345678-0000-4000-8000-000000000001';
const order = { id, contactMethod: 'email', contact: 'test@example.org', at: Date.now(),
  title: 'Печать на футболках', files: 2, items: 1, comment: 'Можно забрать в пятницу?\nНужны размеры M и L.',
  estimate: [{ title: 'Печать на футболках', details: 'Белые, размеры M и L', qty: 2, total: 0, individual: true }],
  attachments: [{ name: 'Эскиз для печати.pdf', size: 560000 }, { name: 'макет_'.repeat(20) + '.png', size: 9000000 }] };
const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json' };

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let locked = false, added = false;
    server.on('request', async (req, res) => {
      const url = new URL(req.url, origin);
      function send({ status = 200, json, headers, body, contentType = 'application/json' }) {
        res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store', ...headers });
        res.end(json ? JSON.stringify(json) : body);
      }
      if (url.origin !== origin || !url.pathname.startsWith('/operator/')) return send({ status: 404 });
      const name = url.pathname.slice('/operator/'.length);
      if (name.startsWith('api/') && locked) return send({ status: 401, json: {} });
      if (name === 'api/dialogs') return send({ json: { dialogs: [] } });
      if (name === 'api/orders') {
        const orders = [order, { ...order, id: '2' + id.slice(1), contact: '@example', files: 0, items: 0, title: '<b>Тест</b>' }];
        if (added) orders.unshift({ ...order, id: '3' + id.slice(1) });
        const version = (added ? 'a' : 'b').repeat(64);
        return send({ json: url.searchParams.get('version') === version ? { version } : { version, orders } });
      }
      if (name === 'api/orders/' + id) return send({ json: order });
      if (name === 'api/orders/' + id + '/files/1') return send({
        headers: { 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(order.attachments[0].name) },
        contentType: 'application/octet-stream', body: 'mock',
      });
      if (!/^(brand\/)?[\w.-]*$/.test(name)) return send({ status: 404 });
      const file = name || 'index.html';
      return send({ body: await readFile(new URL(file, ui)), contentType: types[extname(file)] });
    });
    const fit = async () => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('html,#orders,#order-body,.order-tools')]
        .every(el => el.scrollWidth <= el.clientWidth + 1)));
    };
    for (const width of [320, 360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(origin + '/operator/');
      await page.waitForSelector('.order-row');
      await fit();
      assert.equal(await page.locator('#orders b').count(), 0);
      if (process.env.OPERATOR_SCREEN_DIR && [360, 1440].includes(width)) {
        await page.screenshot({ path: process.env.OPERATOR_SCREEN_DIR + '/list-' + width + '.png' });
      }
      await page.fill('#order-search', '12345678');
      assert.equal(await page.locator('.order-row').count(), 1);
      await page.fill('#order-search', '');
      await page.click('#with-files');
      assert.equal(await page.locator('.order-row').count(), 1);
      await page.locator('.order-row').press('Enter');
      await page.waitForSelector('.order-files a');
      assert.ok(await page.locator('#order-heading').evaluate(el => el === document.activeElement));
      assert.equal(await page.locator('.order-contact a').getAttribute('href'), 'mailto:test@example.org');
      assert.ok((await page.textContent('.order-estimate')).includes('Индивидуальный расчёт'));
      assert.equal(await page.locator('#order-list').isVisible(), width >= 768);
      await fit();
      if (width >= 768) assert.equal(await page.locator('.order-row').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(23, 23, 23)');
      if (process.env.OPERATOR_SCREEN_DIR && [360, 768, 1440].includes(width)) {
        await page.screenshot({ path: process.env.OPERATOR_SCREEN_DIR + '/orders-' + width + '.png' });
      }
      if (width === 360) {
        const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.order-files a').first().click()]);
        assert.equal(file.suggestedFilename(), order.attachments[0].name);
      }
      if (width < 768) await page.click('#order-back');
      await page.click('#inbox-heading');
      assert.ok(await page.locator('#list-status').isVisible());
    }
    await page.goto(origin + '/operator/?order=' + id);
    await page.waitForSelector('.order-files a');
    await page.waitForSelector('.order-row');
    added = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForSelector('#new-order');
    locked = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForSelector('#login-form');
    assert.equal(await page.textContent('#order-body'), '');
    assert.equal(await page.textContent('#orders'), '');
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'orders OK');
  } finally { server.close(); await browser.close(); }
}
