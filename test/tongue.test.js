const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const words = require('../src/shared/es');
const tr = require('../src/shared/tongue');

test('every Spanish text has the same gaps and tags as the English', () => {
  for (const [en, es] of Object.entries(words)) {
    const of = (s, what) => (s.match(what) || []).sort().join();
    assert.equal(of(es, /(?<!\{)\{\d+\}/g), of(en, /(?<!\{)\{\d+\}/g), en);
    assert.equal(of(es, /<\/?[a-z]+/g), of(en, /<\/?[a-z]+/g), en);
    assert.ok(es.trim(), en);
  }
});

test('what is filled in is never translated', () => {
  const name = 'Copy';
  const say = () => [tr('Copy'), tr`Moved to ${name}`, tr`<b title="Copy">${name}</b> <i>Copy</i>`, tr(' and ')];
  assert.deepEqual(say(), ['Copy', 'Moved to Copy', '<b title="Copy">Copy</b> <i>Copy</i>', ' and ']);
  tr.use('es', words);
  try {
    assert.deepEqual(say(), ['Copiar', 'Movido a Copy', '<b title="Copiar">Copy</b> <i>Copiar</i>', ' y ']);
    assert.equal(tr('Archive', 'do'), 'Archivar');
    assert.equal(tr('Not a text of the app'), 'Not a text of the app');
  } finally {
    tr.use('en');
  }
});

test('the ready-made roles and the check work in Spanish', () => {
  const code = `const w=require('./src/shared/es'),tr=require('./src/shared/tongue');tr.use('es',w);const C=require('./src/shared/craft');
    console.log(JSON.stringify([C.ROLES.map((r)=>r.name),C.weak('Escribe algo muy corto, no muy largo.').map((x)=>x.kind+' '+x.word),C.takeOut('Realmente es muy simple.','filler'),C.strong('Eres un editor. Escribe un texto en tres párrafos.').filter((x)=>x.there).map((x)=>x.id)]))`;
  const [roles, weak, out, parts] = JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }));
  assert.equal(roles[0], 'Editor con experiencia');
  assert.ok(roles.every((r) => r.length < 40), roles.join());
  assert.deepEqual(weak, ['vague algo', 'filler muy', 'vague corto', 'vague largo']);
  assert.equal(out, 'Es simple.');
  assert.deepEqual(parts, ['role', 'task', 'format']);
});

test('ready-made things are known again in another language', () => {
  const code = `require('./src/shared/es');require('./src/shared/tongue');const PV=require('./src/shared/lib'),S=require('./src/shared/starters'),G=require('./src/shared/gather');
    const lib=PV.createDefaultLibrary(1);lib.categories=[PV.normalizeCategory({name:'Trabajo'}),PV.normalizeCategory({name:'Escritura'}),PV.normalizeCategory({name:'Work stuff'})];
    S.apply(PV,lib,['work']);console.log(JSON.stringify([lib.categories.map((c)=>c.name),G.categoryFor('Escribe un artículo con un tono cálido',lib.categories).name,G.categoryFor('Write a warm blog article',lib.categories).name]))`;
  const out = JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }));
  assert.deepEqual(out, [['Trabajo', 'Escritura', 'Work stuff'], 'Escritura', 'Escritura']);
});

test('every text in tr() has a Spanish one', () => {
  const missing = [];
  for (const folder of ['renderer', 'shared'])
    for (const f of fs.readdirSync(path.join(__dirname, '../src', folder)).filter((x) => x.endsWith('.js') && x !== 'tongue.js')) {
      const code = fs.readFileSync(path.join(__dirname, '../src', folder, f), 'utf8');
      for (const [, s] of code.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) {
        const text = s.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1').trim();
        if (text && !Object.hasOwn(words, text)) missing.push(`${f}: ${text}`);
      }
    }
  assert.deepEqual(missing, []);
});
