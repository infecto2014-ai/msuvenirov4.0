// Run against Astro dev with Playwright available, like check-editor-links.mjs.
// Uses an isolated browser context per viewport and only local GET requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const origin = 'http://127.0.0.1:' + (process.env.ORDER_QA_PORT || 5181);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const width of [360,768,1024,1440]) {
    const page = await browser.newPage({viewport:{width,height:850}, reducedMotion:'reduce', hasTouch:width<860});
    page.setDefaultTimeout(8000);
    const errors = [], originals = [];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>{
      const req = route.request();
      if (req.url().includes('/stickers/print/')) originals.push(req.url());
      return req.url().startsWith(origin+'/') && req.method()==='GET' ? route.continue() : route.abort();
    });
    const panel = page.locator('.kz-panel');
    const tool = id => page.locator('.kz-tool[data-panel='+id+']').click();
    const pick = id => panel.locator('[data-id="'+id+'"] .kz-lib-pick').click();
    const close = () => panel.getByRole('button',{name:'Закрыть панель'}).click();
    const done = () => page.locator('.kz-sheet-done').click();
    const query = panel.locator('input[type=search]');
    const button = name => page.getByRole('button',{name, exact:true}).click();
    await page.goto(origin+'/konstruktor?product=tshirt');
    await page.addStyleTag({content:'astro-dev-toolbar{display:none!important}'});
    await page.locator('[data-cookie-choice="off"]').click();
    await tool('text');
    await button('Стили');
    await pick('Записка');
    await page.locator('.kz-ta').fill('Ёж и Jazz\n2026');
    await page.locator('.kz-areas tspan').nth(1).waitFor();
    assert.equal(await page.locator('.kz-areas textPath').count(),0);
    await button('Шрифты');
    await query.fill('манроп');
    await button('Категории');
    await button('Минимализм · 1');
    assert.equal(await query.inputValue(),'манроп');
    await pick('Manrope');
    await page.locator('.kz-areas text[font-family*="Manrope"]').first().waitFor();
    await close();
    assert.equal(await page.locator('.kz-ta').inputValue(),'Ёж и Jazz\n2026');
    await done();
    await tool('elements');
    await query.fill('звезды');
    await button('Короны');
    await button('Звёзды');
    assert.equal(await query.inputValue(),'звезды');
    await button('Мемы');
    await query.fill('окак');
    await panel.locator('.kz-lib-star').click();
    await button('Избранное');
    assert.equal(await panel.locator('.kz-lib-card').count(),1);
    assert.equal(originals.length,0);
    await pick('art-hood');
    await page.locator('.kz-props-head').waitFor();
    assert.equal(originals.length,1);
    await button('Заменить из библиотеки');
    await query.fill('вжух');
    await pick('art-magic');
    await done();
    await tool('elements');
    await button('Все');
    await query.fill('королева');
    await pick('tiara');
    await button('Заменить фигуру');
    await query.fill('искра');
    await pick('sparks');
    await done();
    await tool('upload');
    const chooser = page.waitForEvent('filechooser');
    await pick('film');
    await (await chooser).setFiles(fileURLToPath(new URL('../public/editor-module/assets/stickers/print/joy.webp',import.meta.url)));
    await page.locator('.kz-task-tabs').getByText('Фото',{exact:true}).click();
    await button('Выбрать рамку');
    await pick('heart');
    await close();
    await done();
    await page.waitForFunction(()=>document.querySelector('.kz-saved')?.textContent==='Сохранено');
    const layers = await page.evaluate(async()=>{
      const {loadProject,lastProjectId} = await import('/editor-module/src/core/storage.js');
      const doc = await loadProject(lastProjectId());
      return doc.elements.map(e=>e.stickerId||e.kind||e.text||e.mask);
    });
    assert.deepEqual(layers,['Ёж и Jazz\n2026','magic','sparks','heart']);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.reload();
    await page.locator('.kz-areas .kz-el').nth(3).waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Library OK',width);
  }
} finally {
  await browser.close();
}
