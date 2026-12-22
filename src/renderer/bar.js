/*
 * The quick bar: a small window that finds a prompt and copies it, from anywhere in Windows. The
 * main page keeps the library and sends a copy of it each time the bar comes up.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const I = window.ICONS;
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const api = window.PVApi || standIn();
  const MOST = 7;

  const find = $('#find');
  const list = $('#found');
  const form = $('#fill');
  const foot = $('.bar-foot');
  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  $('.bar-icon').innerHTML = I.search;
  $('[data-bar=app]').innerHTML = I.window;

  let lib = null;
  let found = [];
  let at = 0;
  let filling = null; // the prompt whose blanks are being filled in
  let wanted = (window.PV_BAR && window.PV_BAR.prompt) || null; // the prompt to start with
  let shown = false;
  let done = false; // something was copied and the bar is going away

  const send = (type, more) => api.own.post({ to: 'main', from: 'bar', type, ...more });
  const nameOf = (id) => (lib.categories.find((c) => c.id === id) || {}).name;

  function search() {
    const query = find.value.trim();
    if (query) found = PV.getVisiblePrompts(lib, { view: 'all', query, sort: 'used' }).slice(0, MOST);
    else {
      // What you'd most likely want: the latest first, then favorites.
      const used = lib.prompts.filter((p) => p.lastUsedAt && !PV.isLink(p)).sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 5);
      const more = lib.prompts.filter((p) => !used.includes(p) && !PV.isLink(p)).sort((a, b) => b.favorite - a.favorite || b.updatedAt - a.updatedAt);
      found = used.concat(more).slice(0, MOST);
    }
    at = 0;
    draw();
  }

  function draw() {
    list.innerHTML = found
      .map((p, i) => {
        const link = PV.isLink(p);
        const color = link ? PV.linkType(p.linkType).color : (lib.categories.find((c) => c.id === p.categoryId) || { color: 'gray' }).color;
        return `<div class="bar-row" role="option" id="r${i}" data-row="${i}" aria-selected="${i === at}"><span class="dot c-${color}"></span><div class="grow"><strong>${esc(PV.displayTitle(p))}</strong><span>${esc(PV.snippet(p) || (link ? p.url : ''))}</span></div><small>${esc(link ? PV.linkType(p.linkType).name : nameOf(p.categoryId) || '')}</small></div>`;
      })
      .join('');
    if (!found.length) list.innerHTML = `<p class="bar-none">${find.value.trim() ? 'Nothing found' : 'Your prompts will be here'}</p>`;
    find.setAttribute('aria-activedescendant', found.length ? `r${at}` : '');
    const p = found[at];
    hints(!p ? [] : PV.isLink(p) ? [['Enter', 'Open'], ['Ctrl Enter', 'Show in app']] : [['Enter', PV.extractBlanks(p.content).length ? 'Fill in and copy' : 'Copy'], ['Ctrl Enter', 'Show in app']]);
  }

  const hints = (keys) => (foot.innerHTML = keys.concat([['Esc', filling ? 'Back' : 'Close']]).map(([k, what]) => `<span>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}${what}</span>`).join(''));

  function move(by) {
    if (!found.length) return;
    at = (at + by + found.length) % found.length;
    draw();
  }

  /* ---------- blanks ---------- */

  function startFilling(p) {
    filling = p;
    find.disabled = true;
    list.hidden = true;
    form.hidden = false;
    form.querySelector('h2').textContent = PV.displayTitle(p);
    const box = $('#fields');
    box.textContent = '';
    PV.extractBlanks(PV.plainText(p.content)).forEach((b) => {
      const row = document.createElement('label');
      const name = document.createElement('span');
      name.textContent = name.title = b.name;
      const field = document.createElement(b.kind === 'yesno' ? 'select' : 'input');
      if (b.kind === 'yesno') ['yes', 'no'].forEach((v) => field.add(new Option(v[0].toUpperCase() + v.slice(1), v)));
      else {
        field.type = b.kind;
        if (b.kind === 'number') field.step = 'any';
        field.placeholder = b.hint;
      }
      field.className = 'text-field';
      field.name = b.name;
      row.append(name, field);
      box.append(row);
    });
    hints([['Enter', 'Copy'], ['Tab', 'Next']]);
    box.querySelector('input, select').focus();
  }

  function stopFilling() {
    filling = null;
    form.hidden = true;
    list.hidden = false;
    find.disabled = false;
    if (lib) draw();
    find.focus();
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const fields = [...form.querySelectorAll('input, select')];
    // Enter goes on to the next empty one, and copies from the last.
    const empty = fields.find((f) => !f.value && fields.indexOf(f) > fields.indexOf(document.activeElement));
    if (empty) empty.focus();
    else copy(filling, Object.fromEntries(fields.map((f) => [f.name, f.value])));
  });

  /* ---------- actions ---------- */

  async function copy(p, values) {
    const text = PV.plainText(p.content);
    await api.copy(values ? PV.fillVariables(text, values) : text);
    send('used', { id: p.id });
    leave('Copied', I.check);
  }

  function use(p, inApp) {
    if (!p || done) return;
    if (inApp) {
      api.showMain({ do: 'open', id: p.id });
      close();
    } else if (PV.isLink(p)) {
      api.openLink(p.url);
      send('used', { id: p.id });
      close();
    } else if (PV.extractBlanks(PV.plainText(p.content)).length) startFilling(p);
    else copy(p);
  }

  /** Shows for a moment that it worked, then makes room for what you were doing. */
  function leave(text, icon) {
    done = true;
    foot.innerHTML = `<b>${icon}${text}</b>`;
    $('#live').textContent = text;
    document.documentElement.classList.add('done');
    setTimeout(close, 420);
  }

  function close() {
    shown = false;
    api.bar.hide();
    setTimeout(clean, 60);
  }

  function clean() {
    if (shown) return;
    done = false;
    document.documentElement.classList.remove('done');
    find.value = '';
    stopFilling();
  }

  api.on('own', (m) => {
    if (m.to !== 'bar' || m.type !== 'library') return;
    lib = m.lib;
    themeSheet.replaceSync(window.PVTheme.css(m.look, new Date()));
    if (!filling) search();
    if (wanted) {
      const p = lib.prompts.find((x) => x.id === wanted);
      wanted = null;
      if (p) use(p);
    }
    if (shown) return;
    shown = true;
    document.documentElement.dataset.ready = 'true';
    api.bar.ready();
    if (!filling) find.focus();
  });

  // It was put away and comes up again.
  api.on('bar', (m) => {
    shown = false;
    clean();
    shown = true;
    wanted = (m && m.prompt) || null;
    send('ready');
    find.focus();
  });

  find.addEventListener('input', () => lib && search());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (filling) stopFilling();
      else close();
    } else if (filling || !lib) return;
    else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) move(1);
    else if (e.key === 'ArrowUp' || e.key === 'Tab') move(-1);
    else if (e.key === 'Enter') use(found[at], e.ctrlKey);
    else return;
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    const row = e.target.closest('.bar-row');
    if (row && (e.movementX || e.movementY) && Number(row.dataset.row) !== at) {
      at = Number(row.dataset.row);
      draw();
    }
  });
  document.addEventListener('click', (e) => {
    const row = e.target.closest('.bar-row');
    if (row) use(found[Number(row.dataset.row)], e.ctrlKey);
    else if (e.target.closest('[data-bar=app]')) {
      api.showMain();
      close();
    } else if (!e.target.closest('#bar')) close(); // the window is a bit bigger than what you see
  });
  document.addEventListener('contextmenu', (e) => e.target.tagName !== 'INPUT' && e.preventDefault());
  window.addEventListener('blur', () => {
    // Not when only the focus inside the window changes.
    setTimeout(() => shown && !document.hasFocus() && close(), 80);
  });

  /** For trying this page in an ordinary browser. */
  function standIn() {
    const channel = new BroadcastChannel('own');
    return {
      own: { post: (m) => channel.postMessage(m) },
      on: (name, f) => (name === 'own' ? channel.addEventListener('message', (e) => f(e.data)) : (window.__bar = (m) => ((window.__shown = true), f(m)))),
      copy: async (text) => (window.__lastCopied = text),
      openLink: async (url) => (window.__lastOpened = url),
      showMain: (what) => (window.__main = what || {}),
      bar: { ready: () => (window.__shown = true), hide: () => (window.__shown = false) }
    };
  }

  // Again until there's an answer: the first one can come before this page is listening.
  const ask = () => {
    if (lib) return;
    send('ready');
    setTimeout(ask, 400);
  };
  ask();
})();
