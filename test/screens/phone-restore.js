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
  const cdp = await phx.newCDPSession(ph);
  const touch = async (pts, hold = 0) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] }); if (hold) await ph.waitForTimeout(hold); for (const [x, y] of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await ph.waitForTimeout(16); } return () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const line = (x0, y0, x1, y1, k = 12) => Array.from({ length: k + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k]);
  const box = (t) => ph.locator('.row', { hasText: t }).first().boundingBox();
  const count = async () => (await ph.evaluate(() => JSON.parse(localStorage.getItem('prompt-vault-library')).prompts.length));
  const said = (p) => p.evaluate(() => [...document.querySelectorAll('.hud, #dock')].map((e) => e.textContent).join(' '));
  const lib = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('prompt-vault-library')));
  const menuOf = async (title, tab = 'all') => { while (await ph.evaluate(() => window.PVBack())) await ph.waitForTimeout(250); await ph.tap(`#dock [data-item=${tab}]`); await ph.waitForTimeout(400); const q = await box(title); const u = await touch([[120, q.y + 30]], 600); await ph.waitForTimeout(150); await u(); await ph.waitForTimeout(250); };
  const wid = () => ph.evaluate(() => window.__widget.at(-1));
  await ph.evaluate(() => (document.querySelector('.phone-hello'), 0)); await ph.tap('#dock [data-item=settings]'); await ph.waitForTimeout(400); await ph.tap('.set-nav [data-page=appearance]'); await ph.waitForTimeout(400); await ph.locator('[data-set-theme=dark]').tap(); await ph.waitForTimeout(600); await ph.evaluate(() => { while (window.PVBack()); }); await ph.waitForTimeout(500);
  // ---- a backup from the computer, opened on the phone: the texts go back on both, the phone's own looks stay
  const old = await lib(pc); old.prompts = old.prompts.filter((p) => p.id === 'b' || p.id === 'l1'); old.prompts.find((p) => p.id === 'b').content = 'As it was.'; old.settings.theme = 'light'; old.settings.backupFolder = 'D:\\Backups';
  await ph.evaluate((library) => (window.__pick = { app: 'Ambren', version: '2.2.0', at: Date.now(), library, history: {}, backdrop: null }), old);
  await ph.tap('#dock [data-item=settings]'); await ph.waitForTimeout(400); await ph.tap('.set-nav [data-page=library]'); await ph.waitForTimeout(400); await ph.tap('[data-set=restore]'); await ph.waitForTimeout(400); await ph.locator('.sheet .btn', { hasText: 'Another File' }).tap(); await ph.waitForTimeout(400); await shot(ph, '37-restore'); assert.match(await ph.locator('.sheet').last().textContent(), /your computer goes back too/);
  await ph.locator('.sheet .btn', { hasText: 'Go Back' }).last().tap(); let r1, r2; for (let k = 0; k < 40; k++) { await ph.waitForTimeout(250); [r1, r2] = [await lib(pc), await lib(ph)]; if (k === 12) { console.log(r1.prompts.length, r2.prompts.length, r2.settings.theme, JSON.stringify(r2.settings.exchanged).slice(0,300), Object.keys(r1.settings.exchanged), await ph.evaluate(() => JSON.stringify(Object.keys(localStorage)) + document.querySelector('.settings-view')?.className)); await shot(ph, 'dbg'); } if (r1.prompts.length === 2) { console.log('went back after', k / 4); break; } }
  assert.equal(r2.settings.theme, 'dark'); assert.equal(r2.settings.backupFolder, ''); for (const x of [r1, r2]) { assert.deepEqual(x.prompts.map((p) => p.id).sort(), ['b', 'l1']); assert.equal(x.prompts.find((p) => p.id === 'b').content, 'As it was.'); } assert.equal(r1.settings.theme, 'system');
  assert.deepEqual(errs.filter((e) => !/can’t be reached|404/.test(e)), []); console.log('ok'); await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 700)); console.log((global.errs || []).join('\n').slice(0, 1500)); process.exit(1); });
