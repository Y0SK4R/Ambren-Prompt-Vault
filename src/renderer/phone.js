/*
 * What's different on a phone: room for the camera and the keyboard, swiping rows, pulling down to
 * search, holding for a menu, and the camera that reads the code on the computer. On Windows none of
 * this does anything.
 */
(function () {
  'use strict';

  const { spring } = window.PVMotion;
  const root = document.documentElement;
  const on = /Android/.test(navigator.userAgent);
  // A phone on its side, a tablet and Samsung DeX have room for the list and a prompt next to each other.
  const narrow = matchMedia('(max-width: 699px)');
  const slim = () => on && narrow.matches;
  const listeners = {}; // 'room', 'shared', 'shape'
  const tell = (what, value) => listeners[what] && listeners[what](value);

  if (on) {
    const fit = () => root.classList.toggle('slim', slim());
    root.classList.add('android');
    fit();
    narrow.addEventListener('change', () => {
      fit();
      tell('shape');
    });
  }

  /** Called by AmbrenPlugin.kt. */
  window.PVPhone = (what, value) => {
    if (what === 'room') setRoom(value);
    else tell(what, value);
  };

  /** How much room Android's own bars and the camera take: "top,right,bottom,left,keyboard". */
  function setRoom(text) {
    const [top, right, bottom, left, keyboard] = String(text).split(',').map((n) => Number(n) || 0);
    Object.entries({ top, right, bottom, left }).forEach(([side, n]) => root.style.setProperty(`--room-${side}`, `${n}px`));
    root.classList.toggle('keyboard', keyboard > 0);
    tell('room');
  }

  /* ---------- light and dark ---------- */

  const night = matchMedia('(prefers-color-scheme: dark)');
  let sheetsDone = new Map(); // a rule about the dark -> how it was

  /** On Windows the window itself is told to be light or dark. Here the page does it. True when it's dark. */
  function dress(theme) {
    const visit = (rules) =>
      [...rules].forEach((r) => {
        if (r.media && /prefers-color-scheme: dark/.test(sheetsDone.get(r) || r.media.mediaText)) {
          if (!sheetsDone.has(r)) sheetsDone.set(r, r.media.mediaText);
          r.media.mediaText = theme === 'dark' ? 'all' : theme === 'light' ? 'not all' : sheetsDone.get(r);
        }
      });
    sheetsDone = new Map([...sheetsDone].filter(([r]) => r.parentStyleSheet));
    [...document.styleSheets, ...document.adoptedStyleSheets].forEach((s) => {
      try {
        visit(s.cssRules);
      } catch (err) {
        console.warn(err); // opened as a file, in a browser
      }
    });
    root.style.colorScheme = theme === 'system' ? '' : theme;
    return theme === 'system' ? night.matches : theme === 'dark';
  }

  /* ---------- fingers ---------- */

  const at = (e) => ({ x: e.touches[0].clientX, y: e.touches[0].clientY });

  /**
   * Swiping a row: to the right does one thing, to the left shows two buttons. `row(el)` says what
   * they are: { id, right: { icon, label }, left: [{ icon, label, danger, action }], act() }, or null.
   */
  function swipe(list, { row, buzz }) {
    const DONE = 76; // far enough to the right
    const WIDE = 148; // the two buttons
    let now = null; // the row that's away from its place
    let start = null;

    function close(jump) {
      if (!now) return;
      const it = now;
      now = null;
      it.back.classList.remove('open');
      it.x.to(0, {
        response: 0.3,
        jump,
        done() {
          it.back.remove();
          it.el.classList.remove('swiping');
        }
      });
    }

    function open(el) {
      const what = row(el);
      if (!what) return null;
      close(true);
      const back = document.createElement('div');
      back.className = 'swipe';
      back.style.top = el.style.top;
      back.style.height = el.offsetHeight + 'px';
      back.innerHTML = `<span class="swipe-right">${what.right.icon}<b>${what.right.label}</b></span><span class="swipe-left">${what.left.map((b, i) => `<button data-swipe="${i}"${b.danger ? ' class="danger"' : ''} aria-label="${b.label}">${b.icon}<b>${b.label}</b></button>`).join('')}</span>`;
      back.addEventListener('click', (e) => {
        const b = e.target.closest('[data-swipe]');
        if (!b) return;
        close(true);
        what.left[Number(b.dataset.swipe)].action();
      });
      list.prepend(back);
      el.classList.add('swiping');
      const x = spring(0, (n) => {
        el.style.translate = n ? `${n}px 0` : '';
        back.dataset.side = n > 0 ? 'right' : 'left';
      });
      now = { el, back, what, x, armed: false };
      return now;
    }

    list.addEventListener(
      'touchstart',
      (e) => {
        const el = e.target.closest('.row');
        if (now && now.el !== el && !e.target.closest('.swipe')) {
          close();
          // This tap only puts it back.
          start = { spent: true };
          return;
        }
        start = el && e.touches.length === 1 ? { ...at(e), el, from: now ? now.x.x : 0, t: e.timeStamp } : null;
      },
      { passive: true }
    );
    list.addEventListener(
      'touchmove',
      (e) => {
        if (!start || start.spent) return;
        const { x, y } = at(e);
        const [dx, dy] = [x - start.x, y - start.y];
        if (!start.on) {
          if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) start = null;
          if (!start || Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
          if (document.querySelector('.menu:not(.closing)') || (!now && !open(start.el))) {
            start = null;
            return;
          }
          start.on = true;
          start.x = x;
        }
        if (!now) return;
        e.preventDefault();
        let to = start.from + x - start.x;
        if (to > DONE) to = DONE + (to - DONE) * 0.35;
        if (to < -WIDE) to = -WIDE + (to + WIDE) * 0.3;
        now.x.set(to);
        const armed = to >= DONE;
        if (armed !== now.armed) {
          now.armed = armed;
          now.back.classList.toggle('armed', armed);
          if (armed) buzz('tap');
        }
        start.last = { x, t: e.timeStamp };
      },
      { passive: false }
    );
    const end = (e) => {
      const s = start;
      start = null;
      if (!s || !s.on || !now) return;
      const { what, x, armed } = now;
      if (e.type === 'touchend' && armed) {
        close();
        what.act();
      } else if (e.type === 'touchend' && x.x < (s.from ? -WIDE * 0.8 : -WIDE * 0.35)) {
        now.back.classList.add('open');
        x.to(-WIDE, { response: 0.3 });
      } else close();
    };
    list.addEventListener('touchend', end);
    list.addEventListener('touchcancel', end);
    // A tap that puts a row back, or ends a swipe, doesn't open anything.
    list.addEventListener(
      'click',
      (e) => {
        if (now && !e.target.closest('.swipe')) {
          close();
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true
    );
    list.addEventListener('scroll', () => close(true), { passive: true });
    return { close };
  }

  /** Pulling down what's already at the top. */
  function pull(scroller, { icon, label, buzz, act }) {
    const FAR = 64;
    const bubble = document.createElement('div');
    bubble.className = 'pull';
    bubble.innerHTML = `${icon}<span>${label}</span>`;
    scroller.before(bubble);
    let start = null;
    let armed = false;
    const y = spring(0, (n) => {
      scroller.style.translate = n ? `0 ${n}px` : '';
      bubble.style.setProperty('--pull', Math.min(1, n / FAR));
      bubble.style.translate = `0 ${n * 0.5}px`;
      bubble.hidden = n < 1;
    });
    y.set(0);
    const arm = (is) => {
      if (is === armed) return;
      armed = is;
      bubble.classList.toggle('armed', is);
      if (is) buzz('tap');
    };
    scroller.addEventListener('touchstart', (e) => (start = scroller.scrollTop <= 0 && e.touches.length === 1 ? at(e) : null), { passive: true });
    scroller.addEventListener(
      'touchmove',
      (e) => {
        if (!start) return;
        const now = at(e);
        const [dx, dy] = [now.x - start.x, now.y - start.y];
        if (!start.on) {
          if (Math.abs(dx) > 9 || dy < -4 || scroller.scrollTop > 0) start = null;
          if (!start || dy < 6) return;
          start.on = true;
          start.y = now.y;
          return;
        }
        if (e.cancelable) e.preventDefault();
        const far = Math.max(0, dy);
        y.set((far * 150) / (150 + far * 0.75));
        arm(y.x >= FAR);
      },
      { passive: false }
    );
    const end = (e) => {
      const go = start && start.on && armed && e.type === 'touchend';
      start = null;
      arm(false);
      y.to(0, { response: 0.32 });
      if (go) act();
    };
    scroller.addEventListener('touchend', end);
    scroller.addEventListener('touchcancel', end);
  }

  /** Holding opens the menu that a right click opens on Windows, with a tap in the hand. */
  function hold(buzz) {
    let timer = 0;
    let from = null;
    let held = 0; // when a menu last came this way
    let spent = false;
    document.addEventListener(
      'touchstart',
      (e) => {
        clearTimeout(timer);
        spent = false;
        if (e.touches.length !== 1 || e.target.closest('input, textarea, .menu, video')) return;
        const { target } = e;
        from = at(e);
        timer = setTimeout(() => {
          held = Date.now();
          const heard = target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: from.x, clientY: from.y }));
          if (document.querySelector('.menu:not(.closing)') && !heard) {
            spent = true;
            buzz('hold');
          }
        }, 430);
      },
      { passive: true, capture: true }
    );
    document.addEventListener('touchmove', (e) => from && Math.hypot(at(e).x - from.x, at(e).y - from.y) > 9 && clearTimeout(timer), { passive: true, capture: true });
    ['touchend', 'touchcancel'].forEach((t) => document.addEventListener(t, () => clearTimeout(timer), true));
    // Android sends one of its own, a bit later. A right click with a mouse is just that.
    window.addEventListener(
      'contextmenu',
      (e) => {
        if (!e.isTrusted || e.pointerType === 'mouse' || e.target.closest('input, textarea')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
    // Letting go after holding isn't a tap.
    ['mousedown', 'click'].forEach((t) =>
      window.addEventListener(
        t,
        (e) => {
          if (!spent || Date.now() - held > 5000) return;
          if (t === 'click') spent = false;
          e.preventDefault();
          e.stopImmediatePropagation();
        },
        true
      )
    );
  }

  /* ---------- the camera ---------- */

  let reader = null;
  /** Reads codes. Only loaded when it's needed. */
  const load = () =>
    (reader =
      reader ||
      new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'jsqr.js';
        s.onload = () => resolve(window.jsQR);
        s.onerror = reject;
        document.head.append(s);
      }));

  /**
   * Looks for a code with the camera. `found(text)` returns true when it's the right one; `video` shows
   * the picture. Resolves to a function that stops it. A whole prompt has small dots, and needs `fine`.
   */
  async function camera(video, found, fine) {
    const read = load();
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: fine ? 1920 : 1280 }, height: { ideal: fine ? 1920 : 1280 } }, audio: false });
    let live = true;
    const stop = () => {
      live = false;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
    video.srcObject = stream;
    await video.play();
    const jsQR = await read;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const look = () => {
      if (!live) return;
      const { videoWidth: w, videoHeight: h } = video;
      if (w && h) {
        // The middle, where the frame is.
        const side = Math.min(w, h);
        const size = Math.min(fine ? 1280 : 720, side);
        canvas.width = canvas.height = size;
        ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
        const code = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, { inversionAttempts: 'dontInvert' });
        if (code && code.data && found(code.data)) {
          stop();
          return;
        }
      }
      setTimeout(look, 90);
    };
    look();
    return stop;
  }

  window.PVMobile = { on, slim, night, dress, setRoom, swipe, pull, hold, camera, listen: (what, f) => (listeners[what] = f) };
})();
