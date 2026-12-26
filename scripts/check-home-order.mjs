// Run against Astro dev or a local static build with Playwright supplied by the QA environment.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://127.0.0.1:' + (process.env.ORDER_QA_PORT || 5181);
const prefix = (process.env.EDITOR_QA_BASE_PATH || '').replace(/\/$/, '');
const base = origin + prefix;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const failures = [];

async function check(test, width, height, options = {}) {
  const name = test.name + ' ' + width + '×' + height;
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: width < 768, reducedMotion: 'reduce', ...options,
  });
  const errors = [];
  await context.route('**/*', route => {
    const req = route.request();
    if (new URL(req.url()).origin === origin && req.method() === 'GET') return route.continue();
    if (req.method() === 'POST' && req.url().includes('/api/orders')) errors.push('Unexpected order request');
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => errors.push(e.message));
  try {
    await test(page);
    assert.deepEqual(errors, []);
    console.log('OK', name);
  } catch (e) {
    failures.push(name);
    console.error(name, e.stack);
  } finally {
    await context.close();
  }
}

async function home(page, dismiss = true) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'astro-dev-toolbar{display:none!important}';
    document.head.append(style);
  });
  if (dismiss) await page.locator('[data-cookie-choice="off"]').click();
}

async function earlyQuantity(page, direct) {
  await home(page);
  let releaseModule;
  const gate = new Promise(resolve => { releaseModule = resolve; });
  const calculator = /\/TshirtCalc(?:\.tsx|\.[\w-]+\.js)(?:\?.*)?$/;
  let intercepted = false;
  await page.route(calculator, async route => {
    intercepted = true;
    await gate;
    await route.continue();
  });
  try {
    if (direct) {
      await page.goto(base + '/pechat-na-futbolkah#tshirt-calc', { waitUntil: 'commit' });
    } else {
      await page.locator('.piece-link').first().press('Enter');
      await page.locator('[data-product-dialog]').getByRole('link', { name: /Подробнее/ }).click({ noWaitAfter: true });
    }
    const input = page.locator('astro-island[ssr] #stc-qty');
    await input.waitFor();
    assert.ok(await page.locator('.garment-options button').first().isDisabled(), 'Размер доступен до загрузки калькулятора');
    assert.ok(await input.isDisabled(), 'Editing before hydration can silently reset quantity');
  } finally {
    releaseModule();
  }
  const qty = page.locator('astro-island:not([ssr]) #stc-qty:enabled');
  assert.ok(intercepted, 'Calculator module was not delayed');
  await page.locator('.garment-options button:enabled').first().waitFor();
  await qty.fill('3');
  await qty.press('Tab');
  assert.equal(await qty.inputValue(), '3');
  assert.match(await page.locator('#tc-result').innerText(), /Итого за\s+3\s+шт/i);
  const amount = await page.locator('.stc-amount strong').innerText();
  if (direct) {
    await page.locator('#tc-result .tc-order').click();
  } else {
    await page.locator('#tc-result').getByText('В корзину', { exact: true }).click();
    await page.locator('.ce-footer a').click();
    await page.locator('.cart-checkout .cart-cta').click();
  }
  const form = page.locator('dialog[open]');
  await form.waitFor();
  assert.deepEqual(await form.locator('input[type=number]').evaluateAll(inputs => inputs.map(i => i.value)), ['3']);
  assert.ok((await form.innerText()).replace(/\s/g, '').includes(amount.replace(/\s/g, '')));
  await page.keyboard.press('Escape');
}
async function fromCard(page) { await earlyQuantity(page, false); }
async function fromLink(page) { await earlyQuantity(page, true); }

