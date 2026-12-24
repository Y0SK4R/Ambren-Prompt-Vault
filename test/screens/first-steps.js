const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '../../src');
const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, q.url.split('?')[0]), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(q.url)] || 'application/octet-stream' }); r.end(d); })).listen(0);
(async () => {
  const b = await chromium.launch(); let bad = 0;
  for (const phone of [true, false]) {
    const cx = await b.newContext(phone ? { viewport: { width: 384, height: 824 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' } : { viewport: { width: 1000, height: 740 } });
    const p = await cx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => console.log('ERR', e.message));
  if (phone) await p.addInitScript(() => {
    window.__buzz = []; window.__shared = null; window.__widget = []; window.__used = []; window.__lock = { on: false, after: 1, able: true }; window.__picture = null;
    window.__api = { backup: { pick: async () => window.__pick, list: async () => [{ name: 'Ambren 2026-01-01.zip', bytes: 5000 }], make: async () => 5000, read: async () => ({ library: { version: 1, prompts: [], categories: [] } }), chooseFolder: async () => null },
      phone: { ready: async () => ({ name: 'S24 Ultra', room: '32,0,20,0,0', lock: window.__lock }), shared: async () => { const s = window.__shared; window.__shared = null; return s || {}; }, buzz: async (k) => void window.__buzz.push(k), language: async (l) => void (window.__language = l), bars: async (d) => void (window.__bars = d), lock: async (on, after) => (window.__lock = { ...window.__lock, on, after }), widget: async (l) => void window.__widget.push(l), used: async () => { const list = window.__used; window.__used = []; return { list }; }, picture: async (from) => { window.__from = from; if (window.__picture instanceof Error) throw window.__picture; return window.__picture; }, float: async () => ({ on: false }), erase: async () => { localStorage.removeItem('to'); localStorage.setItem('erased', 'yes'); } },
      info: async () => ({ version: '2.3.0', computer: localStorage.getItem('to') || '' }),
      computer: { join: async (c, n) => { const to = ''; localStorage.setItem('to', to); return to; }, ask: (m) => null, leave: async () => localStorage.removeItem('to') }, phones: null
    };
  });
    await p.goto(`http://localhost:${srv.address().port}/renderer/index.html`); await p.waitForSelector('#welcome'); await p.waitForTimeout(3800);
    const top = (what) => p.evaluate(() => { const s = document.querySelector('.scrim:not(.closing) .sheet'); if (!s) return 'none'; const r = s.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return s.contains(e) ? 'visible' : 'HIDDEN'; }).then((v) => { console.log(phone ? 'phone' : 'pc', what, v); if (v !== 'visible') bad++; });
    const close = async () => { await p.evaluate(() => [...document.querySelectorAll('.scrim:not(.closing) .sheet-actions .btn')].at(-1).click()); await p.waitForTimeout(500); };
    await p.click('[data-language=en]'); if (phone) await p.click('[data-way=alone]'); else await p.click('.w-next');
    await p.waitForSelector('#welcome[data-step=terms]'); await p.waitForTimeout(400);
    await p.click('[data-w=license]'); await p.waitForTimeout(900); await top('license'); await close();
    await p.click('.w-next'); await p.waitForSelector('[data-w=picture]'); await p.waitForTimeout(500);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-w=picture]')]); await fc.setFiles(path.join(__dirname, '../../docs/screenshot-light.png')); await p.waitForSelector('.scrim .sheet canvas'); await p.waitForTimeout(500);
    await top('crop'); await p.screenshot({ path: `ob-${phone ? 'ph' : 'pc'}.png` });
    if (phone) { await close(); } else await close();
    const saved = () => p.evaluate(() => (JSON.parse(localStorage.getItem('prompt-vault-library')) || {}).settings?.picture?.length || 0);
    await p.waitForTimeout(700); assert(await saved() > 100, 'picture saved'); assert.equal(await p.getAttribute('#welcome', 'data-step'), 'name'); await p.screenshot({ path: `ob-${phone ? 'ph' : 'pc'}2.png` });
    await p.click('[data-w=picture]'); await p.waitForSelector('.scrim:not(.closing) canvas'); await p.waitForTimeout(400); await top('adjust');
    if (phone) { await p.evaluate(() => window.PVBack()); await p.waitForTimeout(400); assert.equal(await p.getAttribute('#welcome', 'data-step'), 'name', 'back closes only the crop'); }
    await cx.close();
  }
  await b.close(); srv.close(); console.log(bad ? bad + ' hidden' : 'all good');
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 600)); process.exit(1); });
