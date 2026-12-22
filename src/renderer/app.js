/* Prompt Vault — renderer */
(function () {
  'use strict';

  const PV = window.PV;
  const Links = window.PVLinks;
  const I = window.ICONS;
  const Intro = window.PVIntro;
  const Theme = window.PVTheme;
  const { spring, calm } = window.PVMotion;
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
    overlay: $('#overlay-root')
  };

  const dock = window.PVDock.create({ wrap: $('#dock-wrap'), layer: els.overlay, onPlace: (view) => goTo(view) });

  const state = {
    lib: null,
    view: 'all',
    query: '',
    searching: false, // the dock is the search box
    fill: null, // blanks being filled in the dock
    selectedId: null,
    info: {},
    hotkeyOk: true,
    varValues: new Map(),
    menu: null,
    sheet: null,
    reading: new Set(), // ids of links whose pages are being read
    lastClosedAnchor: null,
    lastClosedAt: 0
  };

  const HOTKEYS = [
    { value: 'CommandOrControl+Shift+Space', label: 'Ctrl + Shift + Space' },
    { value: 'CommandOrControl+Alt+Space', label: 'Ctrl + Alt + Space' },
    { value: 'CommandOrControl+Shift+P', label: 'Ctrl + Shift + P' },
    { value: 'CommandOrControl+Alt+P', label: 'Ctrl + Alt + P' },
    { value: '', label: 'Off' }
  ];

  const SORT_LABELS = { updated: 'Date Edited', created: 'Date Created', title: 'Title', used: 'Most Used' };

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
    return `${n.toLocaleString()} ${n === 1 ? word : pluralWord || word + 's'}`;
  }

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
    if (view === 'all') return 'Prompts';
    if (view === 'favorites') return 'Favorites';
    if (view === 'recent') return 'Recently Used';
    if (view === 'uncategorized') return 'Uncategorized';
    if (view === 'trash') return 'Recently Deleted';
    if (view === 'links') return 'Links';
    if (view.startsWith('link:')) return PV.linkType(view.slice(5)).name;
    if (view.startsWith('cat:')) {
      const c = findCategory(view.slice(4));
      return c ? c.name : 'Category';
    }
    if (view.startsWith('tag:')) return '#' + view.slice(4);
    return 'Prompts';
  }

  function isEditable(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  /* ============================================================
     Saving
     ============================================================ */

  let saveTimer = null;
  let dirty = false;

  function scheduleSave() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 350);
  }

  async function flush() {
    clearTimeout(saveTimer);
    if (!dirty) return;
    dirty = false;
    try {
      await api.save(state.lib);
    } catch (err) {
      dirty = true;
      console.error(err);
      hud('Couldn’t save your changes', 'warn');
    }
  }

  function flushSync() {
    if (!dirty) return;
    clearTimeout(saveTimer);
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
    if (prev && prev.id !== id && !prev.deletedAt && PV.isEmptyPrompt(prev)) {
      state.lib.prompts = state.lib.prompts.filter((p) => p !== prev);
      scheduleSave();
      renderNav();
      return true;
    }
    return false;
  }

  function ensureSelection() {
    const list = visible();
    if (!list.some((p) => p.id === state.selectedId)) {
      changeSelection(list.length ? list[0].id : null);
      return true;
    }
    return false;
  }

  function select(id) {
    if (id === state.selectedId) return;
    if (changeSelection(id)) renderList();
    else moveHighlight();
    renderDetail();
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
    if (!rows.has(state.selectedId)) renderList(true);
    const row = rows.get(state.selectedId);
    if (row && row.el.isConnected) row.el.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }

  function setView(view) {
    closeMenu();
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

  function renderAll() {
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
      if (v === 'uncategorized' || (lib.categories.length && PV.countViews(lib).uncategorized)) html += chipHtml('uncategorized', 'Uncategorized', 'gray', true);
      html += `<button class="chip-btn add" data-action="new-category" title="New Category" aria-label="New category">${I.plus}</button>`;
    }
    if (els.chips.innerHTML !== html) els.chips.innerHTML = html;
    els.chips.hidden = !html;
    dock.setPlace(isLinkView(v) ? 'links' : v === 'uncategorized' || v.startsWith('cat:') ? 'all' : v);
  }

  /** The big button in the dock: what you most likely want to do with the selected item. */
  function renderMain() {
    const p = selected();
    const [icon, label, title] = !p
      ? [I.copy, 'Copy', '']
      : p.deletedAt
        ? [I.restore, 'Restore', 'Restore']
        : PV.isLink(p)
          ? [I.openOut, 'Open', 'Open in your browser (Ctrl+O)']
          : [I.copy, 'Copy', 'Copy prompt (Ctrl+Enter)'];
    $$('#dock [data-action="main"]').forEach((b) => {
      if (b.dataset.label !== label) {
        b.dataset.label = label;
        b.innerHTML = `${icon}<span>${label}</span>`;
      }
      b.title = title;
      b.disabled = !p;
    });
    if (dock.mode === 'places' || dock.mode === 'search') dock.fit();
  }

  function dateFor(p) {
    if (state.view === 'recent') return p.lastUsedAt;
    if (state.view === 'trash') return p.deletedAt;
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

  function linkRowHtml(p) {
    const t = PV.linkType(p.linkType);
    const meta = [];
    if (state.view !== `link:${t.id}`) meta.push(`<span class="cat"><span class="dot c-${t.color}"></span>${esc(t.name)}</span>`);
    if (p.tags.length) meta.push(`<span class="tg">${p.tags.map((x) => '#' + esc(x)).join('  ')}</span>`);
    return `${linkIconHtml(p)}<div class="link-row-text">
      <div class="row-title">${p.favorite ? `<span class="fav">${I.starFill}</span>` : ''}<span class="t">${esc(PV.displayTitle(p))}</span></div>
      <div class="row-sub"><span class="date">${esc(Links.hostOf(p.url))}</span><span class="snip">${esc(PV.snippet(p))}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join('')}</div>` : ''}</div>`;
  }

  function rowHtml(p) {
    if (PV.isLink(p)) return linkRowHtml(p);
    const cat = findCategory(p.categoryId);
    const showCat = cat && state.view !== `cat:${cat.id}`;
    const meta = [];
    if (showCat) meta.push(`<span class="cat"><span class="dot c-${cat.color}"></span>${esc(cat.name)}</span>`);
    if (p.tags.length) meta.push(`<span class="tg">${p.tags.map((t) => '#' + esc(t)).join('  ')}</span>`);
    return `<div class="row-title">${p.favorite ? `<span class="fav">${I.starFill}</span>` : ''}<span class="t">${esc(PV.displayTitle(p))}</span></div>
      <div class="row-sub"><span class="date">${esc(PV.formatDate(dateFor(p)))}</span><span class="snip">${esc(
        PV.snippet(p) || 'No additional text'
      )}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join('')}</div>` : ''}`;
  }

  function emptyListHtml() {
    let title = 'No Prompts';
    let text = 'Press <kbd>Ctrl</kbd> <kbd>N</kbd> to write one.';
    if (state.query.trim()) {
      title = 'No Results';
      text = `Nothing matches “${esc(state.query.trim())}”.`;
    } else if (state.view === 'trash') {
      title = 'Nothing Here';
      text = `Deleted prompts and links stay here for ${PV.TRASH_DAYS} days.`;
    } else if (state.view === 'favorites') {
      title = 'No Favorites';
      text = 'Click the star on a prompt or link to keep it here.';
    } else if (state.view === 'recent') {
      title = 'Nothing Copied Yet';
      text = 'Prompts you copy and links you open will show up here.';
    } else if (state.view.startsWith('tag:')) {
      title = 'Nothing Here';
      text = 'Nothing has this tag any more.';
    } else if (isLinkView(state.view)) {
      return `<div class="list-empty"><strong>No Links Yet</strong><span>Keep useful sites, tools and repositories here. Copy a web address and press <kbd>Ctrl</kbd> <kbd>V</kbd>, or add one with <kbd>Ctrl</kbd> <kbd>L</kbd>.</span><button class="btn" data-action="add-link">${I.plus}Add Link</button></div>`;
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
    let at = null;
    rows.forEach((r, id) => {
      const on = id === state.selectedId && r.el.isConnected;
      if (on) at = r.el;
      r.el.classList.toggle('selected', on);
      r.el.setAttribute('aria-selected', String(on));
    });
    if (at) {
      const o = { response: 0.28, jump: jump || lightO.x < 0.05 };
      lightY.to(at.offsetTop, o);
      lightH.to(at.offsetHeight, o);
    }
    lightO.to(at ? 1 : 0, { response: 0.2, jump });
  }

  let firstList = true;
  const PAGE = 100;
  let drawn = PAGE; // long lists are drawn as you scroll, so that typing stays instant
  let drawnFor = '';

  function renderList(more) {
    const all = visible();
    const key = `${state.view}|${state.query.trim()}`;
    if (key !== drawnFor) drawn = PAGE;
    drawnFor = key;
    drawn = Math.max(drawn, all.findIndex((p) => p.id === state.selectedId) + PAGE / 2);
    const list = all.slice(0, drawn);
    const fixedOrder = state.view === 'recent' || state.view === 'trash';
    els.sortBtn.disabled = fixedOrder;
    els.sortBtn.title = fixedOrder ? 'Sort' : `Sort: ${SORT_LABELS[settings().sort]}`;

    const query = state.query.trim();
    $('h1', els.listHeader).textContent = query ? (state.view === 'trash' ? 'Deleted Results' : 'Results') : viewTitle(state.view);
    const canEmpty = state.view === 'trash' && all.length && !query;
    $('.sub', els.listHeader).innerHTML = canEmpty
      ? '<button class="btn" data-action="empty-trash">Empty</button>'
      : all.length || query ? esc(query ? plural(all.length, 'result') : countLabel(all)) : '';
    els.searchCount.textContent = query ? `${all.length.toLocaleString()} found` : '';

    const before = new Map();
    rows.forEach((r, id) => {
      if (r.el.isConnected) before.set(id, r.el.offsetTop + r.y.x);
    });
    const ids = new Set(list.map((p) => p.id));
    rows.forEach((r, id) => {
      if (ids.has(id)) return;
      r.el.remove();
      rows.delete(id);
    });
    const empty = $('.list-empty', els.list);
    if (empty) empty.remove();

    let prev = els.highlight;
    list.forEach((p) => {
      const { el } = rowFor(p);
      if (prev.nextSibling !== el) prev.after(el);
      prev = el;
    });
    if (!list.length) els.list.insertAdjacentHTML('beforeend', emptyListHtml());

    // Only rows you can see are worth moving.
    const top = els.list.scrollTop - 100;
    const bottom = top + els.list.clientHeight + 200;
    const seen = (y) => y > top && y < bottom;
    let fresh = 0;
    const moves = list.map((p) => {
      const r = rows.get(p.id);
      return { r, now: r.el.offsetTop, was: before.get(p.id) };
    });
    moves.forEach(({ r, now, was }) => {
      if (was != null) {
        if (Math.abs(was - now) < 0.5 && !r.y.moving) return;
        if (!seen(was) && !seen(now)) r.y.set(0);
        else {
          r.y.set(was - now);
          r.y.to(0, { response: 0.36 });
        }
      } else if (!firstList && more !== true && seen(now)) {
        r.o.set(0);
        r.y.set(10 + Math.min(fresh++, 6) * 5);
        r.o.to(1, { response: 0.3 });
        r.y.to(0, { response: 0.34 });
      }
    });
    moveHighlight(firstList);
    firstList = false;
  }

  function longDate(ts) {
    return new Date(ts).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' });
  }

  function metaText(p) {
    if (p.deletedAt) return `Deleted ${longDate(p.deletedAt)}`;
    let s = `Edited ${longDate(p.updatedAt)}`;
    if (p.useCount) s += ` · ${PV.isLink(p) ? 'Used' : 'Copied'} ${p.useCount === 1 ? 'once' : p.useCount.toLocaleString() + ' times'}`;
    return s;
  }

  function catPickerHtml(p) {
    const cat = findCategory(p.categoryId);
    const inner = cat
      ? `<span class="dot c-${cat.color}"></span><span class="name">${esc(cat.name)}</span>`
      : `<span class="dot"></span><span class="name muted">No Category</span>`;
    return `<button class="cat-picker" data-action="pick-category" title="Category">${inner}${I.chevronDown}</button>`;
  }

  let lastDetail = null; // what the detail shows, to slide new items in from the direction you moved

  function renderDetail() {
    const p = selected();
    const same = lastDetail === state.selectedId;
    const scroller = $('.detail-scroll');
    const scrolled = same && scroller ? scroller.scrollTop : 0;
    drawDetail(p);
    renderMain();
    const body = $('.detail-body');
    if (body && same) $('.detail-scroll').scrollTop = scrolled;
    else if (body && lastDetail && !calm.matches) {
      const ids = visible().map((x) => x.id);
      const up = ids.indexOf(state.selectedId) < ids.indexOf(lastDetail);
      body.animate([{ opacity: 0.12, transform: `translateY(${up ? -9 : 9}px)` }, { opacity: 1, transform: 'none' }], {
        duration: 300,
        easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)'
      });
    }
    lastDetail = state.selectedId;
  }

  function drawDetail(p) {
    if (PV.isLink(p)) {
      renderLinkDetail(p);
      return;
    }
    if (!p && isLinkView(state.view)) {
      els.detail.innerHTML = `<div class="toolbar drag detail-toolbar"></div>
        <div class="detail-empty"><strong>No Link Selected</strong><span>Pick a link on the left, or add a new one.</span>
        <button class="btn btn-primary btn-pill" data-action="add-link">${I.plus}Add Link</button></div>`;
      return;
    }
    if (!p) {
      const none = state.view === 'trash';
      els.detail.innerHTML = `<div class="toolbar drag detail-toolbar"></div>
        <div class="detail-empty"><strong>No Prompt Selected</strong>
        <span>${none ? 'Pick a deleted prompt to restore it.' : 'Pick a prompt on the left, or write a new one.'}</span>
        ${none ? '' : `<button class="btn btn-primary btn-pill" data-action="new">${I.compose}New Prompt</button>`}</div>`;
      return;
    }
    const trash = !!p.deletedAt;
    const toolbarRight = trash
      ? `<button class="btn btn-danger" data-action="delete-forever">Delete</button>`
      : `<button class="icon-btn${p.favorite ? ' on' : ''}" data-action="toggle-fav" title="${
          p.favorite ? 'Remove from Favorites' : 'Add to Favorites'
        }" aria-pressed="${p.favorite}">${p.favorite ? I.starFill : I.star}</button>
         <button class="icon-btn" data-action="export-md" title="Export as Markdown (Ctrl+E)" aria-label="Export as Markdown">${I.exportDoc}</button>
         <button class="icon-btn" data-action="more" title="More" aria-label="More actions">${I.ellipsis}</button>`;

    const days = PV.daysLeftInTrash(p);
    els.detail.innerHTML = `
      <div class="toolbar drag detail-toolbar">
        ${trash ? '' : catPickerHtml(p)}
        <div class="spacer"></div>
        ${toolbarRight}
      </div>
      <div class="detail-scroll"><div class="detail-body">
        ${
          trash
            ? `<div class="trash-banner">${I.trash}<span class="grow">This prompt will be deleted for good in ${plural(
                days,
                'day'
              )}. Restore it to edit it.</span></div>`
            : ''
        }
        <div class="meta"><span id="meta">${esc(metaText(p))}</span><span id="stats"></span></div>
        <input class="title-input" id="title-input" placeholder="Title" aria-label="Title" ${trash ? 'readonly' : ''} />
        <div class="tags-editor" id="tags-editor"></div>
        <div class="editor"><div class="mirror" aria-hidden="true"></div><textarea class="content-input" id="content-input" aria-label="Prompt" spellcheck="true" ${trash ? 'readonly' : ''}
          placeholder="Write your prompt here…&#10;&#10;Tip: type {{something}} to add a blank you fill in each time you copy."></textarea></div>
      </div></div>`;

    const title = $('#title-input');
    const content = $('#content-input');
    title.value = p.title;
    content.value = p.content;
    renderTags(p);
    renderText(p);

    if (trash) return;

    title.addEventListener('input', () => {
      p.title = title.value;
      dock.typing();
      touch(p);
      renderList();
    });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        content.focus();
        content.setSelectionRange(0, 0);
      }
    });
    content.addEventListener('input', () => {
      p.content = content.value;
      touch(p);
      dock.typing();
      renderList();
      renderText(p);
    });
    content.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        document.execCommand('insertText', false, '\t');
      }
    });
  }

  function typePickerHtml(p) {
    const t = PV.linkType(p.linkType);
    return `<span class="dot c-${t.color}"></span><span class="name">${esc(t.name)}</span>${I.chevronDown}`;
  }

  function renderLinkDetail(p) {
    const trash = !!p.deletedAt;
    els.detail.innerHTML = `
      <div class="toolbar drag detail-toolbar">
        ${trash ? '' : `<button class="cat-picker" id="link-type" data-action="pick-link-type" title="Type">${typePickerHtml(p)}</button>`}
        <div class="spacer"></div>
        ${
          trash
            ? `<button class="btn btn-danger" data-action="delete-forever">Delete</button>`
            : `<button class="icon-btn${p.favorite ? ' on' : ''}" data-action="toggle-fav" title="${
                p.favorite ? 'Remove from Favorites' : 'Add to Favorites'
              }" aria-pressed="${p.favorite}">${p.favorite ? I.starFill : I.star}</button>
               <button class="icon-btn" data-action="copy" title="Copy link (Ctrl+Enter)" aria-label="Copy link">${I.copy}</button>
               <button class="icon-btn" data-action="more" title="More" aria-label="More actions">${I.ellipsis}</button>`
        }
      </div>
      <div class="detail-scroll"><div class="detail-body">
        ${
          trash
            ? `<div class="trash-banner">${I.trash}<span class="grow">This link will be deleted for good in ${plural(
                PV.daysLeftInTrash(p),
                'day'
              )}. Restore it to edit it.</span></div>`
            : ''
        }
        <div class="meta" id="meta">${esc(metaText(p))}</div>
        <div class="link-head">
          <div id="link-icon">${linkIconHtml(p)}</div>
          <div class="link-head-text">
            <input class="title-input" id="title-input" aria-label="Title" ${trash ? 'readonly' : ''} />
            <button class="link-url" ${trash ? 'disabled' : 'data-action="open-link"'} title="${esc(p.url)}">${esc(p.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</button>
          </div>
        </div>
        <p class="link-desc" id="link-desc"></p>
        <div class="tags-editor" id="tags-editor"></div>
        <div class="editor link-note"><div class="mirror" aria-hidden="true"></div><textarea class="content-input" id="content-input" aria-label="Note" spellcheck="true" ${trash ? 'readonly' : ''}
          placeholder="${trash ? '' : 'Add a note: what is it good for?'}"></textarea></div>
      </div></div>`;

    const title = $('#title-input');
    const note = $('#content-input');
    note.value = p.content;
    renderTags(p);
    renderText(p);
    refreshLinkDetail(p);
    if (trash) return;

    title.addEventListener('input', () => {
      p.title = title.value;
      dock.typing();
      touch(p);
      renderList();
    });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        note.focus();
      }
    });
    note.addEventListener('input', () => {
      p.content = note.value;
      dock.typing();
      touch(p);
      renderList();
      renderText(p);
    });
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
    desc.textContent = p.description || (state.reading.has(p.id) ? 'Reading page details…' : '');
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
            : `<span class="chip">#${esc(t)}<button data-action="remove-tag" data-tag="${esc(t)}" title="Remove tag" aria-label="Remove tag ${esc(
                t
              )}">${I.plus.replace('<path', '<path transform="rotate(45 12 12)"')}</button></span>`
        )
        .join('') + (trash ? '' : `<input class="tag-input" id="tag-input" placeholder="${p.tags.length ? 'Add tag' : 'Add tags…'}" aria-label="Add tag" spellcheck="false" />`);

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
    const editor = $('.editor');
    if (!editor) return;
    const fill = state.fill && state.fill.id === p.id ? state.fill : null;
    const link = PV.isLink(p);
    editor.classList.toggle('filling', !!fill);
    $('.mirror', editor).innerHTML = (link ? esc(p.content) : previewHtml(p.content, fill ? fill.values : {}, fill && fill.vars[fill.at])) + '\u200b';
    $('#content-input').inert = !!fill;
    const stats = $('#stats');
    if (stats) {
      const n = PV.textStats(p.content);
      stats.textContent = `${plural(n.words, 'word')} · ${plural(n.chars, 'character')} · ~${plural(n.tokens, 'token')}`;
    }
  }

  function updateMeta(p) {
    const m = $('#meta');
    if (m && selected() === p) m.textContent = metaText(p);
  }

  /* ============================================================
     Actions on prompts
     ============================================================ */

  function createPrompt() {
    closeMenu();
    if (state.sheet) return;
    if (state.view === 'trash' || state.view === 'recent' || isLinkView(state.view)) state.view = 'all';
    const fields = {};
    if (state.view.startsWith('cat:')) fields.categoryId = state.view.slice(4);
    if (state.view.startsWith('tag:')) fields.tags = [state.view.slice(4)];
    if (state.view === 'favorites') fields.favorite = true;
    endSearch(false);
    const p = PV.newPrompt(fields);
    state.lib.prompts.unshift(p);
    changeSelection(p.id);
    scheduleSave();
    renderAll();
    els.list.scrollTop = 0;
    const t = $('#title-input');
    if (t) t.focus();
  }

  /**
   * Does something to one item and offers to undo it. fn() must only change the item itself.
   * Undoing also brings back the view and selection you had.
   */
  function undoable(p, text, fn, icon) {
    const { categoryId, favorite, deletedAt, linkType, typeLocked, updatedAt } = p;
    const was = { categoryId, favorite, deletedAt, updatedAt, ...(PV.isLink(p) ? { linkType, typeLocked } : {}) };
    const view = state.view;
    const id = state.selectedId;
    fn();
    scheduleSave();
    ensureSelection();
    renderAll();
    hud(text, icon, () => {
      if (!state.lib.prompts.includes(p)) return; // an import replaced it
      Object.assign(p, was);
      if (!view.startsWith('cat:') || findCategory(view.slice(4))) state.view = view;
      changeSelection(findPrompt(id) ? id : p.id);
      scheduleSave();
      ensureSelection();
      renderAll();
      showSelected();
    });
  }

  function duplicatePrompt(p) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    const now = Date.now();
    const copy = PV.newPrompt(
      {
        title: p.title.trim() ? `${p.title} copy` : '',
        content: p.content,
        categoryId: p.categoryId,
        tags: p.tags.slice(),
        favorite: p.favorite
      },
      now
    );
    if (PV.isEmptyPrompt(copy)) return;
    const i = state.lib.prompts.indexOf(p);
    state.lib.prompts.splice(i + 1, 0, copy);
    changeSelection(copy.id);
    scheduleSave();
    ensureSelection();
    renderAll();
    hud('Duplicated');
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
    undoable(p, `Deleted “${short(PV.displayTitle(p))}”`, () => {
      p.deletedAt = Date.now();
      changeSelection(nextId);
    }, 'trash');
  }

  function restorePrompt(p) {
    if (!p || !p.deletedAt) return;
    const nextId = state.view === 'trash' ? neighbourAfterRemoving(p) : p.id;
    undoable(p, 'Restored', () => {
      p.deletedAt = null;
      changeSelection(nextId);
    });
  }

  async function deleteForever(p) {
    if (!p) return;
    const ok = await confirmSheet({
      title: `Delete “${PV.displayTitle(p)}” for good?`,
      message: 'You can’t undo this.',
      confirm: 'Delete',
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
      title: `Delete ${plural(n, 'item')} for good?`,
      message: 'Everything in Recently Deleted will be removed. You can’t undo this.',
      confirm: 'Empty',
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
    undoable(p, p.favorite ? 'Removed from Favorites' : 'Added to Favorites', () => (p.favorite = !p.favorite), 'star');
    const star = $('[data-action="toggle-fav"]');
    if (star && p.favorite && !calm.matches)
      star.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1.25)', offset: 0.45 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  }

  function setCategory(p, categoryId) {
    if (!p) return;
    if (p.categoryId === categoryId) return;
    const cat = findCategory(categoryId);
    undoable(p, cat ? `Moved to ${short(cat.name)}` : 'Moved to Uncategorized', () => {
      p.categoryId = categoryId;
      p.updatedAt = Date.now();
    });
  }

  function removeTagFromPrompt(p, tag) {
    const before = p.tags.length;
    p.tags = p.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
    if (p.tags.length === before) return;
    touch(p);
    renderTags(p);
    renderNav();
    if (state.view.startsWith('tag:') && ensureSelection()) renderDetail();
    renderList();
  }

  /* ---------- copying ---------- */

  async function copyPrompt(p, raw) {
    if (!p || p.deletedAt) return;
    if (state.fill && state.fill.id === p.id && !raw) {
      state.fill.finish(state.fill.values);
      return;
    }
    if (PV.isLink(p)) {
      await finishCopy(p, p.url);
      return;
    }
    if (!p.content.trim()) {
      hud('This prompt is empty', 'warn');
      return;
    }
    const vars = PV.extractVariables(p.content);
    if (vars.length && !raw) {
      const values = await fillBlanks(p, vars);
      if (!values) return;
      state.varValues.set(p.id, values);
      await finishCopy(p, PV.fillVariables(p.content, values));
    } else {
      await finishCopy(p, p.content);
    }
  }

  /** Saves the prompt as a .md file. Blanks are filled in first, like copying, unless raw. */
  async function exportMarkdown(p, raw) {
    if (!p || p.deletedAt || PV.isLink(p)) return;
    if (!p.title.trim() && !p.content.trim()) {
      hud('This prompt is empty', 'warn');
      return;
    }
    let text = p.content;
    const vars = PV.extractVariables(p.content);
    if (vars.length && !raw) {
      const values = await fillBlanks(p, vars, 'export');
      if (!values) return;
      state.varValues.set(p.id, values);
      text = PV.fillVariables(p.content, values);
    }
    let res;
    try {
      res = await api.exportMarkdown(PV.markdownFileName(p), PV.toMarkdown(p, text));
    } catch (err) {
      console.error(err);
      res = { ok: false, error: err && err.message };
    }
    if (!res) return; // the save dialog was cancelled
    if (res.ok) hud('Saved ' + res.name);
    else await alertSheet('Couldn’t save the file', res.error || 'The Markdown file could not be written.');
  }

  async function finishCopy(p, text) {
    try {
      await api.copy(text);
    } catch (err) {
      console.error(err);
      hud('Couldn’t copy', 'warn');
      return;
    }
    markUsed(p);
    hud('Copied');
  }

  function markUsed(p) {
    p.useCount += 1;
    p.lastUsedAt = Date.now();
    scheduleSave();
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
      hud('Opened in Your Browser', 'open');
    } else hud('Couldn’t open this link', 'warn');
  }

  /** Saves a link right away and fills in its details afterwards. `url` must be normalized. */
  function addLink(url) {
    closeMenu();
    endSearch(false);
    let p = PV.findLink(state.lib, url);
    const isNew = !p;
    if (isNew) {
      p = PV.newLink(url, state.lib, state.view.startsWith('tag:') ? { tags: [state.view.slice(4)] } : {});
      state.lib.prompts.unshift(p);
    }
    const restored = !!p.deletedAt;
    p.deletedAt = null;
    if (!state.view.startsWith('tag:') || !isNew) state.view = 'links';
    changeSelection(p.id);
    scheduleSave();
    if (isNew) readLink(p); // marks the link as being read before it's drawn
    renderAll();
    showSelected();
    hud(isNew ? 'Link Saved' : restored ? 'Restored' : 'You already saved this link');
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
    } else if (manual) hud('Couldn’t read this page', 'warn');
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

  /** Asks for an address. Resolves to a normalized address or null. */
  async function linkSheet(existing) {
    const res = await openSheet({
      html: `<h2>${existing ? 'Change Address' : 'Add Link'}</h2>
        <p>${existing ? 'Your title, note and tags stay as they are.' : 'A website, a tool or a repository. It’s sorted for you.'}</p>
        <label class="field"><span>Web address</span><input class="text-field" id="link-address" placeholder="https://…" spellcheck="false" autocomplete="off" /></label>
        <div class="link-guess" id="link-guess" role="status"></div>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: existing ? 'Save' : 'Add Link', value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#link-address', sheet);
        const guess = $('#link-guess', sheet);
        input.addEventListener('input', () => {
          const url = Links.normalizeUrl(input.value);
          const t = url && PV.linkType(Links.classifyLink({ url }, state.lib.prompts));
          guess.innerHTML = t && t.id !== 'other' ? `<span class="dot c-${t.color}"></span>${esc(t.name)}` : '';
        });
        if (existing) input.value = existing.url;
        input.focus();
        input.select();
        return () => Links.normalizeUrl(input.value);
      },
      validate(value, data, sheet) {
        if (value !== 'ok' || data) return true;
        $('#link-guess', sheet).innerHTML = '<span class="warn">That doesn’t look like a web address.</span>';
        $('#link-address', sheet).focus();
        return false;
      }
    });
    return res && res.value === 'ok' ? res.data : null;
  }

  async function addLinkFlow() {
    if (state.sheet) return;
    const url = await linkSheet();
    if (url) addLink(url);
  }

  async function changeAddress(p) {
    const url = await linkSheet(p);
    if (!url || url === p.url) return;
    p.url = url;
    p.icon = '';
    p.description = '';
    if (!p.typeLocked) p.linkType = Links.classifyLink({ url }, state.lib.prompts);
    touch(p);
    readLink(p);
    ensureSelection();
    renderAll();
  }

  function setLinkType(p, type) {
    undoable(p, `Moved to ${PV.linkType(type).name}`, () => {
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

  function linkMenuItems(p, pickerAnchor) {
    return [
      { label: 'Open in Browser', icon: I.openOut, hint: 'Ctrl+O', action: () => openLink(p) },
      { label: 'Copy Link', icon: I.copy, hint: 'Ctrl+Enter', action: () => copyPrompt(p) },
      { sep: true },
      { label: p.favorite ? 'Remove from Favorites' : 'Add to Favorites', icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      { label: 'Change Type…', icon: I.folder, action: (pos) => openMenu(linkTypeMenuItems(p), pickerAnchor || pos) },
      addTagItem(p),
      { label: 'Change Address…', icon: I.pencil, action: () => changeAddress(p) },
      settings().linkPreviews
        ? {
            label: 'Refresh Details',
            icon: I.refresh,
            action: () => {
              readLink(p, true);
              renderList();
              refreshLinkDetail(p);
            }
          }
        : null,
      { sep: true },
      { label: 'Delete', icon: I.trash, hint: 'Del', danger: true, action: () => trashPrompt(p) }
    ];
  }

  function previewHtml(content, values, now) {
    const re = /\{\{\s*([^{}\n]+?)\s*\}\}/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      out += esc(content.slice(last, m.index));
      const name = m[1].trim();
      const v = values[name];
      out += `<mark class="${v ? 'filled' : ''}${name === now ? ' now' : ''}">${esc(v || m[0])}</mark>`;
      last = m.index + m[0].length;
    }
    return out + esc(content.slice(last));
  }

  function autosize(t) {
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 142) + 'px';
  }

  /**
   * Fills in the blanks one at a time in the dock, with the text itself as the preview.
   * verb: 'copy' or 'export'. Resolves to the values, or null when cancelled.
   */
  function fillBlanks(p, vars, verb = 'copy') {
    if (state.fill) state.fill.finish(null);
    if (state.selectedId !== p.id) select(p.id);
    return new Promise((resolve) => {
      const pane = dock.pane('fill');
      const saved = state.varValues.get(p.id) || {};
      const values = Object.fromEntries(vars.map((v) => [v, saved[v] || '']));
      const fill = { id: p.id, vars, values, at: 0 };

      fill.finish = (result) => {
        if (state.fill !== fill) return;
        state.fill = null;
        dock.rest = state.searching ? 'search' : 'places';
        dock.settle();
        if (!state.searching) els.list.focus({ preventScroll: true });
        if (selected() === p) renderText(p);
        resolve(result);
      };
      fill.go = (step) => {
        if (fill.at + step >= vars.length) {
          fill.finish(values);
          return;
        }
        fill.at = Math.max(0, fill.at + step);
        ask();
      };

      function ask() {
        const name = vars[fill.at];
        const last = fill.at === vars.length - 1;
        pane.innerHTML = `<button class="dock-btn round" data-action="${fill.at ? 'fill-back' : 'fill-cancel'}" title="${fill.at ? 'Back (Shift+Tab)' : 'Cancel (Esc)'}" aria-label="${
          fill.at ? 'Back' : 'Cancel'
        }">${fill.at ? I.back : I.close}</button>
          <label class="dock-field"><em title="${esc(name)}">${esc(name)}</em><textarea id="fill-value" rows="1" placeholder="Leave empty to keep the blank" spellcheck="true"></textarea>${
            vars.length > 1 ? `<small>${fill.at + 1} of ${vars.length}</small>` : ''
          }</label>
          <button class="dock-main" data-action="fill-next" title="Enter">${last ? (verb === 'export' ? I.exportDoc + '<span>Export</span>' : I.copy + '<span>Copy</span>') : '<span>Next</span>'}</button>`;
        const field = $('#fill-value');
        field.value = values[name];
        autosize(field);
        dock.setMode('fill');
        renderText(p);
        field.focus();
        field.select();
        const mark = $('.mirror .now');
        if (mark) mark.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
        field.addEventListener('input', () => {
          values[name] = field.value;
          autosize(field);
          dock.fit();
          renderText(p);
        });
        field.addEventListener('keydown', (e) => {
          const back = e.key === 'Tab' && e.shiftKey;
          if ((e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) || (e.key === 'Tab' && !e.shiftKey && !last)) fill.go(1);
          else if (back && fill.at) fill.go(-1);
          else if (e.key === 'Escape') fill.finish(null);
          else return;
          e.preventDefault();
          e.stopPropagation();
        });
      }

      state.fill = fill;
      dock.rest = 'fill';
      ask();
    });
  }

  /* ============================================================
     Categories & tags
     ============================================================ */

  function categorySheet(existing) {
    const color = existing ? existing.color : PV.COLORS[state.lib.categories.length % PV.COLORS.length];
    const html = `
      <h2>${existing ? 'Edit Category' : 'New Category'}</h2>
      <label class="field"><span>Name</span><input class="text-field" id="cat-name" maxlength="60" placeholder="e.g. Coding, Marketing, Skills" spellcheck="false" /></label>
      <div class="field"><span>Color</span><div class="color-row" id="cat-colors">${PV.COLORS.map(
        (c) => `<button class="color-btn c-${c}${c === color ? ' selected' : ''}" data-color="${c}" title="${c}" aria-label="${c}"></button>`
      ).join('')}</div></div>
      <p class="field-error" id="cat-error" hidden></p>`;
    return openSheet({
      html,
      actions: [
        { label: 'Cancel', value: null },
        { label: existing ? 'Save' : 'Create', value: 'ok', primary: true }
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
        if (!data.name) msg = 'Give the category a name.';
        else if (state.lib.categories.some((c) => c !== existing && c.name.toLowerCase() === data.name.toLowerCase()))
          msg = 'You already have a category with that name.';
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
      title: `Delete the “${cat.name}” category?`,
      message: n
        ? `${plural(n, 'prompt')} in it won’t be deleted. ${n === 1 ? 'It moves' : 'They move'} to Uncategorized.`
        : 'There are no prompts in it.',
      confirm: 'Delete Category',
      danger: true
    });
    if (!ok) return;
    state.lib.prompts.forEach((p) => {
      if (p.categoryId === cat.id) p.categoryId = null;
    });
    state.lib.categories = state.lib.categories.filter((c) => c !== cat);
    if (state.view === `cat:${cat.id}`) state.view = 'all';
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function renameTagFlow(tag) {
    const res = await openSheet({
      html: `<h2>Rename Tag</h2><p>Renames #${esc(tag)} everywhere it’s used.</p>
        <label class="field"><span>New name</span><input class="text-field" id="tag-name" maxlength="40" spellcheck="false" /></label>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Rename', value: 'ok', primary: true }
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
      title: `Remove the tag #${tag}?`,
      message: `It will be taken off ${plural(n, 'item')}. Nothing else about them changes.`,
      confirm: 'Remove Tag',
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
      { label: 'No Category', checked: !p.categoryId, action: () => setCategory(p, null) },
      state.lib.categories.length ? { sep: true } : null,
      ...state.lib.categories.map((c) => ({
        label: c.name,
        dot: c.color,
        checked: p.categoryId === c.id,
        action: () => setCategory(p, c.id)
      })),
      { sep: true },
      { label: 'New Category…', action: () => newCategory(p) }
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
    return { label: 'Add Tag…', icon: I.tag, action: (pos) => openMenu(tags.map((t) => ({ label: '#' + t.name, action: () => add(t.name) })), pos) };
  }

  function categoryEditItems(cat) {
    return [
      { label: 'Edit Category…', icon: I.pencil, action: () => editCategory(cat) },
      { heading: 'Color' },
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
      { label: 'Delete Category…', icon: I.trash, danger: true, action: () => deleteCategory(cat) }
    ];
  }

  /** The ⋯ menu above the list: everything that isn't needed all the time. */
  function libraryMenu(anchor) {
    const tags = PV.allTags(state.lib);
    const trash = PV.countViews(state.lib).trash;
    const cat = state.view.startsWith('cat:') ? findCategory(state.view.slice(4)) : null;
    const tag = state.view.startsWith('tag:') ? state.view.slice(4) : null;
    openMenu(
      [
        tags.length
          ? {
              label: 'Tags…',
              icon: I.tag,
              action: (pos) =>
                openMenu(
                  tags.map((t) => ({ label: '#' + t.name, hint: t.count.toLocaleString(), checked: state.view === `tag:${t.name}`, action: () => goTo(`tag:${t.name}`) })),
                  pos
                )
            }
          : null,
        { label: 'Recently Deleted', icon: I.trash, hint: trash ? trash.toLocaleString() : '', action: () => goTo('trash') },
        { sep: true },
        cat ? { label: `Edit “${short(cat.name)}”…`, icon: I.pencil, action: (pos) => openMenu(categoryEditItems(cat), pos) } : null,
        tag ? { label: 'Rename Tag…', icon: I.pencil, action: () => renameTagFlow(tag) } : null,
        tag ? { label: 'Remove Tag…', icon: I.trash, danger: true, action: () => deleteTagFlow(tag) } : null,
        { label: 'New Category…', icon: I.folder, action: () => newCategory(null) },
        { sep: true },
        { label: 'Settings…', icon: I.sliders, hint: 'Ctrl+,', action: openSettings }
      ],
      anchor
    );
  }

  function promptMenuItems(p) {
    if (p.deletedAt) {
      return [
        { label: 'Restore', icon: I.restore, action: () => restorePrompt(p) },
        { sep: true },
        { label: 'Delete Permanently…', danger: true, action: () => deleteForever(p) }
      ];
    }
    if (PV.isLink(p)) return linkMenuItems(p);
    return [
      { label: 'Copy Prompt', icon: I.copy, hint: 'Ctrl+Enter', action: () => copyPrompt(p) },
      PV.extractVariables(p.content).length ? { label: 'Copy Without Filling Blanks', action: () => copyPrompt(p, true) } : null,
      { label: 'Export as Markdown…', icon: I.exportDoc, hint: 'Ctrl+E', action: () => exportMarkdown(p) },
      PV.extractVariables(p.content).length ? { label: 'Export Without Filling Blanks…', action: () => exportMarkdown(p, true) } : null,
      { sep: true },
      { label: p.favorite ? 'Remove from Favorites' : 'Add to Favorites', icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      { label: 'Move to Category…', icon: I.folder, action: (pos) => openMenu(categoryMenuItems(p), pos) },
      addTagItem(p),
      { label: 'Duplicate', icon: I.duplicate, hint: 'Ctrl+D', action: () => duplicatePrompt(p) },
      { sep: true },
      { label: 'Delete', icon: I.trash, hint: 'Del', danger: true, action: () => trashPrompt(p) }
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

    items.filter(Boolean).forEach((it) => {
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
      const lead = it.checked ? I.check : it.dot ? `<span class="dot c-${it.dot}"></span>` : it.icon || '';
      b.innerHTML = `<span class="check">${lead}</span><span class="label">${esc(it.label)}</span>${
        it.hint ? `<span class="hint">${esc(it.hint)}</span>` : ''
      }`;
      b.addEventListener('click', () => {
        closeMenu();
        it.action(pos);
      });
      b.addEventListener('mousemove', () => focusMenuItem(actions.indexOf(b)));
      actions.push(b);
      m.append(b);
    });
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
    state.menu = { el: m, anchor: anchorEl, actions, focus: -1 };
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
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (menu.focus >= 0) menu.actions[menu.focus].click();
    }
  }

  function sortMenu(anchor) {
    openMenu(
      [
        { heading: 'Sort By' },
        ...Object.keys(SORT_LABELS).map((k) => ({
          label: SORT_LABELS[k],
          checked: settings().sort === k,
          action: () => {
            settings().sort = k;
            scheduleSave();
            renderList();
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

      const finish = (result) => {
        if (done) return;
        done = true;
        state.sheet = null;
        scrim.classList.add('closing');
        setTimeout(() => scrim.remove(), 180);
        if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') prevFocus.focus();
        resolve(result);
      };

      const submit = (value) => {
        const data = reader ? reader() : undefined;
        if (validate && !validate(value, data, sheet)) return;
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
        } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
          e.preventDefault();
          const primary = actions.find((a) => a.primary);
          if (primary) submit(primary.value);
        }
      });

      state.sheet = { finish };
      if (onMount) reader = onMount(sheet, submit) || null;
      if (!sheet.contains(document.activeElement)) {
        const primary = $('.btn-primary', sheet) || $('.btn', sheet);
        if (primary) primary.focus();
      }
    });
  }

  function confirmSheet({ title, message, confirm, danger }) {
    return openSheet({
      html: `<div class="alert-icon">${danger ? I.trash : I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: confirm || 'OK', value: 'ok', primary: !danger, danger: !!danger }
      ]
    }).then((r) => !!(r && r.value === 'ok'));
  }

  function alertSheet(title, message) {
    return openSheet({
      html: `<div class="alert-icon">${I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [{ label: 'OK', value: 'ok', primary: true }]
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
  function applyTheme(smooth) {
    const root = document.documentElement;
    clearTimeout(themeTimer);
    root.classList.toggle('theming', !!smooth);
    themeTimer = setTimeout(() => root.classList.remove('theming'), 600);
    const { palette, custom } = settings();
    const looks = [[':root', palette], ...Theme.PALETTES.map((t) => t.id).concat('custom').map((id) => [`[data-palette="${id}"] .theme-art`, id])];
    const rules = (dark) =>
      looks
        .map(([selector, id]) => {
          const colors = Object.entries(Theme.colors({ palette: id, custom }, dark));
          return `${selector} { ${colors.map(([name, value]) => `--${name}: ${value}`).join('; ')} }`;
        })
        .join('\n');
    themeSheet.replaceSync(`${rules(false)}\n@media (prefers-color-scheme: dark) {\n${rules(true)}\n}`);
  }

  const SWITCHES = ['closeToTray', 'launchAtLogin', 'linkPreviews', 'intro', 'introSound'];

  function openSettings() {
    if (state.sheet) return;
    let body;
    const toggle = (key, label, hint) => `<div class="settings-row"><div class="lbl">${label}<small>${hint}</small></div>
      <button class="switch" data-set="${key}" role="switch" aria-label="${label}"></button></div>`;
    const colorRow = (key, label, hint) => `<div class="settings-row"><div class="lbl">${label}<small>${hint}</small></div>
      <div class="swatches" data-color-for="${key}">${Theme.SWATCHES.map((c) => `<button class="color-btn" data-hex="${c}" style="--dot: ${c}" title="${c}" aria-label="${c}"></button>`).join('')}
        <label class="any-color" title="Any color"><input type="color" aria-label="${label}: any color" /></label></div></div>`;
    const cards = Theme.PALETTES.concat({ id: 'custom', name: 'Custom' });

    const render = () => {
      body.innerHTML = `
        <h2>Settings</h2>
        <div class="settings-group"><h3>Theme</h3>
          <div class="themes" role="radiogroup" aria-label="Theme">${cards
            .map(
              (t) => `<button class="theme-card" data-palette="${t.id}" role="radio"><span class="theme-art"><i></i><b></b><u></u></span><span>${t.name}</span></button>`
            )
            .join('')}</div>
          <div class="settings-card">
          <div class="custom-theme"><div>
            ${colorRow('accent', 'Main color', 'Buttons, highlights and links.')}
            ${colorRow('tint', 'Background color', 'Mixed softly into the windows and the dock.')}
            <div class="settings-row"><div class="lbl">Background strength</div><input type="range" min="0" max="100" aria-label="Background strength" /></div>
          </div></div>
          <div class="settings-row"><div class="lbl">Appearance</div>
            <div class="segmented" role="radiogroup" aria-label="Appearance">${['system', 'light', 'dark']
              .map((t) => `<button data-set-theme="${t}" role="radio">${t[0].toUpperCase() + t.slice(1)}</button>`)
              .join('')}</div></div>
        </div></div>
        <div class="settings-group"><h3>General</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Quick open shortcut<small id="hotkey-hint"></small></div>
            <button class="select-btn" data-set="hotkey"></button></div>
          ${toggle('closeToTray', 'Keep running in the tray', 'Closing the window keeps Prompt Vault ready in the system tray.')}
          ${state.info.portable ? '' : toggle('launchAtLogin', 'Open at login', 'Starts quietly in the tray when you sign in to Windows.')}
        </div></div>
        <div class="settings-group"><h3>Links and Opening</h3><div class="settings-card">
          ${toggle('linkPreviews', 'Read page details', 'Visits a link once when you save it, for its title, description and icon. When off, Prompt Vault never goes online.')}
          ${toggle('intro', 'Opening animation', 'Plays when Prompt Vault starts. Click or press any key to skip it.')}
          ${toggle('introSound', 'Opening sound', 'Plays along with the opening animation.')}
        </div></div>
        <div class="settings-group"><h3>Your Library</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Back up or move your prompts<small>Saves everything to a .json file you can import later.</small></div>
            <button class="btn" data-set="export">Export…</button></div>
          <div class="settings-row"><div class="lbl">Import prompts<small>Adds prompts from a Prompt Vault export. Nothing is overwritten unless the import is newer.</small></div>
            <button class="btn" data-set="import">Import…</button></div>
          <div class="settings-row"><div class="lbl">Data folder<small>Your library is saved automatically, with a backup copy.</small></div>
            <button class="btn" data-set="folder">Show</button></div>
        </div></div>
        <div class="about">Prompt Vault ${esc(state.info.version || '')}</div>`;
      sync();
    };

    /** Shows the current settings without redrawing, so that the controls can move. */
    const sync = () => {
      const s = settings();
      const mark = (b, on) => {
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      };
      $$('[data-set-theme]', body).forEach((b) => mark(b, s.theme === b.dataset.setTheme));
      $$('[data-palette]', body).forEach((b) => {
        mark(b, s.palette === b.dataset.palette);
      });
      SWITCHES.forEach((k) => {
        const b = $(`[data-set="${k}"]`, body);
        if (b) mark(b, s[k]);
      });
      const custom = $('.custom-theme', body);
      custom.classList.toggle('open', s.palette === 'custom');
      custom.inert = s.palette !== 'custom';
      $$('[data-color-for]', body).forEach((row) => {
        const value = s.custom[row.dataset.colorFor];
        $$('[data-hex]', row).forEach((b) => b.classList.toggle('selected', b.dataset.hex === value));
        const any = $('.any-color', row);
        any.classList.toggle('selected', !Theme.SWATCHES.includes(value));
        $('input', any).value = value;
      });
      $('input[type=range]', body).value = s.custom.strength;
      const hk = HOTKEYS.find((h) => h.value === s.hotkey) || { label: s.hotkey || 'Off' };
      $('[data-set=hotkey]', body).innerHTML = esc(hk.label) + I.chevronDown;
      $('#hotkey-hint', body).innerHTML = state.hotkeyOk
        ? 'Opens Prompt Vault from anywhere in Windows.'
        : '<span class="warn">Another app is using this shortcut. Pick a different one.</span>';
    };

    const paint = (change, smooth) => {
      Object.assign(settings(), change);
      scheduleSave();
      applyTheme(smooth);
      sync();
    };
    const setCustom = (change, smooth) => paint({ custom: Theme.normalizeCustom({ ...settings().custom, ...change }) }, smooth);

    const apply = async () => {
      scheduleSave();
      try {
        const r = await api.applySettings(settings());
        state.hotkeyOk = !r || r.hotkeyOk !== false;
      } catch (err) {
        console.error(err);
      }
      sync();
    };

    openSheet({
      html: '<div id="settings-body"></div>',
      actions: [{ label: 'Done', value: 'done', primary: true }],
      onMount(sheet) {
        body = $('#settings-body', sheet);
        render();
        body.addEventListener('input', (e) => {
          if (e.target.type === 'range') setCustom({ strength: e.target.value });
          else if (e.target.type === 'color') setCustom({ [e.target.closest('[data-color-for]').dataset.colorFor]: e.target.value });
        });
        body.addEventListener('click', async (e) => {
          const card = e.target.closest('[data-palette]');
          if (card) {
            paint({ palette: card.dataset.palette }, true);
            return;
          }
          const swatch = e.target.closest('[data-hex]');
          if (swatch) {
            setCustom({ [swatch.closest('[data-color-for]').dataset.colorFor]: swatch.dataset.hex }, true);
            return;
          }
          const t = e.target.closest('[data-set-theme]');
          if (t) {
            settings().theme = t.dataset.setTheme;
            applyTheme(true); // fades while Windows switches
            await apply();
            return;
          }
          const b = e.target.closest('[data-set]');
          if (!b) return;
          const key = b.dataset.set;
          if (SWITCHES.includes(key)) {
            settings()[key] = !settings()[key];
            if (key === 'introSound') window.PVSound[settings()[key] ? 'open' : 'close'](); // hear what you get
            await apply();
          } else if (key === 'hotkey') {
            openMenu(
              HOTKEYS.map((h) => ({
                label: h.label,
                checked: settings().hotkey === h.value,
                action: async () => {
                  settings().hotkey = h.value;
                  await apply();
                }
              })),
              b
            );
            // Menus sit above sheets.
            if (state.menu) state.menu.el.style.zIndex = 70;
          } else if (key === 'export') {
            await flush();
            const ok = await api.exportFile(state.lib);
            if (ok) hud('Library Exported');
          } else if (key === 'import') {
            await importFlow();
          } else if (key === 'folder') {
            await api.openDataFolder();
          }
        });
      }
    });
  }

  async function importFlow() {
    const res = await api.importFile();
    if (!res) return;
    if (!res.ok) {
      state.sheet && state.sheet.finish(null);
      await alertSheet('Couldn’t import that file', res.error || 'The file could not be read.');
      return;
    }
    const raw = res.data;
    const looksValid = Array.isArray(raw) || (raw && typeof raw === 'object' && Array.isArray(raw.prompts));
    if (!looksValid) {
      state.sheet && state.sheet.finish(null);
      await alertSheet('Couldn’t import that file', 'It doesn’t look like a Prompt Vault library.');
      return;
    }
    const { lib, added, updated, categoriesAdded } = PV.mergeLibraries(state.lib, raw);
    state.lib = lib;
    scheduleSave();
    ensureSelection();
    renderAll();
    const parts = [];
    if (added) parts.push(`${plural(added, 'item')} added`);
    if (updated) parts.push(`${updated} updated`);
    if (categoriesAdded) parts.push(`${plural(categoriesAdded, 'category', 'categories')} added`);
    hud(parts.length ? parts.join(', ') : 'Nothing new to import');
  }

  /* ============================================================
     HUD
     ============================================================ */

  const short = (text) => (text.length > 32 ? text.slice(0, 31).trimEnd() + '…' : text);

  let hudTimer = null;
  /** Says what happened, in the dock. While a sheet covers the dock it floats above it instead. */
  function hud(text, kind, undo) {
    const icon = { warn: I.warning, trash: I.trash, star: I.star, open: I.openOut }[kind];
    if (!state.sheet) {
      dock.note(text, { icon, warn: kind === 'warn', undo });
      return;
    }
    $$('.hud', els.overlay).forEach((h) => h.remove());
    clearTimeout(hudTimer);
    const h = document.createElement('div');
    h.className = 'hud' + (kind === 'warn' ? ' warn' : '');
    h.setAttribute('role', 'status');
    h.innerHTML = `${icon || I.checkBig}<span>${esc(text)}</span>`;
    els.overlay.append(h);
    hudTimer = setTimeout(() => {
      h.classList.add('out');
      setTimeout(() => h.remove(), 260);
    }, 1400);
  }

  /* ============================================================
     Events
     ============================================================ */

  function focusSearch() {
    if (state.sheet) return;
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
    dock.rest = 'places';
    if (dock.mode === 'search') dock.setMode('places');
    if (draw === false) return;
    if (p && found && !visible().includes(p)) state.view = p.deletedAt ? 'trash' : PV.isLink(p) ? 'links' : 'all';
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
    else if (target === 'restore') restorePrompt(p);
    else if (target === 'favorites') toggleFavorite(p);
    else {
      const type = target.startsWith('link:') ? target.slice(5) : null;
      const categoryId = target.startsWith('cat:') ? target.slice(4) : null;
      if (!p.deletedAt && (type ? p.linkType === type : p.categoryId === categoryId)) {
        hud(`Already in ${short(viewTitle(target))}`);
        return;
      }
      undoable(p, `Moved to ${short(viewTitle(target))}`, () => {
        p.deletedAt = null;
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
      : state.lib.categories.map((c) => target(`cat:${c.id}`, dot(c.color), c.name)).concat(target('uncategorized', dot('gray'), 'None'));
    const first = p.deletedAt
      ? target('restore', I.restore, 'Restore')
      : target('favorites', p.favorite ? I.star : I.starFill, p.favorite ? 'Unfavorite' : 'Favorite');
    return `${first}<i class="dock-sep"></i><div class="drop-strip">${places.join('')}</div>${p.deletedAt ? '' : `<i class="dock-sep"></i>${target('trash', I.trash, 'Delete')}`}`;
  }

  const ACTIONS = {
    new: () => createPrompt(),
    'new-category': () => newCategory(null),
    library: (el) => libraryMenu(el),
    search: () => focusSearch(),
    'close-search': () => endSearch(),
    undo: () => dock.runUndo(),
    'fill-next': () => state.fill && state.fill.go(1),
    'fill-back': () => state.fill && state.fill.go(-1),
    'fill-cancel': () => state.fill && state.fill.finish(null),
    'dock-new': (el) =>
      openMenu(
        [
          { label: 'New Prompt', icon: I.compose, hint: 'Ctrl+N', action: createPrompt },
          { label: 'Add Link…', icon: I.link, hint: 'Ctrl+L', action: addLinkFlow }
        ],
        el
      ),
    main: () => {
      const p = selected();
      if (!p) return;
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
      openMenu(
        [
          PV.extractVariables(p.content).length ? { label: 'Copy Without Filling Blanks', icon: I.copy, action: () => copyPrompt(p, true) } : null,
          { label: 'Export as Markdown…', icon: I.exportDoc, hint: 'Ctrl+E', action: () => exportMarkdown(p) },
          PV.extractVariables(p.content).length ? { label: 'Export Without Filling Blanks…', action: () => exportMarkdown(p, true) } : null,
          { sep: true },
          { label: 'Duplicate', icon: I.duplicate, hint: 'Ctrl+D', action: () => duplicatePrompt(p) },
          { label: 'Move to Category…', icon: I.folder, action: () => openMenu(categoryMenuItems(p), $('[data-action="pick-category"]') || el) },
          { sep: true },
          { label: 'Delete', icon: I.trash, hint: 'Del', danger: true, action: () => trashPrompt(p) }
        ],
        el
      );
    },
    restore: () => restorePrompt(selected()),
    'delete-forever': () => deleteForever(selected()),
    'empty-trash': () => emptyTrash(),
    'remove-tag': (el) => {
      const p = selected();
      if (p) removeTagFromPrompt(p, el.dataset.tag);
    }
  };

  function bindEvents() {
    // window controls
    $$('[data-win]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.win;
        if (a === 'close') api.window.close();
        else if (a === 'minimize') api.window.minimize();
        else api.window.toggleMaximize();
      })
    );

    const label = (sel, icon, text) => ($(sel).innerHTML = icon + (text ? `<span>${text}</span>` : ''));
    label('[data-place=all]', I.list, 'Prompts');
    label('[data-place=links]', I.link, 'Links');
    label('[data-place=favorites]', I.star, 'Favorites');
    label('[data-place=recent]', I.clock, 'Recent');
    label('[data-action=dock-new]', I.plus, 'New');
    label('[data-action=search]', I.search, 'Search');
    label('.search-icon', I.search);
    label('[data-action=close-search]', I.close);
    els.sortBtn.innerHTML = I.sort;
    els.libraryBtn.innerHTML = I.ellipsis;

    els.search.addEventListener('input', onSearchInput);
    els.sortBtn.addEventListener('click', () => sortMenu(els.sortBtn));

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
      const p = findPrompt(row.dataset.id);
      select(p.id);
      if (e.pointerType === 'touch') return; // touch scrolls
      dock.grab(e, row, {
        targets: () => dropTargetsHtml(p),
        accepts: (target) => canDrop(target, p),
        onDrop: (target) => applyDrop(target, p)
      });
    });
    els.list.addEventListener('scroll', () => {
      if (els.list.scrollTop + els.list.clientHeight < els.list.scrollHeight - 1200 || rows.size < drawn) return;
      drawn += PAGE;
      renderList(true);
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
      const row = e.target.closest('.row');
      if (row) {
        select(row.dataset.id);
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
            { label: 'New Prompt', icon: I.compose, hint: 'Ctrl+N', action: createPrompt },
            { label: 'Add Link…', icon: I.link, hint: 'Ctrl+L', action: addLinkFlow },
            { label: 'New Category…', icon: I.folder, action: () => newCategory(null) }
          ],
          pos
        );
      }
    });

    // close menus
    document.addEventListener(
      'mousedown',
      (e) => {
        if (state.menu && !state.menu.el.contains(e.target)) closeMenu();
      },
      true
    );
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);

    // pasting a web address anywhere outside a text field saves it as a link
    document.addEventListener('paste', (e) => {
      if (state.sheet || state.menu || isEditable(e.target) || isEditable(document.activeElement)) return;
      const url = Links.pastedUrl(e.clipboardData ? e.clipboardData.getData('text/plain') : '');
      if (!url) return;
      e.preventDefault();
      addLink(url);
    });

    // keyboard
    document.addEventListener('keydown', onKeyDown);

    // events from the main process
    // The app is about to quit and waits for this page to save.
    api.on('flush', async () => {
      await flush();
      api.flushed();
    });
    api.on('focus-search', () => {
      Intro.dismiss();
      if (state.sheet) return;
      focusSearch();
    });
    api.on('new-prompt', () => {
      Intro.dismiss();
      createPrompt();
    });
    api.on('window-focus', (focused) => {
      document.documentElement.classList.toggle('inactive', !focused);
      if (focused) renderList(); // refresh relative dates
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
      else if (k === 'o' && !e.shiftKey) openLink(selected());
      else if (k === 'f' || k === 'k') focusSearch();
      else if (['1', '2', '3', '4'].includes(k) && !e.shiftKey) goTo(['all', 'links', 'favorites', 'recent'][k - 1]);
      else if (k === 'z' && !e.shiftKey && !editable) handled = dock.runUndo();
      else if (k === 'enter') copyPrompt(selected());
      else if (k === 'c' && e.shiftKey) copyPrompt(selected());
      else if (k === ',') openSettings();
      else if (k === 'd' && !e.shiftKey) duplicatePrompt(selected());
      else if (k === 'e' && !e.shiftKey) exportMarkdown(selected());
      else if ((k === 'delete' || k === 'backspace') && !editable) trashPrompt(selected());
      else handled = false;
    } else if (!e.altKey) {
      if ((k === 'arrowdown' || k === 'arrowup') && (!editable || inSearch)) moveSelection(k === 'arrowdown' ? 1 : -1);
      else if (k === 'enter' && (inSearch || (!editable && !onButton && a && a.closest && a.closest('#list')))) copyPrompt(selected());
      else if ((k === 'delete' || (k === 'backspace' && a === els.list)) && !editable) trashPrompt(selected());
      else if (k === 'escape' && state.fill) state.fill.finish(null);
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
     Browser fallback (lets the UI run in a normal browser for testing)
     ============================================================ */

  function createBrowserMock() {
    const KEY = 'prompt-vault-library';
    const save = (d) => {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    };
    return {
      info: async () => ({ version: 'browser preview', platform: 'web', portable: false }),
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
      showWindow: async () => true,
      flushed() {},
      openDataFolder: async () => {},
      window: { minimize() {}, toggleMaximize() {}, close() {} },
      on: () => () => {}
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
      // Tidy up: old deleted prompts and blank prompts left over from a previous session.
      const before = state.lib.prompts.length;
      PV.purgeTrash(state.lib, Date.now());
      state.lib.prompts = state.lib.prompts.filter((p) => p.deletedAt || !PV.isEmptyPrompt(p));
      if (!raw || state.lib.prompts.length !== before) scheduleSave();

      try {
        const r = await api.applySettings(state.lib.settings);
        state.hotkeyOk = !r || r.hotkeyOk !== false;
      } catch (err) {
        console.error(err);
      }

      applyTheme();
      bindEvents();
      ensureSelection();
      renderAll();

      const intro = settings().intro && !state.info.startHidden;
      if (!intro) Intro.dismiss();
      if (!state.info.startHidden) await api.showWindow(); // hidden until now, so nothing half-drawn is seen
      if (intro) Intro.play(settings().introSound);
    } catch (err) {
      console.error(err);
      Intro.dismiss();
      document.body.innerHTML = `<div class="detail-empty" style="height:100vh"><strong>Prompt Vault couldn’t start</strong><span>${esc(
        err && err.message
      )}</span></div>`;
      api.showWindow();
    }
  }

  init();
})();
