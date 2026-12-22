/*
 * The text field of a prompt or note. It's an ordinary text field with two layers around it: a
 * mirror behind it that draws colors, and a margin above it with the arrows that fold sections
 * and the boxes of checklists. The field shows folded sections as "⋯"; the item keeps the whole text.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const W = window.PVWriting;
  const I = window.ICONS;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /**
   * item() is what's being edited, { content, folded }. onEdit(typed) is called after its text
   * changed, onFold() after only a section was folded or unfolded. `simple`: no blanks or comments.
   */
  function create(root, { item, simple, onEdit, onFold }) {
    const mirror = root.querySelector('.mirror');
    const field = root.querySelector('textarea');
    const margin = document.createElement('div');
    margin.className = 'margin';
    root.append(margin);
    const scroller = root.closest('.detail-scroll');
    let bodies = []; // the hidden texts of folded sections
    let mine = false; // a change made here, not typed
    let drawn = '';
    let drawnMargin = '';

    const showing = () => PV.outline(field.value);
    const foldAt = (h) => field.value.slice(h.from, h.lineEnd).match(W.FOLD);

    /** Shows the item's text again, after it changed somewhere else. */
    function load() {
      bodies = [];
      field.value = PV.foldText(item().content, item().folded, bodies);
      draw();
    }

    /** `preview` is HTML to show instead of the text, while blanks are being filled in. */
    function draw(preview) {
      root.classList.toggle('filling', preview != null);
      field.inert = preview != null;
      let html = preview;
      if (preview == null) {
        html = PV.editorParts(field.value, simple)
          .map(({ text, kinds }) => (kinds.length ? `<mark class="${kinds.map((k) => 'w-' + k).join(' ')}">${esc(text)}</mark>` : esc(text)))
          .join('');
      }
      html += '\u200b';
      if (html !== drawn) mirror.innerHTML = drawn = html;
      place();
    }

    /** Puts the arrows and boxes next to their lines. */
    function place() {
      let html = '';
      if (!root.classList.contains('filling')) {
        const { headings, checks } = showing();
        const at = (selector) => Array.from(mirror.querySelectorAll(selector));
        const heads = at('.w-head');
        headings.forEach((h, i) => {
          const folded = !!foldAt(h);
          if (!heads[i] || (!h.folds && !folded)) return;
          html += `<button class="fold${folded ? ' folded' : ''}" data-fold="${i}" style="top: ${heads[i].offsetTop}px" tabindex="-1" aria-expanded="${!folded}" title="${folded ? 'Show this section' : 'Fold this section'} (Ctrl+.)" aria-label="${folded ? 'Show section' : 'Fold section'}">${I.chevronDown}</button>`;
        });
        const boxes = at('.w-check');
        checks.forEach((c, i) => {
          const b = boxes[i];
          if (!b) return;
          html += `<button class="box" role="checkbox" data-check="${i}" aria-checked="${c.done}" aria-label="${esc(field.value.slice(c.to + 1, c.lineEnd)) || 'Item'}" style="top: ${b.offsetTop}px; left: ${b.offsetLeft}px; width: ${b.offsetWidth}px; height: ${b.offsetHeight}px" tabindex="-1"${field.readOnly ? ' disabled' : ''}>${I.check}</button>`;
        });
      }
      if (html !== drawnMargin) margin.innerHTML = drawnMargin = html;
    }

    /** Takes over what's in the field. */
    function read(typed) {
      const p = item();
      const { text, folded } = PV.unfoldText(field.value, bodies);
      const same = text === p.content;
      p.content = text;
      if (folded.length) p.folded = folded;
      else delete p.folded;
      draw();
      if (same) onFold();
      else onEdit(typed);
    }

    /** Replaces a part of the text, so that Ctrl+Z takes it back. The cursor stays with its words, or goes to `select`. */
    function replace(from, to, text, select) {
      let { selectionStart: a, selectionEnd: b } = field;
      const top = scroller ? scroller.scrollTop : 0;
      const moved = (x) => (x <= from ? x : x >= to ? x + text.length - (to - from) : from);
      [a, b] = select || [moved(a), moved(b)];
      mine = true;
      if (field.readOnly) {
        field.value = field.value.slice(0, from) + text + field.value.slice(to);
        read(false);
      } else {
        field.focus({ preventScroll: true });
        field.setSelectionRange(from, to);
        document.execCommand(text ? 'insertText' : 'delete', false, text);
        field.setSelectionRange(a, b);
      }
      mine = false;
      if (scroller) scroller.scrollTop = top;
    }

    function toggleFold(h) {
      const signs = foldAt(h);
      if (signs) {
        const line = field.value.slice(h.from, h.lineEnd);
        const inside = signs.map((s) => '\n' + bodies[W.idOf(s.slice(1))]).join('');
        const text = line.replace(W.FOLD, '') + inside;
        // Only what changes: from the first sign to the end of the line.
        const at = line.search(W.FOLD);
        replace(h.from + at, h.lineEnd, text.slice(at));
        return;
      }
      if (!h.folds) return;
      if (bodies.length >= W.MOST_FOLDS) load();
      const sign = W.hide(field.value.slice(h.lineEnd + 1, h.end), bodies);
      if (sign) replace(h.lineEnd, h.end, sign);
    }

    function toggleCheck(c) {
      if (field.readOnly) return;
      replace(c.to - 2, c.to - 1, c.done ? ' ' : 'x');
    }

    /** The heading whose section the cursor is in. */
    function headingAtCursor() {
      const at = field.selectionStart;
      return showing().headings.filter((h) => h.from <= at && (h.folds || foldAt(h))).pop();
    }

    /** A folded section just before or after the cursor. */
    function foldBeside(back) {
      const { value, selectionStart: at, selectionEnd } = field;
      if (at !== selectionEnd) return null;
      const near = back ? /⋯[\u{E0100}-\u{E01EF}]\n?$/u.test(value.slice(Math.max(0, at - 4), at)) : /^⋯[\u{E0100}-\u{E01EF}]/u.test(value.slice(at, at + 3)) || (value[at] === '\n' && /⋯[\u{E0100}-\u{E01EF}]$/u.test(value.slice(Math.max(0, at - 3), at)));
      if (!near) return null;
      const line = back && value[at - 1] === '\n' ? at - 1 : at;
      return showing().headings.find((h) => h.from <= line && h.lineEnd >= line) || { from: value.lastIndexOf('\n', line - 1) + 1, lineEnd: (value.indexOf('\n', line) + 1 || value.length + 1) - 1 };
    }

    /* ---------- marking and lists ---------- */

    /** Puts == around the chosen words, or takes it away again. */
    function highlight() {
      if (field.readOnly) return;
      let { selectionStart: a, selectionEnd: b } = field;
      const { value } = field;
      const inside = W.highlights(value).find((h) => h.from <= a && h.to >= b);
      if (inside) {
        const words = value.slice(inside.from + 2, inside.to - 2);
        replace(inside.from, inside.to, words, [inside.from, inside.from + words.length]);
        return;
      }
      if (a === b) {
        // Nothing chosen: the word at the cursor.
        while (a > 0 && /[\p{L}\p{N}'’-]/u.test(value[a - 1])) a--;
        while (b < value.length && /[\p{L}\p{N}'’-]/u.test(value[b])) b++;
      }
      if (!value.slice(a, b).trim()) {
        replace(a, b, '==marked words==', [a + 2, a + 14]);
        return;
      }
      const marked = value
        .slice(a, b)
        .replace(/==/g, '')
        .split('\n')
        .map((line) => line.replace(/^(\s*(?:#{1,6} |[-*+] (?:\[[ xX]\] )?)?)(.*?)(\s*)$/, (all, lead, words, tail) => (words && words.search(W.FOLD) < 0 ? `${lead}==${words}==${tail}` : all)))
        .join('\n');
      replace(a, b, marked, [a, a + marked.length]);
    }

    /** Makes a checklist of the chosen lines. If they are one, ticks them, or takes the ticks off. */
    function checklist() {
      if (field.readOnly) return;
      const { value, selectionStart, selectionEnd } = field;
      const from = value.lastIndexOf('\n', selectionStart - 1) + 1;
      const next = value.indexOf('\n', Math.max(from, selectionEnd - (selectionEnd > selectionStart && value[selectionEnd - 1] === '\n' ? 1 : 0)));
      const to = next < 0 ? value.length : next;
      const lines = value.slice(from, to).split('\n');
      const full = lines.filter((l) => l.trim());
      let changed;
      if (full.length && full.every((l) => W.CHECK.test(l))) {
        const done = full.every((l) => /\[[xX]\]/.test(l));
        changed = lines.map((l) => l.replace(/\[[ xX]\]/, done ? '[ ]' : '[x]'));
      } else changed = lines.map((l) => (W.CHECK.test(l) || (!l.trim() && lines.length > 1) ? l : l.replace(/^(\s*)(?:[-*+•] )?/, '$1- [ ] ')));
      const text = changed.join('\n');
      replace(from, to, text, selectionStart === selectionEnd ? [selectionStart + text.length - (to - from), selectionStart + text.length - (to - from)] : [from, from + text.length]);
    }

    /** Enter starts the next item; on an empty item it ends the list. Backspace takes the box away. */
    function listKey(e) {
      const { value, selectionStart: at, selectionEnd } = field;
      if (at !== selectionEnd || e.isComposing) return false;
      const from = value.lastIndexOf('\n', at - 1) + 1;
      const m = W.CHECK.exec(value.slice(from, (value.indexOf('\n', at) + 1 || value.length + 1) - 1));
      if (!m) return false;
      const start = from + m[0].length + 1;
      if (e.key === 'Backspace' && at === start) replace(from + m[1].length, start, '', [from + m[1].length, from + m[1].length]);
      else if (e.key === 'Enter' && !e.shiftKey && at >= start) {
        const rest = value.slice(start).split('\n')[0];
        const lead = m[0].replace(/\[.\]$/, '[ ] ');
        if (!rest.trim()) replace(from, start + rest.length, '', [from, from]);
        else replace(at, at, '\n' + lead, [at + 1 + lead.length, at + 1 + lead.length]);
      } else return false;
      return true;
    }

    /* ---------- events ---------- */

    field.addEventListener('input', () => read(!mine));
    field.addEventListener('beforeinput', (e) => {
      if (mine) return;
      const deletes = /^delete/.test(e.inputType) && !/Cut|Drag/.test(e.inputType);
      if (/^insert(LineBreak|Paragraph)$/.test(e.inputType)) {
        // A new line after a folded heading goes below its section.
        const at = field.selectionStart;
        if (at === field.selectionEnd && field.value.slice(at, at + 3).search(W.FOLD) === 0) field.setSelectionRange(at + 3, at + 3);
        return;
      }
      const h = foldBeside(!deletes || /Backward/.test(e.inputType));
      if (!h) return;
      if (deletes) {
        // Deleting into a folded section would take text away that you can't see. It opens instead.
        e.preventDefault();
        toggleFold(h);
      } else if (/^insert(Text|CompositionText|ReplacementText)$/.test(e.inputType) && field.value[field.selectionStart - 1] !== '\n') {
        // Typing at the end of a folded heading belongs to the heading.
        field.setSelectionRange(field.selectionStart - 3, field.selectionStart - 3);
      }
    });
    field.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && !e.altKey && k === '.') {
        const h = headingAtCursor();
        if (h) toggleFold(h);
      } else if (mod && e.shiftKey && !e.altKey && k === 'h') highlight();
      else if (mod && e.shiftKey && !e.altKey && k === 'l') checklist();
      else if (e.key === 'Tab' && !e.shiftKey && !mod && !e.altKey) document.execCommand('insertText', false, '\t');
      else if (mod || e.altKey || field.readOnly || !listKey(e)) return;
      e.preventDefault();
      e.stopPropagation();
    });
    // What you copy by hand includes what's folded away.
    const take = (e) => {
      const { value, selectionStart, selectionEnd } = field;
      const text = value.slice(selectionStart, selectionEnd);
      const whole = PV.unfoldText(text, bodies).text;
      if (whole === text) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', whole);
      if (e.type === 'cut' && !field.readOnly) replace(selectionStart, selectionEnd, '');
    };
    field.addEventListener('copy', take);
    field.addEventListener('cut', take);

    margin.addEventListener('mousedown', (e) => e.preventDefault()); // the cursor stays in the text
    margin.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.fold) toggleFold(showing().headings[b.dataset.fold]);
      else toggleCheck(showing().checks[b.dataset.check]);
    });
    new ResizeObserver(place).observe(mirror);

    /** Where on the screen a place in the text is. */
    function heightAt(at) {
      const walk = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
      const spot = document.createRange();
      for (let left = at, n; (n = walk.nextNode()); left -= n.length) {
        if (left > n.length) continue;
        spot.setStart(n, left);
        // A cursor on an empty line has no box of its own.
        spot.setEnd(n, Math.min(n.length, left + 1));
        const r = spot.getBoundingClientRect();
        if (r.height) return r.top;
      }
      return mirror.getBoundingClientRect().bottom;
    }

    load();
    return {
      field,
      heightAt,
      load,
      draw,
      highlight,
      checklist,
      fold() {
        const h = headingAtCursor();
        if (h) toggleFold(h);
        return !!h;
      },
      /** Folds every section, or opens them all when some are folded. */
      foldAll() {
        const all = PV.outline(item().content).headings.filter((h) => h.folds).map((h) => h.index);
        if (item().folded) delete item().folded;
        else item().folded = all;
        load();
        onFold();
        return all.length > 0;
      },
      /** Before text is added at the very end: a folded section there would swallow it. */
      openEnd() {
        for (let h; (h = showing().headings.pop()) && h.lineEnd === field.value.length && foldAt(h); ) toggleFold(h);
      }
    };
  }

  /** What will be copied, as HTML: filled in as far as it goes. `now` is the blank being asked for. */
  function previewHtml(content, values, now) {
    const text = PV.stripComments(content);
    return PV.splitHighlights(text)
      .map((h) => {
        const html = PV.splitBlanks(h.text, values, text)
          .map((b) => (b.name ? `<mark class="${b.value ? 'filled' : ''}${b.name === now ? ' now' : ''}">${esc(b.value || `{{${b.name}}}`)}</mark>` : esc(b.text)))
          .join('');
        return h.marked ? `<span class="w-marked">${html}</span>` : html;
      })
      .join('');
  }

  window.PVEditor = { create, previewHtml };
})();
