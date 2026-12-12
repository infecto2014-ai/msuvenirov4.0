// Browser regression checks for the seven rebuilt pages. See docs/catalog-qa.md.
const qaOut=process.env.CATALOG_QA_OUT||'work/catalog-check';
const {chromium}=require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const fs=require('node:fs/promises');
const routes=(process.env.QA_ROUTES||'pechat-na-hudi,pechat-na-shopperah,pechat-na-kepkah,pechat-na-specodezhde,pechat-na-sportivnoy-forme,sublimacionnaya-pechat,dtf-pechat').split(',');
const assert=(v,m)=>{if(!v)throw Error(m)};
(async()=>{
 await fs.mkdir(qaOut,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CATALOG_CHROME?{executablePath:process.env.CATALOG_CHROME}:{})});let results=[];
 for(const slug of routes){
  const ctx=await browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});const page=await ctx.newPage();let heroRequests=[];
  const hoodie=slug==='pechat-na-hudi';
  const heroPattern=hoodie ? /objects\/hoodie-hero-\d+\.webp$/ : /catalog\/[^/]+-hero[^/]*\.webp$/;
  await page.route(/mc\.yandex\.ru/,r=>r.fulfill({body:''}));
  page.on('request',r=>{if(heroPattern.test(r.url()))heroRequests.push(new URL(r.url()).pathname.split('/').at(-1))});
  await page.goto((process.env.QA_BASE||'http://127.0.0.1:4339')+'/'+slug,{waitUntil:'networkidle'});
  const cookies=page.locator('[data-cookie-choice="off"]');
  if(await cookies.isVisible())await cookies.tap();
  const hero=page.locator(hoodie ? '.hd-hero-shot img' : '.catalog-hero-picture img');
  const heroSource=await hero.evaluate(e=>e.currentSrc.split('/').at(-1));
  const expected=hoodie ? /-720\.webp$/ : /-mobile\.webp$/;
  assert(expected.test(heroSource),slug+' mobile hero source '+heroSource);
  assert(heroRequests.length===1&&heroRequests[0]===heroSource,slug+' redundant mobile hero requests '+heroRequests);
  await page.locator('header .mobile-menu>summary').tap();assert(await page.locator('header .mobile-panel').isVisible(),slug+' touch menu');await page.locator('header .mobile-menu>summary').tap();
  await page.locator('.catalog-copy .catalog-button,.hd-hero-copy .hd-button').tap();
  if(slug==='pechat-na-hudi')await page.locator('#calc input[type="file"]').setInputFiles({name:'qa-mockup.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7VQAAAAASUVORK5CYII=','base64')});
  if(await page.locator('.tc-add').count()){
   await page.locator('.tc-add').tap();assert(await page.locator('.calc-print-view').count()===2,slug+' touch add print');assert(await page.locator('.tc-editor:visible').count()===1,slug+' single editor');
   await page.locator('.calc-print-view button').first().tap();
   assert(await page.locator('.calc-print-view button').first().getAttribute('aria-pressed')==='true',slug+' preview selects print');
   await page.locator('.tc-order').tap();
  }else{
   await page.locator('.sc-option').nth(1).tap();assert(await page.locator('.sc-option input').nth(1).isChecked(),slug+' touch service option');await page.locator('.sc-submit').tap();
  }
  await page.locator('dialog.order[open] .order-items').waitFor({state:'visible'});
  const dialog=page.locator('dialog[open]');assert(await dialog.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1}),slug+' touch modal overflow');
  if(slug==='pechat-na-hudi')assert((await dialog.innerText()).includes('qa-mockup.png'),'attached file passed to order form');
  await dialog.locator('.order-close').tap();
  const faq=page.locator('.catalog-faq details,.hd-faq details').first();await faq.locator('summary').tap();assert(await faq.getAttribute('open')!==null,slug+' touch FAQ');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),slug+' touch overflow');
  results.push({slug,touch:true,menu:true,calculator:true,form:true,faq:true,heroSource,heroRequests});console.log(slug+' touch OK');await ctx.close();
 }
 await fs.writeFile(qaOut+'/touch-results.json',JSON.stringify(results,null,2));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
