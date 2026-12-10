import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, extname } from 'node:path';

const { chromium, webkit } = createRequire(import.meta.url)(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const ui = new URL('../deploy/operator-ui/', import.meta.url);
const origin = 'https://workshop.test';
const id = '12345678-0000-4000-8000-000000000001';
const url = origin + '/operator/?dialog=' + id;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAIElEQVQ4jWNYtfsuVRDDqEGrRsNo1Wg62j2aRXaTnw4AA/ZjLldUMFkAAAAASUVORK5CYII=', 'base64');
const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json' };

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    for (const width of [320, 390, 768, 1024, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: width < 400 ? 640 : 850 }, serviceWorkers:'block' });
      try {
        await context.route('**/*', async route => {
          const u = new URL(route.request().url());
          if (u.origin !== origin || !u.pathname.startsWith('/operator/')) return route.abort();
          const name = u.pathname.slice('/operator/'.length);
          if (name === 'api/dialogs') return route.fulfill({ json:{ dialogs:[{ id,label:'Диалог посетителя',lastText:'Фото',needsReply:true }] } });
          if (name === 'api/dialogs/' + id) return route.fulfill({ json:{ messages:[{ id:1,role:'client',text:'Фото',photo:true }] } });
          if (name === 'api/dialogs/' + id + '/photos/1') return route.fulfill({ contentType:'image/png', body:png });
          if (!/^(brand\/)?[\w.-]*$/.test(name)) return route.abort();
          const file = name || 'index.html';
          return route.fulfill({ body:await readFile(new URL(file,ui)), contentType:types[extname(basename(file))] });
        });
        const page = await context.newPage();
        await page.goto(url);
        const thumb = page.locator('#messages img');
        await thumb.evaluate(img => img.decode());
        await page.locator('#reply').fill('Черновик ответа');
        assert.equal(await thumb.evaluate(img => img.closest('a')?.target === '_blank'), false, 'Фото покидает кабинет');
        await thumb.click();
        const viewer = page.getByRole('dialog',{ name:'Фото посетителя' });
        await viewer.waitFor();
        await viewer.locator('img').evaluate(img => img.decode());
        assert.equal(page.url(),url);
        assert.equal(context.pages().length,1);
        const close = viewer.getByRole('button',{name:'Закрыть',exact:true});
        const bounds = await close.boundingBox();
        assert.ok(bounds && bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width+1 && bounds.y+bounds.height<=page.viewportSize().height+1);
        if (process.env.OPERATOR_SCREEN_DIR && engine === webkit && [390,1440].includes(width)) {
          await page.screenshot({path:process.env.OPERATOR_SCREEN_DIR+'/photo-'+width+'.png'});
        }
        await close.click();
        await viewer.waitFor({state:'hidden'});
        assert.equal(await page.locator('#reply').inputValue(),'Черновик ответа');
        assert.equal(await thumb.evaluate(img => img.parentElement === document.activeElement),true);
        await thumb.click();
        await page.keyboard.press('Escape');
        await viewer.waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
        if (process.env.OPERATOR_SCREEN_DIR && engine === webkit && [390,1440].includes(width)) {
          await page.screenshot({path:process.env.OPERATOR_SCREEN_DIR+'/inbox-'+width+'.png'});
        }
      } finally { await context.close(); }
    }
    console.log(engine.name()+': просмотр и закрытие фото, черновик, фокус, пять ширин — OK');
  } finally { await browser.close(); }
}
