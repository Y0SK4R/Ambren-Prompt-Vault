/*
 * The connection between Ambren on a computer and on phones: showing and scanning the code, when
 * libraries are exchanged, and the page in Settings. What is exchanged is up to exchange.js.
 *
 * app is the page: exchange.js's { lib, mark, takeIn, save, backUp, received }, and { api, esc, hud, ask, alert,
 * info, redraw() }.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const Exchange = window.PVExchange;
  const Mobile = window.PVMobile;
  const CODE = 'AMBREN1:';
  const EVERY = 15000; // while the phone is in use
  const SOON = 1500; // after a change
  const RENEWALS = 5; // codes in a row, before you're asked whether you're still there

  const said = (err) => (typeof err === 'string' ? err : (err && err.message) || 'Something went wrong.');
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  /** "just now", "5 minutes ago", or a date. */
  function ago(t) {
    const min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min === 1 ? 'a minute ago' : `${min} minutes ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return h === 1 ? 'an hour ago' : `${h} hours ago`;
    return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'long' });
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
        if (erased) hud(`${erased.name} was erased`, 'check');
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
      if (gone.length) app.save();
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
      if (d) d.seen = Date.now();
      draw();
    }

    api.on('phones', (news) => {
      if (news.what === 'ask') {
        line = line.then(() => answer(news.n)).catch(console.error);
        return;
      }
      if (news.new) {
        hide();
        hud(`Connected to ${news.new}`, 'check');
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
      box.innerHTML = `<div class="settings-group"><div class="settings-card">
          ${
            offer
              ? `<div class="phone-code"><div class="code">${offer.svg}</div><div><ol><li>Open Ambren on your phone.</li><li>Tap <b>Connect to My Computer</b>.</li><li>Point the camera at this code.</li></ol><p>It works once, and changes by itself every two minutes. Both need to be on the same Wi-Fi. If Windows asks whether Ambren may use the network, choose Allow.</p></div></div>`
              : ''
          }
          <div class="settings-row"><div class="lbl">Connect a phone<small>${
            trouble ? `<span class="warn">${esc(trouble)}</span>` : full ? 'Three devices are connected, and that’s the most. Disconnect one first.' : 'Your prompts and links are the same on both, over your own Wi-Fi. Nothing goes over the internet.'
          }</small></div><button class="btn" data-device="${offer ? 'hide' : 'show'}"${full ? ' disabled' : ''}>${offer ? 'Hide Code' : 'Show Code'}</button></div>
        </div></div>
        ${
          connected().length
            ? `<div class="settings-group"><h3>Connected</h3><div class="settings-card">${connected()
                .map((d) => `<div class="settings-row"><div class="lbl">${esc(d.name)}<small>${d.seen ? `Last up to date ${ago(d.seen)}` : 'Not up to date yet'}</small></div><button class="btn" data-device="lost" data-id="${esc(d.id)}">I Lost It…</button><button class="btn" data-device="drop" data-id="${esc(d.id)}">Disconnect</button></div>`)
                .join('')}</div></div>`
            : ''
        }${
          devices.some((d) => d.lost)
            ? `<div class="settings-group"><h3>Lost</h3><div class="settings-card">${devices
                .filter((d) => d.lost)
                .map((d) => `<div class="settings-row"><div class="lbl">${esc(d.name)}<small>It’s cut off. If Ambren is opened on it within reach of this computer, everything in it is erased.</small></div><button class="btn" data-device="found" data-id="${esc(d.id)}">I Found It</button></div>`)
                .join('')}</div></div>`
            : ''
        }`;
    }

    async function press(b) {
      const what = b.dataset.device;
      if (what === 'show') {
        renewed = 0;
        await show();
      } else if (what === 'hide') hide();
      else if (what === 'drop') {
        const d = devices.find((x) => x.id === b.dataset.id);
        const ok = d && (await app.ask({ title: `Disconnect ${d.name}?`, message: 'It keeps the prompts and links it has, but they no longer stay the same as here. To connect it again, scan a new code.', confirm: 'Disconnect', danger: true }));
        if (!ok) return;
        try {
          await api.phones.drop(d.id, false);
        } catch (err) {
          console.error(err);
        }
        await look();
      } else if (what === 'lost') {
        const d = devices.find((x) => x.id === b.dataset.id);
        const ok = d && (await app.ask({ title: `Lost ${d.name}?`, message: 'First, use the phone’s own Find My Device: it can find, lock and erase the whole phone from anywhere. Ambren cuts the phone off now. It can only erase what Ambren has there, and only if Ambren is opened on it while it’s on your home Wi-Fi.', confirm: 'Cut Off and Erase', danger: true }));
        if (!ok) return;
        await api.phones.drop(d.id, true).catch(console.error);
        await look();
      } else if (what === 'found') {
        found = b.dataset.id;
        await api.phones.drop(found, false).catch(console.error);
        await look();
        hud('It keeps what it has. Scan a new code to connect it again', 'check');
      }
    }

    look();
    return {
      changed() {},
      targets: () => connected().map((d) => ({ id: d.id, name: d.name })),
      nameOf: (id) => (devices.find((d) => d.id === id) || { name: 'your phone' }).name,
      async send(id, parcel) {
        await Exchange.send(app, id, parcel);
        hud('Open Ambren on your phone, and it’s there', 'check');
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
    let name = 'Phone';
    let box = null;
    let busy = null; // the exchange that's going on
    let again = false;
    let timer = 0;
    let trouble = '';
    let warned = false;
    let at = Number(localStorage.getItem('exchanged')) || 0;

    async function leave(message) {
      to = '';
      delete lib().settings.exchanged[Exchange.COMPUTER];
      await app.save();
      draw();
      if (message) app.alert('Not connected any more', message);
    }

    async function erase() {
      to = '';
      localStorage.removeItem('exchanged');
      await app.erase();
    }

    /** Makes this phone and the computer the same. True when it worked. */
    function exchange() {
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
          else if (how === 'gone') await leave('Your computer disconnected this phone. Everything that was on it stays here.');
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
            hud('Update Ambren on both devices', 'warn');
          }
        }
        return false;
      })().finally(() => {
        busy = null;
        draw();
        if (again) {
          again = false;
          soon();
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
    setInterval(() => document.hidden || exchange(), EVERY);

    /** Scans a code and connects. Resolves to true when that worked. */
    function connect() {
      return new Promise((resolve) => {
        const el = document.createElement('div');
        el.className = 'scan';
        el.innerHTML = `<video playsinline muted></video><div class="frame"></div><div class="say" role="status"><strong>Scan the code</strong><span>On your computer, open Ambren, then Settings, and choose Phone.</span></div><button class="btn">Cancel</button>`;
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
          me.scanning = null;
          resolve(ok);
        };
        me.scanning = () => joining || finish(false);
        el.querySelector('.btn').addEventListener('click', () => me.scanning && me.scanning());

        async function join(code) {
          joining = true;
          app.buzz('done');
          el.querySelector('.btn').hidden = true;
          say('Connecting…', 'Keep Ambren open on your computer.');
          try {
            to = await api.computer.join(code, name);
          } catch (err) {
            finish(false);
            app.alert('Couldn’t connect', said(err));
            return;
          }
          delete lib().settings.exchanged[Exchange.COMPUTER];
          say(`Connected to ${to}`, 'Getting your prompts and links…');
          await app.save();
          const ok = await exchange();
          finish(true);
          if (ok) hud(`Connected to ${to}`, 'check');
          else if (to) app.alert('Connected, but not up to date yet', `${trouble} It tries again by itself.`);
          draw();
        }
        const found = (text) => {
          if (over || joining) return true;
          if (!text.startsWith(CODE)) {
            say('That’s another kind of code', 'On your computer, open Ambren, then Settings, and choose Phone.');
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
            app.alert('Can’t use the camera', err && err.name === 'NotAllowedError' ? 'Allow the camera for Ambren: open your phone’s settings, then Apps, Ambren, Permissions.' : 'The camera didn’t start. Close other apps that use it, and try again.');
          }
        );
      });
    }

    function draw() {
      if (!box) return;
      const state = !to
        ? ''
        : busy
          ? 'Comparing with your computer…'
          : trouble
            ? `${trouble}${/versions/.test(trouble) ? '' : ' What you change is passed on as soon as both are on the same Wi-Fi.'}`
            : `Up to date ${at ? ago(at) : 'soon'}`;
      box.innerHTML = to
        ? `<div class="settings-group"><div class="settings-card">
            <div class="settings-row"><div class="lbl">${esc(to)}<small><i class="link-dot ${trouble ? 'warn' : 'on'}"></i>${esc(state)}</small></div><button class="btn" data-device="now"${busy ? ' disabled' : ''}>Update Now</button></div>
            <div class="settings-row"><div class="lbl">Disconnect<small>What’s on this phone stays here.</small></div><button class="btn" data-device="leave">Disconnect</button></div>
          </div></div>`
        : `<div class="settings-group"><div class="settings-card">
            <div class="settings-row"><div class="lbl">Not connected<small>Connect to the Ambren on your computer, and your prompts and links are the same on both. It goes over your own Wi-Fi, not over the internet.</small></div><button class="btn btn-primary" data-device="connect">Connect</button></div>
          </div></div>`;
    }

    async function press(b) {
      const what = b.dataset.device;
      if (what === 'connect') await connect();
      else if (what === 'now') await exchange();
      else if (what === 'leave') {
        if (!(await app.ask({ title: `Disconnect from ${to}?`, message: 'Your prompts and links stay on both, but changes no longer go from one to the other. To connect again, scan a new code.', confirm: 'Disconnect', danger: true }))) return;
        await Promise.race([busy, sleep(5000)]);
        await api.computer.leave().catch(console.warn);
        await leave();
      }
    }

    /** The first time: connect, or begin with nothing. Resolves when that's decided. */
    function hello() {
      return new Promise((resolve) => {
        const el = document.createElement('div');
        el.className = 'phone-hello';
        el.innerHTML = `${I.compose}<h1>Welcome to Ambren</h1><p>Your prompts and links, always with you. Connect to your computer to have the same ones here.</p>
          <button class="btn btn-primary" data-hello="connect">Connect to My Computer</button><button class="btn" data-hello="alone">Use on Its Own</button>`;
        document.getElementById('overlay-root').append(el);
        el.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-hello]');
          if (!b || (b.dataset.hello === 'connect' && !(await connect()))) return;
          el.classList.add('closing');
          setTimeout(() => el.remove(), 260);
          resolve();
        });
      });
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
        if (Exchange.waiting(app, id).some((p) => p.id === parcel.id)) hud('Waiting for your computer', 'clock');
        else hud('Ready to paste on your computer', 'check');
      },
      changed: () => to && soon(),
      mount(el) {
        box = el;
        draw();
      },
      unmount: () => (box = null),
      press,
      hello,
      exchange,
      called: (n) => (name = n || name)
    };
    return me;
  }

  /** What a browser without the app has: nothing to connect. */
  const none = { changed() {}, mount() {}, unmount() {}, press() {}, targets: () => [], nameOf: () => '' };

  window.PVDevices = { create: (app) => (app.api.computer ? phone(app) : app.api.phones ? computer(app) : none) };
})();
