import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Two local Astro origins, started separately with and without the public flag.
const enabled = 'http://127.0.0.1:4321';
const disabled = 'http://127.0.0.1:4322';
const { chromium } = createRequire(import.meta.url)(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
const runId = Date.now().toString(36);
const launch = '#workshop-chat-open';
const panel = 'dialog#workshop-chat';
const log = '#workshop-chat-history';
const input = '#workshop-chat-text';
const receipt = 'Принято имитатором Telegram';
const ui = (page, name) => page.locator(panel).getByRole('button', { name, exact: true });
const operator = (...args) => execFileSync(process.execPath, ['scripts/chat-operator.mjs', ...args.map(String)], { encoding: 'utf8' });
const outgoing = (question) => JSON.parse(operator('list')).filter(message => message.text.includes(question));
const reply = (question, text) => {
  const messages = outgoing(question);
  assert.equal(messages.length, 1, 'Expected one bot message per question');
  operator('reply', messages[0].message_id, text);
};

async function visit(origin, width, path = '/') {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.name + ': ' + error.message));
  const chatRequests = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname === '/api/orders') return route.abort();
    if (url.pathname.startsWith('/api/chat/')) chatRequests.push([route.request().method(), url.pathname]);
    return route.continue();
  });
  assert.equal((await page.goto(origin + path)).status(), 200, 'Expected a local Astro page');
  // Astro's development-only toolbar otherwise sits over the phone cookie controls.
  await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' });
  return { page, context, chatRequests };
}

async function cookies(page) {
  await page.locator('[data-cookie-choice="off"]').click();
  await page.locator('#cookie-settings').waitFor({ state: 'hidden' });
}

function assertInViewport(box, { width, height }) {
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 &&
    box.y + box.height <= height + 1, 'Control outside the visible viewport: ' + JSON.stringify(box));
}

async function calculator(page) {
  const plus = page.getByRole('button', { name: 'Увеличить тираж', exact: true });
  await plus.scrollIntoViewIfNeeded();
  await page.locator('astro-island:has(.gc-quantity):not([ssr])').waitFor({state:'attached'});
  const price = page.locator('.tc-total strong');
  const previous = await price.innerText();
  await plus.click();
  await page.waitForFunction(value => document.querySelector('.tc-total strong')?.textContent !== value, previous);
  assert.notEqual(await price.innerText(), previous);
  await page.locator('.tc-order').click();
  const order = page.locator('dialog.order[open]');
  await order.waitFor();
  assert.ok(await order.locator('.order-items').isVisible());
  await order.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await order.waitFor({state:'hidden'});
}

async function mugCalculator(page) {
  await page.goto(new URL('/pechat-na-kruzhkah', page.url()).href);
  const plus = page.getByRole('button', {name:'Увеличить тираж', exact:true});
  await plus.scrollIntoViewIfNeeded();
  await page.locator('astro-island:has(.oc-amount):not([ssr])').waitFor({state:'attached'});
  const price = page.locator('.oc-amount strong');
  const previous = await price.innerText();
  await plus.click();
  await page.waitForFunction(value => document.querySelector('.oc-amount strong')?.textContent !== value, previous);
  assert.notEqual(await price.innerText(), previous);
  await page.locator('.oc-submit').click();
  const order = page.locator('dialog.order[open]');
  await order.waitFor();
  assert.ok(await order.locator('.order-items').isVisible());
  await order.getByRole('button', { name: 'Закрыть', exact: true }).click();
}

async function startChat(page) {
  await page.locator(launch).click();
  await page.locator(input).waitFor();
}

async function send(page, question) {
  await page.locator(input).fill(question);
  await ui(page, 'Отправить').click();
}

async function hasMessage(page, text) {
  await page.locator(log).getByText(text, { exact: true }).waitFor();
}

async function disabledScenario() {
  const { page, context, chatRequests } = await visit(disabled, 390, '/pechat-na-hudi');
  await cookies(page);
  assert.equal(await page.locator(launch).count(), 0);
  await calculator(page);
  await mugCalculator(page);
  assert.equal(chatRequests.length, 0);
  await context.close();
  console.log('PASS flag off: no widget or chat traffic, calculator updates price and opens the order form');
}

async function editorScenario() {
  const { page, context, chatRequests } = await visit(enabled, 360, '/konstruktor');
  await cookies(page);
  assert.equal(await page.locator(launch).count(), 0);
  assert.equal(await page.locator(panel).count(), 0);
  assert.equal(chatRequests.length, 0);
  await context.close();
  console.log('PASS editor: no widget or chat traffic with chat enabled');
}

