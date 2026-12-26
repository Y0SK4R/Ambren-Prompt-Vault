/*
 * A short message on top of other programs, after something was saved from there. The main page says
 * what's in it: { text, detail, color, id, undo, look }. With an id there's a button to open that one.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const STAYS = 6000;
  const root = document.getElementById('note');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const api = window.PVApi || standIn();
  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  let what = null;
  let timer = 0;

  function show(m) {
    what = m;
    themeSheet.replaceSync(window.PVTheme.css(m.look, new Date()));
    root.innerHTML =
      `<span class="note-icon c-${esc(m.color || 'gray')}">${m.undo ? I.check : I.info}</span><div class="grow"><strong>${esc(m.text)}</strong><small>${esc(m.detail)}</small></div>` +
      (m.undo ? `<button class="btn" data-note="undo">${tr('Undo')}</button>` : '') +
      (m.id ? `<button class="btn" data-note="open">${m.undo ? tr('Edit') : tr('Open')}</button>` : '');
    api.note.ready();
    wait();
  }

  function wait() {
    clearTimeout(timer);
    timer = setTimeout(away, STAYS);
  }

  function away() {
    clearTimeout(timer);
    api.note.hide();
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-note]');
    if (!b) return;
    if (b.dataset.note === 'undo') api.own.post({ to: 'main', from: 'note', type: 'undo', id: what.id });
    else api.showMain({ do: 'open', id: what.id });
    away();
  });
  root.addEventListener('mouseenter', () => clearTimeout(timer));
  root.addEventListener('mouseleave', wait);
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  /** For trying this page in an ordinary browser. */
  function standIn() {
    const channel = new BroadcastChannel('own');
    return {
      own: { post: (m) => channel.postMessage(m) },
      on: (_, f) => channel.addEventListener('message', (e) => e.data.to === 'note' && f(e.data)),
      showMain: (m) => (window.__main = m),
      note: { ready: () => (window.__shown = true), hide: () => (window.__shown = false) }
    };
  }

  api.on('note', show);
  if (window.PV_NOTE) show(window.PV_NOTE);
})();
