/* node seo-probe.cjs <production dist>. NODE_PATH must resolve playwright. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:4400';
const site = 'https://msuvenirov.ru';
const dist = path.resolve(process.argv[2]);

function inspect({ html, route, origin }) {
  const d = html ? new DOMParser().parseFromString(html, 'text/html') : document;
  const clean = s => (s ?? '').replace(/\s+/g, ' ').trim();
  const norm = s => clean(s).toLowerCase().replace(/[^a-zа-яё0-9]/gu, '');
  const meta = name => [...d.querySelectorAll('meta')].filter(m => m.name === name || m.getAttribute('property') === name).map(m => m.content);
  const schemas = [], invalid = [];
  for (const n of d.querySelectorAll('script[type="application/ld+json"]')) {
    try { const obj = JSON.parse(n.textContent); schemas.push(...(obj['@graph'] ?? (Array.isArray(obj) ? obj : [obj]))); }
    catch (error) { invalid.push(error.name); }
  }
  const body = d.body.cloneNode(true);
  body.querySelectorAll('script,style,template,dialog,noscript').forEach(n => n.remove());
  const words = norm(body.textContent);
  const links = [...d.querySelectorAll('a[href]')].map(n => {
    let url;
    try { url = new URL(n.getAttribute('href'), origin + route); } catch {return null;}
    return url.origin === origin ? { path:url.pathname, fragment:decodeURIComponent(url.hash.slice(1)), label:clean(n.textContent || n.getAttribute('aria-label')).slice(0,80) } : null;
  }).filter(Boolean);
  const crumbs = [...d.querySelectorAll('nav')].find(n => /крошк/i.test(n.getAttribute('aria-label')));
  const FAQ = schemas.filter(s => s['@type'] === 'FAQPage').flatMap(s => s.mainEntity??[]);
  const business = schemas.find(s => [].concat(s['@type']).includes('LocalBusiness'));
  const service = schemas.find(s=>s['@type']==='Service');
  const trail = schemas.find(s=>s['@type']==='BreadcrumbList')?.itemListElement ?? [];
  const main = body.querySelector('main');
  for (const n of main?.querySelectorAll('footer,header nav,nav,astro-island[props] script')??[])n.remove();
  const tokens = clean(main?.textContent).toLowerCase().match(/[a-zа-яё0-9]+/gu)??[];
  const shingles = [];
  for(let i=0;i+4<tokens.length;i++)shingles.push(tokens.slice(i,i+5).join(' '));
  return {
    shingles, calendarPack: route==='/kalendari' ? [...d.querySelectorAll('.ob-price-table')].filter(n=>/карманн/i.test(n.querySelector('h3')?.textContent??'')).map(n=>clean(n.textContent).slice(-280)):undefined,
    altMissing:[...d.querySelectorAll('img:not([alt])')].length,
    h1WithoutAriaHidden:[...d.querySelectorAll('h1')].map(n=>{const copy=n.cloneNode(true);copy.querySelectorAll('[aria-hidden="true"]').forEach(n=>n.remove());return clean(copy.textContent)}),
    lang:d.documentElement.lang, title:[...d.querySelectorAll('title')].filter(t=>t.closest('head')).map(t=>clean(t.textContent)),
    description:meta('description'), h1:[...d.querySelectorAll('h1')].map(n=>clean(n.textContent)), robots:meta('robots'),
    canonical:[...d.querySelectorAll('link[rel="canonical"]')].map(n=>n.getAttribute('href')), viewport:meta('viewport'),og:Object.fromEntries(['og:type','og:locale','og:title','og:description','og:url','og:image','twitter:card'].map(k=>[k,meta(k)])),
    icons:[...d.querySelectorAll('link[rel*="icon"],link[rel="manifest"]')].map(n=>n.getAttribute('href')),
    ids:[...d.querySelectorAll('[id]')].map(n=>n.id), links,
    schemaTypes:schemas.flatMap(s=>s['@type']), schemaInvalid:invalid, faqCount:FAQ.length,
    faqExceptions:FAQ.filter(q=>!words.includes(norm(q.name)) || !words.includes(norm(q.acceptedAnswer?.text))).map(q=>({q:q.name,qPresent:words.includes(norm(q.name)),answerPresent:words.includes(norm(q.acceptedAnswer?.text))})),
    breadcrumb: trail.map(x=>({path:new URL(x.item).pathname,label:x.name})),
    visibleBreadcrumb:crumbs ? clean(crumbs.textContent):null,
    servicePrice:service?.offers?.lowPrice, servicePriceUnit:service?.offers?.priceSpecification?.unitText,
    servicePriceNumberPresent:service?.offers?.lowPrice!=null ? words.includes(norm(String(service.offers.lowPrice))):null,
    businessTelephoneLinked:business ? [...d.querySelectorAll('a[href^="tel:"]')].some(a=>a.getAttribute('href').replace(/\D/g,'')===business.telephone.replace(/\D/g,'')):null,
    businessCityInPage:business ? words.includes(norm(business.address.addressLocality)):null,
    mainWords:clean(body.querySelector('main')?.textContent).split(' ').filter(Boolean).length,
    stub:words.includes(norm('Эта страница переезжает в новый дизайн')),
  };
}

(async()=>{
 const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args:['--disable-background-networking']});
 const context = await browser.newContext({serviceWorkers:'block', reducedMotion:'reduce'});
 await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   return u.origin===base && ['GET','HEAD'].includes(r.request().method()) ? r.continue() : r.abort();
 });
 const shell = await context.newPage(), pages = {}, live = {};
 try {
   for (const name of (await fs.readdir(dist)).filter(n=>n.endsWith('.html')).sort()) {
     const route=name==='index.html'?'/':'/'+name.slice(0,-5);
     const html=await fs.readFile(path.join(dist,name),'utf8');
     pages[route]=await shell.evaluate(inspect,{html,route,origin:site});
   }
   const sm=await fs.readFile(path.join(dist,'sitemap.xml'),'utf8');
   const sitemap=await shell.evaluate(s=>{
     const d=new DOMParser().parseFromString(s,'application/xml');
     return {valid:!d.querySelector('parsererror'),urls:[...d.getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9','loc')].map(n=>n.textContent),images:[...d.getElementsByTagNameNS('http://www.google.com/schemas/sitemap-image/1.1','loc')].map(n=>n.textContent)};
   },sm);
   const rows = Object.entries(pages);
   const indexable = rows.filter(([,q])=>!q.robots.some(x=>x.includes('noindex'))).map(([r])=>r);
   const indexSet=new Set(indexable);
   const status={}, paths=new Set([...Object.keys(pages),...indexable.flatMap(r=>r==='/'?['/index.html']: [r+'/',r+'.html']),'/audit-prelaunch-missing','/privacy-policy','/portfolio?utm_source=qa','/analytics-frame/','/analytics-frame/index.html','/favicon-512.png','/robots.txt','/sitemap.xml','/site.webmanifest']);
   for (const [,q] of rows) for(const u of [...q.icons,...q.og['og:image']])paths.add(new URL(u,site).pathname);
   for (const u of [...sitemap.urls,...sitemap.images]) paths.add(new URL(u).pathname);
   for(const [r,q] of rows) for(const l of q.links) paths.add(l.path);
   for (const r of paths) {
      const res=await context.request.get(base+r,{maxRedirects:0,timeout:5000});
      status[r]={status:res.status(),location:res.headers().location??null,type:res.headers()['content-type']??null,xRobotsTag:res.headers()['x-robots-tag']??null};
      if(r==='/portfolio?utm_source=qa')status[r].canonical=(await res.text()).match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if(r==='/audit-prelaunch-missing') status[r].usesCustom404=(await res.text()).includes('Страница не найдена');
      await res.dispose();
   }
   const broken=[], anchors=[], stubLinks=[], out={};
   const checkedLinks=new Set(), checkedAnchors=new Set();
   for(const [r,q] of rows) {
     out[r]=[];
     for(const l of q.links){
       checkedLinks.add(l.path);
       if(!status[l.path] || status[l.path].status>=400) broken.push({from:r,...l});
       const target=pages[l.path];
       if(!target)continue;
       if(!out[r].includes(l.path))out[r].push(l.path);
       if(l.fragment)checkedAnchors.add(l.path+'#'+l.fragment);
       if(l.fragment&&!target.ids.includes(l.fragment))anchors.push({from:r,...l});
       if(indexSet.has(r) && target.stub)stubLinks.push({from:r,...l});
     }
   }
   const distFromHome={'/':0}, queue=['/'];
   while(queue.length){const current=queue.shift(); for(const child of out[current])if(!(child in distFromHome)){distFromHome[child]=distFromHome[current]+1;queue.push(child);}}
   const duplicate = getter=>{
     const groups=new Map();for(const r of indexable){const value=getter(pages[r]);groups.set(value,[...(groups.get(value)??[]),r]);}
     return [...groups.values()].filter(g=>g.length>1);
   };
   for(const route of ['/','/pechat-na-futbolkah','/pechat-na-kruzhkah','/korporativnym-klientam','/portfolio']){
     const p=await context.newPage();await p.goto(base+route,{waitUntil:'load'});await p.waitForFunction(()=>!!document.querySelector('main'));
     const result=await p.evaluate(inspect,{route,origin:base});
     live[route]={schemaTypes:result.schemaTypes,faqCount:result.faqCount,h1:result.h1,faqExceptions:result.faqExceptions};await p.close();
   }
   const pairs=[];
   for(let i=0;i<indexable.length;i++)for(let j=i+1;j<indexable.length;j++){const first=indexable[i],second=indexable[j];const a=new Set(pages[first].shingles),b=new Set(pages[second].shingles);const common=[...a].filter(s=>b.has(s)).length;pairs.push({first,second,jaccard:common/(a.size+b.size-common)});}
   pairs.sort((a,b)=>b.jaccard-a.jaccard);
   const inventory=Object.fromEntries(rows.map(([r,v])=>{const {ids,links,shingles,...rest}=v;return[r,{...rest,linkCount:links.length,depth:distFromHome[r]??null}]}));
   const report={origin:site,fixture:base,browser:browser.version(),sitemap,indexable,status,inventory,live,closestMainText:pairs.slice(0,5),robots:await fs.readFile(path.join(dist,'robots.txt'),'utf8'),manifest:JSON.parse(await fs.readFile(path.join(dist,'site.webmanifest'),'utf8')),duplicates:{title:duplicate(q=>q.title.join()),description:duplicate(q=>q.description.join()),h1:duplicate(q=>q.h1.join())},graph:{unreachableIndexable:indexable.filter(r=>!(r in distFromHome)),broken,anchors,stubLinks,distinctTargets:checkedLinks.size,distinctFragments:checkedAnchors.size}};
   await fs.writeFile(path.join(__dirname,'seo-results.json'),JSON.stringify(report,null,2));
   console.log(JSON.stringify({indexable:indexable.length,html:rows.length,requests:paths.size,broken:broken.length,anchors:anchors.length,stubLinks:stubLinks.length,orphans:report.graph.unreachableIndexable,duplicates:report.duplicates}));
 } finally {await browser.close();}
})().catch(e=>{ console.error(e.message);process.exitCode=1;});