async function layoutScenarios() {
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    const { page, context, chatRequests } = await visit(enabled, width);
    const launcher = page.locator(launch);
    const banner = page.locator('#cookie-settings');
    await banner.waitFor();
    if (await launcher.isVisible()) {
      const a = await banner.boundingBox(), b = await launcher.boundingBox();
      assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x ||
        a.y + a.height <= b.y || b.y + b.height <= a.y, 'Cookie banner overlaps launcher');
    }
    await cookies(page);
    assert.equal(chatRequests.length, 0, 'Chat opened a session before interaction');
    await launcher.waitFor();
    const lazyScript = () => performance.getEntriesByType('resource').filter(entry =>
      new URL(entry.name).pathname.endsWith('/src/scripts/workshop-chat.ts')).length;
    assert.equal(await page.evaluate(lazyScript), 0);
    await launcher.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await launcher.evaluate(el => el.matches(':focus-visible')));
    await page.keyboard.press('Enter');
    await page.locator(panel).waitFor();
    assertInViewport(await page.locator(panel).boundingBox(), page.viewportSize());
    if (process.env.CHAT_SHOT_DIR && [390,1440].includes(width)) {
      await page.screenshot({path:join(process.env.CHAT_SHOT_DIR, 'chat-menu-' + width + '.png')});
    }
    const call = page.locator(panel).getByRole('link',{name:'Позвонить в мастерскую'});
    assert.ok((await call.getAttribute('href')).startsWith('tel:'));
    assert.equal(await ui(page, 'Рассчитать заказ').count(), 0);
    assert.equal(await page.locator(panel).getByText('Здравствуйте! Что вас интересует?').count(), 1);
    assert.equal(await launcher.evaluate(el => getComputedStyle(el.parentElement).position), 'fixed');
    await page.locator(input).waitFor();
    await page.waitForFunction(lazyScript);
    assert.equal(await launcher.locator('.chat-launch-label').isVisible(), false);
    const size = await launcher.boundingBox();
    assert.equal(size.width, size.height);
    assert.equal(await launcher.evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.equal(await page.locator(panel).evaluate(el => el.matches(':modal')), width <= 700);
    assert.equal(await page.locator(panel + ' [data-question]').count(), 3);
    assert.ok(await page.locator(panel).getByRole('heading', {name:'Павел'}).isVisible());
    assert.ok(await ui(page, 'Прикрепить фото').isVisible());
    assert.equal(await page.locator(panel).getByRole('link', {name:'О чате'}).getAttribute('href'), '/privacy#workshop-chat');
    assert.ok(await page.locator(panel).getByText('Никому не сообщайте свои персональные данные.', {exact:true}).isVisible());
    const requestOrder = page.locator(panel).getByRole('link', {name:'Оставить заявку', exact:true});
    assert.ok(await requestOrder.isVisible());
    if (width === 360) {
      await requestOrder.click();
      await page.locator('dialog.order[open]').waitFor();
      assert.equal(await page.locator(panel).isVisible(), false);
      await page.locator('dialog.order[open]').getByRole('button', {name:'Закрыть', exact:true}).click();
      await startChat(page);
    }
    assert.equal(await page.locator(panel).locator('input[type=file]').getAttribute('accept'), 'image/jpeg,image/png,image/webp');
    const bar = page.locator('.mbar');
    if (await bar.isVisible()) assert.ok(size.y + size.height <= (await bar.boundingBox()).y);
    for (const control of [call, ui(page, 'Прикрепить фото'), ui(page, 'Отправить')]) {
      assertInViewport(await control.boundingBox(), page.viewportSize());
    }
    assert.ok(await page.locator(panel).evaluate(el => el.scrollWidth <= el.clientWidth), 'Horizontal overflow inside chat');
    if (width === 390) {
      await page.locator(input).focus();
      await page.setViewportSize({width, height:420});
      for (const control of [page.locator(input), ui(page, 'Отправить'), ui(page,'Прикрепить фото'), ui(page,'Свернуть чат')]) {
        await control.waitFor();
        assertInViewport(await control.boundingBox(), page.viewportSize());
      }
      if (process.env.CHAT_SHOT_DIR) await page.screenshot({path:join(process.env.CHAT_SHOT_DIR, 'chat-keyboard-390.png')});
    }
    await page.keyboard.press('Escape');
    await page.locator(panel).waitFor({state:'hidden'});
    assert.ok(await launcher.evaluate(el => el === document.activeElement), 'Launcher should regain focus');
    await page.setViewportSize({width, height:844});
    await context.close();
  }
  console.log('PASS 320/360/390/768/1024/1440: banner, links, panel, keyboard controls, returned focus, simulated 390×420 keyboard viewport');
}

