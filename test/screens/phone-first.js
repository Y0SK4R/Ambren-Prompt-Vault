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
  await ph.goto(URL); await ph.waitForSelector('[data-language]'); await ph.evaluate(() => document.querySelector('[data-language=en]').click()); await ph.waitForSelector('#welcome [data-way]');
  const shot = (p, name) => p.screenshot({ path: `ph-${name}.png` });
  await ph.waitForTimeout(3600); await shot(ph, '01-hello');
  // the computer's page
  await pc.evaluate(() => document.querySelector('#dock [data-item=settings]').click()); await pc.click('.set-nav [data-page=phone]'); await pc.click('[data-device=show]'); await pc.waitForSelector('.phone-code svg'); await pc.waitForTimeout(400); await shot(pc, '02-pc-code');
  // scanning: the fake camera has no code, so the reader is given one
  await ph.tap('[data-way=connect]'); await ph.waitForSelector('.scan video'); await ph.waitForTimeout(900); await shot(ph, '03-scan');
  assert(await ph.evaluate(() => typeof jsQR === 'function'));
  await ph.evaluate(() => window.PVBack()); assert.equal(await ph.locator('.scan').count(), 0, 'back closes the camera');
  await ph.evaluate(() => { const real = window.jsQR; window.PVMobile.camera = async (v, found) => { setTimeout(() => found('AMBREN1:xyz'), 50); return () => {}; }; });
  await ph.tap('[data-way=connect]');
  for (const s of ['swipe', 'hold', 'share']) { await ph.waitForSelector('.w-tip.tip-' + s); await ph.waitForTimeout(450); await shot(ph, '03-tip-' + s); await ph.tap('.w-next'); } await ph.waitForSelector('#welcome', { state: 'detached' }); await ph.waitForTimeout(700); await shot(ph, '04-home');
  const libs = () => Promise.all([pc, ph].map((p) => p.evaluate(() => JSON.parse(localStorage.getItem('prompt-vault-library')))));
  let [l1, l2] = await libs(); assert.equal(l1.prompts.length, 17); assert.equal(l2.prompts.length, 17); assert.deepEqual(l2.categories.map((c) => c.name).sort(), ['Coding', 'Writing']);
  await pc.waitForTimeout(300); await shot(pc, '05-pc-connected'); await pc.keyboard.press('Escape');
  // the list
  await ph.tap('#dock [data-item=all]'); await ph.waitForTimeout(500); await shot(ph, '06-list');
  const cdp = await phx.newCDPSession(ph);
  const touch = async (pts, hold = 0) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] }); if (hold) await ph.waitForTimeout(hold); for (const [x, y] of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await ph.waitForTimeout(16); } return () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const line = (x0, y0, x1, y1, k = 12) => Array.from({ length: k + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k]);
  const box = (t) => ph.locator('.row', { hasText: t }).first().boundingBox();
  let r = await box('Code review');
  let up = await touch(line(80, r.y + 30, 230, r.y + 32)); await shot(ph, '07-swipe-right'); await up(); await ph.waitForTimeout(500);
  assert.equal(await ph.evaluate(() => window.__lastCopied), 'Review this code. Be strict and kind.'); assert((await ph.evaluate(() => window.__buzz)).includes('done')); assert.equal(await ph.evaluate(() => document.documentElement.classList.contains('page-open')), false);
  r = await box('Prompt number 3'); up = await touch(line(330, r.y + 30, 150, r.y + 30)); await up(); await ph.waitForTimeout(450); await shot(ph, '08-swipe-left');
  await ph.tap('.swipe .danger'); await ph.waitForTimeout(500); await shot(ph, '09-deleted');
  // pull
  up = await touch(line(190, 260, 190, 460)); await shot(ph, '10-pull'); await up(); await ph.waitForTimeout(500);
  assert.equal(await ph.evaluate(() => document.activeElement.id), 'search'); await ph.keyboard.type('blog'); await ph.waitForTimeout(500); await shot(ph, '11-search');
  // open from the search, and back
  await ph.locator('.row', { hasText: 'Blog outline' }).tap(); await ph.waitForTimeout(600); await shot(ph, '12-page');
  assert(await ph.evaluate(() => document.documentElement.classList.contains('page-open')));
  assert.equal(await ph.evaluate(() => window.PVBack()), true); await ph.waitForTimeout(500); assert.equal(await ph.inputValue('#search'), 'blog');
  assert.equal(await ph.evaluate(() => window.PVBack()), true); await ph.waitForTimeout(500);
  // hold
  r = await box('Blog outline'); up = await touch([[120, r.y + 30]], 600); await ph.waitForTimeout(200); await shot(ph, '13-hold'); await up(); await ph.waitForTimeout(200);
  assert.equal(await ph.locator('.menu:not(.closing)').count(), 1, 'letting go keeps the menu');
  await ph.touchscreen.tap(200, 780 - 60); await ph.waitForTimeout(300); assert.equal(await ph.locator('.menu').count(), 0);
  // blanks
  await ph.locator('.row', { hasText: 'Blog outline' }).tap(); await ph.waitForTimeout(500); await ph.tap('[data-pane=places] .dock-main'); await ph.waitForTimeout(500); await shot(ph, '14-blanks'); await ph.fill('#fill-value', 'tea'); await ph.tap('[data-pane=fill] .dock-main'); await ph.waitForTimeout(400);
  assert.equal(await ph.evaluate(() => window.__lastCopied), 'Write an outline about tea for beginners.');
  // write on the phone, and see it on the computer
  await ph.tap('#content-input'); await ph.evaluate(() => { const t = document.querySelector('#content-input'); t.setSelectionRange(t.value.length, t.value.length); }); await ph.keyboard.type(' From my phone.'); await ph.waitForTimeout(3000);
  [l1] = await libs(); assert.match(l1.prompts.find((p) => p.id === 'a').content, /From my phone\.$/); assert(l1.prompts.find((p) => p.id === 'x3').deletedAt);
  // write on the computer while the phone's cursor is in the same prompt
  await pc.evaluate(() => document.querySelector('#dock [data-item=all]').click()); await pc.locator('.row', { hasText: 'Blog outline' }).click(); await pc.locator('#title-input').fill('Blog plan'); await pc.waitForTimeout(700); await ph.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ph.waitForTimeout(800);
  assert.equal(await ph.inputValue('#title-input'), 'Blog plan'); assert.equal(await ph.evaluate(() => document.activeElement.id), 'content-input');
  // away
  off = true; await ph.evaluate(() => window.PVBack()); await ph.tap('#dock [data-item=settings]'); await ph.waitForTimeout(400); await shot(ph, '15-settings'); await ph.tap('.set-nav [data-page=phone]'); await ph.waitForTimeout(400); await ph.tap('[data-device=now]'); await ph.waitForTimeout(300); await shot(ph, '16-away'); off = false;
  for (const [i, pg] of ['appearance', 'dock', 'home', 'general', 'sorting', 'sounds', 'library', 'you'].entries()) { await ph.evaluate(() => window.PVBack()); await ph.waitForTimeout(350); await ph.tap(`.set-nav [data-page=${pg}]`); await ph.waitForTimeout(400); await shot(ph, `17-${pg}`); if (pg === 'appearance') { await ph.locator('[data-set-theme=dark]').tap(); await ph.waitForTimeout(700); assert.equal(await ph.evaluate(() => window.__bars), true); await shot(ph, '17-dark'); } }
  await ph.evaluate(() => { window.PVBack(); window.PVBack(); }); await ph.waitForTimeout(400); assert.equal(await ph.locator('.settings-view').count(), 0);
  // sharing
  const share = async (text, title) => { await ph.evaluate(([text, title]) => { window.__shared = { text, title }; window.PVPhone('shared', ''); }, [text, title || '']); await ph.waitForTimeout(700); };
  await share('Look at this https://lucide.dev/icons'); assert.match(await ph.locator('.link-url').textContent(), /lucide\.dev/); await shot(ph, '18-shared-link');
  await share('You are a helpful tutor.\n\nExplain things slowly.', 'Tutor'); assert.equal(await ph.inputValue('#title-input'), 'Tutor'); await shot(ph, '19-shared-text');
  while (await ph.evaluate(() => window.PVBack())) await ph.waitForTimeout(300); await ph.waitForTimeout(400); await shot(ph, '20-home-dark');
  // new prompt left empty
  const count = async () => (await ph.evaluate(() => JSON.parse(localStorage.getItem('prompt-vault-library')).prompts.length));
  await ph.waitForTimeout(500); const c0 = await count(); await ph.tap('#dock [data-item=new]'); await ph.waitForTimeout(300); await shot(ph, '21-new'); await ph.locator('.menu-item', { hasText: 'New Prompt' }).tap(); await ph.waitForTimeout(500); assert.equal(await ph.evaluate(() => document.activeElement.id), 'title-input'); await ph.evaluate(() => window.PVBack()); await ph.waitForTimeout(600); assert.equal(await count(), c0);

  assert.deepEqual(errs.filter((e) => !/can’t be reached|404/.test(e)), []); console.log('ok'); await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 700)); console.log((global.errs || []).join('\n').slice(0, 1500)); process.exit(1); });
