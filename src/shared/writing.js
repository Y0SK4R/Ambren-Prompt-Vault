/*
 * What you can write in a prompt besides plain text: ==highlights==, sections under # headings that
 * fold away, and checklists. Everything stays ordinary text; these functions find it and change it.
 */
if (typeof module === 'object' && module.exports) require('./tongue');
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

  // ==yellow words==, or another color: ==green:words==.
  const COLORS = ['yellow', 'green', 'blue', 'pink'];
  const COLOR = /^==(green|blue|pink):(?=[^\s=])/;

  /** [{ from, to, lead, color }] of every ==highlight==, signs included. The words start `lead` after `from`. */
  function highlights(text, comments) {
    if (!text.includes('==')) return [];
    return [...mask(text, comments).matchAll(HIGHLIGHT)].map((m) => {
      const c = COLOR.exec(m[0]);
      return { from: m.index, to: m.index + m[0].length, lead: c ? c[0].length : 2, color: c ? c[1] : 'yellow' };
    });
  }

  /** The text without the == signs. */
  function stripHighlights(text) {
    let out = '';
    let last = 0;
    for (const { from, to, lead } of highlights(text)) {
      out += text.slice(last, from) + text.slice(from + lead, to - 2);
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

  /* ---------- pages ----------
   * A prompt with pages starts with a line such as "=== Short ===", and each page has one. Only a prompt
   * that is marked as having pages is read this way, because others use such lines for something else.
   */

  const PAGE = /^=== (?=\S)(.*?\S) ===[ \t]*$/gm;
  const pageName = (name) => String(name || '').replace(/[\s=]+/g, ' ').trim().slice(0, 40).trim() || tr('Page');

  /** [{ name, from, start, end }]: the line with the name is at `from`, the page's text from `start` to `end`. */
  function pages(text) {
    const all = [...text.matchAll(PAGE)];
    if (!all.length || all[0].index !== 0) return [];
    return all.map((m, i) => ({
      name: m[1],
      from: m.index,
      start: Math.min(text.length, m.index + m[0].length + 1),
      end: i + 1 < all.length ? Math.max(all[i + 1].index - 1, Math.min(text.length, m.index + m[0].length + 1)) : text.length
    }));
  }

  const joinPages = (list) => list.map((p) => `=== ${pageName(p.name)} ===\n${p.text}`).join('\n');

  /* ---------- parts with a role ---------- */

  const ROLES = {
    instructions: 'instructions?|tasks?|rules?|goals?|steps|role|constraints?|requirements?|instrucci[oó]n(?:es)?|tareas?|reglas?|objetivos?|pasos|rol|requisitos?',
    context: 'context|background|audience|input|about(?: me| us)?|contexto|antecedentes|público|sobre (?:mí|nosotros)',
    example: 'examples?|sample|example (?:input|output)|ejemplos?'
  };
  const roleOf = (word) => Object.keys(ROLES).find((r) => new RegExp(`^(?:${ROLES[r]})$`, 'i').test(word));
  const NAMES = Object.values(ROLES).join('|');
  const LABEL = new RegExp(`^(#{1,6} +)?\\*{0,2}(${NAMES})(?: \\d+)?\\*{0,2} *(:?)\\*{0,2}(.*)$`, 'i');
  const TAG = new RegExp(`^<(/?)(${NAMES.replace(/ /g, '[ _-]')})>`, 'i');

  /** [{ role, from, to }]: what's under a heading or a line such as "Context:", or inside <context> tags. */
  function roles(text, comments) {
    const parts = [];
    let open = null;
    let from = 0;
    const close = (to) => {
      if (open) parts.push({ role: open.role, from: open.from, to: open.from + text.slice(open.from, to).trimEnd().length });
      open = null;
    };
    for (const line of mask(text, comments).split('\n')) {
      const t = TAG.exec(line);
      const m = t ? null : LABEL.exec(line);
      const h = /^(#{1,6}) +\S/.exec(line);
      if (t && t[1] && open && open.tag) close(from + line.length);
      else if (open && open.tag) {
        // Everything up to the closing tag belongs to it.
      } else if (t && !t[1]) {
        close(from);
        open = { role: roleOf(t[2].replace(/[_-]/g, ' ')), from, tag: true };
        if (line.includes(`</${t[2]}>`)) close(from + line.length);
      } else if (m && (m[1] ? !m[4].trim() : m[3])) {
        close(from);
        open = { role: roleOf(m[2]), from, level: m[1] ? m[1].trim().length : 0 };
      } else if (h && open && (!open.level || h[1].length <= open.level)) close(from);
      from += line.length + 1;
    }
    close(text.length);
    return parts;
  }

  /* ---------- paragraphs ---------- */

  /** [{ from, to }] of the lines that belong together. Code between ``` stays whole. */
  function paragraphs(text) {
    const list = [];
    let now = null;
    let fence = '';
    let from = 0;
    for (const line of text.split('\n')) {
      const f = /^\s{0,3}(```|~~~)/.exec(line);
      if (!line.trim() && !fence) now = null;
      else {
        if (!now) list.push((now = { from, to: 0 }));
        now.to = from + line.length;
      }
      if (f) fence = fence === f[1] ? '' : fence || f[1];
      from += line.length + 1;
    }
    return list;
  }

  /** Moves a paragraph to another place in the row: what to replace, or null. What's between them stays. */
  function moveParagraph(text, i, to) {
    const all = paragraphs(text);
    if (!all[i] || !all[to] || i === to) return null;
    const [first, last] = [Math.min(i, to), Math.max(i, to)];
    const words = all.map((p) => text.slice(p.from, p.to));
    words.splice(to, 0, words.splice(i, 1)[0]);
    let out = '';
    let at = 0;
    for (let k = first; k <= last; k++) {
      if (k === to) at = all[first].from + out.length;
      out += words[k];
      if (k < last) out += text.slice(all[k].to, all[k + 1].from);
    }
    return { from: all[first].from, to: all[last].to, text: out, at };
  }

  /* ---------- tables ---------- */

  const cells = (line) => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
  const isRule = (line) => isRow(line) && cells(line).every((c) => /^:?-+:?$/.test(c));
  const wide = (s) => [...s].length;

  /** Writes rows as a table with its columns in line. The first row is the head. */
  function writeTable(rows, rule) {
    const count = Math.max(...rows.map((r) => r.length));
    const sides = Array.from({ length: count }, (_, i) => (rule && rule[i]) || '---');
    const widths = sides.map((_, i) => Math.max(3, ...rows.map((r) => wide(r[i] || ''))));
    const row = (r) => `| ${widths.map((w, i) => (r[i] || '') + ' '.repeat(w - wide(r[i] || ''))).join(' | ')} |`;
    const line = sides.map((s, i) => (s[0] === ':' ? ':' : '-') + '-'.repeat(widths[i] - 2) + (s.endsWith(':') ? ':' : '-'));
    return [row(rows[0]), `| ${line.join(' | ')} |`, ...rows.slice(1).map(row)].join('\n');
  }

  const newTable = (columns, rows) => writeTable([Array.from({ length: columns }, (_, i) => tr`Column ${i + 1}`), ...Array.from({ length: rows }, () => Array(columns).fill(''))]);

  /**
   * Tab in a table: what to replace, with the next cell selected. The columns are put in line on the way,
   * and after the last cell comes a new row. Null when `at` isn't in a table.
   */
  function nextCell(text, at, back) {
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const lineAt = (from) => text.slice(from, (text.indexOf('\n', from) + 1 || text.length + 1) - 1);
    if (!isRow(lineAt(start))) return null;
    let from = start;
    while (from > 0 && isRow(lineAt(text.lastIndexOf('\n', from - 2) + 1))) from = text.lastIndexOf('\n', from - 2) + 1;
    const lines = [];
    let to = from;
    for (let f = from; f <= text.length && isRow(lineAt(f)); f = to + 1) {
      lines.push(lineAt(f));
      to = f + lineAt(f).length;
      if (to >= text.length) break;
    }
    if (lines.length < 2 || !isRule(lines[1])) return null;
    const rows = lines.filter((_, i) => i !== 1).map(cells);
    const count = Math.max(...rows.map((r) => r.length));
    let y = text.slice(from, start).split('\n').length - 1;
    const before = text.slice(start, at);
    let x = Math.min(count - 1, Math.max(0, (before.match(/(?<!\\)\|/g) || []).length - 1));
    if (y === 1) [y, x] = back ? [1, 0] : [0, count - 1]; // on the line under the head
    else if (y > 1) y--;
    x += back ? -1 : 1;
    if (x < 0) [x, y] = [count - 1, y - 1];
    else if (x >= count) [x, y] = [0, y + 1];
    if (y < 0) [x, y] = [0, 0];
    if (y >= rows.length) rows.push(Array(count).fill(''));
    const out = writeTable(rows, cells(lines[1]));
    const all = out.split('\n');
    const line = y ? y + 1 : 0;
    let a = from + all.slice(0, line).join('\n').length + (line ? 1 : 0) + 2;
    const widths = cells(lines[1]).length && all[line].slice(2, -2).split(/ (?<!\\)\| /);
    for (let i = 0; i < x; i++) a += widths[i].length + 3;
    return { from, to, text: out, select: [a, a + (rows[y][x] || '').length] };
  }

  /** What turns one text into the other: from where, how much goes, and what comes instead. */
  function difference(a, b) {
    const most = Math.min(a.length, b.length);
    let from = 0;
    while (from < most && a[from] === b[from]) from++;
    let end = 0;
    while (end < most - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    return [from, a.length - end - from, b.slice(from, b.length - end)];
  }

  return { difference, COLORS, pages, joinPages, pageName, roles, paragraphs, moveParagraph, newTable, nextCell, cells, isRow, isRule, mask, highlights, stripHighlights, outline, fold, unfold, hide, idOf, FOLD, CHECK, MOST_FOLDS };
});