async function quoteScenario() {
  const { page, context, chatRequests } = await visit(enabled, 1440, '/pechat-na-hudi');
  await cookies(page);
  await page.locator('astro-island:has(.gc-quantity):not([ssr])').waitFor({ state: 'attached' });
  await startChat(page);
  await ui(page, 'Рассчитать тираж').click();
  const question = await page.locator(input).inputValue();
  assert.ok(question.includes('худи'));
  const check = page.locator('#chat-include');
  const preview = page.locator('#chat-preview');
  assert.equal(await check.isChecked(), false);
  await check.check();
  const old = await preview.textContent();
  await page.getByRole('button', { name: 'Увеличить тираж', exact: true }).click();
  await page.waitForFunction(old => document.querySelector('#chat-preview').textContent !== old, old);
  assert.equal(await check.isChecked(), false);
  await ui(page, 'Свернуть чат').click();
  await startChat(page);
  assert.equal(await page.locator(input).inputValue(), question);
  assert.equal(chatRequests.filter(([method, path]) => method === 'POST' && path.includes('/dialogs/')).length, 0);
  const quote = await preview.textContent();
  assert.ok(quote.includes(await page.locator('.tc-total strong').textContent()));
  await check.check();
  await ui(page, 'Отправить').click();
  await page.getByText(receipt, { exact:true }).waitFor();
  assert.equal(await page.locator(log + ' article p').textContent(), question + '\n' + quote);
  assert.equal(await check.isChecked(), false);
  await context.close();
  console.log('PASS contextual question, non-modal calculator, opt-in quote, stale price cleared and draft preserved');
}

async function photoScenario() {
  const { page, context } = await visit(enabled, 390);
  await cookies(page);
  // A synthetic inbox supplies the authenticated photo contract without sending any real files.
  const dialogId = 'local-photo';
  const base = '/api/chat/dialogs/' + dialogId;
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=', 'base64');
  const messages = [], photoIds = [];
  let acknowledged = false;
  await page.route('**/api/chat/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path === '/api/chat/session') return route.fulfill({ json:{dialogId, expiresAt:Date.now() + 600000} });
    if (path === base + '/replies' && req.method() === 'GET') return route.fulfill({ json:{replies:0} });
    if (path === base && req.method() === 'GET') return route.fulfill({ json:{messages:messages.filter(m => !m.photo || acknowledged)} });
    if (path === base && req.method() === 'POST') {
      const { submissionId, text } = req.postDataJSON();
      messages.push({ id:1, submissionId, role:'client', text, status:'accepted' });
      return route.fulfill({ json:{status:'accepted'} });
    }
    if (path === base + '/photo') {
      const id = req.headers()['x-submission-id'];
      assert.match(id, /^[0-9a-f-]{36}$/);
      assert.equal(req.headers()['content-type'], 'image/png');
      assert.deepEqual(req.postDataBuffer(), bytes);
      photoIds.push(id);
      if (photoIds.length === 1) {
        messages.push({ id:2, submissionId:id, role:'client', text:'', photo:true, status:'accepted' });
        return route.abort('connectionreset');
      }
      acknowledged = true;
      return route.fulfill({ json:{status:'accepted'} });
    }
    if (path === base + '/photos/2') return route.fulfill({contentType:'image/png', body:bytes});
    throw new Error('Unexpected chat request');
  });
  await startChat(page);
  const picker = page.locator('input[type=file]#workshop-chat-file');
  const chooser = page.waitForEvent('filechooser');
  await ui(page, 'Прикрепить фото').click();
  await (await chooser).setFiles({name:'invalid.txt', mimeType:'text/plain', buffer:Buffer.from('test')});
  await page.getByText('Выберите изображение JPG, PNG или WebP до 8 МБ.').waitFor();
  await picker.setInputFiles({name:'too-large.png', mimeType:'image/png', buffer:Buffer.alloc(8 * 1024 * 1024 + 1)});
  assert.equal(await page.locator('#workshop-chat-selection').isVisible(), false);
  const file = {name:'sample.png', mimeType:'image/png', buffer:bytes};
  await picker.setInputFiles(file);
  await ui(page, 'Убрать фото').click();
  assert.equal(await page.locator('#workshop-chat-selection').isVisible(), false);
  await picker.setInputFiles(file);
  const phone = '+7 (000) 000-00-00';
  await send(page, phone);
  await hasMessage(page, phone);
  await page.getByText('Получение фото не подтверждено. Можно повторить отправку.').waitFor();
  await page.getByText(file.name, {exact:true}).waitFor();
  await ui(page, 'Отправить').click();
  const image = page.locator(log + ' img');
  await image.waitFor();
  assert.deepEqual(photoIds, [photoIds[0], photoIds[0]]);
  await page.waitForFunction(() => document.querySelector('#workshop-chat-history img')?.naturalWidth > 0);
  assert.equal(await image.getAttribute('src'), enabled + base + '/photos/2');
  await page.reload();
  await startChat(page);
  await image.waitFor();
  await hasMessage(page, phone);
  assert.equal(await image.count(), 1);
  assert.equal(messages.length, 2);
  await context.close();
  console.log('PASS photo composer: file selection, limits, text with a phone, retry after lost acknowledgement, protected history after reload');
}

