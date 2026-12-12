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
    await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' });
    await page.locator('[data-cookie-choice="off"]').click();
    const tee = page.getByRole('link', { name: 'Примерить дизайн' });
    await page.locator('astro-island:not([ssr]) #tshirt-calc').waitFor();
    await page.locator('[data-group="shirt-color"] summary').click();
    const black = page.getByRole('button', { name: 'Чёрный', exact: true });
    if (width < 768) await black.tap(); else await black.click();
    assert.equal(new URL(await tee.getAttribute('href'), base).searchParams.get('color'), 'black');
    assert.equal(await page.locator('[data-selection-editor]').getAttribute('href'), await tee.getAttribute('href'));
    await tee.focus();
    await page.keyboard.press('Enter');
    await page.locator('#konstruktor.kz[data-product="tshirt"]').waitFor();
    assert.match(new URL(page.url()).search, /color=black/);
    if (width < 860) await page.getByRole('button', { name: 'Цвет изделия', exact: true }).click();
    const palette = page.getByRole('group', { name: 'Цвет изделия' });
    await palette.getByRole('button', { name: 'чёрный', pressed: true }).waitFor();
    const yellow = palette.getByRole('button', { name: 'жёлтый', exact: true });
    await yellow.press('Enter');
    assert.equal(await yellow.evaluate(el => el === document.activeElement), true);
    assert.equal(await palette.getByRole('button', { pressed: true }).getAttribute('aria-label'), 'жёлтый');
    const productReturn = await page.getByRole('link', { name: 'Вернуться на сайт' }).getAttribute('href');
    assert.equal(new URL(productReturn, base).href, base + '/pechat-na-futbolkah');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(base + '/pechat-na-kruzhkah');
    const variant = page.locator('astro-island:not([ssr]) details[data-group="variant"]');
    const mug = page.getByRole('link', { name: 'Примерить дизайн' });
    await variant.locator('summary').click();
    await variant.locator('button[value="glitter"]').click();
    assert.equal(await mug.count(), 0);
    await variant.locator('summary').click();
    await variant.locator('button[value="white"]').click();
    await mug.click();
    await page.locator('#konstruktor.kz .kz-prodchip').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('product'), 'mug');
    const back = page.getByRole('link', { name: 'Вернуться на сайт' });
    await back.click();
    await page.waitForURL('**/pechat-na-kruzhkah');
    if (width === 1440 || width === 375) {
      await page.goto(base + '/');
      const headerEditor = page.locator('header').getByRole('link', { name: 'Конструктор заказов', exact: true });
      assert.equal(await headerEditor.getAttribute('href'), prefix + '/konstruktor');
      await headerEditor.click();
      await page.locator('#konstruktor.kz[data-product="tshirt"]').waitFor();
      await page.getByRole('link', { name: 'Смета', exact: true }).click();
      const form = page.locator('dialog.order[open]');
      await form.waitFor();
      assert.equal(await form.locator('.order-item').count(), 0);
      await form.locator('.order-close').click();
      await page.locator('#konstruktor.kz .kz-prodchip').waitFor();
      await page.goto(base + '/konstruktor?product=notebook-a5&color=black');
      await page.getByRole('button', { name: 'Задняя обложка', exact: true }).click();
      const cover = page.locator('.kz-svg image[href$="/notebook-black.webp"]').first();
      await cover.waitFor();
      await cover.evaluate(async el => {
        const image = new Image();
        image.src = el.getAttribute('href');
        await image.decode();
      });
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

