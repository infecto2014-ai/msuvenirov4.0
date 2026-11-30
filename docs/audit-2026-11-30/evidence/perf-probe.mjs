// Node 22+ and an installed Chromium. Run from any directory against the loopback preview.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const base = 'http://127.0.0.1:4400';
const diagnostic = process.env.PERF_DIAGNOSTIC;
if (diagnostic && !['normal-cache','block-oswald'].includes(diagnostic)) throw new Error('Unknown diagnostic');
const output = new URL('./perf-'+(diagnostic || 'runs')+'.json', import.meta.url);
const routes = ['/', '/pechat-na-odezhde', '/pechat-na-futbolkah', '/pechat-na-kruzhkah', '/portfolio', '/konstruktor'];
const profiles = {
  mobile: { width: 390, height: 844, dpr: 2, cpu: 4, downMbps: 4, upMbps: 1.5, latency: 100 },
  desktop: { width: 1440, height: 900, dpr: 1, cpu: 1, downMbps: 20, upMbps: 10, latency: 20 }
};
const profileDir = await mkdtemp(join(tmpdir(), 'merch-perf-'));
const chrome = spawn(process.env.PERF_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=127.0.0.1',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--user-data-dir=' + profileDir,
  'about:blank'
], { windowsHide: true, stdio: ['ignore','ignore','pipe'] });
let diagnostics = '';
chrome.stderr.on('data', chunk=>{diagnostics=(diagnostics+chunk).slice(-2000)});

class Connection {
  id = 0;
  pending = new Map();
  constructor(ws) {
    this.ws = ws;
    ws.addEventListener('close', e => {
      for (const reply of this.pending.values()) reply.reject(new Error('Chrome disconnected ('+e.code+'). '+diagnostics));
      this.pending.clear();
    });
    ws.addEventListener('message', ({data}) => {
      const msg = JSON.parse(data);
      if (!msg.id) { this.event?.(msg); return; }
      const reply = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reply?.reject(new Error(JSON.stringify(msg.error)));
      else reply?.resolve(msg.result);
    });
  }
  send(method, params = {}, sessionId) {
    if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Socket closed at '+method+': '+diagnostics));
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, {resolve, reject});
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
}

function observe() {
  const e = window.auditEntries = {lcp: [], shifts: [], events: [], longTasks: []};
  if (location.pathname === '/konstruktor') {
    const mo = new MutationObserver(() => {
      if (document.querySelector('#konstruktor[data-product]')) {
        e.editorProductReady = performance.now();
        mo.disconnect();
      }
    });
    mo.observe(document, {subtree:true,attributes:true,attributeFilter:['data-product']});
  }
  const watch = (type, consume, opts = {}) => new PerformanceObserver(list => {
    for (const item of list.getEntries()) consume(item);
  }).observe({type, buffered: true, ...opts});
  watch('largest-contentful-paint', x => e.lcp.push({
    ms: x.startTime, size: x.size, tag: x.element?.tagName, cls: x.element?.className,
    url: x.url, text: x.element?.textContent?.trim().slice(0, 90)
  }));
  watch('layout-shift', x => e.shifts.push({
    ms: x.startTime, value: x.value, recent: x.hadRecentInput,
    sources: x.sources.map(s => ({tag: s.node?.nodeName, cls: s.node?.className?.toString()?.slice(0, 100),
      before:s.previousRect.toJSON(),after:s.currentRect.toJSON()}))
  }));
  const event = x => e.events.push({type: x.entryType, name: x.name, ms: x.startTime,
    duration: x.duration, processing: x.processingEnd - x.processingStart, id: x.interactionId});
  watch('event', event, {durationThreshold: 16});
  watch('first-input', event);
  watch('longtask', x => e.longTasks.push({ms: x.startTime, duration: x.duration}));
}