async function routingScenario() {
  const a = await visit(enabled, 1440);
  const b = await visit(enabled, 390);
  const qA = 'Макет А ' + runId;
  const qB = 'Макет Б ' + runId;
  const rA = 'Ответ для А ' + runId;
  const rB = 'Ответ для Б ' + runId;
  for (const [site, question] of [[a, qA], [b, qB]]) {
    await cookies(site.page);
    await startChat(site.page);
    await send(site.page, question);
    await site.page.getByText(receipt, {exact:true}).first().waitFor();
  }
  reply(qB, rB);
  await hasMessage(b.page, rB);
  reply(qA, rA);
  await hasMessage(a.page, rA);
  for (const [site, ownQuestion, ownReply, otherQuestion, otherReply] of [[a, qA, rA, qB, rB], [b, qB, rB, qA, rA]]) {
    await site.page.reload();
    await startChat(site.page);
    await hasMessage(site.page, ownQuestion);
    await hasMessage(site.page, ownReply);
    const history = await site.page.locator(log).innerText();
    assert.ok(!history.includes(otherQuestion) && !history.includes(otherReply));
  }
  console.log('PASS A/B isolated contexts, mock replies B then A, both histories after reload');

  // Headless Chromium keeps every page visible. Dispatch the Page Visibility API transition.
  const page = b.page;
  const countReads = () => b.chatRequests.filter(([method]) => method === 'GET').length;
  async function visibility(hidden) {
    await page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
      Object.defineProperty(document, 'visibilityState', {configurable:true, value:hidden ? 'hidden' : 'visible'});
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  }
  await visibility(true);
  const before = countReads();
  const missed = 'Ответ во время отсутствия ' + runId;
  reply(qB, missed);
  await page.waitForTimeout(3600);
  assert.equal(countReads(), before);
  assert.equal(await page.locator(log).getByText(missed, {exact:true}).count(), 0);
  await visibility(false);
  await page.locator(log).getByText(missed, {exact:true}).waitFor({timeout:2000});
  await page.setViewportSize({width:390, height:500});
  const long = 'Образец фактуры для печати. '.repeat(24);
  reply(qB, long + 'Конец образца.');
  await hasMessage(page, long + 'Конец образца.');
  const scroller = page.locator(log);
  await scroller.evaluate(el => { el.scrollTop = 0; });
  assert.ok(await scroller.evaluate(el => el.scrollHeight - el.clientHeight > 100), 'History must scroll');
  const newest = 'Следующий образец ' + runId;
  reply(qB, newest);
  await hasMessage(page, newest);
  assert.ok(await scroller.evaluate(el => el.scrollTop <= 2), 'New reply moved a reader away from older messages');
  await page.keyboard.press('Escape');
  await page.locator(panel).waitFor({state:'hidden'});
  const afterClose = countReads();
  await page.waitForTimeout(3400);
  assert.equal(countReads(), afterClose);
  const closedReply = 'Ответ для закрытого чата ' + runId;
  reply(qB, closedReply);
  const marker = '#workshop-chat-unread';
  await page.locator(marker).waitFor({ timeout: 20000 });
  assert.equal(await page.locator(marker).textContent(), '1');
  const previousSessions = b.chatRequests.filter(([, path]) => path === '/api/chat/session').length;
  await page.goto(enabled + '/pechat-na-hudi');
  await page.locator(marker).waitFor();
  assert.equal(await page.locator(marker).textContent(), '1');
  assert.equal(b.chatRequests.filter(([, path]) => path === '/api/chat/session').length, previousSessions);
  const otherTab = await b.context.newPage();
  await otherTab.goto(enabled + '/');
  await otherTab.locator(marker).waitFor();
  await startChat(otherTab);
  await hasMessage(otherTab, closedReply);
  await page.locator(marker).waitFor({ state: 'hidden' });
  assert.equal(await page.locator(panel).isVisible(), false);
  await a.context.close();
  await b.context.close();
  console.log('PASS visible history, hidden-tab pause, private unread count across pages and tabs');
}

