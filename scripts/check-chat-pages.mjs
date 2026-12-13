import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve, sep } from 'node:path';

// Run after preview-rewrite.mjs. Serve only the static build via Playwright.
const base = 'https://infecto2014-ai.github.io/msuvenirov4.0/';
const root = resolve('preview-dist');
const { chromium } = createRequire(import.meta.url)(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [width, path] of [[360, 'pechat-na-futbolkah'], [1440, '']]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    let release;
    const loading = new Promise(done => { release = done; });
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET' || url.pathname.includes('/api/')) errors.push('Unexpected request ' + url.pathname);
      if (!url.href.startsWith(base)) return route.abort();
      let name = decodeURIComponent(url.pathname.slice(new URL(base).pathname.length)) || 'index.html';
      if (request.isNavigationRequest() && !name.endsWith('.html')) name += '.html';
      if (name.startsWith('_astro/chat-preview.')) await loading;
      const file = resolve(root, name);
      if (!file.startsWith(root + sep)) return route.abort();
      return route.fulfill({ path: file }).catch(() => route.abort());
    });
    await page.goto(base + path);
    await page.click('[data-cookie-choice="off"]');
    await page.click('#workshop-chat-open');
    const panel = page.locator('#workshop-chat');
    await panel.getByText('Павел · Демо').waitFor();
    assert.equal(await panel.locator('.chat-demo a').getAttribute('href'), 'https://msuvenirov.ru/#open-chat');
    assert.equal(await panel.locator('.chat-attach').isVisible(), false);
    await panel.locator('.chat-question').first().click();
    const question = panel.locator('.chat-question').first();
    assert.equal(await panel.locator('textarea').inputValue(), await question.getAttribute('data-question'));
    release();
    if (path) {
      const include = panel.locator('#chat-include');
      const toggle = panel.locator('#chat-quote-toggle');
      await include.check();
      await toggle.click();
      assert.equal(await include.isChecked(), false);
      assert.equal(await panel.locator('#chat-preview').isVisible(), false);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      await page.keyboard.press('Escape');
      await page.click('#workshop-chat-open');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      await toggle.click();
      assert.ok(await panel.locator('#chat-preview').isVisible());
      assert.equal(await include.isChecked(), false);
      await include.check();
      await toggle.click();
    }
    await panel.locator('.chat-send').click();
    assert.equal(await panel.locator('article p').first().textContent(), await question.getAttribute('data-question'));
    await panel.getByText('Павел печатает…').waitFor();
    await panel.getByText('Пример ответа').waitFor();
    assert.equal(await panel.locator('article small').filter({ hasText: /Отправлено .*Получено/ }).count(), 2);
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    await page.goto(base + 'konstruktor');
    assert.equal(await page.locator('#workshop-chat-open, #workshop-chat').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS GitHub Pages demo, no API or submissions, editor excluded at', width);
  }
} finally {
  await browser.close();
}
