/*
 * The connection between Ambren on a computer and on phones: showing and scanning the code, when
 * libraries are exchanged, and the page in Settings. What is exchanged is up to exchange.js.
 *
 * app is the page: exchange.js's { lib, mark, takeIn, save, backUp, received }, and { api, esc, hud, ask, alert,
 * info, sheet, plural, redraw() }.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const Exchange = window.PVExchange;
  const Sync = window.PVSync;
  const Mobile = window.PVMobile;
  const CODE = 'AMBREN1:';
  const EVERY = 15000; // while the phone is in use
  const SOON = 1500; // after a change
  const RENEWALS = 5; // codes in a row, before you're asked whether you're still there

  const said = (err) => (typeof err === 'string' ? err : (err && err.message) || tr('Something went wrong.'));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  /** "just now", "5 minutes ago", or a date. */
  function ago(t) {
    const min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return tr('just now');
    if (min < 60) return min === 1 ? tr('a minute ago') : tr`${min} minutes ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return h === 1 ? tr('an hour ago') : tr`${h} hours ago`;
    return new Date(t).toLocaleDateString(tr.dates, { day: 'numeric', month: 'long' });
  }

  /** Forgets what was kept from devices that `gone` says are gone. True when there was something. */
  function forget(lib, gone) {
    const any = [...lib.prompts, ...lib.categories].some((x) => x.apart && x.apart.some(gone));
    if (any) Sync.forget(lib, gone);
    return any;
  }

  /* ============================================================
     The computer
     ============================================================ */

  function computer(app) {
    const { api, esc, hud } = app;
    let devices = [];
    let box = null; // the page in Settings, while it's there
    let offer = null; // the code that's shown: { svg, until }
    let trouble = '';
    let timer = 0;
    let renewed = 0;
    let found = ''; // a lost device that turned up
    let line = Promise.resolve(); // one question at a time

    const connected = () => devices.filter((d) => !d.lost);

    async function look() {
      try {
        const before = devices.filter((d) => d.lost);
        devices = await api.phones.list();
        const erased = before.find((d) => !devices.some((x) => x.id === d.id) && d.id !== found);
        if (erased) hud(tr`${erased.name} was erased`, 'check');
      } catch (err) {
        console.error(err);
        return;
      }
      const { exchanged, outbox } = app.lib().settings;
      const gone = [...new Set([...Object.keys(exchanged), ...Object.keys(outbox)])].filter((id) => !connected().some((d) => d.id === id));
      gone.forEach((id) => {
        delete exchanged[id];
        delete outbox[id];
      });
      const stale = forget(app.lib(), (id) => !connected().some((d) => d.id === id));
      if (gone.length || stale) app.save();
      draw();
    }

    async function answer(n) {
      const asked = await api.phones.take(n);
      if (!asked || !asked.message) return;
      let reply;
      try {
        reply = await Exchange.answer(app, api.peers, asked.device, asked.message);
      } catch (err) {
        console.error(err);
        reply = { failed: true };
      }
      await api.phones.answer(n, reply);
      const d = devices.find((x) => x.id === asked.device);
      const theirs = asked.message.protocol;
      if (d) {
        d.old = theirs === Sync.PROTOCOL ? '' : theirs > Sync.PROTOCOL ? 'computer' : 'phone';
        if (!d.old) d.seen = Date.now();
      }
      draw();
    }

    api.on('phones', (news) => {
      if (news.what === 'ask') {
        line = line.then(() => answer(news.n)).catch(console.error);
        return;
      }
      if (news.new) {
        hide();
        hud(tr`Connected to ${news.new}`, 'check');
      }
      look();
    });

    async function show() {
      clearTimeout(timer);
      trouble = '';
      try {
        const made = await api.phones.offer();
        if (!box) {
          api.phones.endOffer(); // Settings was closed meanwhile
          return;
        }
        offer = made && { svg: window.PVQr.svg(made.code), until: Date.now() + made.seconds * 1000 };
        if (made) {
          timer = setTimeout(() => {
            if (renewed++ < RENEWALS) show();
            else hide();
          }, made.seconds * 1000 - 4000);
        }
      } catch (err) {
        offer = null;
        trouble = said(err);
      }
      draw();
    }

    function hide() {
      clearTimeout(timer);
      renewed = 0;
      if (offer) api.phones.endOffer().catch(console.error);
      offer = null;
      draw();
    }

    function draw() {
      if (!box) return;
      const full = connected().length >= 3;
      box.innerHTML = tr`<div class="settings-group"><div class="settings-card">
          ${
            offer
              ? tr`<div class="phone-code"><div class="code">${offer.svg}</div><div><ol><li>Open Ambren on your phone.</li><li>Tap <b>Connect to My Computer</b>.</li><li>Point the camera at this code.</li></ol><p>It works once, and changes by itself every two minutes. Both need to be on the same Wi-Fi. If Windows asks whether Ambren may use the network, choose Allow.</p></div></div>`
              : ''
          }
          <div class="settings-row"><div class="lbl">Connect a phone<small>${
            trouble ? `<span class="warn">${esc(trouble)}</span>` : full ? tr('Three devices are connected, and that’s the most. Disconnect one first.') : tr('Your prompts and links are the same on both, over your own Wi-Fi. Nothing goes over the internet.')
          }</small></div><button class="btn" data-device="${offer ? 'hide' : 'show'}"${full ? ' disabled' : ''}>${offer ? tr('Hide Code') : tr('Show Code')}</button></div>
        </div></div>
        ${
          connected().length
            ? tr`<div class="settings-group"><h3>Connected</h3><div class="settings-card">${connected()
                .map((d) => tr`<div class="settings-row"><div class="lbl">${esc(d.name)}<small>${d.old ? tr`<span class="warn">Update Ambren on this ${d.old}. Until then they wait for each other; nothing is lost.</span>` : d.seen ? tr`Last up to date ${ago(d.seen)}` : tr('Not up to date yet')}</small></div><button class="btn" data-device="lost" data-id="${esc(d.id)}">I Lost It…</button><button class="btn" data-device="drop" data-id="${esc(d.id)}">Disconnect</button></div>`)
                .join('')}</div></div>${stays()}`
            : ''
        }${
          devices.some((d) => d.lost)
            ? tr`<div class="settings-group"><h3>Lost</h3><div class="settings-card">${devices
                .filter((d) => d.lost)
                .map((d) => tr`<div class="settings-row"><div class="lbl">${esc(d.name)}<small>It’s cut off. If Ambren is opened on it within reach of this computer, everything in it is erased.</small></div><button class="btn" data-device="found" data-id="${esc(d.id)}">I Found It</button></div>`)
                .join('')}</div></div>`
            : ''
        }`;
    }

    /** The categories, with a switch for each: on your phones, or only here. */
    function stays() {
      const { categories, prompts } = app.lib();
      if (!categories.length) return '';
      const count = (c) => prompts.filter((p) => p.categoryId === c.id && !p.deletedAt).length;
      return tr`<div class="settings-group" id="off-phone"><h3>On your ${connected().length > 1 ? tr('phones') : tr('phone')}</h3><div class="settings-card">
        <div class="settings-row"><div class="lbl">Categories<small>Turn one off, and it stays only on this computer.</small></div></div>
        ${categories.map((c) => tr`<div class="settings-row"><div class="lbl"><span><span class="dot c-${c.color}"></span>${esc(c.name)}</span><small>${c.off ? tr('Only on this computer') : app.plural(count(c), 'prompt')}</small></div><button class="switch${c.off ? '' : ' on'}" data-device="off" data-id="${esc(c.id)}" role="switch" aria-checked="${!c.off}" aria-label="${esc(c.name)} on your phone"></button></div>`).join('')}
      </div></div>`;
    }

    async function press(b) {
      const what = b.dataset.device;
      if (what === 'off') {
        const c = app.lib().categories.find((x) => x.id === b.dataset.id);
        if (!c) return;
        const n = app.lib().prompts.filter((p) => p.categoryId === c.id && !p.deletedAt).length;
        if (!c.off && !(await app.ask({ title: tr`Keep “${c.name}” off your ${connected().length > 1 ? tr('phones') : tr('phone')}?`, message: tr`${n ? tr`The category and ${app.plural(n, 'prompt')} in it are` : tr('It’s')} taken off your phone the next time it connects. Everything stays on this computer.`, confirm: tr('Keep It Here') }))) return;
        if (c.off) delete c.off;
        else c.off = true;
        app.redraw();
        draw();
      } else if (what === 'show') {
        renewed = 0;
        await show();
      } else if (what === 'hide') hide();
      else if (what === 'drop') {
        const d = devices.find((x) => x.id === b.dataset.id);
        const ok = d && (await app.ask({ title: tr`Disconnect ${d.name}?`, message: tr('It keeps the prompts and links it has, but they no longer stay the same as here. To connect it again, scan a new code.'), confirm: tr('Disconnect'), danger: true }));
        if (!ok) return;
        try {
          await api.phones.drop(d.id, false);
        } catch (err) {
          console.error(err);
        }
        await look();
      } else if (what === 'lost') {
        const d = devices.find((x) => x.id === b.dataset.id);
        const ok = d && (await app.ask({ title: tr`Lost ${d.name}?`, message: tr('First, use the phone’s own Find My Device: it can find, lock and erase the whole phone from anywhere. Ambren cuts the phone off now. It can only erase what Ambren has there, and only if Ambren is opened on it while it’s on your home Wi-Fi.'), confirm: tr('Cut Off and Erase'), danger: true }));
        if (!ok) return;
        await api.phones.drop(d.id, true).catch(console.error);
        await look();
      } else if (what === 'found') {
        found = b.dataset.id;
        await api.phones.drop(found, false).catch(console.error);
        await look();
        hud(tr('It keeps what it has. Scan a new code to connect it again'), 'check');
      }
    }

    look();
    return {
      changed() {},
      targets: () => connected().map((d) => ({ id: d.id, name: d.name })),
      nameOf: (id) => (devices.find((d) => d.id === id) || { name: tr('your phone') }).name,
      async send(id, parcel) {
        await Exchange.send(app, id, parcel);
        hud(tr('Open Ambren on your phone, and it’s there'), 'check');
      },
      mount(el) {
        box = el;
        draw();
        look();
      },
      unmount() {
        box = null;
        hide();
      },
      press
    };
  }

  /* ============================================================
     The phone
     ============================================================ */

  function phone(app) {
    const { api, esc, hud } = app;
    const lib = () => app.lib();
    let to = app.info.computer || ''; // the computer's name
    let name = tr('Phone');
    let box = null;
    let busy = null; // the exchange that's going on
    let again = false;
    let timer = 0;
    let trouble = '';
    let warned = false;
    let asking = false; // whether you may be asked how the two come together
    let choosing = false; // the question is on the screen
    let cover = null; // the camera, while it's there
    let at = Number(localStorage.getItem('exchanged')) || 0;

    /** Nothing is agreed with a computer any more. */
    function apartNoMore() {
      delete lib().settings.exchanged[Exchange.COMPUTER];
      lib().settings.joining = null;
      forget(lib(), (id) => id === Exchange.COMPUTER);
    }

    /** The first time, when both have something: what goes where. Null when it's put off. */
    async function choose(here, there) {
      if (!asking) return null;
      choosing = true;
      if (cover) cover();
      const count = (list) => {
        const links = list.filter((x) => x.link).length;
        const prompts = list.length - links;
        return [prompts && app.plural(prompts, 'prompt'), links && app.plural(links, 'link')].filter(Boolean).join(' and ');
      };
      const row = (key, title, hint) => `<div class="settings-row"><div class="lbl">${title}<small>${hint}</small></div><button class="switch on" data-join="${key}" role="switch" aria-checked="true" aria-label="${title}"></button></div>`;
      const how = { bring: true, give: true };
      const r = await app.sheet({
        html: tr`<h2>Bring them together?</h2><p>Both already have something saved.</p>
          <div class="settings-card join">${row('bring', tr('Bring the computer’s to this phone'), count(there))}${row('give', tr('Bring this phone’s to the computer'), count(here))}</div>
          <p class="join-says"></p>`,
        actions: [{ label: tr('Later'), value: null }, { label: tr('Continue'), value: 'ok', primary: true }],
        onMount(el) {
          const says = () => {
            el.querySelector('.join-says').textContent = tr`${how.bring && how.give ? tr('Both get everything. What’s the same comes once.') : how.bring ? tr('What’s on this phone now stays only here.') : how.give ? tr('What’s on the computer now stays only there.') : tr('Both keep what they have now to themselves.')} What you save from now on is on both. Nothing is deleted, and both make a backup first.`;
          };
          el.addEventListener('click', (e) => {
            const b = e.target.closest('[data-join]');
            if (!b) return;
            const on = (how[b.dataset.join] = !how[b.dataset.join]);
            b.classList.toggle('on', on);
            b.setAttribute('aria-checked', on);
            says();
          });
          says();
          return () => how;
        }
      });
      choosing = false;
      return r && r.data;
    }
    app = { ...app, choose };

    async function leave(message) {
      to = '';
      apartNoMore();
      await app.save();
      draw();
      if (message) app.alert(tr('Not connected any more'), message);
    }

    async function erase() {
      to = '';
      localStorage.removeItem('exchanged');
      await app.erase();
    }

    /** Makes this phone and the computer the same. True when it worked. */
    function exchange(wanted) {
      if (wanted === true) asking = true;
      if (!to) return Promise.resolve(false);
      if (busy) {
        again = true;
        return busy;
      }
      clearTimeout(timer);
      busy = (async () => {
        try {
          const how = await Exchange.exchange(app, api.computer.ask);
          if (how === 'erase') await erase();
          else if (how === 'gone') await leave(tr('Your computer disconnected this phone. Everything that was on it stays here.'));
          else if (how === 'choose') trouble = tr('Choose first how your phone and computer come together.');
          else {
            at = Date.now();
            localStorage.setItem('exchanged', at);
            trouble = '';
            return true;
          }
        } catch (err) {
          console.warn(err);
          trouble = said(err);
          if (/different versions/.test(trouble) && !warned) {
            warned = true;
            hud(tr('Update Ambren on both devices'), 'warn');
          }
        }
        return false;
      })().finally(() => {
        busy = null;
        asking = false;
        draw();
        if (again) {
          again = false;
          if (!/^(Choose|Elige)/.test(trouble)) soon();
        }
      });
      draw();
      return busy;
    }

    function soon() {
      clearTimeout(timer);
      timer = setTimeout(exchange, SOON);
    }

    document.addEventListener('visibilitychange', () => exchange());
    setInterval(() => document.hidden || choosing || exchange(), EVERY);

    /** Scans a code and connects. Resolves to true when that worked. */
    function connect() {
      return new Promise((resolve) => {
        const el = document.createElement('div');
        el.className = 'scan';
        el.innerHTML = tr`<video playsinline muted></video><div class="frame"></div><div class="say" role="status"><strong>Scan the code</strong><span>On your computer, open Ambren, then Settings, and choose Phone.</span></div><button class="btn">Cancel</button>`;
        document.getElementById('overlay-root').append(el);
        const say = (title, text) => {
          el.querySelector('.say strong').textContent = title;
          el.querySelector('.say span').textContent = text;
        };
        let stop = null;
        let over = false;
        let joining = false;
        const finish = (ok) => {
          if (over) return;
          over = true;
          if (stop) stop();
          el.remove();
          me.scanning = cover = null;
          resolve(ok);
        };
        me.scanning = () => joining || finish(false);
        cover = () => {
          if (stop) stop();
          stop = null;
          el.remove();
          me.scanning = null;
        };
        el.querySelector('.btn').addEventListener('click', () => me.scanning && me.scanning());

        async function join(code) {
          joining = true;
          app.buzz('done');
          el.querySelector('.btn').hidden = true;
          say(tr('Connecting…'), tr('Keep Ambren open on your computer.'));
          try {
            to = await api.computer.join(code, name);
          } catch (err) {
            finish(false);
            app.alert(tr('Couldn’t connect'), said(err));
            return;
          }
          apartNoMore();
          say(tr`Connected to ${to}`, tr('Getting your prompts and links…'));
          await app.save();
          const ok = await exchange(true);
          finish(true);
          if (ok) hud(tr`Connected to ${to}`, 'check');
          else if (to) app.alert(tr('Connected, but not up to date yet'), /^(Choose|Elige)/.test(trouble) ? tr('You haven’t chosen yet how the two come together. Do that in Settings, under Computer.') : tr`${trouble} It tries again by itself.`);
          draw();
        }
        const found = (text) => {
          if (over || joining) return true;
          if (!text.startsWith(CODE)) {
            say(tr('That’s another kind of code'), tr('On your computer, open Ambren, then Settings, and choose Phone.'));
            return false;
          }
          join(text);
          return true;
        };
        Mobile.camera(el.querySelector('video'), found).then(
          (s) => (over ? s() : (stop = s)),
          (err) => {
            console.warn(err);
            finish(false);
            app.alert(tr('Can’t use the camera'), err && err.name === 'NotAllowedError' ? tr('Allow the camera for Ambren: open your phone’s settings, then Apps, Ambren, Permissions.') : tr('The camera didn’t start. Close other apps that use it, and try again.'));
          }
        );
      });
    }

    function draw() {
      if (!box) return;
      const state = !to
        ? ''
        : busy
          ? tr('Comparing with your computer…')
          : trouble
            ? `${trouble}${/versi[oó]n|^(Choose|Elige)/.test(trouble) ? '' : tr(' What you change is passed on as soon as both are on the same Wi-Fi.')}`
            : tr`Up to date ${at ? ago(at) : tr('soon')}`;
      box.innerHTML = to
        ? tr`<div class="settings-group"><div class="settings-card">
            <div class="settings-row"><div class="lbl">${esc(to)}<small><i class="link-dot ${trouble ? 'warn' : 'on'}"></i>${esc(state)}</small></div><button class="btn" data-device="now"${busy ? ' disabled' : ''}>${/^(Choose|Elige)/.test(trouble) ? tr('Choose…') : tr('Update Now')}</button></div>
            <div class="settings-row"><div class="lbl">Disconnect<small>What’s on this phone stays here.</small></div><button class="btn" data-device="leave">Disconnect</button></div>
          </div></div>`
        : tr`<div class="settings-group"><div class="settings-card">
            <div class="settings-row"><div class="lbl">Not connected<small>Connect to the Ambren on your computer, and your prompts and links are the same on both. It goes over your own Wi-Fi, not over the internet.</small></div><button class="btn btn-primary" data-device="connect">Connect</button></div>
          </div></div>`;
    }

    async function press(b) {
      const what = b.dataset.device;
      if (what === 'connect') await connect();
      else if (what === 'now') {
        await busy;
        await exchange(true);
      }
      else if (what === 'leave') {
        if (!(await app.ask({ title: tr`Disconnect from ${to}?`, message: tr('Your prompts and links stay on both, but changes no longer go from one to the other. To connect again, scan a new code.'), confirm: tr('Disconnect'), danger: true }))) return;
        await Promise.race([busy, sleep(5000)]);
        await api.computer.leave().catch(console.warn);
        await leave();
      }
    }

    const me = {
      scanning: null,
      targets: () => (to ? [{ id: Exchange.COMPUTER, name: to }] : []),
      nameOf: () => to,
      async send(id, parcel) {
        await Exchange.send(app, id, parcel);
        await busy;
        await exchange();
        if (!to) return; // disconnected meanwhile
        if (Exchange.waiting(app, id).some((p) => p.id === parcel.id)) hud(tr('Waiting for your computer'), 'clock');
        else hud(tr('Ready to paste on your computer'), 'check');
      },
      changed: () => to && soon(),
      mount(el) {
        box = el;
        draw();
      },
      unmount: () => (box = null),
      press,
      exchange,
      connect,
      called: (n) => (name = n || name)
    };
    return me;
  }

  /** What a browser without the app has: nothing to connect. */
  const none = { connect: async () => false, changed() {}, mount() {}, unmount() {}, press() {}, targets: () => [], nameOf: () => '' };

  window.PVDevices = { create: (app) => (app.api.computer ? phone(app) : app.api.phones ? computer(app) : none) };
})();
