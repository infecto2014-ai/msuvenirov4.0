// Local Astro dev with PUBLIC_ORDER_INTAKE_ENABLED=true. POSTs are answered in the browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://127.0.0.1:' + (process.env.ORDER_QA_PORT || 5181);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [1440, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const submissions = [];
    await page.route('**/*', async route => {
      const req = route.request();
      if (req.url() === origin + '/api/orders' && req.method() === 'POST') {
        const form = await new Request(req.url(), { method: 'POST', headers: req.headers(), body: req.postDataBuffer() }).formData();
        submissions.push(form);
        const ok = submissions.length === 2;
        return route.fulfill({ status: ok ? 201 : 503, json: { success: ok, error: 'Повторите отправку' } });
      }
      return req.url().startsWith(origin + '/') && req.method() === 'GET' ? route.continue() : route.abort();
    });
    await page.goto(origin + '/konstruktor?product=tshirt');
    await page.locator('#konstruktor.kz[data-product="tshirt"]').waitFor();
    assert.equal(await page.locator('.also-order').count(), 0);
    await page.locator('[data-cookie-choice="off"]').press('Enter');
    for (const [side, fill] of [['front', '#ed1010'], ['back', '#1020ed'], ['left', '#10bf10']]) {
      if (width === 360 && side === 'left') await page.getByRole('button', { name: 'Рукава' }).click();
      await page.locator('[data-side="' + side + '"]').click();
      const data = await page.evaluate(color => {
        const c = document.createElement('canvas');
        c.width = 260;
        c.height = 160;
        const ctx = c.getContext('2d');
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, c.width, c.height);
        return c.toDataURL().split(',')[1];
      }, fill);
      await page.locator('#konstruktor input[type=file][multiple]').setInputFiles({
        name: side + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64'),
      });
      await page.locator('.kz-svg image[href^="data:"]').first().waitFor();
    }
    await page.getByRole('button', { name: 'Оформить заявку' }).click();
    await page.getByText('Цена предварительная.', { exact: false }).first().waitFor();
    await page.getByRole('button', { name: 'Перейти к заявке' }).click();
    const dialog = page.locator('dialog.order[open]');
    await dialog.waitFor();
    // Older estimates have a full document and print files but no saved overview.
    if (width === 360) await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('msuv-order-designs');
      open.onsuccess = () => {
        const tx = open.result.transaction('files', 'readwrite');
        const cursor = tx.objectStore('files').openCursor();
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          const value = entry.value;
          delete value.preview;
          entry.update(value);
          entry.continue();
        };
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    }));
    await dialog.locator('[name=contact]').fill('artwork@example.test');
    await dialog.locator('[name=consent]').check();
    const submit = dialog.getByRole('button', { name: 'Отправить заявку' });
    await submit.click();
    await dialog.getByText('Повторите отправку').waitFor();
    await submit.click();
    await dialog.getByText('Заявка отправлена').waitFor();
    assert.equal(submissions.length, 2);
    for (const form of submissions) {
      const [row] = JSON.parse(form.get('estimate'));
      const files = form.getAll('files');
      assert.equal(row.prints.length, 3);
      assert.equal(files.length, 4);
      const jpg = files.find(f => f.name === row.preview);
      assert.ok(jpg && jpg.type === 'image/jpeg' && jpg.size <= 1024 * 1024);
      const colors = await page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/jpeg;base64,' + data;
        await image.decode();
        const c = document.createElement('canvas');
        c.width = image.width; c.height = image.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return [0, 1, 2, 3].map(i => {
          const w = c.width / 2, h = c.height / 2;
          const pixels = ctx.getImageData(i % 2 * w, Math.floor(i / 2) * h, w, h).data;
          const counts = [0, 0, 0];
          for (let j = 0; j < pixels.length; j += 4) {
            for (let k = 0; k < 3; k++) if (pixels[j+k] > 140 && pixels[j+(k+1)%3] < 65 && pixels[j+(k+2)%3] < 65) counts[k]++;
          }
          return counts;
        });
      }, Buffer.from(await jpg.arrayBuffer()).toString('base64'));
      assert.ok(colors[0][0] > 50 && colors[1][2] > 50 && colors[2][1] > 50, JSON.stringify(colors));
      assert.ok(colors[3].every(count => count < 10));
    }
    assert.deepEqual(errors, []);
    console.log(width + ' px · изображение четырёх сторон, три печатных PNG, повторная отправка');
    await page.close();
  }
} finally {
  await browser.close();
}
