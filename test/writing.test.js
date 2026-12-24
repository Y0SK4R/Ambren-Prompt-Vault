'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../src/shared/lib');
const W = require('../src/shared/writing');

test('highlights are copied without their signs, and code is left alone', () => {
  assert.equal(PV.plainText('Be ==very brief== and ==a== b'), 'Be very brief and a b');
  assert.equal(PV.plainText('==One {{topic}} two=='), 'One {{topic}} two');
  for (const code of ['if (a == b) x == y', 'a==b==c', 'x === y === z', 'a != b == c', 'Title\n=====\ntext\n====', 'YWJj== and YWJj==', '`==no==` `a ==b== c`', '```\n==no==\n```', '~~~\n==no==\n~~~', '==two\nlines=='])
    assert.equal(PV.plainText(code), code);
  assert.equal(PV.plainText('```\n==no==\n```\n==yes== `x`'), '```\n==no==\n```\nyes `x`');
  assert.equal(PV.displayTitle({ title: '', content: '==Big== news' }), 'Big news');
  assert.equal(PV.snippet({ title: 'T', content: '# Rules\n- [x] be ==kind==' }), 'Rules be kind');
  assert.equal(PV.plainText('%% ==secret== %%\n==Hi=='), 'Hi');
  assert.deepEqual(PV.splitHighlights('a ==b== c'), [{ text: 'a ', marked: false }, { text: 'b', marked: true, color: 'yellow' }, { text: ' c', marked: false }]);
});

test('headings and checklists are found', () => {
  const text = '# One\na\n## Two\n- [ ] milk\n  * [x] eggs\n# Three\n```\n# no\n- [ ] no\n```\n# Four';
  const { headings, checks } = PV.outline(text);
  assert.deepEqual(headings.map((h) => [h.level, h.folds, text.slice(h.lineEnd + 1, h.end)]), [
    [1, true, 'a\n## Two\n- [ ] milk\n  * [x] eggs'],
    [2, true, '- [ ] milk\n  * [x] eggs'],
    [1, true, '```\n# no\n- [ ] no\n```'],
    [1, false, '']
  ]);
  assert.deepEqual(checks.map((c) => [text.slice(c.from, c.to), c.done]), [['- [ ]', false], ['* [x]', true]]);
  assert.deepEqual(PV.outline('#tag\n[ ] a\n-[ ] b\n- [ ]\n%% a\n# hidden\n %%').headings, []);
  assert.deepEqual(PV.outline('#tag\n[ ] a\n-[ ] b\n- [ ]').checks, []);
});