async function galleries(page) {
  await page.goto(base + '/portfolio');
  await page.locator('[data-cookie-choice="off"]').click();
  const works = page.locator('.pf-work:visible');
  const more = page.locator('[data-pf-more]');
  const photos = works.locator('.pf-photo');
  assert.equal(await works.count(), 12);
  await more.press('Enter');
  assert.equal(await works.count(), 24);
  assert.ok(await photos.nth(12).evaluate(el => el === document.activeElement));
  const select = page.locator('select[data-pf-product]');
  await select.selectOption({ label: 'Кружки' });
  assert.ok(await works.count() > 0);
  assert.ok(await works.evaluateAll(els => els.every(el => el.dataset.pfProduct.includes('pechat-na-kruzhkah'))));
  await photos.first().press('Enter');
  const dialog = page.locator('.pf-dialog[open]');
  await dialog.waitFor();
  await page.keyboard.press('ArrowRight');
  assert.equal(await dialog.locator('h2').textContent(), await photos.nth(1).getAttribute('data-title'));
  assert.ok((await dialog.locator('[data-pf-calc]').getAttribute('href')).includes('pechat-na-kruzhkah'));
  await page.keyboard.press('Escape');
  assert.ok(await photos.first().evaluate(el => el === document.activeElement));
  await select.selectOption({ index: 0 });
  const last = page.locator('.pf-work').last();
  await page.goto(base + '/portfolio#' + await last.getAttribute('id'));
  await last.waitFor({ state: 'visible' });
  assert.equal(await works.count(), await page.locator('.pf-work').count());

  await page.goto(base + '/otzyvy');
  const cards = page.locator('.rg-card:visible');
  assert.equal(await cards.count(), 6);
  await page.locator('.gallery-more').press('Enter');
  assert.equal(await cards.count(), 12);
  const toggle = page.locator('.rg-toggle:visible').first();
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  for (const button of await page.locator('.gallery-filters button[value]:not([value=""])').all()) {
    await button.click();
    const source = await button.getAttribute('value');
    assert.ok(await cards.count() > 0);
    assert.ok(await cards.evaluateAll((els, name) => els.every(el => el.dataset.reviewSource === name), source));
  }
}

async function reviewSources(page) {
  await home(page);
  if (page.viewportSize().width >= 1024) {
    for (const tab of await page.locator('.review-tab').all()) await tab.press('Enter');
    await page.locator('.review-tab').nth(2).click();
    await page.locator('[data-review-more]:visible').click();
    assert.equal(await page.locator('[data-dialog-review-text]').textContent(), await page.locator('.review-story-text p').nth(2).textContent());
    await page.keyboard.press('Escape');
  } else {
    for (const story of await page.locator('.review-story summary').all()) await story.press('Enter');
  }
  const reviews = await page.locator('.merch-reviews .review-meta').evaluateAll(nodes =>
    nodes.map(el => [el.textContent, el.querySelector('a')?.hostname]));
  assert.equal(reviews.length, 8);
  for (const [label, host] of reviews) {
    if (label.includes('2ГИС')) assert.equal(host, '2gis.ru');
    else if (label.includes('Яндекс Карты')) assert.equal(host, 'yandex.ru');
    else assert.match(host, /^(www\.)?avito\.ru$/);
  }
  assert.equal(await page.locator('.review-tab strong, .story-label').filter({ hasText: 'О качестве печати' }).count(), 2);
}

async function heroAndMug(page) {
  await home(page);
  assert.equal(await page.locator('.print-hero .pin, .studio, [data-choices], .works .work-proof').count(), 0);
  const hero = page.locator('.print-hero');
  assert.equal(await hero.getByRole('link', { name: /Рассчитать стоимость/ }).getAttribute('href'), '#print-series');
  assert.equal(await hero.getByRole('link', { name: /Заказ для компании/ }).getAttribute('href'), prefix + '/korporativnym-klientam');
  const mug = page.locator('.piece-link[href$="/pechat-na-kruzhkah"]');
  await mug.press('Enter');
  const card = page.locator('[data-product-dialog][open]');
  assert.equal(await card.locator('[data-product-editor]').isVisible(), false);
  await card.locator('[data-product-price]').click();
  await page.locator('#calc-title').waitFor();
  await page.locator('astro-island:not([ssr]) [data-object-qty]').waitFor();
  assert.equal(await page.locator('[data-object-qty]').inputValue(), '1');
}

