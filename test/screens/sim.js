// Runs test/e2e/app.js unchanged, with Windows and the native part simulated and the real web page in Chromium.
const Module = require('module'), fs = require('fs'), path = require('path'), http = require('http'), { EventEmitter } = require('events');
const REPO = path.join(__dirname, '../..'), cp = require('child_process'), realPw = require('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(REPO, 'src', decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || '' }); r.end(b); }); }).listen(8123);
let cur, site, clip = '', left = [];
const linksJs = require(REPO + '/src/shared/links.js');
class App extends EventEmitter {
  constructor(args, env) { super(); this.pid = 1; this.data = env.PV_DATA_DIR; this.hidden = args.includes('--hidden'); this.visible = false; this.settings = {}; }
  file() { return path.join(this.data, 'library.json'); }
  emitPage(n, p) { return this.page.evaluate(([n, p]) => (window.__h[n] || []).forEach((f) => f({ payload: p })), [n, p]).catch(() => {}); }
  desk() { return this.settings.desktopDock && this.settings.desktopDock !== 'off' && !this.visible; }
  async open(html, first, size) { const p = await this.page.context().newPage(); await p.setViewportSize(size); p.on('pageerror', (e) => { console.error('SMALL PAGE', e); process.exitCode = 1; }); if (first) await p.addInitScript(first[0], first[1]); await p.goto('http://localhost:8123/renderer/' + html); return p; }
  async bar(id) { if (this.barPage) { this.barOn = true; this.barPage.evaluate((m) => window.__h.bar.forEach((f) => f({ payload: m })), { prompt: id || null }); } else this.barPage = await this.open('bar.html', [(b) => (window.PV_BAR = b), { prompt: id || null }], { width: 640, height: 520 }); }
  async sync() { if (this.desk() && !this.deskPage) this.deskPage = await this.open('desk.html', null, { width: 600, height: 100 }); }
  key() { if (this.settings.hotkeyOpens === 'app') { this.visible = !this.visible; if (this.visible) this.emitPage('focus-search'); } else if (this.barOn) this.barOn = false; else this.bar(); }
  exit() { left = this.ownPage && !this.ownPage.isClosed() ? [this.ownId] : []; fs.writeFileSync(path.join(this.data, 'window-state.json'), '{}'); this.browser.close(); this.emit('exit', 0); cur = null; }
  async cmd(n, a) {
    switch (n) {
      case 'app_info': return { version: '2.0.0', platform: 'windows', portable: true, startHidden: this.hidden, travel: false, asked: null, dataPath: this.file() };
      case 'app_show_window': this.visible = true; return;
      case 'data_load': return fs.existsSync(this.file()) ? JSON.parse(fs.readFileSync(this.file())) : null;
      case 'data_save': fs.writeFileSync(this.file(), JSON.stringify(a.data)); return;
      case 'settings_apply': this.settings = a.settings; this.sync(); await this.page.emulateMedia({ colorScheme: (this.dark = a.settings.theme === 'dark') ? 'dark' : 'light' }); return { hotkeyOk: true };
      case 'kept_load': return (this.kept ||= {})[a.name] ?? null;
      case 'kept_save': (this.kept ||= {})[a.name] = a.value; return;
      case 'backup_make': { const fs = require('fs'), z = require('zlib'), d = process.env.PV_SIM_DATA || this.data; const dir = require('path').join(d, 'backups'); fs.mkdirSync(dir, { recursive: true }); const b = z.gzipSync(JSON.stringify(a.data)); fs.writeFileSync(require('path').join(dir, a.name), b); return b.length; }
      case 'backup_list': { const fs = require('fs'), dir = require('path').join(process.env.PV_SIM_DATA || this.data, 'backups'); return fs.existsSync(dir) ? fs.readdirSync(dir).map((name) => ({ name, size: 5000 })) : []; }
      case 'backup_read': return JSON.parse(require('zlib').gunzipSync(require('fs').readFileSync(require('path').join(process.env.PV_SIM_DATA || this.data, 'backups', a.name))));
      case 'clipboard_write': clip = a.text; global.clipHtml = a.html || ''; return;
      case 'link_page': return linksJs.isPublicUrl(a.url) ? { url: a.url, html: '<title>Lucide</title><meta name=description content="Icons"><link rel=icon href=/i.png>' } : null;
      case 'link_icon': return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      case 'link_open': return /^https?:/.test(a.url);
      case 'win_toggle_maximize': this.max = !this.max; await this.page.setViewportSize({ width: this.max ? 1400 : 1000, height: 740 }); return;
      case 'win_close': if (this.settings.closeToTray) { this.visible = false; this.sync(); } else this.emitPage('flush'); return;
      case 'app_flushed': setTimeout(() => this.exit(), 50); return;
      case 'voice_status': return { supported: true, installed: !!this.model, downloading: false, size: 190085487 };
      case 'voice_download': for (const x of [0.3, 0.7, 1]) { await this.emitPage('voice-progress', x); await new Promise((r) => setTimeout(r, 60)); } this.model = true; return true;
      case 'voice_delete': this.model = false; return;
      case 'voice_prepare': return;
      case 'voice_transcribe': console.log('sound bytes', a.bytes); return a.bytes > 330000 && a.bytes < 420000 ? { text: 'Ask not what your country can do for you', language: 'en' } : { text: '', language: 'en' };
      case 'own_open': { this.ownId = a.id; this.ownPage = await this.page.context().newPage(); await this.ownPage.setViewportSize({ width: 460, height: 560 }); await this.ownPage.addInitScript((id) => (window.PV_OWN = id), a.id); await this.ownPage.goto('http://localhost:8123/renderer/own.html'); return; }
      case 'own_post': for (const p of [this.page, this.ownPage, this.barPage, this.deskPage]) if (p && !p.isClosed()) p.evaluate((m) => (window.__h.own || []).forEach((f) => f({ payload: m })), a.message).catch(() => {}); return;
      case 'own_left_open': return left;
      case 'bar_ready': this.barOn = true; return; case 'bar_hide': this.barOn = false; return; case 'bar_open': return void this.bar(a.id);
      case 'bar_paste': if (!site) return 'none'; await site.keyboard.insertText(clip); this.barOn = false; return 'pasted';
      case 'note_show': this.notePage = await this.open('note.html', [(w) => (window.PV_NOTE = w), a.what], { width: 440, height: 100 }); return;
      case 'note_ready': this.noteOn = true; return; case 'note_hide': this.noteOn = false; return;
      case 'desk_fit': return; case 'main_show': this.visible = true; if (a.what) this.emitPage('asked', a.what); return;
      case 'taskbar_latest': case 'notify': case 'win_snap': return;
      case 'update_check': return null;
      case 'win_show': case 'win_keep_on_top': return;
      case 'win_start_drag': case 'win_minimize': return;
      case 'phones_list': return []; case 'peer_load': return null; case 'peer_save': return; default: throw new Error('no command ' + n);
    }
  }
}
const pw = { chromium: { launch: async () => { const b = await realPw.chromium.launch(); return { newPage: async () => (site = await b.newPage()), close: () => ((site = null), b.close()) }; }, connectOverCDP: async () => {
  const app = cur; if (app.browser) return app.browser;
  app.browser = await realPw.chromium.launch(); const ctx = await app.browser.newContext({ viewport: { width: 1000, height: 740 } });
  app.page = await ctx.newPage(); const em = app.page.emulateMedia.bind(app.page); app.page.emulateMedia = (o) => em(o.colorScheme === null ? { colorScheme: app.dark ? 'dark' : 'light' } : o);
  await app.page.context().exposeBinding('__cmd', ({ page }, n, a) => (n === 'win_close' && page === app.ownPage ? void page.close() : app.cmd(n, a)));
  await app.page.context().addInitScript(() => { window.__h = {}; window.__TAURI__ = { core: { invoke: (n, a) => window.__cmd(n, a instanceof Uint8Array ? { bytes: a.length } : a || {}) }, event: { listen: (n, f) => { (window.__h[n] ||= []).push(f); } } }; });
  await app.page.goto('http://localhost:8123/renderer/index.html'); return app.browser; } } };
const load = Module._load;
Module._load = function (n, ...r) {
  if (n === 'playwright-core') return pw;
  if (n === 'child_process') return { ...cp,
    spawn: (exe, args, o) => { if (cur) { const s = new EventEmitter(); cur.visible = true; setTimeout(() => s.emit('exit', 0), 100); return s; } return (cur = new App(args, o.env)); },
    execFileSync: (_, a) => { const s = a[2]; if (s.includes('IsWindowVisible')) return cur && (s.includes(': dock') ? cur.desk() : s.includes(': find') ? cur.barOn : s.includes(': message') ? cur.noteOn : cur.visible) ? 'True' : 'False'; if (s.includes('TextFormatType Html')) return global.clipHtml; if (s.includes('Get-Clipboard')) return clip; if (s.includes('GetPixel')) return '42';
      if (s.includes("SendWait('^c')")) cur.emitPage('save-copied', 'Explain zebras to me');
      if (s.includes('keybd_event')) cur.key(); return ''; } };
  return load.call(this, n, ...r);
};
process.on('exit', () => srv.close()); setTimeout(() => process.exit(9), 75000).unref();
const say = console.log; console.log = (...a) => { say(...a); if (/^::warning::(Sav|Past)ing/.test(a[0])) process.exitCode = 1; if (a[0] === 'The app works.') setTimeout(() => process.exit(process.exitCode || 0), 100); };
process.argv[2] = 'x.exe'; process.argv[3] = process.cwd() + '/out';
require(REPO + '/test/e2e/app.js');
