// Use QA_BASE, CATALOG_PLAYWRIGHT and CATALOG_CHROME as in the other catalog checks.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const origin = process.env.QA_BASE || 'http://127.0.0.1:4338';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CATALOG_CHROME });
  try {
    for (const width of [360, 768, 1024, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
      await page.goto(origin + '/price');
      const search = page.locator('.price-find input');
      const qty = page.locator('.price-qty input');
      const status = page.locator('.price-status');
      await search.waitFor();
      const sections = page.locator('.price-list section:visible');
      const total = await sections.count();
      assert.ok(total > 1);
      const details = page.locator('#kruzhki .price-more');
      await details.locator('summary').press('Enter');
      for (const [query, id] of [
        ['печать на кружках', 'kruzhki'], ['печать на футболках', 'futbolki'],
        ['листы ДТФ', 'dtf'], ['3д', 'nakleyki'], ['визитка', 'vizitki'],
      ]) {
        await search.fill(query);
        assert.equal(await page.locator('.price-list #' + id).isVisible(), true, query);
        if (width >= 1024) assert.equal(await page.locator('.price-index a:visible').count(), await sections.count());
      }
      await qty.fill('96');
      assert.equal(await page.locator('#vizitki thead .price-match').innerText(), '96 шт');
      await qty.fill('97');
      assert.equal(await page.locator('#vizitki .price-match').count(), 0);
      assert.match(await status.innerText(), /Такого тиража в таблице нет/);
      await qty.fill('0');
      assert.match(await status.innerText(), /целым числом/);
      await search.fill('zzzzzz');
      assert.equal(await sections.count(), 0);
      await search.fill('');
      await qty.fill('');
      assert.equal(await sections.count(), total);
      assert.equal(await details.evaluate(el => el.open), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