test('folding hides text and never loses any', () => {
  const text = 'Intro\n# One\n\na\n## Two\nb\n\n# Three\nc\n';
  const round = (folded) => {
    const bodies = [];
    const shown = PV.foldText(text, folded, bodies);
    assert.deepEqual(PV.unfoldText(shown, bodies), { text, folded });
    return shown.replace(W.FOLD, '…');
  };
  assert.equal(round([]), text);
  assert.equal(round([0]), 'Intro\n# One…\n# Three\nc\n');
  assert.equal(round([1]), 'Intro\n# One\n\na\n## Two…\n# Three\nc\n');
  assert.equal(round([0, 1, 2]), 'Intro\n# One…\n# Three…');
  assert.equal(round([1, 2]), 'Intro\n# One\n\na\n## Two…\n# Three…');

  // Typing around a folded section keeps it with its heading.
  const bodies = [];
  const shown = PV.foldText('# A\nx\n# B\ny', [0, 1], bodies);
  const edited = '# New\nz\n' + shown.replace(/^(# A)(.*)$/m, '$1 bit$2 more');
  assert.deepEqual(PV.unfoldText(edited, bodies), { text: '# New\nz\n# A bit more\nx\n# B\ny', folded: [1, 2] });
  assert.equal(PV.unfoldText('three ⋯ dots', []).text, 'three ⋯ dots');
  assert.equal(PV.foldText('# A\nx', [5], []), '# A\nx');
});

test('any text survives folding any sections', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const pieces = ['# H', '## Sub', '### Deep', '', 'text ==hi== {{x}}', '```', '- [ ] a', '%% c %%', '%% open', 'end %%', '⋯'];
  for (let i = 0; i < 3000; i++) {
    const text = Array.from({ length: rnd(14) }, () => pieces[rnd(pieces.length)]).join('\n');
    const heads = PV.outline(text).headings;
    const folded = heads.filter((h) => h.folds && rnd(2)).map((h) => h.index);
    const bodies = [];
    const back = PV.unfoldText(PV.foldText(text, folded, bodies), bodies);
    assert.equal(back.text, text);
    assert.deepEqual(back.folded, folded);
    const parts = PV.editorParts(PV.foldText(text, folded, bodies));
    assert.equal(parts.map((p) => p.text).join(''), PV.foldText(text, folded, bodies));
  }
});

test('the pieces for drawing overlap correctly', () => {
  assert.deepEqual(PV.editorParts('- [x] ==a {{b}}==').map((p) => [p.text, p.kinds.sort().join()]), [
    ['- [x]', 'check'], [' ', ''], ['==a ', 'done,marked'], ['{{b}}', 'blank,done,marked'], ['==', 'done,marked']
  ]);
  assert.deepEqual(PV.editorParts('# A {{b}} %% c %%', true).map((p) => p.kinds.join()), ['head', '']);
});

const lib = (rules, prompts = []) => PV.normalizeLibrary({ categories: [{ id: 'c', name: 'Coding' }, { id: 'w', name: 'Writing' }], prompts, settings: { rules } });

test('the user’s own rules sort first', () => {
  const l = lib([{ by: 'tag', value: 'code, #dev', to: 'cat:c' }, { by: 'words', value: 'blog post', to: 'cat:w' }, { by: 'words', value: 'c++', to: 'cat:c' }, { by: 'site', value: 'youtube.com', to: 'link:learning' }, { by: 'tag', value: 'x', to: 'cat:gone' }]);
  const place = (f) => PV.sortedPlace(l, PV.newPrompt(f));
  assert.equal(place({ content: 'a', tags: ['Code'] }), 'cat:c');
  assert.equal(place({ content: 'a', tags: ['dev'] }), 'cat:c');
  assert.equal(place({ content: 'Write a Blog post.' }), 'cat:w');
  assert.equal(place({ content: 'blog posts' }), null);
  assert.equal(place({ content: 'Use C++ here' }), 'cat:c');
  assert.equal(place({ content: 'a', tags: ['x'] }), null, 'the category is gone');
  assert.equal(place({ content: 'a', tags: ['code'], categoryId: 'w' }), null, 'filed by hand');
  assert.equal(PV.newLink('https://music.youtube.com/x', l).linkType, 'learning');
  const link = PV.newLink('https://youtube.com/y', l);
  PV.applyPreview(l, link, { title: 'UI component library' });
  assert.equal(link.linkType, 'learning');
  link.linkType = 'ui';
  assert.equal(PV.sortedPlace(l, link), 'link:learning');
  link.typeLocked = true;
  assert.equal(PV.sortedPlace(l, link), null);
  assert.deepEqual(PV.normalizeSettings({ rules: [{ by: 'nope' }, null, { by: 'tag', value: 5, to: 'x' }] }).rules, [{ by: 'tag', value: '5', to: '' }]);
});

test('archived items are out of the way but can be found', () => {
  const l = lib([], [
    { id: 'a', title: 'Old idea', content: 'x', archivedAt: 5, tags: ['t'], favorite: true, lastUsedAt: 3 },
    { id: 'b', title: 'Idea', content: 'old', updatedAt: 1 },
    { id: 'd', title: 'Both', archivedAt: 5, deletedAt: Date.now() }
  ]);
  const ids = (view, query) => PV.getVisiblePrompts(l, { view, query }).map((p) => p.id);
  assert.deepEqual(['all', 'favorites', 'recent', 'tag:t', 'archive', 'trash', 'home'].map((v) => ids(v)), [['b'], [], [], [], ['a'], ['d'], []]);
  assert.deepEqual(ids('all', 'old'), ['b', 'a']);
  assert.equal(PV.countViews(l).archive, 1);
  assert.deepEqual(PV.allTags(l), []);
});

test('ratings are 1 to 5 stars, for links only', () => {
  const r = (rating, url = 'https://a.com') => PV.normalizePrompt({ kind: 'link', url, rating }).rating;
  assert.deepEqual([r(3), r(9), r(-1), r('4'), r(2.5), r(undefined)], [3, 5, 0, 0, 0, 0]);
  assert.equal('rating' in PV.normalizePrompt({ content: 'a', rating: 4 }), false);
});

test('the home screen shows nothing twice', () => {
  const link = (id, rating) => ({ id, kind: 'link', url: `https://${id}.com`, rating });
  const l = lib([], [{ id: 'a', content: 'a', favorite: true, lastUsedAt: 9 }, { id: 'b', content: 'b', favorite: true }, { id: 'c', content: 'c' }, { id: 'e' }, link('x', 2), link('y', 5)]);
  const h = PV.homeSections(l);
  assert.deepEqual([h.recent, h.favorites, h.fresh, h.links].map((s) => s.map((p) => p.id)), [['a'], ['b'], ['c'], ['y', 'x']]);
  assert.deepEqual([h.prompts, h.saved], [3, 2]);
});
