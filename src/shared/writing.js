/*
 * What you can write in a prompt besides plain text: ==highlights==, sections under # headings that
 * fold away, and checklists. Everything stays ordinary text; these functions find it and change it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PVWriting = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HIGHLIGHT = /(?<![=\w!<>+\-*/])==(?=[^\s=])(?:[^\n]*?[^\s=])?==(?![=\w])/g;
  const HEADING = /^(#{1,6})[ \t]+\S/;
  const CHECK = /^([ \t]*)[-*+] \[([ xX])\](?= )/;
  // A folded section is shown as ⋯ with an invisible character that says which text belongs there.
  const FOLD = /⋯([\u{E0100}-\u{E01EF}])/gu;
  const MOST_FOLDS = 240;

  const blank = (s) => s.replace(/[^\n]/g, '\0');

  /** The text with code and private comments blanked out, so that nothing is found in there. Same length. */
  function mask(text, comments) {
    let s = text;
    if (comments && s.includes('%%')) s = s.replace(comments, blank);
    if (!s.includes('`') && !s.includes('~~~')) return s;
    let fence = '';
    return s
      .split('\n')
      .map((line) => {
        const m = /^\s{0,3}(```|~~~)/.exec(line);
        if (fence) {
          if (m && m[1] === fence) fence = '';
          return blank(line);
        }
        if (m) {
          fence = m[1];
          return blank(line);
        }
        return line.replace(/`[^`]+`/g, blank);
      })
      .join('\n');
  }

  /** [{ from, to }] of every ==highlight==, signs included. */
  function highlights(text, comments) {
    if (!text.includes('==')) return [];
    return [...mask(text, comments).matchAll(HIGHLIGHT)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  }

  /** The text without the == signs. */
  function stripHighlights(text) {
    let out = '';
    let last = 0;
    for (const { from, to } of highlights(text)) {
      out += text.slice(last, from) + text.slice(from + 2, to - 2);
      last = to;
    }
    return last ? out + text.slice(last) : text;
  }

  /**
   * headings: [{ index, level, from, lineEnd, end, folds }], where the section runs to `end`;
   * checks: [{ from, to, done, lineEnd }], where from..to is the "- [ ]".
   */
  function outline(text, comments) {
    const headings = [];
    const checks = [];
    if (!/^#|\[[ xX]\] /m.test(text)) return { headings, checks };
    let from = 0;
    for (const line of mask(text, comments).split('\n')) {
      const lineEnd = from + line.length;
      const h = HEADING.exec(line);
      const c = h ? null : CHECK.exec(line);
      if (h) {
        const level = h[1].length;
        headings.forEach((x) => {
          if (x.end == null && x.level >= level) x.end = from - 1;
        });
        headings.push({ index: headings.length, level, from, lineEnd, end: null });
      } else if (c) checks.push({ from: from + c[1].length, to: from + c[0].length, done: c[2] !== ' ', lineEnd });
      from = lineEnd + 1;
    }
    headings.forEach((h) => {
      if (h.end == null) h.end = text.length;
      h.folds = h.end > h.lineEnd && /\S/.test(text.slice(h.lineEnd, h.end));
    });
    return { headings, checks };
  }

  const mark = (id) => '⋯' + String.fromCodePoint(0xe0100 + id);
  const idOf = (sign) => sign.codePointAt(0) - 0xe0100;

  /** Keeps a hidden text and returns the sign that stands for it, or '' when there are too many. */
  function hide(body, bodies) {
    let id = bodies.indexOf(body);
    if (id < 0) {
      if (bodies.length >= MOST_FOLDS) return '';
      id = bodies.push(body) - 1;
    }
    return mark(id);
  }

  /** What to show of `text` when the headings with these indexes are folded. The hidden texts go into `bodies`. */
  function fold(text, folded, bodies, comments) {
    if (!folded || !folded.length) return text;
    const headings = outline(text, comments).headings.filter((h) => h.folds && folded.includes(h.index));
    const part = (from, to) => {
      let out = '';
      let at = from;
      for (const h of headings) {
        if (h.from < at || h.from >= to) continue; // elsewhere, or inside a section that's folded already
        const sign = hide(part(h.lineEnd + 1, h.end), bodies);
        if (!sign) continue;
        out += text.slice(at, h.lineEnd) + sign;
        at = h.end;
      }
      return out + text.slice(at, to);
    };
    return part(0, text.length);
  }

  /** The other way around: the whole text, and where the folded headings start in it. */
  function unfold(shown, bodies) {
    if (!shown.includes('⋯')) return { text: shown, at: [] };
    let text = '';
    const at = [];
    shown.split('\n').forEach((line, i) => {
      if (i) text += '\n';
      const ids = [];
      const from = text.length;
      text += line.replace(FOLD, (all, sign) => {
        if (bodies[idOf(sign)] === undefined) return all;
        ids.push(idOf(sign));
        return '';
      });
      for (const id of ids) {
        const inner = unfold(bodies[id], bodies);
        text += '\n';
        at.push(from, ...inner.at.map((x) => x + text.length));
        text += inner.text;
      }
    });
    return { text, at };
  }

  return { highlights, stripHighlights, outline, fold, unfold, hide, idOf, FOLD, CHECK, MOST_FOLDS };
});