async function failureScenarios() {
  const {page, context} = await visit(enabled, 390, '/pechat-na-hudi');
  await cookies(page);
  await startChat(page);
  const bubble = (question) => page.locator(log + ' article').filter({ has: page.getByText(question, {exact:true}) });
  const status = (question, text) => bubble(question).getByText(text, {exact:true}).waitFor();
  const retry = question => bubble(question).getByRole('button', {name:'Повторить'});
  const offline = 'Нет связи ' + runId;
  // Hold a send in flight, then fail before it reaches the local API.
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let ids = [];
  const recordId = route => { ids.push(route.request().postDataJSON().submissionId); };
  await page.route('**/api/chat/dialogs/*', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    recordId(route);
    if (ids.length > 1) return route.fallback();
    await pending;
    await route.abort('internetdisconnected');
  });
  await send(page, offline);
  await status(offline, 'Отправляем…');
  release();
  await status(offline, 'Подтверждение не получено');
  assert.equal(outgoing(offline).length, 0);
  await retry(offline).click();
  await status(offline, receipt);
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.equal(outgoing(offline).length, 1);
  await page.unroute('**/api/chat/dialogs/*');

  const lost = 'Потерянный ответ сервера ' + runId;
  ids = [];
  // Deliver the normal browser POST, discard only its HTTP response.
  await page.route('**/api/chat/dialogs/*', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    recordId(route);
    if (ids.length > 1) return route.fallback();
    assert.equal((await route.fetch()).status(), 200);
    await route.abort('connectionreset');
  });
  await send(page, lost);
  await status(lost, 'Подтверждение не получено');
  await retry(lost).click();
  await status(lost, receipt);
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.equal(outgoing(lost).length, 1);
  assert.equal(await bubble(lost).count(), 1);
  await page.unroute('**/api/chat/dialogs/*');

  const missing = 'Временно отключённый маршрут ' + runId;
  ids = [];
  let restored = false;
  await page.route('**/api/chat/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('/dialogs/') && route.request().method() === 'POST') recordId(route);
    if (!restored) return route.fulfill({ status:404, body:'' });
    return route.fallback();
  });
  await send(page, missing);
  await page.getByText('Нет подтверждения от сервера. Проверьте соединение.', {exact:true}).waitFor();
  assert.equal(outgoing(missing).length, 0);
  await page.waitForResponse(response => response.url().endsWith('/api/chat/session') && response.status() === 404);
  const sessionRecovery = page.waitForResponse(response => response.url().endsWith('/api/chat/session') && response.ok());
  restored = true;
  await ui(page, 'Повторить').click();
  await sessionRecovery;
  await status(missing, 'Подтверждение не получено');
  await retry(missing).click();
  await status(missing, receipt);
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.equal(outgoing(missing).length, 1);
  assert.equal(await bubble(missing).count(), 1);
  await page.unroute('**/api/chat/**');

  const rejected = 'Отказ имитатора ' + runId;
  operator('next', 'rejected');
  await send(page, rejected);
  await status(rejected, 'Отправка отклонена');
  assert.equal(outgoing(rejected).length, 0);
  await retry(rejected).click();
  await status(rejected, receipt);
  assert.equal(outgoing(rejected).length, 1);
  assert.equal(await bubble(rejected).count(), 1);

  const unknown = 'Неизвестный исход ' + runId;
  operator('next', 'unknown');
  await send(page, unknown);
  await status(unknown, 'Доставка не подтверждена');
  assert.equal(await retry(unknown).count(), 0);
  assert.ok(await page.locator('#workshop-chat-fallback').isVisible());
  await page.reload();
  await startChat(page);
  await status(unknown, 'Доставка не подтверждена');
  assert.equal(outgoing(unknown).length, 1);
  // Keep the entire chat API unavailable throughout checkout and recalculation.
  await page.route('**/api/chat/**', route => route.fulfill({ status:503, body:'' }));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByText('Не удалось обновить переписку. Проверьте соединение.', {exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await calculator(page);
  await mugCalculator(page);
  await context.close();
  console.log('PASS network loss and retry, lost HTTP acknowledgement, explicit rejection, unknown delivery, deduplication, order form and calculator after failure');
}

try {
  await disabledScenario();
  if (!process.argv.includes('--flag-off-only')) {
    await editorScenario();
    await layoutScenarios();
    await quoteScenario();
    await photoScenario();
    await routingScenario();
    await failureScenarios();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
