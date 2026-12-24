/*
 * The fields for the blanks of a prompt. `large` is the one in the dock, where there's room for buttons;
 * the small windows have a row for each blank. A value is always text: several choices are lines.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const NEW = new Set(['choice', 'several', 'slider']);

  /** What a slider starts with. */
  const middle = (b) => String(Math.round((b.least + b.most) / 2));
  /** What's filled in before anyone does something. */
  const start = (b, value) => (b.kind === 'slider' ? (value !== '' && Number(value) >= b.least && Number(value) <= b.most ? value : middle(b)) : value || '');

  /** Buttons for choices, or a slider. `change(value)` is called with every change. */
  function large(blank, value, change) {
    const box = document.createElement('div');
    box.className = `blank-field ${blank.kind}`;
    if (blank.kind === 'slider') {
      box.innerHTML = `<span>${blank.least}</span><input id="fill-value" type="range" min="${blank.least}" max="${blank.most}" value="${esc(value)}" aria-label="${esc(blank.name)}" /><span>${blank.most}</span><output>${esc(value)}</output>`;
      const range = box.querySelector('input');
      range.addEventListener('input', () => {
        box.querySelector('output').textContent = range.value;
        change(range.value);
      });
      return box;
    }
    const several = blank.kind === 'several';
    const picked = new Set(several ? value.split('\n').filter(Boolean) : value ? [value] : []);
    const own = [...picked].find((v) => !blank.options.includes(v)) || '';
    box.innerHTML = tr`<div id="fill-value" class="choices" role="${several ? 'group' : 'radiogroup'}" tabindex="0" aria-label="${esc(blank.name)}">${blank.options
      .map((o, i) => `<button type="button" tabindex="-1" role="${several ? 'checkbox' : 'radio'}" data-option="${i}"${i < 9 ? tr` title="Press ${i + 1}"` : ''}>${esc(o)}</button>`)
      .join('')}<input type="text" placeholder="Something else" aria-label="Something else for ${esc(blank.name)}" value="${esc(own)}" /></div>`;
    const list = box.firstElementChild;
    const other = box.querySelector('input');
    const mark = () =>
      box.querySelectorAll('[data-option]').forEach((b) => {
        const on = picked.has(blank.options[b.dataset.option]);
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
      });
    const say = () => {
      mark();
      // In the order they're listed, whatever order you chose them in.
      change([...blank.options.filter((o) => picked.has(o)), ...(other.value.trim() ? [other.value.trim()] : [])].join('\n'));
    };
    const pick = (i) => {
      const o = blank.options[i];
      if (!o) return;
      const on = picked.has(o);
      if (!several) picked.clear();
      if (!several) other.value = '';
      if (several && on) picked.delete(o);
      else picked.add(o);
      say();
    };
    mark();
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-option]');
      if (!b) return;
      pick(Number(b.dataset.option));
      list.focus();
    });
    other.addEventListener('input', () => {
      if (!several) picked.clear();
      say();
    });
    list.addEventListener('keydown', (e) => {
      if (e.target === other || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (/^[1-9]$/.test(e.key)) pick(Number(e.key) - 1);
      else if (step && !several) {
        const at = blank.options.findIndex((o) => picked.has(o));
        pick(at < 0 ? (step > 0 ? 0 : blank.options.length - 1) : (at + step + blank.options.length) % blank.options.length);
      } else if (e.key.length === 1 && /\p{L}/u.test(e.key)) {
        other.focus(); // the letter lands there
        return;
      } else return;
      e.preventDefault();
    });
    return box;
  }

  /** One row in a small window. `empty`: yes/no may stay open. */
  function row(blank, value, change, empty) {
    const { name, kind } = blank;
    const several = kind === 'several';
    const el = document.createElement(several ? 'div' : 'label');
    const label = document.createElement('span');
    label.textContent = label.title = name;
    el.append(label);
    let field;
    if (several) {
      field = document.createElement('div');
      field.className = 'ticks';
      field.setAttribute('role', 'group');
      field.setAttribute('aria-label', name);
      const on = new Set(value.split('\n').filter(Boolean));
      blank.options.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = o;
        b.setAttribute('role', 'checkbox');
        const mark = () => b.setAttribute('aria-checked', on.has(o));
        mark();
        b.addEventListener('click', () => {
          if (!on.delete(o)) on.add(o);
          mark();
          change(blank.options.filter((x) => on.has(x)).join('\n'));
        });
        field.append(b);
      });
      el.append(field);
      return el;
    }
    if (kind === 'yesno') {
      field = document.createElement('select');
      (empty ? ['', 'yes', 'no'] : ['yes', 'no']).forEach((v) => field.add(new Option(v ? tr(v[0].toUpperCase() + v.slice(1)) : '', v)));
    } else if (kind === 'long') {
      field = document.createElement('textarea');
      field.rows = 3;
    } else {
      field = document.createElement('input');
      field.type = { choice: 'text', slider: 'range' }[kind] || kind;
      if (kind === 'number') field.step = 'any';
      if (kind === 'slider') Object.assign(field, { min: blank.least, max: blank.most });
    }
    if (kind === 'choice') {
      const list = document.createElement('datalist');
      list.id = `choices-${PV.uid()}`;
      blank.options.forEach((o) => list.append(new Option(o)));
      field.setAttribute('list', list.id);
      el.append(list);
    }
    field.placeholder = blank.hint || (kind === 'choice' ? blank.options.join(', ') : '');
    field.className = kind === 'slider' ? '' : 'text-field';
    field.name = name;
    if (value || kind !== 'yesno' || empty) field.value = value;
    el.append(field);
    if (kind === 'slider') {
      const out = document.createElement('output');
      out.textContent = field.value;
      field.addEventListener('input', () => (out.textContent = field.value));
      el.append(out);
    }
    field.addEventListener('input', () => change(field.value));
    return el;
  }

  window.PVBlanks = { NEW, start, large, row };
})();
