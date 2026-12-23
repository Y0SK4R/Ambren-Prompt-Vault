/*
 * What was said, made useful: spoken commands ("new line"), finding a title by its sound, and
 * cutting long recordings at quiet moments.
 * Loaded as a plain <script> in the renderer (exposes window.PVSpeech) and via require() in Node.
 */
(function (root, speech) {
  if (typeof module === 'object' && module.exports) module.exports = speech;
  else root.PVSpeech = speech;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  /*
   * sure: phrases that are hardly ever meant literally.
   * unsure: ordinary words too ("a good point"), so they only count with a pause on both sides,
   * which the speech model writes as punctuation.
   * not: when one of these comes right before it, the words are meant literally ("add a new line").
   */
  const COMMANDS = {
    en: {
      sure: { 'new line': '\n', newline: '\n', 'next line': '\n', 'new paragraph': '\n\n', 'bullet point': '\n- ', 'full stop': '.', comma: ',', 'question mark': '?', 'exclamation mark': '!', 'exclamation point': '!', semicolon: ';' },
      unsure: { period: '.', colon: ':' },
      not: ['a', 'an', 'the', 'this', 'that', 'each', 'every', 'no', 'any', 'one', 'my', 'your', 'first', 'last']
    },
    nl: {
      sure: { 'nieuwe regel': '\n', 'volgende regel': '\n', 'nieuwe alinea': '\n\n', opsommingsteken: '\n- ', komma: ',', vraagteken: '?', uitroepteken: '!', 'dubbele punt': ':', puntkomma: ';' },
      unsure: { punt: '.' },
      not: ['een', 'de', 'het', 'deze', 'dit', 'die', 'dat', 'elke', 'geen', 'mijn', 'je', 'jouw', 'eerste', 'laatste']
    },
    de: {
      sure: { 'neue zeile': '\n', 'nächste zeile': '\n', 'neuer absatz': '\n\n', aufzählungszeichen: '\n- ', komma: ',', fragezeichen: '?', ausrufezeichen: '!', doppelpunkt: ':', semikolon: ';', strichpunkt: ';' },
      unsure: { punkt: '.' },
      not: ['ein', 'eine', 'einen', 'einer', 'der', 'die', 'das', 'den', 'dem', 'diese', 'dieser', 'jede', 'jeder', 'kein', 'keine', 'mein', 'erste', 'letzte']
    },
    fr: {
      sure: { 'nouvelle ligne': '\n', 'à la ligne': '\n', 'nouveau paragraphe': '\n\n', virgule: ',', "point d'interrogation": '?', "point d'exclamation": '!', 'point virgule': ';', 'point-virgule': ';' },
      unsure: { point: '.', 'deux points': ':', 'deux-points': ':' },
      not: ['un', 'une', 'le', 'la', 'ce', 'cette', 'chaque', 'aucun', 'aucune', 'mon', 'ma', 'première', 'dernière', 'va', 'aller']
    },
    es: {
      sure: { 'nueva línea': '\n', 'nueva linea': '\n', 'nuevo párrafo': '\n\n', 'signo de interrogación': '?', 'signo de exclamación': '!', 'punto y coma': ';' },
      unsure: { punto: '.', coma: ',', 'dos puntos': ':' },
      not: ['un', 'una', 'el', 'la', 'este', 'esta', 'cada', 'ningún', 'ninguna', 'mi', 'primera', 'última']
    }
  };
  // "the new line of products": what follows shows that it isn't a command.
  const LITERAL_AFTER = /^\s+(of|van|von|de|del|in|to)(?!\p{L})/iu;
  const CAPITAL = '\u0001'; // the next letter becomes a capital

  const plain = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s]+').replace(/'/g, "['’]");

  const patterns = {};
  function pattern(language) {
    if (!patterns[language]) {
      const { sure, unsure } = COMMANDS[language];
      const words = Object.keys(sure).concat(Object.keys(unsure)).sort((a, b) => b.length - a.length).map(escape);
      patterns[language] = new RegExp(`(^|[\\s,.;:!?…]+)(${words.join('|')})([,.;:!?…]*)(?=\\s|$)`, 'giu');
    }
    return patterns[language];
  }

  /** Turns spoken commands in the text into what they mean. `language` is a code such as "en". */
  function applyCommands(text, language) {
    const known = COMMANDS[language];
    if (!known) return text;
    const done = text.replace(pattern(language), (all, before, words, after, at) => {
      const key = plain(words);
      const mark = known.sure[key] || known.unsure[key];
      const rest = text.slice(at + all.length);
      const paused = /[^\s]/.test(before) || at === 0;
      if (!known.sure[key] && !(paused && (after || !rest.trim()))) return all;
      const last = (text.slice(0, at).match(/[\p{L}']+$/u) || [''])[0].toLowerCase();
      if (!/[^\s]/.test(before) && known.not.includes(last)) return all;
      if (!after && LITERAL_AFTER.test(rest)) return all;
      if (mark[0] !== '\n') return mark + (/[.?!]/.test(mark) ? CAPITAL : '');
      // The model ends a sentence at a pause; keep that, but not a comma.
      return (before.match(/[.!?:]/) || [''])[0] + mark + CAPITAL;
    });
    return done
      .replace(/\u0001(\s*)(\p{Ll})/gu, (_, space, letter) => space + letter.toUpperCase())
      .replace(/\u0001/g, '')
      .replace(/ +\n/g, '\n')
      .replace(/\n +/g, '\n')
      .replace(/\n- +/g, '\n- ');
  }

  /* ---------- things to do ---------- */

  const ORDERS = {
    en: { copy: 'copy that', new: 'new prompt' },
    nl: { copy: 'kopieer (?:dat|dit)', new: 'nieuwe prompt' },
    de: { copy: 'kopiere? das', new: 'neuer prompt' },
    fr: { copy: 'copie[rz]? (?:ça|cela)', new: 'nouveau prompt' },
    es: { copy: 'copia (?:eso|esto)', new: 'nuev[oa] prompt' }
  };

  /**
   * "New prompt. Write a poem. Copy that." asks for a new prompt with "Write a poem." in it, and to copy
   * it. Only counts at the very start and the very end, with a pause. Gives { new, copy, text }.
   */
  function orders(said, language) {
    const known = ORDERS[language];
    let text = said.trim();
    if (!known) return { new: false, copy: false, text };
    const start = text.replace(new RegExp(`^${known.new}(?:[.,;:!?…]+\\s*|$)`, 'iu'), '');
    const asked = start !== text;
    text = start;
    const end = text.replace(new RegExp(`(^|[.,;:!?…])\\s*${known.copy}[.,!?…]*$`, 'iu'), (_, mark) => (/[,;:]/.test(mark) ? '' : mark));
    return { new: asked, copy: end !== text, text: end };
  }

  /* ---------- finding by name ---------- */

  const letters = (s) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}#]+/gu, ' ').trim();
  const POLITE = /^(please )?(find|search for|search|look for|show me|show|open|zoek naar|zoek|vind|laat zien|suche nach|suche|finde|zeig|cherche|trouve|ouvre|busca|abre) +((me|my|the|mijn|de|het|mein|meine|den|die|das|mon|ma|le|la|mi|el) +)?/;

  /** "Find my code reviewer." becomes "code reviewer". */
  function searchWords(said) {
    const s = letters(said);
    return s.replace(POLITE, '') || s;
  }

  function likeness(a, b) {
    if (a === b) return 1;
    const pairs = (s) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2));
    const x = pairs(a);
    const y = pairs(b);
    if (!x.length || !y.length) return 0;
    const left = y.slice();
    const same = x.filter((p) => left.includes(p) && left.splice(left.indexOf(p), 1)).length;
    return (2 * same) / (x.length + y.length);
  }

  /** The title that sounds most like what was said, or null when none comes close. */
  function closestTitle(said, titles) {
    const want = letters(said);
    if (!want) return null;
    const words = want.split(' ');
    let best = null;
    let top = 0.5;
    titles.forEach((title) => {
      const t = letters(title);
      if (!t) return;
      const parts = t.split(' ');
      const perWord = words.reduce((n, w) => n + Math.max(...parts.map((p) => likeness(w, p))), 0) / words.length;
      const score = Math.max(likeness(want.replace(/ /g, ''), t.replace(/ /g, '')), perWord * 0.95);
      if (score > top) {
        top = score;
        best = title;
      }
    });
    return best;
  }

  /* ---------- long recordings ---------- */

  /** The quietest moment between `from` and `to` seconds, as a position in the samples. */
  function quietest(samples, rate, from, to) {
    const step = Math.round(rate / 10);
    let cut = rate * to;
    let quiet = Infinity;
    for (let at = rate * from; at + step <= rate * to; at += step) {
      let sum = 0;
      for (let i = at; i < at + step; i++) sum += Math.abs(samples[i]);
      if (sum < quiet) {
        quiet = sum;
        cut = at + (step >> 1);
      }
    }
    return cut;
  }

  /** Cuts samples into parts of at most 28 seconds, each time at the quietest moment nearby. */
  function split(samples, rate) {
    const parts = [];
    let from = 0;
    while (samples.length - from > rate * 28) {
      const cut = from + quietest(samples.subarray(from), rate, 18, 28);
      parts.push(samples.subarray(from, cut));
      from = cut;
    }
    parts.push(samples.subarray(from));
    return parts;
  }

  return { applyCommands, orders, quietest, searchWords, closestTitle, split };
})());
