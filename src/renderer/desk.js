/*
 * The small dock on the desktop, for when the main window is away: open, find, new, and the prompts
 * you use most. A click copies one, and what you were typing in stays the one you're typing in.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const I = window.ICONS;
  const root = document.getElementById('desk');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const api = window.PVApi || standIn();
  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  let items = [];

  const send = (type, more) => api.own.post({ to: 'main', from: 'desk', type, ...more });

  const button = (what, icon, label, title) => `<button class="dock-btn" data-desk="${what}" title="${esc(title || label)}">${icon}<span>${esc(label)}</span></button>`;

  function draw() {
    root.innerHTML =
      button('open', I.home, tr('Open'), tr('Open Ambren')) +
      button('find', I.search, tr('Find'), tr('Find a prompt')) +
      button('new', I.plus, tr('New'), tr('Write a new prompt')) +
      (items.length ? '<i class="dock-sep"></i>' : '') +
      items.map((p) => tr`<button class="dock-btn mine" data-copy="${esc(p.id)}" title="Copy “${esc(p.title)}”"><b class="c-${p.color}">${esc([...p.title][0].toUpperCase())}</b><span>${esc(p.title)}</span></button>`).join('');
    // The window is as big as the dock, with room for its shadow.
    const { width, height } = root.getBoundingClientRect();
    api.desk.fit(Math.ceil(width) + 28, Math.ceil(height) + 28);
  }

  api.on('own', (m) => {
    if (m.to !== 'desk' || m.type !== 'items') return;
    themeSheet.replaceSync(window.PVTheme.css(m.look, new Date()));
    if (JSON.stringify(items) === JSON.stringify(m.items) && root.innerHTML) return;
    items = m.items;
    draw();
    document.documentElement.dataset.ready = 'true';
  });

  root.addEventListener('click', async (e) => {
    const mine = e.target.closest('[data-copy]');
    const b = e.target.closest('[data-desk]');
    if (b && b.dataset.desk === 'find') api.bar.open();
    else if (b) api.showMain(b.dataset.desk === 'new' ? { do: 'new' } : null);
    if (!mine) return;
    const p = items.find((x) => x.id === mine.dataset.copy);
    if (PV.extractBlanks(p.text).length) {
      api.bar.open(p.id); // asks for them
      return;
    }
    await api.copy(p.text);
    send('used', { id: p.id });
    const icon = mine.querySelector('b');
    icon.innerHTML = I.tick;
    mine.classList.add('copied');
    setTimeout(() => {
      icon.textContent = [...p.title][0].toUpperCase();
      mine.classList.remove('copied');
    }, 1100);
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  /** For trying this page in an ordinary browser. */
  function standIn() {
    const channel = new BroadcastChannel('own');
    return {
      own: { post: (m) => channel.postMessage(m) },
      on: (_, f) => channel.addEventListener('message', (e) => f(e.data)),
      copy: async (text) => (window.__lastCopied = text),
      showMain: (what) => (window.__main = what || {}),
      bar: { open: (id) => (window.__bar = id || true) },
      desk: { fit: (w, h) => (window.__fit = [w, h]) }
    };
  }

  // Again until there's an answer: the first one can come before this page is listening.
  const ask = () => {
    if (root.innerHTML) return;
    send('ready');
    setTimeout(ask, 400);
  };
  document.fonts.ready.then(ask);
})();
