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
  let look = null;
  let editor = null;
  let changes = 0; // counts what was changed here, to recognize news that's older
  let onTop = false;

  const themeSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [themeSheet];
  const paint = () => look && themeSheet.replaceSync(Theme.css(look, new Date()));
  setInterval(paint, 60000); // themes may change by the time of day

  const send = (type, more) => api.own.post({ to: 'main', from: id, type, ...more });

  function edited() {
    changes++;
    const { value, selectionStart } = editor.field;
    const writing = document.activeElement === editor.field;
    send('edit', { seen: changes, item: { title: item.title, content: item.content, folded: item.folded, ...(writing ? { at: selectionStart, shown: value.slice(0, selectionStart) } : {}) } });
    drawBlanks();
  }

  api.on('own', (m) => {
    if (m.to !== id) return;
    if (m.type === 'gone') {
      api.window.close();
      return;
    }
    if (m.type !== 'item') return;
    look = m.look;
    paint();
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
    if (first) {
      editor = window.PVEditor.create($('.editor'), { item: () => item, onEdit: edited, onFold: edited });
      document.documentElement.dataset.ready = 'true';
      api.window.show();
    } else if (!same) editor.load();
    drawBlanks();
  });

  /* ---------- blanks ---------- */

  let drawn = '';

  /** A field for every blank, below the text. */
  function drawBlanks() {
    const blanks = PV.extractBlanks(item.content);
    const key = JSON.stringify(blanks);
    if (key === drawn) return;
    drawn = key;
    const box = $('#blanks');
    box.textContent = '';
    blanks.forEach((b) => {
      const row = document.createElement('label');
      const name = document.createElement('span');
      name.textContent = name.title = b.name;
      const field = document.createElement(b.kind === 'yesno' ? 'select' : 'input');
      if (b.kind === 'yesno') ['', 'yes', 'no'].forEach((v) => field.add(new Option(v ? v[0].toUpperCase() + v.slice(1) : '', v)));
      else {
        field.type = b.kind;
        if (b.kind === 'number') field.step = 'any';
        field.placeholder = b.hint;
      }
      field.className = 'text-field';
      field.value = values[b.name] || '';
      field.addEventListener('input', () => (values[b.name] = field.value));
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') copy();
      });
      row.append(name, field);
      box.append(row);
    });
  }

  /* ---------- actions ---------- */

  let timer = null;
  const label = (icon, text) => (copyButton.innerHTML = `${icon}<span>${text}</span>`);
  label(I.copy, 'Copy');

  async function copy() {
    const text = PV.fillVariables(PV.plainText(item.content), values);
    if (text.trim()) await api.copy(text);
    label(text.trim() ? I.check : I.warning, text.trim() ? 'Copied' : 'Empty');
    $('#live').textContent = copyButton.textContent;
    if (text.trim()) send('copied');
    clearTimeout(timer);
    timer = setTimeout(() => label(I.copy, 'Copy'), 1400);
  }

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
    pin() {
      onTop = !onTop;
      api.window.keepOnTop(onTop);
      $('[data-own=pin]').classList.toggle('on', onTop);
      $('[data-own=pin]').setAttribute('aria-pressed', onTop);
    }
  };
  $('[data-own=highlight]').innerHTML = I.marker;
  $('[data-own=checklist]').innerHTML = I.checklist;
  $('[data-own=pin]').innerHTML = I.pin;

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-own]');
    if (b && item) ACTIONS[b.dataset.own]();
  });
  document.addEventListener('keydown', (e) => {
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
      window: { close: () => window.close(), show() {}, minimize() {}, toggleMaximize() {}, keepOnTop: (on) => (window.__onTop = on) }
    };
  }

  send('ready');
})();
