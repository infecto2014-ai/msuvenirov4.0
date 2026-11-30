/* Local UI audit. Set NODE_PATH to Playwright, AXE_PATH to axe.min.js, and CHROMIUM_PATH if needed.
   node ux-browser.cjs [scan|flows|forms|fallback] */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const mode = process.argv[2] || 'scan';
const port = Number(process.env.UX_PORT || (mode === 'forms' ? 4399 : 4397));
const base = 'http://127.0.0.1:' + port;
const suffix = port===4400?'-production':'';
const out = {mode, base, started:new Date().toISOString(), checks:[], console:[], failed:[], external:[], http:[], mock:[], scans:[], axe:[]};
const save = () => fs.writeFileSync(path.join(__dirname, 'ux-'+mode+suffix+'.json'),JSON.stringify(out,null,2));
const snap = (p,f) => p.screenshot({path:path.join(__dirname,'ux-'+f+suffix+'.png'),animations:'disabled'});
const widths = [360,768,1024,1440];
const routes = ['/', '/pechat-na-futbolkah', '/pechat-na-hudi','/pechat-na-kruzhkah', '/dtf-pechat','/vizitki','/korporativnym-klientam','/portfolio','/otzyvy','/o-nas','/konstruktor','/privacy'];
let reply = 503;
async function context(browser, width,opts={}) {
  const c = await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block',...opts});
  await c.route('**/*', async r => {
    const q=r.request(), u=new URL(q.url());
    if(u.protocol==='data:' || u.protocol==='blob:') return r.continue();
    if(u.origin!==base){out.external.push({method:q.method(),url:q.url()});return r.abort();}
    if(u.pathname==='/api/orders' && mode==='forms') {
      out.mock.push({status:reply,method:q.method(),bytes:q.postDataBuffer()?.length});
      return r.fulfill({status:reply,contentType:'application/json',body:JSON.stringify(reply===200?{success:true}:{error:'Тестовая ошибка сервиса'})});
    }
    if(q.method()!=='GET' && q.method()!=='HEAD'){out.failed.push({blocked:q.method(),url:q.url()});return r.abort();}
    return r.continue();
  });
  await c.routeWebSocket(/.*/, ws => ws.close());
  return c;
}
async function page(c) {
 const p=await c.newPage();p.setDefaultTimeout(5500);
 p.on('console',m=>{if(m.type()==='error')out.console.push({page:p.url(),message:m.text(),at:m.location().url})});
 p.on('pageerror',e=>out.console.push({page:p.url(),exception:e.message}));
 p.on('response',r=>{if(r.status()>=400)out.http.push({page:p.url(),url:r.url(),status:r.status()})});
 p.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')out.failed.push({page:p.url(),url:r.url(),error:r.failure()?.errorText})});
 return p;
}
async function go(p,url){await p.goto(base+url,{waitUntil:'load'});await p.evaluate(()=>document.fonts.ready);}
async function cookies(p){const b=p.locator('[data-cookie-choice=off]');if(await b.isVisible())await b.click();}
async function run(name,fn){try {const data=await fn();out.checks.push({name,ok:true,data});}catch(e){out.checks.push({name,ok:false,error:String(e).slice(0,850)});}save();}
async function axe(p,state){await p.addScriptTag({path:process.env.AXE_PATH});const result=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},reporter:'v2'});return {passes:a.passes.length,incomplete:a.incomplete.map(v=>v.id),violations:a.violations.map(v=>({id:v.id,impact:v.impact,tags:v.tags,total:v.nodes.length,nodes:v.nodes.slice(0,6).map(n=>({selector:n.target,html:n.html.slice(0,420),summary:n.failureSummary,details:n.any.map(x=>({id:x.id,data:x.data}))}))}))};});out.axe.push({url:p.url(),width:p.viewportSize().width,state,...result});}
async function scan(browser){
 for(const width of widths){
  const c=await context(browser,width),p=await page(c);
  for(const route of routes)await run(width+' '+route,async()=>{
   const resp=await p.goto(base+route,{waitUntil:'load'});await cookies(p);await p.evaluate(()=>document.fonts.ready);
   if(route==='/konstruktor'){await p.locator('.kz-tools').waitFor();await p.waitForLoadState('networkidle');await p.waitForTimeout(350);}
   const data=await p.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,h1:[...document.querySelectorAll('h1')].map(e=>e.innerText),lang:document.documentElement.lang,main:document.querySelectorAll('main').length,links:document.links.length}));
   out.scans.push({route,width,status:resp.status(),...data});
   if(width===360||width===1440){
    if(['/','/konstruktor','/korporativnym-klientam','/pechat-na-futbolkah','/portfolio'].includes(route)) await snap(p,(route.slice(1)||'home')+'-'+width);
    if(width===360 || ['/', '/konstruktor','/pechat-na-futbolkah','/korporativnym-klientam'].includes(route))await axe(p,'page');
   }
  });
  await c.close();
 }
}
async function flows(browser){
 for(const width of widths){
  const c=await context(browser,width),p=await page(c);
  await run('keyboard menu and route '+width,async()=>{
   await go(p,'/');await p.keyboard.press('Tab');const first=await p.locator(':focus').innerText();await p.keyboard.press('Enter');const skip=await p.evaluate(()=>document.activeElement.id);await cookies(p);
   const compact=await p.locator('.menu-toggle').isVisible();const trigger=p.locator(compact?'.menu-toggle':'.desktop-catalog>summary');
   await trigger.focus();await p.keyboard.press('Enter');assert.equal(await trigger.evaluate(e=>e.parentElement.open),true);await p.keyboard.press('Escape');assert.equal(await trigger.evaluate(e=>e.parentElement.open),false);assert(await trigger.evaluate(e=>e===document.activeElement));await p.keyboard.press('Enter');
   if(compact){await p.locator('.mobile-panel .accordion>summary').first().press('Enter');await p.locator('.mobile-group>summary').first().press('Enter');}
   const link=p.locator('header a[href="/pechat-na-futbolkah"]:visible').first();await link.press('Enter');await p.waitForURL('**/pechat-na-futbolkah');return {compact,first,skip};
  });
  await run('order dialog '+width,async()=>{await go(p,'/');await cookies(p);await p.locator('astro-island:has(dialog.order):not([ssr])').waitFor({state:'attached'});const b=p.locator('[data-order]:visible').first();await b.focus();await p.keyboard.press('Enter');const dlg=p.locator('dialog.order[open]');await dlg.waitFor();const box=await dlg.boundingBox();const first=await p.locator(':focus').getAttribute('class');await p.keyboard.press('Shift+Tab');const trap=await p.evaluate(()=>({focused:document.activeElement?.outerHTML.slice(0,120),inside:!!document.activeElement.closest('dialog')}));const disabled=await dlg.locator('[type=submit]').isDisabled();assert.equal(disabled,port!==4400);const phone=disabled?await dlg.getByRole('link',{name:'Позвоните нам'}).getAttribute('href'):null;if(width===360){await snap(p,'order-360');await axe(p,'order-dialog');}await p.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});return {box,first,trap,returnFocus:await b.evaluate(e=>e===document.activeElement),phone};});
  await run('gallery keyboard '+width,async()=>{await go(p,'/portfolio');const b=p.locator('[data-pf-photo]').first();await b.press('Enter');const dlg=p.locator('[data-pf-dialog][open]');await dlg.waitFor();const before=await dlg.locator('h2').innerText();await p.keyboard.press('ArrowRight');const after=await dlg.locator('h2').innerText();assert.notEqual(before,after);await p.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});return {before,after,returnFocus:await b.evaluate(e=>e===document.activeElement)};});
  if([360,1440].includes(width)){
   await run('estimate add edit remove '+width,async()=>{
    await go(p,'/pechat-na-hudi');await p.getByRole('button',{name:'Добавить в смету',exact:true}).click();const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('msuvenirov:estimate:v1')));const before=(await state())[0];await p.reload();await p.locator('.tc-estimate>summary').click();await p.getByRole('button',{name:'Редактировать позицию «Худи»'}).click();await p.getByRole('button',{name:'Спина',exact:true}).click();await p.getByRole('button',{name:'А3 28×38 см',exact:true}).click();await p.getByRole('button',{name:'Сохранить изменения',exact:true}).click();const after=(await state())[0];assert.equal(after.id,before.id);assert.equal(after.total,3700);await p.getByRole('button',{name:'Оформить заявку',exact:true}).click();
    const d=p.locator('dialog.order[open]');await d.waitFor();const del=d.locator('[aria-label*="Удалить"]').first();if(!await del.isVisible())await d.locator('.order-items>summary').click();await del.click();assert.equal((await state()).length,0);await p.keyboard.press('Escape');return {from:before.total,to:after.total,positionPreserved:true,removed:true};
   });
   await run('editor template to estimate '+width,async()=>{
    await go(p,'/konstruktor');const add=p.getByRole('button',{name:'Добавить принт',exact:true});await add.click();await p.locator('.kz-add-menu').getByRole('button',{name:'Текст',exact:true}).click();const edit=p.locator('textarea[aria-label="Текст надписи"]');await edit.fill('Локальная проверка');if(await p.locator('.kz-sheet-done').isVisible())await p.locator('.kz-sheet-done').click();const b=p.locator('.kz-top button').filter({hasText:/смет|готов/i}).last();await b.click();const d=p.getByRole('dialog',{name:'Готово'});await d.waitFor();const action=d.getByRole('button',{name:/в смету/i});const snapshot=await d.ariaSnapshot();await action.click();await p.waitForURL(/pechat-na-futbolkah.*#zakaz/,{timeout:25000});const rows=await p.evaluate(()=>JSON.parse(localStorage.getItem('msuvenirov:estimate:v1')).map(x=>({title:x.title,qty:x.qty,total:x.total,design:!!x.design})));return {rows,snapshot:snapshot.slice(0,2400)};
   });
  }
  await c.close();
 }
}
async function forms(browser){
 const c=await context(browser,360),p=await page(c);await go(p,'/');await cookies(p);
 const dlg=p.locator('dialog.order'),contact=dlg.locator('[name=contact]'),agree=dlg.locator('[name=consent]'),submit=dlg.locator('[type=submit]');const open=async()=>{await p.locator('[data-order]:visible').first().click();await dlg.waitFor({state:'visible'});};
 for(const [method,value] of [['telegram','@audit_example'],['max','https://max.ru/u/example'],['email','audit@example.test'],['phone','+7 900 000-00-00']])await run('form '+method,async()=>{
  if(await dlg.isVisible())await p.keyboard.press('Escape');await p.locator('astro-island[component-export=default]:has(dialog.order):not([ssr])').waitFor({state:'attached'});await open();await dlg.locator('label').filter({has:p.locator('input[value="'+method+'"]')}).click();
  await submit.click();const invalid=await dlg.locator('[aria-invalid=true]').evaluateAll(es=>es.map(e=>e.name||e.tagName));const initialFocus=await p.evaluate(()=>document.activeElement.name);
  await contact.fill(value);await dlg.locator('textarea:visible').fill('Локальная проверка');if(method==='telegram')await dlg.locator('input[type=file]').setInputFiles({name:'mock.txt',mimeType:'text/plain',buffer:Buffer.from('Local example')});await agree.check();
  if(method==='telegram'){reply=503;await submit.click();await dlg.getByText('Тестовая ошибка сервиса',{exact:true}).waitFor();assert.equal(await contact.inputValue(),value);}
  reply=200;await submit.click();await dlg.getByText('Заявка отправлена',{exact:true}).waitFor();const success=await dlg.ariaSnapshot();await p.keyboard.press('Escape');return {invalid,initialFocus,success};
 });
 await c.close();
}
async function fallback(browser){
 const c=await context(browser,360,{javaScriptEnabled:false});const p=await page(c);
 for(const route of ['/','/pechat-na-futbolkah','/konstruktor','/portfolio'])await run('no JS '+route,async()=>{await go(p,route);const d=await p.evaluate(()=>({mainText:document.querySelector('main').innerText.slice(0,350),phones:[...document.querySelectorAll('a[href^="tel:"]')].filter(e=>e.getClientRects().length).length,skip:!!document.querySelector('.skip-link'),noscript:[...document.querySelectorAll('noscript')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,4),overflow:document.documentElement.scrollWidth>innerWidth}));if(route==='/'){const b=p.locator('summary.menu-toggle');await b.press('Enter');assert(await b.evaluate(e=>e.parentElement.open));}return d;});await c.close();
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});try{out.browser=browser.version();await ({scan,flows,forms,fallback,details,confirm})[mode](browser);}finally{await browser.close();save();} console.log(mode,JSON.stringify({passed:out.checks.filter(x=>x.ok).length,failed:out.checks.filter(x=>!x.ok).map(x=>x.name+': '+x.error),violations:out.axe.map(x=>x.violations.length),console:out.console.length}));})().catch(e=>{console.error(e);process.exitCode=1});

