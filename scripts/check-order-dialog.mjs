import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOrderServer } from '../server/orders.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
// Run against a local Astro dev process with PUBLIC_ORDER_INTAKE_ENABLED=true.
const origin = 'http://127.0.0.1:' + Number(process.env.ORDER_QA_PORT || 4398);
const dir = await mkdtemp(join(await realpath(tmpdir()), 'order-dialog-'));
let rejectMail = false;
const received = [];
const service = await createOrderServer({
  origin, dataDir: dir, retentionDays: 1,
  mailer: { isReady: async () => true, async send(order, files) {
    if (rejectMail) throw new Error('Test transport unavailable');
    received.push({ order, files: await Promise.all(files.map(file => readFile(file.path))) });
  } },
});
service.listen(0,'127.0.0.1');
await once(service, 'listening');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  context.setDefaultTimeout(8000);
  const errors = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname !== '/api/orders') return route.continue();
    // Forward solely to the isolated backend. Its mail transport only captures in memory.
    const response = await fetch('http://127.0.0.1:' + service.address().port + '/api/orders', {
      method: 'POST', headers: { origin, 'content-type': route.request().headers()['content-type'] },
      body: route.request().postDataBuffer(),
    });
    return route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.locator('[data-cookie-choice="off"]').click();
  const dialog = page.locator('dialog.order');
  const submit = dialog.getByRole('button', { name: /Отправить заявку/ });
  const contact = dialog.locator('input[name=contact]');
  const agree = dialog.locator('input[name=consent]');
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true });
  const open = async () => {
    await page.locator('[data-order]:visible').first().click();
    await dialog.waitFor({state:'visible'});
  };

  for (const width of [1440, 1024, 768, 360]) {
    await page.setViewportSize({ width, height: 820 });
    await open();
    assert.equal(await dialog.locator('h2').first().textContent(), 'Обсудить заказ');
    assert.equal(await agree.isChecked(), false);
    assert.match(await dialog.locator('.order-message .order-label').textContent(), /Что хотите напечатать/);
    assert.equal(await dialog.locator('input[name=contact]:visible').count(), 1);
    assert.equal(await dialog.locator('[name=name]').count(), 0);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.ORDER_SHOT_DIR && [360,1440].includes(width)) await page.screenshot({path:join(process.env.ORDER_SHOT_DIR,'order-'+width+'.png')});
    const box = await dialog.boundingBox();
    assert.ok(box.x >= -1 && box.x + box.width <= width + 1);
    if (width === 360) {
      assert.ok(box.y >= -1 && box.y + box.height <= 821);
      assert.ok(await contact.isVisible() && await submit.isVisible());
      await contact.focus();
      await page.setViewportSize({ width, height: 430 });
      await page.waitForFunction(() => document.querySelector('dialog.order').style.getPropertyValue('--order-height') === '430px');
      const cross = await close.boundingBox();
      assert.ok(cross.y >= 0 && cross.y + cross.height < 430);
      await close.click();
    } else {
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 2);
      await page.keyboard.press('Escape');
    }
    await dialog.waitFor({state:'hidden'});
  }
  await page.setViewportSize({ width: 1440, height: 920 });
  const attach = (name, data) => dialog.locator('input[type=file]').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(data),
  });
  const done = dialog.getByText('Заявка отправлена', { exact: true });
  const email = 'client@example.test';
  await open();
  await contact.fill(email);
  await attach('unsupported.xyz', 'wrong type');
  await dialog.getByText(/Этот формат не поддерживается/).waitFor();
  await attach('idea.txt', 'Print sample');
  await dialog.getByText('idea.txt', { exact: true }).waitFor();
  await submit.click();
  assert.equal(await agree.getAttribute('aria-invalid'), 'true');
  assert.equal(received.length, 0);
  await agree.check();
  rejectMail = true;
  const failed = page.waitForResponse(res => res.url().endsWith('/api/orders') && res.status() === 503);
  await submit.click();
  await failed;
  assert.equal(await contact.inputValue(), email);
  rejectMail = false;
  await submit.click();
  await done.waitFor();
  assert.equal(received.at(-1).order.contact, email);
  assert.equal(received.at(-1).files[0].toString(), 'Print sample');
  await close.click();

  const openQuote = async () => {
    await page.goto(origin + '/korporativnym-klientam');
    await page.locator('astro-island:not([ssr]) dialog.order').waitFor({ state: 'attached' });
    await page.locator('[data-corporate-inquiry]:visible').filter({ hasText: 'Запросить КП' }).first().click();
    await dialog.waitFor({ state: 'visible' });
  };
  const standalone = dialog.locator('.order-scope input');
  await openQuote();
  assert.equal(await standalone.count(), 0);
  await close.click();
  await page.goto(origin + '/pechat-na-futbolkah');
  const calc = page.locator('#tshirt-calc');
  await calc.getByRole('button', { name: /Добавить принт/ }).click();
  await calc.getByRole('button', { name: 'На плечах', exact: true }).click();
  await calc.locator('#stc-qty').fill('10');
  await calc.locator('.tc-order').click();
  const summary = dialog.locator('.order-items summary');
  assert.match(await summary.innerText(), /10/);
  assert.match(await summary.innerText(), /плеч/i);
  await attach('draft.txt', 'Saved file');
  await dialog.getByText('draft.txt', { exact: true }).waitFor();
  await close.click();

  await openQuote();
  await dialog.getByText('draft.txt', { exact: true }).waitFor();
  await agree.check();
  await standalone.check();
  assert.equal(await agree.isChecked(), false);
  assert.equal(await summary.count(), 0);
  assert.equal(await dialog.locator('.order-files li').count(), 0);
  await attach('quote.txt', 'Only quote');
  await contact.fill(email);
  await agree.check();
  await submit.click();
  await done.waitFor();
  assert.equal(received.at(-1).order.kind, 'compact');
  assert.deepEqual(received.at(-1).order.estimate, []);
  assert.deepEqual(received.at(-1).files.map(file => file.toString()), ['Only quote']);
  await close.click();

  await openQuote();
  await dialog.getByText('draft.txt', { exact: true }).waitFor();
  assert.equal(await standalone.isChecked(), false);
  assert.match(await summary.innerText(), /10/);
  await contact.fill('+7 900 000-00-00');
  await agree.check();
  await submit.click();
  await done.waitFor();
  assert.equal(received.at(-1).order.contactMethod, 'phone');
  assert.equal(received.at(-1).order.estimate[0].qty, 10);
  assert.deepEqual(received.at(-1).files.map(file => file.toString()), ['Saved file']);
  assert.equal(received.length, 3);
  assert.deepEqual(errors, []);
  console.log('Проверены четыре ширины, два способа связи, согласие, повтор, вложения и оба варианта запроса КП.');
} finally {
  await browser.close();
  await new Promise(resolve => service.close(resolve));
  await rm(dir,{recursive:true,force:true});
}
