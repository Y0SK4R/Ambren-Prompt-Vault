// Two real pages, a computer and a phone, that exchange through this script.
const { chromium, devices } = require('playwright');
const assert = require('assert');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../src');
const server = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
let URL;
const T = Date.now() - 3600e3;
const P = (id, title, content, o) => ({ id, title, content, createdAt: T, updatedAt: T, ...o });
(async () => {
  URL = `http://localhost:${server.address().port}/renderer/index.html`;
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ua = 'Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36';
  const errs = (global.errs = []);
  const pcx = await b.newContext({ viewport: { width: 1180, height: 780 } });
  const phx = await b.newContext({ viewport: { width: 384, height: 824 }, userAgent: ua, hasTouch: true, isMobile: true, deviceScaleFactor: 2, permissions: ['camera'] });
  const pc = await pcx.newPage(), ph = await phx.newPage(); pc.setDefaultTimeout(6000); ph.setDefaultTimeout(6000);
  for (const [n, p] of [['pc', pc], ['ph', ph]]) { p.on('pageerror', (e) => errs.push(n + ' ' + e.stack)); p.on('console', (m) => m.type() === 'error' && errs.push(n + ' ' + m.text())); }
  let n = 0; const asks = new Map(); let list = []; let off = false; let dropped = null;
  const api = {
    phones_take: (k) => { const a = asks.get(k); return a && { device: 'dev1', message: a.message }; },
    phones_answer: (k, r) => { asks.get(k).done(r); asks.delete(k); },
    list: () => list, offer: () => ({ code: 'AMBREN1:' + 'A'.repeat(118), seconds: 120 }), end: () => {}, drop: (id, lost) => { if (lost) { list = [{ ...list[0], lost: true }]; dropped = 'erase'; } else { list = []; dropped = 'gone'; } }
  };
  for (const k of Object.keys(api)) await pc.exposeFunction('x_' + k, api[k]);
  await pc.addInitScript(() => {
    window.__version = '2.3.0';
    const peers = { load: async (id) => JSON.parse(localStorage.getItem('peer' + id) || 'null'), save: async (id, v) => localStorage.setItem('peer' + id, JSON.stringify(v)) };
    window.__api = { peers, phones: { list: () => x_list(), offer: () => x_offer(), endOffer: async () => x_end(), drop: (id, lost) => x_drop(id, lost), take: (n) => x_phones_take(n), answer: (n, a) => x_phones_answer(n, a) } };
  });
  await ph.exposeFunction('x_ask', async (message) => {
    if (off) throw new Error('Your computer can’t be reached.');
    if (dropped) { const d = dropped; dropped = null; if (d === 'erase') { list = []; setTimeout(() => pc.evaluate(() => window.__events.phones({ what: 'devices' })), 10); } return { [d]: true }; }
    const k = ++n;
    const p = new Promise((done) => asks.set(k, { message, done }));
    await pc.evaluate((n) => window.__events.phones({ what: 'ask', n }), k);
    const r = await p; if (r.failed) throw new Error('failed'); return JSON.parse(JSON.stringify(r));
  });
  await ph.exposeFunction('x_join', (code) => { list = [{ id: 'dev1', name: 'S24 Ultra', since: Date.now(), seen: 0 }]; setTimeout(() => pc.evaluate(() => window.__events.phones({ what: 'devices', new: 'S24 Ultra' })), 10); return 'Desk PC'; });
  await ph.addInitScript(() => {
    window.__buzz = []; window.__shared = null; window.__widget = []; window.__used = []; window.__lock = { on: false, after: 1, able: true }; window.__picture = null;
    window.__api = { backup: { pick: async () => window.__pick, list: async () => [{ name: 'Ambren 2026-01-01.zip', bytes: 5000 }], make: async () => 5000, read: async () => ({ library: { version: 1, prompts: [], categories: [] } }), chooseFolder: async () => null },
      phone: { ready: async () => ({ name: 'S24 Ultra', room: '32,0,20,0,0', lock: window.__lock }), shared: async () => { const s = window.__shared; window.__shared = null; return s || {}; }, buzz: async (k) => void window.__buzz.push(k), language: async (l) => void (window.__language = l), bars: async (d) => void (window.__bars = d), lock: async (on, after) => (window.__lock = { ...window.__lock, on, after }), widget: async (l) => void window.__widget.push(l), used: async () => { const list = window.__used; window.__used = []; return { list }; }, picture: async (from) => { window.__from = from; if (window.__picture instanceof Error) throw window.__picture; return window.__picture; }, float: async () => ({ on: false }), erase: async () => { localStorage.removeItem('to'); localStorage.setItem('erased', 'yes'); } },
      info: async () => ({ version: '2.3.0', computer: localStorage.getItem('to') || '' }),
      computer: { join: async (c, n) => { const to = await x_join(c, n); localStorage.setItem('to', to); return to; }, ask: (m) => x_ask(m), leave: async () => localStorage.removeItem('to') }, phones: null
    };
  });

  const T2=Date.now()-3600e3; const lib={version:1,categories:[{id:'a',name:'Work',color:'blue'}],days:{},prompts:[P('x','Trip plan','=== Start ===\nInstructions: plan really well for {{n: 1-9}} who like {{like = food, museums, nature: several}} in a {{tone = formal, friendly}} tone. {{notes: long}}\n\nContext: some more here.\n=== Second page ===\nSecond text',{paged:true,favorite:true,categoryId:'a',bot:'Claude'}),P('y','Second','one\n\ntwo\n\nthree')],settings:{welcomed:true,tour:'2.3.0',intro:false,startHome:false}};
  const shot=(p,n)=>p.screenshot({path:`pw-${n}.png`}); const read=(p)=>p.evaluate(()=>JSON.parse(localStorage.getItem('prompt-vault-library')));
  await phx.addInitScript(()=>{window.__v24=true});
  for(const p of [pc,ph]){await p.addInitScript(()=>{window.__version='2.4.0';if(window.__api&&window.__api.info)window.__api.info=async()=>({version:'2.4.0',computer:''})});await p.goto(URL.replace('index.html','phone.css'));await p.evaluate((l)=>localStorage.setItem('prompt-vault-library',JSON.stringify(l)),lib);await p.goto(URL);await p.waitForSelector('[data-ready=true]');await p.waitForSelector('.tour');await p.waitForTimeout(600);await shot(p,p===pc?'00-news-pc':'00-news');
    for(let i=0;i<5;i++){await p.click('.sheet .btn-primary');await p.waitForTimeout(500)} await shot(p,p===pc?'00-open-pc':'00-open');await p.click('[data-act]');await p.waitForTimeout(500);assert.match(await p.textContent('.sheet'),/GNU/);await shot(p,p===pc?'00-lic-pc':'00-lic');await p.locator('.sheet .btn-primary').last().click();await p.waitForTimeout(900);
    await p.reload();await p.waitForSelector('[data-ready=true]');await p.waitForTimeout(2200);assert.equal(await p.locator('.tour').count(),0,'only once')}
  await ph.tap('#dock [data-item=all]');await ph.waitForTimeout(400);await ph.locator('.row',{hasText:'Trip plan'}).tap();await ph.waitForTimeout(700);await shot(ph,'01-page');
  await ph.tap('[data-action=more]');await ph.waitForTimeout(400);await shot(ph,'02-more');await ph.evaluate(()=>window.PVBack());await ph.waitForTimeout(300);await ph.tap('[data-action=check]');await ph.waitForTimeout(600);await shot(ph,'03-check');
  await ph.evaluate(()=>window.PVBack());await ph.waitForTimeout(400);await shot(ph,'04-back');assert.equal(await ph.locator('#check').isVisible(),false,'back closes check');
  await ph.tap('[data-action=more]');await ph.waitForTimeout(300);await ph.locator('.menu-item',{hasText:'Insert'}).tap();await ph.waitForTimeout(400);await shot(ph,'05-insert');await ph.evaluate(()=>window.PVBack());await ph.waitForTimeout(300);
  await ph.tap('[data-pane=places] .dock-main');await ph.waitForTimeout(600);await shot(ph,'06-slider');await ph.tap('[data-pane=fill] .dock-main');await ph.waitForTimeout(500);await shot(ph,'07-several');await ph.locator('.choices button').first().tap();await ph.tap('[data-pane=fill] .dock-main');await ph.waitForTimeout(500);await shot(ph,'08-choice');await ph.tap('[data-pane=fill] .dock-main');await ph.waitForTimeout(500);await shot(ph,'09-long');await ph.evaluate(()=>window.PVBack());await ph.waitForTimeout(400);
  await ph.locator('.pages [role=tab]').nth(1).tap();await ph.waitForTimeout(400);assert.equal(await ph.inputValue('#content-input'),'Second text');
  while(await ph.evaluate(()=>window.PVBack()))await ph.waitForTimeout(300);
  await ph.waitForTimeout(500);await ph.tap('#dock [data-item=all]');await ph.waitForTimeout(400);await ph.locator('.row',{hasText:'Second'}).last().tap();await ph.waitForTimeout(700);await ph.tap('#content-input');await ph.waitForTimeout(400);await shot(ph,'10-grip');
  const g=await ph.locator('.para-grip').boundingBox();const cdp=await phx.newCDPSession(ph);const tch=(t,x,y)=>cdp.send('Input.dispatchTouchEvent',{type:t,touchPoints:t==='touchEnd'?[]:[{x,y}]});console.log('grip',JSON.stringify(g));
  const b4=await ph.inputValue('#content-input');await tch('touchStart',g.x+g.width/2,g.y+g.height/2);for(let i=1;i<=8;i++){await tch('touchMove',g.x+g.width/2,g.y+g.height/2-i*16);await ph.waitForTimeout(16)}await ph.waitForTimeout(100);await shot(ph,'11-drag');await tch('touchEnd');await ph.waitForTimeout(300);console.log(JSON.stringify(b4),JSON.stringify(await ph.inputValue('#content-input')));
  const wd=await ph.evaluate(()=>window.__widget.at(-1));console.log('widget',JSON.stringify(wd));
  while(await ph.evaluate(()=>window.PVBack()))await ph.waitForTimeout(300);
  await ph.tap('#dock [data-item=settings]');await ph.waitForTimeout(400);await shot(ph,'12-settings');await ph.tap('.set-nav [data-page=writing]');await ph.waitForTimeout(400);await shot(ph,'13-writing');await ph.evaluate(()=>window.PVBack());await ph.waitForTimeout(350);await ph.tap('.set-nav [data-page=help]');await ph.waitForTimeout(400);await shot(ph,'14-help');await ph.tap('[data-set=welcome]');await ph.tap('[data-language=en]');await ph.waitForSelector('#welcome [data-way]');await ph.waitForTimeout(500);await ph.tap('.w-skip');await ph.waitForSelector('#welcome',{state:'detached'});
  assert.deepEqual(errs.filter((e) => !/can’t be reached|404/.test(e)), []); console.log('ok'); await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 700)); console.log((global.errs || []).join('\n').slice(0, 1500)); process.exit(1); });
