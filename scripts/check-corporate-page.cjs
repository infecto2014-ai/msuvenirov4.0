// Usage: node scripts/check-corporate-page.cjs <page-url> <screenshots-directory>
const { chromium } = require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { join } = require('node:path');
const sharp = require('sharp');

async function checkTitleClearance(page) {
  const subtitle = await page.addStyleTag({ content: '.team-hero-line p { visibility: hidden; }' });
  try {
    const header = page.locator('.team-hero header');
    const headerBox = await header.boundingBox();
    const buttonBox = await header.locator('.team-button').boundingBox();
    const buttonTop = Math.floor(buttonBox.y - headerBox.y);
    const shot = await header.screenshot();
    const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // Include ink outside the H1 line box, especially the feet of Cyrillic Д.
    let lowestInk = -1;
    for (let y = buttonTop - 1; y >= 0 && lowestInk < 0; y--) {
      for (let x = 0; x < info.width; x++) {
        const offset = (y * info.width + x) * info.channels;
        if (data[offset] < 70 && data[offset + 1] < 70 && data[offset + 2] < 70) {
          lowestInk = y;
          break;
        }
      }
    }
    assert.ok(lowestInk >= 0 && buttonTop - lowestInk - 1 >= 20, 'Между буквами H1 и кнопкой должно оставаться 20 px');
  } finally { await subtitle.evaluate(style => style.remove()); }
}

async function main() {
  const [url, out] = process.argv.slice(2);
  if (!url || !out) throw new Error('Укажите адрес страницы и каталог снимков.');
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CATALOG_CHROME });
  try {
    for (const width of [1920, 1440, 1024, 768, 360]) {
      const context = await browser.newContext({ viewport: { width, height: width === 360 ? 800 : 900 }, hasTouch: width === 360 });
      const page = await context.newPage();
      const errors = [], forbiddenRequests = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('request', request => {
        if (/mc\.yandex\.|\/api\/orders(?:[/?]|$)/.test(request.url())) forbiddenRequests.push(request.url());
      });
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Только необходимые' }).click();
      await page.evaluate(() => document.fonts.ready);
      await checkTitleClearance(page);
      const question = await page.locator('#directions-title').evaluate(el => {
        const css = getComputedStyle(el);
        return { transform: css.transform, leading: parseFloat(css.lineHeight) / parseFloat(css.fontSize) };
      });
      assert.equal(question.transform, 'none', 'Наклон всего блока сдвигает начало строк');
      assert.ok(question.leading >= 1.3, 'Нужен интервал для верхних и нижних штрихов кириллицы');
      assert.equal((await page.locator('main h1').textContent()).trim(), 'Мерч для команды');
      const actions = page.locator('.team-button');
      await actions.first().click();
      const dialog = page.locator('dialog.order[open]');
      await dialog.waitFor();
      assert.equal(await dialog.getByLabel(/Примерный тираж/).count(), 1);
      assert.equal(await dialog.locator('[name=consent]').isChecked(), false);
      await page.keyboard.press('Escape');
      for (const [index, id] of ['team', 'kits', 'events'].entries()) {
        const option = page.locator('.team-options label').nth(index);
        await option.click();
        const panel = page.locator('[data-panel="' + id + '"]');
        assert.equal(await panel.isVisible(), true);
        const photo = panel.locator('img');
        await photo.scrollIntoViewIfNeeded();
        await page.waitForFunction(id => document.querySelector('[data-panel="' + id + '"] img').naturalWidth > 0, id);
        const cta = panel.locator('[data-order]');
        await cta.click();
        await dialog.waitFor();
        assert.ok((await dialog.locator('.order-product').innerText()).includes(await option.innerText()));
        await dialog.getByLabel(/Примерный тираж/).fill('25');
        await dialog.locator('input[type=date]').fill('2027-01-20');
        await dialog.locator('textarea').fill('Макет для команды');
        await page.keyboard.press('Escape');
        assert.equal(await cta.evaluate(el => el === document.activeElement), true);
      }
      await actions.last().click();
      await dialog.waitFor();
      assert.match(await dialog.locator('.order-product').innerText(), /Для мероприятий/);
      await page.keyboard.press('Escape');
      const first = page.locator('.team-options input').first();
      await first.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('[data-panel=kits]').isVisible(), true);
      await page.locator('.team-options label').first().click();
      await page.locator('.team-faq summary').first().click();
      assert.equal(await page.locator('.team-faq details[open]').count(), 1);
      await page.locator('.team-faq summary').first().click();

      await page.locator('.team-gallery').scrollIntoViewIfNeeded();
      await page.locator('.team-gallery img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
      await page.locator('footer').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1100);
      await page.evaluate(() => { document.activeElement.blur(); window.scrollTo({ top: 0, behavior: 'instant' }); });
      await page.waitForTimeout(300);
      const pixels = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.equal(pixels[0], pixels[1]);
      assert.deepEqual(errors, []);
      assert.deepEqual(forbiddenRequests, []);
      await page.screenshot({ path: join(out, width + '-hero.png') });
      await page.screenshot({ path: join(out, width + '-full.png'), fullPage: true });
      console.log(width + ' px: направления, форма, фокус, FAQ, изображения и ширина в порядке');
      await context.close();
    }
    const staticPage = await browser.newPage({ javaScriptEnabled: false });
    await staticPage.goto(url);
    assert.equal(await staticPage.locator('.team-panel:visible').count(), 3);
    assert.match(await staticPage.locator('.team-button').first().getAttribute('href'), /^tel:/);
    await staticPage.locator('.team-faq summary').first().click();
    assert.equal(await staticPage.locator('.team-faq details[open] p').isVisible(), true);
    await staticPage.close();
    const reduced = await browser.newPage({ reducedMotion: 'reduce' });
    await reduced.goto(url);
    assert.equal(await reduced.locator('.team-panel img').first().evaluate(img => getComputedStyle(img).animationName), 'none');
    console.log('Без JS доступны все три направления и FAQ. При reduced-motion фото статично.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
