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
  await pc.goto(URL.replace('index.html', 'phone.css'));
  await pc.evaluate((lib) => localStorage.setItem('prompt-vault-library', JSON.stringify(lib)), {
    version: 1, categories: [{ id: 'c1', name: 'Writing', color: 'orange' }, { id: 'c2', name: 'Coding', color: 'green' }], days: {},
    prompts: [P('a', 'Blog outline', 'Write an outline about {{topic}} for beginners.', { categoryId: 'c1', favorite: true }), P('b', 'Code review', 'Review this code. Be strict and kind.', { categoryId: 'c2', tags: ['work'] }),
      ...Array.from({ length: 14 }, (_, i) => P('x' + i, 'Prompt number ' + i, 'Some text for prompt ' + i, { categoryId: i % 2 ? 'c1' : 'c2', updatedAt: T - i * 1000 })),
      P('l1', 'GitHub', '', { kind: 'link', url: 'https://github.com', description: 'Where code lives' })],
    settings: { welcomed: true, intro: false, tour: '2.3.0', startHome: true }
  });
  await pc.goto(URL); await pc.waitForSelector('[data-ready=true]');
  await ph.goto(URL); await ph.waitForSelector('[data-language]'); await ph.evaluate(() => document.querySelector('[data-language=en]').click()); await ph.waitForSelector('#welcome [data-way]'); const shot=(p,n)=>p.screenshot({path:`al-${n}.png`}); await ph.waitForTimeout(3300);
  await ph.tap('[data-way=alone]'); const next=async(n)=>{await ph.waitForTimeout(500);await shot(ph,n);await ph.tap('.w-next')};
  await ph.waitForSelector('.w-terms'); assert.equal(await ph.locator('.w-skip').isVisible(), false); await next('1-terms');
  await ph.waitForSelector('.w-name'); await ph.fill('.w-name','Sam'); await next('2-name');
  await ph.waitForSelector('.w-uses'); await ph.tap('[data-use=school]'); await next('3-uses');
  await ph.waitForSelector('.w-themes'); await next('4-look');
  await ph.waitForSelector('.w-lock'); await next('5-safe');
  await ph.waitForSelector('.w-tasks'); await ph.tap('[data-w=example]'); await ph.waitForTimeout(200); await shot(ph,'6-try'); await ph.tap('[data-w=write]'); await ph.waitForTimeout(400); await ph.tap('[data-w=copy]'); await ph.waitForTimeout(400); assert((await ph.evaluate(()=>window.__lastCopied)).length>5);
  assert.equal(await ph.evaluate(()=>window.PVBack()), true); await ph.waitForSelector('.w-lock'); await ph.waitForTimeout(400); await ph.tap('.w-next'); await ph.waitForSelector('.w-tasks'); await next('7-tried');
  await ph.waitForTimeout(400); await next('8-done'); await ph.waitForSelector('#welcome',{state:'detached'}); await ph.waitForTimeout(800); await shot(ph,'9-home');
  const lib=(p)=>p.evaluate(()=>JSON.parse(localStorage.getItem('prompt-vault-library'))); let l=await lib(ph); assert.equal(l.settings.name,'Sam'); assert(l.settings.welcomed); console.log(l.categories.map(c=>c.name).join()); const own=l.prompts.length; console.log('own', own);
  // now connect: both have something
  await ph.evaluate(()=>{window.PVMobile.camera=async(v,found)=>{setTimeout(()=>found('AMBREN1:xyz'),50);return()=>{}}});
  await ph.tap('#dock [data-item=settings]'); await ph.waitForTimeout(400); await ph.tap('.set-nav [data-page=phone]'); await ph.waitForTimeout(400); await ph.tap('[data-device=connect]');
  await ph.waitForSelector('[data-join]'); await ph.waitForTimeout(500); await shot(ph,'10-join');
  const B=process.env.BRING!=='0',G=process.env.GIVE!=='0';
  if(process.env.LATER){await ph.locator('.sheet .btn',{hasText:'Later'}).tap();await ph.waitForTimeout(700);await shot(ph,'11-later');assert.equal((await lib(ph)).prompts.length,own);assert.equal((await lib(pc)).prompts.length,17);await ph.locator('.sheet .btn-primary').tap().catch(()=>{});await ph.waitForTimeout(400);await shot(ph,'12-choose');await ph.tap('[data-device=now]');await ph.waitForSelector('[data-join]');await ph.waitForTimeout(300)}
  if(!B)await ph.tap('[data-join=bring]'); if(!G)await ph.tap('[data-join=give]'); await ph.waitForTimeout(250); if(!B||!G)await shot(ph,'10-join2');
  await ph.locator('.sheet .btn-primary').tap(); await ph.waitForTimeout(1500); await shot(ph,'13-joined');
  let a1=await lib(pc),a2=await lib(ph); console.log('pc',a1.prompts.length,a1.categories.map(c=>c.name).join(),'| ph',a2.prompts.length,a2.categories.map(c=>c.name).join());
  assert.equal(a1.prompts.length,17+(G?own:0)); assert.equal(a2.prompts.length,own+(B?17:0));
  while(await ph.evaluate(()=>window.PVBack()))await ph.waitForTimeout(300);
  // new things are shared from now on
  await pc.evaluate(()=>document.querySelector('#dock [data-item=all]').click()); await pc.keyboard.press('Control+n'); await pc.waitForTimeout(400); await pc.keyboard.type('New on the pc'); await pc.click('#content-input'); await pc.keyboard.type('text'); await pc.waitForTimeout(900); await ph.evaluate(()=>document.dispatchEvent(new Event('visibilitychange'))); await ph.waitForTimeout(900);
  a2=await lib(ph); assert(a2.prompts.some(p=>p.title==='New on the pc'),'new one shared'); assert.equal(a2.prompts.length,own+(B?17:0)+1);
  await ph.tap('#dock [data-item=all]'); await ph.waitForTimeout(500); await shot(ph,'14-list'); await shot(pc,'14-pc');
  // a category stays off the phone
  await pc.keyboard.press('Control+,'); await pc.waitForTimeout(300); await pc.click('.set-nav [data-page=phone]'); await pc.waitForTimeout(300); await shot(pc,'15-off'); const had=a2.prompts.length; const inC=a1.prompts.filter(p=>p.categoryId==='c1').length;
  await pc.locator('[data-device=off][data-id=c1]').click(); await pc.waitForTimeout(300); await shot(pc,'16-ask'); await pc.locator('.sheet .btn-primary').click(); await pc.waitForTimeout(500); await ph.evaluate(()=>document.dispatchEvent(new Event('visibilitychange'))); await ph.waitForTimeout(1000);
  a2=await lib(ph); assert.equal(a2.prompts.length,had-(B?inC:0),'taken off'); assert(!a2.categories.some(c=>c.name==='Writing')); assert.equal((await lib(pc)).prompts.filter(p=>p.categoryId==='c1'&&!p.deletedAt).length,inC,'pc keeps');
  await pc.locator('[data-device=off][data-id=c1]').click(); await pc.waitForTimeout(500); await ph.evaluate(()=>document.dispatchEvent(new Event('visibilitychange'))); await ph.waitForTimeout(1000); a2=await lib(ph); console.log('back',a2.prompts.length,'had',had); assert.equal(a2.prompts.length,had,'back again');
  await pc.keyboard.press('Escape');
  assert.deepEqual(errs.filter((e) => !/can’t be reached|404/.test(e)), []); console.log('ok'); await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 700)); console.log((global.errs || []).join('\n').slice(0, 1500)); process.exit(1); });
