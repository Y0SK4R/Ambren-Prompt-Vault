'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../src/shared/lib');
const Links = require('../src/shared/links');
const Theme = require('../src/shared/theme');

test('blanks can have a kind and a hint', () => {
  assert.deepEqual(PV.extractBlanks('{{ count : Number | how many? }} {{day:date}} {{emoji: yes/no}} {{code | paste it}} {{topic}}'), [
    { name: 'count', kind: 'number', hint: 'how many?' },
    { name: 'day', kind: 'date', hint: '' },
    { name: 'emoji', kind: 'yesno', hint: '' },
    { name: 'code', kind: 'text', hint: 'paste it' },
    { name: 'topic', kind: 'text', hint: '' }
  ]);
  // Names that were fine before 1.5 still mean the same.
  assert.deepEqual(PV.extractVariables('{{tone: formal or fun}} {{Note:}} {{a:b}}'), ['tone: formal or fun', 'Note:', 'a:b']);
});

test('a blank is asked once, and filled everywhere', () => {
  const text = '{{n}} and {{n: number | a hint}}, {{other: date}}';
  assert.deepEqual(PV.extractBlanks(text)[0], { name: 'n', kind: 'number', hint: 'a hint' });
  assert.equal(PV.fillVariables(text, { n: '3' }), '3 and 3, {{other: date}}');
  const day = PV.fillVariables('On {{day}}. {{day: date}}', { day: '2026-12-31' });
  assert.match(day, /31/);
  assert.match(day, /2026/);
  assert.doesNotMatch(day, /12-31|\{\{/);
  assert.equal(PV.fillVariables('{{x}}', { x: '$& {{y}}' }), '$& {{y}}');
});

test('private comments are never copied', () => {
  assert.equal(PV.stripComments('One\n%% mine %%\nTwo'), 'One\nTwo');
  assert.equal(PV.stripComments('One %% mine %% two.'), 'One two.');
  assert.equal(PV.stripComments('%% mine %% One\n%% b %%  two'), 'One\ntwo');
  assert.equal(PV.displayTitle({ title: '', content: '%% a %%\nFor {{n: number | x}}' }), 'For {{n}}');
  assert.equal(PV.stripComments('One\n%% over\ntwo lines %%'), 'One');
  assert.equal(PV.stripComments('%% a %%\n%% b %%\nText\n'), 'Text\n');
  assert.deepEqual(PV.extractVariables('%% {{no}} %% {{yes}}'), ['yes']);
  assert.equal(PV.textStats('%% five words in this one %%').words, 0);
  assert.equal(PV.snippet({ title: 'T', content: '%% hidden %% shown {{n: number | how many}}' }), 'shown {{n}}');
});

test('code with percent signs is left alone', () => {
  for (const s of ['for %%i in (*.txt) do echo %%i', 'printf("100%% sure, 50%% not")', '%% unfinished', 'a %%b %% c'])
    assert.equal(PV.stripComments(s), s);
});

test('splitting keeps every character, so the highlights line up', () => {
  const s = 'a %% b %%{{c: number}}\n%% d\n%% {{e}}';
  assert.equal(PV.splitComments(s).map((p) => p.text).join(''), s);
  assert.equal(PV.splitBlanks(s).map((p) => p.text).join(''), s);
});

test('titles are suggested from the text', () => {
  const is = (text, title) => assert.equal(PV.suggestTitle(text), title);
  is('You are a senior {{language}} engineer reviewing a pull request.', 'Senior language engineer');
  is('Please write a short email to my landlord about the heating', 'Write a short email');
  is('%% test %%\n# Weekly report\n\nSummarize…', 'Weekly report');
  is('Act as my brainstorming partner.', 'Brainstorming partner');
  is('---\nname: pdf-tools\ndescription: x\n---\n', 'pdf-tools');
  is('Vertaal de tekst hieronder naar het Engels.', 'Vertaal de tekst hieronder naar het');
  is('', '');
  is('{{x}}\n---\n```', '');
});

test('lists of links are recognized', () => {
  assert.deepEqual(Links.pastedList('- [Lucide](https://lucide.dev)\n- https://react.dev.\n\nhttps://lucide.dev/'), ['https://lucide.dev/', 'https://react.dev/']);
  assert.deepEqual(Links.pastedList('Read this first.\nhttps://a.dev\nhttps://b.dev'), []);
  assert.deepEqual(Links.pastedList('https://a.dev'), []);
  assert.deepEqual(Links.findUrls('lucide.dev, react.dev', true), ['https://lucide.dev/', 'https://react.dev/']);
  assert.deepEqual(Links.findUrls('(see https://en.wikipedia.org/wiki/A_(b))'), ['https://en.wikipedia.org/wiki/A_(b)']);
  assert.deepEqual(Links.findUrls('hello there', true), []);
});

test('themes follow the clock', () => {
  const at = (h, m = 0) => new Date(2026, 5, 1, h, m);
  const s = { palette: 'forest', schedule: { on: true, day: 'ocean', night: 'lavender', dayAt: '07:00', nightAt: '19:30' } };
  assert.equal(Theme.activePalette(s, at(6, 59)), 'lavender');
  assert.equal(Theme.activePalette(s, at(7)), 'ocean');
  assert.equal(Theme.activePalette(s, at(19, 29)), 'ocean');
  assert.equal(Theme.activePalette(s, at(19, 30)), 'lavender');
  const night = { ...s, schedule: { ...s.schedule, dayAt: '20:00', nightAt: '05:00' } };
  assert.equal(Theme.activePalette(night, at(2)), 'ocean');
  assert.equal(Theme.activePalette(night, at(12)), 'lavender');
  assert.equal(Theme.activePalette({ ...s, schedule: { ...s.schedule, on: false } }, at(12)), 'forest');
});

test('new settings are repaired and given defaults', () => {
  const settings = (s) => PV.normalizeSettings(s);
  const d = settings({});
  assert.equal(d.dock, 'bottom');
  assert.equal(d.clickSounds, false);
  assert.deepEqual([d.clickFeel, d.keyFeel, d.typeSounds, d.voiceLanguage], ['soft', 'tight', false, 'auto']);
  assert.equal(d.schedule.on, false);
  assert.equal(d.milestones, null);
  const bad = settings({ dock: 'top', schedule: { on: true, day: 'nope', dayAt: '25:00' }, milestones: { items: -4 } });
  assert.equal(bad.dock, 'bottom');
  const odd = settings({ clickFeel: 'loud', keyFeel: 'soft', typeSounds: 'yes', voiceLanguage: 'constructor' });
  assert.deepEqual([odd.clickFeel, odd.keyFeel, odd.typeSounds, odd.voiceLanguage], ['soft', 'tight', false, 'auto']);
  assert.equal(settings({ voiceLanguage: 'nl' }).voiceLanguage, 'nl');
  assert.deepEqual(bad.schedule, { ...Theme.DEFAULT_SCHEDULE, on: true });
  assert.deepEqual(bad.milestones, { items: 0, copies: 0 });
  assert.deepEqual(settings(JSON.parse(JSON.stringify(d))), d);
});

test('the looks, sounds and voice settings of 1.7 are repaired', () => {
  const d = PV.normalizeSettings({});
  assert.deepEqual([d.voiceCommands, d.microphone, d.round, d.glass, d.magnify, d.seasonal, d.ownClick, d.quiet.on], [true, null, 100, 50, true, true, null, false]);
  const odd = PV.normalizeSettings({ round: 900, glass: 'x', quiet: { on: true, from: '9' }, microphone: { name: 'no id' }, clickFeel: 'own', ownClick: { sound: '<b>' }, keyFeel: 'toString' });
  assert.deepEqual([odd.round, odd.glass, odd.quiet, odd.microphone, odd.clickFeel, odd.ownClick, odd.keyFeel], [150, 50, { on: true, from: '22:00', to: '07:00' }, null, 'soft', null, 'tight']);
  const own = PV.normalizeSettings({ clickFeel: 'own', ownClick: { name: 'pop', sound: 'AAAA' }, keyFeel: 'creamy', round: 0 });
  assert.deepEqual([own.clickFeel, own.ownClick, own.keyFeel, own.round], ['own', { name: 'pop', sound: 'AAAA' }, 'creamy', 0]);
});

test('quiet hours go past midnight, and seasons have their month', () => {
  const at = (time, month = 0) => new Date(`2026-${String(month + 1).padStart(2, '0')}-10T${time}:00`);
  const night = { on: true, from: '22:00', to: '07:00' };
  assert.deepEqual(['21:59', '22:00', '03:00', '07:00'].map((t) => Theme.isQuiet(night, at(t))), [false, true, true, false]);
  assert.equal(Theme.isQuiet({ ...night, on: false }, at('23:00')), false);
  assert.equal(Theme.isQuiet({ on: true, from: '13:00', to: '14:00' }, at('13:30')), true);
  assert.deepEqual([3, 6, 9, 11, 0].map((m) => Theme.season(at('12:00', m))), ['blossom', 'fireflies', 'leaves', 'snow', null]);
});

test('the glass goes from solid to nearly clear', () => {
  const a = (glass, dark) => Number(Theme.colors({ palette: 'classic', glass }, dark).glass.match(/([\d.]+)\)$/)[1]);
  assert.deepEqual([a(0, false), a(50, false), a(100, false), a(undefined, true)], [1, 0.62, 0.35, 0.6]);
});

test('milestones count what you kept and what you copied', () => {
  const lib = PV.normalizeLibrary({ prompts: Array.from({ length: 60 }, (_, i) => ({ title: 'p' + i, useCount: 2, deletedAt: i < 5 ? 1 : null })) });
  assert.deepEqual(PV.reachedMilestones(lib), { items: 50, copies: 100 });
});
