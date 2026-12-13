// Browser regression checks for the seven rebuilt pages. See docs/catalog-qa.md.
const qaOut=process.env.CATALOG_QA_OUT||'work/catalog-check';
const {chromium}=require(process.env.CATALOG_PLAYWRIGHT || 'playwright');
const fs=require('node:fs/promises');
const assert=(v,m)=>{if(!v)throw Error(m)};
(async()=>{
 await fs.mkdir(qaOut,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CATALOG_CHROME?{executablePath:process.env.CATALOG_CHROME}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});await page.route(/mc\.yandex\.ru/,r=>r.fulfill({body:''}));
 const key='msuvenirov:estimate:v1',base=(process.env.QA_BASE||'http://127.0.0.1:4339');
 const expandEstimate=async()=>{
  const list=page.locator('dialog[open] .order-items');
  await list.waitFor({state:'visible'});
  if(!(await list.evaluate(el=>el.open)))await list.locator('summary').click();
 };
 await page.goto(base+'/pechat-na-hudi',{waitUntil:'networkidle'});
 const cookies=page.locator('[data-cookie-choice="off"]');
 if(await cookies.isVisible())await cookies.click();
 await page.locator('.garment-calc .tc-save').click();
 const before=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert(before.length===1&&before[0].total===3400,'hoodie default quote');
 await page.reload({waitUntil:'networkidle'});await page.locator('.calc-estimate[open]').waitFor();await page.getByRole('button',{name:'Изменить позицию «Худи»'}).click();
 await page.getByRole('button',{name:'Спина',exact:true}).click();await page.getByRole('button',{name:'А3 · 28×38 см',exact:true}).click();
 await page.getByRole('button',{name:'Обновить',exact:true}).click();
 const after=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert(after.length===1&&after[0].id===before[0].id&&after[0].total===3700&&after[0].calc.sel.options.place1==='back','hoodie edit quote/id/zone');
 await page.locator('.garment-calc .tc-order').click();await page.locator('dialog[open] .order-items').waitFor({state:'visible'});assert((await page.locator('dialog[open] .order-items').innerText()).includes('Спина'),'zone in form');await page.keyboard.press('Escape');
 await page.goto(base+'/dtf-pechat',{waitUntil:'networkidle'});await page.locator('.sc-option').filter({hasText:'Сублимация'}).click();await page.locator('.sc-option').filter({hasText:'А4'}).first().click();
 const qty=page.locator('.sc-quantity input');await qty.fill('5');await page.getByRole('button',{name:'В смету',exact:true}).click();
 const sheet=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).at(-1),key);assert(sheet.total===450&&sheet.calc.sel.options.variant==='a4','sheet A4 quote');
 await page.getByRole('button',{name:'Оставить заявку',exact:true}).click();await expandEstimate();await page.locator('dialog[open]').getByLabel('Количество листов',{exact:true}).waitFor({state:'visible'});await page.keyboard.press('Escape');
 await page.goto(base+'/sublimacionnaya-pechat',{waitUntil:'networkidle'});await page.locator('.sc-option').filter({hasText:'Наша футболка'}).click();await page.locator('.sc-quantity input').fill('2000');await page.getByRole('button',{name:'Оставить заявку',exact:true}).click();
 await expandEstimate();const inputs=page.locator('dialog[open] input[aria-label="Количество, шт"]');const last=inputs.last();await last.fill('2001');await last.press('Tab');assert(await last.inputValue()==='2000','sublimation max in form');await page.keyboard.press('Escape');
 // Editing quantities in the estimate must keep the calculator in sync, even in a mixed order.
 await page.goto(base+'/pechat-na-kruzhkah',{waitUntil:'networkidle'});
 const estimate=page.locator('.calc-estimate'), mug=estimate.locator('li').last();
 const count=await estimate.locator('li').count();
 await page.locator('.oc-save').click();
 const mugQty=page.locator('[data-object-qty]');
 const next=Number(await mugQty.inputValue())+1;
 await mug.locator('.ce-qty button').last().click();
 assert(Number(await mugQty.inputValue())===next,'inline mug quantity in calculator');
 await mug.locator('.ce-edit').click();
 await mugQty.fill(String(next+1));await page.locator('.oc-save').click();
 assert(await estimate.locator('li').count()===count+1&&Number(await mug.locator('input').inputValue())===next+1,'update in place');
 await mug.locator('.ce-remove').click();await mug.getByText('Отмена').click();
 assert(await estimate.locator('li').count()===count+1,'cancel removal');
 await mug.locator('.ce-remove').click();await mug.locator('.ce-confirm').click();
 assert(await estimate.locator('li').count()===count,'remove only selected row');
 // Navigation and refresh use the real header rather than direct deep links.
 await page.goto(base+'/',{waitUntil:'networkidle'});await page.locator('header .desktop-catalog>summary').click();await page.locator('header .desktop-catalog a[href="/pechat-na-kepkah"]').click();await page.waitForURL('**/pechat-na-kepkah');await page.reload({waitUntil:'networkidle'});await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(1600);assert(await page.locator('.footer-ink').evaluateAll(els=>els.length===2&&els.every(e=>getComputedStyle(e).clipPath==='none')),'navigation/reduced footer');
 await fs.writeFile(qaOut+'/order-review.json',JSON.stringify({hoodie:{before:before[0].total,after:after[0].total,sameId:true,zone:'back'},sheets:{total:sheet.total,format:'a4',unit:'лист'},sublimationMax:2000,navigation:true,refresh:true,footer:true,ordersSent:0},null,2));
 console.log('Root review: quotes/edit/form units/max/navigation/refresh/footer OK; no orders sent');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
