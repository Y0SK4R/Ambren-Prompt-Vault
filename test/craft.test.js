const test = require('node:test');
const assert = require('node:assert');
const PV = require('../src/shared/lib');
const W = require('../src/shared/writing');
const Craft = require('../src/shared/craft');

const blank = (s) => PV.parseBlank(s);

test('a blank can have choices, a slider or a big box', () => {
  assert.deepEqual(blank('tone = formal, friendly, funny'), { name: 'tone', kind: 'choice', hint: '', options: ['formal', 'friendly', 'funny'] });
  assert.deepEqual(blank('topics = a, b , c: several | pick'), { name: 'topics', kind: 'several', hint: 'pick', options: ['a', 'b', 'c'] });
  assert.deepEqual(blank('detail: 1-10'), { name: 'detail', kind: 'slider', hint: '', least: 1, most: 10 });
  assert.equal(blank('code: long').kind, 'long');
});

test('blanks from before mean the same', () => {
  for (const s of ['x = 5', 'a == b, c', 'a, b', 'Note: short', 'x => a, b', 'time: 10-3', 'a != b, c', '= a, b']) assert.deepEqual(blank(s), { name: s, kind: 'text', hint: '' }, s);
  assert.deepEqual(blank('n: number | how many, a = b'), { name: 'n', kind: 'number', hint: 'how many, a = b' });
});

test('several choices are joined, also when the choices are given elsewhere', () => {
  const text = 'About {{t}}. Again {{t = a, b, c: several}}.';
  assert.equal(PV.extractBlanks(text)[0].kind, 'several');
  assert.equal(PV.fillVariables(text, { t: 'a\nb\nc' }), 'About a, b and c. Again a, b and c.');
  assert.equal(PV.fillVariables(text, { t: 'a\nb' }), 'About a and b. Again a and b.');
  assert.equal(PV.fillVariables(text, { t: 'b' }), 'About b. Again b.');
});

test('highlights have colors, and are copied without them', () => {
  const text = 'a ==b== ==green:c d== ==pink: x== ==Note:y==';
  assert.deepEqual(W.highlights(text).map((h) => h.color), ['yellow', 'green', 'yellow', 'yellow']);
  assert.equal(PV.plainText(text), 'a b c d pink: x Note:y');
  assert.deepEqual(PV.splitHighlights('==blue:x== y'), [{ text: 'x', marked: true, color: 'blue' }, { text: ' y', marked: false }]);
});

test('pages', () => {
  const p = PV.newPrompt({ title: '', content: 'one\n# h' });
  PV.setPages(p, [{ name: 'Short', text: 'one' }, { name: 'a === b\n', text: '' }, { name: 'Long', text: '\ntwo\n' }]);
  assert.equal(p.content, '=== Short ===\none\n=== a b ===\n\n=== Long ===\n\ntwo\n');
  assert.deepEqual(PV.pageList(p), [{ name: 'Short', text: 'one' }, { name: 'a b', text: '' }, { name: 'Long', text: '\ntwo\n' }]);
  assert.equal(PV.displayTitle(p), 'one');
  assert.equal(PV.pageText(p, 9), '\ntwo\n');
  assert.equal(PV.allPages(p), '## Short\n\none\n\n## a b\n\n\n\n## Long\n\ntwo');
  assert.equal(PV.normalizePrompt(JSON.parse(JSON.stringify(p))).paged, true);
  PV.setPages(p, [{ name: 'Short', text: 'one' }]);
  assert.equal(p.content, 'one');
  assert.equal(p.paged, undefined);
});

test('lines with === in a prompt without pages are just text', () => {
  const p = PV.newPrompt({ content: '=== INPUT ===\nx\n=== OUTPUT ===\ny' });
  assert.deepEqual(PV.pagesOf(p), []);
  assert.equal(PV.pageText(p), p.content);
  assert.equal(PV.normalizePrompt({ content: 'x', paged: true }).paged, undefined);
});

