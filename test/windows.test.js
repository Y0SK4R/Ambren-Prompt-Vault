const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FOLDER = path.join(__dirname, '../src/renderer');

// Every window has the bridge to the native part, but not every window has all other scripts.
for (const name of fs.readdirSync(FOLDER).filter((f) => f.endsWith('.html'))) {
  test(`the bridge works in ${name}`, () => {
    const scripts = [...fs.readFileSync(path.join(FOLDER, name), 'utf8').matchAll(/<script[^>]* src="([^"]+)"/g)].map((m) => m[1]);
    const before = scripts.slice(0, scripts.findIndex((s) => s.endsWith('api.js')) + 1);
    if (!before.length) return;
    const nothing = () => {};
    const element = { classList: { add: nothing, toggle: nothing, contains: () => false }, style: { setProperty: nothing }, dataset: {} };
    const window = { __TAURI__: { core: { invoke: async () => null }, event: { listen: nothing } }, addEventListener: nothing, matchMedia: () => ({ matches: false, addEventListener: nothing }) };
    const page = vm.createContext(
      Object.assign(window, { window, self: window, console, setTimeout, document: { addEventListener: nothing, documentElement: element, querySelector: () => null }, navigator: { userAgent: 'Windows' }, innerWidth: 1000 })
    );
    for (const s of before) vm.runInContext(fs.readFileSync(path.join(FOLDER, s), 'utf8'), page, { filename: s });
    assert.ok(window.PVApi, 'there is a bridge');
  });
}
