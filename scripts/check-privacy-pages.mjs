import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const output = resolve('preview-dist');
for (const name of (await readdir(output)).filter(name => name.endsWith('.html'))) {
  const html = await readFile(resolve(output, name), 'utf8');
  const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] ?? '';
  for (const href of ['/privacy', '/consent', '/cookies', '/privacy#operator']) {
    assert.ok(footer.includes('href="' + href + '"'), name + ' ' + href);
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const errors = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://preview.test') {
      errors.push('Внешний запрос: ' + url.hostname);
      return route.abort();
    }
    let path = resolve(output, '.' + url.pathname);
    if (!path.startsWith(output + sep)) return route.abort();
    if (!extname(path)) path += '.html';
    const bytes = await readFile(path).catch(() => null);
    return route.fulfill({ status: bytes ? 200 : 404, contentType: types[extname(path)], body: bytes ?? '' });
  });
  const page = await context.newPage();
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  for (const width of [1440, 1024, 768, 360]) {
    await page.setViewportSize({ width, height: 820 });
    for (const slug of ['privacy', 'consent', 'cookies']) {
      const result = await page.goto('http://preview.test/' + slug);
      assert.equal(result.status(), 200);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('article[data-legal-document] h1').count(), 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ' ' + slug);
    }
  }
  assert.deepEqual(errors, []);
  console.log('Все страницы содержат правовые ссылки. 12 проверок юридических страниц в Chromium прошли.');
} finally {
  await browser.close();
}
