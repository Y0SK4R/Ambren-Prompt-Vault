/*
 * Bringing in text files. shared/gather.js finds the prompts and links in them; this shows what it
 * made of them, so that names, places and mistakes can be changed before anything is added.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const Gather = window.PVGather;
  const { PACKS } = window.PVStarters;
  const I = window.ICONS;

  /** Uses the app's own sheets, menus and library: see where app.js makes one. */
  function create({ lib, esc, plural, openSheet, openMenu, onAdd }) {
    /** Shows what's in the files: [{ name, text }]. Resolves to how many things were added. */
    async function review(files, unreadable = 0) {
      const texts = files.map((f) => ({ ...f }));
      let found = [];
      let body;

      const place = (x) => (x.categoryId ? lib().categories.find((c) => c.id === x.categoryId) : x.topic ? { ...PACKS[x.topic], fresh: !lib().categories.some((c) => c.name === PACKS[x.topic].name) } : null);

      function read() {
        found = Gather.gather(texts, lib()).map((x) => ({ ...x, on: !x.known }));
      }

      function draw() {
        const on = found.filter((x) => x.on);
        const prompts = on.filter((x) => x.kind === 'prompt').length;
        const links = on.length - prompts;
        const counts = [prompts && plural(prompts, 'prompt'), links && plural(links, 'link')].filter(Boolean).join(tr(' and '));
        body.querySelector('.bring-sum').textContent = found.length ? tr`${counts || tr('Nothing')} from ${plural(texts.length, 'file')}. Check the names and places, then add them.` : tr('There’s no text in there that could be a prompt or a link.');
        body.querySelector('.bring-list').innerHTML = texts
          .map((file, n) => {
            const mine = found.map((x, i) => [x, i]).filter(([x]) => x.file === n);
            if (!mine.length) return '';
            const parts = mine.length > 1 && mine[0][0].kind === 'prompt';
            return `<section><h3><span class="clip">${esc(file.name)}</span>${parts || file.whole ? `<button data-whole="${n}">${file.whole ? tr('Split it again') : tr('Keep as one prompt')}</button>` : ''}</h3><div class="settings-card">${mine.map(row).join('')}</div></section>`;
          })
          .join('');
        const add = body.closest('.sheet').querySelector('.btn-primary');
        add.disabled = !on.length;
        add.textContent = on.length ? tr`Add ${on.length.toLocaleString(tr.dates)}` : tr('Add');
      }

      function row([x, i]) {
        const tick = tr`<button class="tick" role="checkbox" aria-checked="${x.on}" data-tick="${i}" aria-label="Add this">${I.check}</button>`;
        if (x.kind === 'link') return `<div class="bring-row${x.on ? '' : ' off'}">${tick}<div class="grow"><strong>${esc(x.url)}</strong></div><small>${x.known ? tr('You have this already') : tr('Link')}</small></div>`;
        const p = place(x);
        return tr`<div class="bring-row${x.on ? '' : ' off'}">${tick}<div class="grow"><input data-name="${i}" value="${esc(x.title)}" maxlength="120" spellcheck="false" aria-label="Name" /><span>${esc(x.known ? tr('You have this already') : x.content.replace(/\s+/g, ' ').slice(0, 150))}</span></div>
          <button class="select-btn" data-where="${i}" aria-label="Category"><span class="dot c-${p ? p.color : 'gray'}"></span><span class="clip">${esc(p ? p.name : tr('No category'))}</span>${p && p.fresh ? tr('<em>new</em>') : ''}${I.chevronDown}</button></div>`;
      }

      function choosePlace(i, el) {
        const x = found[i];
        const go = (change) => () => {
          Object.assign(x, change);
          draw();
        };
        const have = new Set(lib().categories.map((c) => c.name));
        openMenu(
          [
            ...lib().categories.map((c) => ({ label: c.name, dot: c.color, checked: x.categoryId === c.id, action: go({ categoryId: c.id, topic: null }) })),
            { label: tr('No Category'), dot: 'gray', checked: !x.categoryId && !x.topic, action: go({ categoryId: null, topic: null }) },
            { heading: tr('New category') },
            ...Object.entries(PACKS).filter(([, p]) => !have.has(p.name)).map(([id, p]) => ({ label: p.name, dot: p.color, checked: x.topic === id, action: go({ categoryId: null, topic: id }) }))
          ],
          el
        );
      }

      read();
      const answer = await openSheet({
        wide: true,
        html: tr`<div class="bring"><h2>Your text files</h2><p class="bring-sum"></p>${unreadable ? tr`<p class="bring-bad">${plural(unreadable, 'file')} couldn’t be read as text.</p>` : ''}<div class="bring-list"></div></div>`,
        actions: [{ label: tr('Cancel'), value: null }, { label: tr('Add'), value: 'add', primary: true }],
        onMount(sheet) {
          body = sheet.querySelector('.bring');
          draw();
          body.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.tick) {
              found[b.dataset.tick].on = !found[b.dataset.tick].on;
              draw();
              body.querySelector(`[data-tick="${b.dataset.tick}"]`).focus();
            } else if (b.dataset.where) choosePlace(Number(b.dataset.where), b);
            else if (b.dataset.whole) {
              texts[b.dataset.whole].whole = !texts[b.dataset.whole].whole;
              read();
              draw();
            }
          });
          body.addEventListener('input', (e) => (found[e.target.dataset.name].title = e.target.value));
        }
      });
      if (!answer) return 0;
      return add(found.filter((x) => x.on));
    }

    function add(chosen) {
      const now = Date.now();
      const all = lib();
      const made = {};
      const categoryOf = (x) => {
        if (!x.topic) return x.categoryId;
        const { name, color } = PACKS[x.topic];
        let cat = made[x.topic] || all.categories.find((c) => c.name === name);
        if (!cat) all.categories.push((cat = PV.normalizeCategory({ name, color })));
        made[x.topic] = cat;
        return cat.id;
      };
      const items = chosen.map((x, i) =>
        x.kind === 'link' ? PV.newLink(x.url, all, {}, now - i) : PV.newPrompt({ title: x.title.trim(), content: x.content, tags: x.tags, categoryId: categoryOf(x) }, now - i)
      );
      all.prompts.unshift(...items);
      onAdd(items);
      return items.length;
    }

    return { review };
  }

  const TEXT_FILE = /\.(txt|md|markdown|text|prompt)$/i;

  /** Reads files that were dropped on the window or chosen in a browser. */
  async function read(list) {
    const files = [...list].slice(0, 300);
    const texts = await Promise.all(files.map(async (f) => (TEXT_FILE.test(f.name) && f.size <= 2 * 1024 * 1024 ? { name: f.name, text: await f.text() } : null)));
    const good = texts.filter((t) => t && !t.text.includes('\0'));
    return { files: good, unreadable: list.length - good.length };
  }

  window.PVBring = { create, read, TEXT_FILE };
})();
