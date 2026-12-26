'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/shared/links.js');

test('normalizeUrl accepts web addresses, with or without https://', () => {
  assert.equal(L.normalizeUrl(' https://uiverse.io/buttons '), 'https://uiverse.io/buttons');
  assert.equal(L.normalizeUrl('uiverse.io'), 'https://uiverse.io/');
  assert.equal(L.normalizeUrl('localhost:3000/x'), 'http://localhost:3000/x');
  assert.equal(L.normalizeUrl('192.168.1.2:80'), 'http://192.168.1.2/');
});

test('normalizeUrl refuses anything that is not a web page', () => {
  for (const bad of ['', 'hello', 'two words.com', 'javascript:alert(1)', 'JavaScript:alert(1)', 'file:///c:/x', 'mailto:a@b.co', 'data:text/html,x', '/etc/passwd', '//x', 'https://', 'https://user:pw@site.com', null, 5])
    assert.equal(L.normalizeUrl(bad), null, String(bad));
});

test('pastedUrl ignores ordinary text', () => {
  assert.equal(L.pastedUrl('notes.txt'), null);
  assert.equal(L.pastedUrl('see https://a.com'), null);
  assert.equal(L.pastedUrl('www.a.com'), 'https://www.a.com/');
});

test('linkKey treats www, scheme and trailing slashes as the same page', () => {
  assert.equal(L.linkKey('http://www.a.com/b/'), L.linkKey('https://a.com/b'));
  assert.notEqual(L.linkKey('https://a.com/?q=1'), L.linkKey('https://a.com/?q=2'));
});

test('isPublicUrl is false for this computer and private networks', () => {
  for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://10.0.0.1/', 'http://172.20.1.1/', 'http://192.168.0.1/', 'http://169.254.169.254/', 'http://[::1]/', 'http://nas.local/', 'http://router/', 'ftp://a.com/'])
    assert.equal(L.isPublicUrl(u), false, u);
  assert.equal(L.isPublicUrl('https://uiverse.io/'), true);
  assert.equal(L.isPublicUrl('http://172.33.1.1/'), true);
});

test('titleFromUrl', () => {
  assert.equal(L.titleFromUrl('https://www.uiverse.io/'), 'Uiverse');
  assert.equal(L.titleFromUrl('https://www.npmjs.com/package/x'), 'npmjs.com/package/x');
  assert.equal(L.titleFromUrl('https://github.com/a/b.git'), 'a/b');
  assert.equal(L.titleFromUrl('https://fonts.google.com/'), 'fonts.google.com');
});

test('classifyLink sorts well-known sites and repositories by address alone', () => {
  const cases = {
    'https://uiverse.io/': 'ui',
    'https://ui.shadcn.com/docs': 'ui',
    'https://gsap.com/': 'animation',
    'https://www.framer.com/motion/': 'animation',
    'https://www.framer.com/': 'design',
    'https://dribbble.com/shots': 'design',
    'https://fonts.google.com/': 'icons',
    'https://github.com/facebook/react': 'repos',
    'https://github.com/topics/react': 'other',
    'https://claude.ai/': 'ai',
    'https://supabase.com/': 'dev',
    'https://developer.mozilla.org/en-US/': 'learning',
    'https://en.wikipedia.org/wiki/Vault': 'learning',
    'https://notuiverse.io/': 'other',
    'https://example.com/': 'other'
  };
  for (const [url, type] of Object.entries(cases)) assert.equal(L.classifyLink({ url }), type, url);
});

test('classifyLink reads the words on unknown pages', () => {
  const c = (title, description) => L.classifyLink({ url: 'https://zzz.example/', title, description });
  assert.equal(c('Zed UI', 'Beautiful React components for your next website'), 'ui');
  assert.equal(c('Smooth scroll animations for the web'), 'animation');
  assert.equal(c('500 free SVG icons'), 'icons');
  assert.equal(c('Landing page inspiration'), 'design');
  assert.equal(c('Zap', 'An AI assistant powered by LLMs'), 'ai');
  assert.equal(c('Learn Rust: a free course'), 'learning');
  assert.equal(c("Grandma's soup recipes", 'Warm and tasty'), 'other');
});

test('a type chosen by hand is reused for the same site, except on shared hosts', () => {
  const link = (url, linkType) => ({ kind: 'link', url, linkType, typeLocked: true, deletedAt: null, updatedAt: 1 });
  assert.equal(L.classifyLink({ url: 'https://zzz.example/2' }, [link('https://zzz.example/1', 'animation')]), 'animation');
  assert.equal(L.classifyLink({ url: 'https://github.com/c/d' }, [link('https://github.com/a/b', 'ui')]), 'repos');
});

test('pageTitle keeps names short and skips empty ones like "Homepage"', () => {
  const t = (title, url) => L.pageTitle(title, url || 'https://a.com/');
  assert.equal(t('Uiverse | The Largest Library of Open-Source UI elements'), 'Uiverse');
  assert.equal(t('Home - Acme'), 'Acme');
  assert.equal(t('Homepage'), '');
  assert.equal(t('Lucide Icons'), 'Lucide Icons');
  assert.equal(t('Docs | Array.prototype.map() and everything about it', 'https://a.com/map'), 'Docs | Array.prototype.map() and everything about it');
  assert.equal(t(undefined), '');
});

test('findUrls leaves out brackets around an address, however many there are', () => {
  const started = Date.now();
  assert.deepEqual(L.findUrls('https://a.dev/x' + ')'.repeat(50000)), ['https://a.dev/x']);
  assert.ok(Date.now() - started < 500, `${Date.now() - started} ms`);
  assert.deepEqual(L.findUrls('(see https://a.dev/b_(c).), https://a.dev/d).!)'), ['https://a.dev/b_(c)', 'https://a.dev/d']);
});
