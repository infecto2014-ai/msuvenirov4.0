// From repo root: node docs/audit-2026-11-30/evidence/perf-assets.mjs ../.release-audit-a99cbb9/install/dist
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
const root = resolve(process.argv[2]);
const files = [];
function walk(rel = '') {
  for (const item of readdirSync(join(root,rel),{withFileTypes:true})) {
    const path = rel ? rel+'/'+item.name : item.name;
    if (item.isDirectory()) walk(path);
    else files.push({path, raw:statSync(join(root,path)).size, ext:extname(item.name).slice(1)});
  }
}
walk();
const group = key => {
  const out = {};
  for (const f of files) { const g = out[key(f)] ??= {files:0, bytes:0}; g.files++; g.bytes+=f.raw; }
  return Object.fromEntries(Object.entries(out).sort((a,b)=>b[1].bytes-a[1].bytes));
};
const text = files.filter(f=>['html','js','css','json','mjs'].includes(f.ext));
const top = f => [...f].sort((a,b)=>b.raw-a.raw).slice(0,15);
const duplicateGroups = new Map();
for (const f of files.filter(f=>/^(png|webp|jpg|jpeg|woff2|ttf)$/.test(f.ext))) {
  const hash = createHash('sha256').update(readFileSync(join(root,f.path))).digest('hex');
  const group = duplicateGroups.get(hash) || []; group.push(f); duplicateGroups.set(hash,group);
}
const duplicates = [...duplicateGroups.values()].filter(group=>group.length>1)
  .map(group=>({files:group.map(f=>f.path), raw:group[0].raw, duplicateBytes:group[0].raw*(group.length-1)}))
  .sort((a,b)=>b.duplicateBytes-a.duplicateBytes);
const html = text.filter(f=>f.ext==='html').map(f=>({path:f.path,raw:f.raw,
  gzip:gzipSync(readFileSync(join(root,f.path)),{level:6}).length}));
const textData = html.map(f=>[f.path,readFileSync(join(root,f.path),'utf8')]);
const pngRefs = Object.fromEntries(files.filter(f=>f.path.startsWith('img/v3/')&&f.ext==='png')
  .map(f=>[f.path,textData.filter(([_,html])=>html.includes('/'+f.path)).map(([path])=>path)]));
const report = {files:files.length, bytes:files.reduce((n,f)=>n+f.raw,0),
  byFolder:group(f=>f.path.includes('/')?f.path.split('/')[0]:'[root]'), byExt:group(f=>f.ext),
  largest:top(files), html:top(html), largestJs:top(text.filter(f=>f.ext==='js')),
  largestCss:top(text.filter(f=>f.ext==='css')), duplicates, pngRefs};
writeFileSync(new URL('./perf-assets.json',import.meta.url),JSON.stringify(report,null,2));
console.log(report.files,report.bytes,JSON.stringify(report.byFolder),report.largest[0],report.duplicates.length,
  'duplicate bytes',duplicates.reduce((a,g)=>a+g.duplicateBytes,0),'nonzero direct HTML references',
  Object.entries(pngRefs).filter(([_,r])=>r.length).length);
