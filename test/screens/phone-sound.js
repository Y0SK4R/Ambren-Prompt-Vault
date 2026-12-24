const { chromium } = require('playwright'); const assert = require('assert'); const http = require('http'), fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '../../src');
const server = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const run = async (name, phone, set, want) => {
    const cx = await b.newContext(phone ? { viewport: { width: 384, height: 824 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-S928B Build/X; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36' } : { viewport: { width: 1180, height: 780 } }); const p = await cx.newPage();
    await p.addInitScript(([phone, set]) => {
      window.__loud = 0; const R = AudioContext.prototype.resume; AudioContext.prototype.resume = function () { window.__loud++; return R.call(this); };
      if (phone) window.__api = { phones: null, info: async () => ({ version: '2.2.11' }), phone: { ready: async () => ({ name: 'S24', room: '32,0,20,0,0', lock: { on: false, after: 1, able: true } }), shared: async () => ({}), buzz: async () => {}, language: async (l) => void (window.__language = l), bars: async () => {}, lock: async () => ({}), widget: async () => {}, used: async () => ({}), picture: async () => null, float: async () => ({ on: false }), erase: async () => {} }, computer: { join: async () => '', ask: async () => ({}), leave: async () => {} } };
      if (set && !localStorage['prompt-vault-library']) localStorage.setItem('prompt-vault-library', JSON.stringify({ version: 1, categories: [], days: {}, prompts: [], settings: { welcomed: true, ...set } }));
    }, [phone, set]);
    await p.goto(`http://localhost:${server.address().port}/renderer/index.html`); await p.waitForSelector('[data-ready=true]'); await p.waitForTimeout(700); assert.equal((await p.evaluate(() => window.__loud)) > 0, want, name);
    if (set && want && phone) { await p.waitForTimeout(500); assert.equal(await p.evaluate(() => JSON.parse(localStorage['prompt-vault-library']).settings.introSound), true); }
    console.log(name, 'ok'); await cx.close();
  };
  await run('new computer', false, null, true); await run('new phone', true, null, true); await run('phone from test 2', true, { introSound: false, tour: '2.2.10' }, true); await run('phone where it was turned off', true, { introSound: false, tour: '2.2.11' }, false); await run('computer where it was turned off', false, { introSound: false }, false);
  await b.close(); server.close();
})().catch((e) => { console.log('FAILED', String(e.stack).slice(0, 500)); process.exit(1); });
