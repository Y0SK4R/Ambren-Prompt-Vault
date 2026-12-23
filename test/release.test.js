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
