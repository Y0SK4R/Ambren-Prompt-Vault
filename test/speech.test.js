'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { applyCommands, searchWords, closestTitle, split } = require('../src/shared/speech');

const check = (language, all) => all.forEach(([said, want]) => assert.equal(applyCommands(said, language), want, said));

test('spoken commands become what they mean', () => {
  check('en', [
    ['Write a poem. New line. Make it short.', 'Write a poem.\nMake it short.'],
    ['Write a poem, new line, make it short', 'Write a poem\nMake it short'],
    ['write a poem new line make it short', 'write a poem\nMake it short'],
    ['First part. New paragraph. Second part.', 'First part.\n\nSecond part.'],
    ['Things to buy: bullet point, milk, bullet point, eggs.', 'Things to buy:\n- Milk\n- Eggs.'],
    ['You are an expert full stop be brief', 'You are an expert. Be brief'],
    ['Red comma green comma and blue', 'Red, green, and blue'],
    ['Is it ready question mark', 'Is it ready?'],
    ['Is it ready? Question mark.', 'Is it ready?'],
    ['The end. Period.', 'The end.'],
    ['New line.', '\n']
  ]);
});

test('ordinary sentences are left alone', () => {
  const same = [
    'Add a new line after every heading.',
    'Start each paragraph on a new line.',
    'It was a long period of time.',
    'This is a good point, and the colon matters.',
    'We launched the new line of shoes.',
    'Put the comma in the right place.',
    'Remove every question mark.',
    'The newlines are commas.'
  ];
  check('en', same.map((s) => [s, s]));
  check('nl', ['Begin op een nieuwe regel.', 'Dat is een goed punt.', 'Hij staat op het punt om te gaan.'].map((s) => [s, s]));
  assert.equal(applyCommands('New line.', 'ja'), 'New line.');
  assert.equal(applyCommands('', 'en'), '');
});

test('commands work in other languages', () => {
  check('nl', [['Schrijf een gedicht. Nieuwe regel. Houd het kort.', 'Schrijf een gedicht.\nHoud het kort.'], ['Rood komma groen vraagteken', 'Rood, groen?'], ['Klaar, punt.', 'Klaar.']]);
  check('de', [['Schreib ein Gedicht. Neue Zeile. Kurz bitte.', 'Schreib ein Gedicht.\nKurz bitte.']]);
  check('fr', [['Écris un poème. Nouvelle ligne. Très court.', 'Écris un poème.\nTrès court.'], ['Tu viens point d’interrogation', 'Tu viens?']]);
  check('es', [['Escribe un poema. Nueva línea. Muy corto.', 'Escribe un poema.\nMuy corto.']]);
});

test('a title is found by how it sounds', () => {
  const titles = ['Code reviewer', 'Email polisher', 'Second brain organizer', 'Müller café'];
  assert.equal(searchWords('Find my code reviewer.'), 'code reviewer');
  assert.equal(searchWords('Zoek naar de mails'), 'mails');
  assert.equal(searchWords('Find'), 'find');
  assert.equal(searchWords('Show time'), 'time');
  assert.equal(closestTitle('coat reviewer', titles), 'Code reviewer');
  assert.equal(closestTitle('e-mail polish her', titles), 'Email polisher');
  assert.equal(closestTitle('muller cafe', titles), 'Müller café');
  assert.equal(closestTitle('bicycle', titles), null);
  assert.equal(closestTitle('', titles), null);
});

test('long recordings are cut at quiet moments, without losing any', () => {
  const rate = 1000;
  const sound = new Int16Array(rate * 70).fill(900);
  sound.fill(0, 24000, 24400);
  const parts = split(sound, rate);
  assert.ok(parts[0].length >= 24000 && parts[0].length <= 24400);
  assert.ok(parts.every((p) => p.length > 0 && p.length <= rate * 28));
  assert.equal(parts.reduce((n, p) => n + p.length, 0), sound.length);
  assert.equal(split(new Int16Array(10), rate).length, 1);
});