async function details(browser){
 const c=await context(browser,360),p=await page(c);
 const focus=()=>p.evaluate(()=>({tag:document.activeElement.tagName,cls:document.activeElement.className,label:document.activeElement.getAttribute('aria-label'),text:document.activeElement.textContent.slice(0,55)}));
 await run('stable mobile editor and normal network',async()=>{
  await go(p,'/konstruktor');await cookies(p);await p.locator('.kz-tools').waitFor();await p.waitForLoadState('networkidle');await p.waitForTimeout(800);await snap(p,'editor-settled-360');
  return p.evaluate(()=>({img:[...document.querySelectorAll('.kz-stagehost image')].map(e=>({href:e.getAttribute('href')?.slice(0,160),width:e.getBoundingClientRect().width})),sheets:[...document.styleSheets].map(s=>s.href).filter(Boolean),resources:performance.getEntriesByType('resource').filter(r=>/photo-template\.css|\.webp/.test(r.name)).map(r=>({url:r.name,response:r.responseStatus})).slice(0,18)}));
 });
 await run('keyboard swatches and focus',async()=>{
  await p.setViewportSize({width:1440,height:900});await p.waitForTimeout(250);const b=p.locator('.kz-colorsbar button').nth(1);await b.focus();const before=await focus();await p.keyboard.press('Enter');await p.waitForTimeout(300);const after=await focus();const current=await p.locator('.kz-colorsbar button.is-on').evaluate(e=>({color:e.title,pressed:e.getAttribute('aria-pressed'),checked:e.getAttribute('aria-checked'),role:e.getAttribute('role')}));const snapshot=await p.locator('.kz-colorsbar').ariaSnapshot();await p.keyboard.press('Tab');return {before,after,current,nextTab:await focus(),snapshot};
 });
 await run('attribution hit size',async()=>{
  await p.setViewportSize({width:360,height:800});await go(p,'/');const a=p.locator('.map-credit a');await a.scrollIntoViewIfNeeded();return a.evaluate(a=>{const r=a.getBoundingClientRect(),x=r.x+r.width/2;const z=[...Array(81)].map((_,i)=>({y:Math.floor(r.y)-40+i,hit:document.elementFromPoint(x,Math.floor(r.y)-40+i)?.closest('a')===a})).filter(t=>t.hit);return {bounds:r.toJSON(),pseudoHeight:getComputedStyle(a,'::after').height,hitHeight:z.length,from:z[0],to:z.at(-1)};});
 });
 await run('solid foreground contrast',async()=>{
  await go(p,'/');const palette=await p.evaluate(()=>{const rgb=s=>s.match(/[\d.]+/g).map(Number).slice(0,3);const lum=s=>rgb(s).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
   return ['.hero-order','header .order','.map-credit a','.location-route','.hero-copy p'].map(sel=>{const e=document.querySelector(sel);if(!e)return {sel};const fg=getComputedStyle(e).color;let bg='rgb(255, 255, 255)',a=e;while(a){const b=getComputedStyle(a).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(b)){bg=b;break;}a=a.parentElement;}const vals=[lum(fg),lum(bg)].sort((a,b)=>b-a);return {sel,fg,bg,ratio:+((vals[0]+.05)/(vals[1]+.05)).toFixed(2)};});});return palette;
 });
 await run('generic dialog real tab sequence',async()=>{await go(p,'/');await p.locator('astro-island:has(dialog.order):not([ssr])').waitFor({state:'attached'});const b=p.locator('[data-order]:visible').first();await b.press('Enter');const d=p.locator('dialog.order[open]');await d.waitFor();const sequence=[];for(let i=0;i<4;i++){sequence.push(await focus());await p.keyboard.press('Shift+Tab');}await p.keyboard.press('Escape');return sequence;});
 await run('corporate order and invalid file',async()=>{await go(p,'/korporativnym-klientam');await p.locator('astro-island:has(dialog.order):not([ssr])').waitFor({state:'attached'});const b=p.locator('[data-corporate-inquiry]:visible').first();await b.click();const d=p.locator('dialog.order[open]');await d.waitFor();const title=await d.locator('h2').first().innerText();await d.locator('input[type=file]').setInputFiles({name:'unaccepted.foo',mimeType:'text/plain',buffer:Buffer.from('Audit')});const err=await d.locator('[role=alert]').first().innerText();const snapshot=await d.ariaSnapshot();await p.keyboard.press('Escape');return {title,err,snapshot:snapshot.slice(0,1800)};});
 await run('320px reflow and forced colors',async()=>{await p.setViewportSize({width:320,height:600});await p.emulateMedia({forcedColors:'active'});const rows=[];for(const r of ['/','/pechat-na-futbolkah','/konstruktor','/portfolio']){await go(p,r);rows.push({page:r,...await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,highContrast:matchMedia('(forced-colors:active)').matches}))});}return rows;});
 await run('keyboard visibility at 360',async()=>{
  await p.emulateMedia({forcedColors:'none'});await p.setViewportSize({width:360,height:800});const pages=[];
  for(const route of ['/','/pechat-na-futbolkah','/konstruktor']){
   await go(p,route);await cookies(p);if(route==='/konstruktor')await p.locator('.kz-tools').waitFor();
   const seen=new Set(),hidden=[];let count=0;
   for(let i=0;i<190;i++){
    await p.keyboard.press('Tab');const t=await p.evaluate(()=>{const e=document.activeElement;if(e===document.body)return null;
     const r=e.getBoundingClientRect(),b={left:Math.max(0,r.left),right:Math.min(innerWidth,r.right),top:Math.max(0,r.top),bottom:Math.min(innerHeight,r.bottom)};
     const hasView=b.left<b.right && b.top<b.bottom;const label=e.getAttribute('aria-label')||e.textContent.trim().slice(0,60)||e.getAttribute('name');let hits=[];
     if(hasView){for(const k of [.2,.5,.8])for(const v of [.2,.5,.8]){const top=document.elementFromPoint(b.left+(b.right-b.left)*k,b.top+(b.bottom-b.top)*v);if(top&&(top===e||e.contains(top)||top.closest('label')?.contains(e)))hits.push(1);}}
     return {i:[...document.querySelectorAll('*')].indexOf(e),tag:e.tagName,cls:e.className?.toString().slice(0,80),label,hasView,hits:hits.length,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};
    });
    if(!t)continue;if(seen.has(t.i))break;seen.add(t.i);count++;if(!t.hasView||!t.hits)hidden.push(t);
   }pages.push({route,count,candidates:hidden});
  }return pages;
 }); await c.close();
}



