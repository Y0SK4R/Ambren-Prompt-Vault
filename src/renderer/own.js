/*
 * A prompt in its own window. The main page keeps the library: it sends the prompt here, and what
 * you change here goes straight back to it. app.js has the other side ("a prompt in its own window").
 */
(function () {
  'use strict';

  const PV = window.PV;
  const Theme = window.PVTheme;
  const I = window.ICONS;
  const $ = (sel) => document.querySelector(sel);
  const id = window.PV_OWN || decodeURIComponent(location.search.slice(1));
  const api = window.PVApi || standIn();

  const title = $('#title-input');
  const copyButton = $('[data-own=copy]');
  const values = {}; // what's filled in for the blanks
  let item = null;
  let page = 0; // the one you see
  let look = null;
  let roles = true;
  let editor = null;
  let changes = 0; // counts what was changed here, to recognize news that's older
  let onTop = false;
  let see = 0; // how see-through it is, in percent

  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  const paint = () => look && themeSheet.replaceSync(Theme.css(look, new Date()));
  setInterval(paint, 60000); // themes may change by the time of day

  const send = (type, more) => api.own.post({ to: 'main', from: id, type, ...more });

  const names = () => PV.pagesOf(item).map((x) => x.name);
  /** The tabs of its pages. */
  function drawPages() {
    const all = names();
    page = Math.max(0, Math.min(page, all.length - 1));
    const box = $('#pages');
    box.hidden = !all.length;
    box.textContent = '';
    all.forEach((name, i) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === page);
      b.append(document.createElement('span'));
      b.firstChild.textContent = name;
      b.addEventListener('click', () => {
        page = i;
        drawPages();
        editor.load();
        drawBlanks();
      });
      box.append(b);
    });
  }

  function edited() {
    changes++;
    const { value, selectionStart } = editor.field;
    const writing = document.activeElement === editor.field;
    send('edit', { seen: changes, item: { title: item.title, content: item.content, folded: item.folded, paged: item.paged, page, ...(writing ? { at: selectionStart, shown: value.slice(0, selectionStart) } : {}) } });
    if (names().join('\n') !== shownPages) {
      shownPages = names().join('\n');
      drawPages();
      editor.load();
    }
    drawBlanks();
  }
  let shownPages = '';

  api.on('own', (m) => {
    if (m.to !== id) return;
    if (m.type === 'gone') {
      api.window.close();
      return;
    }
    if (m.type !== 'item') return;
    look = m.look;
    paint();
    Object.assign(document.documentElement.dataset, { write: m.writing.font });
    document.documentElement.style.setProperty('--write-size', m.writing.size);
    const recolor = editor && roles !== m.writing.roles;
    roles = m.writing.roles;
    if (!item && m.own) wear(m.own); // after that this window decides
    $('#category').innerHTML = m.category ? '<span class="dot"></span><span class="clip"></span>' : '';
    if (m.category) {
      $('#category .dot').classList.add('c-' + m.category.color);
      $('#category .clip').textContent = m.category.name;
    }
    if (m.seen < changes) return; // something newer was typed here meanwhile
    const first = !item;
    const same = item && item.content === m.item.content && JSON.stringify(item.folded) === JSON.stringify(m.item.folded);
    item = m.item;
    if (title.value !== item.title) title.value = item.title;
    shownPages = names().join('\n');
    drawPages();
    if (first) {
      editor = window.PVEditor.create($('.editor'), { item: () => window.PVEditor.view(item, page), onEdit: edited, onFold: edited, roles: () => roles });
      document.documentElement.dataset.ready = 'true';
      api.window.show();
    } else if (!same || recolor) editor.load();
    drawBlanks();
  });

  /* ---------- blanks ---------- */

  let drawn = '';

  /** A field for every blank, below the text. */
  function drawBlanks() {
    const blanks = PV.extractBlanks(PV.pageText(item, page));
    const key = JSON.stringify(blanks);
    if (key === drawn) return;
    drawn = key;
    const box = $('#blanks');
    box.textContent = '';
    blanks.forEach((b) => {
      values[b.name] = window.PVBlanks.start(b, values[b.name] || '');
      const row = window.PVBlanks.row(b, values[b.name], (v) => (values[b.name] = v), true);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !/^(BUTTON|TEXTAREA)$/.test(e.target.tagName)) copy();
      });
      box.append(row);
    });
  }

  /* ---------- actions ---------- */

  let timer = null;
  const label = (icon, text) => (copyButton.innerHTML = `${icon}<span>${text}</span>`);
  label(I.copy, tr('Copy'));

  async function copy() {
    const text = PV.fillVariables(PV.plainText(PV.pageText(item, page)), values);
    if (text.trim()) await api.copy(text);
    label(text.trim() ? I.tick : I.warning, text.trim() ? tr('Copied') : tr('Empty', 'state'));
    $('#live').textContent = copyButton.textContent;
    if (text.trim()) send('copied');
    clearTimeout(timer);
    timer = setTimeout(() => label(I.copy, tr('Copy')), 1400);
  }

  /** How see-through the window is, and whether it stays on top. */
  function wear(next) {
    if (next.top !== onTop) api.window.keepOnTop(next.top);
    onTop = next.top;
    see = next.see;
    $('[data-own=pin]').classList.toggle('on', onTop);
    $('[data-own=pin]').setAttribute('aria-pressed', onTop);
    document.documentElement.style.setProperty('--see', `${100 - see}%`);
    document.documentElement.classList.toggle('see', see > 0);
    $('#see').value = see;
    $('#own-look output').textContent = see ? `${see}%` : tr('Off');
  }

  function showLook(on) {
    $('#own-look').hidden = !on;
    $('[data-own=look]').classList.toggle('active', on);
    $('[data-own=look]').setAttribute('aria-expanded', on);
    if (on) $('#see').focus();
  }
  $('#see').addEventListener('input', (e) => wear({ see: Number(e.target.value), top: onTop }));
  $('#see').addEventListener('change', () => send('look', { look: { see, top: onTop } }));

  function close() {
    send('closed');
    api.window.close();
  }

  const ACTIONS = {
    copy,
    close,
    minimize: () => api.window.minimize(),
    toggleMaximize: () => api.window.toggleMaximize(),
    highlight: () => editor.highlight(),
    checklist: () => editor.checklist(),
    look: () => showLook($('#own-look').hidden),
    left: () => api.window.snap('left'),
    right: () => api.window.snap('right'),
    back: () => api.window.snap('back'),
    pin() {
      wear({ see, top: !onTop });
      send('look', { look: { see, top: onTop } });
    }
  };
  $('[data-own=look]').innerHTML = I.sliders;
  $('[data-own=left]').innerHTML = tr`${I.left}Left`;
  $('[data-own=right]').innerHTML = tr`Right${I.right}`;
  $('[data-own=highlight]').innerHTML = I.marker;
  $('[data-own=checklist]').innerHTML = I.checklist;
  $('[data-own=pin]').innerHTML = I.pin;

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-own]');
    if (b && item) ACTIONS[b.dataset.own]();
    else if (!e.target.closest('#own-look')) showLook(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#own-look').hidden) {
      showLook(false);
      return;
    }
    const side = e.altKey && e.shiftKey && { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'back' }[e.key];
    if (side) {
      e.preventDefault();
      api.window.snap(side);
      return;
    }
    if (!item || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key === 'Enter') copy();
    else if (e.key.toLowerCase() === 'w') close();
    else return;
    e.preventDefault();
  });
  title.addEventListener('input', () => {
    item.title = title.value;
    edited();
  });
  title.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.ctrlKey) return;
    e.preventDefault();
    editor.field.focus();
  });
  document.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('input, textarea')) e.preventDefault();
  });
  window.addEventListener('blur', () => document.documentElement.classList.add('inactive'));
  window.addEventListener('focus', () => document.documentElement.classList.remove('inactive'));

  /** For trying this page in an ordinary browser. */
  function standIn() {
    const channel = new BroadcastChannel('own');
    return {
      own: { post: (m) => channel.postMessage(m) },
      on: (_, f) => channel.addEventListener('message', (e) => f(e.data)),
      copy: async (text) => (window.__lastCopied = text),
      window: { close: () => window.close(), show() {}, minimize() {}, toggleMaximize() {}, keepOnTop: (on) => (window.__onTop = on), snap: (side) => (window.__side = side) }
    };
  }

  // Again until there's an answer: the first one can come before this page is listening.
  const ask = () => {
    if (item) return;
    send('ready');
    setTimeout(ask, 400);
  };
  ask();
})();