test('every set of pages comes back the same', () => {
  const texts = ['', '\n', 'a', 'a\n', '\na\n\nb', '```\ncode', '%% x'];
  for (const a of texts) for (const b of texts) for (const c of texts) {
    const list = [a, b, c].map((text, i) => ({ name: `P${i}`, text }));
    const p = {};
    PV.setPages(p, list);
    assert.deepEqual(PV.pageList(p), list);
  }
});

test('parts with a role', () => {
  const text = 'You are nice.\n\nContext: a shop\nwith tea\n\n# Example\nlike so\n## More\nstill\n# Other\nx\n<instructions>\ndo\n# it\n</instructions>\nend\nContext is king\n**Rules:** none';
  assert.deepEqual(W.roles(text).map((r) => [r.role, text.slice(r.from, r.to)]), [
    ['context', 'Context: a shop\nwith tea'],
    ['example', '# Example\nlike so\n## More\nstill'],
    ['instructions', '<instructions>\ndo\n# it\n</instructions>'],
    ['instructions', '**Rules:** none']
  ]);
});

test('paragraphs move, and what is between them stays', () => {
  const text = 'a\na2\n\n\nb\n\n```\nc\n\nd\n```';
  assert.equal(W.paragraphs(text).length, 3);
  const go = (i, to) => {
    const r = W.moveParagraph(text, i, to);
    return [text.slice(0, r.from) + r.text + text.slice(r.to), r.at];
  };
  assert.deepEqual(go(0, 1), ['b\n\n\na\na2\n\n```\nc\n\nd\n```', 4]);
  assert.deepEqual(go(2, 0), ['```\nc\n\nd\n```\n\n\na\na2\n\nb', 0]);
  assert.equal(W.moveParagraph(text, 0, 3), null);
});

test('Tab goes through a table and adds a row at the end', () => {
  let text = `x\n${W.newTable(2, 1)}\ny`;
  assert.equal(text, 'x\n| Column 1 | Column 2 |\n| -------- | -------- |\n|          |          |\ny');
  let at = 4;
  const seen = [];
  for (let i = 0; i < 5; i++) {
    const r = W.nextCell(text, at);
    text = text.slice(0, r.from) + r.text + text.slice(r.to);
    seen.push(text.slice(...r.select));
    if (i === 1) {
      text = text.slice(0, r.select[0]) + 'a longer one' + text.slice(r.select[1]);
      at = r.select[0] + 12;
    } else at = r.select[0];
  }
  assert.deepEqual(seen, ['Column 2', '', '', '', '']);
  assert.equal(text.split('\n').length, 6);
  assert.equal(new Set(text.split('\n').slice(1, 5).map((l) => l.length)).size, 1);
  const back = W.nextCell(text, at, true);
  assert.ok(back.select[0] < at);
  assert.equal(W.nextCell('| a | b |', 3), null);
  assert.equal(W.nextCell('a | b', 1), null);
  assert.equal(W.nextCell('| a | b |\n|:--|--:|', 3).text, '| a   | b   |\n| :-- | --: |');
});

test('filler words go, and the sentence stays whole', () => {
  const out = (s) => Craft.takeOut(s, 'filler');
  assert.equal(out('This is very good, really.'), 'This is good.');
  assert.equal(out('Basically, write a text. Just do it.'), 'Write a text. Do it.');
  assert.equal(out('In order to win, run in order to rest'), 'To win, run to rest');
  for (const same of ["Don't just list them", 'Don’t simply agree', 'the very first', 'Use `just run` now', 'say {{very good}} %% very private %%', 'just as good', 'adjust it']) assert.equal(out(same), same);
});

test('repeated words', () => {
  assert.equal(Craft.takeOut('Write the the text. Text text', 'twice'), 'Write the text. Text');
  assert.equal(Craft.takeOut('I had had that that. New York', 'twice'), 'I had had that that. New York');
  assert.deepEqual(Craft.often('clear '.repeat(6) + 'and so on for a bit').map((o) => o.word), ['clear']);
});

