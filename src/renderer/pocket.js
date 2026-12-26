/*
 * What Ambren does on a phone besides showing the library: what the computer sent, on top and ready to
 * copy; text from a photo or screenshot; the widget; and the fingerprint lock's rows in Settings.
 * The work behind it is Android's, in AmbrenPlugin.kt. On Windows none of this is used.
 *
 * app is the page: { api, esc, hud, buzz, sheet, alert, lib(), save(), copy(text), open(url), keep(title, text) }.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const PV = window.PV;
  const said = (err) => (typeof err === 'string' ? err : (err && err.message) || tr('Something went wrong.'));
  const AFTER = [[0, tr('At once')], [1, tr('1 minute')], [5, tr('5 minutes')], [30, tr('30 minutes')]];

  function create(app) {
    const { api, esc, hud } = app;
    const settings = () => app.lib().settings;

    /* ---------- what the computer sent ---------- */

    let card = null;
    let shown = '';

    function received(parcels) {
      settings().arrived = [...settings().arrived, ...parcels].slice(-PV.MOST_PARCELS);
      app.buzz('hold');
      arrivals();
    }

    /** Shows the newest one that hasn't been looked at. It stays until it's copied or put away. */
    function arrivals() {
      const all = settings().arrived;
      const p = all[all.length - 1];
      if (!p) {
        if (card) {
          const old = card;
          card = null;
          shown = '';
          old.classList.add('closing');
          setTimeout(() => old.remove(), 220);
        }
        return;
      }
      if (!card) {
        card = document.createElement('div');
        card.className = 'arrived';
        card.setAttribute('role', 'status');
        card.addEventListener('click', press);
        document.getElementById('overlay-root').append(card);
      }
      const now = `${p.id} ${all.length}`;
      if (shown === now) return;
      shown = now;
      card.dataset.id = p.id;
      card.innerHTML = tr`<div class="what">${p.link ? I.link : I.compose}<div class="grow"><small>From your computer${all.length > 1 ? tr`, and ${all.length - 1} more` : ''}</small><strong>${esc(p.title)}</strong><span>${esc(p.text.replace(/\s+/g, ' ').slice(0, 160))}</span></div><button class="icon-btn" data-arrived="away" aria-label="Put away">${I.close}</button></div>
        <div class="do">${p.link ? tr`<button class="btn" data-arrived="open">${I.openOut}Open</button>` : ''}<button class="btn btn-primary" data-arrived="copy">${I.copy}Copy</button></div>`;
    }

    async function press(e) {
      const b = e.target.closest('[data-arrived]');
      const p = settings().arrived.find((x) => x.id === card.dataset.id);
      if (!b || !p) return;
      const what = b.dataset.arrived;
      if (what === 'copy' && !(await app.copy(p.text))) return;
      if (what === 'open') app.open(p.text);
      settings().arrived = settings().arrived.filter((x) => x.id !== p.id);
      app.save();
      arrivals();
    }

    /* ---------- text from a picture ---------- */

    api.on('reading', () => hud(tr('Reading the text…')));

    /** `from` is 'camera', 'gallery' or 'shared'. Nothing is saved before it's been looked at. */
    async function picture(from) {
      let text;
      try {
        text = await api.phone.picture(from);
      } catch (err) {
        app.alert(tr('Couldn’t read that picture'), said(err));
        return;
      }
      if (text === null) return; // none was chosen
      if (!text.trim()) {
        app.alert(tr('No text found'), tr('There’s no text in that picture that can be read. A sharper photo, or one from closer by, may work.'));
        return;
      }
      const r = await app.sheet({
        html: tr`<h2>Text from your picture</h2><p>Look it over before it’s saved. The picture isn’t kept.</p>
          <label class="field"><span>Title</span><input class="text-field" id="picture-title" maxlength="200" autocomplete="off" /></label>
          <label class="field"><span>Text</span><textarea class="text-field scroll" id="picture-text"></textarea></label>`,
        actions: [{ label: tr('Cancel'), value: null }, { label: tr('Save'), value: 'ok', primary: true }],
        onMount(sheet) {
          const [title, field] = [sheet.querySelector('#picture-title'), sheet.querySelector('#picture-text')];
          title.value = PV.suggestTitle(text) || '';
          field.value = text;
          return () => ({ title: title.value.trim(), text: field.value.trim() });
        },
        validate: (value, data) => !value || !!data.text
      });
      if (r) app.keep(r.data.title, r.data.text);
    }

    /* ---------- the widget ---------- */

    let written = null;

    /** The favorite prompts, for the widget. While the lock is on it gets nothing. */
    function tellWidget() {
      const now = lock.on
        ? null
        : JSON.stringify(
            app
              .lib()
              .prompts.filter((p) => p.favorite && !p.deletedAt && !p.archivedAt && !PV.isLink(p) && p.content.trim())
              .sort((a, b) => (b.lastUsedAt || b.updatedAt) - (a.lastUsedAt || a.updatedAt))
              .slice(0, 40)
              .map((p) => {
                const text = PV.plainText(PV.pageText(p)); // the first page
                const blanks = PV.extractBlanks(text).length > 0;
                return { id: p.id, title: PV.displayTitle(p), words: blanks ? tr('Fill in and copy') : PV.snippet(p), ...(blanks ? {} : { text }) };
              })
          );
      if (now === written) return;
      written = now;
      api.phone.widget(now).catch((err) => {
        written = '';
        console.error(err);
      });
    }

    /** Counts what was copied from the widget. */
    async function used() {
      const { list } = (await api.phone.used()) || {};
      let any = false;
      (list || []).forEach((line) => {
        const [id, at] = line.split(' ');
        const p = app.lib().prompts.find((x) => x.id === id);
        const t = Number(at);
        if (!p || !t) return;
        any = true;
        p.useCount += 1;
        p.lastUsedAt = Math.max(p.lastUsedAt || 0, t);
        window.PVDays.add(app.lib().days, 'copied', t);
        window.PVDays.use(app.lib().uses, id, t);
      });
      if (any) app.save();
    }

    /* ---------- the lock ---------- */

    let lock = { on: false, after: 1, able: true };
    let rows = null;

    const lockHtml = tr`<div class="settings-group"><h3>Lock</h3><div class="settings-card">
        <div class="settings-row"><div class="lbl">Fingerprint lock<small>Asks for your fingerprint, or your phone’s PIN, when Ambren opens. While it’s on, the widget and the list of recent apps show none of your texts.</small></div><button class="switch" data-lock="on" role="switch" aria-label="Fingerprint lock"></button></div>
        <div class="settings-row" data-lock-after><div class="lbl">Ask again after<small>How long Ambren can be out of sight.</small></div><div class="segmented" role="radiogroup" aria-label="Ask again after">${AFTER.map(([n, name]) => `<button data-lock="${n}" role="radio">${name}</button>`).join('')}</div></div>
      </div></div>`;

    function drawLock() {
      if (!rows) return;
      const one = (b, on) => {
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      };
      rows.querySelectorAll('[data-lock]').forEach((b) => one(b, b.dataset.lock === 'on' ? lock.on : Number(b.dataset.lock) === lock.after));
      rows.querySelector('[data-lock-after]').hidden = !lock.on;
    }

    async function pressLock(b) {
      const turn = b.dataset.lock === 'on';
      const wanted = turn ? !lock.on : lock.on;
      try {
        lock = await api.phone.lock(wanted, turn ? lock.after : Number(b.dataset.lock));
      } catch (err) {
        app.alert(tr('Couldn’t change the lock'), said(err));
      }
      if (turn && wanted && !lock.able) app.alert(tr('Your phone has no lock yet'), tr('Set a PIN or fingerprint in your phone’s settings first. Ambren uses that one.'));
      written = '';
      if (lock.on && settings().float) {
        settings().float = false; // it shows your texts to anyone
        app.save();
        drawFloat();
      }
      tellWidget();
      drawLock();
    }

    /* ---------- a prompt from a friend's screen ---------- */

    /** Scans a code and saves what's in it. */
    function scan() {
      const el = document.createElement('div');
      el.className = 'scan';
      el.innerHTML = tr`<video playsinline muted></video><div class="frame"></div><div class="say" role="status"><strong>Scan a prompt</strong><span>On the other phone or computer, open the prompt’s menu, then More, and choose Give to a Friend.</span></div><button class="btn">Cancel</button>`;
      document.getElementById('overlay-root').append(el);
      let stop = null;
      let over = false;
      const finish = () => {
        if (over) return;
        over = true;
        if (stop) stop();
        el.remove();
        me.scanning = null;
      };
      me.scanning = finish;
      el.querySelector('.btn').addEventListener('click', finish);
      const found = (text) => {
        if (over) return true;
        if (!text.trim()) return false;
        if (text.startsWith('AMBREN1:')) {
          el.querySelector('.say strong').textContent = tr('That code connects a computer');
          el.querySelector('.say span').textContent = tr('Use it in Settings, under Computer.');
          return false;
        }
        app.buzz('done');
        finish();
        app.given(text);
        return true;
      };
      window.PVMobile.camera(el.querySelector('video'), found, true).then(
        (s) => (over ? s() : (stop = s)),
        (err) => {
          console.warn(err);
          if (over) return;
          finish();
          app.alert(tr('Can’t use the camera'), err && err.name === 'NotAllowedError' ? tr('Allow the camera for Ambren: open your phone’s settings, then Apps, Ambren, Permissions.') : tr('The camera didn’t start. Close other apps that use it, and try again.'));
        }
      );
    }

    /* ---------- the bubble over other apps ---------- */

    const floatHtml = tr`<div class="settings-row"><div class="lbl">Floating bubble<small>Your favorites over other apps: tap it, then tap a prompt to copy it. Drag it down to put it away until you open Ambren again.</small></div><button class="switch" data-float role="switch" aria-label="Floating bubble"></button></div>
      <div class="settings-row"><div class="lbl">Button in quick settings<small>Swipe down from the top of the screen in any app, tap Copy a prompt, and choose one of your favorites.</small></div><button class="btn" data-tile>Add</button></div>`;
    let floatRow = null;

    function drawFloat() {
      if (!floatRow) return;
      floatRow.classList.toggle('on', settings().float);
      floatRow.setAttribute('aria-checked', String(settings().float));
    }

    async function pressFloat() {
      const on = !settings().float;
      if (on && lock.on) {
        app.alert(tr('Not while the lock is on'), tr('The bubble shows your favorites to anyone who holds your phone. Turn off the fingerprint lock first.'));
        return;
      }
      try {
        let r = await api.phone.float(on, false);
        if (on && !r.on) {
          if (!(await app.ask({ title: tr('Allow the bubble'), message: tr('Android has to let Ambren appear on top of other apps. Find Ambren in the list that opens, turn it on, and come back.'), confirm: tr('Open the List') }))) return;
          r = await api.phone.float(true, true);
        }
        settings().float = r.on;
        if (r.on) hud(tr('It’s there when you leave Ambren'), 'check');
      } catch (err) {
        app.alert(tr('Couldn’t show the bubble'), said(err));
      }
      app.save();
      drawFloat();
    }

    async function addTile() {
      try {
        if ((await api.phone.tile()).there) hud(tr('It’s in your quick settings'), 'check');
      } catch (err) {
        console.error(err);
        app.alert(tr('Couldn’t add the button'), tr('You can add it yourself: swipe down from the top of the screen, edit the buttons, and drag Copy a prompt to them.'));
      }
    }

    const me = {
      received,
      arrivals,
      picture,
      tellWidget,
      used,
      lockHtml,
      setLock(l) {
        if (l) lock = l;
        tellWidget();
        // It may have been put away, or Android stopped it.
        if (settings().float) api.phone.float(true, false).catch(console.error);
      },
      scan,
      scanning: null,
      floatHtml,
      mountFloat(b) {
        floatRow = b;
        drawFloat();
      },
      pressFloat,
      addTile,
      mountLock(el) {
        rows = el;
        drawLock();
      },
      pressLock
    };
    return me;
  }

  window.PVPocket = { create };
})();
