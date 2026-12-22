'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchPreview, parsePreview } = require('../src/main/link-preview.js');

const html = (body, headers) => () => new Response(body, { headers: Object.assign({ 'content-type': 'text/html; charset=utf-8' }, headers) });
const redirect = (to) => () => new Response(null, { status: 302, headers: { location: to } });

/** A fake internet: { url: () => Response }. Records what was visited. */
function web(pages) {
  const visited = [];
  const fetch = async (url) => {
    visited.push(url);
    return pages[url] ? pages[url]() : new Response('nope', { status: 404 });
  };
  return { fetch, visited };
}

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

test('fetchPreview follows redirects and embeds the icon', async () => {
  const w = web({
    'https://a.com/': redirect('https://www.a.com/home'),
    'https://www.a.com/home': html('<title>A</title>'),
    'https://www.a.com/favicon.ico': () => new Response(Buffer.from('hi'), { headers: { 'content-type': 'image/png' } })
  });
  assert.deepEqual(await fetchPreview('https://a.com/', w), { title: 'A', description: '', icon: 'data:image/png;base64,aGk=' });
});

test('fetchPreview never visits private addresses, even through a redirect or an icon', async () => {
  const w = web({
    'https://a.com/': redirect('http://192.168.0.1/admin'),
    'https://b.com/': html('<title>B</title><link rel=icon href="http://localhost/x.png">')
  });
  assert.equal(await fetchPreview('http://localhost:3000/', w), null);
  assert.equal(await fetchPreview('https://a.com/', w), null);
  assert.deepEqual(await fetchPreview('https://b.com/', w), { title: 'B', description: '', icon: '' });
  assert.deepEqual(w.visited, ['https://a.com/', 'https://b.com/']);
});

test('fetchPreview gives up quietly on error pages, files, loops and slow sites', async () => {
  const w = web({
    'https://a.com/pdf': () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }),
    'https://a.com/loop': redirect('https://a.com/loop')
  });
  assert.equal(await fetchPreview('https://a.com/404', w), null);
  assert.equal(await fetchPreview('https://a.com/pdf', w), null);
  assert.equal(await fetchPreview('https://a.com/loop', w), null);
  const slow = (_u, o) => new Promise((_r, reject) => o.signal.addEventListener('abort', () => reject(o.signal.reason)));
  const keepAlive = setTimeout(() => {}, 2000);
  assert.equal(await fetchPreview('https://a.com/', { fetch: slow, timeout: 30 }), null);
  clearTimeout(keepAlive);
});

test('fetchPreview reads only the start of a huge page and other encodings', async () => {
  const w = web({
    'https://a.com/': html('<title>Big</title>' + 'x'.repeat(4e6)),
    'https://b.com/': () => new Response(Buffer.from('<title>Caf\xe9</title>', 'latin1'), { headers: { 'content-type': 'text/html; charset=iso-8859-1' } })
  });
  assert.equal((await fetchPreview('https://a.com/', w)).title, 'Big');
  assert.equal((await fetchPreview('https://b.com/', w)).title, 'Café');
});