function firstScreen() {
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    url: location.href, viewport: [innerWidth, innerHeight, devicePixelRatio], readyAt: performance.now(),
    title: document.title, status: nav.responseStatus, ttfb: nav.responseStart,
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    lcp: window.auditEntries.lcp.at(-1), lcpHistory: window.auditEntries.lcp,
    shifts: window.auditEntries.shifts, longTasks: window.auditEntries.longTasks, editorProductReady:window.auditEntries.editorProductReady,
    resourceEntries: [nav, ...performance.getEntriesByType('resource')].filter(x => x.name.startsWith(location.origin)).map(x => ({
      url: new URL(x.name).pathname, type: x.initiatorType, start: Math.round(x.startTime),
      end: Math.round(x.responseEnd), transfer: x.transferSize, body: x.encodedBodySize, decoded: x.decodedBodySize,
      protocol: x.nextHopProtocol, status: x.responseStatus
    }))
  };
}

function cls(shifts) {
  let best = 0, start = -Infinity, last = -Infinity, sum = 0;
  for (const s of shifts.filter(s => !s.recent)) {
    if (s.ms - last >= 1000 || s.ms - start >= 5000) { start = s.ms; sum = 0; }
    sum += s.value; best = Math.max(sum, best); last = s.ms;
  }
  return best;
}

async function measure(c, run, profile, route) {
  const p = profiles[profile];
  const {browserContextId} = await c.send('Target.createBrowserContext', {disposeOnDetach: true});
  try {
    const {targetId} = await c.send('Target.createTarget', {url:'about:blank',browserContextId});
    const {sessionId} = await c.send('Target.attachToTarget',{targetId,flatten:true});
    const send = (method, params) => c.send(method, params, sessionId);
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate',{expression, returnByValue: true, awaitPromise: true});
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    let loaded = false, pending = new Set(), lastNetwork = Date.now();
    const external = [];
    c.event = msg => {
      if (msg.sessionId !== sessionId) return;
      const {method, params} = msg;
      if (method === 'Page.loadEventFired') loaded = true;
      if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) {
        pending.add(params.requestId); lastNetwork = Date.now();
        if (new URL(params.request.url).origin !== base) external.push(params.request.url);
      }
      if (['Network.loadingFinished','Network.loadingFailed'].includes(method) && pending.delete(params.requestId)) lastNetwork = Date.now();
      if (method === 'Fetch.requestPaused') {
        const local = new URL(params.request.url).origin === base && ['GET','HEAD'].includes(params.request.method)
          && !(diagnostic === 'block-oswald' && params.request.url.endsWith('/oswald-variable.ttf'));
        void send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', {
          requestId: params.requestId, ...(local ? {} : {errorReason:'BlockedByClient'})
        }).catch(error => {
          // A superseded srcset request or a disposed page can disappear between pause and continue.
          if (!/Invalid InterceptionId|Invalid requestId|No resource|Target closed|Session with given id not found/i.test(error.message))
            console.error('interception:', error.message);
        });
      }
    };
    await send('Page.enable'); await send('Network.enable');
    await send('Fetch.enable',{patterns:[{urlPattern:'http://*'}, {urlPattern:'https://*'}]});
    await send('Network.setCacheDisabled',{cacheDisabled:!diagnostic});
    await send('Network.setBypassServiceWorker',{bypass:true});
    await send('Network.emulateNetworkConditions',{offline:false,latency:p.latency,
      downloadThroughput:p.downMbps*1e6/8,uploadThroughput:p.upMbps*1e6/8});
    await send('Emulation.setCPUThrottlingRate',{rate:p.cpu});
    await send('Emulation.setDeviceMetricsOverride',{width:p.width,height:p.height,
      deviceScaleFactor:p.dpr,mobile:profile==='mobile'});
    await send('Emulation.setTouchEmulationEnabled',{enabled:profile==='mobile'});
    if (profile==='mobile') {
      const v = await c.send('Browser.getVersion');
      await send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+v.product.split('/')[1]+' Mobile Safari/537.36'});
    }
    await send('Page.addScriptToEvaluateOnNewDocument',{source:'('+observe.toString()+')()'});
    await send('Page.navigate',{url:base+route});
    const deadline = Date.now()+60000;
    while ((!loaded || pending.size || Date.now()-lastNetwork<1450) && Date.now()<deadline) await sleep(150);
    if (!loaded || pending.size) throw new Error('Navigation timeout '+route+' '+pending.size);
    const initial = await evaluate('('+firstScreen.toString()+')()');
    const interactions = [];
    async function click(selector) {
      const sel = JSON.stringify(selector);
      const get = 'Array.from(document.querySelectorAll('+sel+')).find(e=>e.getBoundingClientRect().width && !e.disabled)';
      await evaluate('('+get+')?.scrollIntoView({block:"center",behavior:"instant"})');
      await sleep(650);
      const point = await evaluate('(()=>{const el=('+get+');if(!el)return null;const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,label:el.innerText?.trim().slice(0,70)||el.ariaLabel,hit:el.contains(document.elementFromPoint(x,y)),start:performance.now()}})()');
      if (!point?.hit) { interactions.push({selector,point,executed:false}); return; }
      if (profile === 'mobile') {
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        const args = {x:point.x,y:point.y,button:'left',clickCount:1};
        await send('Input.dispatchMouseEvent',{type:'mousePressed',...args});
        await send('Input.dispatchMouseEvent',{type:'mouseReleased',...args});
      }
      await sleep(420);
      const events = await evaluate('window.auditEntries.events.filter(e=>e.ms >= '+point.start+')');
      interactions.push({selector,label:point.label,executed:true,events,
        maxEventMs:events.length ? Math.max(...events.map(e=>e.duration)) : null});
    }
    await click('[data-cookie-choice="off"]');
    const action = route==='/konstruktor'?'#konstruktor button[data-panel]':
      route==='/portfolio'?'[data-pf-photo]': ['/pechat-na-futbolkah','/pechat-na-kruzhkah'].includes(route)?
        'button[aria-label="Увеличить тираж"]':'[data-order]';
    await click(action);
    return {run, profile, route, initial, cls:cls(initial.shifts), external, interactions};
  } finally { c.event = null; await c.send('Target.disposeBrowserContext',{browserContextId}); }
}

