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
    assert.equal(await dialog.locator('h2').first().innerText(), 'Обсудить заказ');
    assert.equal(await agree.isChecked(), false);
    assert.equal(await dialog.getByText('Что хотите напечатать?', {exact:true}).count(), 1);
    assert.equal(await dialog.locator('input[name=contact]:visible').count(), 1);
    assert.equal(await dialog.locator('[name=name]').count(), 0);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.ORDER_SHOT_DIR && [360,1440].includes(width)) await page.screenshot({path:join(process.env.ORDER_SHOT_DIR,'order-'+width+'.png')});
    const box = await dialog.boundingBox();
    assert.ok(box.x >= -1 && box.x + box.width <= width + 1);
    if (width === 360) {
      assert.ok(box.height >= 820 * .85);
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
  for (const [method, value, responseText] of [
    ['telegram','@order_example','Ответим в Telegram'],
    ['max','https://max.ru/u/qa_example','Ответим в MAX'],
    ['email','client@example.test','Ответим по почте'],
  ]) {
    await open();
    await dialog.locator('label').filter({ has: page.locator('input[value="' + method + '"]') }).click();
    await contact.fill(value);
    if (method === 'telegram') {
      await dialog.locator('input[type=file]').setInputFiles({name:'idea.txt', mimeType:'text/plain',buffer:Buffer.from('Print sample')});
      await submit.click();
      assert.equal(await agree.getAttribute('aria-invalid'), 'true');
      assert.equal(received.length, 0);
    } else {
      await dialog.locator('textarea').fill('Тестовое описание печати');
    }
    await agree.check();
    if (method === 'telegram') {
      rejectMail = true;
      const failed = page.waitForResponse(res => res.url().endsWith('/api/orders') && res.status() === 503);
      await submit.click();
      await failed;
      assert.equal(await contact.inputValue(), value);
      rejectMail = false;
    }
    await submit.click();
    await dialog.getByText(responseText, {exact:false}).waitFor();
    assert.equal(received.at(-1).order.contact, value);
    if (method === 'telegram') assert.equal(received.at(-1).files[0].toString(), 'Print sample');
    await close.click();
  }
  await page.goto(origin + '/pechat-na-futbolkah');
  const calc = page.locator('#tshirt-calc');
  await calc.getByRole('button',{name:'Добавить принт'}).click();
  await calc.getByRole('button',{name:'На левом плече'}).click();
  await calc.getByRole('spinbutton',{name:'Тираж, штук'}).fill('10');
  await calc.locator('.tc-order').click();
  await dialog.getByText('Что добавить к заказу?',{exact:true}).waitFor();
  const summary = await dialog.locator('summary').innerText();
  assert.match(summary,/10/);
  assert.match(summary,/на левом плече/i);
  await dialog.locator('label').filter({has:page.locator('input[value="phone"]')}).click();
  await contact.fill('+7 900 000-00-00');
  await agree.check();
  await submit.click();
  await dialog.getByText('Заявка отправлена',{exact:true}).waitFor();
  assert.equal(received.at(-1).order.estimate[0].qty,10);
  assert.equal(received.length,4);
  assert.deepEqual(errors,[]);
  console.log('Четыре канала, смета калькулятора, файл, согласие, повтор после ошибки и четыре размера экрана проверены.');
} finally {
  await browser.close();
  await new Promise(resolve => service.close(resolve));
  await rm(dir,{recursive:true,force:true});
}
