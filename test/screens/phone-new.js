// 2.5 on a phone: one tap copies, Insert from the bottom, the bubble's switch, the strength of the vibration, and a prompt from a friend's screen.
const { chromium } = require('playwright'); const assert = require('assert'); const http = require('http'), fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '../../src');
const server = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
const TEXTS = ['Schrijf één e-mail à la carte 🚀 voor {{name = Zoë, Åsa}}.', '=== Een ===\nEerste {{n: 1-10}}\n=== Twee ===\n✓ klaar → 日本語', 'x'.repeat(2000)];
(async () => {
  const b = await chromium.launch();
  for (const colorScheme of ['light', 'dark']) {
    const cx = await b.newContext({ colorScheme, viewport: { width: 384, height: 824 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' });
    const p = await cx.newPage(); p.setDefaultTimeout(5000); const errs = []; p.on('pageerror', (e) => errs.push(e.stack));
    const shot = (n) => p.screenshot({ path: `new-${colorScheme}-${n}.png` }), W = (n) => p.waitForTimeout(n), back = async () => { await p.evaluate(() => window.PVBack()); await W(350); };
    await p.addInitScript(() => {
      window.__buzz = []; window.__float = []; window.__may = false; let lock = { on: false, after: 1, able: true };
      window.__api = { phones: null, info: async () => ({ version: '2.6.0', computer: '' }), computer: { join: async () => 'PC', ask: async () => { throw new Error('no'); }, leave: async () => {} },
        phone: { ready: async () => ({ name: 'S24', room: '32,0,20,0,0', lock }), shared: async () => ({}), buzz: async (k, how) => void window.__buzz.push(k + ' ' + how), language: async (l) => void (window.__language = l), bars: async () => {}, lock: async (on, after) => (lock = { on, after, able: true }), widget: async () => {}, used: async () => ({}), picture: async () => null, erase: async () => {},
          tile: async () => { if (window.__noTile) throw new Error('8'); return { there: true }; },
          float: async (on, ask) => { window.__float.push([on, ask]); if (ask) window.__may = true; return { on: on && window.__may && !lock.on }; } } };
      if (!localStorage['prompt-vault-library']) localStorage.setItem('prompt-vault-library', JSON.stringify({ version: 1, categories: [], days: {}, prompts: [
        { id: 'a', title: 'Plain', content: 'Just text', favorite: true }, { id: 'b', title: 'Blank', content: 'Go to {{place}}' }, { id: 'c', title: 'Empty', content: '' }, { id: 'l', kind: 'link', title: 'Site', content: '', url: 'https://example.com/' }
      ].map((x, i) => ({ createdAt: Date.now() - 9e6, updatedAt: Date.now() - i * 1e6, ...x })), settings: { welcomed: true, intro: false, tour: '2.6.0', startHome: true, buzz: true, tips: false } }));
    });
    await p.goto(`http://localhost:${server.address().port}/renderer/index.html`); await p.waitForSelector('[data-ready=true]'); await W(600);
    const lib = async () => { await W(600); return p.evaluate(() => JSON.parse(localStorage['prompt-vault-library'])); };
    const copied = () => p.evaluate(() => window.__lastCopied), row = (t) => p.locator('.row', { hasText: t });
    const hold = async (t) => { await row(t).dispatchEvent('contextmenu', { clientX: 120, clientY: 200 }); await W(350); };
    // off: a tap opens
    await p.tap('#dock [data-item=all]'); await W(400); await row('Plain').tap(); await W(600); assert(await p.isVisible('#content-input')); assert.equal(await copied(), undefined); await shot('page');
    await p.tap('.facts'); await W(200); await shot('about'); await p.tap('.facts');
    await p.tap('[data-action=more]'); await W(350); await shot('menu'); await p.tap('.menu-item:has-text("Insert…")'); await W(450);
    for (const i of [0, 1, 2, 3]) { await p.tap(`.menu-tabs button >> nth=${i}`); await W(150); await shot('insert-' + i); }
    const box = await p.locator('.menu.panel').boundingBox(); assert.equal(Math.round(box.y + box.height), 824); assert.equal(box.width, 384);
    await back(); assert.equal(await p.locator('.menu').count(), 0); assert(await p.isVisible('#content-input'), 'back closes only the panel');
    await back();
    // on
    await p.tap('#dock [data-item=settings]'); await W(500); await p.tap('.set-nav [data-page=general]'); await W(400); await p.tap('[data-set=oneTap]'); await W(200);
    // the bubble: Android asks first
    await p.tap('[data-float]'); await W(400); await shot('bubble-ask'); await p.tap('.sheet .btn-primary >> nth=-1'); await W(400);
    assert.deepEqual(await p.evaluate(() => window.__float), [[true, false], [true, true]]); assert.equal(await p.getAttribute('[data-float]', 'aria-checked'), 'true'); await shot('general'); assert.equal((await lib()).settings.float, true);
    await p.tap('[data-tile]'); await W(300); assert.match(await p.textContent('body'), /in your quick settings/); await p.locator('[data-tile]').scrollIntoViewIfNeeded(); await shot('tile'); await p.evaluate(() => (window.__noTile = true)); await p.tap('[data-tile]'); await W(400); assert.match(await p.locator('.sheet').last().textContent(), /add it yourself/); await p.locator('.sheet .btn-primary').last().tap(); await W(350);
    // the lock takes it away, and it can't be turned on with it
    await p.tap('[data-lock=on]'); await W(300); assert.equal(await p.getAttribute('[data-float]', 'aria-checked'), 'false'); await p.tap('[data-float]'); await W(300); assert.match(await p.locator('.sheet').last().textContent(), /Not while the lock/); await p.locator('.sheet .btn-primary').last().tap(); await W(350); await p.tap('[data-lock=on]'); await W(200);
    await back(); await p.tap('.set-nav [data-page=sounds]'); await W(400); await p.evaluate(() => (window.__buzz = [])); await p.tap('[data-choose=buzz][data-value=strong]'); await W(200); assert.deepEqual(await p.evaluate(() => window.__buzz), ['done strong']); await shot('sounds'); await p.tap('[data-choose=buzz][data-value=off]'); await W(200); assert.equal(await p.evaluate(() => window.__buzz.length), 1); assert.equal((await lib()).settings.buzz, 'off');
    for (let i = 0; i < 3 && (await p.locator('.set-nav').isVisible().catch(() => false)); i++) await back();
    while (await p.evaluate(() => window.PVBack())) await W(350);
    await p.tap('#dock [data-item=all]'); await W(400); await row('Plain').tap(); await W(400); assert.equal(await copied(), 'Just text'); assert(!(await p.isVisible('#content-input')), 'it stays in the list'); await shot('tap');
    await row('Blank').tap(); await W(500); await p.fill('#fill-value', 'Rome'); await p.tap('[data-pane=fill] .dock-main'); await W(500); assert.equal(await copied(), 'Go to Rome');
    await hold('Plain'); assert.equal(await p.textContent('.menu-item >> nth=0'), 'Open'); await shot('hold'); await p.tap('.menu-item >> nth=0'); await W(600); assert(await p.isVisible('#content-input')); await back();
    await row('Empty').tap(); await W(600); assert(await p.isVisible('#content-input'), 'an empty one opens'); await back();
    // a friend's code: read back from the picture, with everything in it
    await p.addScriptTag({ url: 'jsqr.js' });
    for (const t of TEXTS) {
      const read = await p.evaluate(async (t) => {
        const svg = PVQr.svg(t), img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.includes('xmlns') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')); await img.decode();
        const c = document.createElement('canvas'); c.width = c.height = 1000; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1000, 1000); g.drawImage(img, 60, 60, 880, 880); const r = jsQR(g.getImageData(0, 0, 1000, 1000).data, 1000, 1000); return r && r.data;
      }, 'Titel ü\n\n' + t);
      assert.equal(read, 'Titel ü\n\n' + t);
      await p.evaluate((t) => (PVMobile.camera = async (v, found) => { setTimeout(() => found(t), 300); return () => (window.__stopped = true); }), 'Titel ü\n\n' + t);
      await p.tap('#dock [data-item=new]'); await W(350); if (t === TEXTS[0]) await shot('new'); await p.tap('.menu-item:has-text("Scan a Prompt")'); await W(150); if (t === TEXTS[0]) await shot('scan'); await W(900); assert.equal(await p.locator('.scan').count(), 0); assert(await p.evaluate(() => window.__stopped));
      const got = (await lib()).prompts[0]; assert.equal(got.title, 'Titel ü'); assert.equal(got.content, t); assert.equal(!!got.paged, t === TEXTS[1]); await back();
    }
    await p.evaluate(() => (PVMobile.camera = async (v, found) => { setTimeout(() => found('AMBREN1:' + 'A'.repeat(118)), 100); return () => {}; })); await p.tap('#dock [data-item=new]'); await W(350); await p.tap('.menu-item:has-text("Scan a Prompt")'); await W(500); assert.match(await p.textContent('.scan'), /connects a computer/); await back(); assert.equal(await p.locator('.scan').count(), 0);
    assert.deepEqual(errs, []); await cx.close();
  }
  console.log('ok'); await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 900)); process.exit(1); });