let ws;
try {
  let port, path;
  for (let i=0;i<100&&!port;i++) {
    try { [port,path] = (await readFile(join(profileDir,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/); } catch { await sleep(100); }
  }
  if (!path) throw new Error('Chrome did not start');
  ws = new WebSocket('ws://127.0.0.1:'+port+path);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  const c = new Connection(ws);
  const version = await c.send('Browser.getVersion');
  const result = process.env.PERF_RESUME ? JSON.parse(await readFile(output,'utf8')) : {version, profiles, base, diagnostic, runs:[]};
  const selected = diagnostic ? [['desktop','/pechat-na-odezhde'],...(diagnostic==='normal-cache'?[['mobile','/'],['mobile','/portfolio']]:[])] :
    routes.flatMap(route=>Object.keys(profiles).map(profile=>[profile,route]));
  for (let run=1;run<=(diagnostic ? 1 : 3);run++) for (const [profile,route] of selected) {
    if (result.runs.some(sample=>sample.run===run && sample.profile===profile && sample.route===route)) continue;
    const sample = await measure(c,run,profile,route); result.runs.push(sample);
    console.log(run,profile,route,Math.round(sample.initial.lcp?.ms ?? 0),sample.cls.toFixed(3));
    await writeFile(output,JSON.stringify(result));
  }
  await c.send('Browser.close');
} finally {
  ws?.close(); chrome.kill();
  await rm(profileDir,{recursive:true,force:true,maxRetries:5,retryDelay:400}).catch(()=>{});
}
