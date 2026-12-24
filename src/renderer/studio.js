/*
 * What helps while writing a prompt: the menu with everything to insert, the tabs of its pages, tags that
 * may fit, and the panel that checks it. The rules are in craft.js and writing.js; the text field is
 * editor.js. app is the page: { settings(), save(), touch(p), selected(), editor(), lib(), menu, sheet, hud,
 * esc, plural, redraw(), typed(p), remember(text, undo), tagged(p) }.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const W = window.PVWriting;
  const Craft = window.PVCraft;
  const I = window.ICONS;
  const $ = (sel, root) => (root || document).querySelector(sel);

  const COLOR_NAMES = { yellow: tr('Yellow'), green: tr('Green'), blue: tr('Blue'), pink: tr('Pink') };

  function create(app) {
    const { esc, plural, menu, sheet, hud } = app;
    const { settings } = app;
    const field = () => app.editor().field;
    let color = 'yellow'; // the highlighter used last
    let checking = false;
    const seen = new Map(); // the page of each prompt that was open last

    /* ---------- pages ---------- */

    const pageAt = (p) => Math.min(seen.get(p.id) || 0, Math.max(0, PV.pagesOf(p).length - 1));

    function show(p, at) {
      if (at === pageAt(p)) return;
      seen.set(p.id, at);
      app.redraw();
      const tab = $('.pages [aria-selected=true]');
      if (tab) tab.focus({ preventScroll: true });
    }

    /** Changes the pages; `say` makes it something that can be undone. */
    function setPages(p, list, at, say) {
      const was = { content: p.content, paged: p.paged, folded: p.folded, at: pageAt(p) };
      const { id } = p;
      PV.setPages(p, list);
      seen.set(id, at);
      app.touch(p);
      if (say) {
        app.remember(say, () => {
          const now = app.find(id);
          if (!now) return false;
          Object.assign(now, { content: was.content, updatedAt: Date.now() });
          ['paged', 'folded'].forEach((k) => (was[k] ? (now[k] = was[k]) : delete now[k]));
          seen.set(id, was.at);
          return true;
        });
        hud(say, 'undo', true);
      }
      app.redraw();
    }

    async function askName(title, value, label) {
      const r = await sheet({
        html: tr`<h2>${esc(title)}</h2><input class="text-field name-field" maxlength="40" spellcheck="false" autocomplete="off" aria-label="Name" value="${esc(value)}" />`,
        actions: [{ label: tr('Cancel'), value: null }, { label, value: 'ok', primary: true }],
        onMount(el) {
          const input = $('input', el);
          setTimeout(() => input.select());
          input.focus();
          return () => input.value.trim();
        },
        validate: (value, name) => value === null || !!name
      });
      return r && r.data;
    }

    async function addPage(p) {
      const list = PV.pageList(p);
      const name = await askName(tr('Name of the new page'), tr`Page ${list.length + 1}`, tr('Add Page'));
      if (!name) return;
      const at = pageAt(p);
      list.splice(at + 1, 0, { name, text: '' });
      setPages(p, list, at + 1);
      if (app.editor()) field().focus();
    }

    function pageMenu(p, i, anchor) {
      const list = PV.pageList(p);
      const { name } = list[i];
      const move = (by) => {
        const next = list.slice();
        next.splice(i + by, 0, next.splice(i, 1)[0]);
        setPages(p, next, i + by);
      };
      menu(
        [
          { label: tr('Rename…'), icon: I.pencil, action: async () => {
            const to = await askName(tr('Name of this page'), name, tr('Rename'));
            if (!to) return;
            list[i] = { ...list[i], name: to };
            setPages(p, list, i);
          } },
          i ? { label: tr('Move Left'), icon: I.back, action: () => move(-1) } : null,
          i < list.length - 1 ? { label: tr('Move Right'), icon: I.forward, action: () => move(1) } : null,
          { sep: true },
          { label: tr('Delete Page'), icon: I.trash, danger: true, action: () => setPages(p, list.filter((_, x) => x !== i), Math.max(0, i - 1), tr`“${name}” deleted`) }
        ],
        anchor
      );
    }

    function pagesHtml(p) {
      const all = PV.pagesOf(p);
      if (!all.length) return '';
      const at = pageAt(p);
      return tr`<div class="pages" role="tablist" aria-label="Pages">${all
        .map((x, i) => `<button role="tab" data-page="${i}" aria-selected="${i === at}" tabindex="${i === at ? 0 : -1}"${i === at ? tr(' title="Click for more"') : ''}><span>${esc(x.name)}</span></button>`)
        .join('')}${p.deletedAt ? '' : tr`<button class="add" data-page="add" title="Add a page" aria-label="Add a page">${I.plus}</button>`}</div>`;
    }

    function bindPages(p) {
      const box = $('.pages');
      if (!box) return;
      const now = $('[aria-selected=true]', box);
      box.scrollLeft = now.offsetLeft - box.clientWidth / 2 + now.offsetWidth / 2;
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-page]');
        if (!b) return;
        if (b.dataset.page === 'add') addPage(p);
        else if (Number(b.dataset.page) === pageAt(p)) p.deletedAt || pageMenu(p, pageAt(p), b);
        else show(p, Number(b.dataset.page));
      });
      box.addEventListener('contextmenu', (e) => {
        const b = e.target.closest('[role=tab]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        if (!p.deletedAt) pageMenu(p, Number(b.dataset.page), { x: e.clientX, y: e.clientY });
      });
      box.addEventListener('keydown', (e) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!by || e.altKey || e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        show(p, Math.max(0, Math.min(PV.pagesOf(p).length - 1, pageAt(p) + by)));
      });
    }

    /** After typing: a line with a name between === signs starts a new page. True when the page changed. */
    function newPages(p, before) {
      const n = PV.pagesOf(p).length;
      if (!p.paged || n === before) return false;
      const at = Math.max(0, Math.min(n - 1, pageAt(p) + n - before));
      seen.set(p.id, at);
      app.redraw();
      if (app.editor()) {
        field().focus();
        field().setSelectionRange(0, 0);
      }
      return true;
    }

    /* ---------- inserting ---------- */

    /** Puts text where the cursor is, with the part from `from` to `to` selected to type over. */
    function insert(text, from = text.length, to = from) {
      const t = field();
      if (t.readOnly) return;
      const at = t.selectionStart;
      app.editor().replace(at, t.selectionEnd, text, [at + from, at + to]);
    }

    /** The same on lines of its own, with room around it. */
    function insertBlock(text, from, to) {
      const { value, selectionStart: a, selectionEnd: b } = field();
      const before = value.slice(0, a);
      const after = value.slice(b);
      const lead = !before.trim() || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const tail = !after ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
      insert(lead + text + tail, lead.length + (from === undefined ? text.length : from), lead.length + (to === undefined ? (from === undefined ? text.length : from) : to));
    }

    /** A blank in a text is selected, so that you can type over it. */
    function insertLine(text) {
      const m = /\{\{[^{}]+\}\}/.exec(text);
      insertBlock(text, m ? m.index : undefined, m ? m.index + m[0].length : undefined);
    }

    async function ownText(key, title, example) {
      const r = await sheet({
        html: `<h2>${title}</h2><textarea class="text-field own-text" rows="4" maxlength="500" placeholder="${esc(example)}" aria-label="${title}"></textarea>`,
        actions: [{ label: tr('Cancel'), value: null }, { label: tr('Add and Insert'), value: 'ok', primary: true }],
        onMount(el) {
          const t = $('textarea', el);
          t.focus();
          return () => t.value.trim();
        },
        validate: (value, text) => value === null || !!text
      });
      if (!r) return;
      settings()[key] = PV.normalizeOwnTexts([...settings()[key], r.data]);
      app.save();
      insertLine(r.data);
    }

    function textsMenu(key, all, title, example) {
      const own = settings()[key];
      const short = (t) => (t.length > 46 ? t.slice(0, 45).trimEnd() + '…' : t);
      return (pos) =>
        menu(
          [
            ...own.map((t) => ({ label: short(t), icon: I.person, action: () => insertLine(t) })),
            own.length ? { sep: true } : null,
            ...all.map((x) => ({ label: x.name, action: () => insertLine(x.text) })),
            { sep: true },
            { label: tr('Add Your Own…'), icon: I.plus, action: () => ownText(key, title, example) },
            own.length ? { label: tr('Remove One of Yours…'), icon: I.trash, action: (p) => menu(own.map((t) => ({ label: short(t), icon: I.trash, action() {
              settings()[key] = own.filter((x) => x !== t);
              app.save();
              app.remember(tr('Removed one of yours'), () => {
                settings()[key] = PV.normalizeOwnTexts([...settings()[key], t]);
                return true;
              });
              hud(tr('Removed one of yours'), 'trash', true);
            } })), p) } : null
          ],
          pos
        );
    }

    async function table() {
      const [COLUMNS, ROWS] = [6, 7];
      let size = [3, 3];
      const r = await sheet({
        html: tr`<h2>Table</h2><p class="table-size"></p><div class="table-grid" role="grid">${Array.from({ length: COLUMNS * ROWS }, (_, i) => tr`<button data-c="${(i % COLUMNS) + 1}" data-r="${Math.floor(i / COLUMNS) + 1}" aria-label="${(i % COLUMNS) + 1} by ${Math.floor(i / COLUMNS) + 1}"></button>`).join('')}</div>`,
        actions: [{ label: tr('Cancel'), value: null }, { label: tr('Insert'), value: 'ok', primary: true }],
        onMount(el, submit) {
          const draw = () => {
            $('.table-size', el).textContent = tr`${plural(size[0], 'column')}, ${plural(size[1], 'row')} under the names. Tab goes to the next cell.`;
            el.querySelectorAll('[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c <= size[0] && b.dataset.r <= size[1]));
          };
          const grid = $('.table-grid', el);
          const set = (e) => {
            const b = e.target.closest('[data-c]');
            if (!b) return false;
            size = [Number(b.dataset.c), Number(b.dataset.r)];
            draw();
            return true;
          };
          grid.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && set(e));
          grid.addEventListener('focusin', (e) => e.target.matches(':focus-visible') && set(e));
          grid.addEventListener('click', (e) => set(e) && window.matchMedia('(pointer: fine)').matches && submit('ok'));
          draw();
        }
      });
      if (r) insertBlock(W.newTable(...size), 2, 10);
    }

    function useSymbol(s) {
      insert(s);
      settings().symbols = [s, ...settings().symbols.filter((x) => x !== s)].slice(0, 6);
      app.save();
    }
    const symbols = () => [...new Set([...settings().symbols, ...Craft.SYMBOLS])];

    function insertMenu() {
      const t = field();
      const picked = t.value.slice(t.selectionStart, t.selectionEnd);
      const word = /^[^{}|\n]+$/.test(picked) ? picked.trim() : '';
      const blank = (label, name, rest, hint) => ({
        label,
        hint: `{{…${hint}}}`,
        action: () => insert(`{{${word || tr(name)}${rest}}}`, 2, 2 + (word || tr(name)).length)
      });
      const e = app.editor();
      const part = (name, words) => ({ label: name, bar: name.toLowerCase(), action: () => insertBlock(`${name}: ${words}`, name.length + 2, name.length + 2 + words.length) });
      return [
        {
          at: settings().insertTab,
          onTab(i) {
            settings().insertTab = i;
            app.save();
          },
          tabs: [
            {
              name: tr('Blanks'),
              items: [
                blank(tr('Text'), 'name', '', ''),
                blank(tr('Choices'), 'tone', ' = formal, friendly, funny', ' = a, b'),
                blank(tr('Several Choices'), 'topics', ' = one, two, three: several', ' = a, b: several'),
                blank(tr('Number'), 'number', ': number', ': number'),
                blank(tr('Date'), 'date', ': date', ': date'),
                blank(tr('Yes or No'), 'question', ': yes/no', ': yes/no'),
                blank(tr('Slider'), 'detail', ': 1-10', ': 1-10'),
                blank(tr('Long Text'), 'text', ': long', ': long'),
                blank(tr('Text With a Hint'), 'name', tr(' | what to type here'), tr(' | hint'))
              ]
            },
            {
              name: tr('Ready-Made'),
              items: [
                { label: tr('Role…'), icon: I.person, action: textsMenu('ownRoles', Craft.ROLES, tr('Your own role'), tr('You are a…')) },
                { label: tr('Answer Format…'), icon: I.list, action: textsMenu('ownFormats', Craft.FORMATS, tr('Your own answer format'), tr('Answer in…')) },
                { label: tr('Do and Don’t'), icon: I.check, action: () => insertBlock(Craft.DO_DONT, 6, 6) },
                { label: tr('Table…'), icon: I.table, action: table },
                { sep: true },
                part(tr('Instructions'), tr('what to do')),
                part(tr('Context'), tr('what it should know')),
                part(tr('Example'), tr('what a good answer looks like'))
              ]
            },
            {
              name: tr('Text'),
              items: [
                { label: tr('Highlight…'), icon: I.marker, action: (pos) => menu(W.COLORS.map((c) => ({ label: COLOR_NAMES[c], dot: c, hint: c === color ? 'Ctrl+Shift+H' : '', action: () => highlight(c) })), pos) },
                { label: tr('Checklist'), icon: I.checklist, hint: 'Ctrl+Shift+L', action: () => e.checklist() },
                {
                  label: tr('Section Heading'),
                  icon: I.compose,
                  hint: '# …',
                  action() {
                    const at = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1;
                    t.setSelectionRange(at, at);
                    insert('# ', 2, 2);
                  }
                },
                {
                  label: tr('Private Comment'),
                  icon: I.eye,
                  hint: '%% … %%',
                  action: () => {
                    const note = picked.trim() || tr('only for you, never copied');
                    insert(`%% ${note} %%`, 3, 3 + note.length);
                  }
                },
                { sep: true },
                { label: tr('Page…'), icon: I.duplicate, action: () => addPage(app.selected()) },
                {
                  label: app.selected().folded ? tr('Open All Sections') : tr('Fold All Sections'),
                  icon: I.chevronDown,
                  action: () => e.foldAll() || hud(tr('Start a line with # to make a section'))
                }
              ]
            },
            { name: tr('Symbols'), items: [{ signs: symbols(), onPick: useSymbol }] }
          ]
        }
      ];
    }

    function highlight(c = color) {
      color = c;
      const e = app.editor();
      if (e) e.highlight(c);
    }

    /* ---------- tags that may fit ---------- */

    let ideas = 0;
    function tagIdeas(p) {
      clearTimeout(ideas);
      ideas = setTimeout(() => drawIdeas(p), 350);
    }
    function drawIdeas(p) {
      const box = $('#tag-ideas');
      if (!box || app.selected() !== p) return;
      const list = p.deletedAt || !settings().tagIdeas || p.tags.length > 5 ? [] : Craft.tagIdeas(app.lib(), p);
      const html = list.map((t) => tr`<button data-tag-idea="${esc(t)}" title="Add this tag">${I.plus}${esc(t)}</button>`).join('');
      if (box.innerHTML !== html) box.innerHTML = html;
      box.hidden = !html;
      box.onclick = (e) => {
        const b = e.target.closest('[data-tag-idea]');
        if (!b) return;
        p.tags = PV.uniqueTags(p.tags.concat(b.dataset.tagIdea));
        app.touch(p);
        app.tagged(p);
        drawIdeas(p);
      };
    }

    /* ---------- the check panel ---------- */

    let weakIn = ['', []];
    /** What's underlined while the panel is open. */
    function weak(text) {
      if (!checking) return [];
      if (weakIn[0] !== text) weakIn = [text, Craft.weak(text, settings().plainWords)];
      return weakIn[1];
    }

    function toggle(on = !checking) {
      checking = on;
      weakIn = ['', []];
      app.redraw();
      const at = $(on ? '#check h2' : '[data-action=check]');
      if (at) at.focus({ preventScroll: true });
    }

    let timer = 0;
    /** Draws the panel again after typing. */
    function follow(p) {
      if (!checking || !$('#check')) return;
      clearTimeout(timer);
      timer = setTimeout(() => app.selected() === p && drawCheck(p), 200);
    }

    function drawCheck(p) {
      const box = $('#check');
      if (!box) return;
      const e = app.editor();
      box.hidden = !checking || !e || !!p.deletedAt;
      $('#detail').classList.toggle('checking', !box.hidden);
      if (box.hidden) return;
      const text = e.field.value;
      const n = PV.textStats(PV.pageText(p, pageAt(p)));
      const { limit } = p;
      const by = limit ? limit.by : 'words';
      const over = Craft.tooLong(PV.pageText(p, pageAt(p)), limit);
      const all = weak(text);
      const group = (kind) => all.filter((w) => w.kind === kind);
      const names = (list) => [...new Set(list.map((w) => w.word.toLowerCase()))];
      const [filler, twice, vague] = ['filler', 'twice', 'vague'].map(group);
      const often = Craft.often(text);
      const parts = Craft.strong(PV.pageText(p, pageAt(p)));
      const some = (list) => esc(names(list).slice(0, 4).join(', ')) + (names(list).length > 4 ? '…' : '');
      const words = [
        filler.length ? tr`<div class="k-row"><div><b class="u-filler">Filler words</b><small>${some(filler)}</small></div><button class="btn" data-k="filler">Take Out</button></div>` : '',
        twice.length ? tr`<div class="k-row"><div><b class="u-twice">Twice in a row</b><small>${some(twice)}</small></div><button class="btn" data-k="twice">Take Out</button></div>` : '',
        often.length ? tr`<div class="k-row"><div><b>Used often</b><small>${often.map((o) => tr`${esc(o.word)} (${o.n} times)`).join(', ')}</small></div></div>` : '',
        ...names(vague).slice(0, 6).map((w) => {
          const x = vague.find((v) => v.word.toLowerCase() === w);
          return tr`<button class="k-row k-vague" data-k-at="${x.from}" data-k-to="${x.to}" title="Show it in the text"><div><b class="u-vague">${esc(w)}</b><small>${esc(x.ask)}</small></div></button>`;
        })
      ].join('');
      const typing = box.contains(document.activeElement) && document.activeElement.dataset.k === 'limit';
      if (typing) return; // it's drawn again when you leave the field
      const kept = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.k : '';
      const top = box.scrollTop;
      box.innerHTML = tr`<div class="k-head"><h2 tabindex="-1">Check</h2><button class="icon-btn" data-k="close" title="Close" aria-label="Close">${I.close}</button></div>
        <h3>Length</h3>
        <p class="k-count${over ? ' over' : ''}">${plural(n.words, 'word')} · ~${plural(n.tokens, 'token')}${over ? tr`, ${(n[by] - limit.n).toLocaleString(tr.dates)} over` : ''}</p>
        <div class="k-goal"><label>At most<input class="text-field" type="number" min="1" max="1000000" inputmode="numeric" placeholder="No goal" data-k="limit" value="${limit ? limit.n : ''}" /></label>
          <div class="segmented" role="radiogroup" aria-label="Count">${['words', 'tokens'].map((x) => `<button data-k="${x}" role="radio" class="${by === x ? 'on' : ''}" aria-checked="${by === x}">${x === 'words' ? tr('Words') : tr('Tokens')}</button>`).join('')}</div></div>
        <h3>A strong prompt has</h3>
        ${parts.map((x) => `<div class="k-row k-part${x.there ? ' there' : ''}"><i>${x.there ? I.check : ''}</i><div><b>${x.name}</b><small>${x.there ? tr('Found') : x.about}</small></div>${x.there ? '' : tr`<button class="btn" data-k-add="${x.id}">Add</button>`}</div>`).join('')}
        <h3>Words</h3>
        ${words || `<p class="k-fine">${text.trim() ? tr('Nothing to point out.') : tr('Write something first.')}</p>`}
        <p class="k-note">These are hints, not rules. Words are checked in English and Spanish.</p>`;
      box.scrollTop = top;
      if (kept) (box.querySelector(`[data-k="${kept}"]`) || $('h2', box)).focus({ preventScroll: true });
    }

    function setLimit(p, n, by) {
      if (n > 0) p.limit = { n: Math.min(1e6, Math.round(n)), by };
      else delete p.limit;
      app.touch(p);
      app.counted(p);
    }

    function bindCheck(p) {
      const box = $('#check');
      if (!box) return;
      let by = p.limit ? p.limit.by : 'words';
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-k], [data-k-add], [data-k-at]');
        const editor = app.editor();
        if (!b || !editor) return;
        const what = b.dataset.k;
        if (what === 'close') toggle(false);
        else if (what === 'filler' || what === 'twice') editor.change(Craft.takeOut(editor.field.value, what, settings().plainWords));
        else if (what === 'words' || what === 'tokens') {
          by = what;
          if (p.limit) setLimit(p, p.limit.n, by);
          box.querySelectorAll('[data-k=words], [data-k=tokens]').forEach((x) => {
            x.classList.toggle('on', x === b);
            x.setAttribute('aria-checked', x === b);
          });
          if (p.limit) drawCheck(p);
        } else if (b.dataset.kAdd) {
          const x = Craft.strong('').find((y) => y.id === b.dataset.kAdd);
          const t = editor.field;
          if (!x.top) editor.openEnd();
          t.setSelectionRange(x.top ? 0 : t.value.length, x.top ? 0 : t.value.length);
          insertLine(x.line);
        } else if (b.dataset.kAt) {
          editor.field.focus({ preventScroll: true });
          editor.field.setSelectionRange(Number(b.dataset.kAt), Number(b.dataset.kTo));
          const scroller = $('.detail-scroll');
          scroller.scrollTop += editor.heightAt(Number(b.dataset.kAt)) - scroller.getBoundingClientRect().top - scroller.clientHeight * 0.4;
        }
      });
      box.addEventListener('change', (e) => {
        if (e.target.dataset.k !== 'limit') return;
        setLimit(p, Number(e.target.value), by);
      });
      box.addEventListener('focusout', (e) => e.target.dataset.k === 'limit' && setTimeout(() => app.selected() === p && drawCheck(p)));
      box.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.stopPropagation(); // arrows and Delete aren't for the list
        if (e.key === 'Escape') toggle(false);
        else if (e.key === 'Enter' && e.target.dataset.k === 'limit') e.target.blur();
      });
      drawCheck(p);
    }

    return {
      pageAt,
      pagesHtml,
      newPages,
      addPage,
      askName,
      insert,
      insertMenu,
      highlight,
      tagIdeas,
      weak,
      follow,
      toggle,
      forget: (id) => seen.delete(id),
      goTo: (p, at) => seen.set(p.id, at),
      get checking() {
        return checking;
      },
      bind(p) {
        bindPages(p);
        bindCheck(p);
        drawIdeas(p);
      }
    };
  }

  window.PVStudio = { create };
})();
