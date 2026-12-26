/* Ambren — renderer */
(function () {
  'use strict';

  const PV = window.PV;
  const Links = window.PVLinks;
  const I = window.ICONS;
  const Intro = window.PVIntro;
  const Theme = window.PVTheme;
  const { spring, calm } = window.PVMotion;
  const Mobile = window.PVMobile;
  const { slim } = Mobile; // only one thing at a time fits on the screen
  const api = window.PVApi || createBrowserMock();

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const els = {
    list: $('#list'),
    highlight: $('#highlight'),
    listHeader: $('#list-header'),
    chips: $('#chips'),
    detail: $('#detail'),
    search: $('#search'),
    searchCount: $('#search-count'),
    sortBtn: $('#sort-btn'),
    libraryBtn: $('#library-btn'),
    home: $('#home'),
    overlay: $('#overlay-root')
  };

  const dock = window.PVDock.create({ wrap: $('#dock-wrap'), layer: els.overlay, onPlace: (view) => goTo(view), onBubble: () => soft('pop'), busy: () => !!(state.menu || state.sheet) });

  const state = {
    lib: null,
    view: 'all',
    query: '',
    searching: false, // the dock is the search box
    fill: null, // blanks being filled in the dock
    selectedId: null,
    openId: null, // the item that covers the list, when it's slim
    from: '', // the view it was opened from
    info: {},
    hotkeyOk: true,
    saveOk: true,
    varValues: new Map(),
    menu: null,
    sheet: null,
    peek: null, // the item shown large
    past: [], // what can be undone, newest last: { text, undo }
    editor: null, // the text field of the selected item, see editor.js
    edited: null, // the id of a prompt that was written in since it was selected
    reading: new Set(), // ids of links whose pages are being read
    lastClosedAnchor: null,
    lastClosedAt: 0
  };

  const HOTKEYS = [
    { value: 'CommandOrControl+Shift+Space', label: 'Ctrl + Shift + Space' },
    { value: 'CommandOrControl+Alt+Space', label: 'Ctrl + Alt + Space' },
    { value: 'CommandOrControl+Shift+P', label: 'Ctrl + Shift + P' },
    { value: 'CommandOrControl+Alt+P', label: 'Ctrl + Alt + P' },
    { value: '', label: tr('Off') }
  ];
  /** Saving what you copied in any program. */
  const SAVE_KEYS = [
    { value: 'double', label: tr('Ctrl + C twice') },
    { value: 'CommandOrControl+Alt+C', label: 'Ctrl + Alt + C' },
    { value: 'CommandOrControl+Shift+C', label: 'Ctrl + Shift + C' },
    { value: '', label: tr('Off') }
  ];

  const Days = window.PVDays;
  const Tour = window.PVTour;
  const History = window.PVHistory;
  const Blanks = window.PVBlanks;
  const Craft = window.PVCraft;
  const SORT_LABELS = { updated: tr('Date Edited'), created: tr('Date Created'), title: tr('Title'), used: tr('Most Used'), rating: tr('Rating'), own: tr('Your Own Order') };

  /* ============================================================
     Helpers
     ============================================================ */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function plural(n, word, pluralWord) {
    return `${n.toLocaleString(tr.dates)} ${tr(n === 1 ? word : pluralWord || word + 's')}`;
  }

  /** How the dock's buttons look and what a place in it opens. */
  const DOCK_LOOKS = {
    home: { icon: I.home },
    all: { icon: I.list },
    links: { icon: I.link },
    favorites: { icon: I.star },
    recent: { icon: I.clock },
    archive: { icon: I.archive },
    trash: { icon: I.trash },
    new: { icon: I.plus },
    search: { icon: I.search },
    settings: { icon: I.gear },
    speak: { icon: I.mic },
    link: { icon: I.linkPlus },
    surprise: { icon: I.dice }
  };

  function settings() {
    return state.lib.settings;
  }

  /** What to call the things in a list: prompts, links, or items when mixed. */
  function countLabel(list) {
    const links = list.filter(PV.isLink).length;
    const word = links ? (links === list.length ? 'link' : 'item') : isLinkView(state.view) ? 'link' : 'prompt';
    return plural(list.length, word);
  }

  function isLinkView(view) {
    return view === 'links' || view.startsWith('link:');
  }

  function findPrompt(id) {
    return id ? state.lib.prompts.find((p) => p.id === id) || null : null;
  }

  function findCategory(id) {
    return id ? state.lib.categories.find((c) => c.id === id) || null : null;
  }

  function selected() {
    return findPrompt(state.selectedId);
  }

  /** Searching looks everywhere, except that Recently Deleted keeps to itself. */
  function visible() {
    const view = state.query.trim() && state.view !== 'trash' ? 'all' : state.view;
    return PV.getVisiblePrompts(state.lib, { view, query: state.query, sort: settings().sort });
  }

  function viewTitle(view) {
    if (view === 'home') return tr('Home');
    if (view === 'archive') return tr('Archive');
    if (view === 'all') return tr('Prompts');
    if (view === 'favorites') return tr('Favorites');
    if (view === 'recent') return tr('Recently Used');
    if (view === 'uncategorized') return tr('Uncategorized');
    if (view === 'trash') return tr('Recently Deleted');
    if (view === 'links') return tr('Links');
    if (view.startsWith('link:')) return PV.linkType(view.slice(5)).name;
    if (view.startsWith('cat:')) {
      const c = findCategory(view.slice(4));
      return c ? c.name : tr('Category');
    }
    if (view.startsWith('tag:')) return '#' + view.slice(4);
    return tr('Prompts');
  }

  function isEditable(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  /* ============================================================
     Saving
     ============================================================ */

  let saveTimer = null;
  let dirty = false;
  let taskbarSaid = '';
  let changedAt = 0; // when something was last saved

  function scheduleSave() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 350);
    ownMark = {};
    if (devices) devices.changed();
    tellOwns();
  }

  /* ---------- how prompts were before ---------- */

  let history = {};
  let historyDirty = false;
  const known = new Map(); // a prompt's id -> how it was when it was last saved

  /** Looks what changed since the last save, and keeps that. */
  function keepHistory() {
    const t = Date.now();
    state.lib.prompts.forEach((p) => {
      if (PV.isLink(p)) return;
      const was = known.get(p.id);
      if (was && was.text === p.content && was.title === p.title) return;
      // While a prompt is new, it's still being written for the first time.
      if (was && (history[p.id] || t - p.createdAt > History.TOGETHER)) {
        History.note(history, p.id, was, { text: p.content, title: p.title }, t);
        historyDirty = true;
      }
      known.set(p.id, { text: p.content, title: p.title, at: p.updatedAt });
    });
  }

  function saveHistory() {
    if (!historyDirty) return null;
    historyDirty = false;
    return api.kept.save('history', history).catch((err) => {
      historyDirty = true;
      console.error(err);
    });
  }

  /** False when it couldn't be saved. */
  async function flush() {
    clearTimeout(saveTimer);
    if (!dirty) return true;
    dirty = false;
    changedAt = Date.now();
    keepHistory();
    try {
      await api.save(state.lib);
      await saveHistory();
      tellTaskbar();
      if (pocket) pocket.tellWidget();
    } catch (err) {
      dirty = true;
      console.error(err);
      hud(tr('Couldn’t save your changes'), 'warn');
      return false;
    }
    celebrate();
    return true;
  }

  function flushSync() {
    if (!dirty) return;
    clearTimeout(saveTimer);
    keepHistory();
    saveHistory();
    try {
      if (api.saveSync(state.lib) !== false) dirty = false;
    } catch (err) {
      console.error(err);
    }
  }

  window.addEventListener('beforeunload', flushSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  function touch(p) {
    p.updatedAt = Date.now();
    scheduleSave();
  }

  /* ============================================================
     Selection
     ============================================================ */

  /** Changes the selection; throws away the previously selected prompt if it was left empty. */
  function changeSelection(id) {
    const prev = selected();
    if (state.fill && state.fill.id !== id) state.fill.finish(null);
    state.selectedId = id;
    if (prev && prev.id !== id && sortEdited(prev)) return true;
    if (prev && prev.id !== id && !prev.deletedAt && PV.isEmptyPrompt(prev) && !owns.has(prev.id)) {
      state.lib.prompts = state.lib.prompts.filter((p) => p !== prev);
      scheduleSave();
      renderNav();
      return true;
    }
    return false;
  }

  function ensureSelection() {
    const list = visible();
    if (slim()) {
      // Nothing is selected in a list that covers everything.
      if (state.openId && list.some((p) => p.id === state.openId)) return false;
      const had = state.selectedId;
      changeSelection(null);
      return had !== null;
    }
    if (!list.some((p) => p.id === state.selectedId)) {
      changeSelection(list.length ? list[0].id : null);
      return true;
    }
    return false;
  }

  function select(id) {
    if (id === state.selectedId) return;
    if (trail[spot] && trail[spot].view === state.view) trail[spot].id = id;
    if (changeSelection(id)) renderList();
    else moveHighlight();
    renderDetail();
  }

  /** Remembers that this item is to cover the list, and where Back goes. The next drawing does it. */
  function toPage(p, from) {
    if (!state.openId) state.from = from;
    state.openId = p.id;
  }

  /** Opens an item of the list. */
  function openPage(p) {
    toPage(p, state.view);
    if (state.searching) {
      // What was typed stays, for when you come back.
      state.searching = false;
      els.search.blur();
      dock.rest = 'places';
      dock.settle();
    }
    if (state.selectedId === p.id) renderDetail();
    else select(p.id);
  }

  /** Back to the list, or to the home screen. */
  function closePage() {
    if (!state.openId) return false;
    if (els.detail.contains(document.activeElement)) document.activeElement.blur();
    changeSelection(null);
    state.openId = null;
    if (state.from === 'home') state.view = 'home';
    renderAll();
    if (state.query) {
      state.searching = true;
      dock.rest = 'search';
      dock.setMode('search');
    }
    return true;
  }

  /** Whether an item covers the list. */
  function syncPage() {
    if (state.openId !== state.selectedId) state.openId = null;
    const open = !!state.openId;
    $('#app').classList.toggle('open', open);
    document.documentElement.classList.toggle('page-open', open);
  }

  function moveSelection(delta) {
    const list = visible();
    if (!list.length) return;
    let i = list.findIndex((p) => p.id === state.selectedId);
    i = i === -1 ? 0 : Math.min(list.length - 1, Math.max(0, i + delta));
    select(list[i].id);
    showSelected();
  }

  /** Scrolls the selected row into view, clear of the dock. */
  function showSelected() {
    const at = shown.findIndex((p) => p.id === state.selectedId);
    if (at < 0) return;
    const { scrollTop, clientHeight } = els.list;
    const top = tops[at] - 10;
    const bottom = tops[at] + rowHeight(shown[at]) + 104 - clientHeight;
    const to = top < scrollTop ? top : bottom > scrollTop ? Math.min(top, bottom) : scrollTop;
    // A long way goes at once.
    if (to !== scrollTop) els.list.scrollTo({ top: to, behavior: calm.matches || Math.abs(to - scrollTop) > 4 * clientHeight ? 'auto' : 'smooth' });
  }

  function setView(view) {
    closeMenu();
    state.openId = null;
    state.view = view;
    ensureSelection();
    renderAll();
    els.list.scrollTop = 0;
    const chip = $('#chips [aria-pressed="true"]');
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  }

  /** A place in the dock. */
  function goTo(view) {
    if (state.searching) endSearch(false);
    setView(view);
  }

  /* ============================================================
     Rendering
     ============================================================ */

  /* ---------- back and forward ---------- */

  const trail = []; // the places you've been: { view, id }
  let spot = -1; // where you are in it

  /** Keeps track of where you are. Every way of getting somewhere ends in renderAll. */
  function track() {
    const here = trail[spot];
    if (here && here.view === state.view) here.id = state.selectedId;
    else {
      trail.splice(spot + 1, Infinity, { view: state.view, id: state.selectedId });
      if (trail.length > 60) trail.shift();
      spot = trail.length - 1;
    }
    $$('[data-action=back]').forEach((b) => (b.disabled = !wayTo(-1)));
    $$('[data-action=forward]').forEach((b) => (b.disabled = !wayTo(1)));
  }

  /** How far it is to the next place in that direction that still exists; 0 when there is none. */
  function wayTo(by) {
    for (let i = spot + by; trail[i]; i += by) {
      const { view } = trail[i];
      const gone = (view.startsWith('cat:') && !findCategory(view.slice(4))) || (view.startsWith('tag:') && !PV.allTags(state.lib).some((t) => t.name === view.slice(4)));
      if (!gone && view !== state.view) return i - spot;
    }
    return 0;
  }

  function travel(by) {
    const step = wayTo(by);
    if (!step) return;
    if (state.peek) closePeek();
    if (state.searching) endSearch(false);
    spot += step;
    state.view = trail[spot].view;
    if (findPrompt(trail[spot].id) && !slim()) changeSelection(trail[spot].id);
    setView(state.view);
    showSelected();
  }

  function renderAll() {
    track();
    renderHome();
    renderNav();
    renderList();
    renderDetail();
  }

  function chipHtml(view, label, color, drop) {
    const on = state.view === view;
    const ctx = view.startsWith('cat:') ? ` data-ctx-id="${esc(view.slice(4))}"` : '';
    return `<button class="chip-btn" data-view="${esc(view)}" aria-pressed="${on}"${drop ? ` data-drop="${esc(view)}"` : ''}${ctx}><span class="dot c-${color}"></span>${esc(label)}</button>`;
  }

  /** The categories (or link types) above the list, and where the dock's highlight is. */
  function renderNav() {
    const lib = state.lib;
    const v = state.view;
    let html = '';
    if (state.searching && state.query.trim()) html = '';
    else if (isLinkView(v)) html = PV.usedLinkTypes(lib).map((t) => chipHtml(`link:${t.id}`, t.name, t.color, true)).join('');
    else if (v === 'all' || v === 'uncategorized' || v.startsWith('cat:')) {
      html = lib.categories.map((c) => chipHtml(`cat:${c.id}`, c.name, c.color, true)).join('');
      if (v === 'uncategorized' || (lib.categories.length && PV.countViews(lib).uncategorized)) html += chipHtml('uncategorized', tr('Uncategorized'), 'gray', true);
      html += tr`<button class="chip-btn add" data-action="new-category" title="New Category" aria-label="New category">${I.plus}</button>`;
    }
    if (v === 'archive' || v === 'home') html = '';
    if (els.chips.innerHTML !== html) els.chips.innerHTML = html;
    els.chips.hidden = !html;
    dock.setPlace(isLinkView(v) ? 'links' : v === 'uncategorized' || v.startsWith('cat:') ? 'all' : v);
  }

  /** The big button in the dock: what you most likely want to do with the selected item. */
  function renderMain() {
    const p = selected();
    const [icon, label, title] = !p
      ? [I.copy, tr('Copy'), '']
      : p.deletedAt
        ? [I.restore, tr('Restore'), tr('Restore')]
        : PV.isLink(p)
          ? [I.openOut, tr('Open'), tr('Open in your browser (Ctrl+O)')]
          : [I.copy, tr('Copy'), tr('Copy prompt (Ctrl+Enter)')];
    $$('#dock [data-action="main"]').forEach((b) => {
      if (b.dataset.label !== label) {
        b.dataset.label = label;
        b.innerHTML = `${icon}<span>${label}</span>`;
      }
      b.title = title;
      b.disabled = !p;
    });
    // There's nothing selected on the home screen.
    $$('[data-pane=places] :is([data-action=main], .dock-sep:last-of-type)').forEach((x) => (x.hidden = state.view === 'home'));
    if (dock.mode === 'places' || dock.mode === 'search') dock.fit();
  }

  function dateFor(p) {
    if (state.view === 'recent') return p.lastUsedAt;
    if (state.view === 'trash') return p.deletedAt;
    if (state.view === 'archive') return p.archivedAt;
    if (settings().sort === 'created') return p.createdAt;
    return p.updatedAt;
  }

  function linkIconHtml(p) {
    const t = PV.linkType(p.linkType);
    const reading = state.reading.has(p.id) ? ' reading' : '';
    return p.icon
      ? `<span class="link-icon has-image${reading}"><img src="${esc(p.icon)}" alt="" draggable="false" /></span>`
      : `<span class="link-icon c-${t.color}${reading}">${I.type[t.id]}</span>`;
  }

  const flagsHtml = (p) => `${p.pinned ? tr`<span class="pinned" title="Pinned to the top">${I.pin}</span>` : ''}${p.archivedAt ? tr`<span class="archived" title="Archived">${I.archive}</span>` : ''}${p.favorite ? `<span class="fav">${I.starFill}</span>` : ''}`;

  const starsHtml = (n) => `<span class="stars" role="img" aria-label="${plural(n, 'star')}">${I.starFill.repeat(n)}</span>`;

  function linkRowHtml(p) {
    const t = PV.linkType(p.linkType);
    const meta = [];
    if (state.view !== `link:${t.id}`) meta.push(`<span class="cat"><span class="dot c-${t.color}"></span>${esc(t.name)}</span>`);
    if (p.rating) meta.push(starsHtml(p.rating));
    if (hereOnly(p)) meta.push(`<span class="here">${esc(hereOnly(p))}</span>`);
    if (p.tags.length) meta.push(`<span class="tg">${p.tags.map((x) => '#' + esc(x)).join('  ')}</span>`);
    return `${linkIconHtml(p)}<div class="link-row-text">
      <div class="row-title">${flagsHtml(p)}<span class="t">${esc(PV.displayTitle(p))}</span></div>
      <div class="row-sub"><span class="date">${esc(Links.hostOf(p.url))}</span><span class="snip">${esc(PV.snippet(p))}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join('')}</div>` : ''}</div>`;
  }

  function rowHtml(p) {
    if (PV.isLink(p)) return linkRowHtml(p);
    const cat = findCategory(p.categoryId);
    const showCat = cat && state.view !== `cat:${cat.id}`;
    const meta = [];
    if (showCat) meta.push(`<span class="cat"><span class="dot c-${cat.color}"></span>${esc(cat.name)}</span>`);
    if (settings().showBots && p.bot) meta.push(`<span class="bot">${esc(p.bot)}</span>`);
    if (p.tags.length) meta.push(`<span class="tg">${p.tags.map((t) => '#' + esc(t)).join('  ')}</span>`);
    if (hereOnly(p)) meta.push(`<span class="here">${esc(hereOnly(p))}</span>`);
    return `<div class="row-title">${flagsHtml(p)}<span class="t">${esc(PV.displayTitle(p))}</span></div>
      <div class="row-sub"><span class="date">${esc(PV.formatDate(dateFor(p)))}</span><span class="snip">${esc(
        PV.snippet(p) || tr('No additional text')
      )}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join('')}</div>` : ''}`;
  }

  function emptyListHtml() {
    let title = tr('No Prompts');
    let text = Mobile.on ? tr('Tap New to write one.') : tr('Press <kbd>Ctrl</kbd> <kbd>N</kbd> to write one.');
    if (state.query.trim()) {
      title = tr('No Results');
      text = tr`Nothing matches “${esc(state.query.trim())}”.`;
    } else if (state.view === 'trash') {
      title = tr('Nothing Here');
      text = tr`Deleted prompts and links stay here ${settings().keepDeleted ? tr`for ${settings().keepDeleted} days` : tr('until you empty it')}.`;
    } else if (state.view === 'archive') {
      title = tr('Nothing Archived');
      text = tr('Archive what you don’t need now but want to keep. Search still finds it.');
    } else if (state.view === 'favorites') {
      title = tr('No Favorites');
      text = tr('Click the star on a prompt or link to keep it here.');
    } else if (state.view === 'recent') {
      title = tr('Nothing Copied Yet');
      text = tr('Prompts you copy and links you open will show up here.');
    } else if (state.view.startsWith('tag:')) {
      title = tr('Nothing Here');
      text = tr('Nothing has this tag any more.');
    } else if (isLinkView(state.view)) {
      return tr`<div class="list-empty"><strong>No Links Yet</strong><span>Keep useful sites, tools and repositories here. ${Mobile.on ? tr('In your browser, tap Share and choose Ambren.') : tr('Copy a web address and press <kbd>Ctrl</kbd> <kbd>V</kbd>, or add one with <kbd>Ctrl</kbd> <kbd>L</kbd>.')}</span><button class="btn" data-action="add-link">${I.plus}Add Link</button></div>`;
    }
    return `<div class="list-empty"><strong>${title}</strong><span>${text}</span></div>`;
  }

  /* Rows are kept and moved, not redrawn, so that they can glide to their new places. */
  const rows = new Map(); // id -> { el, html, y, o }
  const lightY = spring(0, (y) => (els.highlight.style.transform = `translateY(${y}px)`));
  const lightH = spring(0, (h) => (els.highlight.style.height = h + 'px'));
  const lightO = spring(0, (o) => (els.highlight.style.opacity = o), 0.004);

  function rowFor(p) {
    let r = rows.get(p.id);
    if (!r) {
      const el = document.createElement('div');
      el.dataset.id = p.id;
      el.setAttribute('role', 'option');
      r = {
        el,
        y: spring(0, (y) => (el.style.transform = y ? `translateY(${y}px)` : '')),
        o: spring(1, (o) => (el.style.opacity = o >= 1 ? '' : o), 0.004)
      };
      rows.set(p.id, r);
    }
    const html = rowHtml(p);
    if (r.html !== html) {
      r.html = html;
      r.el.innerHTML = html;
      r.el.classList.add('row');
      r.el.classList.toggle('link-row', PV.isLink(p));
    }
    return r;
  }

  function moveHighlight(jump) {
    rows.forEach((r, id) => {
      const on = id === state.selectedId && !slim();
      r.el.classList.toggle('selected', on);
      r.el.setAttribute('aria-selected', String(on));
    });
    const at = shown.findIndex((p) => p.id === state.selectedId);
    if (at >= 0) {
      const o = { response: 0.28, jump: jump || lightO.x < 0.05 };
      lightY.to(tops[at], o);
      lightH.to(rowHeight(shown[at]), o);
    }
    lightO.to(at >= 0 ? 1 : 0, { response: 0.2, jump });
  }

  // Only the rows near what you see exist, so a list of thousands is as quick as a short one.
  // Rows of the same kind are equally high, so where each belongs can be worked out without drawing it.
  const AROUND = 700; // pixels above and below
  const GAP = 2;
  const heights = {}; // kind of row -> its height
  let shown = []; // what's in the list
  let tops = []; // where each row starts
  let firstList = true;

  function rowHeight(p) {
    const link = PV.isLink(p);
    const more = p.tags.length || (link ? p.rating || state.view !== `link:${p.linkType}` : p.categoryId && state.view !== `cat:${p.categoryId}`) || hereOnly(p) || (!link && p.bot && settings().showBots);
    const kind = `${link}${!!more}`;
    if (heights[kind]) return heights[kind];
    const el = document.createElement('div');
    el.className = link ? 'row link-row' : 'row';
    el.innerHTML = rowHtml(p);
    els.list.append(el);
    const h = el.offsetHeight;
    el.remove();
    if (h) heights[kind] = h; // 0 while the list itself isn't on the screen
    return h || 64;
  }

  function renderList() {
    const all = visible();
    const fixedOrder = ['recent', 'trash', 'archive'].includes(state.view);
    els.sortBtn.disabled = fixedOrder;
    els.sortBtn.title = fixedOrder ? tr('Sort') : tr`Sort: ${SORT_LABELS[settings().sort]}`;

    const query = state.query.trim();
    $('h1', els.listHeader).textContent = query ? (state.view === 'trash' ? tr('Deleted Results') : tr('Results')) : viewTitle(state.view);
    const canEmpty = state.view === 'trash' && all.length && !query;
    $('.sub', els.listHeader).innerHTML = canEmpty
      ? tr('<button class="btn" data-action="empty-trash">Empty</button>')
      : all.length || query ? esc(query ? plural(all.length, 'result') : countLabel(all)) : '';
    els.searchCount.textContent = query ? tr`${all.length.toLocaleString(tr.dates)} found` : '';

    const was = new Map(shown.map((p, i) => [p.id, tops[i]]));
    rows.forEach((r, id) => was.has(id) && was.set(id, was.get(id) + r.y.x));
    shown = all;
    let y = 8;
    tops = all.map((p) => {
      const top = y;
      y += rowHeight(p) + GAP;
      return top;
    });
    $('#list-size').style.height = `${y - 8}px`;
    const empty = $('.list-empty', els.list);
    if (empty) empty.remove();
    if (!all.length) els.list.insertAdjacentHTML('beforeend', emptyListHtml());

    drawRows(was);
    moveHighlight(firstList);
    firstList = false;
  }

  /** Draws the rows around what you see. `was` has the earlier places of all rows, to glide from. */
  function drawRows(was) {
    const { scrollTop, clientHeight } = els.list;
    const seen = (y) => y > scrollTop - 100 && y < scrollTop + (clientHeight || 700) + 100;
    let from = 0;
    while (from < shown.length - 1 && tops[from + 1] < scrollTop - AROUND) from++;
    let to = from;
    while (to < shown.length && tops[to] < scrollTop + (clientHeight || 700) + AROUND) to++;
    const near = shown.slice(from, to);
    const ids = new Set(near.map((p) => p.id));
    rows.forEach((r, id) => {
      if (ids.has(id)) return;
      r.y.set(0);
      r.el.remove();
      rows.delete(id);
    });
    let prev = els.highlight;
    let fresh = 0;
    near.forEach((p, i) => {
      const known = rows.has(p.id);
      const r = rowFor(p);
      const now = tops[from + i];
      if (prev.nextSibling !== r.el) prev.after(r.el);
      prev = r.el;
      r.el.style.top = `${now}px`;
      r.el.setAttribute('aria-posinset', from + i + 1);
      r.el.setAttribute('aria-setsize', shown.length);
      if (!known) {
        const on = p.id === state.selectedId && !slim();
        r.el.classList.toggle('selected', on);
        r.el.setAttribute('aria-selected', String(on));
      }
      if (!was || firstList) return;
      const before = was.get(p.id);
      if (before != null) {
        if (Math.abs(before - now) < 0.5 && !r.y.moving) return;
        if (!seen(before) && !seen(now)) r.y.set(0);
        else {
          // From far away it only comes from just outside.
          r.y.set(Math.max(-clientHeight, Math.min(clientHeight, before - now)));
          r.y.to(0, { response: 0.36 });
        }
      } else if (seen(now)) {
        r.o.set(0);
        r.y.set(10 + Math.min(fresh++, 6) * 5);
        r.o.to(1, { response: 0.3 });
        r.y.to(0, { response: 0.34 });
      }
    });
  }

  /* ---------- dragging rows into your own order ---------- */

  const gap = document.createElement('div');
  gap.className = 'row-gap';
  let gapAt = -1; // before which row it would land

  /** Shows where the row would land; `at` is where the mouse is, or null when it's over the dock. */
  function aimRow(p, at) {
    const box = els.list.getBoundingClientRect();
    const inside = at && at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom;
    gapAt = -1;
    if (inside) {
      if (at.y < box.top + 36) els.list.scrollTop -= 7;
      else if (at.y > box.bottom - 120 && at.y < box.bottom - 80) els.list.scrollTop += 7;
      const y = at.y - box.top + els.list.scrollTop;
      let i = shown.findIndex((x, n) => y < tops[n] + rowHeight(x) / 2);
      if (i < 0) i = shown.length;
      // What's pinned stays above what isn't.
      const pins = shown.filter((x) => x.pinned).length;
      i = p.pinned ? Math.min(i, pins) : Math.max(i, pins);
      const from = shown.indexOf(p);
      if (i !== from && i !== from + 1) gapAt = i;
    }
    if (gapAt < 0) {
      gap.remove();
      return;
    }
    if (!gap.isConnected) els.list.append(gap);
    gap.style.top = `${gapAt < shown.length ? tops[gapAt] - 2 : tops[gapAt - 1] + rowHeight(shown[gapAt - 1])}px`;
  }

  /** Puts it there. False when it's let go somewhere else. */
  function placeRow(p) {
    const i = gapAt;
    gapAt = -1;
    gap.remove();
    if (i < 0) return false;
    const was = new Map(state.lib.prompts.map((x) => [x.id, x.order]));
    PV.moveInOrder(state.lib, p.id, i < shown.length ? { before: shown[i].id } : { after: shown[i - 1].id });
    remember(tr('Moved'), () => {
      state.lib.prompts.forEach((x) => was.has(x.id) && (x.order = was.get(x.id)));
      return true;
    });
    scheduleSave();
    renderList();
    return true;
  }

  function applyCompact() {
    document.documentElement.classList.toggle('compact', settings().compact);
    Object.keys(heights).forEach((k) => delete heights[k]);
    renderList();
  }

  function longDate(ts) {
    return new Date(ts).toLocaleString(tr.dates, { dateStyle: 'long', timeStyle: 'short' });
  }

  function metaText(p) {
    if (p.deletedAt) return tr`Deleted ${longDate(p.deletedAt)}`;
    let s = tr`Edited ${longDate(p.updatedAt)}`;
    if (p.useCount) s += ` · ${PV.isLink(p) ? tr('Used') : tr('Copied')} ${p.useCount === 1 ? tr('once') : p.useCount.toLocaleString(tr.dates) + tr(' times')}`;
    return s;
  }

  function catPickerHtml(p) {
    const cat = findCategory(p.categoryId);
    const inner = cat
      ? `<span class="dot c-${cat.color}"></span><span class="name">${esc(cat.name)}</span>`
      : tr`<span class="dot"></span><span class="name muted">No Category</span>`;
    return tr`<button class="cat-picker" data-action="pick-category" title="Category">${inner}${I.chevronDown}</button>`;
  }

  let lastDetail = null; // what the detail shows

  function renderDetail() {
    const p = selected();
    syncPage();
    if (slim() && !state.openId) {
      // It's on its way out, and stays as it was until the next one comes.
      lastDetail = null;
      renderMain();
      return;
    }
    const same = lastDetail === state.selectedId;
    const scroller = $('.detail-scroll');
    const scrolled = same && scroller ? scroller.scrollTop : 0;
    drawDetail(p);
    renderMain();
    const body = $('.detail-body');
    if (body && same) $('.detail-scroll').scrollTop = scrolled;
    else if (body && lastDetail && !calm.matches) {
      // Only a short, soft change of the text. Nothing slides, so your eyes can stay where they are.
      body.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' });
    }
    lastDetail = state.selectedId;
  }

  const BACK = tr`<button class="icon-btn only-slim" data-action="close-page" title="Back" aria-label="Back">${I.back}</button>`;
  const SPEAK = tr`<button class="speak" data-action="speak" title="Speak instead of typing (Ctrl+M)">${I.mic}<span>Speak</span></button>`;

  const TOOLS = tr`<button class="icon-btn" data-action="check" title="Check this prompt" aria-label="Check">${I.gauge}</button>
         <button class="icon-btn" data-action="mark" title="Highlight the chosen words (Ctrl+Shift+H)" aria-label="Highlight">${I.marker}</button>
         <button class="icon-btn" data-action="checklist" title="Checklist (Ctrl+Shift+L)" aria-label="Checklist">${I.checklist}</button>`;

  const archiveBanner = (p) =>
    p.archivedAt && !p.deletedAt
      ? tr`<div class="trash-banner archive-banner">${I.archive}<span class="grow">Archived. It’s kept out of your lists, but search still finds it.</span><button class="btn" data-action="archive">Unarchive</button></div>`
      : '';

  function drawDetail(p) {
    state.editor = null;
    if (PV.isLink(p)) {
      renderLinkDetail(p);
      return;
    }
    if (!p && isLinkView(state.view)) {
      els.detail.innerHTML = tr`<div class="toolbar drag detail-toolbar">${BACK}</div>
        <div class="detail-empty"><strong>No Link Selected</strong><span>Pick a link on the left, or add a new one.</span>
        <button class="btn btn-primary btn-pill" data-action="add-link">${I.plus}Add Link</button></div>`;
      return;
    }
    if (!p) {
      const none = state.view === 'trash';
      els.detail.innerHTML = tr`<div class="toolbar drag detail-toolbar">${BACK}</div>
        <div class="detail-empty"><strong>No Prompt Selected</strong>
        <span>${none ? tr('Pick a deleted prompt to restore it.') : tr('Pick a prompt on the left, or write a new one.')}</span>
        ${none ? '' : tr`<button class="btn btn-primary btn-pill" data-action="new">${I.compose}New Prompt</button>`}</div>`;
      return;
    }
    const trash = !!p.deletedAt;
    const toolbarRight = trash
      ? tr`<button class="btn btn-danger" data-action="delete-forever">Delete</button>`
      : tr`${SPEAK}${TOOLS}<button class="icon-btn${p.favorite ? ' on' : ''}" data-action="toggle-fav" title="${
          p.favorite ? tr('Remove from Favorites') : tr('Add to Favorites')
        }" aria-pressed="${p.favorite}">${p.favorite ? I.starFill : I.star}</button>
         <button class="icon-btn" data-action="export-md" title="Export as Markdown (Ctrl+E)" aria-label="Export as Markdown">${I.exportDoc}</button>
         <button class="icon-btn" data-action="more" title="More" aria-label="More actions">${I.ellipsis}</button>`;

    const pages = studio.pagesHtml(p);
    pagesShown = pageNames(p);
    els.detail.classList.remove('checking');
    els.detail.innerHTML = tr`
      <div class="toolbar drag detail-toolbar">${BACK}
        ${trash ? '' : catPickerHtml(p)}
        <div class="spacer"></div>
        ${toolbarRight}
      </div>
      <aside id="check" aria-label="Check" hidden></aside>
      <div class="detail-scroll"><div class="detail-body">
        ${
          trash
            ? tr`<div class="trash-banner">${I.trash}<span class="grow">This prompt ${goneIn(p)}. Restore it to edit it.</span></div>`
            : archiveBanner(p)
        }
        <div class="meta calm${trash || settings().showAbout ? ' open' : ''}">${trash ? '' : tr`<button class="icon-btn facts" data-action="about" title="Date, words and characters" aria-label="Date, words and characters" aria-expanded="${settings().showAbout}">${I.info}</button>`}<span id="meta">${esc(metaText(p))}</span><span id="stats"></span>${p.bot ? tr`<button class="bot" data-action="pick-bot" title="The chatbot it works best with"${trash ? ' disabled' : ''}>${esc(p.bot)}</button>` : ''}${hereOnly(p) ? tr`<button class="here" data-action="share-here" title="Share it with your other device">${esc(hereOnly(p))}</button>` : ''}</div>
        <input class="title-input" id="title-input" placeholder="Title" aria-label="Title" ${trash ? 'readonly' : ''} />
        <button class="suggest" id="suggest" data-action="use-title" title="Use this title" hidden></button>
        <div class="tags-editor" id="tags-editor"></div>
        <div id="tag-ideas" hidden></div>
        ${pages}
        <div class="editor"><div class="mirror" aria-hidden="true"></div><textarea class="content-input" id="content-input" aria-label="Prompt" spellcheck="true" ${trash ? 'readonly' : ''}
          placeholder="Write your prompt here…&#10;&#10;Tip: type {{something}} to add a blank you fill in each time you copy."></textarea></div>
      </div></div>`;

    const title = $('#title-input');
    const content = $('#content-input');
    title.value = p.title;
    renderTags(p);
    editText(p);
    studio.bind(p);

    if (trash) return;

    title.addEventListener('input', () => {
      p.title = title.value;
      state.edited = p.id;
      dock.typing();
      logWriting(p);
      touch(p);
      renderList();
      renderSuggestion(p);
    });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        content.focus();
        content.setSelectionRange(0, 0);
      }
    });
  }

  /** Makes the text field work, for a prompt or for the note of a link. */
  function editText(p) {
    const { id } = p;
    const item = () => findPrompt(id) || p; // an import or an own window may have replaced it
    const field = $('#content-input');
    const link = PV.isLink(p);
    let pages = PV.pagesOf(p).length;
    state.editor = window.PVEditor.create($('.editor'), {
      item: () => (link ? item() : window.PVEditor.view(item(), studio.pageAt(item()))),
      simple: link,
      roles: () => settings().roleColors,
      extra: link ? null : studio.weak,
      onEdit(typed) {
        const now = item();
        state.edited = id;
        if (studio.newPages(now, pages)) {
          touch(now);
          renderList();
          return;
        }
        pages = PV.pagesOf(now).length;
        touch(now);
        logWriting(now);
        markSpot(now, field.value, field.selectionStart);
        if (typed) dock.typing();
        renderList();
        renderText(now);
        if (typed && !link) tips.look('wrote', now);
      },
      onFold: scheduleSave
    });
    field.addEventListener('focus', () => (field.dataset.used = '1'));
    renderText(p);
  }

  function typePickerHtml(p) {
    const t = PV.linkType(p.linkType);
    return `<span class="dot c-${t.color}"></span><span class="name">${esc(t.name)}</span>${I.chevronDown}`;
  }

  function renderLinkDetail(p) {
    const trash = !!p.deletedAt;
    els.detail.innerHTML = tr`
      <div class="toolbar drag detail-toolbar">${BACK}
        ${trash ? '' : tr`<button class="cat-picker" id="link-type" data-action="pick-link-type" title="Type">${typePickerHtml(p)}</button>`}
        <div class="spacer"></div>
        ${
          trash
            ? tr`<button class="btn btn-danger" data-action="delete-forever">Delete</button>`
            : tr`${SPEAK}<button class="icon-btn${p.favorite ? ' on' : ''}" data-action="toggle-fav" title="${
                p.favorite ? tr('Remove from Favorites') : tr('Add to Favorites')
              }" aria-pressed="${p.favorite}">${p.favorite ? I.starFill : I.star}</button>
               <button class="icon-btn" data-action="copy" title="Copy link (Ctrl+Enter)" aria-label="Copy link">${I.copy}</button>
               <button class="icon-btn" data-action="more" title="More" aria-label="More actions">${I.ellipsis}</button>`
        }
      </div>
      <div class="detail-scroll"><div class="detail-body">
        ${
          trash
            ? tr`<div class="trash-banner">${I.trash}<span class="grow">This link ${goneIn(p)}. Restore it to edit it.</span></div>`
            : archiveBanner(p)
        }
        <div class="meta" id="meta">${esc(metaText(p))}</div>
        <div class="link-head">
          <div id="link-icon">${linkIconHtml(p)}</div>
          <div class="link-head-text">
            <input class="title-input" id="title-input" aria-label="Title" ${trash ? 'readonly' : ''} />
            <button class="link-url" ${trash ? 'disabled' : 'data-action="open-link"'} title="${esc(p.url)}">${esc(p.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</button>
          </div>
        </div>
        ${trash ? '' : tr`<div class="rate" id="rate" role="radiogroup" aria-label="Rating">${rateHtml(p)}</div>`}
        <p class="link-desc" id="link-desc"></p>
        <div class="tags-editor" id="tags-editor"></div>
        <div class="editor link-note"><div class="mirror" aria-hidden="true"></div><textarea class="content-input" id="content-input" aria-label="Note" spellcheck="true" ${trash ? 'readonly' : ''}
          placeholder="${trash ? '' : tr('Add a note: what is it good for?')}"></textarea></div>
      </div></div>`;

    const title = $('#title-input');
    const note = $('#content-input');
    renderTags(p);
    editText(p);
    refreshLinkDetail(p);
    if (trash) return;

    title.addEventListener('input', () => {
      p.title = title.value;
      dock.typing();
      logWriting(p);
      touch(p);
      renderList();
    });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        note.focus();
      }
    });
  }

  const rateHtml = (p) =>
    [1, 2, 3, 4, 5]
      .map((n) => `<button data-action="rate" data-stars="${n}" role="radio" aria-checked="${p.rating === n}" class="${n <= p.rating ? 'on' : ''}" title="${plural(n, 'star')}" aria-label="${plural(n, 'star')}">${n <= p.rating ? I.starFill : I.star}</button>`)
      .join('');

  /** Choosing the same number of stars again takes them away. */
  function rate(p, stars) {
    if (!PV.isLink(p) || p.deletedAt) return;
    const n = p.rating === stars ? 0 : stars;
    undoable(p, n ? tr`Rated ${plural(n, 'star')}` : tr('Rating removed'), () => (p.rating = n), 'star');
  }

  /** Updates what a page visit can change, without touching a field the user is typing in. */
  function refreshLinkDetail(p) {
    const title = $('#title-input');
    if (selected() !== p || !title) return;
    title.placeholder = Links.titleFromUrl(p.url);
    if (document.activeElement !== title) title.value = p.title;
    $('#link-icon').innerHTML = linkIconHtml(p);
    const picker = $('#link-type');
    if (picker) picker.innerHTML = typePickerHtml(p);
    const desc = $('#link-desc');
    desc.textContent = p.description || (state.reading.has(p.id) ? tr('Reading page details…') : '');
    desc.classList.toggle('muted', !p.description);
    desc.hidden = !desc.textContent;
  }

  function renderTags(p) {
    const box = $('#tags-editor');
    if (!box) return;
    const trash = !!p.deletedAt;
    box.innerHTML =
      p.tags
        .map((t) =>
          trash
            ? `<span class="chip static">#${esc(t)}</span>`
            : tr`<span class="chip">#${esc(t)}<button data-action="remove-tag" data-tag="${esc(t)}" title="Remove tag" aria-label="Remove tag ${esc(
                t
              )}">${I.plus.replace('<path', '<path transform="rotate(45 12 12)"')}</button></span>`
        )
        .join('') + (trash ? '' : tr`<input class="tag-input" id="tag-input" placeholder="${p.tags.length ? tr('Add tag') : tr('Add tags…')}" aria-label="Add tag" spellcheck="false" />`);

    if (trash) return;
    const input = $('#tag-input');
    const commit = () => {
      const parts = input.value.split(',').map(PV.normalizeTag).filter(Boolean);
      if (!parts.length) {
        input.value = '';
        return false;
      }
      p.tags = PV.uniqueTags(p.tags.concat(parts));
      input.value = '';
      touch(p);
      studio.tagIdeas(p);
      if (sortByRule(p)) return true; // which drew everything again
      renderTags(p);
      renderNav();
      renderList();
      return true;
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (commit()) $('#tag-input').focus();
      } else if (e.key === 'Backspace' && !input.value && p.tags.length) {
        e.preventDefault();
        p.tags = p.tags.slice(0, -1);
        touch(p);
        renderTags(p);
        renderNav();
        renderList();
        $('#tag-input').focus();
      } else if (e.key === 'Escape') {
        input.value = '';
        input.blur();
      }
    });
    input.addEventListener('blur', () => {
      if (input.value.trim()) commit();
    });
    box.onclick = (e) => {
      if (e.target === box) input.focus();
    };
  }

  /**
   * The layer behind the text field: it gives the field its height, highlights blanks, and shows
   * the finished text while the blanks are being filled in.
   */
  function renderText(p) {
    if (!state.editor || selected() !== p) return;
    const fill = state.fill && state.fill.id === p.id ? state.fill : null;
    state.editor.draw(fill && !PV.isLink(p) ? previewHtml(pageText(p), fill.values, fill.blanks[fill.at].name) : undefined);
    const stats = $('#stats');
    if (stats) {
      const n = PV.textStats(pageText(p));
      stats.classList.toggle('over', Craft.tooLong(pageText(p), p.limit));
      stats.textContent = `${plural(n.words, 'word')} · ${plural(n.chars, 'character')} · ~${plural(n.tokens, 'token')}${p.limit ? tr` · at most ${p.limit.n.toLocaleString(tr.dates)} ${tr(p.limit.by)}` : ''}`;
    }
    renderSuggestion(p);
    if (!PV.isLink(p)) {
      studio.tagIdeas(p);
      studio.follow(p);
    }
  }

  /** A title made from the text, offered while there isn't one. */
  function renderSuggestion(p) {
    const b = $('#suggest');
    if (!b) return;
    const title = p.deletedAt || p.title.trim() ? '' : PV.suggestTitle(pageText(p));
    b.hidden = !title;
    b.dataset.title = title;
    b.innerHTML = tr`${I.type.ai}<span>${esc(title)}</span><small>Use as title</small>`;
  }

  const studio = window.PVStudio.create({
    esc,
    hud,
    plural,
    settings: () => settings(),
    save: () => scheduleSave(),
    lib: () => state.lib,
    find: (id) => findPrompt(id),
    selected: () => selected(),
    editor: () => state.editor,
    menu(items, anchor) {
      openMenu(items, anchor);
    },
    sheet: (o) => openSheet(o),
    touch,
    remember: (text, undo) => remember(text, undo),
    redraw() {
      renderDetail();
      renderList();
    },
    /** The length goal changed. */
    counted(p) {
      renderText(p);
    },
    tagged(p) {
      if (sortByRule(p)) return;
      renderTags(p);
      renderNav();
      renderList();
    }
  });
  /** The page of a prompt that you see, or saw last. */
  const pageText = (p) => PV.pageText(p, studio.pageAt(p));

  const pageNames = (p) => PV.pagesOf(p).map((x) => x.name).join('\n');
  let pagesShown = ''; // the tabs that are drawn

  const goneIn = (p) => {
    const days = PV.daysLeftInTrash(p, Date.now(), state.lib);
    return days === null ? tr('stays here until you delete it for good') : tr`will be deleted for good in ${plural(days, 'day')}`;
  };

  /** Which chatbot a prompt works best with. */
  function botItems(p) {
    const set = (bot) => {
      if (bot) p.bot = bot;
      else delete p.bot;
      touch(p);
      renderDetail();
      renderList();
    };
    const all = PV.BOTS.includes(p.bot) || !p.bot ? PV.BOTS : [p.bot, ...PV.BOTS];
    return [
      { heading: tr('Works Best With') },
      ...all.map((b) => ({ label: b, checked: p.bot === b, action: () => set(b) })),
      { label: tr('Another One…'), action: async () => {
        const name = await studio.askName(tr('Which chatbot?'), '', tr('Choose'));
        if (name) set(name.slice(0, 30));
      } },
      p.bot ? { sep: true } : null,
      p.bot ? { label: tr('No Chatbot'), action: () => set('') } : null
    ];
  }

  const pictureItems = () => [
    { label: tr('Adjust…'), icon: I.crop, action: adjustPicture },
    { label: tr('Another Picture…'), icon: I.image, action: choosePicture },
    { label: tr('Remove'), icon: I.trash, danger: true, action: removePicture }
  ];

  /* ---------- what's only on this device ---------- */

  /** What the mark says on something that isn't shared with every connected device; '' without one. */
  function hereOnly(p) {
    if (!devices) return '';
    const to = devices.targets();
    if (!to.length) return '';
    const cat = findCategory(p.categoryId);
    const off = to.filter((d) => (cat && cat.off) || window.PVSync.isApart(p, d.id));
    if (!off.length) return '';
    return off.length === to.length ? tr`Only on this ${Mobile.on ? tr('phone') : tr('computer')}` : tr`Not on ${off.map((d) => d.name).join(tr(' and '))}`;
  }

  /** Shares it after all: one, everything in its category, or everything. */
  function shareItem(p) {
    if (!p || p.deletedAt || !hereOnly(p)) return null;
    const cat = findCategory(p.categoryId);
    const share = (list) => {
      devices.targets().forEach((d) => list.forEach((x) => window.PVSync.setApart(x, d.id, false)));
      scheduleSave();
      renderAll();
      hud(tr`Shared with your ${Mobile.on ? tr('computer') : tr('phone')}`, 'check');
    };
    const label = tr`Share with My ${Mobile.on ? tr('Computer') : tr('Phone')}`;
    if (cat && cat.off) return { label: tr`Share with My Phone…`, icon: I.phone, action: () => openSettings('off-phone') };
    const apart = state.lib.prompts.filter((x) => !x.deletedAt && hereOnly(x) && !(findCategory(x.categoryId) || {}).off);
    const same = apart.filter((x) => x.categoryId === p.categoryId && PV.isLink(x) === PV.isLink(p));
    const icon = Mobile.on ? I.window : I.phone;
    if (apart.length < 2) return { label, icon, action: () => share([p]) };
    return {
      label: `${label}…`,
      icon,
      action: (pos) =>
        openMenu(
          [
            { label: tr('Only This One'), action: () => share([p]) },
            cat && same.length > 1 && same.length < apart.length ? { label: tr`Everything in “${short(cat.name)}”`, hint: String(same.length), action: () => share(same) } : null,
            { label: tr('Everything'), hint: String(apart.length), action: () => share([...apart, ...state.lib.categories]) }
          ],
          pos
        )
    };
  }

  function updateMeta(p) {
    const m = $('#meta');
    if (m && selected() === p) m.textContent = metaText(p);
  }

  /* ============================================================
     The home screen
     ============================================================ */

  function greeting(date) {
    const h = date.getHours();
    return h >= 5 && h < 12 ? tr('Good morning') : h >= 12 && h < 18 ? tr('Good afternoon') : tr('Good evening');
  }

  function cardHtml(p) {
    const link = PV.isLink(p);
    const kind = link ? PV.linkType(p.linkType) : findCategory(p.categoryId);
    const foot = link && p.rating ? starsHtml(p.rating) : kind ? `<span class="dot c-${kind.color}"></span><span class="clip">${esc(kind.name)}</span>` : '';
    return `<div class="home-card${link ? ' link' : ''}" data-id="${esc(p.id)}"><button class="open" data-action="home-open" data-id="${esc(p.id)}">
        ${link ? linkIconHtml(p) : ''}<span class="t">${esc(PV.displayTitle(p))}</span><span class="s">${esc(link ? Links.hostOf(p.url) : PV.snippet(p) || tr('No additional text'))}</span></button>
      <span class="foot">${foot}</span>
      <button class="icon-btn use" data-action="home-use" data-id="${esc(p.id)}" title="${link ? tr('Open in your browser') : tr('Copy')}" aria-label="${link ? tr('Open') : tr('Copy')} ${esc(PV.displayTitle(p))}">${link ? I.openOut : I.copy}</button></div>`;
  }

  const homeParts = new Map(); // id -> { el, html }

  const calendar = (() => {
    const el = document.createElement('section');
    const made = { el, view: null };
    homeParts.set('calendar', made);
    return {
      draw() {
        // It can only be made once it's on the page.
        if (!made.view) {
          made.view = window.PVCalendar.create(el, {
            days: () => state.lib.days,
            notes: () => state.lib.dayNotes,
            look: () => ({ goal: settings().goal, rest: settings().restDays }),
            onItem: (id) => openItem(findPrompt(id)),
            onRecap: recapSheet,
            onNote(day, text) {
              if (text.trim()) state.lib.dayNotes[day] = text.slice(0, Days.NOTE);
              else delete state.lib.dayNotes[day];
              scheduleSave();
            },
            // `made` leaves out what was only edited or copied then.
            itemsOn: (day, made) =>
              state.lib.prompts
                .filter((p) => !p.deletedAt && !PV.isEmptyPrompt(p) && (made ? [p.createdAt] : [p.createdAt, p.updatedAt, p.lastUsedAt]).some((t) => t && Days.key(t) === day))
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map((p) => ({ id: p.id, name: PV.displayTitle(p), color: (PV.isLink(p) ? PV.linkType(p.linkType) : findCategory(p.categoryId) || { color: 'gray' }).color }))
          });
        }
        made.view.draw();
      },
      close: () => made.view && made.view.close()
    };
  })();

  /** A month in numbers. */
  function recapSheet(month) {
    const r = Days.recap(state.lib.days, state.lib.uses, month, settings().restDays);
    const year = month.length === 4;
    const name = year ? tr`Your ${month}` : Days.dateOf(month + '-01').toLocaleDateString(tr.dates, { month: 'long', year: 'numeric' });
    const [copied, written, saved, tidied] = r.counts;
    const most = r.most && findPrompt(r.most.id);
    const top = year ? r.top.map((t) => ({ ...t, p: findPrompt(t.id) })).filter((t) => t.p) : [];
    // Each week is a column, like in the calendar.
    const squares = year && r.active ? `<div class="year-squares" aria-hidden="true">${Days.yearWeeks(Number(month), window.PVCalendar.firstDay).flat().map((k) => (k ? `<i class="sq" data-level="${Days.level(state.lib.days[k])}"></i>` : '<i></i>')).join('')}</div>` : '';
    const facts = [
      year && r.month && [tr('Busiest month'), Days.dateOf(r.month + '-01').toLocaleDateString(tr.dates, { month: 'long' }), ''],
      !year && most && [tr('Most used'), PV.displayTitle(most), tr`copied ${plural(r.most.times, 'time')}`],
      r.busiest && [tr('Busiest day'), Days.dateOf(r.busiest).toLocaleDateString(tr.dates, { weekday: 'long', month: 'short', day: 'numeric' }), window.PVCalendar.summary(state.lib.days[r.busiest])],
      r.longest > 1 && [tr('Longest row'), plural(r.longest, 'day'), '']
    ].filter(Boolean);
    openSheet({
      wide: year,
      html: `<div class="recap"><h2>${esc(name)}</h2><p>${r.active ? tr`You used Ambren on ${plural(r.active, 'day')}.` : year ? tr('Nothing was kept from this year.') : tr('Nothing was kept from this month.')}</p>
        ${squares}<div class="recap-numbers">${[[copied, 'copied'], [written, 'written'], [saved, 'saved'], [tidied, 'organized']].map(([n, w]) => `<div><b>${n.toLocaleString(tr.dates)}</b><span>${tr(w, n === 1 && 'one')}</span></div>`).join('')}</div>
        ${facts.map(([a, b, c]) => `<div class="recap-fact"><span>${a}</span><strong>${esc(b)}</strong><small>${esc(c)}</small></div>`).join('')}
        ${top.length ? tr`<h3>Your most used</h3><ol class="recap-top">${top.map((t) => `<li><span>${esc(PV.displayTitle(t.p))}</span><i style="--much: ${t.times / top[0].times}"></i><small>${plural(t.times, 'time')}</small></li>`).join('')}</ol>` : ''}</div>`,
      actions: [{ label: tr('Done'), value: 'ok', primary: true }]
    });
  }

  /** In the first week of a month, last month is offered in numbers; around New Year, the whole year. */
  function recapOffer() {
    const now = new Date();
    const y = String(now.getMonth() === 11 && now.getDate() >= 26 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : '');
    if (y && settings().yearSeen < y && Days.recap(state.lib.days, state.lib.uses, y).active >= 7)
      return tr`<button class="home-wide" data-action="recap" data-month="${y}">${I.sparkle}<span class="grow"><strong>Your ${y} in numbers</strong><span class="s">Your most used prompts, your busiest month and more</span></span></button>`;
    if (now.getDate() > 7) return '';
    const month = Days.key(new Date(now.getFullYear(), now.getMonth() - 1, 1, 12)).slice(0, 7);
    if (settings().recapSeen >= month || Days.recap(state.lib.days, state.lib.uses, month).active < 3) return '';
    return tr`<button class="home-wide" data-action="recap" data-month="${month}">${I.sparkle}<span class="grow"><strong>${esc(Days.dateOf(month + '-01').toLocaleDateString(tr.dates, { month: 'long' }))} in numbers</strong><span class="s">Your most used prompt, your busiest day and more</span></span></button>`;
  }

  /** Remembers that something was done today: 'copied', 'written', 'saved' or 'tidied'. */
  function log(kind, many) {
    Days.add(state.lib.days, kind, Date.now(), many);
  }

  const wroteIn = new Set(); // a prompt counts once a day, not once a letter
  function logWriting(p) {
    const key = Days.key(Date.now()) + p.id;
    if (wroteIn.has(key)) return;
    wroteIn.add(key);
    log('written');
  }

  const HERE = Mobile.on ? 'phone' : 'computer';

  /** Remembers the exact spot, to go on from the home screen. `field` may have folded sections. */
  function markSpot(p, value, at, page = studio.pageAt(p)) {
    settings().lastWrite = { id: p.id, ...(p.paged && page ? { page } : {}), at, words: value.slice(Math.max(0, at - 160), at).replace(window.PVWriting.FOLD, ''), when: Date.now(), on: HERE };
  }

  const cards = (list) => `<div class="home-cards">${list.map(cardHtml).join('')}</div>`;

  /** The HTML of one part of the home screen; '' when there's nothing to show in it. */
  const HOME = {
    search: () => tr`<button class="home-search" data-action="search">${I.search}<span>Search prompts and links</span><kbd>Ctrl</kbd><kbd>F</kbd></button>`,
    recent: (h) => homePart(tr('Use Again'), h.recent, 'recent') + homePart(h.recent.length ? tr('More Prompts') : tr('Your Prompts'), h.fresh, 'all'),
    favorites: (h) => homePart(tr('Favorites'), h.favorites, 'favorites'),
    links: (h) => homePart(h.links.some((p) => p.rating) ? tr('Best Links') : tr('Links'), h.links, 'links'),
    writing() {
      const w = settings().lastWrite;
      const p = w && findPrompt(w.id);
      if (!p || p.deletedAt || p.archivedAt || !p.content.trim()) return '';
      const words = w.words.split('\n').pop().trim() || w.words.trim();
      return `<h2>${w.on === HERE ? tr('Continue Writing') : tr`Continue from Your ${w.on === 'phone' ? tr('Phone') : tr('Computer')}`}</h2><button class="home-wide" data-action="home-continue">${I.compose}<span class="grow"><strong>${esc(PV.displayTitle(p))}</strong><span class="end"><bdi>${esc(words)}</bdi><i></i></span></span><small>${esc(PV.formatDate(w.when || p.updatedAt))}</small></button>`;
    },
    daily() {
      const p = PV.dailyPrompt(state.lib, Date.now());
      if (!p) return '';
      return tr`<h2>Prompt of the Day</h2><div class="home-wide daily home-card" data-id="${esc(p.id)}"><button class="open" data-action="home-open" data-id="${esc(p.id)}">${I.sparkle}<span class="grow"><strong>${esc(PV.displayTitle(p))}</strong><span class="s">${esc(PV.snippet(p) || tr('No additional text'))}</span></span></button><button class="btn btn-primary btn-pill" data-action="home-use" data-id="${esc(p.id)}">${I.copy}Copy</button></div>`;
    },
    categories(h, counts) {
      const cats = state.lib.categories
        .map((c) => `<button class="chip-btn" data-action="home-view" data-view="cat:${esc(c.id)}"><span class="dot c-${c.color}"></span>${esc(c.name)}<small>${counts.cat[c.id]}</small></button>`)
        .join('');
      return cats ? tr`<h2>Categories</h2><div class="home-cats">${cats}</div>` : '';
    }
  };
  const homePart = (title, list, view) => (list.length ? tr`<h2>${title}<button data-action="home-view" data-view="${view}">Show All</button></h2>${cards(list)}` : '');

  const meHtml = () => (settings().picture ? `<img src="${esc(settings().picture)}" alt="" draggable="false" />` : I.person);
  const drawMe = (el) => {
    el.classList.toggle('none', !settings().picture);
    el.innerHTML = meHtml();
  };

  function renderHome() {
    const on = state.view === 'home';
    const fresh = on && els.home.hidden;
    $('#app').classList.toggle('at-home', on);
    els.home.hidden = !on;
    if (!on) return;
    const now = new Date();
    const parts = settings().home;
    const h = PV.homeSections(state.lib, parts);
    const counts = PV.countViews(state.lib);
    const name = settings().name.trim();
    const all = [
      { id: 'top', html: tr`<header><button class="me" data-action="home-picture" title="${settings().picture ? tr('Change your picture') : tr('Add your picture')}" aria-label="Your picture">${meHtml()}</button><div class="hello"><h1>${greeting(now)}${name ? `, ${esc(name)}` : ''}</h1><p>${esc(now.toLocaleDateString(tr.dates, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${plural(h.prompts, 'prompt')} · ${plural(h.saved, 'link')}</p></div><button class="icon-btn" data-action="home-arrange" title="Arrange home" aria-label="Arrange home">${I.sliders}</button></header>` },
      { id: 'update', html: updateCard() },
      { id: 'recap', html: recapOffer() },
      ...parts.filter((x) => !x.off).map(({ id }) => ({ id, html: id === 'calendar' ? null : HOME[id](h, counts) })),
      { id: 'empty', html: h.prompts + h.saved ? '' : tr('<section class="home-empty"><p>Nothing here yet. Write your first prompt, or paste a web address.</p></section>') }
    ];
    const body = $('.home-body', els.home);
    const shown = all.filter((x) => x.html !== '').map((x) => {
      if (!homeParts.has(x.id)) homeParts.set(x.id, { el: document.createElement('section') });
      const part = homeParts.get(x.id);
      part.el.dataset.part = x.id;
      if (x.html !== null && x.html !== part.html) part.el.innerHTML = part.html = x.html; // only what changed is drawn again
      return part.el;
    });
    if (shown.length !== body.children.length || shown.some((el, i) => body.children[i] !== el)) body.replaceChildren(...shown);
    if (homeParts.get('calendar').el.isConnected) calendar.draw();
    if (!fresh) return;
    calendar.close();
    $('.home-scroll', els.home).scrollTop = 0;
    if (!calm.matches && document.documentElement.dataset.ready) body.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  }

  /** Opens what you were writing, with the cursor where you stopped. */
  function continueWriting() {
    const w = settings().lastWrite;
    if (w) studio.goTo({ id: w.id }, w.page || 0);
    openItem(w && findPrompt(w.id));
    if (!state.editor || !w) return;
    const { field } = state.editor;
    const at = Math.min(w.at, field.value.length);
    field.focus({ preventScroll: true });
    field.setSelectionRange(at, at);
    const y = state.editor.heightAt(at);
    const scroller = $('.detail-scroll');
    scroller.scrollTop += y - scroller.getBoundingClientRect().top - scroller.clientHeight * 0.4;
  }

  /** Goes from the home screen to an item in its list. */
  function openItem(p, card) {
    if (!p) return;
    const grow = card && !calm.matches && growFrom(card);
    toPage(p, state.view);
    if (grow && slim()) {
      // The card itself is the movement.
      els.detail.style.transition = 'none';
      setTimeout(() => (els.detail.style.transition = ''), 60);
    }
    state.view = PV.isLink(p) ? 'links' : 'all';
    changeSelection(p.id);
    renderAll();
    showSelected();
    if (grow) grow();
  }

  /** A card that becomes the page you open. Call it before the page is there, and what it gives after. */
  function growFrom(card) {
    const from = card.getBoundingClientRect();
    const title = $('.t, strong', card);
    const at = title && title.getBoundingClientRect();
    const sheet = document.createElement('div');
    sheet.className = 'growing';
    if (title) {
      const name = document.createElement('span');
      name.textContent = title.textContent;
      name.style.cssText = `left: ${at.left - from.left}px; top: ${at.top - from.top}px; max-width: ${at.width}px`;
      sheet.append(name);
    }
    const box = (r, round) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: round });
    return () => {
      const to = els.detail.getBoundingClientRect();
      const how = { duration: 300, easing: 'cubic-bezier(0.22, 0.9, 0.26, 1)', fill: 'both' };
      els.overlay.append(sheet);
      sheet.animate([box(from, '14px'), box(to, '0px')], how);
      if (title) sheet.firstChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'both' });
      sheet.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { ...how, easing: 'linear' }).finished.finally(() => sheet.remove());
      els.detail.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], how.duration); // under the card, until it's there
      $('#list-pane').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    };
  }

  function useFromHome(p) {
    if (!p) return;
    if (PV.isLink(p)) openLink(p);
    else {
      if (PV.extractVariables(p.content).length) openItem(p); // the blanks appear in the text
      copyPrompt(p);
    }
  }

  function homeMenuItems(p) {
    const link = PV.isLink(p);
    return [
      { label: link ? tr('Open in Browser') : tr('Copy Prompt'), icon: link ? I.openOut : I.copy, action: () => useFromHome(p) },
      link ? { label: tr('QR Code…'), icon: I.qr, action: () => qrSheet(p) } : null,
      link ? { label: tr('Copy Link'), icon: I.copy, action: () => copyPrompt(p) } : { label: tr('Open in Its Own Window'), icon: I.window, pc: true, action: () => openOwn(p) },
      sendItem(p),
      { label: tapCopies(p) ? tr('Open') : tr('Show in the List'), icon: tapCopies(p) ? I.compose : I.list, action: () => openItem(p) },
      { sep: true },
      { label: p.favorite ? tr('Remove from Favorites') : tr('Add to Favorites'), icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      { label: tr('Archive', 'do'), icon: I.archive, action: () => toggleArchive(p) }
    ].filter(Boolean);
  }

  /* ============================================================
     Actions on prompts
     ============================================================ */

  function createPrompt() {
    closeMenu();
    if (state.sheet) return;
    const was = state.view;
    if (['home', 'trash', 'recent', 'archive'].includes(state.view) || isLinkView(state.view)) state.view = 'all';
    const fields = {};
    const from = was;
    if (state.view.startsWith('cat:')) fields.categoryId = state.view.slice(4);
    if (state.view.startsWith('tag:')) fields.tags = [state.view.slice(4)];
    if (state.view === 'favorites') fields.favorite = true;
    endSearch(false);
    const p = PV.newPrompt(fields);
    state.lib.prompts.unshift(p);
    changeSelection(p.id);
    toPage(p, from);
    scheduleSave();
    renderAll();
    els.list.scrollTop = 0;
    const t = $('#title-input');
    if (t) t.focus({ preventScroll: true });
  }

  /**
   * Does something to one item and offers to undo it. fn() must only change the item itself.
   * Undoing also brings back the view and selection you had.
   */
  function undoable(p, text, fn, icon) {
    const { categoryId, favorite, deletedAt, archivedAt, linkType, typeLocked, rating, updatedAt } = p;
    const { pinned } = p;
    const was = { categoryId, favorite, deletedAt, archivedAt, updatedAt, ...(PV.isLink(p) ? { linkType, typeLocked, rating } : {}) };
    const view = state.view;
    const id = state.selectedId;
    fn();
    log('tidied');
    const after = p.updatedAt;
    remember(text, () => {
      const now = findPrompt(p.id); // an import may have replaced it
      if (!now) return false;
      const edited = now.updatedAt !== after ? { updatedAt: now.updatedAt } : {};
      Object.assign(now, was, edited);
      if (pinned) now.pinned = true;
      else delete now.pinned;
      if (!findCategory(now.categoryId)) now.categoryId = null;
      if (!view.startsWith('cat:') || findCategory(view.slice(4))) state.view = view;
      changeSelection(findPrompt(id) ? id : now.id);
      return true;
    });
    scheduleSave();
    ensureSelection();
    renderAll();
    hud(text, icon || 'move', true);
  }

  /** undo() puts the library back and returns false if there's nothing left to put back. */
  function remember(text, undo) {
    state.past.push({ text, undo });
    if (state.past.length > 50) state.past.shift();
  }

  /** Takes back the last thing, or the last few. */
  function undoLast(steps = 1) {
    let last = null;
    while (steps > 0 && state.past.length) {
      const entry = state.past.pop();
      if (!entry.undo()) continue;
      last = entry;
      steps--;
    }
    if (!last) {
      if (dock.mode === 'note') dock.settle();
      return false;
    }
    if (state.searching) endSearch(false);
    scheduleSave();
    ensureSelection();
    renderAll();
    showSelected();
    hud(tr`Undone: ${last.text}`, 'undo', state.past.length > 0);
    return true;
  }

  function historyMenuItems() {
    return [
      { heading: tr('Undo Back To') },
      ...state.past
        .slice(-12)
        .reverse()
        .map((h, i) => ({ label: h.text, icon: I.undo, hint: i ? '' : 'Ctrl+Z', action: () => undoLast(i + 1) }))
    ];
  }

  /* ---------- quick look ---------- */

  function peekHtml(p) {
    const link = PV.isLink(p);
    const cat = findCategory(p.categoryId);
    const label = link ? PV.linkType(p.linkType) : cat;
    const values = state.varValues.get(p.id) || {};
    const note = link ? [p.description, p.content].filter(Boolean).map(esc).join('\n\n') : previewHtml(pageText(p), values);
    return tr`<div class="peek-head">${link ? linkIconHtml(p) : ''}<div class="grow"><h2>${esc(PV.displayTitle(p))}</h2>
        <div class="meta">${label ? `<span class="cat"><span class="dot c-${label.color}"></span>${esc(label.name)}</span>` : ''}${
          link ? `<span>${esc(Links.hostOf(p.url))}</span>` : ''
        }${p.tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</div></div>
        <button class="btn btn-primary btn-pill" data-action="main">${p.deletedAt ? I.restore + tr('Restore') : link ? I.openOut + tr('Open') : I.copy + tr('Copy')}</button>
        <button class="icon-btn" data-action="peek" title="Close (Space)" aria-label="Close">${I.close}</button></div>
      <div class="peek-text scroll" tabindex="-1">${note || tr('<span class="muted">No additional text</span>')}</div>`;
  }

  /** Shows the selected item large, or puts it away again. */
  function togglePeek() {
    if (state.peek) {
      closePeek();
      return;
    }
    const p = selected();
    if (!p || state.sheet || state.fill) return;
    closeMenu();
    const el = document.createElement('div');
    el.className = 'peek-scrim';
    el.innerHTML = tr`<div class="peek" role="dialog" aria-modal="true" aria-label="Quick look"></div>`;
    const panel = el.firstElementChild;
    panel.innerHTML = peekHtml(p);
    el.addEventListener('mousedown', (e) => {
      if (e.target === el) closePeek();
    });
    els.overlay.append(el);
    state.peek = { el, panel, id: p.id, at: performance.now() };
    $('.peek-text', panel).focus({ preventScroll: true });
    movePeek(panel, false);
  }

  /** It grows out of the item's row and shrinks back into it. */
  function movePeek(panel, away) {
    const r = rows.get(state.selectedId);
    const from = r && r.el.isConnected ? r.el.getBoundingClientRect() : els.list.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    const small = calm.matches
      ? { opacity: 0 }
      : {
          opacity: 0,
          transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${Math.max(0.2, from.width / to.width)})`
        };
    const frames = [small, { opacity: 1, transform: 'none' }];
    return panel.animate(away ? frames.reverse() : frames, {
      duration: calm.matches ? 80 : away ? 190 : 300,
      easing: away ? 'cubic-bezier(0.5, 0, 0.8, 0.4)' : 'cubic-bezier(0.2, 0.95, 0.3, 1)',
      fill: 'forwards'
    });
  }

  function closePeek() {
    const { el, panel } = state.peek;
    state.peek = null;
    el.classList.add('closing');
    movePeek(panel, true).finished.then(() => el.remove(), () => el.remove());
    els.list.focus({ preventScroll: true });
  }

  /** After the selection or the item changed. */
  function drawPeek() {
    const p = selected();
    if (!state.peek) return;
    if (!p) {
      closePeek();
      return;
    }
    const fresh = state.peek.id !== p.id;
    state.peek.id = p.id;
    state.peek.panel.innerHTML = peekHtml(p);
    const text = $('.peek-text', state.peek.panel);
    text.focus({ preventScroll: true });
    if (fresh && !calm.matches) text.animate([{ opacity: 0.55 }, { opacity: 1 }], 130);
  }

  /** Opens something at random: a link while looking at links, otherwise a prompt. */
  function surprise() {
    const links = isLinkView(state.view);
    const pool = state.lib.prompts.filter((p) => !p.deletedAt && !p.archivedAt && PV.isLink(p) === links && p.id !== state.selectedId);
    if (!pool.length) {
      hud(tr('Nothing else to show yet'), 'warn');
      return;
    }
    const p = pool[Math.floor(Math.random() * pool.length)];
    endSearch(false);
    state.view = links ? 'links' : 'all';
    changeSelection(p.id);
    renderAll();
    showSelected();
    hud(short(PV.displayTitle(p)), 'dice');
  }

  /* ---------- milestones ---------- */

  let partyTimer = null;

  /** A small party for the 100th prompt and such. Waits until you're done typing. */
  function celebrate() {
    if (state.welcome) return;
    const now = PV.reachedMilestones(state.lib);
    const seen = settings().milestones;
    if (!seen) {
      settings().milestones = now; // what was there before isn't news
      return;
    }
    if (now.items <= seen.items && now.copies <= seen.copies) return;
    clearTimeout(partyTimer);
    if (dock.mode !== 'places' || state.sheet || state.peek || isEditable(document.activeElement) || $('#intro') || !document.documentElement.dataset.ready) {
      partyTimer = setTimeout(celebrate, 1500);
      return;
    }
    const items = now.items > seen.items;
    settings().milestones = { items: Math.max(now.items, seen.items), copies: Math.max(now.copies, seen.copies) };
    dirty = true;
    saveTimer = setTimeout(flush, 350);
    hud(items ? tr`${now.items.toLocaleString(tr.dates)} prompts and links saved!` : tr`${now.copies.toLocaleString(tr.dates)} prompts copied!`, 'party');
    confetti();
  }

  function confetti() {
    if (calm.matches) return;
    const r = $('#dock').getBoundingClientRect();
    for (let i = 0; i < 44; i++) {
      const bit = document.createElement('i');
      bit.className = `confetti c-${PV.COLORS[i % (PV.COLORS.length - 1)]}`;
      bit.style.left = `${r.left + r.width / 2}px`;
      bit.style.top = `${r.top + r.height / 2}px`;
      els.overlay.append(bit);
      const x = (Math.random() - 0.5) * 520;
      const y = -120 - Math.random() * 260;
      const turn = (Math.random() - 0.5) * 900;
      bit.animate(
        [
          { transform: 'none', opacity: 1, easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)' },
          { transform: `translate(${x * 0.8}px, ${y}px) rotate(${turn * 0.6}deg)`, opacity: 1, offset: 0.38, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
          { transform: `translate(${x}px, ${y + 420}px) rotate(${turn}deg)`, opacity: 0 }
        ],
        { duration: 1500 + Math.random() * 700 }
      ).finished.then(() => bit.remove(), () => bit.remove());
    }
  }

  function duplicatePrompt(p) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    const now = Date.now();
    const copy = PV.newPrompt(
      {
        title: p.title.trim() ? tr`${p.title} copy` : '',
        content: p.content,
        ...(p.paged ? { paged: true } : {}),
        ...(p.bot ? { bot: p.bot } : {}),
        ...(p.limit ? { limit: { ...p.limit } } : {}),
        categoryId: p.categoryId,
        tags: p.tags.slice(),
        favorite: p.favorite
      },
      now
    );
    if (PV.isEmptyPrompt(copy)) return;
    const i = state.lib.prompts.indexOf(p);
    state.lib.prompts.splice(i + 1, 0, copy);
    log('saved');
    changeSelection(copy.id);
    if (state.openId) toPage(copy, state.from);
    scheduleSave();
    ensureSelection();
    renderAll();
    hud(tr('Duplicated'));
  }

  function neighbourAfterRemoving(p) {
    const list = visible();
    const i = list.findIndex((x) => x.id === p.id);
    if (i === -1) return state.selectedId;
    const next = list[i + 1] || list[i - 1];
    return next ? next.id : null;
  }

  function trashPrompt(p) {
    if (!p || p.deletedAt) return;
    const nextId = state.selectedId === p.id ? neighbourAfterRemoving(p) : state.selectedId;
    if (PV.isEmptyPrompt(p)) {
      state.lib.prompts = state.lib.prompts.filter((x) => x !== p);
      state.selectedId = nextId;
      scheduleSave();
      renderAll();
      return;
    }
    undoable(p, tr`Deleted “${short(PV.displayTitle(p))}”`, () => {
      p.deletedAt = Date.now();
      changeSelection(nextId);
    }, 'trash');
  }

  function restorePrompt(p) {
    if (!p || !p.deletedAt) return;
    const nextId = state.view === 'trash' ? neighbourAfterRemoving(p) : p.id;
    undoable(p, tr('Restored'), () => {
      p.deletedAt = null;
      changeSelection(nextId);
    });
  }

  async function deleteForever(p) {
    if (!p) return;
    const ok = await confirmSheet({
      title: tr`Delete “${PV.displayTitle(p)}” for good?`,
      message: tr('You can’t undo this.'),
      confirm: tr('Delete'),
      danger: true
    });
    if (!ok) return;
    const nextId = neighbourAfterRemoving(p);
    state.lib.prompts = state.lib.prompts.filter((x) => x !== p);
    state.selectedId = nextId;
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function emptyTrash() {
    const n = state.lib.prompts.filter((p) => p.deletedAt).length;
    if (!n) return;
    const ok = await confirmSheet({
      title: tr`Delete ${plural(n, 'item')} for good?`,
      message: tr('Everything in Recently Deleted will be removed. You can’t undo this.'),
      confirm: tr('Empty'),
      danger: true
    });
    if (!ok) return;
    state.lib.prompts = state.lib.prompts.filter((p) => !p.deletedAt);
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  function toggleFavorite(p) {
    if (!p || p.deletedAt) return;
    undoable(p, p.favorite ? tr('Removed from Favorites') : tr('Added to Favorites'), () => (p.favorite = !p.favorite), 'star');
  }

  function togglePin(p) {
    if (!p) return;
    undoable(p, p.pinned ? tr('Unpinned') : tr('Pinned to the top'), () => (p.pinned ? delete p.pinned : (p.pinned = true)), 'pin');
  }

  function setCategory(p, categoryId) {
    if (!p) return;
    if (p.categoryId === categoryId) return;
    state.edited = null; // chosen by hand, so the rules leave it alone
    const cat = findCategory(categoryId);
    undoable(p, cat ? tr`Moved to ${short(cat.name)}` : tr('Moved to Uncategorized'), () => {
      p.categoryId = categoryId;
      p.updatedAt = Date.now();
    });
  }

  function removeTagFromPrompt(p, tag) {
    const before = p.tags.length;
    const was = p.tags;
    p.tags = p.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
    if (p.tags.length === before) return;
    remember(tr`Removed #${tag}`, () => {
      const now = findPrompt(p.id);
      if (now) now.tags = [...new Set([...was, ...now.tags])];
      return !!now;
    });
    touch(p);
    renderTags(p);
    renderNav();
    if (state.view.startsWith('tag:') && ensureSelection()) renderDetail();
    renderList();
    hud(tr`Removed #${short(tag)}`, 'undo', true);
  }

  /** Puts an item away without deleting it, or brings it back. */
  function toggleArchive(p) {
    if (!p || p.deletedAt || PV.isEmptyPrompt(p)) return;
    const away = !p.archivedAt;
    const stays = !away === (state.view !== 'archive'); // it's still in the list you're looking at
    const next = state.selectedId === p.id && !stays ? neighbourAfterRemoving(p) : state.selectedId;
    undoable(p, away ? tr`Archived “${short(PV.displayTitle(p))}”` : tr('Back from the archive'), () => {
      p.archivedAt = away ? Date.now() : null;
      changeSelection(next);
    }, 'archive');
  }

  /* ---------- the user's own sorting rules ---------- */

  const placeName = (to) => (to.startsWith('link:') ? PV.linkType(to.slice(5)).name : findCategory(to.slice(4)).name);

  function putIn(p, to) {
    if (to.startsWith('link:')) p.linkType = to.slice(5);
    else p.categoryId = to.slice(4);
  }

  /** Moves an item if one of the rules says so. True when it did. */
  function sortByRule(p) {
    const to = PV.sortedPlace(state.lib, p);
    if (!to) return false;
    undoable(p, tr`Sorted into ${short(placeName(to))}`, () => putIn(p, to), 'folder');
    return true;
  }

  /** Rules about words wait until you're done with a prompt. */
  function sortEdited(p) {
    if (state.edited !== p.id) return false;
    state.edited = null;
    const to = !PV.isEmptyPrompt(p) && PV.sortedPlace(state.lib, p);
    if (!to) return false;
    putIn(p, to);
    const text = tr`Sorted “${short(PV.displayTitle(p))}” into ${short(placeName(to))}`;
    const was = PV.isLink(p) ? { linkType: p.linkType } : { categoryId: null };
    remember(text, () => {
      const now = findPrompt(p.id);
      if (now) Object.assign(now, was);
      return !!now;
    });
    scheduleSave();
    renderNav();
    hud(text, 'folder', true);
    return true;
  }

  /** Goes through everything that isn't filed yet. */
  function sortEverything() {
    const moved = [];
    state.lib.prompts.forEach((p) => {
      const to = PV.sortedPlace(state.lib, p);
      if (!to) return;
      moved.push({ id: p.id, was: PV.isLink(p) ? { linkType: p.linkType } : { categoryId: p.categoryId } });
      putIn(p, to);
    });
    if (!moved.length) {
      hud(tr('Everything is already sorted'));
      return;
    }
    const text = tr`Sorted ${plural(moved.length, 'item')}`;
    remember(text, () => moved.filter(({ id, was }) => findPrompt(id) && Object.assign(findPrompt(id), was)).length > 0);
    scheduleSave();
    ensureSelection();
    renderAll();
    hud(text, 'folder', true);
  }

  /* ---------- a prompt in its own window ---------- */

  // This page keeps the library. The other windows show one prompt each and send what you change in it.
  const owns = new Map(); // the prompt's id -> { sent, seen }: what it was told, and the last change that came from it

  async function openOwn(p) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    if (!owns.has(p.id)) owns.set(p.id, { sent: '', seen: 0 });
    try {
      await api.own.open(p.id, PV.displayTitle(p));
    } catch (err) {
      console.error(err);
      owns.delete(p.id);
      hud(tr('Couldn’t open a window'), 'warn');
    }
  }

  function ownLook() {
    const { palette, custom, glass, round, schedule, black } = settings();
    return { palette, custom, glass, round, schedule, black };
  }

  /** Brings back the windows that were open when the app was last used. */
  async function reopenOwns() {
    const ids = await api.own.leftOpen().catch(() => []);
    for (const id of ids) await openOwn(findPrompt(id));
  }

  /* ---------- the quick bar, the dock on the desktop and the taskbar ---------- */

  const live = (p) => !p.deletedAt && !p.archivedAt && !PV.isEmptyPrompt(p);

  /** The quick bar asks for this each time it comes up. */
  function tellBar() {
    const prompts = state.lib.prompts.filter(live).map(({ icon, ...p }) => p);
    api.own.post({ to: 'bar', type: 'library', lib: { prompts, categories: state.lib.categories, pastes: settings().pasteFor }, look: ownLook() });
  }

  let deskSaid = '';
  function tellDesk(again) {
    if (settings().desktopDock === 'off') return;
    const prompts = state.lib.prompts.filter((p) => live(p) && !PV.isLink(p));
    const best = prompts.filter((p) => p.favorite || p.lastUsedAt).sort((a, b) => b.favorite - a.favorite || b.useCount - a.useCount || b.lastUsedAt - a.lastUsedAt);
    const items = best.slice(0, 4).map((p) => ({ id: p.id, title: PV.displayTitle(p), text: PV.plainText(pageText(p)), color: (findCategory(p.categoryId) || { color: 'gray' }).color }));
    const message = { to: 'desk', type: 'items', items, look: ownLook() };
    if (!again && JSON.stringify(message) === deskSaid) return;
    deskSaid = JSON.stringify(message);
    api.own.post(message);
  }

  /** The latest prompts, for a right-click on the app in the taskbar. */
  function tellTaskbar() {
    const latest = state.lib.prompts.filter((p) => live(p) && !PV.isLink(p) && p.lastUsedAt).sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 6).map((p) => [p.id, PV.displayTitle(p)]);
    if (JSON.stringify(latest) === taskbarSaid) return;
    taskbarSaid = JSON.stringify(latest);
    api.taskbar(latest).catch(console.error);
  }

  const LONGEST_COPY = 200000; // letters

  /** What was copied in another program becomes a prompt or a link, without a question. */
  function saveCopied(raw) {
    if (state.welcome) return;
    const text = raw.replace(/\r\n?/g, '\n').trim();
    const say = (m) => api.note.show({ ...m, look: ownLook() }).catch(console.error);
    if (!text) return say({ text: tr('Nothing to save'), detail: tr('Copy a text first') });
    if (text.length > LONGEST_COPY) return say({ text: tr('That’s too long to save'), detail: tr('Drop it on Ambren as a text file') });
    const url = Links.pastedUrl(text);
    const known = url ? PV.findLink(state.lib, url) : state.lib.prompts.find((p) => !PV.isLink(p) && !p.deletedAt && p.content.trim() === text);
    if (known && !known.deletedAt) return say({ text: tr('You already have this'), detail: PV.displayTitle(known), id: known.id });
    const fits = url ? null : window.PVGather.categoryFor(text, state.lib.categories);
    const p = url ? known || PV.newLink(url, state.lib) : PV.newPrompt({ title: PV.suggestTitle(text), content: text, categoryId: fits && fits.id });
    if (known) known.deletedAt = null;
    else state.lib.prompts.unshift(p);
    log('saved');
    scheduleSave();
    if (url && !known) readLink(p);
    if (document.hidden) flush(); // timers are slow while the window is in the tray
    renderAll();
    say({ text: url ? tr('Link Saved') : fits ? tr`Saved to ${fits.name}` : tr('Saved'), detail: PV.displayTitle(p), color: url ? PV.linkType(p.linkType).color : fits && fits.color, id: p.id, undo: true });
  }

  function unsaveCopied(id) {
    const p = findPrompt(id);
    if (!p) return;
    p.deletedAt = Date.now(); // it can still be found in Recently Deleted
    ensureSelection();
    scheduleSave();
    renderAll();
  }

  /** Something outside this window asks for something: the taskbar's menu, the quick bar or the desktop. */
  function onAsked(what) {
    if (!what || state.welcome) return;
    Intro.dismiss();
    closeSheets();
    if (state.peek) closePeek();
    if (what.do === 'new') createPrompt();
    else if (what.do === 'find') focusSearch();
    const p = findPrompt(what.id);
    if (!p || p.deletedAt) return;
    openItem(p);
    if (what.do === 'copy') copyPrompt(p);
  }

  /** Tells the other windows about their prompts, if something about them changed. */
  /** How the text of a prompt looks, for its own window. */
  const writingLook = () => ({ font: settings().writeFont, size: settings().writeSize, roles: settings().roleColors });

  function tellOwns() {
    tellDesk();
    owns.forEach((own, id) => {
      const p = findPrompt(id);
      if (!p || p.deletedAt) {
        owns.delete(id);
        api.own.post({ to: id, type: 'gone' });
        return;
      }
      const cat = findCategory(p.categoryId);
      const { title, content, folded, paged } = p;
      const message = { to: id, type: 'item', item: { title, content, folded, paged }, writing: writingLook(), own: settings().ownLooks[id] || { see: 0, top: false }, category: cat && { name: cat.name, color: cat.color }, look: ownLook() };
      const sent = JSON.stringify(message);
      if (sent === own.sent) return;
      own.sent = sent;
      api.own.post({ ...message, seen: own.seen });
    });
  }

  function onOwn(m) {
    if (m.to !== 'main') return;
    if (m.from === 'bar' || m.from === 'desk' || m.from === 'note') {
      if (m.type === 'ready') m.from === 'bar' ? tellBar() : tellDesk(true);
      else if (m.type === 'used' && findPrompt(m.id)) markUsed(findPrompt(m.id));
      else if (m.type === 'undo') unsaveCopied(m.id);
      if (document.hidden) flush(); // timers are slow while the window is in the tray
      return;
    }
    const p = findPrompt(m.from);
    if (m.type === 'closed') {
      owns.delete(m.from);
      if (document.hidden) flush();
      return;
    }
    if (!owns.has(m.from)) owns.set(m.from, { sent: '', seen: 0 });
    const own = owns.get(m.from);
    if (m.type === 'ready') own.sent = '';
    if (!p || p.deletedAt || m.type === 'ready') {
      tellOwns();
      return;
    }
    if (m.type === 'copied') {
      markUsed(p);
      return;
    }
    if (m.type === 'look') {
      settings().ownLooks = { ...settings().ownLooks, [p.id]: m.look };
      scheduleSave();
      return;
    }
    if (m.type !== 'edit') return;
    own.seen = m.seen;
    const changed = p.content !== m.item.content || p.title !== m.item.title;
    p.title = m.item.title;
    p.content = m.item.content;
    if (m.item.paged) p.paged = true;
    else delete p.paged;
    if (m.item.folded) p.folded = m.item.folded;
    else delete p.folded;
    if (changed) {
      logWriting(p);
      if (m.item.at != null) markSpot(p, m.item.shown, m.item.at, m.item.page);
      touch(p);
    } else scheduleSave();
    if (document.hidden && Date.now() - changedAt > 1000) flush(); // timers are slow while the window is in the tray
    renderHome();
    renderList();
    if (selected() !== p || !state.editor) return;
    if (pagesShown !== pageNames(p)) {
      renderDetail();
      return;
    }
    $('#title-input').value = p.title;
    state.editor.load();
    renderText(p);
    updateMeta(p);
  }

  /* ---------- copying ---------- */

  /** How it's copied: 'markdown' is as it's written. */
  const FORMS = { markdown: (text) => [text], plain: (text) => [Craft.toPlain(text)], formatted: (text) => [text, Craft.toHtml(text)] };

  /** Copies in another form than usual, or all pages at once. */
  async function copyAs(p, form, all) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    const text = await textToUse(p, false, 'copy', all);
    if (text !== null) await finishCopy(p, ...FORMS[form](text));
  }

  function copyItems(p) {
    const names = { plain: tr('Plain Text'), formatted: tr('Formatted'), markdown: 'Markdown' };
    return [
      { heading: PV.pagesOf(p).length ? tr('Copy This Page As') : tr('Copy As') },
      ...Object.keys(names).map((f) => ({ label: names[f], icon: I.copy, hint: { plain: tr('Without signs'), formatted: tr('For Word and email'), markdown: tr('As it’s written') }[f], action: () => copyAs(p, f) })),
      ...(PV.pagesOf(p).length ? [{ sep: true }, { label: tr('Copy All Pages'), icon: I.duplicate, action: () => copyAs(p, 'markdown', true) }] : [])
    ];
  }

  /** On a phone, one tap can copy a prompt. Holding it opens the menu, with Open. Links and empty prompts just open. */
  const tapCopies = (p) => Mobile.on && settings().oneTap && !p.deletedAt && !PV.isLink(p) && !!PV.plainText(pageText(p)).trim();

  async function copyPrompt(p, raw) {
    if (!p || p.deletedAt) return;
    if (state.fill && state.fill.id === p.id && !raw) {
      state.fill.finish(state.fill.values);
      return;
    }
    const text = await textToUse(p, raw);
    if (text !== null) await finishCopy(p, text);
  }

  /** What you get when you use an item: the address of a link, or a prompt with its blanks filled in. */
  async function textToUse(p, raw, verb, all) {
    if (PV.isLink(p)) return p.url;
    const text = PV.plainText(all ? PV.allPages(p) : pageText(p));
    if (!text.trim()) {
      hud(p.paged ? tr('This page is empty') : tr('This prompt is empty'), 'warn');
      return null;
    }
    const blanks = PV.extractBlanks(text);
    if (!blanks.length || raw) return text;
    const values = await fillBlanks(p, blanks, verb);
    if (!values) return null;
    state.varValues.set(p.id, values);
    return PV.fillVariables(text, values);
  }

  /* ---------- to the other device ---------- */

  /** The menu item that sends something to your computer or phone, when there's one. */
  function sendItem(p) {
    const to = devices ? devices.targets() : [];
    if (!to.length) return null;
    const label = tr`Send to My ${Mobile.on ? tr('Computer') : tr('Phone')}`;
    const icon = Mobile.on ? I.window : I.phone;
    if (to.length === 1) return { label, icon, action: () => sendTo(p, to[0].id) };
    return { label: `${label}…`, icon, action: (pos) => openMenu(to.map((d) => ({ label: d.name, icon, action: () => sendTo(p, d.id) })), pos) };
  }

  async function sendTo(p, id) {
    const text = await textToUse(p, false, 'send');
    if (text !== null) await devices.send(id, { id: PV.uid(), title: PV.displayTitle(p), text, link: PV.isLink(p), at: Date.now() });
  }

  /** Something from the other device. On a computer it's on the clipboard right away. */
  async function received(parcels, from) {
    if (pocket) {
      pocket.received(parcels);
      return;
    }
    const last = parcels[parcels.length - 1];
    try {
      await api.copy(last.text);
    } catch (err) {
      console.error(err);
      return;
    }
    if (document.hasFocus()) hud(tr('From your phone: ready to paste'), 'copy');
    else api.notify(tr`From ${devices.nameOf(from)}`, tr`“${short(last.title)}” is ready to paste.`).catch(console.error);
  }

  /** Saves the prompt as a .md file. Blanks are filled in first, like copying, unless raw. */
  async function exportMarkdown(p, raw) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    if (!p.title.trim() && !p.content.trim()) {
      hud(tr('This prompt is empty'), 'warn');
      return;
    }
    let text = PV.plainText(PV.allPages(p));
    const blanks = PV.extractBlanks(text);
    if (blanks.length && !raw) {
      const values = await fillBlanks(p, blanks, 'export');
      if (!values) return;
      state.varValues.set(p.id, values);
      text = PV.fillVariables(text, values);
    }
    let res;
    try {
      res = await api.exportMarkdown(PV.markdownFileName(p), PV.toMarkdown(p, text));
    } catch (err) {
      console.error(err);
      res = { ok: false, error: err && err.message };
    }
    if (!res) return; // the save dialog was cancelled
    if (res.ok) hud(tr('Saved ') + res.name);
    else await alertSheet(tr('Couldn’t save the file'), tr(res.error || '') || tr('The Markdown file could not be written.'));
  }

  async function finishCopy(p, text, html) {
    try {
      await api.copy(text, html);
    } catch (err) {
      console.error(err);
      hud(tr('Couldn’t copy'), 'warn');
      return;
    }
    markUsed(p);
    hud(tr('Copied'), 'copy');
    tips.look('copied', p);
    $$('.home-card .use', els.home).filter((b) => b.dataset.id === p.id && !PV.isLink(p)).forEach((b) => {
      b.innerHTML = I.tick;
      setTimeout(() => (b.innerHTML = I.copy), 1400);
    });
  }

  const tips = window.PVTips.create({
    esc,
    lib: () => state.lib,
    settings: () => settings(),
    save: () => scheduleSave(),
    go: (place) => openSettings(place),
    shortcut: () => tr`Press ${hotkeyLabel()} anywhere`,
    phone: Mobile.on
  });

  function markUsed(p) {
    p.useCount += 1;
    p.lastUsedAt = Date.now();
    log('copied');
    Days.use(state.lib.uses, p.id, Date.now());
    scheduleSave();
    renderHome();
    renderNav();
    renderList();
    updateMeta(p);
  }

  /* ============================================================
     Links
     ============================================================ */

  async function openLink(p) {
    if (!PV.isLink(p) || p.deletedAt) return;
    let ok = false;
    try {
      ok = await api.openLink(p.url);
    } catch (err) {
      console.error(err);
    }
    if (ok) {
      markUsed(p);
      hud(tr('Opened in Your Browser'), 'open');
    } else hud(tr('Couldn’t open this link'), 'warn');
  }

  /** Saves a link right away and fills in its details afterwards. `url` must be normalized. */
  function addLink(url) {
    closeMenu();
    const from = state.view;
    endSearch(false);
    let p = PV.findLink(state.lib, url);
    const isNew = !p;
    if (isNew) {
      p = PV.newLink(url, state.lib, state.view.startsWith('tag:') ? { tags: [state.view.slice(4)] } : {});
      state.lib.prompts.unshift(p);
    }
    const restored = !!(p.deletedAt || p.archivedAt);
    if (isNew || restored) log('saved');
    p.deletedAt = p.archivedAt = null;
    if (!state.view.startsWith('tag:') || !isNew) state.view = 'links';
    changeSelection(p.id);
    toPage(p, from);
    scheduleSave();
    if (isNew) readLink(p); // marks the link as being read before it's drawn
    renderAll();
    showSelected();
    hud(isNew ? tr('Link Saved') : restored ? tr('Restored') : tr('You already saved this link'));
  }

  /** Saves a whole list of links at once. They're read a few at a time. */
  function addLinks(urls) {
    if (urls.length < 2) {
      if (urls.length) addLink(urls[0]);
      return;
    }
    closeMenu();
    endSearch(false);
    const tag = state.view.startsWith('tag:') ? { tags: [state.view.slice(4)] } : {};
    const now = Date.now();
    const added = [];
    const restored = [];
    urls.forEach((url, i) => {
      const known = PV.findLink(state.lib, url);
      if (!known) added.push(PV.newLink(url, state.lib, tag, now - i)); // the list keeps its order
      else if (known.deletedAt || known.archivedAt) restored.push(known);
    });
    const kept = urls.length - added.length - restored.length;
    const was = restored.map(({ deletedAt, archivedAt }) => ({ deletedAt, archivedAt }));
    state.lib.prompts.unshift(...added);
    log('saved', added.length + restored.length);
    restored.forEach((p) => (p.deletedAt = p.archivedAt = null));
    if (!tag.tags) state.view = 'links';
    const text = added.length || restored.length ? tr`${plural(added.length + restored.length, 'link')} saved` : tr('You already saved these links');
    if (added.length || restored.length) {
      remember(text, () => {
        const ids = new Set(added.map((p) => p.id));
        const before = state.lib.prompts.length;
        state.lib.prompts = state.lib.prompts.filter((p) => !ids.has(p.id));
        let back = 0;
        restored.forEach((p, i) => {
          const now = findPrompt(p.id);
          if (now) Object.assign(now, was[i]);
          back += now ? 1 : 0;
        });
        return back > 0 || state.lib.prompts.length < before;
      });
    }
    const first = added[0] || restored[0] || PV.findLink(state.lib, urls[0]);
    changeSelection(first.id);
    scheduleSave();
    renderAll();
    showSelected();
    hud(kept && kept < urls.length ? tr`${text}, ${kept} you already had` : text, 'link', added.length + restored.length > 0);
    const queue = added.slice();
    const next = async () => {
      while (queue.length) {
        const p = queue.shift();
        if (findPrompt(p.id)) await readLink(p);
      }
    };
    for (let i = 0; i < 3; i++) next();
  }

  /** Reads the page's title, description and icon, unless that's turned off. */
  async function readLink(p, manual) {
    if (!settings().linkPreviews || state.reading.has(p.id)) return;
    const { id, url } = p;
    state.reading.add(id);
    let preview = null;
    if (Links.isPublicUrl(url)) {
      try {
        preview = await api.previewLink(url);
        if (preview) preview.icon = await shrinkIcon(preview.icon);
      } catch (err) {
        console.error(err);
      }
    } else await null; // local addresses are saved but never visited
    state.reading.delete(id);
    // The link may have been deleted, replaced by an import, or given another address meanwhile.
    const link = findPrompt(id);
    if (!PV.isLink(link)) return;
    if (link.url !== url) {
      readLink(link);
      return;
    }
    if (preview) {
      PV.applyPreview(state.lib, link, preview);
      scheduleSave();
    } else if (manual) hud(tr('Couldn’t read this page'), 'warn');
    renderNav();
    const moved = ensureSelection();
    renderList();
    if (moved) renderDetail();
    else refreshLinkDetail(link);
  }

  /** Site icons come in many formats and sizes; the library keeps a small PNG. */
  async function shrinkIcon(src) {
    if (!src) return '';
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch {
      return '';
    }
    const size = 64;
    const w = img.naturalWidth || size;
    const h = img.naturalHeight || size;
    const scale = Math.min(size / w, size / h);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
    return canvas.toDataURL('image/png');
  }

  /** Asks for an address, or for a whole list when it's not about an `existing` link. Resolves to normalized addresses, or null. */
  async function linkSheet(existing) {
    const read = (text) => (existing ? [Links.normalizeUrl(text)].filter(Boolean) : Links.findUrls(text, true));
    const res = await openSheet({
      html: tr`<h2>${existing ? tr('Change Address') : tr('Add Link')}</h2>
        <p>${existing ? tr('Your title, note and tags stay as they are.') : tr('A website, a tool or a repository. It’s sorted for you. You can paste a whole list, too.')}</p>
        <label class="field"><span>Web address</span>${
          existing
            ? '<input class="text-field" id="link-address" placeholder="https://…" spellcheck="false" autocomplete="off" />'
            : '<textarea class="text-field" id="link-address" rows="1" placeholder="https://…" spellcheck="false"></textarea>'
        }</label>
        <div class="link-guess" id="link-guess" role="status"></div>`,
      actions: [
        { label: tr('Cancel'), value: null },
        { label: existing ? tr('Save') : tr('Add Link'), value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#link-address', sheet);
        const guess = $('#link-guess', sheet);
        input.addEventListener('input', () => {
          if (!existing) autosize(input);
          const urls = read(input.value);
          if (urls.length > 1) {
            guess.textContent = plural(urls.length, 'link');
            return;
          }
          const url = urls[0];
          const t = url && PV.linkType(PV.linkTypeFor(state.lib, { url }));
          guess.innerHTML = t && t.id !== 'other' ? `<span class="dot c-${t.color}"></span>${esc(t.name)}` : '';
        });
        if (existing) input.value = existing.url;
        input.focus();
        input.select();
        return () => read(input.value);
      },
      validate(value, data, sheet) {
        if (value !== 'ok' || data.length) return true;
        $('#link-guess', sheet).innerHTML = tr('<span class="warn">That doesn’t look like a web address.</span>');
        $('#link-address', sheet).focus();
        return false;
      }
    });
    return res && res.value === 'ok' ? res.data : null;
  }

  async function addLinkFlow() {
    if (state.sheet) return;
    const urls = await linkSheet();
    if (urls) addLinks(urls);
  }

  async function changeAddress(p) {
    const [url] = (await linkSheet(p)) || [];
    if (!url || url === p.url) return;
    p.url = url;
    p.icon = '';
    p.description = '';
    if (!p.typeLocked) p.linkType = PV.linkTypeFor(state.lib, p);
    touch(p);
    readLink(p);
    ensureSelection();
    renderAll();
  }

  function setLinkType(p, type) {
    undoable(p, tr`Moved to ${PV.linkType(type).name}`, () => {
      p.linkType = type;
      p.typeLocked = true;
      p.updatedAt = Date.now();
    });
  }

  function linkTypeMenuItems(p) {
    return Links.LINK_TYPES.map((t) => ({
      label: t.name,
      dot: t.color,
      checked: p.linkType === t.id,
      action: () => setLinkType(p, t.id)
    }));
  }

  /** For opening a link on a phone. */
  function qrSheet(p) {
    const code = window.PVQr.svg(p.url);
    if (!code) {
      hud(tr('This address is too long for a QR code'), 'warn');
      return;
    }
    openSheet({
      html: tr`<div class="qr"><h2>${esc(PV.displayTitle(p))}</h2><p>Point your phone’s camera at it to open the link there.</p><div>${code}</div><small>${esc(Links.hostOf(p.url))}</small></div>`,
      actions: [{ label: tr('Done'), value: 'ok', primary: true }]
    });
  }

  /** The prompt as a code, for someone next to you. Private comments stay with you. */
  function giveSheet(p) {
    const text = PV.stripComments(p.content).trim();
    if (!text) {
      hud(tr('This prompt is empty'), 'warn');
      return;
    }
    const code = window.PVQr.svg(`${p.title.trim()}\n\n${text}`);
    if (!code) {
      alertSheet(tr('Too long for a code'), tr('About 2,000 characters fit in one. Copy the prompt and send it another way.'));
      return;
    }
    openSheet({
      html: tr`<div class="qr give"><h2>${esc(PV.displayTitle(p))}</h2><p>In Ambren on their phone: New, then Scan a Prompt. Any other phone camera can read the text too.</p><div>${code}</div></div>`,
      actions: [{ label: tr('Done'), value: 'ok', primary: true }]
    });
  }

  function linkMenuItems(p, pickerAnchor) {
    return [
      { label: tr('Open in Browser'), icon: I.openOut, hint: 'Ctrl+O', action: () => openLink(p) },
      { label: tr('Copy Link'), icon: I.copy, hint: 'Ctrl+Enter', action: () => copyPrompt(p) },
      sendItem(p),
      { label: tr('QR Code…'), icon: I.qr, action: () => qrSheet(p) },
      { label: tr('Quick Look'), icon: I.eye, hint: tr('Space'), pc: true, action: togglePeek },
      { sep: true },
      { label: p.favorite ? tr('Remove from Favorites') : tr('Add to Favorites'), icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      { label: tr('Change Type…'), icon: I.folder, action: (pos) => openMenu(linkTypeMenuItems(p), pickerAnchor || pos) },
      addTagItem(p),
      { label: tr('Change Address…'), icon: I.pencil, action: () => changeAddress(p) },
      settings().linkPreviews
        ? {
            label: tr('Refresh Details'),
            icon: I.refresh,
            action: () => {
              readLink(p, true);
              renderList();
              refreshLinkDetail(p);
            }
          }
        : null,
      { sep: true },
      { label: p.archivedAt ? tr('Unarchive') : tr('Archive', 'do'), icon: I.archive, hint: 'Ctrl+Shift+A', action: () => toggleArchive(p) },
      { label: tr('Delete'), icon: I.trash, hint: tr('Del'), danger: true, action: () => trashPrompt(p) }
    ];
  }

  const { previewHtml } = window.PVEditor;

  function autosize(t) {
    const long = t.closest('.blank-field.long');
    t.style.height = 'auto';
    t.style.height = Math.min(Math.max(t.scrollHeight, long ? 150 : 0), long ? Math.max(150, window.innerHeight * 0.4) : 142) + 'px';
  }

  /** The control for one blank. `change(value)` is called with every change. */
  function blankField(blank, value, change) {
    if (Blanks.NEW.has(blank.kind)) return Blanks.large(blank, value, change);
    const words = blank.kind === 'text' || blank.kind === 'long';
    const box = document.createElement('div');
    box.className = `blank-field ${blank.kind}`;
    if (blank.kind === 'yesno') {
      box.innerHTML = `<div id="fill-value" class="yesno" role="radiogroup" tabindex="0" aria-label="${esc(blank.name)}">${['yes', 'no']
        .map((v) => `<button type="button" tabindex="-1" role="radio" data-value="${v}">${v === 'yes' ? tr('Yes') : tr('No')}</button>`)
        .join('')}</div>`;
      const mark = (v) => $$('button', box).forEach((b) => {
        b.classList.toggle('on', b.dataset.value === v);
        b.setAttribute('aria-checked', String(b.dataset.value === v));
      });
      const pick = (v) => {
        mark(v);
        change(v);
      };
      mark(value);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-value]');
        if (b) pick(b.dataset.value);
        $('#fill-value', box).focus();
      });
      box.firstElementChild.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === 'y' || k === 'arrowleft') pick('yes');
        else if (k === 'n' || k === 'arrowright') pick('no');
        else return;
        e.preventDefault();
      });
      return box;
    }
    const extra = {
      number: tr`<button type="button" data-step="-1" tabindex="-1" aria-label="Less">${I.minus}</button><button type="button" data-step="1" tabindex="-1" aria-label="More">${I.plus}</button>`,
      date: tr('<button type="button" data-day="0" tabindex="-1">Today</button><button type="button" data-day="1" tabindex="-1">Tomorrow</button>'),
      text: tr`<button type="button" class="mic" data-action="speak" tabindex="-1" title="Speak (Ctrl+M)" aria-label="Speak">${I.mic}</button>`
    }[words ? 'text' : blank.kind];
    box.innerHTML =
      (words
        ? `<textarea id="fill-value" rows="1" placeholder="${blank.kind === 'long' ? tr('Type or paste here') : slim() ? tr('Type here') : tr('Leave empty to keep the blank')}" spellcheck="true"></textarea>`
        : `<input id="fill-value" type="${blank.kind}"${blank.kind === 'number' ? ' step="any" placeholder="0"' : ''} aria-label="${esc(blank.name)}" />`) + extra;
    const field = box.firstElementChild;
    field.value = value;
    field.addEventListener('input', () => change(field.value));
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.dataset.action) return;
      if (b.dataset.step) field.value = String(+((Number(field.value) || 0) + Number(b.dataset.step)).toFixed(6));
      else {
        const d = new Date();
        d.setDate(d.getDate() + Number(b.dataset.day));
        field.value = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
      }
      change(field.value);
      field.focus();
    });
    return box;
  }

  /**
   * Fills in the blanks one at a time in the dock, with the text itself as the preview.
   * verb: 'copy', 'export' or 'send'. Resolves to the values, or null when cancelled.
   */
  function fillBlanks(p, blanks, verb = 'copy') {
    if (state.fill) state.fill.finish(null);
    if (slim()) {
      if (state.openId !== p.id) openItem(p);
    } else if (state.selectedId !== p.id) select(p.id);
    return new Promise((resolve) => {
      const pane = dock.pane('fill');
      const saved = state.varValues.get(p.id) || {};
      const values = Object.fromEntries(blanks.map((b) => [b.name, Blanks.start(b, saved[b.name] || '')]));
      const fill = { id: p.id, blanks, values, at: 0 };

      fill.finish = (result) => {
        if (state.fill !== fill) return;
        voice.cancel();
        state.fill = null;
        dock.rest = restShape();
        dock.settle();
        if (!state.searching) els.list.focus({ preventScroll: true });
        if (selected() === p) renderText(p);
        resolve(result);
      };
      fill.go = (step) => {
        if (fill.at + step >= blanks.length) {
          fill.finish(values);
          return;
        }
        fill.at = Math.max(0, fill.at + step);
        ask();
      };

      function ask() {
        const blank = blanks[fill.at];
        const { name } = blank;
        const last = fill.at === blanks.length - 1;
        pane.innerHTML = `<button class="dock-btn round" data-action="${fill.at ? 'fill-back' : 'fill-cancel'}" title="${fill.at ? tr('Back (Shift+Tab)') : tr('Cancel (Esc)')}" aria-label="${
          fill.at ? tr('Back') : tr('Cancel')
        }">${fill.at ? I.back : I.close}</button>
          <div class="fill ${blank.kind}">${blank.hint ? `<div class="fill-hint" id="fill-hint">${esc(blank.hint)}</div>` : ''}<div class="dock-field"><em title="${esc(name)}">${esc(name)}</em>${
            blanks.length > 1 ? tr`<small>${fill.at + 1} of ${blanks.length}</small>` : ''
          }</div></div>
          <button class="dock-main" data-action="fill-next" title="${blank.kind === 'long' ? 'Ctrl+Enter' : 'Enter'}">${last ? (verb === 'export' ? I.exportDoc + tr('<span>Export</span>') : verb === 'send' ? (Mobile.on ? I.window : I.phone) + tr('<span>Send</span>') : I.copy + tr('<span>Copy</span>')) : tr('<span>Next</span>')}</button>`;
        const box = blankField(blank, values[name], (v) => {
          values[name] = v;
          if (field.tagName === 'TEXTAREA') autosize(field);
          dock.fit();
          renderText(p);
        });
        $('em', pane).after(box);
        const field = $('#fill-value');
        if (blank.hint) field.setAttribute('aria-describedby', 'fill-hint');
        if (field.tagName === 'TEXTAREA') autosize(field);
        dock.setMode('fill');
        renderText(p);
        field.focus();
        if (field.select) field.select();
        const mark = $('.mirror .now');
        if (mark) mark.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
        field.addEventListener('keydown', (e) => {
          const back = e.key === 'Tab' && e.shiftKey;
          const enter = e.key === 'Enter' && !e.shiftKey && (blank.kind === 'long' ? e.ctrlKey || e.metaKey : !e.ctrlKey && !e.metaKey);
          if (enter || (e.key === 'Tab' && !e.shiftKey && !last)) fill.go(1);
          else if (back && fill.at) fill.go(-1);
          else if (e.key === 'Escape') fill.finish(null);
          else {
            // Arrows and Delete belong to the field, not to the list.
            if (!e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
            return;
          }
          e.preventDefault();
          e.stopPropagation();
        });
        // A click anywhere in the capsule types in it.
        $('.dock-field', pane).addEventListener('mousedown', (e) => {
          if (e.target.closest('#fill-value, button')) return;
          e.preventDefault();
          field.focus();
        });
      }

      state.fill = fill;
      dock.rest = 'fill';
      ask();
    });
  }

  /* ============================================================
     Voice typing
     ============================================================ */

  let soundFile = null; // the name of the one being written down
  const voice = window.PVVoice.create({
    api,
    dock,
    hud,
    openSheet,
    options: () => ({ language: settings().voiceLanguage, commands: settings().voiceCommands, live: settings().liveWords, microphone: settings().microphone && settings().microphone.id }),
    target: voiceTarget,
    orders: {
      new() {
        createPrompt();
        return $('#content-input');
      },
      copy: () => copyPrompt(selected())
    },
    onFile(file) {
      const b = $('#dock [data-item=new]');
      if (file && !soundFile) hud(tr`Writing down “${short(file.name)}”`, 'mic');
      soundFile = file && file.name;
      b.classList.toggle('busy', !!file);
      b.style.setProperty('--done', file ? file.done : 0);
      b.lastElementChild.textContent = file ? `${Math.round(file.done * 100)}%` : tr('New');
    },
    restore() {
      dock.rest = restShape();
      dock.settle();
      if (state.fill) $('#fill-value').focus();
    }
  });

  /** The dock's shape when nothing else is going on. */
  function restShape() {
    return state.fill ? 'fill' : state.searching ? 'search' : 'places';
  }

  /** Searches for what was said, or for the title that sounds most like it. */
  function searchFor(said) {
    const words = window.PVSpeech.searchWords(said);
    const all = state.lib.prompts.filter((p) => !p.deletedAt);
    const find = (query) => PV.getVisiblePrompts(state.lib, { view: 'all', query, sort: settings().sort }).length;
    focusSearch();
    els.search.value = find(words) ? words : window.PVSpeech.closestTitle(words, all.map((p) => p.title)) || words;
    onSearchInput();
  }

  /** Asks for a file. Resolves to it, or null. */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.addEventListener('change', () => resolve(input.files[0] || null));
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }

  /* ---------- pictures ---------- */

  const PICTURE_FILES = 'image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif';

  /** Makes a picture small enough to keep. `square` cuts out the middle; otherwise it only gets smaller. */
  async function shrinkPicture(file, most, square, blur = 0) {
    const image = await createImageBitmap(file);
    const { width: w, height: h } = image;
    const side = Math.min(w, h);
    const [sw, sh] = square ? [side, side] : [w, h];
    const scale = Math.min(1, most / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff'; // behind what's see-through
    c.fillRect(0, 0, canvas.width, canvas.height);
    if (blur) c.filter = `blur(${blur}px)`;
    // A blurred edge would fade, so that's drawn just outside.
    c.drawImage(image, (w - sw) / 2, (h - sh) / 2, sw, sh, -blur * 2, -blur * 2, canvas.width + blur * 4, canvas.height + blur * 4);
    image.close();
    return canvas.toDataURL('image/jpeg', square ? 0.86 : 0.74);
  }

  async function pickPicture(...how) {
    const file = await pickFile(PICTURE_FILES);
    if (!file) return null;
    try {
      return await shrinkPicture(file, ...how);
    } catch (err) {
      console.warn(tr('No picture'), err);
      hud(tr('Can’t use that file. Try a JPG or PNG'), 'warn');
      return null;
    }
  }

  function setPicture(picture) {
    settings().picture = picture;
    scheduleSave();
    renderHome();
  }

  let cropping = false;
  /** Shows a picture with the round frame around it. Only Save changes yours. */
  async function cropPicture(from, at) {
    if (cropping) return false;
    cropping = true;
    try {
      const made = await window.PVCrop.open(openSheet, from, at);
      if (!made) return false;
      setPicture(made.picture);
      api.kept.save('portrait', { image: made.whole, at: made.at }).catch(console.warn);
      return true;
    } catch (err) {
      console.warn(tr('No picture'), err);
      hud(tr('Can’t use that file. Try a JPG or PNG'), 'warn');
      return false;
    } finally {
      cropping = false;
    }
  }

  async function choosePicture() {
    const file = await pickFile(PICTURE_FILES);
    return !!file && cropPicture(file);
  }

  /** The picture you have, to choose another part of it. */
  async function adjustPicture() {
    const kept = await api.kept.load('portrait').catch(() => null);
    const whole = kept && PV.isPicture(kept.image);
    return cropPicture(whole ? kept.image : settings().picture, whole ? kept.at : null);
  }

  function removePicture() {
    setPicture('');
    api.kept.save('portrait', null).catch(console.warn);
  }

  let backdrop = null; // the picture behind everything
  const backdropEl = document.createElement('div');
  backdropEl.id = 'backdrop';
  backdropEl.hidden = true;
  $('#app').prepend(backdropEl);

  function showBackdrop() {
    const on = settings().backdrop && !!backdrop;
    backdropEl.hidden = !on;
    document.documentElement.style.setProperty('--strength', settings().backdropStrength / 100);
    const image = on ? `url("${backdrop}")` : '';
    if (backdropEl.dataset.size !== String(image.length)) {
      backdropEl.dataset.size = image.length;
      backdropEl.style.backgroundImage = image;
    }
    glow.update();
  }

  async function setBackdrop(picture) {
    try {
      await api.kept.save('backdrop', picture);
    } catch (err) {
      console.error(err);
      hud(tr('Couldn’t save that picture'), 'warn');
      return;
    }
    backdrop = picture;
    settings().backdrop = !!picture;
    backdropEl.dataset.size = '';
    scheduleSave();
    showBackdrop();
  }

  async function chooseBackdrop() {
    const picture = await pickPicture(1600, false, 3);
    if (picture) await setBackdrop(picture);
  }

  /* ---------- backups ---------- */

  const AGAIN = 4 * 3600e3; // today's backup is renewed after this long, when something changed
  let backedUpAt = 0;
  const backupName = (extra = '') => `Ambren ${Days.key(Date.now())}${extra}.ambren`;
  const backupDay = (name) => {
    const k = name.slice(7, 17);
    const time = /^ (\d\d)\.(\d\d)/.exec(name.slice(17));
    const today = Days.key(Date.now());
    const day = k === today ? tr('today') : k === Days.shift(today, -1) ? tr('yesterday') : Days.dateOf(k).toLocaleDateString(tr.dates, { weekday: 'long', day: 'numeric', month: 'long', ...(k.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
    return time ? `${day}, ${time[1]}:${time[2]}` : day;
  };
  /** Android gives an address for a folder: content://…/tree/primary%3ADocuments%2FAmbren */
  const folderName = (folder) => (folder.startsWith('content:') ? decodeURIComponent(folder.split('/').pop()).split(':').pop() || tr('The folder you chose') : folder);
  const sizeText = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

  /** The backups there are, newest first, from your folder and from the one next to the library. */
  async function listBackups() {
    const { backupFolder } = settings();
    const from = async (folder) => (await api.backup.list(folder).catch(() => [])).map((f) => ({ ...f, folder }));
    const own = await from(backupFolder);
    const near = backupFolder ? await from('') : [];
    const files = [...own, ...near.filter((f) => !own.some((o) => o.name === f.name))].sort((a, b) => (a.name < b.name ? 1 : -1));
    return { files, fallback: !!files[0] && files[0].folder !== backupFolder };
  }

  /** Writes a backup of everything. Resolves to { fallback }, or null when it didn't work anywhere. */
  async function backUp(name = backupName()) {
    await flush();
    const data = { app: 'Ambren', version: state.info.version, phone: Mobile.on, at: Date.now(), library: state.lib, history, backdrop, portrait: settings().picture ? await api.kept.load('portrait').catch(() => null) : null };
    const { backupFolder } = settings();
    for (const folder of backupFolder ? [backupFolder, ''] : ['']) {
      try {
        await api.backup.make(folder, name, data);
        backedUpAt = Date.now();
        return { fallback: folder !== backupFolder };
      } catch (err) {
        console.warn(tr('No backup in'), folder || tr('the usual place'), err);
      }
    }
    hud(tr('Couldn’t make a backup'), 'warn');
    return null;
  }

  async function dailyBackup() {
    if (!settings().backup || !settings().welcomed || !state.lib.prompts.length) return;
    if (backedUpAt ? changedAt < backedUpAt || Date.now() - backedUpAt < AGAIN : (await api.backup.list(settings().backupFolder).catch(() => [])).some((f) => f.name === backupName())) {
      backedUpAt = backedUpAt || Date.now();
      if (Days.key(backedUpAt) === Days.key(Date.now())) {
        await tryBackup();
        return;
      }
    }
    await backUp();
    await tryBackup();
  }

  const WEEK = 7 * 24 * 3600e3;
  /** Once a week the latest backup is opened, to be sure that it can be. You only hear about it when it can't. */
  async function tryBackup() {
    const last = Number(localStorage.getItem('backupTried')) || 0;
    if (Math.abs(Date.now() - last) < WEEK || state.sheet || state.welcome) return;
    const opens = async (name) => {
      const files = (await listBackups()).files.filter((f) => !name || f.name.startsWith(name));
      if (!files.length) return false;
      try {
        const { library } = await api.backup.read(files[0].folder, files[0].name);
        return PV.normalizeLibrary(library).prompts.length === library.prompts.length;
      } catch (err) {
        console.warn(tr('The latest backup doesn’t open'), err);
        return false;
      }
    };
    if (!(await opens())) {
      const again = (await backUp()) && (await opens(backupName()));
      if (again) await alertSheet(tr('Your latest backup was broken'), tr('Ambren opens it once a week to be sure, and this time it couldn’t. It made a new one, and that one opens well. You don’t have to do anything.'));
      else {
        await alertSheet(tr('Your backups can’t be opened'), tr('Ambren opens the latest one once a week to be sure, and this time it couldn’t. A new one didn’t help either. Choose another folder in Settings, under Library, and look whether the disk is full.'));
        localStorage.setItem('backupTried', Date.now() - WEEK + 20 * 3600e3); // it's tried again tomorrow
        return;
      }
    }
    localStorage.setItem('backupTried', Date.now());
  }

  async function restoreSheet() {
    const { files } = await listBackups();
    openSheet({
      html: tr`<h2>Go back to a backup</h2><p>Everything becomes as it was then: prompts, links, calendar and settings. What you have now is backed up first, so you can always return.</p>
        <div class="backups scroll">${files.map((f, i) => `<button data-backup="${i}">${I.clock}<span><b>${esc(backupDay(f.name).replace(/^./, (c) => c.toUpperCase()))}</b>${f.name.includes('before restoring') ? tr('<small>Before you went back</small>') : ''}</span><small>${sizeText(f.size)}</small></button>`).join('') || tr('<p class="muted">There are no backups yet.</p>')}</div>`,
      actions: [{ label: tr('Another File…'), value: 'file', left: true }, { label: tr('Cancel'), value: null }],
      onMount(sheet, submit) {
        let chosen = null;
        sheet.addEventListener('click', (e) => {
          const b = e.target.closest('[data-backup]');
          if (!b) return;
          chosen = files[Number(b.dataset.backup)];
          submit('backup');
        });
        return () => chosen;
      }
    }).then(async (r) => {
      if (!r) return;
      let data;
      try {
        data = r.value === 'file' ? await api.backup.pick() : await api.backup.read(r.data.folder, r.data.name);
      } catch (err) {
        await alertSheet(tr('Couldn’t open that backup'), typeof err === 'string' ? err : tr('The file could not be read.'));
        return;
      }
      if (!data) return;
      const { prompts } = data.library;
      const links = prompts.filter(PV.isLink).length;
      const ok = await confirmSheet({
        title: tr('Go back to this backup?'),
        message: tr`It has ${plural(prompts.length - links, 'prompt')} and ${plural(links, 'link')}, from ${new Date(data.at).toLocaleString(tr.dates, { dateStyle: 'long', timeStyle: 'short' })}. What you have now is backed up first.${Object.keys(settings().exchanged).length ? tr` It counts as a change made now, so your ${Mobile.on ? tr('computer') : tr('phone')} goes back too.` : ''}`,
        confirm: tr('Go Back')
      });
      if (ok) await restore(data);
    });
  }

  async function restore(data) {
    const time = new Date().toTimeString().slice(0, 5).replace(':', '.');
    if (state.lib.prompts.length && !(await backUp(backupName(` ${time} before restoring`)))) return;
    const mine = settings();
    const other = !!data.phone !== Mobile.on; // a phone's looks don't suit a computer, nor the other way round
    state.lib = PV.normalizeLibrary(data.library);
    const some = (from, keys) => Object.fromEntries(keys.map((k) => [k, from[k]]));
    if (other) state.lib.settings = { ...mine, ...some(settings(), window.PVSync.SHARED) };
    else Object.assign(settings(), some(mine, ['backup', 'backupFolder', 'exchanged', 'outbox', 'got', 'arrived']), { welcomed: true });
    history = History.normalize(data.history);
    known.clear();
    try {
      await api.kept.save('history', history);
      if (!other) await api.kept.save('backdrop', PV.isPicture(data.backdrop) ? data.backdrop : null);
      if (!other) await api.kept.save('portrait', data.portrait && PV.isPicture(data.portrait.image) ? data.portrait : null);
      await api.save(state.lib);
    } catch (err) {
      console.error(err);
      await alertSheet(tr('Couldn’t go back'), tr('Something went wrong while saving. Ambren starts again with what it has.'));
    }
    dirty = historyDirty = false;
    clearTimeout(saveTimer);
    sessionStorage.setItem('restored', '1');
    location.reload(); // the surest way to have everything as it was then
  }

  /* ---------- earlier versions ---------- */

  /** Gives the prompt as it is now a name, to find it back. */
  async function nameVersion(p) {
    if (!p.content.trim() && !p.title.trim()) {
      hud(tr('This prompt is empty'), 'warn');
      return;
    }
    const n = (p.saved || []).length;
    if (n >= PV.MOST_SAVED) {
      alertSheet(tr('That’s the most'), tr`A prompt can have ${PV.MOST_SAVED} versions with a name. Remove one in Earlier Versions first.`);
      return;
    }
    const name = await studio.askName(tr('Name of this version'), tr`Version ${n + 1}`, tr('Save'));
    if (!name) return;
    p.saved = PV.normalizeSaved([{ id: PV.uid(), name, at: Date.now(), title: p.title, text: p.content, ...(p.paged ? { paged: true } : {}) }, ...(p.saved || [])]);
    scheduleSave();
    hud(tr`Saved as “${short(name)}”`, 'check');
  }

  function versionsSheet(p) {
    const { id } = p;
    keepHistory();
    const all = History.versions(history[p.id]);
    if (!all.length) all.push({ at: p.updatedAt, title: p.title, text: p.content, from: 0, to: 0 });
    const saved = () => p.saved || [];
    if (all.length < 2 && !saved().length) {
      alertSheet(tr('No earlier versions yet'), tr('From now on, every change to this prompt is kept, and you can go back to any date here. To keep one with a name, choose Save This Version in its menu.'));
      return;
    }
    let at = all.length - 1;
    let named = null;
    openSheet({
      wide: true,
      html: tr`<h2>Earlier versions</h2><div class="v-named"></div><p class="v-when"></p>
        <div class="v-slide"${all.length < 2 ? ' hidden' : ''}><button class="icon-btn" data-v="-1" title="Earlier" aria-label="Earlier">${I.back}</button><input type="range" min="0" max="${all.length - 1}" value="${at}" aria-label="Version" /><button class="icon-btn" data-v="1" title="Later" aria-label="Later">${I.forward}</button></div>
        <div class="v-text scroll" tabindex="0"><strong></strong><pre></pre></div>`,
      actions: [{ label: tr('Cancel'), value: null }, { label: tr('Use This Version'), value: 'use', primary: true }],
      onMount(sheet) {
        const range = $('input', sheet);
        const names = () => {
          $('.v-named', sheet).innerHTML = saved()
            .map((v) => tr`<span class="${named === v ? 'on' : ''}"><button data-named="${esc(v.id)}" title="${esc(longDate(v.at))}">${I.starFill}<b>${esc(v.name)}</b><small>${esc(PV.formatDate(v.at))}</small></button><button class="gone" data-named-gone="${esc(v.id)}" title="Remove this name" aria-label="Remove ${esc(v.name)}">${I.close}</button></span>`)
            .join('');
        };
        const draw = () => {
          const v = named || all[at];
          const now = !named && at === all.length - 1;
          range.value = at;
          range.setAttribute('aria-valuetext', longDate(v.at));
          $('.v-when', sheet).textContent = named ? tr`“${v.name}”, from ${longDate(v.at)}.` : tr`${now ? tr('As it is now, since') : tr('As it was on')} ${longDate(v.at)}. Version ${at + 1} of ${all.length}.`;
          $('strong', sheet).textContent = v.title || PV.displayTitle({ ...p, title: '', content: v.text });
          const { from = 0, to = 0 } = named ? {} : v;
          $('pre', sheet).innerHTML = `${esc(v.text.slice(0, from))}${to > from ? `<mark>${esc(v.text.slice(from, to))}</mark>` : ''}${esc(v.text.slice(to))}`;
          $('.btn-primary', sheet).disabled = now || (named && v.text === p.content && v.title === p.title);
          $('[data-v="-1"]', sheet).disabled = !at;
          $('[data-v="1"]', sheet).disabled = at === all.length - 1;
          names();
        };
        range.addEventListener('input', () => {
          named = null;
          at = Number(range.value);
          draw();
        });
        sheet.addEventListener('click', (e) => {
          const b = e.target.closest('[data-v]');
          const n = e.target.closest('[data-named], [data-named-gone]');
          if (n && n.dataset.named) named = saved().find((v) => v.id === n.dataset.named);
          else if (n) {
            const was = saved();
            const gone = was.find((v) => v.id === n.dataset.namedGone);
            remember(tr('Removed a version'), () => {
              const now = findPrompt(id);
              if (!now || (now.saved || []).some((v) => v.id === gone.id)) return false;
              now.saved = PV.normalizeSaved([...(now.saved || []), gone]).sort((a, b) => b.at - a.at);
              if (sheet.isConnected) draw();
              return true;
            });
            hud(tr`Removed “${short(gone.name)}”`, 'trash', true);
            p.saved = was.filter((v) => v !== gone);
            if (!p.saved.length) delete p.saved;
            if (named && named.id === n.dataset.namedGone) named = null;
            scheduleSave();
          } else if (b) {
            named = null;
            at = Math.max(0, Math.min(all.length - 1, at + Number(b.dataset.v)));
          } else return;
          draw();
        });
        draw();
        range.focus();
      },
      validate: () => !!named || at < all.length - 1
    }).then((r) => r && useVersion(p.id, named ? { ...named, paged: !!named.paged } : all[at]));
  }

  function useVersion(id, v) {
    const p = findPrompt(id);
    if (!p) return;
    const was = { title: p.title, content: p.content, folded: p.folded, paged: p.paged };
    const set = (to) => {
      const now = findPrompt(id);
      if (!now) return false;
      Object.assign(now, { title: to.title, content: to.content, updatedAt: Date.now() });
      ['folded', 'paged'].forEach((k) => (to[k] ? (now[k] = to[k]) : delete now[k]));
      return true;
    };
    set({ title: v.title, content: v.text, paged: v.paged === undefined ? window.PVWriting.pages(v.text).length > 1 : v.paged });
    remember(tr('Went back to a version'), () => set(was));
    scheduleSave();
    renderAll();
    hud(tr('Back to that version'), 'undo', true);
  }

  const SOUND_FILES = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.mp4';

  /** A voice memo or another sound file becomes a new prompt. */
  async function soundToPrompt() {
    if (voice.busy) {
      hud(tr('Still writing down another file'), 'warn');
      return;
    }
    const file = await pickFile(SOUND_FILES);
    const text = file && (await voice.fromFile(file));
    if (!text) return;
    const p = PV.newPrompt({ title: file.name.replace(/\.[^.]+$/, ''), content: text });
    state.lib.prompts.unshift(p);
    log('saved');
    scheduleSave();
    // Don't take someone away from what they're writing.
    if (!isEditable(document.activeElement) && !state.sheet && !state.peek && !state.fill) {
      state.view = 'all';
      changeSelection(p.id);
    }
    renderAll();
    hud(tr`“${short(p.title)}” is written down`, 'mic');
  }

  /* ---------- text files ---------- */

  const bring = window.PVBring.create({
    lib: () => state.lib,
    esc,
    plural,
    openSheet: (o) => openSheet(o),
    openMenu(items, anchor) {
      openMenu(items, anchor);
      if (state.menu) state.menu.el.style.zIndex = 70; // menus sit above sheets
    },
    onAdd(items) {
      const text = tr`${plural(items.length, 'item')} added`;
      const ids = new Set(items.map((p) => p.id));
      log('saved', items.length);
      remember(text, () => {
        const before = state.lib.prompts.length;
        state.lib.prompts = state.lib.prompts.filter((p) => !ids.has(p.id));
        return state.lib.prompts.length < before;
      });
      scheduleSave();
      if (!state.welcome) {
        state.view = PV.isLink(items[0]) ? 'links' : 'all';
        changeSelection(items[0].id);
      }
      ensureSelection();
      renderAll();
      if (!state.welcome) hud(text, 'folder', true);
      const queue = items.filter(PV.isLink);
      const next = async () => {
        while (queue.length) await readLink(queue.shift());
      };
      for (let i = 0; i < 3; i++) next();
    }
  });

  async function bringTexts() {
    const chosen = await api.chooseTexts();
    if (!chosen) return;
    closeSheets();
    if (chosen.files.length) await bring.review(chosen.files, chosen.unreadable);
    else hud(tr('Those files aren’t text'), 'warn');
  }

  /** Where spoken words go: the blank being filled in, or the text of the selected item. */
  function voiceTarget() {
    if (state.searching) return { use: searchFor };
    if (state.fill) {
      const field = $('#fill-value');
      if (field.tagName !== 'TEXTAREA') return null; // numbers, dates and yes/no are quicker to click
      return { blank: true, from: field.selectionStart, to: field.selectionEnd, field: () => (field.isConnected ? field : null) };
    }
    if (!selected() || selected().deletedAt) createPrompt();
    const { id } = selected();
    const t = $('#content-input');
    if (t !== document.activeElement && !t.dataset.used) state.editor.openEnd();
    // Without a cursor in the text it goes at the end.
    const at = t === document.activeElement || t.dataset.used ? [t.selectionStart, t.selectionEnd] : [t.value.length, t.value.length];
    return {
      from: at[0],
      to: at[1],
      field() {
        if (!findPrompt(id)) return null;
        if (state.selectedId !== id) select(id);
        return $('#content-input');
      }
    };
  }

  function speak() {
    if (state.sheet || state.peek) return;
    if (voice.active) voice.finish();
    else voice.start();
  }

  /* ============================================================
     Categories & tags
     ============================================================ */

  function categorySheet(existing) {
    const color = existing ? existing.color : PV.COLORS[state.lib.categories.length % PV.COLORS.length];
    const html = tr`
      <h2>${existing ? tr('Edit Category') : tr('New Category')}</h2>
      <label class="field"><span>Name</span><input class="text-field" id="cat-name" maxlength="60" placeholder="e.g. Coding, Marketing, Skills" spellcheck="false" /></label>
      <div class="field"><span>Color</span><div class="color-row" id="cat-colors">${PV.COLORS.map(
        (c) => `<button class="color-btn c-${c}${c === color ? ' selected' : ''}" data-color="${c}" title="${c}" aria-label="${c}"></button>`
      ).join('')}</div></div>
      <p class="field-error" id="cat-error" hidden></p>`;
    return openSheet({
      html,
      actions: [
        { label: tr('Cancel'), value: null },
        { label: existing ? tr('Save') : tr('Create'), value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#cat-name', sheet);
        input.value = existing ? existing.name : '';
        let picked = color;
        $('#cat-colors', sheet).addEventListener('click', (e) => {
          const b = e.target.closest('[data-color]');
          if (!b) return;
          e.preventDefault();
          picked = b.dataset.color;
          $$('.color-btn', sheet).forEach((x) => x.classList.toggle('selected', x === b));
        });
        input.focus();
        input.select();
        return () => ({ name: input.value.trim(), color: picked });
      },
      validate(value, data, sheet) {
        if (value !== 'ok') return true;
        const err = $('#cat-error', sheet);
        let msg = '';
        if (!data.name) msg = tr('Give the category a name.');
        else if (state.lib.categories.some((c) => c !== existing && c.name.toLowerCase() === data.name.toLowerCase()))
          msg = tr('You already have a category with that name.');
        err.textContent = msg;
        err.hidden = !msg;
        if (msg) $('#cat-name', sheet).focus();
        return !msg;
      }
    }).then((res) => (res && res.value === 'ok' ? res.data : null));
  }

  async function newCategory(assignTo) {
    closeMenu();
    const data = await categorySheet(null);
    if (!data) return null;
    const cat = PV.normalizeCategory({ id: PV.uid(), name: data.name, color: data.color });
    state.lib.categories.push(cat);
    scheduleSave();
    if (assignTo) setCategory(assignTo, cat.id);
    else renderAll();
    return cat;
  }

  async function editCategory(cat) {
    const data = await categorySheet(cat);
    if (!data) return;
    cat.name = data.name;
    cat.color = data.color;
    scheduleSave();
    renderAll();
  }

  async function deleteCategory(cat) {
    const n = state.lib.prompts.filter((p) => p.categoryId === cat.id).length;
    const ok = await confirmSheet({
      title: tr`Delete the “${cat.name}” category?`,
      message: n
        ? tr`${plural(n, 'prompt')} in it won’t be deleted. ${n === 1 ? tr('It moves') : tr('They move')} to Uncategorized.`
        : tr('There are no prompts in it.'),
      confirm: tr('Delete Category'),
      danger: true
    });
    if (!ok) return;
    const at = state.lib.categories.indexOf(cat);
    const ids = state.lib.prompts.filter((p) => p.categoryId === cat.id).map((p) => p.id);
    state.lib.prompts.forEach((p) => {
      if (p.categoryId === cat.id) p.categoryId = null;
    });
    state.lib.categories = state.lib.categories.filter((c) => c !== cat);
    if (state.view === `cat:${cat.id}`) state.view = 'all';
    const text = tr`Deleted “${short(cat.name)}”`;
    remember(text, () => {
      if (findCategory(cat.id)) return false;
      // As new, or a connected device would take it away again.
      state.lib.categories.splice(at, 0, { ...cat, ...(cat.updatedAt ? { updatedAt: Date.now() } : {}) });
      ids.map(findPrompt).forEach((p) => p && !p.categoryId && (p.categoryId = cat.id));
      return true;
    });
    scheduleSave();
    ensureSelection();
    renderAll();
    hud(text, 'trash', true);
  }

  async function renameTagFlow(tag) {
    const res = await openSheet({
      html: tr`<h2>Rename Tag</h2><p>Renames #${esc(tag)} everywhere it’s used.</p>
        <label class="field"><span>New name</span><input class="text-field" id="tag-name" maxlength="40" spellcheck="false" /></label>`,
      actions: [
        { label: tr('Cancel'), value: null },
        { label: tr('Rename'), value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#tag-name', sheet);
        input.value = tag;
        input.focus();
        input.select();
        return () => PV.normalizeTag(input.value);
      },
      validate: (value, data) => value !== 'ok' || !!data
    });
    if (!res || res.value !== 'ok' || res.data === tag) return;
    PV.renameTag(state.lib, tag, res.data);
    if (state.view.toLowerCase() === `tag:${tag.toLowerCase()}`) state.view = `tag:${res.data}`;
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function deleteTagFlow(tag) {
    const n = state.lib.prompts.filter((p) => p.tags.some((t) => t.toLowerCase() === tag.toLowerCase())).length;
    const ok = await confirmSheet({
      title: tr`Remove the tag #${tag}?`,
      message: tr`It will be taken off ${plural(n, 'item')}. Nothing else about them changes.`,
      confirm: tr('Remove Tag'),
      danger: true
    });
    if (!ok) return;
    PV.removeTag(state.lib, tag);
    if (state.view.toLowerCase() === `tag:${tag.toLowerCase()}`) state.view = 'all';
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  /* ============================================================
     Menus
     ============================================================ */

  function categoryMenuItems(p) {
    return [
      { label: tr('No Category'), checked: !p.categoryId, action: () => setCategory(p, null) },
      state.lib.categories.length ? { sep: true } : null,
      ...state.lib.categories.map((c) => ({
        label: c.name,
        dot: c.color,
        checked: p.categoryId === c.id,
        action: () => setCategory(p, c.id)
      })),
      { sep: true },
      { label: tr('New Category…'), action: () => newCategory(p) }
    ];
  }

  /** Adding a tag you already use. New ones are typed in the item itself. */
  function addTagItem(p) {
    const has = new Set(p.tags.map((t) => t.toLowerCase()));
    const tags = PV.allTags(state.lib).filter((t) => !has.has(t.name.toLowerCase()));
    if (!tags.length) return null;
    const add = (name) => {
      p.tags = PV.uniqueTags(p.tags.concat(name));
      touch(p);
      renderAll();
    };
    return { label: tr('Add Tag…'), icon: I.tag, action: (pos) => openMenu(tags.map((t) => ({ label: '#' + t.name, action: () => add(t.name) })), pos) };
  }

  function categoryEditItems(cat) {
    return [
      { label: tr('Edit Category…'), icon: I.pencil, action: () => editCategory(cat) },
      { heading: tr('Color') },
      {
        colors: true,
        selected: cat.color,
        onPick: (c) => {
          cat.color = c;
          scheduleSave();
          renderAll();
        }
      },
      { sep: true },
      { label: tr('Delete Category…'), icon: I.trash, danger: true, action: () => deleteCategory(cat) }
    ];
  }

  /** The ⋯ menu above the list: everything that isn't needed all the time. */
  function libraryMenu(anchor) {
    const tags = PV.allTags(state.lib);
    const { trash, archive: archived } = PV.countViews(state.lib);
    const cat = state.view.startsWith('cat:') ? findCategory(state.view.slice(4)) : null;
    const tag = state.view.startsWith('tag:') ? state.view.slice(4) : null;
    openMenu(
      [
        tags.length
          ? {
              label: tr('Tags…'),
              icon: I.tag,
              action: (pos) =>
                openMenu(
                  tags.map((t) => ({ label: '#' + t.name, hint: t.count.toLocaleString(tr.dates), checked: state.view === `tag:${t.name}`, action: () => goTo(`tag:${t.name}`) })),
                  pos
                )
            }
          : null,
        { label: tr('Archive'), icon: I.archive, hint: archived ? archived.toLocaleString(tr.dates) : '', action: () => goTo('archive') },
        { label: tr('Recently Deleted'), icon: I.trash, hint: trash ? trash.toLocaleString(tr.dates) : '', action: () => goTo('trash') },
        { sep: true },
        cat ? { label: tr`Edit “${short(cat.name)}”…`, icon: I.pencil, action: (pos) => openMenu(categoryEditItems(cat), pos) } : null,
        tag ? { label: tr('Rename Tag…'), icon: I.pencil, action: () => renameTagFlow(tag) } : null,
        tag ? { label: tr('Remove Tag…'), icon: I.trash, danger: true, action: () => deleteTagFlow(tag) } : null,
        { label: tr('New Category…'), icon: I.folder, action: () => newCategory(null) },
        { label: tr('Sorting Rules…'), icon: I.sort, action: () => openSettings('rules') },
        { label: tr('Add Text Files…'), icon: I.file, pc: true, action: bringTexts },
        { label: tr('Surprise Me'), icon: I.dice, action: surprise },
        { label: tr('Keyboard Shortcuts'), icon: I.keyboard, hint: '?', pc: true, action: showShortcuts },
        state.past.length ? { label: tr('Undo History…'), icon: I.undo, action: (pos) => openMenu(historyMenuItems(), pos) } : null
      ],
      anchor
    );
  }

  function promptMenuItems(p) {
    if (p.deletedAt) {
      return [
        { label: tr('Restore'), icon: I.restore, action: () => restorePrompt(p) },
        { sep: true },
        { label: tr('Delete Permanently…'), danger: true, action: () => deleteForever(p) }
      ];
    }
    if (PV.isLink(p)) return linkMenuItems(p);
    return [
      settings().oneTap && Mobile.on ? { label: tr('Open'), icon: I.compose, action: () => openItem(p) } : null,
      { label: tr('Copy Prompt'), icon: I.copy, hint: 'Ctrl+Enter', action: () => copyPrompt(p) },
      ...shortMenuItems(p)
    ];
  }

  /** What you use most. The rest is one step further, under More. `here` is on the prompt's own page. */
  function shortMenuItems(p, here) {
    const blanks = PV.extractVariables(p.content).length > 0;
    const more = [
      here ? { label: tr('Add a Page…'), icon: I.duplicate, action: () => studio.addPage(p) } : null,
      sendItem(p),
      { label: tr('Give to a Friend…'), icon: I.qr, action: () => giveSheet(p) },
      blanks ? { label: tr('Copy Without Filling Blanks'), icon: I.copy, action: () => copyPrompt(p, true) } : null,
      { sep: true },
      { label: tr('Quick Look'), icon: I.eye, hint: tr('Space'), pc: true, action: togglePeek },
      { label: tr('Open in Its Own Window'), icon: I.window, hint: 'Ctrl+O', pc: true, action: () => openOwn(p) },
      { label: tr('Export as Markdown…'), icon: I.exportDoc, hint: 'Ctrl+E', pc: true, action: () => exportMarkdown(p) },
      blanks ? { label: tr('Export Without Filling Blanks…'), pc: true, action: () => exportMarkdown(p, true) } : null,
      { sep: true },
      here ? null : { label: p.favorite ? tr('Remove from Favorites') : tr('Add to Favorites'), icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      here ? null : addTagItem(p),
      { label: tr('Duplicate'), icon: I.duplicate, hint: 'Ctrl+D', action: () => duplicatePrompt(p) },
      here ? { label: tr('Save This Version…'), icon: I.star, action: () => nameVersion(p) } : null,
      here || history[p.id] || p.saved ? { label: tr('Earlier Versions…'), icon: I.clock, action: () => versionsSheet(p) } : null,
      here ? { label: tr('Works Best With…'), icon: I.sparkle, hint: p.bot || '', action: (pos) => openMenu(botItems(p), pos) } : null,
      shareItem(p),
      { sep: true },
      { label: p.archivedAt ? tr('Unarchive') : tr('Archive', 'do'), icon: I.archive, hint: 'Ctrl+Shift+A', action: () => toggleArchive(p) }
    ];
    return [
      { label: tr('Copy As…'), icon: I.copy, action: (pos) => openMenu(copyItems(p), pos) },
      { label: tr('Move to Category…'), icon: I.folder, action: (pos) => openMenu(categoryMenuItems(p), pos) },
      { label: p.pinned ? tr('Unpin') : tr('Pin to the Top'), icon: I.pin, action: () => togglePin(p) },
      { label: tr('More…'), icon: I.ellipsis, action: (pos) => openMenu(more, pos) },
      { sep: true },
      { label: tr('Delete'), icon: I.trash, hint: tr('Del'), danger: true, action: () => trashPrompt(p) }
    ];
  }

  function closeMenu() {
    if (!state.menu) return;
    const el = state.menu.el;
    el.classList.add('closing');
    setTimeout(() => el.remove(), 130);
    if (state.menu.anchor) state.menu.anchor.classList.remove('active');
    state.lastClosedAnchor = state.menu.anchor || null;
    state.lastClosedAt = Date.now();
    state.menu = null;
  }

  /** anchor: an element (menu opens below it) or {x, y} (context menu). */
  function openMenu(items, anchor) {
    const anchorEl = anchor instanceof Element ? anchor : null;
    if (anchorEl && state.lastClosedAnchor === anchorEl && Date.now() - state.lastClosedAt < 250) {
      state.lastClosedAnchor = null;
      return; // the click that closed this menu shouldn't re-open it
    }
    closeMenu();
    const m = document.createElement('div');
    m.className = 'menu';
    m.setAttribute('role', 'menu');
    let pos = { x: 0, y: 0 };
    const actions = [];
    let turn = null; // goes to another tab

    // `pc` is for what a phone doesn't have.
    const fill = (m, items) => items.filter((it) => it && !(it.pc && Mobile.on)).forEach((it) => {
      if (it.tabs) {
        const bar = document.createElement('div');
        const body = document.createElement('div');
        bar.className = 'segmented menu-tabs';
        bar.setAttribute('role', 'tablist');
        body.className = 'menu-body scroll';
        bar.innerHTML = it.tabs.map((t) => `<button role="tab">${esc(t.name)}</button>`).join('');
        let at = 0;
        const show = (i) => {
          at = (i + it.tabs.length) % it.tabs.length;
          $$('button', bar).forEach((b, j) => {
            b.classList.toggle('on', j === at);
            b.setAttribute('aria-selected', String(j === at));
          });
          body.replaceChildren();
          actions.length = 0;
          if (state.menu) state.menu.focus = -1;
          fill(body, it.tabs[at].items);
        };
        bar.addEventListener('click', (e) => {
          const i = $$('button', bar).indexOf(e.target.closest('button'));
          if (i < 0) return;
          show(i);
          it.onTab(i);
        });
        turn = (by) => {
          show(at + by);
          it.onTab(at);
        };
        m.classList.add('panel');
        m.append(bar, body);
        show(it.at);
        return;
      }
      if (it.sep) {
        if (m.lastElementChild && !m.lastElementChild.classList.contains('menu-sep')) {
          const s = document.createElement('div');
          s.className = 'menu-sep';
          m.append(s);
        }
        return;
      }
      if (it.colors) {
        const row = document.createElement('div');
        row.className = 'menu-colors';
        row.innerHTML = PV.COLORS.map(
          (c) =>
            `<button class="color-btn c-${c}${c === it.selected ? ' selected' : ''}" data-color="${c}" title="${c}" aria-label="${c}"></button>`
        ).join('');
        row.addEventListener('click', (e) => {
          const b = e.target.closest('[data-color]');
          if (!b) return;
          closeMenu();
          it.onPick(b.dataset.color);
        });
        m.append(row);
        return;
      }
      if (it.signs) {
        const row = document.createElement('div');
        row.className = 'menu-signs';
        it.signs.forEach((s) => {
          const b = document.createElement('button');
          b.textContent = s;
          b.setAttribute('aria-label', tr`Insert ${s}`);
          b.addEventListener('click', () => {
            closeMenu();
            state.lastClosedAnchor = null;
            it.onPick(s);
          });
          row.append(b);
        });
        m.append(row);
        return;
      }
      if (it.heading) {
        const h = document.createElement('div');
        h.className = 'menu-heading';
        h.textContent = it.heading;
        m.append(h);
        return;
      }
      const b = document.createElement('button');
      b.className = 'menu-item' + (it.danger ? ' danger' : '');
      b.setAttribute('role', 'menuitem');
      const lead = it.checked ? I.check : it.bar ? `<i class="role r-${it.bar}"></i>` : it.dot ? `<span class="dot c-${it.dot}"></span>` : it.icon || '';
      b.innerHTML = `<span class="check">${lead}</span><span class="label">${esc(it.label)}</span>${
        it.hint ? `<span class="hint">${esc(it.hint)}</span>` : ''
      }`;
      b.addEventListener('click', () => {
        closeMenu();
        state.lastClosedAnchor = null; // what comes next may open at the same button
        it.action(pos);
      });
      b.addEventListener('mousemove', () => focusMenuItem(actions.indexOf(b)));
      actions.push(b);
      m.append(b);
    });
    fill(m, items);
    if (m.lastElementChild && m.lastElementChild.classList.contains('menu-sep')) m.lastElementChild.remove();

    els.overlay.append(m);
    const w = m.offsetWidth;
    const h = m.offsetHeight;
    let x;
    let y;
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      x = r.left;
      y = r.bottom + 4;
      if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 4);
      anchorEl.classList.add('active');
    } else {
      x = anchor.x;
      y = anchor.y;
      if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
    }
    if (x + w > window.innerWidth - 8) x = Math.max(8, window.innerWidth - w - 8);
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    // Menus grow out of what opened them.
    const from = anchorEl ? anchorEl.getBoundingClientRect() : { left: anchor.x, width: 0, top: anchor.y, height: 0 };
    m.style.transformOrigin = `${from.left + from.width / 2 - x}px ${from.top + from.height / 2 - y}px`;
    pos = { x, y };
    state.menu = { el: m, anchor: anchorEl, actions, turn, focus: -1 };
  }

  function focusMenuItem(i) {
    if (!state.menu) return;
    state.menu.actions.forEach((b, j) => b.classList.toggle('focus', j === i));
    state.menu.focus = i;
  }

  function handleMenuKey(e) {
    const menu = state.menu;
    const n = menu.actions.length;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!n) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      focusMenuItem(menu.focus === -1 ? (d === 1 ? 0 : n - 1) : (menu.focus + d + n) % n);
    } else if (menu.turn && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      menu.turn(e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (menu.focus >= 0) menu.actions[menu.focus].click();
    }
  }

  function sortMenu(anchor) {
    openMenu(
      [
        { heading: tr('Sort By') },
        ...Object.keys(SORT_LABELS).filter((k) => k !== 'rating' || isLinkView(state.view) || settings().sort === k).map((k) => ({
          label: SORT_LABELS[k],
          checked: settings().sort === k,
          action: () => {
            // The first time, your own order starts with how it is now.
            if (k === 'own' && !state.lib.prompts.some((p) => p.order !== undefined)) PV.startOwnOrder(state.lib, settings().sort);
            settings().sort = k;
            scheduleSave();
            renderList();
            if (k === 'own') hud(tr('Drag them into the order you like'), 'move');
          }
        }))
      ],
      anchor
    );
  }

  /* ============================================================
     Sheets
     ============================================================ */

  /**
   * Opens a modal sheet. Resolves to { value, data } for the clicked action, or null when dismissed.
   * onMount(sheet, submit) may return a function that reads the sheet's data.
   */
  function openSheet({ html, wide, actions, onMount, validate }) {
    closeMenu();
    return new Promise((resolve) => {
      const prevFocus = document.activeElement;
      const under = state.sheet; // Settings, usually
      const scrim = document.createElement('div');
      scrim.className = 'scrim';
      scrim.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">
        <div class="sheet-body">${html}</div>
        <div class="sheet-actions">${actions
          .map(
            (a, i) =>
              `<button class="btn${a.primary ? ' btn-primary' : ''}${a.danger ? ' btn-danger' : ''}${a.left ? ' left' : ''}" data-sheet-action="${i}">${
                a.icon || ''
              }${esc(a.label)}</button>`
          )
          .join('')}</div></div>`;
      els.overlay.append(scrim);
      const sheet = scrim.firstElementChild;
      let reader = null;
      let done = false;
      const me = { finish: (result) => finish(result) };

      const finish = (result) => {
        if (done) return;
        done = true;
        me.done = true;
        if (state.sheet === me) state.sheet = under && !under.done ? under : null;
        scrim.classList.add('closing');
        setTimeout(() => scrim.remove(), 180);
        if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') prevFocus.focus();
        resolve(result);
      };

      const submit = (value) => {
        const data = reader ? reader() : undefined;
        // Cancel always works.
        if (value != null && validate && !validate(value, data, sheet)) return;
        finish(value === null || value === undefined ? null : { value, data });
      };

      sheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sheet-action]');
        if (b) submit(actions[Number(b.dataset.sheetAction)].value);
      });
      scrim.addEventListener('mousedown', (e) => {
        if (e.target === scrim) finish(null);
      });
      scrim.addEventListener('keydown', (e) => {
        // Keys pressed inside a sheet never reach the app's global shortcuts.
        e.stopPropagation();
        if (state.menu) {
          handleMenuKey(e);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        } else if (e.key === 'Enter' && !e.shiftKey && (e.target.tagName === 'INPUT' || e.target.id === 'link-address')) {
          e.preventDefault();
          const primary = actions.find((a) => a.primary);
          if (primary) submit(primary.value);
        }
      });

      state.sheet = me;
      if (onMount) reader = onMount(sheet, submit) || null;
      if (!sheet.contains(document.activeElement)) {
        const primary = $('.btn-primary', sheet) || $('.btn', sheet);
        if (primary) primary.focus();
      }
    });
  }

  /** Closes Settings and whatever lies on it. */
  function closeSheets() {
    while (state.sheet) state.sheet.finish(null);
  }

  function confirmSheet({ title, message, confirm, danger }) {
    return openSheet({
      html: `<div class="alert-icon">${danger ? I.trash : I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [
        { label: tr('Cancel'), value: null },
        { label: confirm || tr('OK'), value: 'ok', primary: !danger, danger: !!danger }
      ]
    }).then((r) => !!(r && r.value === 'ok'));
  }

  function alertSheet(title, message) {
    return openSheet({
      html: `<div class="alert-icon">${I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [{ label: tr('OK'), value: 'ok', primary: true }]
    });
  }

  /* ---------- settings ---------- */

  /**
   * Colors everything. Both the light and the dark colors go into one stylesheet, so switching
   * between them is up to the browser. (On Windows the page isn't always told that it happened.)
   * `smooth` fades from the old colors to the new ones.
   */
  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  let themeTimer = null;
  let shownPalette = '';
  function applyTheme(smooth) {
    const root = document.documentElement;
    clearTimeout(themeTimer);
    root.classList.toggle('theming', !!smooth);
    themeTimer = setTimeout(() => root.classList.remove('theming'), 600);
    const now = new Date();
    shownPalette = Theme.activePalette(settings(), now);
    themeSheet.replaceSync(Theme.css(settings(), now, true));
    if (Mobile.on) {
      const dark = Mobile.dress(settings().theme);
      if (api.phone) api.phone.bars(dark).catch(console.error);
    }
    glow.update();
  }

  /** Themes that change by themselves. */
  function followClock() {
    seasons.update();
    glow.update();
    renderHome(); // the greeting, and the day
    if (shownPalette !== Theme.activePalette(settings(), new Date())) applyTheme(true);
  }

  const seasons = window.PVSeasons.create(() => (state.lib && settings().seasonal && !document.documentElement.classList.contains('saver') ? Theme.season(new Date()) : null));

  // Pure black is for screens that turn black pixels off, so that stays black.
  const glow = window.PVGlow.create((dark) => !!state.lib && settings().glow && !(settings().backdrop && backdrop) && !(dark && settings().black) && !document.documentElement.classList.contains('saver'));

  /* ---------- on battery ---------- */

  let power = null;

  /** Fewer effects while a laptop runs on its battery. */
  function savePower() {
    const save = !!power && !power.charging && settings().battery;
    document.documentElement.classList.toggle('saver', save);
    seasons.update();
    glow.update();
  }

  async function watchPower() {
    if (!navigator.getBattery) return;
    power = await navigator.getBattery().catch(() => null);
    if (!power) return;
    power.addEventListener('chargingchange', savePower);
    savePower();
  }

  function moveDock(side) {
    settings().dock = side;
    scheduleSave();
    dock.side = side;
  }

  const SWITCHES = ['closeToTray', 'launchAtLogin', 'linkPreviews', 'intro', 'introSound', 'clickSounds', 'typeSounds', 'voiceCommands', 'magnify', 'seasonal', 'startHome', 'black', 'dockLabels', 'battery', 'updates', 'dockPop', 'vivid', 'shine', 'glow', 'liveWords', 'compact', 'backup', 'oneTap', 'tips', 'pasteFor', 'roleColors', 'tagIdeas', 'showBots'];
  const AWAY = { 0: tr('Never'), 2: tr('After 2 days'), 3: tr('After 3 days'), 5: tr('After 5 days'), 7: tr('After a week') };
  const DOCK_WAITS = { 3: tr('3 seconds'), 5: tr('5 seconds'), 10: tr('10 seconds'), 30: tr('30 seconds'), 0: tr('Only while typing'), '-1': tr('Never') };

  function setUpDock() {
    const s = settings();
    dock.size = s.dockSize;
    dock.labels = s.dockLabels;
    dock.magnify = s.magnify;
    dock.shine = s.shine;
    dock.leaves(s.dockLeave, s.bubble);
    document.documentElement.classList.toggle('vivid', s.vivid);
    dock.waits = s.dockRest;
    dock.arrange(s.dockItems);
  }

  /** Tells Windows about the settings that it takes part in. */
  async function applyNative() {
    scheduleSave();
    try {
      const r = await api.applySettings(settings());
      state.hotkeyOk = !r || r.hotkeyOk !== false;
      state.saveOk = !r || r.saveOk !== false;
    } catch (err) {
      console.error(err);
    }
  }

  const hotkeyLabel = () => (HOTKEYS.find((h) => h.value === settings().hotkey) || { label: settings().hotkey || tr('Off') }).label.replace('Space', tr('Space'));
  const saveKeysLabel = () => (SAVE_KEYS.find((k) => k.value === settings().saveKeys) || { label: settings().saveKeys }).label;
  const openTour = (seen) => Tour.show(Tour.newsFor(state.info.version) ? state.info.version : '2.7.5', { openSheet, seen, shortcut: settings().hotkey && hotkeyLabel(), saveKeys: settings().saveKeys && saveKeysLabel(), act: () => showLicenses() });
  const showShortcuts = () => Tour.shortcuts({ openSheet, shortcut: settings().hotkey && hotkeyLabel(), saveKeys: settings().saveKeys === 'double' ? 'Ctrl C C' : settings().saveKeys && saveKeysLabel() });

  /** Ambren's own license, and those of everything in it. The texts are only loaded for this. */
  async function showLicenses() {
    if (!window.PVLicenses) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'licenses.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.append(s);
      });
    }
    const { own, parts, texts } = window.PVLicenses;
    const mine = [{ name: 'Ambren', license: 'GPL-3.0-only', texts: [own] }, ...parts.filter((p) => !p.on || p.on === (Mobile.on ? 'phone' : 'pc'))];
    const row = (p, i) => `<details data-part="${i}"><summary><span>${esc(p.name)}</span><small>${esc(p.license)}</small></summary></details>`;
    const result = await openSheet({
      wide: true,
      html: tr`<h2>Licenses</h2>
        <p>Copyright (c) 2026 Y0SK4R (Ambren). Ambren is free software: you can share and change it under the GNU General Public License, version 3 only. It comes without any warranty.</p>
        <div class="licenses">${row(mine[0], 0)}<h3>The work of others</h3>${mine.slice(1).map((p, i) => row(p, i + 1)).join('')}</div>`,
      actions: [{ label: tr('Source Code'), value: 'source', left: true }, { label: tr('Done'), value: 'ok', primary: true }],
      onMount(sheet) {
        // A text is only added when it's opened: together they're long.
        $$('details', sheet).forEach((d) =>
          d.addEventListener('toggle', () => {
            if (!d.open || $('pre', d)) return;
            const p = mine[Number(d.dataset.part)];
            if (p.crate) d.insertAdjacentHTML('beforeend', tr`<p>Source code: crates.io/crates/${esc(p.crate)}</p>`);
            p.texts.forEach((t) => {
              const pre = document.createElement('pre');
              pre.textContent = texts[t];
              d.append(pre);
            });
          })
        );
      }
    });
    if (result && result.value === 'source') api.openLink('https://github.com/Y0SK4R/prompt-vault');
  }

  // Other words people may look for in Settings, by a part of what's there.
  const ALSO = {
    Language: tr('idioma language spanish español english inglés'),
    Appearance: tr('dark light mode night'),
    'Pure black': tr('oled dark'),
    Corners: tr('round square'),
    'Weekly goal': tr('ring streak target'),
    'Days off': tr('weekend rest streak'),
    'Remind me': tr('notification reminder'),
    'Quick shortcut': tr('hotkey keyboard bar'),
    'Save what you copy': tr('hotkey keyboard shortcut clipboard'),
    'Paste for me': tr('insert type clipboard'),
    'Open at login': tr('startup boot start with windows'),
    'Read page details': tr('internet online privacy links'),
    'Speech model': tr('microphone dictation voice download'),
    'A backup every': tr('back up safe copy daily'),
    'Back up now': tr('copy save'),
    'Go back to': tr('restore backup undo'),
    Export: tr('back up save copy json move'),
    'Your picture': tr('photo avatar profile image'),
    Picture: tr('wallpaper photo image background'),
    Compact: tr('dense small rows'),
    'Which one': tr('speech model fast accurate'),
    'Your year': tr('recap summary statistics'),
    'Text files': tr('txt md import bring'),
    'USB stick': tr('portable travel'),
    'New versions': tr('update upgrade internet'),
    Licenses: tr('open source gpl copyright credits legal about'),
    'First steps': tr('onboarding welcome tutorial setup'),
    'Good to know': tr('terms of use license warranty privacy open source gpl'),
    'Font': tr('letters typeface text'),
    'Size of the text': tr('font letters larger smaller'),
    'Colors in the margin': tr('role instructions context example'),
    'Words to leave alone': tr('check filler vague'),
    'Tags that may fit': tr('suggest suggestions'),
    'Deleted things': tr('trash bin recently deleted days'),
    'Categories': tr('off phone private apart'),
    Position: tr('left right bottom'),
    'Moving colors': tr('background animation gradient'),
    'Words while': tr('live dictation voice'),
    'How it goes': tr('hide animation bubble slide fade'),
    'Shape of the bubble': tr('round drop star')
  };

  // The categories, in order: [id, name, icon].
  const PAGES = [
    ['you', tr('You'), 'person'],
    ['writing', tr('Writing'), 'pencil'],
    ['appearance', tr('Appearance'), 'brush'],
    ['dock', tr('Dock'), 'dock'],
    ['home', tr('Home & Calendar'), 'home'],
    ['general', tr('General'), 'gear'],
    ['sorting', tr('Sorting & Links'), 'sort'],
    ['sounds', tr('Sounds'), 'speaker'],
    ['voice', tr('Voice Typing'), 'mic'],
    ['library', tr('Library'), 'tray'],
    ['phone', tr('Phone'), 'phone'],
    ['help', tr('Updates & Help'), 'refresh']
  ];
  if (Mobile.on) PAGES.unshift(['phone', tr('Computer'), 'window'], ...PAGES.splice(0).filter(([id]) => id !== 'phone'));

  /** What's only for Windows. A phone keeps it out of sight. */
  const PC_PAGES = ['voice'];
  const PC_ROWS = '[data-set=hotkey], [data-set=saveKeys], [data-set=pasteFor], [data-set=closeToTray], [data-set=launchAtLogin], [data-set=remind], [data-set=magnify], [data-set=shine], [data-set=dockRest], [data-set=battery], [data-set=typeSounds], [data-set=dockPop], [data-set=keyFeel], [data-choose=hotkeyOpens], [data-choose=desktopDock], [data-choose=dockLeave], [data-choose=bubble], [data-set-dock]';
  function trimSettings(body) {
    $$(PC_ROWS, body).forEach((b) => b.closest('.settings-row').classList.add('pc'));
    $('[data-set=export]', body).closest('.settings-group').classList.add('pc');
    $('[data-set=shortcuts]', body).closest('.settings-row').classList.add('pc');
    PC_PAGES.forEach((id) => $(`.set-page[data-page=${id}]`, body).classList.add('pc'));
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) walk.currentNode.data = walk.currentNode.data
        .replace(tr('this computer'), tr('this phone'))
        .replace(tr(' for new versions and the speech model'), tr(' to get what you share from the web'))
        .replace(tr('Click one'), tr('Tap one'))
        .replace(tr('click its cross'), tr('tap its cross'))
        .replace(tr('Click or press any key'), tr('Tap'));
  }

  /** A small window that shows what the settings do. */
  const miniature = () => `<div class="mini" aria-hidden="true"><div class="mini-back"></div><div class="mini-list"><b></b>${'<p><u></u><u></u></p>'.repeat(7)}</div><div class="mini-page"><b></b><u></u><u></u><u></u><u></u></div><div class="mini-dock"></div></div>`;

  /** Settings cover the whole window. `at` is a category, or the id of the part to go to. */
  function openSettings(at) {
    if (state.sheet || state.welcome) return;
    if (state.peek) closePeek();
    if (state.fill) state.fill.finish(null);
    closeMenu();
    let body;
    const feels = (key, label, all) => `<div class="settings-row"><div class="lbl">${label}</div>
            <div class="segmented" role="radiogroup" aria-label="${label}">${all.map((f) => `<button data-feel-of="${key}" data-feel="${f}" role="radio">${tr(f[0].toUpperCase() + f.slice(1))}</button>`).join('')}</div></div>`;
    const page = (id, html) => `<section class="set-page" data-page="${id}" role="tabpanel" aria-label="${PAGES.find((p) => p[0] === id)[1].replace('&', '&amp;')}"><h2>${PAGES.find((p) => p[0] === id)[1].replace('&', '&amp;')}</h2>${html}</section>`;
    const toggle = (key, label, hint) => `<div class="settings-row"><div class="lbl">${label}<small>${hint}</small></div>
      <button class="switch" data-set="${key}" role="switch" aria-label="${label}"></button></div>`;
    const slider = (key, most, label, ends, least = 0) => `<div class="settings-row"><div class="lbl">${label}</div><div class="slider"><span>${ends[0]}</span>
      <input type="range" min="${least}" max="${most}" data-range="${key}" aria-label="${label}" /><span>${ends[1]}</span></div></div>`;
    const colorRow = (key, label, hint) => tr`<div class="settings-row"><div class="lbl">${label}<small>${hint}</small></div>
      <div class="swatches" data-color-for="${key}">${Theme.SWATCHES.map((c) => `<button class="color-btn" data-hex="${c}" style="--dot: ${c}" title="${c}" aria-label="${c}"></button>`).join('')}
        <label class="any-color" title="Any color"><input type="color" aria-label="${label}: any color" /></label></div></div>`;
    const choice = (key, all, label) => `<div class="segmented" role="radiogroup" aria-label="${label}">${all.map(([v, name]) => `<button data-choose="${key}" data-value="${v}" role="radio">${name}</button>`).join('')}</div>`;
    // In the order of the calendar here. January 4, 2026 is a Sunday.
    const weekdays = () => Array.from({ length: 7 }, (_, i) => (window.PVCalendar.firstDay + i) % 7).map((d) => ({ d, name: new Date(2026, 0, 4 + d, 12).toLocaleDateString(tr.dates, { weekday: 'long' }) }));
    const cards = Theme.PALETTES.concat({ id: 'custom', name: tr('Custom') });
    const scheduleRow = (part, label) => tr`<div class="settings-row"><div class="lbl">${label}</div><div class="pair">
      <button class="select-btn" data-part="${part}" aria-label="${label} theme"></button><span>from</span>
      <input type="time" class="time" data-time="${part}At" aria-label="${label} starts at" /></div></div>`;

    const aboutHtml = `<div class="about">Ambren ${esc(state.info.version || '')}</div>`;
    const render = () => {
      body.innerHTML = tr`
        <p class="settings-none" hidden>Nothing in Settings is called that.</p>
        ${page('you', tr`
        <div class="settings-group" id="you-group"><div class="settings-card">
          <div class="settings-row you-row"><button class="me large" data-set="picture" title="Choose a picture" aria-label="Choose a picture"></button><div class="lbl">Your picture<small>Next to the greeting on the home screen. It stays on this computer.</small></div>
            <button class="btn" data-set="adjustPicture">Adjust…</button><button class="btn" data-set="picture">Choose…</button><button class="btn" data-set="noPicture">Remove</button></div>
          <div class="settings-row"><div class="lbl">Your name<small>For the greeting. It stays on this computer.</small></div>
            <input class="text-field your-name" data-name maxlength="40" spellcheck="false" autocomplete="off" aria-label="Your name" value="${esc(settings().name)}" /></div>
        </div></div>
        <div class="settings-group"><h3>Looking back</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Your year in numbers<small>What you copied, wrote and saved, and the prompts you used most.</small></div><button class="btn" data-set="year">Show ${new Date().getFullYear()}</button></div>
          <div class="settings-row"><div class="lbl">This month in numbers</div><button class="btn" data-set="month">Show</button></div>
        </div></div>`)}
        ${page('writing', tr`
        <div class="settings-group"><h3>Text</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Font</div>${choice('writeFont', Object.entries(PV.WRITE_FONTS), tr('Font'))}</div>
          ${slider('writeSize', 24, tr('Size of the text'), [tr('Small'), tr('Large')], 13)}
          <p class="write-sample" aria-hidden="true">Explain it to me in three simple sentences.</p>
          ${toggle('roleColors', tr('Colors in the margin'), tr('A line that begins with “Instructions:”, “Context:” or “Example:” starts a part with a color of its own next to it.'))}
        </div></div>
        <div class="settings-group"><h3>Help while writing</h3><div class="settings-card">
          ${toggle('tagIdeas', tr('Tags that may fit'), tr('Shows a few under the tags of a prompt. One click adds one.'))}
          ${toggle('showBots', tr('Chatbot in the list'), tr('Shows which chatbot a prompt works best with. You choose it in the menu of a prompt.'))}
          <div class="settings-row"><div class="lbl">Words to leave alone<small>Check doesn’t point these out. Put commas between them.</small></div>
            <input class="text-field" data-plain maxlength="600" spellcheck="false" autocomplete="off" placeholder="just, really" aria-label="Words to leave alone" value="${esc(settings().plainWords.join(', '))}" /></div>
        </div></div>`)}
        ${page('appearance', tr`
        ${miniature()}
        <div class="settings-group"><h3>Theme</h3>
          <div class="themes" role="radiogroup" aria-label="Theme">${cards
            .map(
              (t) => `<button class="theme-card" data-palette="${t.id}" role="radio"><span class="theme-art"><i></i><b></b><u></u></span><span>${t.name}</span></button>`
            )
            .join('')}</div>
          <div class="settings-card">
          <div class="custom-theme"><div>
            ${colorRow('accent', tr('Main color'), tr('Buttons, highlights and links.'))}
            ${colorRow('tint', tr('Background color'), tr('Mixed softly into the windows and the dock.'))}
            <div class="settings-row"><div class="lbl">Background strength</div><input type="range" min="0" max="100" data-range="strength" aria-label="Background strength" /></div>
          </div></div>
          <div class="settings-row"><div class="lbl">Appearance</div>
            <div class="segmented" role="radiogroup" aria-label="Appearance">${['system', 'light', 'dark']
              .map((t) => `<button data-set-theme="${t}" role="radio">${tr(t[0].toUpperCase() + t.slice(1))}</button>`)
              .join('')}</div></div>
          ${toggle('black', tr('Pure black'), tr('Dark mode turns fully black. Restful at night, and it saves power on OLED screens.'))}
          ${toggle('schedule', tr('Change by time of day'), tr('One theme for the day and one for the night.'))}
          <div class="unfold" id="schedule"><div>
            ${scheduleRow('day', tr('Day'))}
            ${scheduleRow('night', tr('Night'))}
          </div></div>
        </div></div>
        <div class="settings-group"><h3>Your own background</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Picture<small>Lies softly behind everything, so that you can still read well.</small></div>
            <button class="btn" data-set="backdrop">Choose…</button><button class="btn" data-set="noBackdrop">Remove</button></div>
          <div class="unfold" id="backdrop-strength"><div>
            ${slider('backdropStrength', 100, tr('How clearly you see it'), [tr('Faint'), tr('Clear')])}
          </div></div>
        </div></div>
        <div class="settings-group"><h3>Look and feel</h3><div class="settings-card">
          ${toggle('compact', tr('Compact view'), tr('Lower rows and cards, so that more fits on the screen. Categories and tags are left out of the lists.'))}
          ${slider('round', 150, tr('Corners'), [tr('Square'), tr('Round')])}
          ${toggle('glow', tr('Moving colors'), tr('Soft colors of your theme drift slowly behind the home screen.'))}
          ${toggle('seasonal', tr('Seasonal looks'), tr('Blossom in April, fireflies in July, leaves in October and snow in December. They rest while you type.'))}
        </div></div>`)}
        ${page('dock', tr`
        ${miniature()}
        <div class="settings-group" id="arrange-group"><h3>Buttons</h3><div class="settings-card dock-edit">
          <p>Drag them into the order you like. Drag one away, or click its cross, to take it out.</p>
          <div class="dock-strip" role="group" aria-label="In the dock"></div>
          <p class="dock-more">Click one to add it.</p>
          <div class="dock-tray" role="group" aria-label="Not in the dock"></div>
          <button class="btn" data-set="dockReset">Back to How It Was</button>
        </div></div>
        <div class="settings-group" id="dock-group"><h3>Look and behavior</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Position</div>
            <div class="segmented" role="radiogroup" aria-label="Dock position">${PV.DOCK_SIDES.map((d) => `<button data-set-dock="${d}" role="radio">${tr(d[0].toUpperCase() + d.slice(1))}</button>`).join('')}</div></div>
          ${slider('dockSize', 130, tr('Size'), [tr('Small'), tr('Large')], 75)}
          ${slider('glass', 100, tr('Glass'), [tr('Solid'), tr('Clear', 'glass')])}
          ${toggle('vivid', tr('Glass takes on color'), tr('The dock picks up the colors of what’s behind it.'))}
          ${toggle('shine', tr('Light on the glass'), tr('A soft light follows your mouse over the dock.'))}
          ${toggle('dockLabels', tr('Names under the icons'), tr('When off, you see a name when your mouse rests on an icon.'))}
          ${toggle('magnify', tr('Grows under the mouse'), tr('The icons near your mouse get bigger, like on a Mac.'))}
          <div class="settings-row"><div class="lbl">Goes away after<small>It’s back as soon as you move the mouse or stop typing.</small></div>
            <button class="select-btn" data-set="dockRest"></button></div>
          <div class="settings-row"><div class="lbl">How it goes<small>Into a bubble that drops, down like a drawer, or softly fading.</small></div>
            ${choice('dockLeave', [['bubble', tr('Bubble')], ['slide', tr('Slide')], ['fade', tr('Fade')]], tr('How the dock goes'))}</div>
          <div class="unfold" id="bubble"><div><div class="settings-row"><div class="lbl">Shape of the bubble</div>
            ${choice('bubble', [['round', tr('Round', 'bubble')], ['drop', tr('Drop')], ['star', tr('Star')]], tr('Shape of the bubble'))}</div></div></div>
        </div></div>
`)}
        ${page('home', tr`
        <div class="settings-group" id="home-group"><h3>Home</h3><div class="settings-card">
          ${toggle('startHome', tr('Start on the home screen'), tr('Your calendar, what you used last and your favorites.'))}
          <div class="settings-row"><div class="lbl">What’s on it<small>Drag to change the order.</small></div></div>
          <div id="home-list"></div>
        </div></div>
        <div class="settings-group" id="calendar-group"><h3>Calendar</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Weekly goal<small>How many days a week you want to use Ambren. The ring fills up.</small></div>
            <button class="select-btn" data-set="goal"></button></div>
          <div class="settings-row"><div class="lbl">Days off<small>They don’t end your row of days.</small></div>
            <div class="weekdays" role="group" aria-label="Days off">${weekdays().map(({ d, name }) => `<button data-rest="${d}" aria-label="${name}">${name.slice(0, 2)}</button>`).join('')}</div></div>
          <div class="settings-row"><div class="lbl">Remind me<small>One quiet Windows notification when you’ve been away. Only while Ambren is in the tray.</small></div>
            <button class="select-btn" data-set="remind"></button></div>
        </div></div>
`)}
        ${page('general', tr`
        <div class="settings-group"><div class="settings-card">
          <div class="settings-row"><div class="lbl">Quick shortcut<small id="hotkey-hint"></small></div>
            <button class="select-btn" data-set="hotkey"></button></div>
          <div class="settings-row"><div class="lbl">The shortcut opens<small>The small bar finds a prompt on top of what you’re doing.</small></div>
            ${choice('hotkeyOpens', [['bar', tr('Small bar')], ['app', tr('Whole app')]], tr('The shortcut opens'))}</div>
          ${toggle('pasteFor', tr('Paste for me'), tr('What you choose in the small bar is pasted where you were typing. It’s never sent.'))}
          <div class="settings-row"><div class="lbl">Save what you copy<small id="save-hint"></small></div>
            <button class="select-btn" data-set="saveKeys"></button></div>
          <div class="settings-row"><div class="lbl">Dock on the desktop<small>A small one with your favorite prompts, while the window is closed. Drag it where you like.</small></div>
            ${choice('desktopDock', [['off', tr('Off')], ['desktop', tr('Behind windows')], ['top', tr('On top')]], tr('Dock on the desktop'))}</div>
          <div class="settings-row"><div class="lbl">Language<small>Everything you wrote yourself stays as it is.</small></div>
            <div class="segmented" role="radiogroup" aria-label="Language">${Object.entries(tr.names).map(([l, name]) => `<button data-set-language="${l}" role="radio">${I.flags[l]}${name}</button>`).join('')}</div></div>
          ${toggle('intro', tr('Opening animation'), tr('Plays when Ambren starts. Click or press any key to skip it.'))}
          ${toggle('battery', tr('Save battery'), tr('Fewer effects while a laptop isn’t plugged in: no see-through glass and no seasonal looks.'))}
          ${toggle('closeToTray', tr('Keep running in the tray'), tr('Closing the window keeps Ambren ready in the system tray.'))}
          ${state.info.portable ? '' : toggle('launchAtLogin', tr('Open at login'), tr('Starts quietly in the tray when you sign in to Windows.'))}
          ${Mobile.on ? toggle('oneTap', tr('One tap copies'), tr('Tapping a prompt copies it. Hold it to open it. Links still open.')) : ''}
          ${pocket ? pocket.floatHtml : ''}
          ${toggle('tips', tr('Small tips'), tr('One now and then, when it can help. Each comes only once.'))}
        </div></div>${pocket ? `<div id="lock">${pocket.lockHtml}</div>` : ''}
`)}
        ${page('sorting', tr`
        <div class="settings-group" id="rules"><h3>Sorting Rules</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Your own rules<small>They go before the automatic sorting, from top to bottom. What you’ve filed yourself stays where it is.</small></div>
            <button class="btn" data-set="addRule">${I.plus}Add Rule</button></div>
          <div id="rule-list"></div>
          <div class="settings-row" id="sort-now"><div class="lbl">Use them on what you already have</div><button class="btn" data-set="sortNow">Sort Now</button></div>
        </div></div>
        <div class="settings-group"><h3>Links</h3><div class="settings-card">
          ${toggle('linkPreviews', tr('Read page details'), tr('Visits a link once when you save it, for its title, description and icon. When off, Ambren only goes online for new versions and the speech model.'))}
        </div></div>
`)}
        ${page('sounds', tr`
        <div class="settings-group"><div class="settings-card">
          ${Mobile.on ? tr`<div class="settings-row"><div class="lbl">Vibration<small>When you copy, swipe or hold something.</small></div>${choice('buzz', [['off', tr('Off')], ['light', tr('Light', 'buzz')], ['normal', tr('Normal')], ['strong', tr('Strong')]], tr('Vibration'))}</div>` : ''}
          ${toggle('introSound', tr('Opening sound'), tr('Plays along with the opening animation.'))}
          ${toggle('clickSounds', tr('Click sounds'), tr('A soft click for buttons and everything else you can click, and when you copy, move or delete.'))}
          ${toggle('dockPop', tr('Dock pop'), tr('A soft pop when the dock turns into a bubble.'))}
          ${toggle('typeSounds', tr('Typing sounds'), tr('The clicks of a mechanical keyboard while you type.'))}
          ${feels('clickFeel', tr('Sound of the clicks'), PV.CLICK_FEELS)}
          <div class="settings-row"><div class="lbl">Your own click<small id="own-hint"></small></div><button class="btn" data-set="ownClick">Choose…</button></div>
          <div class="settings-row"><div class="lbl">Sound of the keys</div><button class="select-btn" data-set="keyFeel"></button></div>
          ${toggle('quiet', tr('Quiet hours'), tr('No sounds at all between these times.'))}
          <div class="unfold" id="quiet"><div><div class="settings-row"><div class="lbl">Quiet</div><div class="pair"><span>from</span>
            <input type="time" class="time" data-quiet="from" aria-label="Quiet from" /><span>to</span>
            <input type="time" class="time" data-quiet="to" aria-label="Quiet until" /></div></div></div></div>
        </div></div>
`)}
        ${page('voice', tr`
        <div class="settings-group"><div class="settings-card">
          <div class="settings-row"><div class="lbl">Speech model<small id="voice-hint"></small></div><button class="btn" data-set="voice"></button></div>
          <div class="settings-row"><div class="lbl">Which one<small>The faster one takes a third of the time and makes a few more mistakes, mostly outside English.</small></div>
            ${choice('voiceModel', [['fast', tr('Faster')], ['accurate', tr('More accurate')]], tr('Which speech model'))}</div>
          <div class="settings-row"><div class="lbl">Language you speak<small>Choosing one makes it faster.</small></div>
            <button class="select-btn" data-set="voiceLanguage"></button></div>
          <div class="settings-row"><div class="lbl">Microphone</div><button class="select-btn" data-set="microphone"></button></div>
          ${toggle('liveWords', tr('Words while you speak'), tr('Shows what it hears before you’re done. A slow computer skips this by itself.'))}
          ${toggle('voiceCommands', tr('Spoken commands'), tr('Say “new line”, “new paragraph”, “bullet point”, “full stop”, “comma” or “question mark”. Start with “new prompt” to write a new one, and end with “copy that” to copy it. Works in English, Dutch, German, French and Spanish.'))}
        </div></div>
`)}
        ${page('library', tr`
        <div class="settings-group" id="backup-group"><h3>Backups</h3><div class="settings-card">
          ${toggle('backup', tr('A backup every day'), tr('One small file with everything: prompts, links, calendar, settings, earlier versions, pictures and your own sounds. The last seven days stay, and one for every month. Once a week Ambren tries whether the latest one opens.'))}
          <div class="settings-row"><div class="lbl">Where they go<small class="path" id="backup-where"></small></div><button class="btn" data-set="backupFolder">Choose…</button></div>
          <div class="settings-row"><div class="lbl">Back up now<small id="backup-hint"></small></div><button class="btn" data-set="backupNow">Back Up</button></div>
          <div class="settings-row"><div class="lbl">Go back to a backup<small>What you have now is backed up first.</small></div><button class="btn" data-set="restore">Choose…</button></div>
        </div></div>
        <div class="settings-group"><h3>Recently Deleted</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Deleted things stay<small>After that they’re gone for good.</small></div><button class="select-btn" data-set="keepDeleted"></button></div>
        </div></div>
        <div class="settings-group"><h3>Import and export</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Export your prompts<small>Saves your library to a .json file that you can import later, here or somewhere else.</small></div>
            <button class="btn" data-set="export">Export…</button></div>
          <div class="settings-row"><div class="lbl">Import prompts<small>Adds prompts from an Ambren export. Nothing is overwritten unless the import is newer.</small></div>
            <button class="btn" data-set="import">Import…</button></div>
          <div class="settings-row"><div class="lbl">Text files<small>Finds the prompts and links in .txt and .md files, and puts them in the right category.</small></div>
            <button class="btn" data-set="texts">Choose…</button></div>
          <div class="settings-row"><div class="lbl">USB stick<small id="travel-hint">${state.info.travel ? tr('You’re using the copy on the stick. Everything stays on it.') : tr('Puts the app and a copy of your library on a stick, to use on any Windows computer.')}</small></div>
            ${state.info.travel ? '' : tr('<button class="btn" data-set="travel">Choose…</button>')}</div>
          <div class="settings-row"><div class="lbl">Data folder<small>Where Ambren keeps your library on this computer.</small></div>
            <button class="btn" data-set="folder">Show</button></div>
        </div></div>
`)}
        ${page('phone', '<div id="devices"></div>')}
        ${page('help', tr`
        <div class="settings-group" id="updates-group"><h3>Updates</h3><div class="settings-card">
          ${Mobile.on ? toggle('updates', tr('Look for new versions'), tr('Asks GitHub a few times a day, and tells you when there is one. Nothing about you is sent.')) : toggle('updates', tr('Update by itself'), state.info.portable ? tr('Looks on GitHub for new versions a few times a day, and tells you when there is one. Needs internet.') : tr('Looks on GitHub for new versions a few times a day, and installs them while you’re not using the app. Needs internet; nothing about you is sent.'))}
          <div class="settings-row"><div class="lbl">New versions<small id="update-hint"></small></div><button class="btn" data-set="update"></button></div>
        </div></div>
        <div class="settings-group"><h3>Help</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">First steps<small>The introduction, once more. Nothing you have is changed unless you choose something.</small></div><button class="btn" data-set="welcome">Show</button></div>
          <div class="settings-row"><div class="lbl">What’s new</div><button class="btn" data-set="tour">Show</button></div>
          <div class="settings-row"><div class="lbl">Keyboard shortcuts</div><button class="btn" data-set="shortcuts">Show</button></div>
          <div class="settings-row"><div class="lbl">Good to know<small>That Ambren is open source, what stays with you and when it goes online.</small></div><button class="btn" data-set="terms">Show</button></div>
          <div class="settings-row"><div class="lbl">Licenses<small>Ambren is free software, made with the work of many others.</small></div><button class="btn" data-set="licenses">Show</button></div>
        </div></div>
        ${aboutHtml}`)}`;
      if (Mobile.on) trimSettings(body);
      sync();
    };

    /** Shows the current settings without redrawing, so that the controls can move. */
    const sync = () => {
      const s = settings();
      const palette = Theme.activePalette(s, new Date());
      const mark = (b, on) => {
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      };
      $$('[data-set-theme]', body).forEach((b) => mark(b, s.theme === b.dataset.setTheme));
      $$('[data-set-language]', body).forEach((b) => mark(b, tr.lang === b.dataset.setLanguage));
      $$('[data-palette]', body).forEach((b) => {
        mark(b, palette === b.dataset.palette);
      });
      $$('[data-set-dock]', body).forEach((b) => mark(b, s.dock === b.dataset.setDock));
      $$('[data-feel]', body).forEach((b) => mark(b, s[b.dataset.feelOf] === b.dataset.feel));
      $('[data-set=voiceLanguage]', body).innerHTML = esc(PV.VOICE_LANGUAGES[s.voiceLanguage]) + I.chevronDown;
      $('[data-set=keyFeel]', body).innerHTML = esc(PV.KEY_FEELS[s.keyFeel]) + I.chevronDown;
      $('[data-set=microphone]', body).innerHTML = `<span class="clip">${esc(s.microphone ? s.microphone.name : tr('Chosen by Windows'))}</span>${I.chevronDown}`;
      $('[data-set=dockRest]', body).innerHTML = DOCK_WAITS[s.dockRest] + I.chevronDown;
      $$('[data-choose]', body).forEach((b) => mark(b, s[b.dataset.choose] === b.dataset.value));
      $$('[data-rest]', body).forEach((b) => {
        const on = s.restDays.includes(Number(b.dataset.rest));
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      drawMe($('.me', body));
      $('[data-set=adjustPicture]', body).hidden = !s.picture;
      $('[data-set=keepDeleted]', body).innerHTML = keptFor(s.keepDeleted) + I.chevronDown;
      $('[data-set=noPicture]', body).hidden = !s.picture;
      $('[data-set=noBackdrop]', body).hidden = !s.backdrop;
      const strength = $('#backdrop-strength', body);
      strength.classList.toggle('open', s.backdrop);
      strength.inert = !s.backdrop;
      $$('.mini', body).forEach((m) => {
        m.style.setProperty('--mini', s.dockSize / 100);
        const back = $('.mini-back', m);
        const image = s.backdrop && backdrop ? `url("${backdrop}")` : '';
        if (back.dataset.image !== String(image.length)) {
          back.dataset.image = image.length;
          back.style.backgroundImage = image;
        }
        $('.mini-dock', m).innerHTML = s.dockItems.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('');
      });
      $('#backup-where', body).textContent = folderName(s.backupFolder) || (Mobile.on ? tr('Inside Ambren. They go when you remove Ambren, so a folder of your own is safer.') : tr('Next to your library. A folder on another drive, or one that syncs, is safer.'));
      $('[data-set=goal]', body).innerHTML = goalLabel(s.goal) + I.chevronDown;
      $('[data-set=remind]', body).innerHTML = AWAY[s.remind] + I.chevronDown;
      $('[data-feel=own]', body).disabled = !s.ownClick;
      $('#own-hint', body).textContent = s.ownClick ? s.ownClick.name : tr('Any short sound file. The first half second is used.');
      const bubble = $('#bubble', body);
      bubble.classList.toggle('open', s.dockLeave === 'bubble');
      bubble.inert = s.dockLeave !== 'bubble';
      mark($('[data-set=quiet]', body), s.quiet.on);
      const hours = $('#quiet', body);
      hours.classList.toggle('open', s.quiet.on);
      hours.inert = !s.quiet.on;
      $$('[data-quiet]', body).forEach((t) => {
        if (document.activeElement !== t) t.value = s.quiet[t.dataset.quiet];
      });
      mark($('[data-set=schedule]', body), s.schedule.on);
      const plan = $('#schedule', body);
      plan.classList.toggle('open', s.schedule.on);
      plan.inert = !s.schedule.on;
      $$('[data-part]', body).forEach((b) => (b.innerHTML = esc(cards.find((c) => c.id === s.schedule[b.dataset.part]).name) + I.chevronDown));
      $$('[data-time]', body).forEach((t) => {
        if (document.activeElement !== t) t.value = s.schedule[t.dataset.time];
      });
      SWITCHES.forEach((k) => {
        const b = $(`[data-set="${k}"]`, body);
        if (b) mark(b, s[k]);
      });
      const custom = $('.custom-theme', body);
      custom.classList.toggle('open', palette === 'custom');
      custom.inert = palette !== 'custom';
      $$('[data-color-for]', body).forEach((row) => {
        const value = s.custom[row.dataset.colorFor];
        $$('[data-hex]', row).forEach((b) => b.classList.toggle('selected', b.dataset.hex === value));
        const any = $('.any-color', row);
        any.classList.toggle('selected', !Theme.SWATCHES.includes(value));
        $('input', any).value = value;
      });
      $$('[data-range]', body).forEach((r) => (r.value = r.dataset.range === 'strength' ? s.custom.strength : s[r.dataset.range]));
      $('[data-set=hotkey]', body).innerHTML = esc(hotkeyLabel()) + I.chevronDown;
      $('#hotkey-hint', body).innerHTML = state.hotkeyOk
        ? tr('Works from anywhere in Windows.')
        : tr('<span class="warn">Another app is using this shortcut. Pick a different one.</span>');
      $('[data-set=saveKeys]', body).innerHTML = esc(saveKeysLabel()) + I.chevronDown;
      $('#save-hint', body).innerHTML = !state.saveOk
        ? tr('<span class="warn">Another app is using this shortcut. Pick a different one.</span>')
        : settings().saveKeys === 'double' ? tr('In any program, copy a text and press C once more right away.') : tr('Copy a text in any program, then press the shortcut.');
    };

    const drawHome = () => {
      $('#home-list', body).innerHTML = settings()
        .home.map(({ id, size, off }) => {
          const { name, sized } = PV.HOME_PARTS[id];
          return tr`<div class="settings-row home-row${off ? ' off' : ''}" data-part-id="${id}"><button class="icon-btn grip" title="Drag, or use the arrow keys" aria-label="Move ${name}">${I.grip}</button><div class="lbl">${name}</div>
            ${sized ? tr`<div class="segmented" role="radiogroup" aria-label="Size of ${name}">${Object.keys(PV.HOME_SIZES).map((z) => `<button data-home-size="${z}" role="radio" class="${z === size ? 'on' : ''}" aria-checked="${z === size}"${off ? ' disabled' : ''}>${tr(z[0].toUpperCase() + z.slice(1))}</button>`).join('')}</div>` : ''}
            <button class="switch${off ? '' : ' on'}" data-home-switch role="switch" aria-checked="${!off}" aria-label="Show ${name}"></button></div>`;
        })
        .join('');
    };
    const setHome = (list) => {
      settings().home = list;
      scheduleSave();
      renderHome();
    };
    const changeHome = (id, change) => {
      setHome(settings().home.map((h) => (h.id === id ? { ...h, ...change } : h)));
      const row = $(`[data-part-id="${id}"]`, body);
      const { size, off } = settings().home.find((h) => h.id === id);
      row.classList.toggle('off', off);
      $('.switch', row).classList.toggle('on', !off);
      $('.switch', row).setAttribute('aria-checked', !off);
      $$('[data-home-size]', row).forEach((b) => {
        b.disabled = off;
        b.classList.toggle('on', b.dataset.homeSize === size);
        b.setAttribute('aria-checked', b.dataset.homeSize === size);
      });
    };
    /** Puts something before another one (or last), and lets the ones in between glide. */
    const moveRow = (row, before) => {
      const all = [...row.parentNode.children].filter((r) => r !== row);
      const was = all.map((r) => [r.offsetLeft, r.offsetTop]);
      row.parentNode.insertBefore(row, before);
      if (calm.matches) return;
      all.forEach((r, i) => {
        const [x, y] = [was[i][0] - r.offsetLeft, was[i][1] - r.offsetTop];
        if (x || y) r.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
      });
    };
    const keepOrder = () => setHome($$('.home-row', body).map((r) => settings().home.find((h) => h.id === r.dataset.partId)));
    const dragRow = (e, grip) => {
      const row = grip.closest('.home-row');
      const from = e.clientY;
      const start = row.offsetTop;
      const scroller = body.parentNode;
      const scrolled = scroller.scrollTop;
      let y = from;
      const list = row.parentNode; // the grip itself is taken out and put back on the way
      list.setPointerCapture(e.pointerId);
      row.classList.add('moving');
      const place = () => {
        const at = start + (y - from) + (scroller.scrollTop - scrolled);
        const others = $$('.home-row', body).filter((r) => r !== row);
        const before = others.find((r) => at < r.offsetTop + (r.offsetTop > row.offsetTop ? -r.offsetHeight / 2 : r.offsetHeight / 2)) || null;
        if (before !== row.nextElementSibling) moveRow(row, before);
        row.style.transform = `translateY(${at - row.offsetTop}px)`;
      };
      const move = (m) => {
        y = m.clientY;
        const r = scroller.getBoundingClientRect();
        if (y < r.top + 30) scroller.scrollTop -= 8;
        else if (y > r.bottom - 30) scroller.scrollTop += 8;
        place();
      };
      const end = () => {
        list.removeEventListener('pointermove', move);
        ['pointerup', 'pointercancel'].forEach((t) => list.removeEventListener(t, end));
        row.classList.remove('moving');
        row.style.transform = '';
        keepOrder();
      };
      list.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel'].forEach((t) => list.addEventListener(t, end));
    };

    /* the dock's buttons */

    const itemHtml = (id, inside) => {
      const { name } = PV.DOCK_ITEMS[id];
      const fixed = id === 'settings';
      return `<button class="dock-btn" data-dock-item="${id}" title="${inside ? (fixed ? tr`${name} always stays` : tr`${name}: drag it, or use the arrow keys`) : tr`Add ${name}`}" aria-label="${inside ? name : tr`Add ${name}`}">${DOCK_LOOKS[id].icon}<span>${name}</span>${inside && !fixed ? tr`<b data-dock-gone title="Take ${name} out">${I.close}</b>` : ''}</button>`;
    };
    const drawDock = () => {
      const { dockItems } = settings();
      $('.dock-strip', body).innerHTML = dockItems.map((id) => itemHtml(id, true)).join('');
      const rest = Object.keys(PV.DOCK_ITEMS).filter((id) => !dockItems.includes(id) && !(Mobile.on && id === 'speak'));
      $('.dock-tray', body).innerHTML = rest.map((id) => itemHtml(id)).join('');
      $('.dock-more', body).hidden = !rest.length;
      $('[data-set=dockReset]', body).hidden = dockItems.join() === (Mobile.on ? PHONE_DOCK : PV.DOCK_FIRST).join();
    };
    const setDock = (list, draw = true) => {
      settings().dockItems = list;
      scheduleSave();
      dock.arrange(list);
      if (draw) drawDock();
      sync();
    };
    const dockOrder = () => $$('.dock-strip [data-dock-item]', body).map((b) => b.dataset.dockItem);
    const takeOut = (id) => id !== 'settings' && setDock(settings().dockItems.filter((x) => x !== id));
    const dragButton = (e, b) => {
      const strip = b.parentNode;
      const [x0, y0] = [e.clientX, e.clientY];
      const grab = b.getBoundingClientRect();
      const [gx, gy] = [x0 - grab.left, y0 - grab.top];
      let on = false;
      let out = false;
      const place = (m) => {
        b.style.transform = '';
        const box = strip.getBoundingClientRect();
        out = b.dataset.dockItem !== 'settings' && (m.clientY < box.top - 12 || m.clientY > box.bottom + 12);
        b.classList.toggle('leaving', out);
        const over = !out && [...strip.children].find((c) => {
          const r = c.getBoundingClientRect();
          return c !== b && m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
        });
        if (over && !over.getAnimations().length) {
          const r = over.getBoundingClientRect();
          const before = m.clientX < r.left + r.width / 2 ? over : over.nextElementSibling;
          if (before !== b && before !== b.nextElementSibling) moveRow(b, before);
        }
        const r = b.getBoundingClientRect();
        b.style.transform = `translate(${m.clientX - gx - r.left}px, ${m.clientY - gy - r.top}px) scale(${out ? 0.8 : 1.06})`;
      };
      const move = (m) => {
        if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        if (!on) {
          on = true;
          strip.setPointerCapture(e.pointerId);
          b.classList.add('moving');
        }
        place(m);
      };
      const end = (m) => {
        strip.removeEventListener('pointermove', move);
        ['pointerup', 'pointercancel'].forEach((t) => strip.removeEventListener(t, end));
        if (!on) return;
        b.classList.remove('moving', 'leaving');
        b.style.transform = '';
        if (out && m.type === 'pointerup') takeOut(b.dataset.dockItem);
        else setDock(dockOrder(), false);
        drawDock();
      };
      strip.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel'].forEach((t) => strip.addEventListener(t, end));
    };

    const drawRules = () => {
      const { rules } = settings();
      $('#rule-list', body).innerHTML = rules
        .map((r, i) => {
          const known = r.to.startsWith('link:') ? PV.linkType(r.to.slice(5)) : findCategory(r.to.slice(4));
          return tr`<div class="settings-row rule" data-rule="${i}"><button class="select-btn" data-set="ruleBy" aria-label="Rule about">${PV.RULE_KINDS[r.by]}${I.chevronDown}</button>
            <input class="text-field" data-rule-value placeholder="${{ tag: 'code', words: tr('blog post, article'), site: 'youtube.com' }[r.by]}" value="${esc(r.value)}" maxlength="120" spellcheck="false" aria-label="Value" />
            <span>goes to</span><button class="select-btn${known ? '' : ' unset'}" data-set="ruleTo" aria-label="Goes to">${known ? `<span class="dot c-${known.color}"></span><span class="clip">${esc(known.name)}</span>` : tr('Choose…')}${I.chevronDown}</button>
            <button class="icon-btn" data-set="ruleGone" title="Remove this rule" aria-label="Remove this rule">${I.close}</button></div>`;
        })
        .join('');
      $('#sort-now', body).hidden = !rules.length;
    };
    const setRule = (i, change) => {
      settings().rules = change ? settings().rules.map((r, j) => (j === i ? { ...r, ...change } : r)) : settings().rules.filter((_, j) => j !== i);
      scheduleSave();
      drawRules();
    };

    const syncVoice = async () => {
      const { supported, installed, size, used } = await api.voice.status();
      const b = $('[data-set=voice]', body);
      const d = voice.download;
      const mb = Math.round(size / 1e6);
      b.disabled = !supported;
      b.textContent = d ? tr('Cancel') : installed ? tr('Delete') : tr('Download');
      $$('[data-choose=voiceModel]', body).forEach((x) => (x.disabled = !!d || !supported));
      $('#voice-hint', body).textContent = !supported
        ? tr('This computer’s processor is too old for voice typing.')
        : d
          ? tr`Downloading: ${Math.round(d.done * 100)}% of ${mb} MB`
          : installed
            ? tr`Uses ${Math.round((used || size) / 1e6)} MB. Nothing you say leaves your computer.`
            : tr`One download of ${mb} MB. After that it works without internet.`;
      if (d) d.draw = syncVoice;
    };

    const paint = (change, smooth) => {
      Object.assign(settings(), change);
      scheduleSave();
      applyTheme(smooth);
      sync();
    };
    const setSchedule = (change) => paint({ schedule: Theme.normalizeSchedule({ ...settings().schedule, ...change }) }, true);
    const setQuiet = (change) => paint({ quiet: Theme.normalizeQuiet({ ...settings().quiet, ...change }) });
    const setCustom = (change, smooth) => paint({ custom: Theme.normalizeCustom({ ...settings().custom, ...change }) }, smooth);

    const apply = async () => {
      await applyNative();
      sync();
    };

    /* the categories */

    let current = null;
    const show = (id, o = {}) => {
      const changed = id !== current;
      current = id;
      $$('.set-page', body).forEach((p) => (p.hidden = p.dataset.page !== id));
      $$('.set-nav button', view).forEach((b) => {
        const on = b.dataset.page === id;
        b.setAttribute('aria-selected', on);
        b.tabIndex = on ? 0 : -1;
        b.classList.remove('without');
      });
      if (settings().settingsPage !== id) {
        settings().settingsPage = id;
        scheduleSave();
      }
      if (!changed && !o.top) return;
      body.parentNode.scrollTop = 0;
      if (changed && !calm.matches) body.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    };

    /** Shows only what has these words in it, from every category. */
    const look = (query) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const finding = words.length > 0;
      const has = (text) => words.every((w) => text.toLowerCase().includes(w));
      let any = false;
      body.classList.toggle('finding', finding);
      if (!finding) {
        $$('.unfound', body).forEach((x) => x.classList.remove('unfound'));
        $('.settings-none', body).hidden = true;
        show(current, { top: true });
        return;
      }
      $$('.set-page:not(.pc)', body).forEach((page) => {
        const whole = has($('h2', page).textContent);
        let here = false;
        $$('.settings-group:not(.pc)', page).forEach((group) => {
          const title = $('h3', group);
          const all = whole || (title && has(title.textContent));
          const rows = $$('.settings-row:not(.pc)', group);
          rows.forEach((row) => {
            const text = $('.lbl', row) ? $('.lbl', row).textContent : '';
            const label = $('.lbl', row) ? tr.back($('.lbl', row).firstChild.data || '') : '';
            const also = Object.keys(ALSO).filter((k) => label.startsWith(k)).map((k) => ALSO[k]).join(' ');
            row.classList.toggle('unfound', !all && !has(`${text} ${also}`));
          });
          const more = { themes: tr('theme color colour look palette'), 'dock-strip': tr('dock buttons order arrange add remove icons') };
          const named = Object.keys(more).some((c) => $('.' + c, group) && has(`${more[c]} ${$('.' + c, group).textContent}`));
          const themes = $('.themes', group);
          // The custom theme's colors are part of the themes.
          if (themes) themes.classList.toggle('unfound', !all && !named && !rows.some((r) => r.closest('.custom-theme') && !r.classList.contains('unfound')));
          const found = all || named || rows.some((r) => !r.classList.contains('unfound'));
          group.classList.toggle('unfound', !found);
          here = here || found;
        });
        page.hidden = !here;
        $(`.set-nav [data-page=${page.dataset.page}]`, view).classList.toggle('without', !here);
        any = any || here;
      });
      $$('.set-nav button', view).forEach((b) => b.setAttribute('aria-selected', false));
      $('.settings-none', body).hidden = any;
      body.parentNode.scrollTop = 0;
    };
    const find = () => $('[data-find]', view);
    /** From what was found to its category, with the row lit up for a moment. */
    const goFrom = (page, row) => {
      find().value = '';
      look('');
      show(page, { top: true });
      if (!row) return;
      row.scrollIntoView({ block: 'center' });
      row.classList.add('lit');
      setTimeout(() => row.classList.remove('lit'), 1600);
    };

    const syncBackup = async () => {
      const { files, fallback } = await listBackups();
      if (me.done) return;
      const last = files[0];
      $('#backup-hint', body).textContent = !last ? tr('There is no backup yet.') : tr`The last one is from ${backupDay(last.name)}, ${sizeText(last.size)}.${fallback ? tr(' It’s next to your library, because your folder can’t be reached right now.') : ''}`;
    };
    const backUpNow = async (b) => {
      b.disabled = true;
      const made = await backUp();
      b.disabled = false;
      if (made) hud(made.fallback ? tr('That folder can’t be reached. Backed up next to your library') : tr('Everything is backed up'), made.fallback ? 'warn' : 'check');
      await syncBackup();
    };

    const syncUpdate = () => {
      const b = $('[data-set=update]', body);
      if (!b) return;
      const u = updates;
      b.disabled = u.busy;
      b.textContent = u.ready ? (Mobile.on ? tr('Install') : tr('Restart and Update')) : u.found ? (u.found.canInstall ? tr('Update') : tr('Open Page')) : tr('Look Now');
      $('#update-hint', body).textContent = u.error || (u.progress != null ? tr`Downloading ${u.found ? u.found.version : ''}: ${Math.round(u.progress * 100)}%` : u.busy ? tr('Looking…') : u.found ? tr`Version ${u.found.version} is ${u.ready ? tr('ready') : tr('out')}.` : u.checked ? tr`You have the latest version, ${state.info.version}.` : tr`This is version ${state.info.version || ''}.`);
      u.draw = syncUpdate;
    };

    /** Plays a click or a key, to hear what you get. */
    const hear = (keys, feel) => {
      window.PVSound.click(keys ? 'key' : 'tap', feel);
      setTimeout(() => window.PVSound.click(keys ? 'lift' : 'release', feel), 90);
    };
    const pick = (b, items) => {
      openMenu(items, b);
      if (state.menu) state.menu.el.style.zIndex = 70; // menus sit above sheets
    };
    const save = (change) => {
      Object.assign(settings(), change);
      scheduleSave();
      sync();
    };

    async function chooseOwnClick() {
      const file = await pickFile(SOUND_FILES);
      if (!file) return;
      const sound = file.size < 20e6 && (await file.arrayBuffer().then(window.PVSound.makeOwn).catch(() => null));
      if (!sound) {
        hud(tr('Can’t use that file. Try a short MP3 or WAV'), 'warn');
        return;
      }
      window.PVSound.setOwn(sound);
      save({ ownClick: { name: file.name.replace(/\.[^.]+$/, '').slice(0, 60), sound }, clickFeel: 'own' });
      hear(false, 'own');
    }

    async function chooseMicrophone(b) {
      let found = [];
      try {
        found = await window.PVVoice.microphones();
      } catch (err) {
        console.warn(tr('No microphones'), err);
      }
      if (!document.contains(b)) return;
      const { microphone } = settings();
      const mics = microphone && !found.some((m) => m.id === microphone.id) ? found.concat({ ...microphone, gone: true }) : found;
      pick(b, [
        { label: tr('Chosen by Windows'), checked: !microphone, action: () => save({ microphone: null }) },
        ...mics.map((m) => ({ label: m.name, hint: m.gone ? tr('Not connected') : '', checked: !!microphone && microphone.id === m.id, action: () => save({ microphone: { id: m.id, name: m.name } }) }))
      ]);
    }

    const prevFocus = document.activeElement;
    const view = document.createElement('div');
    view.className = 'settings-view';
    view.tabIndex = -1;
    view.setAttribute('role', 'dialog');
    view.setAttribute('aria-modal', 'true');
    view.setAttribute('aria-label', tr('Settings'));
    view.innerHTML = tr`<header class="titlebar drag"><div class="traffic no-drag">${['close', 'minimize', 'maximize'].map((w) => `<button class="tl tl-${{ close: 'close', minimize: 'min', maximize: 'max' }[w]}" data-win="${w}" title="${tr(w[0].toUpperCase() + w.slice(1))}" aria-label="${tr(w[0].toUpperCase() + w.slice(1))}"></button>`).join('')}</div>
        <button class="set-back no-drag" data-settings-back title="Back (Esc)">${I.back}Back</button><h1>Settings</h1>
        <label class="settings-find no-drag">${I.search}<input type="text" data-find placeholder="Search" spellcheck="false" autocomplete="off" aria-label="Search settings" /></label></header>
      <div class="set-main"><nav class="set-nav" role="tablist" aria-orientation="vertical" aria-label="Categories">${PAGES.filter(([id]) => !(Mobile.on && PC_PAGES.includes(id))).map(([id, name, icon]) => `<button role="tab" data-page="${id}" title="${name.replace('&', '&amp;')}">${I[icon]}<span>${name.replace('&', '&amp;')}</span></button>`).join('')}</nav>
        <div class="set-scroll scroll"><div id="settings-body"></div></div></div>`;
    els.overlay.append(view);
    body = $('#settings-body', view);
    const me = {
      settings: true,
      finish() {
        if (me.done) return;
        me.done = true;
        if (state.sheet === me) state.sheet = null;
        closeMenu();
        $$('.hud', els.overlay).forEach((h) => h.remove()); // it would lie on the dock
        devices.unmount();
        view.inert = true;
        view.classList.add('closing');
        setTimeout(() => view.remove(), 200);
        if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
        if (state.view === 'home') renderHome();
        else renderList();
      }
    };
    state.sheet = me;
    bindWindowButtons(view);
    render();
    devices.mount($('#devices', body));
    if (pocket) {
      pocket.mountLock($('#lock', body));
      pocket.mountFloat($('[data-float]', body));
    }
    drawRules();
    drawHome();
    drawDock();
    syncVoice();
    syncUpdate();
    syncBackup();
    const part = typeof at === 'string' && !PV.SETTINGS_PAGES.includes(at) && $('#' + at, body);
    show(part ? part.closest('.set-page').dataset.page : PV.SETTINGS_PAGES.includes(at) ? at : settings().settingsPage);
    if (part && part.previousElementSibling && part.previousElementSibling.matches('.settings-group')) part.scrollIntoView();
    view.focus({ preventScroll: true });
    // When it's slim, the categories come first and then the one you choose.
    if (at) view.classList.add('in');
    me.back = () => {
      if (find().value) {
        find().value = '';
        look('');
        view.classList.remove('in');
      } else if (slim() && view.classList.contains('in') && !at) view.classList.remove('in');
      else me.finish();
    };

    view.addEventListener('keydown', (e) => {
      // Keys pressed here never reach the app's global shortcuts.
      e.stopPropagation();
      if (state.menu) {
        handleMenuKey(e);
        return;
      }
      const tab = e.target.closest('.set-nav button');
      if (e.key === 'Escape') {
        if (find().value) goFrom(current);
        else me.finish();
      } else if (e.key === 'ArrowLeft' && e.altKey) me.finish();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') find().select();
      else if (tab && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        const next = e.key === 'ArrowDown' ? tab.nextElementSibling : tab.previousElementSibling;
        if (next) {
          next.click();
          next.focus();
        }
      } else if (e.key === 'Enter' && e.target === find() && body.classList.contains('finding')) {
        const row = $$('.settings-row, .dock-strip', body).find((r) => r.offsetParent && !r.classList.contains('unfound'));
        if (row) goFrom(row.closest('.set-page').dataset.page, row);
      } else return;
      e.preventDefault();
    });
    view.addEventListener('click', (e) => {
      if (e.target.closest('[data-settings-back]')) slim() ? me.back() : me.finish();
      const tab = e.target.closest('.set-nav button');
      if (tab) {
        goFrom(tab.dataset.page);
        view.classList.add('in');
      }
      const title = body.classList.contains('finding') && e.target.closest('.set-page > h2');
      if (title) goFrom(title.parentNode.dataset.page);
    });
    find().addEventListener('input', () => {
      look(find().value);
      view.classList.toggle('in', !!find().value);
    });

    body.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const grip = e.target.closest('.grip');
      if (grip) dragRow(e, grip);
      const item = e.target.closest('.dock-strip [data-dock-item]');
      if (item && !e.target.closest('[data-dock-gone]')) dragButton(e, item);
    });
    body.addEventListener('keydown', (e) => {
      const item = e.target.closest('.dock-strip [data-dock-item]');
      if (item) {
        const { dockItem: id } = item.dataset;
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (step) {
          const next = step < 0 ? item.previousElementSibling : item.nextElementSibling && item.nextElementSibling.nextElementSibling;
          if (step < 0 ? !next : !item.nextElementSibling) return;
          moveRow(item, next);
          item.focus();
          setDock(dockOrder(), false);
          $('[data-set=dockReset]', body).hidden = false;
        } else if (e.key === 'Delete' || e.key === 'Backspace') takeOut(id);
        else return;
        e.preventDefault();
        return;
      }
      const grip = e.target.closest('.grip');
      if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const row = grip.closest('.home-row');
      const next = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling && row.nextElementSibling.nextElementSibling;
      if (e.key === 'ArrowUp' ? !next : !row.nextElementSibling) return;
      moveRow(row, next);
      grip.focus();
      keepOrder();
    });
    body.addEventListener('input', (e) => {
      if (e.target.dataset.name !== undefined) {
        settings().name = e.target.value;
        scheduleSave();
        renderHome();
        return;
      }
      if (e.target.dataset.plain !== undefined) {
        settings().plainWords = PV.normalizeSettings({ plainWords: e.target.value.split(',') }).plainWords;
        scheduleSave();
        return;
      }
      if (e.target.dataset.ruleValue !== undefined) {
        settings().rules[e.target.closest('.rule').dataset.rule].value = e.target.value;
        scheduleSave();
        return;
      }
      if (e.target.type === 'range') {
        const { range } = e.target.dataset;
        if (range === 'strength') setCustom({ strength: e.target.value });
        else paint({ [range]: Number(e.target.value) });
        if (range === 'writeSize') applyWriting();
        if (range === 'dockSize') dock.size = settings().dockSize;
        if (range === 'backdropStrength') showBackdrop();
      } else if (e.target.dataset.quiet) setQuiet(e.target.value ? { [e.target.dataset.quiet]: e.target.value } : {});
      else if (e.target.type === 'time') setSchedule(e.target.value ? { [e.target.dataset.time]: e.target.value } : {});
      else if (e.target.type === 'color') setCustom({ [e.target.closest('[data-color-for]').dataset.colorFor]: e.target.value });
    });
    body.addEventListener('click', async (e) => {
      const gone = e.target.closest('[data-dock-gone]');
      if (gone) {
        takeOut(gone.parentNode.dataset.dockItem);
        return;
      }
      const added = e.target.closest('.dock-tray [data-dock-item]');
      if (added) {
        // Places go with the places, and the rest before Settings if that's last.
        const { dockItem: id } = added.dataset;
        const list = [...settings().dockItems];
        const places = list.map((x) => !!PV.DOCK_ITEMS[x].place).lastIndexOf(true) + 1;
        list.splice(PV.DOCK_ITEMS[id].place ? places : list.at(-1) === 'settings' ? -1 : list.length, 0, id);
        setDock(list);
        return;
      }
      const card = e.target.closest('[data-palette]');
      if (card) {
        // With a schedule, this changes the theme you're looking at: the day's or the night's.
        const { schedule } = settings();
        if (schedule.on) setSchedule({ [Theme.partOfDay(schedule, new Date())]: card.dataset.palette });
        else paint({ palette: card.dataset.palette }, true);
        return;
      }
      const part = e.target.closest('.home-row');
      if (part) {
        const size = e.target.closest('[data-home-size]');
        if (size) changeHome(part.dataset.partId, { size: size.dataset.homeSize });
        else if (e.target.closest('[data-home-switch]')) changeHome(part.dataset.partId, { off: !part.classList.contains('off') });
        return;
      }
      const swatch = e.target.closest('[data-hex]');
      if (swatch) {
        setCustom({ [swatch.closest('[data-color-for]').dataset.colorFor]: swatch.dataset.hex }, true);
        return;
      }
      const flag = e.target.closest('[data-set-language]');
      if (flag) return setLanguage(flag.dataset.setLanguage, 'settings');
      const t = e.target.closest('[data-set-theme]');
      if (t) {
        settings().theme = t.dataset.setTheme;
        applyTheme(true); // fades while Windows switches
        await apply();
        return;
      }
      const side = e.target.closest('[data-set-dock]');
      if (side) {
        moveDock(side.dataset.setDock);
        sync();
        return;
      }
      const feel = e.target.closest('[data-feel]');
      if (feel) {
        const { feelOf, feel: chosen } = feel.dataset;
        settings()[feelOf] = chosen;
        scheduleSave();
        sync();
        hear(false, chosen);
        return;
      }
      const chosen = e.target.closest('[data-choose]');
      if (chosen) {
        settings()[chosen.dataset.choose] = chosen.dataset.value;
        if (['dockLeave', 'bubble'].includes(chosen.dataset.choose)) setUpDock();
        if (chosen.dataset.choose === 'writeFont') applyWriting();
        if (chosen.dataset.choose === 'buzz') buzz('done');
        await apply();
        if (chosen.dataset.choose === 'voiceModel') syncVoice();
        return;
      }
      const rest = e.target.closest('[data-rest]');
      if (rest) {
        const day = Number(rest.dataset.rest);
        const { restDays } = settings();
        if (!restDays.includes(day) && restDays.length === 6) hud(tr('One day has to be left'), 'warn');
        else save({ restDays: restDays.includes(day) ? restDays.filter((d) => d !== day) : [...restDays, day] });
        renderHome();
        return;
      }
      const when = e.target.closest('[data-part]');
      if (when) {
        openMenu(
          cards.map((c) => ({
            label: c.name,
            checked: settings().schedule[when.dataset.part] === c.id,
            action: () => setSchedule({ [when.dataset.part]: c.id })
          })),
          when
        );
        if (state.menu) state.menu.el.style.zIndex = 70;
        return;
      }
      const d = e.target.closest('[data-device]');
      if (d) {
        await devices.press(d);
        return;
      }
      const l = e.target.closest('[data-lock]');
      if (l) {
        await pocket.pressLock(l);
        return;
      }
      if (e.target.closest('[data-tile]')) {
        await pocket.addTile();
        return;
      }
      if (e.target.closest('[data-float]')) {
        await pocket.pressFloat();
        return;
      }
      const b = e.target.closest('[data-set]');
      if (!b) return;
      const key = b.dataset.set;
      const line = b.closest('.rule');
      const i = line && Number(line.dataset.rule);
      if (key === 'addRule') {
        settings().rules = settings().rules.concat({ by: 'tag', value: '', to: '' });
        scheduleSave();
        drawRules();
        $('.rule:last-child input', body).focus();
        return;
      }
      if (key === 'ruleGone') {
        const was = settings().rules;
        const text = tr('Rule removed');
        setRule(i, null);
        remember(text, () => {
          settings().rules = [...was];
          if (body.isConnected) drawRules();
          return true;
        });
        hud(text, 'trash', true);
        return;
      }
      if (key === 'ruleBy') {
        pick(b, Object.entries(PV.RULE_KINDS).map(([by, label]) => ({
          label,
          checked: settings().rules[i].by === by,
          // Only links come from a site.
          action: () => setRule(i, by === 'site' && settings().rules[i].to.startsWith('cat:') ? { by, to: '' } : { by })
        })));
        return;
      }
      if (key === 'ruleTo') {
        const { by, to } = settings().rules[i];
        const place = (id, x) => ({ label: x.name, dot: x.color, checked: to === id, action: () => setRule(i, { to: id }) });
        pick(b, [
          ...(by === 'site' ? [] : [{ heading: tr('Prompts') }, ...state.lib.categories.map((c) => place(`cat:${c.id}`, c))]),
          { heading: tr('Links') },
          ...Links.LINK_TYPES.map((t) => place(`link:${t.id}`, t))
        ]);
        return;
      }
      if (key === 'sortNow') {
        sortEverything();
        return;
      }
      if (key === 'voice') {
        if (voice.download) await api.voice.cancelDownload();
        else if ((await api.voice.status()).installed) await api.voice.delete();
        else voice.get().then(() => document.contains(body) && syncVoice());
        syncVoice();
      } else if (key === 'voiceLanguage') {
        openMenu(
          Object.entries(PV.VOICE_LANGUAGES).map(([id, label]) => ({
            label,
            checked: settings().voiceLanguage === id,
            action: () => {
              settings().voiceLanguage = id;
              scheduleSave();
              sync();
            }
          })),
          b
        );
        if (state.menu) state.menu.el.style.zIndex = 70;
      } else if (key === 'keyFeel') {
        pick(b, Object.entries(PV.KEY_FEELS).map(([id, label]) => ({
          label,
          checked: settings().keyFeel === id,
          action: () => {
            save({ keyFeel: id });
            hear(true, id);
          }
        })));
      } else if (key === 'dockRest') {
        pick(b, PV.DOCK_RESTS.map((n) => ({
          label: DOCK_WAITS[n],
          checked: settings().dockRest === n,
          action: () => {
            save({ dockRest: n });
            setUpDock();
          }
        })));
      } else if (key === 'ownClick') await chooseOwnClick();
      else if (key === 'microphone') await chooseMicrophone(b);
      else if (key === 'quiet') setQuiet({ on: !settings().quiet.on });
      else if (key === 'schedule') setSchedule({ on: !settings().schedule.on });
      else if (SWITCHES.includes(key)) {
        settings()[key] = !settings()[key];
        if (['magnify', 'dockLabels', 'vivid', 'shine'].includes(key)) setUpDock();
        if (key === 'glow') glow.update();
        if (key === 'dockPop') soft('pop');
        if (key === 'black') applyTheme(true);
        if (key === 'battery') savePower();
        if (key === 'compact') applyCompact();
        if (['roleColors', 'tagIdeas', 'showBots'].includes(key)) applyWriting();
        if (key === 'backup' && settings().backup) dailyBackup().then(syncBackup);
        if (key === 'seasonal') seasons.update();
        if (key === 'introSound') window.PVSound[settings()[key] ? 'open' : 'close'](); // hear what you get
        await apply();
      } else if (key === 'hotkey') chooseHotkey(b, sync);
      else if (key === 'saveKeys') chooseHotkey(b, sync, 'saveKeys', SAVE_KEYS);
      else if (key === 'goal') chooseGoal(b, sync);
      else if (key === 'remind') pick(b, PV.REMINDERS.map((n) => ({ label: AWAY[n], checked: settings().remind === n, action: () => save({ remind: n }) })));
      else if (key === 'picture') {
        await choosePicture();
        sync();
      } else if (key === 'adjustPicture') {
        await adjustPicture();
        sync();
      } else if (key === 'noPicture') {
        removePicture();
        sync();
      }
      else if (key === 'backdrop') {
        await chooseBackdrop();
        sync();
      } else if (key === 'noBackdrop') {
        await setBackdrop(null);
        sync();
      } else if (key === 'year') recapSheet(String(new Date().getFullYear()));
      else if (key === 'month') recapSheet(Days.key(Date.now()).slice(0, 7));
      else if (key === 'dockReset') setDock([...(Mobile.on ? PHONE_DOCK : PV.DOCK_FIRST)]);
      else if (key === 'backupFolder') {
        const folder = await api.backup.chooseFolder();
        if (!folder) return;
        save({ backupFolder: folder });
        await backUpNow(b);
      } else if (key === 'backupNow') await backUpNow(b);
      else if (key === 'restore') restoreSheet();
      else if (key === 'texts') await bringTexts();
      else if (key === 'travel') await packForTravel();
      else if (key === 'update') pressUpdate();
      else if (key === 'licenses') await showLicenses();
      else if (key === 'terms') await showTerms();
      else if (key === 'keepDeleted') {
        pick(b, PV.KEEP_DELETED.map((n) => ({ label: keptFor(n), checked: settings().keepDeleted === n, action: () => keepDeletedFor(n).then(sync) })));
      }
      else if (['welcome', 'tour', 'shortcuts'].includes(key)) {
        closeSheets();
        ({ welcome: () => startWelcome(true), tour: () => openTour(), shortcuts: showShortcuts })[key]();
      } else if (key === 'export') {
        await flush();
        const ok = await api.exportFile(state.lib);
        if (ok) hud(tr('Library Exported'));
      } else if (key === 'import') {
        await importFlow();
      } else if (key === 'folder') {
        await api.openDataFolder();
      }
    });
  }

  const keptFor = (n) => (n ? plural(n, 'day') : tr('Until you delete them'));
  /** How long deleted things stay. When some of them would go now, it asks first. */
  async function keepDeletedFor(n) {
    const old = n ? state.lib.prompts.filter((p) => p.deletedAt && Date.now() - p.deletedAt > n * 24 * 3600e3).length : 0;
    if (old && !(await confirmSheet({ title: tr`Keep them ${plural(n, 'day')}?`, message: tr`${plural(old, 'item')} ${old === 1 ? tr('was') : tr('were')} deleted longer ago than that, and ${old === 1 ? tr('goes') : tr('go')} for good the next time Ambren starts.`, confirm: tr`Keep ${plural(n, 'Day')}`, danger: true }))) return;
    settings().keepDeleted = n;
    scheduleSave();
  }

  /** The font and size of prompts, and what's shown with them. */
  function applyWriting(quietly) {
    const { writeFont, writeSize } = settings();
    document.documentElement.dataset.write = writeFont;
    document.documentElement.style.setProperty('--write-size', writeSize);
    if (quietly) return;
    renderDetail();
    renderList();
    tellOwns();
  }

  /** What's good to know about Ambren, to read again. */
  async function showTerms() {
    const r = await openSheet({
      wide: true,
      html: tr`<h2>Good to know</h2>${window.PVWelcome.termsHtml(Mobile.on)}`,
      actions: [{ label: tr('Read the License'), value: 'license', left: true }, { label: tr('Done'), value: 'ok', primary: true }]
    });
    if (r && r.value === 'license') await showLicenses();
  }

  const goalLabel = (n) => (n ? (n === 7 ? tr('Every day') : plural(n, 'day')) : tr('No goal'));

  function chooseGoal(b, then) {
    openMenu([0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({
      label: goalLabel(n),
      checked: settings().goal === n,
      action() {
        settings().goal = n;
        scheduleSave();
        renderHome();
        then();
      }
    })), b);
    if (state.menu) state.menu.el.style.zIndex = 70; // menus sit above sheets
  }

  function chooseHotkey(b, then, key = 'hotkey', all = HOTKEYS) {
    openMenu(all.map((h) => ({
      label: h.label,
      checked: settings()[key] === h.value,
      async action() {
        settings()[key] = h.value;
        await applyNative();
        then();
      }
    })), b);
    if (state.menu) state.menu.el.style.zIndex = 70;
  }

  async function packForTravel() {
    await flush();
    let made;
    try {
      made = await api.packForTravel();
    } catch (err) {
      hud(typeof err === 'string' ? err : tr('Couldn’t copy to that place'), 'warn');
      return;
    }
    if (!made) return;
    closeSheets();
    openSheet({
      html: tr`<div class="alert-icon">${I.usb}</div><h2>${made.new ? tr('Your stick is ready') : tr('The app on your stick is up to date')}</h2>
        <p>Open <b>Ambren</b> in the folder <b>${esc(made.folder)}</b> on any Windows computer. ${made.new ? tr('It has a copy of your library.') : tr('The library that was already on it is still there.')}</p>
        <p>What you change on the stick stays on the stick. To bring it home, use Import in Settings and choose <b>library.json</b> in the folder that ends in “Data”. The newest version of each prompt is kept.</p>`,
      actions: [{ label: tr('Done'), value: 'ok', primary: true }]
    });
  }

  /* ============================================================
     New versions
     ============================================================ */

  const updates = { found: null, ready: false, busy: false, progress: null, checked: false, error: '', draw: null, awaySince: 0 };
  const LOOK_EVERY = 6 * 3600e3;
  const AWAY_FOR = 10 * 60e3;

  const drawUpdate = () => {
    if (updates.draw) updates.draw();
    renderHome();
  };

  /** Looks for a new version, and gets it ready when it can be installed. `asked` means by the user. */
  async function lookForUpdate(asked) {
    if (updates.busy || updates.ready || (!asked && !settings().updates)) return;
    Object.assign(updates, { busy: true, error: '' });
    drawUpdate();
    try {
      updates.found = await api.update.check();
      updates.checked = true;
      if (updates.found && updates.found.canInstall && (asked || (!updates.found.tried && !Mobile.on))) {
        updates.progress = 0;
        updates.ready = await api.update.download();
        if (Mobile.on && updates.ready) setTimeout(() => installUpdate(false));
      }
    } catch (err) {
      console.error(err);
      if (asked) updates.error = typeof err === 'string' ? err : tr('Couldn’t look for updates.');
    }
    Object.assign(updates, { busy: false, progress: null });
    drawUpdate();
  }

  async function installUpdate(hidden) {
    if (!updates.ready) return;
    if (!Mobile.on) updates.ready = false; // once
    try {
      await flush();
      if (dirty) throw new Error(tr('not saved'));
      await api.update.install(hidden);
    } catch (err) {
      console.error(err);
      updates.error = tr('Couldn’t start the update. You can download it from GitHub instead.');
      if (updates.found) updates.found.canInstall = false;
      drawUpdate();
    }
  }

  function pressUpdate() {
    if (updates.ready) installUpdate(false);
    else if (updates.found && !updates.found.canInstall) api.openLink(updates.found.page);
    else lookForUpdate(true);
  }

  function updateCard() {
    const { found, ready, busy, progress } = updates;
    if (Mobile.on && found) {
      const s = busy && progress !== null ? tr`Downloading: ${Math.round(progress * 100)}%` : tr('Ambren downloads it, and Android asks whether to install it.');
      return tr`<div class="home-wide daily home-card"><span class="open">${I.refresh}<span class="grow"><strong>Version ${esc(found.version)} is out</strong><span class="s">${s}</span></span></span><button class="btn btn-primary btn-pill" data-action="update"${busy ? ' disabled' : ''}>Update</button></div>`;
    }
    if (!found || (!ready && found.canInstall && !found.tried)) return '';
    return tr`<div class="home-wide daily home-card"><span class="open">${I.refresh}<span class="grow"><strong>Version ${esc(found.version)} is ${ready ? tr('ready') : tr('out')}</strong><span class="s">${ready ? tr('It installs by itself while you’re away, or right now. It takes a few seconds.') : tr('Get it from the release page on GitHub.')}</span></span></span><button class="btn btn-primary btn-pill" data-action="update">${ready ? tr('Update Now') : tr('Open Page')}</button></div>`;
  }

  /** Runs every now and then: an update installs while nobody is using the app. */
  function lookAround() {
    const inTray = document.hidden && !document.hasFocus();
    if (!inTray) updates.awaySince = 0;
    else if (!updates.awaySince) updates.awaySince = Date.now();
    if (inTray && updates.ready && settings().updates && !owns.size && !voice.busy && !voice.active && !voice.download && Date.now() - updates.awaySince > AWAY_FOR) installUpdate(true);
    remindGently();
  }

  /** One notification after some days without the app, at a decent hour. */
  function remindGently(now = new Date()) {
    const { remind, reminded } = settings();
    const away = Days.daysAway(state.lib.days, now);
    if (!remind || away === null || away < remind || now.getHours() < 10 || now.getHours() >= 20 || quiet()) return;
    const last = Days.shift(Days.key(now), -away);
    if (reminded === last) return; // once for each time away
    settings().reminded = last;
    scheduleSave();
    flush();
    const kept = state.lib.prompts.filter(live).length;
    api.notify(tr('Your prompts are waiting'), tr`It’s been ${plural(away, 'day')}. ${kept > 1 ? tr`You have ${kept.toLocaleString(tr.dates)} prompts and links to pick from.` : tr('Shall we write one?')}`).catch(console.error);
  }

  /* ============================================================
     The first time, and after an update
     ============================================================ */

  let examples = new Set(); // what the app came with, which better examples may replace

  /** `again` is from Settings: then everything that's there stays. */
  /** Another language needs a reload; `then` is where to go on: 'settings', 'again' or 'first' (the first steps). */
  async function setLanguage(language, then) {
    if (language === tr.lang) return;
    const was = settings().language;
    settings().language = language;
    // The examples it came with come in the new language, as long as there's nothing else yet.
    if (then === 'first' && state.lib.prompts.every((p) => examples.has(p.id) && p.createdAt === p.updatedAt && !p.useCount)) then = 'new';
    scheduleSave();
    if (!(await flush())) {
      settings().language = was;
      return;
    }
    localStorage.setItem('language', language);
    sessionStorage.setItem('language', then);
    location.reload();
  }

  function startWelcome(again, then, language) {
    if (state.welcome) return;
    if (!again) examples = new Set(state.lib.prompts.map((p) => p.id));
    if (state.view !== 'home') setView('home');
    state.welcome = window.PVWelcome.start({
      esc,
      plural,
      settings,
      portable: state.info.portable,
      phone: Mobile.on,
      again,
      language, // it was just chosen
      setLanguage: (l) => setLanguage(l, again ? 'again' : 'first'),
      computer: () => (devices.targets()[0] || {}).name || '',
      connect: () => devices.connect(),
      readLicense: showLicenses,
      drawMe,
      choosePicture: () => (settings().picture ? adjustPicture() : choosePicture()),
      lockHtml: pocket ? pocket.lockHtml : '',
      mountLock: (el) => pocket && pocket.mountLock(el),
      pressLock: (b) => pocket && pocket.pressLock(b),
      async chooseFolder() {
        const folder = await api.backup.chooseFolder();
        if (!folder) return;
        settings().backupFolder = folder;
        scheduleSave();
      },
      folderName: () => folderName(settings().backupFolder),
      hotkeyLabel,
      saveKeysLabel,
      chooseSaveKeys: (b, then) => chooseHotkey(b, then, 'saveKeys', SAVE_KEYS),
      chooseHotkey,
      chooseGoal,
      window: api.window,
      busy: () => !!(state.sheet || state.menu || $('#intro')),
      save(change) {
        Object.assign(settings(), change);
        scheduleSave();
        if ('palette' in change || 'theme' in change) applyTheme(true);
        if (change.dock) dock.side = change.dock;
        if (['theme', 'launchAtLogin'].some((k) => k in change)) applyNative();
        renderHome();
      },
      hear(what) {
        if (what === 'introSound') window.PVSound.open();
        else {
          const [down, up, feel] = what === 'typeSounds' ? ['key', 'lift', settings().keyFeel] : ['tap', 'release', settings().clickFeel];
          window.PVSound.click(down, feel);
          setTimeout(() => window.PVSound.click(up, feel), 90);
        }
      },
      useStarters(ids) {
        // The empty categories it came with make room for the ones you choose.
        if (!again) state.lib.categories = state.lib.categories.filter((c) => state.lib.prompts.some((p) => p.categoryId === c.id));
        examples = new Set(window.PVStarters.apply(PV, state.lib, ids, { instead: again ? new Set() : examples }).concat(again ? [] : [...examples]));
        scheduleSave();
        ensureSelection();
        renderAll();
      },
      chooseTexts: () => api.chooseTexts(),
      bring: ({ files, unreadable }) => bring.review(files, unreadable),
      voiceStatus: () => api.voice.status(),
      voiceProgress: () => voice.download,
      voiceGet: () => voice.get(),
      voiceCancel: () => api.voice.cancelDownload(),
      addPrompt(content) {
        const p = PV.newPrompt({ title: PV.suggestTitle(content), content });
        state.lib.prompts.unshift(p);
        log('written');
        scheduleSave();
        renderAll();
        return p;
      },
      copy: (p) => finishCopy(p, p.content),
      async copyText(text) {
        await api.copy(text);
        log('copied');
        hud(tr('Copied'), 'copy');
      },
      addLink(url) {
        const p = PV.findLink(state.lib, url) || PV.newLink(url, state.lib);
        if (!findPrompt(p.id)) {
          state.lib.prompts.unshift(p);
          log('saved');
          readLink(p);
        }
        scheduleSave();
        renderAll();
        return p;
      },
      onDone(skipped) {
        state.welcome = null;
        Object.assign(settings(), { welcomed: true, tour: state.info.version || '', milestones: PV.reachedMilestones(state.lib) });
        scheduleSave();
        setView('home');
        if (then) then();
        if (skipped) return;
        Intro.assemble();
        setTimeout(confetti, 650);
      }
    });
  }

  /** What's new, once, when the window is seen for the first time after an update. */
  function tourOnce() {
    const { version } = state.info;
    if (state.welcome || state.sheet || $('#intro') || document.hidden || settings().tour === version) return;
    const seen = settings().tour;
    settings().tour = version;
    scheduleSave();
    if (Tour.newsFor(version, seen)) openTour(seen);
  }

  async function importFlow() {
    const res = await api.importFile();
    if (!res) return;
    if (!res.ok) {
      await alertSheet(tr('Couldn’t import that file'), tr(res.error || '') || tr('The file could not be read.'));
      return;
    }
    const raw = res.data;
    const looksValid = Array.isArray(raw) || (raw && typeof raw === 'object' && Array.isArray(raw.prompts));
    if (!looksValid) {
      await alertSheet(tr('Couldn’t import that file'), tr('It doesn’t look like an Ambren library.'));
      return;
    }
    const { lib, added, updated, categoriesAdded } = PV.mergeLibraries(state.lib, raw);
    state.lib = lib;
    log('saved', added + updated);
    scheduleSave();
    ensureSelection();
    renderAll();
    const parts = [];
    if (added) parts.push(tr`${plural(added, 'item')} added`);
    if (updated) parts.push(tr`${updated} updated`);
    if (categoriesAdded) parts.push(tr`${plural(categoriesAdded, 'category', 'categories')} added`);
    hud(parts.length ? parts.join(', ') : tr('Nothing new to import'));
  }

  /* ============================================================
     HUD
     ============================================================ */

  const short = (text) => (text.length > 32 ? text.slice(0, 31).trimEnd() + '…' : text);

  const quiet = () => Theme.isQuiet(settings().quiet, new Date());

  /** Soft sounds for what you do, if they're turned on. */
  function click(kind) {
    if (state.lib && settings().clickSounds && !quiet()) window.PVSound.click(kind, settings().clickFeel);
  }

  const CLICKABLE = 'button, a[href], select, summary, .row, .home-card, .cal-strip, input:is([type=range], [type=color], [type=checkbox], [type=radio]), .any-color, [data-drop], [role=button], [role=option], [role=menuitem]';
  let pressed = false;

  /** Like a real button, it clicks when it goes down and, softer, when it comes back up. Silent anywhere else. */
  function pressSound(e) {
    if (e.button !== 0) return;
    if (e.type === 'pointerdown') {
      const el = e.target.closest && e.target.closest(CLICKABLE);
      pressed = !!el && !el.matches(':disabled, [aria-disabled=true]') && !isTextField(e.target);
      if (pressed) click('tap');
    } else if (pressed) {
      pressed = false;
      click('release');
    }
  }
  const isTextField = (el) => isEditable(el) && !/^(range|color|checkbox|radio)$/.test(el.type);

  /** Small sounds with a switch of their own. */
  function soft(kind) {
    if (state.lib && settings().dockPop && !quiet() && document.hasFocus()) window.PVSound.click(kind);
  }

  function typeSound(e) {
    if (!state.lib || !settings().typeSounds || quiet() || e.ctrlKey || e.metaKey || !isEditable(e.target) || e.target.readOnly || voice.active) return;
    if (e.repeat) return; // a key that's held down only goes down once
    const kind = e.type === 'keyup' ? (e.key.length === 1 || /^(Enter|Backspace|Delete)$/.test(e.key) ? 'lift' : '') : { ' ': 'space', Enter: 'enter', Backspace: 'erase', Delete: 'erase' }[e.key] || (e.key.length === 1 ? 'key' : '');
    if (kind) window.PVSound.click(kind, settings().keyFeel);
  }

  let hudTimer = null;
  /**
   * Says what happened, in the dock. While something covers the dock it floats above it instead.
   * `undo` adds a button that takes back the last thing.
   */
  function hud(text, kind, undo) {
    const icon = { warn: I.warning, trash: I.trash, star: I.star, open: I.openOut, link: I.link, undo: I.undo, mic: I.mic, dice: I.dice, pin: I.pin, check: I.tick, party: I.party, archive: I.archive, folder: I.folder, copy: I.tick }[kind];
    click({ warn: 'warn', trash: 'trash', archive: 'trash', undo: 'undo', party: 'party', copy: 'copy' }[kind] || 'move');
    buzz(kind === 'copy' ? 'done' : 'tap');
    if (!state.sheet && !state.peek && !state.welcome) {
      dock.note(text, { icon, warn: kind === 'warn', undo, long: kind !== 'undo' });
      return;
    }
    $$('.hud', els.overlay).forEach((h) => h.remove());
    clearTimeout(hudTimer);
    const h = document.createElement('div');
    h.className = 'hud' + (kind === 'warn' ? ' warn' : '');
    h.setAttribute('role', 'status');
    // In Settings and other sheets it's there too, for the thing you just did.
    const back = undo && kind !== 'undo' && !state.welcome;
    h.innerHTML = `${icon || I.checkBig}<span>${esc(text)}</span>${back ? tr('<button>Undo</button>') : ''}`;
    if (back) $('button', h).addEventListener('click', () => undoLast());
    els.overlay.append(h);
    hudTimer = setTimeout(() => {
      h.classList.add('out');
      setTimeout(() => h.remove(), 260);
    }, back ? 5000 : 1400);
  }

  /* ============================================================
     Events
     ============================================================ */

  function focusSearch() {
    if (state.sheet) return;
    if (state.view === 'home') setView('all');
    if (state.fill) state.fill.finish(null);
    state.searching = true;
    dock.rest = 'search';
    dock.setMode('search');
    els.search.focus();
    els.search.select();
  }

  function onSearchInput() {
    state.query = els.search.value;
    const changed = ensureSelection();
    renderNav();
    renderList();
    els.list.scrollTop = 0;
    if (changed) renderDetail();
    if (dock.mode !== 'search') dock.setMode('search');
  }

  /** Closes the search and stays on what was found. `draw` is false when the caller draws. */
  function endSearch(draw) {
    if (!state.searching && !state.query) return;
    const p = selected();
    const found = !!state.query.trim();
    state.searching = false;
    state.query = '';
    els.search.value = '';
    dock.rest = restShape();
    if (dock.mode === 'search') dock.settle();
    if (draw === false) return;
    if (p && found && !visible().includes(p)) state.view = p.deletedAt ? 'trash' : p.archivedAt ? 'archive' : PV.isLink(p) ? 'links' : 'all';
    ensureSelection();
    renderAll();
    showSelected();
    els.list.focus({ preventScroll: true });
  }

  /** Prompts go into categories, links into link types; everything else takes both. */
  function canDrop(target, p) {
    if (!p) return false;
    if (target.startsWith('link:')) return PV.isLink(p);
    if (target === 'uncategorized' || target.startsWith('cat:')) return !PV.isLink(p);
    return true;
  }

  function applyDrop(target, p) {
    if (!canDrop(target, p)) return;
    if (target === 'trash') trashPrompt(p);
    else if (target === 'archive') toggleArchive(p);
    else if (target === 'restore') restorePrompt(p);
    else if (target === 'favorites') toggleFavorite(p);
    else {
      const type = target.startsWith('link:') ? target.slice(5) : null;
      const categoryId = target.startsWith('cat:') ? target.slice(4) : null;
      if (!p.deletedAt && !p.archivedAt && (type ? p.linkType === type : p.categoryId === categoryId)) {
        hud(tr`Already in ${short(viewTitle(target))}`);
        return;
      }
      undoable(p, tr`Moved to ${short(viewTitle(target))}`, () => {
        p.deletedAt = p.archivedAt = null;
        p.updatedAt = Date.now();
        if (type) Object.assign(p, { linkType: type, typeLocked: true });
        else p.categoryId = categoryId;
      });
    }
  }

  /** What the dock offers while an item is dragged. */
  function dropTargetsHtml(p) {
    const target = (id, icon, label) => `<div class="drop" data-drop="${esc(id)}">${icon}<span>${esc(label)}</span></div>`;
    const dot = (c) => `<span class="dot c-${c}"></span>`;
    const places = PV.isLink(p)
      ? Links.LINK_TYPES.map((t) => target(`link:${t.id}`, dot(t.color), t.name))
      : state.lib.categories.map((c) => target(`cat:${c.id}`, dot(c.color), c.name)).concat(target('uncategorized', dot('gray'), tr('None')));
    const first = p.deletedAt
      ? target('restore', I.restore, tr('Restore'))
      : target('favorites', p.favorite ? I.star : I.starFill, p.favorite ? tr('Unfavorite') : tr('Favorite'));
    return `${first}<i class="dock-sep"></i><div class="drop-strip">${places.join('')}</div>${p.deletedAt ? '' : `<i class="dock-sep"></i>${target('archive', I.archive, p.archivedAt ? tr('Unarchive') : tr('Archive'))}${target('trash', I.trash, tr('Delete'))}`}`;
  }

  const ACTIONS = {
    new: () => createPrompt(),
    'new-category': () => newCategory(null),
    library: (el) => libraryMenu(el),
    search: () => focusSearch(),
    'close-search': () => endSearch(),
    'close-page': () => closePage(),
    undo: () => undoLast(),
    settings: () => openSettings(),
    back: () => travel(-1),
    forward: () => travel(1),
    update: () => pressUpdate(),
    speak: () => speak(),
    'voice-done': () => voice.finish(),
    'voice-cancel': () => voice.cancel(),
    peek: () => togglePeek(),
    mark: () => studio.highlight(),
    check: () => studio.toggle(),
    'pick-bot': (el) => openMenu(botItems(selected()), el),
    'share-here': (el) => openMenu([shareItem(selected())], el),
    checklist: () => state.editor && state.editor.checklist(),
    archive: () => toggleArchive(selected()),
    rate: (el) => {
      rate(selected(), Number(el.dataset.stars));
      const same = $(`#rate [data-stars="${el.dataset.stars}"]`);
      if (same) same.focus();
    },
    'home-open': (el) => {
      const p = findPrompt(el.dataset.id);
      if (tapCopies(p)) copyPrompt(p);
      else openItem(p, el.closest('.home-card'));
    },
    'home-use': (el) => useFromHome(findPrompt(el.dataset.id)),
    'home-view': (el) => goTo(el.dataset.view),
    'home-continue': () => continueWriting(),
    recap(el) {
      settings()[el.dataset.month.length === 4 ? 'yearSeen' : 'recapSeen'] = el.dataset.month;
      scheduleSave();
      recapSheet(el.dataset.month);
      renderHome();
    },
    'home-arrange': () => openSettings('home-group'),
    'home-picture': (el) =>
      settings().picture
        ? openMenu(pictureItems(), el)
        : choosePicture(),
    surprise: () => surprise(),
    'use-title': (el) => {
      const p = selected();
      const t = $('#title-input');
      if (!p || !t) return;
      p.title = t.value = el.dataset.title;
      touch(p);
      renderList();
      renderSuggestion(p);
    },
    'fill-next': () => state.fill && state.fill.go(1),
    'fill-back': () => state.fill && state.fill.go(-1),
    'fill-cancel': () => state.fill && state.fill.finish(null),
    'dock-new': (el) =>
      openMenu(
        [
          { label: tr('New Prompt'), icon: I.compose, hint: 'Ctrl+N', action: createPrompt },
          { label: tr('Add Link…'), icon: I.link, hint: 'Ctrl+L', action: addLinkFlow },
          ...(pocket ? [{ label: tr('Scan a Prompt…'), icon: I.qr, action: () => pocket.scan() }, { label: tr('Take a Photo of Text…'), icon: I.camera, action: () => pocket.picture('camera') }, { label: tr('Text from a Picture…'), icon: I.image, action: () => pocket.picture('gallery') }] : []),
          { label: tr('From Text Files…'), icon: I.file, pc: true, action: bringTexts },
          soundFile
            ? { label: tr`Stop Writing Down “${short(soundFile)}”`, icon: I.close, action: () => voice.stopFile() }
            : { label: tr('Text from Sound File…'), icon: I.mic, pc: true, action: soundToPrompt }
        ],
        el
      ),
    main: () => {
      const p = selected();
      if (!p) return;
      // Copying may ask for blanks, which happens in the dock.
      if (state.peek) closePeek();
      if (p.deletedAt) restorePrompt(p);
      else if (PV.isLink(p)) openLink(p);
      else copyPrompt(p);
    },
    copy: () => copyPrompt(selected()),
    'add-link': () => addLinkFlow(),
    'open-link': () => openLink(selected()),
    'pick-link-type': (el) => {
      const p = selected();
      if (PV.isLink(p)) openMenu(linkTypeMenuItems(p), el);
    },
    'export-md': () => exportMarkdown(selected()),
    'toggle-fav': () => toggleFavorite(selected()),
    'pick-category': (el) => {
      const p = selected();
      if (p) openMenu(categoryMenuItems(p), el);
    },
    more: (el) => {
      const p = selected();
      if (!p) return;
      if (PV.isLink(p)) {
        openMenu(linkMenuItems(p, $('#link-type')), el);
        return;
      }
      openMenu([{ label: tr('Insert…'), icon: I.braces, action: () => openMenu(studio.insertMenu(), el) }, ...shortMenuItems(p, true)], el);
    },
    about: (el) => {
      settings().showAbout = !settings().showAbout;
      scheduleSave();
      el.parentElement.classList.toggle('open', settings().showAbout);
      el.setAttribute('aria-expanded', settings().showAbout);
    },
    restore: () => restorePrompt(selected()),
    'delete-forever': () => deleteForever(selected()),
    'empty-trash': () => emptyTrash(),
    'remove-tag': (el) => {
      const p = selected();
      if (p) removeTagFromPrompt(p, el.dataset.tag);
    }
  };

  function bindWindowButtons(root) {
    $$('[data-win]', root).forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.win;
        if (a === 'close') api.window.close();
        else if (a === 'minimize') api.window.minimize();
        else api.window.toggleMaximize();
      })
    );
  }

  function bindEvents() {
    // window controls
    bindWindowButtons(document);

    const label = (sel, icon, text) => ($(sel).innerHTML = icon + (text ? `<span>${text}</span>` : ''));
    Object.entries(DOCK_LOOKS).forEach(([id, { icon }]) => label(`#dock [data-item=${id}]`, icon, PV.DOCK_ITEMS[id].name));
    label('.search-icon', I.search);
    $$('[data-action=back]').forEach((b) => (b.innerHTML = I.back));
    $$('[data-action=forward]').forEach((b) => (b.innerHTML = I.forward));
    label('[data-action=close-search]', I.close);
    label('[data-pane=search] [data-action=speak]', I.mic);
    els.sortBtn.innerHTML = I.sort;
    els.libraryBtn.innerHTML = I.ellipsis;
    label('#find-btn', I.search);

    els.search.addEventListener('input', onSearchInput);
    els.sortBtn.addEventListener('click', () => sortMenu(els.sortBtn));

    window.addEventListener('pointerdown', pressSound, true);
    window.addEventListener('pointerup', pressSound, true);
    window.addEventListener('keydown', typeSound, true);
    window.addEventListener('keyup', typeSound, true);

    // delegated [data-action] buttons
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b || !document.contains(b) || b.closest('.sheet')) return;
      const fn = ACTIONS[b.dataset.action];
      if (fn) {
        e.preventDefault();
        fn(b);
      }
    });
    // categories and link types: click to filter, click again to see everything
    els.chips.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-view]');
      if (chip) setView(chip.dataset.view === state.view ? (isLinkView(state.view) ? 'links' : 'all') : chip.dataset.view);
    });
    els.chips.addEventListener('wheel', (e) => {
      if (!e.deltaX) els.chips.scrollLeft += e.deltaY;
    }, { passive: true });

    // list
    els.list.addEventListener('pointerdown', (e) => {
      const row = e.target.closest('.row');
      if (!row || e.button !== 0) return;
      if (e.pointerType === 'touch' || slim()) return; // that scrolls, and a tap is a click
      const p = findPrompt(row.dataset.id);
      select(p.id);
      dock.grab(e, row, {
        targets: () => dropTargetsHtml(p),
        ...(settings().sort === 'own' && !els.sortBtn.disabled && !state.query.trim() ? { over: (at) => aimRow(p, at), place: () => placeRow(p) } : {}),
        accepts: (target) => canDrop(target, p),
        onDrop: (target) => applyDrop(target, p)
      });
    });
    els.list.addEventListener('click', (e) => {
      const row = e.target.closest('.row');
      const p = row && (e.pointerType !== 'mouse' || slim()) && findPrompt(row.dataset.id);
      if (p && tapCopies(p)) copyPrompt(p);
      else if (p) openPage(p);
    });
    els.list.addEventListener('scroll', () => {
      drawRows();
    }, { passive: true });
    els.list.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      const p = findPrompt(row.dataset.id);
      if (PV.isLink(p)) {
        openLink(p);
        return;
      }
      const t = $('#content-input');
      if (t && !t.readOnly) t.focus();
    });

    // context menus
    document.addEventListener('contextmenu', (e) => {
      if (isEditable(e.target)) return; // native edit menu (cut / copy / paste / spelling)
      e.preventDefault();
      if (state.sheet) return;
      const pos = { x: e.clientX, y: e.clientY };
      if (state.peek) return;
      const main = e.target.closest('[data-action=main]');
      if (main && selected() && !selected().deletedAt && !PV.isLink(selected())) {
        openMenu(copyItems(selected()), main);
        return;
      }
      if (e.target.closest('#dock')) {
        const names = { left: tr('Left'), bottom: tr('Bottom'), right: tr('Right') };
        openMenu([{ heading: tr('Dock Position') }, ...PV.DOCK_SIDES.map((s) => ({ label: names[s], checked: settings().dock === s, action: () => moveDock(s) })), { sep: true }, { label: tr('Dock Settings…'), icon: I.gear, action: () => openSettings('dock-group') }], pos);
        return;
      }
      const card = e.target.closest('.home-card');
      if (card) {
        openMenu(homeMenuItems(findPrompt(card.dataset.id)), pos);
        return;
      }
      if (e.target.closest('#home')) {
        openMenu([{ label: tr('Arrange Home…'), icon: I.sliders, action: () => openSettings('home-group') }], pos);
        return;
      }
      const row = e.target.closest('.row');
      if (row) {
        if (!slim()) select(row.dataset.id);
        const p = findPrompt(row.dataset.id);
        if (p) openMenu(promptMenuItems(p), pos);
        return;
      }
      const chip = e.target.closest('[data-ctx-id]');
      const cat = chip && findCategory(chip.dataset.ctxId);
      if (cat) {
        openMenu(categoryEditItems(cat), pos);
        return;
      }
      if (e.target.closest('#list-pane')) {
        openMenu(
          [
            { label: tr('New Prompt'), icon: I.compose, hint: 'Ctrl+N', action: createPrompt },
            { label: tr('Add Link…'), icon: I.link, hint: 'Ctrl+L', action: addLinkFlow },
            { label: tr('New Category…'), icon: I.folder, action: () => newCategory(null) }
          ],
          pos
        );
      }
    });

    // close menus
    document.addEventListener(
      'mousedown',
      (e) => {
        if (!state.menu || state.menu.el.contains(e.target)) return;
        closeMenu();
        // On a phone, a tap next to a menu only closes it.
        if (Mobile.on) window.addEventListener('click', (c) => (c.stopPropagation(), c.preventDefault()), { capture: true, once: true });
      },
      true
    );
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);

    // the extra buttons of a mouse
    document.addEventListener('mouseup', (e) => {
      if ((e.button !== 3 && e.button !== 4) || state.welcome) return;
      if (state.sheet && state.sheet.settings && e.button === 3) state.sheet.finish(null);
      else if (!state.sheet) travel(e.button === 3 ? -1 : 1);
      e.preventDefault();
    });

    // text files dropped on the window
    document.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = state.sheet ? 'none' : 'copy';
    });
    document.addEventListener('drop', async (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      if (state.sheet) return;
      const { files, unreadable } = await window.PVBring.read(e.dataTransfer.files);
      if (files.length) bring.review(files, unreadable);
      else hud(tr('Only text files can be added this way'), 'warn');
    });

    // pasting a web address, or a list of them, anywhere outside a text field saves it
    document.addEventListener('paste', (e) => {
      if (state.sheet || state.menu || state.welcome || isEditable(e.target) || isEditable(document.activeElement)) return;
      const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
      const url = Links.pastedUrl(text);
      const urls = url ? [url] : Links.pastedList(text);
      if (!urls.length) return;
      e.preventDefault();
      if (state.peek) closePeek();
      addLinks(urls);
    });

    // keyboard
    document.addEventListener('keydown', onKeyDown);
    // Holding Space looks for as long as you hold it.
    document.addEventListener('keyup', (e) => {
      if (e.key === ' ' && state.peek && performance.now() - state.peek.at > 450 && state.peek.held) closePeek();
      else if (e.key === ' ' && state.peek) state.peek.held = false;
    });
    setInterval(followClock, 20000);
    setInterval(lookAround, 60000);
    setInterval(lookForUpdate, LOOK_EVERY);
    setInterval(dailyBackup, 30 * 60000);
    setTimeout(dailyBackup, 20000);
    setTimeout(lookForUpdate, 45000);
    // Rows are measured again when the window gets a size, and once the letters are there.
    new ResizeObserver(() => drawRows()).observe(els.list);
    document.fonts.ready.then(() => {
      Object.keys(heights).forEach((k) => delete heights[k]);
      if (state.lib) renderList();
    });

    if (Mobile.on) bindPhone();

    // events from the main process
    // The app is about to quit and waits for this page to save.
    api.on('flush', async () => {
      await flush();
      api.flushed();
    });
    api.on('focus-search', () => {
      if (state.welcome) return;
      Intro.dismiss();
      if (state.sheet && state.sheet.settings) state.sheet.finish(null);
      if (state.sheet) return;
      if (state.peek) closePeek();
      voice.cancel();
      focusSearch();
    });
    api.on('new-prompt', () => onAsked({ do: 'new' }));
    api.on('asked', onAsked);
    api.on('save-copied', saveCopied);
    api.on('update-progress', (p) => {
      updates.progress = p;
      if (updates.draw) updates.draw();
      if (Mobile.on) renderHome();
    });
    api.on('own', onOwn);
    api.on('window-focus', (focused) => {
      document.documentElement.classList.toggle('inactive', !focused);
      if (!focused) return;
      renderHome();
      renderList(); // refresh relative dates
      followClock();
      tourOnce();
    });
  }

  function onKeyDown(e) {
    if (state.menu) {
      handleMenuKey(e);
      return;
    }
    if (state.sheet) {
      // Normally the sheet handles its own keys; this covers focus having dropped to the page.
      if (e.key === 'Escape') {
        e.preventDefault();
        state.sheet.finish(null);
      }
      return;
    }

    if (state.peek) {
      const k = e.key.toLowerCase();
      if (k === ' ' && !e.repeat) closePeek();
      else if (k === 'escape') closePeek();
      else if (k === 'arrowdown' || k === 'arrowup') {
        moveSelection(k === 'arrowdown' ? 1 : -1);
        drawPeek();
      } else if (k === 'enter') ACTIONS.main();
      else if (k === 'delete') {
        trashPrompt(selected());
        drawPeek();
      } else if (k !== ' ' && k !== 'tab') return; // Page Up, Page Down, Ctrl+C
      e.preventDefault();
      return;
    }

    const a = document.activeElement;
    const editable = isEditable(a);
    const inSearch = a === els.search;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const onButton = a && a.tagName === 'BUTTON';
    let handled = true;

    if (mod && !e.altKey) {
      if (k === 'n' && !e.shiftKey) createPrompt();
      else if (k === 'l' && !e.shiftKey) addLinkFlow();
      else if (k === 'o' && !e.shiftKey) (PV.isLink(selected()) ? openLink : openOwn)(selected());
      else if (k === 'h' && !e.shiftKey) goTo('home');
      else if (k === 'a' && e.shiftKey) toggleArchive(selected());
      else if (k === 'f' || k === 'k') focusSearch();
      else if (['1', '2', '3', '4'].includes(k) && !e.shiftKey) goTo(['all', 'links', 'favorites', 'recent'][k - 1]);
      else if (k === 'z' && !e.shiftKey && !editable) handled = undoLast();
      else if (k === 'enter') copyPrompt(selected());
      else if (k === 'c' && e.shiftKey) copyPrompt(selected());
      else if (k === ',') openSettings();
      else if (k === 'm' && !e.shiftKey) speak();
      else if (k === 'd' && !e.shiftKey) duplicatePrompt(selected());
      else if (k === 'e' && !e.shiftKey) exportMarkdown(selected());
      else if ((k === 'delete' || k === 'backspace') && !editable) trashPrompt(selected());
      else handled = false;
    } else if (e.altKey && !mod && (k === 'arrowleft' || k === 'arrowright')) travel(k === 'arrowleft' ? -1 : 1);
    else if (!e.altKey) {
      if (k === '?' && !editable) showShortcuts();
      else if ((k === 'arrowdown' || k === 'arrowup') && (!editable || inSearch)) moveSelection(k === 'arrowdown' ? 1 : -1);
      else if (k === 'enter' && (inSearch || (!editable && !onButton && a && a.closest && a.closest('#list')))) copyPrompt(selected());
      else if ((k === 'delete' || (k === 'backspace' && a === els.list)) && !editable) trashPrompt(selected());
      else if (k === ' ' && !editable && !onButton && !e.repeat && !state.fill && selected()) {
        togglePeek();
        if (state.peek) state.peek.held = true;
      } else if (k === 'escape' && state.fill) state.fill.finish(null);
      else if (k === 'escape' && state.searching) {
        if (els.search.value && inSearch) {
          els.search.value = '';
          onSearchInput();
        } else endSearch();
    } else handled = false;
    } else handled = false;

    if (handled) e.preventDefault();
  }

  /* ============================================================
     Other devices
     ============================================================ */

  let devices = null; // the connection, see devices.js
  let pocket = null; // what's only on a phone, see pocket.js
  let ownMark = {}; // the marks of what's shared with each device, until something changes

  /** Takes over what came from a device. `now` is when, and `already` has what was changed for it before this. */
  function takeIn(taken, lost, now, device, already = new Set()) {
    keepHistory(); // what was written here since the last save
    const done = window.PVSync.apply(state.lib, taken, history, now, lost, device);
    const { changed } = done;
    const any = done.any || already.size > 0;
    already.forEach((id) => changed.add(id));
    if (lost.length) historyDirty = true;
    changed.forEach((id) => {
      const p = findPrompt(id);
      historyDirty = true;
      if (!p) known.delete(id);
      else if (!PV.isLink(p)) known.set(id, { text: p.content, title: p.title, at: p.updatedAt });
    });
    ownMark = {};
    dirty = true;
    if (!any) return;
    settings().milestones = PV.reachedMilestones(state.lib); // they were celebrated where they were reached
    tellOwns();
    const p = selected();
    ensureSelection();
    const writing = p && p === selected() && state.editor && els.detail.contains(document.activeElement) && !p.deletedAt;
    if (!writing) renderAll();
    else {
      renderHome();
      renderNav();
      renderList();
      if (!changed.has(p.id)) return;
      const title = $('#title-input');
      if (title.value !== p.title) title.value = p.title;
      let { field } = state.editor;
      const at = [field.selectionStart, field.selectionEnd];
      const inText = document.activeElement === field;
      if (pagesShown === pageNames(p)) state.editor.load();
      else {
        renderDetail();
        ({ field } = state.editor);
        if (inText) field.focus({ preventScroll: true });
      }
      field.setSelectionRange(...at);
      renderText(p);
      updateMeta(p);
    }
  }

  function connectDevices() {
    devices = window.PVDevices.create({
      api,
      esc,
      hud,
      buzz,
      info: state.info,
      ask: confirmSheet,
      alert: alertSheet,
      lib: () => state.lib,
      sheet: openSheet,
      redraw: () => {
        scheduleSave();
        renderAll();
      },
      plural,
      mark: (device) => ownMark[device] || (ownMark[device] = window.PVSync.mark(window.PVSync.share(state.lib, device))),
      takeIn,
      received,
      save() {
        dirty = true;
        return flush();
      },
      backUp: async () => {
        const time = new Date().toTimeString().slice(0, 5).replace(':', '.');
        if (state.lib.prompts.length) await backUp(backupName(` ${time} before restoring`));
      },
      /** This phone was reported lost. */
      async erase() {
        clearTimeout(saveTimer);
        dirty = historyDirty = false;
        state.lib = PV.createDefaultLibrary(Date.now());
        setUpPhone();
        if (api.phone) {
          await api.phone.float(false, false).catch(console.error);
          await api.phone.erase().catch(console.error);
        }
        await Promise.all([api.save(state.lib), ...['history', 'backdrop', 'portrait'].map((name) => api.kept.save(name, null))]);
        location.reload();
      }
    });
  }

  function setUpPocket() {
    if (!api.phone) return;
    pocket = window.PVPocket.create({
      api,
      esc,
      hud,
      buzz,
      sheet: openSheet,
      alert: alertSheet,
      ask: confirmSheet,
      lib: () => state.lib,
      save: scheduleSave,
      async copy(text) {
        try {
          await api.copy(text);
        } catch (err) {
          console.error(err);
          hud(tr('Couldn’t copy'), 'warn');
          return false;
        }
        hud(tr('Copied'), 'copy');
        return true;
      },
      open: (url) => api.openLink(url),
      keep: keepText,
      /** From a friend's screen: a title, an empty line and the prompt. Or a link. */
      given(text) {
        const m = /^(.{0,300})\n\n([\s\S]*\S[\s\S]*)$/.exec(text);
        if (m) keepPrompt(m[1].trim(), m[2]);
        else keepText('', text);
      }
    });
  }

  /** A light tap in the hand: 'tap', 'done' or 'hold'. */
  function buzz(kind) {
    if (api.phone && state.lib && settings().buzz !== 'off') api.phone.buzz(kind, settings().buzz).catch(console.error);
  }

  const PHONE_DOCK = ['home', 'all', 'links', 'new', 'settings'];

  /** How a new phone begins: empty, and with what suits a small screen and a battery. */
  function setUpPhone() {
    state.lib.prompts = [];
    Object.assign(settings(), {
      dock: 'bottom',
      dockItems: [...PHONE_DOCK],
      dockRest: -1,
      startHome: true,
      tour: state.info.version,
      ...Object.fromEntries(['glow', 'vivid', 'seasonal', 'shine', 'magnify', 'typeSounds', 'clickSounds', 'dockPop'].map((k) => [k, false]))
    });
  }

  function bindPhone() {
    Mobile.hold(buzz);
    const { close } = Mobile.swipe(els.list, {
      buzz,
      row(el) {
        const p = findPrompt(el.dataset.id);
        if (!p || state.sheet || state.menu) return null;
        if (p.deletedAt) return { right: { icon: I.restore, label: tr('Restore') }, act: () => restorePrompt(p), left: [{ icon: I.trash, label: tr('Delete'), danger: true, action: () => deleteForever(p) }] };
        return {
          right: { icon: I.copy, label: PV.isLink(p) ? tr('Copy Link') : tr('Copy') },
          act: () => copyPrompt(p),
          left: [
            { icon: p.favorite ? I.starFill : I.star, label: p.favorite ? tr('Remove') : tr('Favorite'), action: () => toggleFavorite(p) },
            { icon: I.trash, label: tr('Delete'), danger: true, action: () => trashPrompt(p) }
          ]
        };
      }
    });
    const search = { icon: I.search, label: tr('Search'), buzz, act: focusSearch };
    Mobile.pull(els.list, search);
    Mobile.pull($('.home-scroll'), search);
    els.search.addEventListener('keydown', (e) => e.key === 'Enter' && els.search.blur());
    Mobile.listen('shape', () => {
      close(true);
      Object.keys(heights).forEach((k) => delete heights[k]);
      dock.side = settings().dock;
      renderAll();
      dock.fit();
    });
    Mobile.listen('shared', takeShared);
    Mobile.night.addEventListener('change', () => applyTheme(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      followClock();
      if (pocket) pocket.used().catch(console.error);
      nowAndThen();
    });

    /** Android's Back. Closes what's on top; false when there's nothing left. */
    window.PVBack = () => {
      if (state.menu) closeMenu();
      else if (devices.scanning) devices.scanning();
      else if (pocket && pocket.scanning) pocket.scanning();
      else if (state.sheet) (state.sheet.back || (() => state.sheet.finish(null)))();
      else if (state.welcome) return state.welcome.back();
      else if (state.fill) state.fill.finish(null);
      else if (state.searching || (state.query && !state.openId)) endSearch();
      else if (studio.checking && document.documentElement.classList.contains('page-open')) studio.toggle(false);
      else if (closePage()) return true;
      else if (state.view !== 'home') goTo('home');
      else return false;
      return true;
    };
  }

  /** A phone app is never open for long, so this is looked at whenever it is. */
  function nowAndThen() {
    setTimeout(dailyBackup, 3000);
    const last = Number(localStorage.getItem('looked')) || 0;
    if (Math.abs(Date.now() - last) < LOOK_EVERY) return;
    localStorage.setItem('looked', Date.now());
    setTimeout(lookForUpdate, 5000);
  }

  async function startPhone(language) {
    try {
      if (api.phone) {
        api.phone.language(tr.lang).catch(console.error);
        const { name, room, lock } = await api.phone.ready();
        Mobile.setRoom(room);
        pocket.setLock(lock);
        pocket.arrivals();
        await pocket.used();
        devices.called(name);
        applyTheme();
      }
      if (!settings().welcomed) {
        await new Promise((done) => startWelcome(false, done, language));
      } else {
        if (devices.exchange) devices.exchange();
        setTimeout(tourOnce, 900);
      }
      await takeShared();
      nowAndThen();
    } catch (err) {
      console.error(err);
    }
  }

  /** What another app gave to Ambren: a link, a list of links, or a text. */
  async function takeShared() {
    if (!settings().welcomed || !api.phone) return; // it's asked for again after the first steps
    const { text, title, picture, do: what, id } = (await api.phone.shared()) || {};
    if (!picture && !what && (!text || !text.trim())) return;
    Intro.dismiss();
    closeMenu();
    closeSheets();
    if (state.fill) state.fill.finish(null);
    if (state.searching) endSearch(false);
    closePage();
    if (what) {
      onAsked({ do: what, id }); // from the widget
      return;
    }
    if (picture) {
      await pocket.picture('shared');
      return;
    }
    keepText(title, text);
  }

  /** Saves a text that came from elsewhere: as links when that's what it is, or else as a prompt. */
  function keepText(title, text) {
    // Many apps put a few words next to the address they share.
    const found = Links.findUrls(text);
    const rest = found.length === 1 ? text.replace(/(?:https?:\/\/|www\.)\S+/gi, '').trim() : '';
    const list = Links.pastedList(text);
    if (list.length) {
      addLinks(list);
      return;
    }
    if (found.length === 1 && rest.length < 300 && !/\n\s*\n/.test(rest)) {
      addLink(found[0]);
      return;
    }
    keepPrompt(title, text);
  }

  function keepPrompt(title, text) {
    const p = PV.newPrompt({ title: title || '', content: text.replace(/\r\n/g, '\n') });
    if (window.PVWriting.pages(p.content).length > 1) p.paged = true;
    state.lib.prompts.unshift(p);
    log('saved');
    const to = PV.sortedPlace(state.lib, p);
    if (to) putIn(p, to);
    if (state.lib.prompts.indexOf(p) >= 0) openItem(p);
    scheduleSave();
    hud(to ? tr`Saved in ${short(placeName(to))}` : tr('Saved as a Prompt'), 'check');
  }

  /* ============================================================
     Browser fallback (lets the UI run in a normal browser for testing)
     ============================================================ */

  function createBrowserMock() {
    const KEY = 'prompt-vault-library';
    const channel = new BroadcastChannel('own');
    const save = (d) => {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    };
    return {
      info: async () => ({ version: window.__version || 'browser preview', platform: 'web', portable: false }),
      load: async () => {
        const s = localStorage.getItem(KEY);
        return s ? JSON.parse(s) : null;
      },
      save: async (d) => save(d),
      saveSync: save,
      copy: async (t) => {
        window.__lastCopied = t;
        try {
          await navigator.clipboard.writeText(t);
        } catch {
          /* clipboard may be unavailable in previews */
        }
        return true;
      },
      applySettings: async () => ({ hotkeyOk: true }),
      exportFile: async () => false,
      importFile: async () => null,
      exportMarkdown: async (name, text) => {
        window.__lastExport = { name, text };
        return { ok: true, name };
      },
      openLink: async (url) => {
        window.__lastOpened = url;
        return true;
      },
      previewLink: async (url) => (window.__previewLink ? window.__previewLink(url) : null),
      voice: {
        status: async () => ({ supported: true, installed: !!window.__voice, size: settings().voiceModel === 'fast' ? 59707625 : 190085487 }),
        download: async () => false,
        cancelDownload: async () => {},
        delete: async () => {},
        prepare: async () => {},
        transcribe: async (sound, language, live) => ({ text: window.__voice ? await window.__voice(sound, language, live) : '', language: language === 'auto' ? 'en' : language })
      },
      showWindow: async () => true,
      showMain() {},
      chooseTexts: async () => window.__texts || null,
      packForTravel: async () => window.__travel || null,
      update: {
        check: async () => window.__update || null,
        download: async () => true,
        install: async (hidden) => (window.__installed = { hidden })
      },
      taskbar: async (latest) => (window.__taskbar = latest),
      notify: async (...said) => (window.__notified = said),
      flushed() {},
      openDataFolder: async () => {},
      kept: {
        load: async (name) => JSON.parse(localStorage.getItem(`kept-${name}`) || 'null'),
        save: async (name, value) => (value === null ? localStorage.removeItem(`kept-${name}`) : localStorage.setItem(`kept-${name}`, JSON.stringify(value)))
      },
      backup: {
        make: async (folder, name, data) => {
          if (folder && window.__noFolder) throw 'gone';
          const all = JSON.parse(localStorage.getItem('backups' + folder) || '{}');
          localStorage.setItem('backups' + folder, JSON.stringify({ ...all, [name]: data }));
          return JSON.stringify(data).length;
        },
        list: async (folder) => (folder && window.__noFolder ? [] : Object.entries(JSON.parse(localStorage.getItem('backups' + folder) || '{}')).map(([name, d]) => ({ name, size: JSON.stringify(d).length })).sort((a, b) => (a.name < b.name ? 1 : -1))),
        read: async (folder, name) => JSON.parse(localStorage.getItem('backups' + folder))[name],
        pick: async () => window.__backup || null,
        chooseFolder: async () => window.__folder || null
      },
      own: {
        open: async (id) => (window.__own = window.open(`own.html?${encodeURIComponent(id)}`, id, 'width=460,height=560')),
        post: (message) => channel.postMessage(message),
        leftOpen: async () => window.__leftOpen || []
      },
      note: { show: async (what) => channel.postMessage({ ...what, to: 'note' }) },
      window: { minimize() {}, toggleMaximize() {}, close() {} },
      on: (event, f) => (event === 'own' ? channel.addEventListener('message', (e) => f(e.data)) : ((window.__events ||= {})[event] = f)),
      ...window.__api // what a test adds, such as another device
    };
  }

  /* ============================================================
     Start
     ============================================================ */

  async function init() {
    try {
      state.info = (await api.info()) || {};
      const raw = await api.load();
      state.lib = raw ? PV.normalizeLibrary(raw) : PV.createDefaultLibrary(Date.now());
      const language = sessionStorage.getItem('language');
      sessionStorage.removeItem('language');
      if (language === 'new') {
        const { prompts, categories } = PV.createDefaultLibrary(Date.now());
        Object.assign(state.lib, { prompts, categories });
      }
      if ((!raw || language === 'new') && Mobile.on) setUpPhone();
      // A backup, or a page that lost what it kept, can have another language than what's drawn.
      if (!settings().language) settings().language = tr.lang;
      else if (settings().language !== tr.lang) {
        localStorage.setItem('language', settings().language);
        if (localStorage.getItem('language') === settings().language) return location.reload();
      }
      // Tidy up: old deleted prompts and blank prompts left over from a previous session.
      const before = state.lib.prompts.length;
      PV.purgeTrash(state.lib, Date.now());
      state.lib.prompts = state.lib.prompts.filter((p) => p.deletedAt || !PV.isEmptyPrompt(p));
      if (!raw || language === 'new' || state.lib.prompts.length !== before) scheduleSave();

      history = History.normalize(await api.kept.load('history').catch(() => null));
      historyDirty = History.tidy(history, state.lib.prompts.map((p) => p.id));
      keepHistory();
      if (settings().backdrop) {
        const picture = await api.kept.load('backdrop').catch(() => null);
        backdrop = PV.isPicture(picture) ? picture : null;
      }

      try {
        const r = await api.applySettings(state.lib.settings);
        state.hotkeyOk = !r || r.hotkeyOk !== false;
        state.saveOk = !r || r.saveOk !== false;
      } catch (err) {
        console.error(err);
      }

      applyTheme();
      dock.side = settings().dock;
      setUpDock();
      showBackdrop();
      document.documentElement.classList.toggle('compact', settings().compact);
      applyWriting(true);
      watchPower();
      window.PVSound.setOwn(settings().ownClick && settings().ownClick.sound);
      bindEvents();
      setUpPocket();
      connectDevices();
      if (settings().startHome) state.view = 'home';
      ensureSelection();
      renderAll();

      if (!settings().welcomed && !Mobile.on) startWelcome(false, null, language);
      else if (language === 'again') startWelcome(true, null, language);
      else if (language === 'settings') openSettings('general');
      const restored = sessionStorage.getItem('restored');
      sessionStorage.removeItem('restored');
      // The first tests on a phone had the opening sound off.
      if (Mobile.on && ['2.2.9', '2.2.10'].includes(settings().tour)) {
        Object.assign(settings(), { introSound: true, tour: state.info.version });
        scheduleSave();
      }
      const intro = settings().intro && !state.info.startHidden && !restored && !language;
      if (!intro) Intro.dismiss();
      if (!state.info.startHidden) await api.showWindow(); // hidden until now, so nothing half-drawn is seen
      if (intro) Intro.play(settings().introSound && !quiet());
      seasons.update();
      document.documentElement.dataset.ready = 'true';
      celebrate();
      if (restored) hud(tr('Everything is as it was then'), 'check');
      reopenOwns();
      tellTaskbar();
      if (state.info.asked) onAsked(state.info.asked);
      else if (!Mobile.on) setTimeout(tourOnce, intro ? 3400 : 700);
      if (Mobile.on) startPhone(language);
    } catch (err) {
      console.error(err);
      Intro.dismiss();
      document.body.innerHTML = tr`<div class="detail-empty" style="height:100vh"><strong>Ambren couldn’t start</strong><span>${esc(
        err && err.message
      )}</span></div>`;
      api.showWindow();
    }
  }

  init();
})();
