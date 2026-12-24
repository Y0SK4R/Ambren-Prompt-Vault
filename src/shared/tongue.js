/*
 * The language of the app. tr('Copy') and tr`Moved to ${name}` give the text in the chosen language;
 * what's filled in is never translated, so your own words stay as they are. English is what's in the
 * code, es.js has the Spanish. The choice is read before anything is drawn, so another language needs
 * a reload: see setLanguage in app.js.
 */
(function (root) {
  'use strict';

  const page = typeof document !== 'undefined';
  const NAMES = { en: 'English', es: 'Español' };
  let lang = 'en';
  try {
    if (page && NAMES[localStorage.getItem('language')]) lang = localStorage.getItem('language');
  } catch {
    // Without storage it's English.
  }
  const ATTRIBUTE = /\b(title|aria-label|placeholder)="([^"]*)"/g;
  const made = new WeakMap();

  /** Looks up a text whose gaps are \u0001n\u0001. In es.js they're {0}, {1}… in the order of the English. */
  function text(words, s) {
    const gaps = [];
    const key = s.trim().replace(/\u0001(\d+)\u0001/g, (gap) => `{${(gaps.includes(gap) ? gaps : (gaps.push(gap), gaps)).indexOf(gap)}}`);
    if (!Object.hasOwn(words, key)) return s;
    return s.replace(s.trim(), () => words[key].replace(/\{(\d+)\}/g, (all, n) => gaps[n] || all));
  }
  const html = (words, s) => s.replace(/<[^>]*>|[^<]+/g, (part) => (part[0] === '<' ? part.replace(ATTRIBUTE, (_, name, value) => `${name}="${text(words, value)}"`) : text(words, part)));

  /** `as` tells words apart that are the same in English: tr('Archive', 'do'). */
  function tr(s, ...rest) {
    const words = lang === 'en' ? null : tr.words || (tr.words = root.PVSpanish);
    if (typeof s === 'string') return words ? words[`${rest[0]}:${s}`] || text(words, s) : s;
    if (!words) return s.reduce((all, part, i) => all + rest[i - 1] + part);
    if (!made.has(s)) made.set(s, html(words, s.reduce((all, part, i) => `${all}\u0001${i - 1}\u0001${part}`)).split('\u0001'));
    return made.get(s).map((part, i) => (i % 2 ? rest[part] : part)).join('');
  }
  tr.lang = lang;
  tr.names = NAMES;
  /** For dates: how the device writes them, or how the language does when the device speaks another one. */
  tr.dates = !page || (navigator.language || '').startsWith(lang) ? [] : lang === 'en' ? 'en-GB' : lang;
  /** The English of a text that was looked up, for what's found by its English name. */
  tr.back = (s) => (lang === 'en' ? s : (tr.english || (tr.english = new Map(Object.entries(root.PVSpanish).map(([en, there]) => [there, en])))).get(s.trim()) || s);
  /** A text in every language, for what was made by the app before another language was chosen. */
  tr.all = (s) => {
    const english = tr.back(s);
    return [s, english, (root.PVSpanish || {})[english]];
  };
  /** Only for tests. */
  tr.use = (l, words) => ((lang = l), (tr.words = words));

  root.tr = tr;
  if (typeof module === 'object' && module.exports) module.exports = tr;
  if (page) root.addEventListener('storage', (e) => e.key === 'language' && location.reload()); // the small windows follow
  if (page && lang !== 'en') {
    document.documentElement.lang = lang;
    // What's already in the page itself; nothing of yours is in it yet.
    document.body.querySelectorAll('*').forEach((el) => {
      for (const name of ['title', 'aria-label', 'placeholder']) if (el.hasAttribute(name)) el.setAttribute(name, tr(el.getAttribute(name)));
      if (el.tagName !== 'SCRIPT') el.childNodes.forEach((n) => n.nodeType === 3 && n.data.trim() && (n.data = tr(n.data)));
    });
  }
})(typeof self !== 'undefined' ? self : globalThis);