async function sectionMotion(page) {
  await home(page);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.order-title[data-reveal="waiting"]').first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('.works img').first().evaluate(img => getComputedStyle(img).filter), 'none');
  await page.evaluate(() => {
    window.entrances = [];
    document.addEventListener('animationstart', event => {
      if (!event.animationName.startsWith('home-')) return;
      const element = event.target;
      const style = getComputedStyle(element);
      window.entrances.push([element.closest('section')?.className, event.animationName, style.animationDuration, style.animationDelay]);
    });
  });
  const reveal = async selector => {
    await page.locator(selector).evaluate(el => {
      window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - innerHeight * .65, behavior: 'instant' });
    });
  };
  for (const selector of ['.works', '.merch-reviews']) {
    await reveal(selector);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator(selector + ' [data-reveal]').count(), 0);
    assert.deepEqual(await page.locator(selector).evaluate(el =>
      el.getAnimations({ subtree: true }).map(animation => animation.animationName)), []);
  }
  await reveal('.order-title');
  await page.waitForFunction(() => window.entrances.filter(([section, name]) => section === 'order-guide' && name === 'home-heading-in').length === 2);
  const title = page.locator('.order-title');
  await title.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
  assert.equal(await title.locator('span').last().evaluate(line => getComputedStyle(line).animationDelay), '0.09s');
  await reveal('.faq-title');
  await page.waitForFunction(() => window.entrances.some(([section, name]) => section === 'merch-faq' && name === 'home-heading-in'));
  await reveal('.order-title');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await title.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  // The shared footer still animates its two wordmarks independently of the landing sections.
  assert.equal(await page.locator('[data-entered]:not(.footer-name-line), [data-arrive="waiting"]:not(.footer-name-line), .work-proof').count(), 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-reveal]').first().waitFor({ state: 'detached' });
  assert.equal(await title.evaluate(el => getComputedStyle(el).opacity), '1');
}

