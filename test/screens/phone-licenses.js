const { chromium } = require('playwright'); const assert = require('assert'); const http = require('http'), fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '../../src');
const CSP = JSON.parse(fs.readFileSync(require('path').join(__dirname, '../../src-tauri/tauri.conf.json'))).app.security.csp;
const server = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-security-policy': CSP, 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
(async () => {
  const b = await chromium.launch(); const seen = {};
  for (const [name, phone, theme] of [['pc', false, 'light'], ['phone', true, 'dark']]) {
    const cx = await b.newContext(phone ? { viewport: { width: 384, height: 824 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' } : { viewport: { width: 1180, height: 780 } });
    const p = await cx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => /Content Security/.test(m.text()) && errors.push(m.text()));
    await p.addInitScript(([phone, theme]) => {
      window.__links = []; const real = window.open; window.open = (u) => { window.__links.push(u); return null; }; window.addEventListener('DOMContentLoaded', () => {});
      if (!phone) window.__api = { openLink: async (u) => (window.__links.push(u), true) }; else window.__api = { phones: null, openLink: async (u) => (window.__links.push(u), true), info: async () => ({ version: '2.3.0' }), phone: { ready: async () => ({ name: 'S24', room: '32,0,20,0,0', lock: { on: false, after: 1, able: true } }), shared: async () => ({}), buzz: async () => {}, language: async (l) => void (window.__language = l), bars: async () => {}, lock: async () => ({}), widget: async () => {}, used: async () => ({}), picture: async () => null, float: async () => ({ on: false }), erase: async () => {} }, computer: { join: async () => '', ask: async () => ({}), leave: async () => {} } };
      localStorage.setItem('prompt-vault-library', JSON.stringify({ version: 1, categories: [], days: {}, prompts: [], settings: { welcomed: true, intro: false, tour: '9.9.9', theme } }));
    }, [phone, theme]);
    await p.goto(`http://localhost:${server.address().port}/renderer/index.html`); await p.waitForSelector('[data-ready=true]'); await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => !!window.PVLicenses), false, 'only loaded when asked');
    if (phone && await p.$('#start, .start')) await p.keyboard.press('Escape');
    await p.evaluate(() => document.querySelector('#dock [data-item=settings]').click()); await p.waitForTimeout(500); if (name === 'pc') { await p.fill('[data-find]', 'gpl'); await p.waitForTimeout(400); assert(await p.isVisible('[data-set=licenses]'), 'found by searching'); await p.screenshot({ path: 'lic-pc-0.png' }); }
    await p.waitForTimeout(700); if (!(await p.$('[data-set=licenses]'))) { await p.screenshot({ path: `lic-${name}-0.png` }); throw new Error('Settings not open on ' + name); }
    await p.evaluate(() => document.querySelector('[data-set=licenses]').click()); await p.waitForSelector('.licenses');
    const n = await p.$$eval('.licenses details', (x) => x.length); const text = await p.textContent('.licenses'); seen[name] = n;
    assert.equal(/WebView2 loader/.test(text), !phone); assert.equal(/Jackson/.test(text), phone); assert(/Inter, the font/.test(text) && /tauri 2/.test(text));
    await p.waitForTimeout(300); await p.screenshot({ path: `lic-${name}-1.png` });
    await p.click('.licenses details:first-of-type summary'); await p.waitForSelector('.licenses pre'); const gpl = await p.textContent('.licenses pre'); assert.equal(gpl, fs.readFileSync('/home/user/prompt-vault/LICENSE', 'utf8').trim());
    await p.click('.licenses details:first-of-type summary');
    const d = p.locator('.licenses details', { hasText: 'aho-corasick' }).first(); await d.locator('summary').click(); await d.locator('pre').first().waitFor(); assert(/Permission is hereby granted/.test(await d.textContent()));
    await d.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.screenshot({ path: `lic-${name}-2.png` });
    assert(await p.evaluate(() => { const b = document.querySelector('.sheet-body'); return b.scrollWidth <= b.clientWidth; }), 'nothing wider than the sheet');
    await p.click('.sheet-actions .left'); await p.waitForTimeout(400); assert.equal(await p.$('.licenses'), null); assert.deepEqual(await p.evaluate(() => window.__links), ['https://github.com/Y0SK4R/prompt-vault']);
    assert.deepEqual(errors, []); console.log(name, 'ok', n); await cx.close();
  }
  await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 600)); process.exit(1); });
