'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Theme = require('../src/shared/theme');
const PV = require('../src/shared/lib');

function readable(settings, name) {
  for (const dark of [false, true]) {
    const c = Theme.colors(settings, dark);
    const at = `${name}, ${dark ? 'dark' : 'light'}`;
    for (const bg of ['window', 'list', 'elevated']) {
      assert.ok(Theme.contrast(c.text, c[bg]) >= 7, `text on ${bg}: ${at}`);
      assert.ok(Theme.contrast(c['text-2'], c[bg]) >= 4.5, `secondary text on ${bg}: ${at}`);
      assert.ok(Theme.contrast(c['accent-text'], c[bg]) >= 4.5, `accent text on ${bg}: ${at}`);
    }
    assert.ok(Theme.contrast(c['on-accent'], c.accent) >= 3, `text on the accent: ${at}`);
  }
}

test('there are five themes, and all of them are readable', () => {
  assert.equal(Theme.PALETTES.length, 5);
  Theme.PALETTES.forEach((p) => readable({ palette: p.id }, p.name));
});

test('any custom color stays readable', () => {
  for (const accent of ['#ffff00', '#000000', '#ffffff', '#00ff00', '#808080', '#0000ff', ...Theme.SWATCHES])
    for (const tint of ['#ffff00', '#000000', '#ffffff', '#0000ff'])
      readable({ palette: 'custom', custom: { accent, tint, strength: 100 } }, `${accent} on ${tint}`);
});

test('Classic keeps the colors the app always had', () => {
  assert.equal(Theme.colors({ palette: 'classic' }, false).accent, '#007aff');
  assert.equal(Theme.colors({ palette: 'classic' }, false).window, '#ffffff');
  assert.equal(Theme.colors({ palette: 'classic' }, true).window, '#1e1e1e');
});

test('theme settings are kept, repaired and given defaults', () => {
  const settings = (s) => PV.normalizeLibrary({ settings: s }).settings;
  assert.equal(settings({}).palette, 'classic');
  assert.equal(settings({ palette: 'nope' }).palette, 'classic');
  const custom = { accent: '#ff0000', tint: '#00ff00', strength: 30 };
  assert.deepEqual(settings({ palette: 'custom', custom }).custom, custom);
  assert.deepEqual(settings({ custom: { accent: 'red;}', tint: 5, strength: 900 } }).custom, { ...Theme.DEFAULT_CUSTOM, strength: 100 });
});

test('pure black is black, stays readable and leaves light mode alone', () => {
  Theme.PALETTES.forEach(({ id }) => {
    const c = Theme.colors({ palette: id, black: true }, true);
    assert.equal(c.window, '#000000');
    ['text', 'text-2', 'accent-text'].forEach((k) => assert.ok(Theme.contrast(c[k], c.elevated) >= 4.5, id + ' ' + k));
    assert.deepEqual(Theme.colors({ palette: id, black: true }, false), Theme.colors({ palette: id }, false));
  });
});
