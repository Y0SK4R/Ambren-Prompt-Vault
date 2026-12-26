'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the release notes are about this version', () => {
  const notes = fs.readFileSync(path.join(__dirname, '../docs/release-notes.md'), 'utf8').split(/\r?\n/);
  assert.equal(notes[0], `# Ambren ${require('../package.json').version}`);
  assert.equal(notes[1], '');
  assert.ok(notes[2]);
});

test('the download buttons in the README are about this version', () => {
  const links = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8').match(/releases\/download\/[^)"]+/g);
  const v = require('../package.json').version;
  assert.deepEqual([...new Set(links)].sort(), [`Ambren-${v}-Portable.exe`, `Ambren-${v}.apk`, `Ambren-Setup-${v}.exe`].map((f) => `releases/download/v${v}/${f}`).sort());
});
