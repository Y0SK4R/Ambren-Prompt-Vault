'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../src/shared/lib');
const G = require('../src/shared/gather');
const S = require('../src/shared/starters');

const lib = () => PV.normalizeLibrary({ categories: ['Writing', 'Coding', 'Images', 'Work'].map((name) => ({ id: name, name })), prompts: [] });
const get = (text, name = 'notes.txt', more) => G.gather([{ name, text, ...more }], lib());
const titles = (list) => list.map((p) => p.title);

test('one long prompt with headings stays one', () => {
  const r = get('# Role\nYou are a senior Python engineer.\n\n# Task\nReview the code for bugs.\n\n# Output format\nA list.', 'code-review.md');
  assert.equal(r.length, 1);
  assert.equal(r[0].title, 'Code review');
  assert.equal(r[0].categoryId, 'Coding');
  assert.match(r[0].content, /^# Role[\s\S]*A list\.$/);
});

test('a file with a heading above each prompt is taken apart', () => {
  const r = get('# My prompts\n\n## Email helper\nWrite an email to a client about [TOPIC].\n\n## Portrait\nCinematic photo of [insert person here], soft lighting\n\n## Fix bug\nDebug this function:\n```\n# not a heading\nlet a = [INSERT];\n```');
  assert.deepEqual(titles(r), ['Email helper', 'Portrait', 'Fix bug']);
  assert.deepEqual(r.map((p) => p.categoryId), ['Work', 'Images', 'Coding']);
  assert.match(r[0].content, /about \{\{topic\}\}\./);
  assert.match(r[1].content, /of \{\{person\}\},/);
  assert.match(r[2].content, /# not a heading\nlet a = \[INSERT\];/);
});

test('rules, numbers, lists and wide gaps separate prompts', () => {
  assert.deepEqual(titles(get('Blog title ideas\n\nWrite ten headlines for my blog about cooking.\n---\nExplain gravity to me in simple words, with an example.\n---\n\n---')), ['Blog title ideas', 'Explain gravity to me in simple']);
  assert.deepEqual(titles(get('Prompt 1: Summary\nSummarize this text.\n\n**Prompt 2: Translate**\nTranslate this into Dutch.')), ['Summary', 'Translate']);
  assert.equal(get('1. Write a poem about the sea in winter\n2. Explain how a car engine works to a child\n3) Give me ten ideas for a birthday party').length, 3);
  assert.equal(get('Write a story about a fox that learns to swim.\n\n\n\nAct as a travel guide for Rome and ask me what I like.\r\n\r\n\r\nMake a workout plan for three days a week.').length, 3);
});

test('ordinary paragraphs and lists stay together', () => {
  assert.equal(get('Write a story about a fox.\n\nIt should be funny.\n\nEnd with a surprise.').length, 1);
  assert.equal(get('Plan my week:\n- three goals a day\n- time for sport\n- nothing on Sunday').length, 1);
  assert.equal(get('# A\none two three\n# B\nfour five six', 'x.txt', { whole: true }).length, 1);
});

test('skills keep their front matter, which names them', () => {
  const text = '---\nname: pdf-helper\ndescription: Works with PDFs\ntags: [pdf, office]\n---\n\n# How to\nDo this.\n\n# Another\nAnd that.';
  const [r, ...more] = get(text, 'SKILL.md');
  assert.equal(more.length, 0);
  assert.deepEqual([r.title, r.tags, r.content], ['Pdf-helper', ['pdf', 'office'], text]);
});

test('a list of addresses becomes links', () => {
  const r = get('https://lucide.dev - icons\nMotion: https://motion.dev\nhttps://lucide.dev/', 'links.txt');
  assert.deepEqual(r.map((x) => [x.kind, x.url]), [['link', 'https://lucide.dev/'], ['link', 'https://motion.dev/']]);
});

test('what you have already is recognized, and empty files are skipped', () => {
  const l = lib();
  l.prompts.push(PV.newPrompt({ content: 'Write a  poem.\n' }));
  const r = G.gather([{ name: 'a.txt', text: '\uFEFFwrite a poem.' }, { name: 'b.txt', text: ' \n ' }, { name: 'c.txt', text: 'Write a song.' }, { name: 'd.txt', text: 'Write a song.' }], l);
  assert.deepEqual(r.map((p) => p.known), [true, false, true]);
});

test('text in brackets that is not a blank is left alone', () => {
  for (const s of ['[link](https://a.dev)', 'a[i]', '[x] done', '- [ ] todo', '[1]', '`[TOPIC]`', '[OK]', '<div>', '[see below]']) assert.equal(G.makeBlanks(s), s);
  assert.equal(G.makeBlanks('[YOUR NAME] and <PRODUCT_NAME> and [paste your text here]'), '{{name}} and {{product name}} and {{text}}');
});

test('ready-made categories take the place of the first ones, and are added once', () => {
  const l = PV.createDefaultLibrary(1000000);
  assert.equal(l.settings.welcomed, false);
  const first = new Set(l.prompts.map((p) => p.id));
  const added = S.apply(PV, l, ['school', 'images'], { instead: first });
  assert.equal(added.length, 4);
  assert.deepEqual(l.categories.map((c) => c.name), ['School', 'Images']);
  assert.equal(l.prompts[0].title, 'Welcome to Prompt Vault');
  assert.equal(l.prompts.length, 5);
  assert.equal(S.apply(PV, l, ['school', 'nope']).length, 0);
  l.prompts.find((p) => p.title === 'Quiz me').useCount = 1;
  S.apply(PV, l, ['work'], { instead: new Set(added) });
  assert.deepEqual([l.categories.map((c) => c.name), l.prompts.length], [['School', 'Work'], 4], 'what was used stays');
  Object.values(S.PACKS).forEach((p) => p.prompts.forEach(([, , text]) => assert.ok(text.length < 900)));
  assert.equal(PV.normalizeLibrary({ prompts: [] }).settings.welcomed, true, 'people who have the app are not welcomed again');
});
