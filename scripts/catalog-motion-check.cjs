// Browser regression checks for the seven rebuilt pages. See docs/catalog-qa.md.
const qaOut=process.env.CATALOG_QA_OUT||'work/catalog-check';
const {chromium}=require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const fs=require('node:fs/promises');
const routes=(process.env.QA_ROUTES||'pechat-na-hudi,pechat-na-shopperah,pechat-na-kepkah,pechat-na-specodezhde,pechat-na-sportivnoy-forme,sublimacionnaya-pechat,dtf-pechat').split(',');
const origin=process.env.QA_BASE||'http://127.0.0.1:4338';
const storyHeading='.catalog-story .catalog-heading,.hd-cut .hd-heading';
const heroCta='.catalog-copy .catalog-button,.hd-hero-copy .hd-button';
const galleryLink='[data-catalog-lightbox],[data-hoodie-work]';
const galleryDialog='.catalog-lightbox,.hd-work-dialog';
const assert=(v,msg)=>{if(!v)throw Error(msg)};
(async()=>{
 await fs.mkdir(qaOut,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CATALOG_CHROME?{executablePath:process.env.CATALOG_CHROME}:{})});
 const out=qaOut+'/motion';await fs.mkdir(out,{recursive:true});let results=[];
 for(const slug of routes){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();await page.route(/mc\.yandex\.ru/,r=>r.fulfill({body:''}));
  let speeds=[];
  for(const [name,step,delay] of [['slow',160,65],['normal',650,60],['fast',2300,30]]){
   await page.evaluate(()=>scrollTo(0,0));
   await page.goto(origin+'/'+slug,{waitUntil:'networkidle'});await page.waitForTimeout(250);
   const height=await page.evaluate(()=>document.body.scrollHeight);
   for(let y=0;y<height;y+=step){await page.evaluate(y=>scrollTo(0,y),y);await page.waitForTimeout(delay)}
   await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(1600);
   const footer=await page.locator('.footer-name-line').evaluateAll(els=>els.map(e=>({state:e.dataset.arrive,clip:getComputedStyle(e.querySelector('.footer-ink')).clipPath})));
   assert(footer.length===2&&footer.every(e=>e.state==='done'),slug+' footer '+name);
   speeds.push({name,footer});
  }
  // Capture the real mask/reveal over time; no animation is forced or disabled.
  await page.evaluate(()=>scrollTo(0,0));await page.reload({waitUntil:'networkidle'});const title=page.locator(storyHeading);
  const top=await title.evaluate(e=>e.getBoundingClientRect().top+scrollY);
  await page.evaluate(top=>scrollTo(0,top-innerHeight*.9),top);await page.waitForTimeout(100);
  const before=await title.getAttribute('data-page-motion-state');
  await page.evaluate(top=>scrollTo(0,top-innerHeight*.7),top);
  let frames=[];for(const [i,delay]of [80,420,850].entries()){await page.waitForTimeout(delay);frames.push(await title.evaluate(e=>({state:e.dataset.pageMotionState,clip:getComputedStyle(e).clipPath,opacity:getComputedStyle(e).opacity})));await page.screenshot({path:`${out}/${slug}-${i}.png`});}
  assert(before==='waiting',slug+' triggered before entering');assert(frames.at(-1).state==='done',slug+' reveal unfinished');
  // Real FAQ, photo dialog, and keyboard focus.
  const question=page.locator('.catalog-faq details,.hd-faq details').first();await question.locator('summary').click();assert(await question.getAttribute('open')!==null,slug+' FAQ');
  const photo=page.locator(galleryLink).first();if(await photo.count()){await photo.click();assert(await page.locator(galleryDialog).evaluate(e=>e.open),slug+' gallery');await page.keyboard.press('Escape');await page.waitForFunction(e=>e===document.activeElement,await photo.elementHandle());}
  await page.locator(heroCta).focus();assert(await page.locator(heroCta).evaluate(e=>getComputedStyle(e).outlineStyle!=='none'),slug+' focus');
  await ctx.close();
  const reduced=await browser.newContext({viewport:{width:360,height:800},reducedMotion:'reduce'});const rp=await reduced.newPage();await rp.route(/mc\.yandex\.ru/,r=>r.fulfill({body:''}));await rp.goto(origin+'/'+slug,{waitUntil:'networkidle'});
  const rs=await rp.locator(storyHeading).evaluate(e=>({opacity:getComputedStyle(e).opacity,state:e.dataset.pageMotionState}));assert(rs.opacity==='1'&&rs.state==='done',slug+' reduced-motion');await reduced.close();
  const nojs=await browser.newContext({viewport:{width:360,height:800},javaScriptEnabled:false});const np=await nojs.newPage();await np.goto(origin+'/'+slug,{waitUntil:'networkidle'});
  assert(!await np.locator('#calc').isVisible(),slug+' noJS controls');assert(await np.locator('[data-catalog-preset]:visible,[data-hoodie-preset]:visible').count()===0,slug+' noJS preset');await np.locator('.catalog-prices>summary,.hd-rates>summary').click();assert(await np.locator('.catalog-prices table,.hd-rates table').first().isVisible(),slug+' noJS prices');await np.screenshot({path:`${out}/${slug}-nojs.png`});await nojs.close();
  results.push({slug,speeds,before,frames,reduced:rs,nojs:true,faq:true,gallery:true,focus:true});console.log(slug+' motion/reduced/noJS/FAQ/gallery/focus OK');
 }
 await fs.writeFile(out+'/results.json',JSON.stringify(results,null,2));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