async function confirm(browser){
 const c=await context(browser,360),p=await page(c);
 await run('stable keyboard targets',async()=>{
  await go(p,'/');await cookies(p);await p.reload({waitUntil:'networkidle'});await p.bringToFront();await p.keyboard.press('Tab');await p.waitForTimeout(350);
  const visibility=()=>p.evaluate(()=>{const e=document.activeElement;return {label:e.getAttribute('aria-label')||e.textContent.trim().slice(0,45),hasFocus:document.hasFocus(),focus:e.matches(':focus'),visible:e.matches(':focus-visible'),top:getComputedStyle(e).top,rect:e.getBoundingClientRect().toJSON(),scrollY,opt:document.documentElement.style.cssText};});
  const skip=await visibility();await snap(p,'skip-focus');const piece=p.locator('.piece-link[href="/pechat-na-specodezhde"]');
  await piece.focus();await p.waitForTimeout(700);const workwear=await visibility();await piece.press('Enter');const d=p.locator('[data-product-dialog][open]');await d.waitFor();const title=await d.locator('h3').innerText();await p.keyboard.press('Escape');return {skip,workwear,title};
 });
 await run('review links and FAQ',async()=>{
  await go(p,'/otzyvy');const open=p.locator('.rp-text-link[href="#leave-review"]');await open.press('Enter');assert.equal(new URL(p.url()).hash,'#leave-review');const names=await p.locator('.rp-place-links a').allTextContents();await go(p,'/');const q=p.locator('.faq-question:visible').nth(1);await q.press('Enter');const disclosure=await q.evaluate(e=>({text:e.innerText,expanded:e.parentElement.open}));return {names,disclosure}; });
 await c.close();
}