test('vague words come with a question', () => {
  const w = Craft.weak('Write something good.');
  assert.deepEqual(w.map((x) => x.word), ['something', 'good']);
  assert.ok(w.every((x) => x.kind === 'vague' && x.ask));
});

test('what a strong prompt has', () => {
  const there = (s) => Craft.strong(s).filter((p) => p.there).map((p) => p.id);
  assert.deepEqual(there('Hello'), []);
  assert.deepEqual(there('You are a chef. Write a recipe for my mother as a list, for example soup.'), ['role', 'task', 'context', 'format', 'example']);
  Craft.strong('').forEach((p) => assert.ok(Craft.strong(p.line).find((x) => x.id === p.id).there, p.id));
});

test('tag ideas come from tags in use and from the text', () => {
  const p = PV.newPrompt({ content: 'Review this code. Reviews of recipes, recipes and more recipes are nice.', tags: ['code'] });
  const lib = PV.normalizeLibrary({ prompts: [p, PV.newPrompt({ content: 'x', tags: ['review', 'code', 'art'] })] });
  assert.deepEqual(Craft.tagIdeas(lib, p), ['review', 'recipes']);
});

test('formatted text keeps headings and lists, and nothing can sneak in', () => {
  assert.equal(Craft.toHtml('# A\nb **c**\nd\n\n- x\n  - y\n- [x] z\n\n1. q'), '<h1>A</h1><p>b <strong>c</strong><br>d</p><ul><li>x<ul><li>y</li></ul></li><li>☑ z</li></ul><ol><li>q</li></ol>');
  assert.equal(Craft.toHtml('| a | b |\n|---|---|\n| 1 | 2 |'), '<table border="1"><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
  assert.equal(Craft.toHtml('<img onerror=x> [a](javascript:x) `<b>`'), '<p>&lt;img onerror=x&gt; [a](javascript:x) <code>&lt;b&gt;</code></p>');
  assert.equal(Craft.toHtml('```js\na < b\n```'), '<pre><code>a &lt; b</code></pre>');
});

test('plain text has no signs', () => {
  assert.equal(Craft.toPlain('# A\n- **b** and `c`\n- [ ] d\n| a | b |\n|---|---|\n2 * 3 * 4, snake_case_name'), 'A\n• b and c\n☐ d\na\tb\n2 * 3 * 4, snake_case_name');
});

test('named versions, the chatbot, the goal and the pages survive saving', () => {
  const p = PV.normalizePrompt({ content: 'x', bot: ' Claude ', limit: { n: 50, by: 'tokens' }, saved: [{ id: 'a', name: '', at: 5, title: 't', text: 'old' }, { id: 'a', text: 'again' }, {}], apart: ['dev1', '../x'] });
  assert.equal(p.bot, 'Claude');
  assert.deepEqual(p.limit, { n: 50, by: 'tokens' });
  assert.deepEqual(p.saved, [{ id: 'a', name: 'Version', at: 5, title: 't', text: 'old' }]);
  assert.deepEqual(p.apart, ['dev1']);
  assert.ok(Craft.tooLong('word '.repeat(51), { n: 50, by: 'words' }));
});

test('deleted things stay as long as you choose', () => {
  const day = 86400000;
  const lib = (keepDeleted) => PV.normalizeLibrary({ prompts: [{ content: 'x', deletedAt: 1000 * day }], settings: { keepDeleted } });
  const left = (n, after) => {
    const l = lib(n);
    PV.purgeTrash(l, (1000 + after) * day);
    return l.prompts.length;
  };
  assert.deepEqual([left(7, 6), left(7, 8), left(90, 60), left(0, 5000), left(12, 31)], [1, 0, 1, 1, 0]);
  assert.equal(PV.daysLeftInTrash(lib(0).prompts[0], 1001 * day, lib(0)), null);
});
