'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lockId } = require('../scripts/licenses.js');

const file = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');
const window = {};
new Function('window', file('src/renderer/licenses.js'))(window);
const all = window.PVLicenses;

test('the page with licenses is about the libraries of now', () => {
  assert.equal(all.lock, lockId(), 'The libraries changed: run `npm run licenses`');
});

test('Ambren’s own license is the whole GPL', () => {
  assert.equal(all.texts[all.own], file('LICENSE').trim());
  assert.equal(require('../package.json').license, 'GPL-3.0-only');
  assert.match(file('src-tauri/Cargo.toml'), /^license = "GPL-3.0-only"$/m);
});

test('every part has a license and its text', () => {
  assert.ok(all.parts.length > 300);
  for (const p of all.parts) {
    assert.ok(p.name && p.license, p.name);
    assert.ok(p.texts.every((i) => all.texts[i].length > 100) && p.texts.some((i) => all.texts[i].length > 650), p.name);
    assert.ok(['', 'pc', 'phone'].includes(p.on), p.name);
  }
  const names = all.parts.map((p) => p.name).join('\n');
  for (const name of ['Inter', 'jsQR', 'PP-OCRv5', 'Jackson', 'WebView2 loader', 'NSIS', 'tauri 2', 'whisper.cpp', 'rten 0', 'snow 0']) assert.ok(names.includes(name), name);
});
