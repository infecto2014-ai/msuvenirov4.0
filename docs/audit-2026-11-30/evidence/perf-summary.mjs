// Run after perf-probe.mjs. Produce compact JSON with medians and explicit sample ranges.
import {readFileSync,writeFileSync} from 'node:fs';
const path = name => new URL(name,import.meta.url);
const {runs} = JSON.parse(readFileSync(path('perf-runs.json')));
const stats = (values,decimals=0) => {
  const v = values.filter(x=>Number.isFinite(x)).sort((a,b)=>a-b);
  if (!v.length) return null;
  const round = x=>+x.toFixed(decimals);
  return {n:v.length, med:round((v[Math.floor((v.length-1)/2)]+v[Math.ceil((v.length-1)/2)])/2), min:round(v[0]),max:round(v.at(-1))};
};
const groups = new Map();
for (const run of runs) {
  const key = run.profile+' '+run.route;
  const group = groups.get(key) || []; group.push(run);groups.set(key,group);
}
const summary = [];
const kb = n=>n/1024;
const size =(rs,rx)=>kb(rs.filter(r=>rx.test(r.url)).reduce((a,r)=>a+r.body,0));
for(const [key,g] of groups) {
  const get = (fn,dec) => stats(g.map(fn),dec);
  const resources = g.map(r=>r.initial.resourceEntries);
  const sizes = rx => stats(resources.map(rs=>size(rs,rx)));
  const images = /\.(webp|png|jpe?g|svg|ico|avif)$/i;
  const fonts = /\.(woff2?|ttf|otf)$/i;
  const lcpElements = g.map(r=>[r.initial.lcp?.tag,r.initial.lcp?.cls,r.initial.lcp?.url,r.initial.lcp?.text?.slice(0,55)]);
  const last = g.at(-1).initial.resourceEntries;
  const actionMs = (index) => get(r=>{
    const a = r.interactions[index];
    if (!a?.executed) return;
    const events = a.events.filter(e=>e.id>0 || e.type==='first-input');
    return events.length ? Math.max(...events.map(e=>e.duration)) : undefined;
  });
  const largest = [...last].sort((a,b)=>b.body-a.body).slice(0,6).map(r=>({url:r.url,kib:Math.round(kb(r.body)),start:r.start,end:r.end}));
  summary.push({key,lcpMs:get(r=>r.initial.lcp?.ms),cls:get(r=>r.cls,4),fcpMs:get(r=>r.initial.fcp),ttfbMs:get(r=>r.initial.ttfb),
    nReq:stats(resources.map(r=>r.length)),nonempty:stats(resources.map(r=>r.filter(x=>x.body>0).length)),bodyKiB:sizes(/./),jsKiB:sizes(/\.js$/),cssKiB:sizes(/\.css$/),
    imgKiB:sizes(images),fontKiB:sizes(fonts),jsRequests:stats(resources.map(r=>r.filter(x=>x.url.endsWith('.js')).length)),
    imgRequests:stats(resources.map(r=>r.filter(x=>images.test(x.url)).length)),
    longTaskMax:get(r=>Math.max(0,...r.initial.longTasks.map(x=>x.duration))),
    tasksOver50ms:get(r=>r.initial.longTasks.length),readyEditorMs:get(r=>r.initial.editorProductReady),
    consentMs:actionMs(0),actionMs:actionMs(1),interactions:g.map(r=>r.interactions.map(a=>({label:a.label,executed:a.executed,ms:a.maxEventMs}))),
    non2xx:[...new Set(resources.flat().filter(r=>r.status!==200).map(r=>r.status+' '+r.url))],
    external:[...new Set(g.flatMap(r=>r.external))],lcpElements,largest});
}
writeFileSync(path('perf-summary.json'),JSON.stringify(summary,null,2));
console.table(summary.map(x=>({route:x.key,lcp:x.lcpMs?.med,cls:x.cls?.med,requests:x.nReq?.med,bodyKiB:x.bodyKiB?.med,js:x.jsKiB?.med,css:x.cssKiB?.med,images:x.imgKiB?.med,fonts:x.fontKiB?.med,editor:x.readyEditorMs?.med})));
