'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parsePreview } = require('../src/shared/page.js');

test('parsePreview reads titles, descriptions and icons', () => {
  const p = parsePreview(
    `<html><head><title>Plain</title><meta content='Tom &amp; "Jerry" &#8212; x > y' name=description>
     <meta property="og:title" content="Nice &#x26; Title"><link rel="shortcut icon" href=/a.ico><link rel="apple-touch-icon" href="b.png"></head>
     <body><meta name="description" content="no"></body>`,
    'https://a.com/dir/page'
  );
  assert.deepEqual(p, { title: 'Nice & Title', description: 'Tom & "Jerry" — x > y', iconUrl: 'https://a.com/dir/b.png' });
});

test('parsePreview copes with a page that has nothing useful', () => {
  assert.deepEqual(parsePreview('', 'https://a.com/x'), { title: '', description: '', iconUrl: 'https://a.com/favicon.ico' });
});

test('parsePreview stays fast on hostile markup', () => {
  const start = Date.now();
  parsePreview('<meta "'.repeat(200000), 'https://a.com/');
  assert.ok(Date.now() - start < 1000);
});

test('sheets, like cropping a picture, open above the first steps, on a phone too', () => {
  const css = ['styles.css', 'phone.css'].map((f) => fs.readFileSync(path.join(__dirname, '../src/renderer', f), 'utf8')).join('\n');
  const layers = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim().endsWith(selector)).flatMap((m) => [...m[2].matchAll(/z-index: (\d+)/g)].map((z) => Number(z[1])));
  assert.ok(layers('#welcome').length && layers('.scrim').length);
  assert.ok(Math.max(...layers('#welcome')) < Math.min(...layers('.scrim')));
});

test('text and corners only come in the sizes that styles.css names', () => {
  ['styles.css', 'phone.css', 'small.css'].forEach((f) => {
    const css = fs.readFileSync(path.join(__dirname, '../src/renderer', f), 'utf8');
    assert.deepEqual(css.match(/font-size: [1-9][\d.]*px/g), null, f);
    assert.deepEqual(css.match(/^(?!\s*--r-).*calc\(\d+px \* var\(--round\)\)/gm), null, f);
    [...css.matchAll(/var\((--[tr]-\d+)\)/g)].forEach((m) => assert.ok(fs.readFileSync(path.join(__dirname, '../src/renderer/styles.css'), 'utf8').includes(`${m[1]}: `), `${f}: ${m[1]}`));
  });
});

test('a page made to be slow is read quickly', () => {
  const started = Date.now();
  parsePreview(`<meta ${'a'.repeat(3900)}>`.repeat(380), 'https://a.dev/');
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
});
