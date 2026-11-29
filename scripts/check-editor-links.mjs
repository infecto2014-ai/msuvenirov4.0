// Run against Astro dev. Playwright and Chromium come from the QA environment.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = Number(process.env.ORDER_QA_PORT || 5181);
const prefix = process.env.EDITOR_QA_BASE_PATH || '';
const base = 'http://127.0.0.1:' + port + prefix;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [1440, 1024, 768, 375, 360]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 768, reducedMotion: 'reduce' });
    await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      const url = msg.location().url;
      if (msg.type() === 'error' && (!url || url.startsWith(base))) errors.push(msg.text());
    });
    page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    await page.goto(base + '/pechat-na-futbolkah');
    const tee = page.getByRole('link', { name: 'Открыть в конструкторе', exact: true });
    await page.locator('astro-island:not([ssr]) #tshirt-calc').waitFor();
    const black = page.getByRole('button', { name: 'Чёрный', exact: true });
    if (width < 768) await black.tap(); else await black.click();
    assert.equal(new URL(await tee.getAttribute('href'), base).searchParams.get('color'), 'black');
    assert.equal(await page.locator('[data-selection-editor]').getAttribute('href'), await tee.getAttribute('href'));
    await tee.focus();
    await page.keyboard.press('Enter');
    await page.locator('#konstruktor.kz .kz-prodchip').waitFor();
    assert.match(new URL(page.url()).search, /color=black/);
    assert.equal(await page.getByRole('link', { name: 'Вернуться к товару' }).getAttribute('href'), prefix + '/pechat-na-futbolkah');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(base + '/pechat-na-kruzhkah');
    await page.locator('astro-island:not([ssr]) [data-group="variant"] select').waitFor();
    const select = page.locator('[data-group="variant"] select');
    const mug = page.getByRole('link', { name: 'Открыть в конструкторе', exact: true });
    await select.selectOption('glitter');
    assert.equal(await mug.count(), 0);
    await select.selectOption('white');
    await mug.click();
    await page.locator('#konstruktor.kz .kz-prodchip').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('product'), 'mug');
    const back = page.getByRole('link', { name: 'Вернуться к товару' });
    await back.click();
    await page.waitForURL('**/pechat-na-kruzhkah');
    if (width === 1440 || width === 375) {
      await page.goto(base + '/');
      if (width === 1440) {
        await page.locator('.desktop-catalog > summary').click();
      } else {
        await page.locator('.mobile-menu > summary').click();
        await page.locator('.mobile-panel > details > summary').click();
        await page.locator('.mobile-group > summary').filter({ hasText: 'Подарки и сувениры' }).click();
      }
      await page.getByRole('link', { name: 'Конструктор', exact: true }).click();
      await page.locator('#konstruktor.kz[data-product="tshirt"]').waitFor();
      await page.getByRole('link', { name: 'Смета', exact: true }).click();
      const form = page.locator('dialog.order[open]');
      await form.waitFor();
      assert.equal(await form.locator('.order-item').count(), 0);
      await form.locator('.order-close').click();
      await page.locator('#konstruktor.kz .kz-prodchip').waitFor();
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width + ' px · футболка, цвет, кружка, клавиатура и возврат');
  }
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(base + '/konstruktor');
  assert.equal(await page.locator('#konstruktor noscript a').isVisible(), true);
  await context.close();
} finally {
  await browser.close();
}