async function firstVisit(page) {
  await home(page, false);
  await page.locator('#cookie-settings').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const primary = page.locator('.print-hero .primary:visible');
  const box = await primary.boundingBox();
  const panel = await page.locator('#cookie-settings').boundingBox();
  assert.ok(box && box.y + box.height <= panel.y, 'Cookie panel covers primary');
  assert.match(await page.locator('.print-hero .city').textContent(), /Калининград/);
  await page.locator('[data-cookie-choice="off"]').click();
  const chat = page.locator('#workshop-chat-open');
  if (await chat.count()) {
    await chat.waitFor();
    const button = await chat.boundingBox();
    assert.ok(button && (button.y >= box.y + box.height || button.x >= box.x + box.width), 'Chat overlaps primary');
  }
  assert.ok(await primary.evaluate(a => {
    const { left, right, y, height } = a.getBoundingClientRect();
    return [left + 8, (left + right) / 2, right - 8].every(x => a.contains(document.elementFromPoint(x, y + height / 2)));
  }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function showcaseAndWorks(page) {
  await home(page);
  assert.equal(await page.locator('.series details a').count(), 22);
  const products = page.locator('.piece-link');
  assert.equal(await products.count(), 22);
  for (const piece of await products.all()) {
    await piece.press('Enter');
    const dialog = page.locator('[data-product-dialog][open]');
    assert.equal(await dialog.locator('h3').textContent(), await piece.getAttribute('aria-label'));
    const calc = await piece.getAttribute('data-calc');
    const price = dialog.locator('[data-product-price]');
    const destination = calc || await piece.getAttribute('href');
    assert.ok(destination.startsWith(prefix + '/'));
    assert.equal(destination.split(/[?#]/)[0], (await piece.getAttribute('href')).split('#')[0]);
    const [path, anchor] = destination.split('#');
    if (page.viewportSize().width === 1440 && anchor) {
      const row = await page.request.get(origin + path);
      assert.ok(row.ok() && (await row.text()).includes('id="' + anchor + '"'), destination);
    }
    assert.equal(await dialog.locator('[data-order-product]').innerText(), calc ? 'Обсудить заказ' : 'Запросить цену');
    assert.equal(await price.isVisible(), !!calc);
    assert.equal(await price.getAttribute('href'), calc);
    assert.equal(await dialog.locator('[data-product-editor]').getAttribute('href'), await piece.getAttribute('data-editor'));
    assert.equal(await dialog.locator('[data-product-details]').evaluate(a => a.href), await piece.evaluate(a => a.href));
    await page.keyboard.press('Escape');
  }
  const item = products.first();
  await item.press('Enter');
  const card = page.locator('[data-product-dialog][open]');
  assert.equal(await card.getByRole('link', { name: /Рассчитать стоимость/ }).getAttribute('href'), prefix + '/pechat-na-futbolkah#tshirt-calc');
  await page.keyboard.press('Escape');
  const destinations = [
    '/pechat-na-futbolkah#tshirt-calc', '/pechat-na-shopperah#g-calc-title', '/pechat-na-kruzhkah#calc-title',
    '/bloknoty#paper-calc-title', '/pechat-na-kepkah#g-calc-title',
  ];
  assert.equal(await page.locator('.works [data-work-photo]').count(), destinations.length);
  for (const [i, href] of destinations.entries()) {
    const image = page.locator('.works [data-work-photo]').nth(i);
    await image.press('Enter');
    const action = page.locator('[data-work-dialog][open] a');
    assert.equal(await action.getAttribute('href'), prefix + href);
    await page.keyboard.press('Escape');
    await page.locator('[data-work-dialog]').waitFor({ state: 'hidden' });
    assert.ok(await image.evaluate(link => link === document.activeElement));
    const [path, anchor] = href.split('#');
    const html = await (await page.request.get(base + path)).text();
    assert.ok(html.includes('id="' + anchor + '"'), href);
  }
  await page.goto(base + '/pechat-na-futbolkah');
  await page.locator('.tee-idea[open] .tee-idea-body [data-work-photo]').first().press('Enter');
  await page.locator('[data-work-dialog][open]').waitFor();
  assert.equal(await page.locator('[data-work-dialog][open] a:visible').count(), 0);
}

async function desktopCalendar(page) {
  await home(page);
  await page.locator('.piece-link[aria-label="Настольный календарь"]').press('Enter');
  await page.locator('[data-product-price]').click();
  await page.locator('astro-island:not([ssr]) input[value="cal-desk"]:checked').waitFor({ state: 'attached' });
}

async function orderAndPickup(page) {
  await home(page, false);
  assert.equal(await page.locator('.faq-list > details').count(), 9);
  assert.match(await page.locator('.faq-question').first().textContent(), /минимальный тираж/);
  assert.equal(await page.locator('.order-step').count(), 4);
  assert.equal(await page.locator('.merch-footer a[href="#print-series"]').count(), 1);
  assert.match(await page.locator('.order-secondary').innerText(), /Позвонить в мастерскую/);
  assert.equal(await page.locator('.print-hero .primary').getAttribute('href'), '#print-series');
  assert.equal(await page.locator('.piece-link[href$="/pechat-na-kruzhkah"]').count(), 1);
  assert.ok(await page.locator('#kontakty .location-route').isVisible());
}

try {
  for (const width of [1440, 360]) {
    await check(fromLink, width, 900);
    await check(fromCard, width, 900);
  }
  for (const width of [360, 1440]) await check(galleries, width, 800, { reducedMotion: 'no-preference' });
  await check(reviewSources, 360, 800);
  await check(reviewSources, 1440, 900);
  await check(heroAndMug, 360, 800);
  for (const width of [360, 1440]) {
    await check(sectionMotion, width, 800, { reducedMotion: 'no-preference' });
  }
  for (const [width, height] of [
    [320, 568], [360, 640], [360, 800], [390, 760], [390, 844], [412, 760], [460, 800],
    [560, 945], [768, 700], [768, 1024], [1024, 768], [1440, 720], [1440, 900],
  ]) {
    await check(firstVisit, width, height);
  }
  await check(showcaseAndWorks, 360, 800);
  await check(showcaseAndWorks, 1440, 900);
  await check(desktopCalendar, 360, 800);
  await check(orderAndPickup, 360, 800, { javaScriptEnabled: false });
} finally {
  await browser.close();
}
assert.deepEqual(failures, []);
