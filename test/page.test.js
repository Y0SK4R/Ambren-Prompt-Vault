'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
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
