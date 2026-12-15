// Browser regression checks for the seven rebuilt pages. See docs/catalog-qa.md.
const qaOut=process.env.CATALOG_QA_OUT||'work/catalog-check';
const {chromium}=require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const fs=require('node:fs/promises');
const routes=(process.env.QA_ROUTES||'pechat-na-hudi,pechat-na-shopperah,pechat-na-kepkah,pechat-na-specodezhde,pechat-na-sportivnoy-forme,sublimacionnaya-pechat,dtf-pechat').split(',');
const widths=(process.env.QA_WIDTHS||'1440,1024,768,360').split(',').map(Number);
(async()=>{
 await fs.mkdir(qaOut,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CATALOG_CHROME?{executablePath:process.env.CATALOG_CHROME}:{})});
 const out=qaOut;await fs.mkdir(out,{recursive:true});let results=[];
 for(const slug of routes)for(const width of widths){
  const ctx=await browser.newContext({viewport:{width,height:900}});const page=await ctx.newPage();let errors=[];
  await page.route(/mc\.yandex\.ru/,r=>r.fulfill({body:''}));
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto((process.env.QA_BASE||'http://127.0.0.1:4338')+'/'+slug,{waitUntil:'networkidle'});await page.waitForTimeout(1500);
  await page.screenshot({path:`${out}/${slug}-${width}-hero.png`});
  // Closed navigation keeps layout boxes in Chrome, but its lazy thumbnails load only on open.
  const menu = page.locator('header [data-main-disclosure] > summary:visible');
  if (await menu.count()) {
    await menu.click();
    await page.locator('header [data-main-disclosure][open] .samples img')
      .evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await menu.click();
  }
  const height=await page.evaluate(()=>document.body.scrollHeight);
  for(let y=0;y<height;y+=650){await page.evaluate(y=>scrollTo(0,y),y);await page.waitForTimeout(120)}
  await page.waitForTimeout(1350);await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(200);
  const facts=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,broken:[...document.images].filter(i=>!i.closest('dialog')&&i.getClientRects().length&&getComputedStyle(i).visibility==='visible'&&(!i.complete||!i.naturalWidth)).map(i=>i.currentSrc||i.src),h1:document.querySelector('h1')?.textContent,heroCtaBottom:document.querySelector('.catalog-copy .catalog-button,.hd-hero-copy .hd-button')?.getBoundingClientRect().bottom,footer:[...document.querySelectorAll('.footer-name-line')].map(e=>e.getAttribute('data-arrive')),fonts:[...new Set([...document.querySelectorAll('h1,h2,button,input')].map(e=>getComputedStyle(e).fontFamily))]}));
  await page.screenshot({path:`${out}/${slug}-${width}-full.png`,fullPage:true});
  await page.locator('#calc').scrollIntoViewIfNeeded();await page.waitForTimeout(300);await page.screenshot({path:`${out}/${slug}-${width}-calc.png`});
  const result={slug,width,...facts,errors};results.push(result);console.log(JSON.stringify(result));await ctx.close();
 }
 const previous=JSON.parse(await fs.readFile(out+'/visual-results.json','utf8').catch(()=>'[]'));
 const merged=[...previous.filter(old=>!results.some(n=>n.slug===old.slug&&n.width===old.width)),...results];
 await fs.writeFile(out+'/visual-results.json',JSON.stringify(merged,null,2));if(results.some(r=>r.overflow||r.broken.length||r.errors.length))process.exitCode=1;await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
