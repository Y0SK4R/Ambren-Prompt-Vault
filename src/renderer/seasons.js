/*
 * Seasonal looks: a little snow in December, and so on. Drawn behind the words.
 * It rests while you type, when the window is in the background, and after a while without you.
 */
(function () {
  'use strict';

  const { calm } = window.PVMotion;
  const FRAME = 1000 / 24;
  const TYPING = 4000;
  const ALONE = 60000;
  const between = (a, b) => a + Math.random() * (b - a);

  // How many per million pixels, how fast they fall (pixels per second), and what each looks like.
  const KINDS = {
    snow: {
      many: 42,
      speed: [16, 42],
      make: () => ({ r: between(1.4, 3.8) }),
      draw(c, f) {
        c.beginPath();
        c.arc(0, 0, f.r, 0, 7);
        c.fill();
      }
    },
    blossom: {
      many: 20,
      speed: [18, 34],
      make: () => ({ r: between(3.5, 6) }),
      draw(c, f) {
        c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(f.turn * 1.7)));
        c.beginPath();
        c.moveTo(0, -f.r);
        c.bezierCurveTo(f.r, -f.r * 0.7, f.r * 0.8, f.r * 0.7, 0, f.r);
        c.bezierCurveTo(-f.r * 0.8, f.r * 0.7, -f.r, -f.r * 0.7, 0, -f.r);
        c.fill();
      }
    },
    fireflies: {
      many: 16,
      speed: [-9, 9],
      make: () => ({ r: between(1.6, 2.6) }),
      draw(c, f, t) {
        c.globalAlpha *= 0.15 + 0.85 * Math.max(0, Math.sin(t / 900 + f.phase * 3)) ** 2;
        c.shadowBlur = 12;
        c.shadowColor = c.fillStyle;
        c.beginPath();
        c.arc(0, 0, f.r, 0, 7);
        c.fill();
      }
    },
    leaves: {
      many: 15,
      speed: [20, 40],
      make: () => ({ r: between(5, 8) }),
      draw(c, f) {
        c.scale(1, 0.4 + 0.6 * Math.abs(Math.cos(f.turn * 1.3)));
        c.beginPath();
        c.moveTo(-f.r, 0);
        c.quadraticCurveTo(0, -f.r * 0.85, f.r, 0);
        c.quadraticCurveTo(0, f.r * 0.85, -f.r, 0);
        c.fill();
      }
    }
  };

  /** season() gives one of KINDS for today, or null for none. */
  function create(season) {
    const canvas = document.createElement('canvas');
    canvas.id = 'season';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true; // costs nothing while it rests
    document.getElementById('app').prepend(canvas);
    const c = canvas.getContext('2d');
    let kind = null;
    let flakes = [];
    let running = false;
    let last = 0;
    let typed = -TYPING;
    let seen = 0;

    function flake(anywhere) {
      const k = KINDS[kind];
      const h = window.innerHeight;
      return { ...k.make(), x: between(-20, window.innerWidth + 20), y: anywhere || k.speed[0] < 0 ? between(0, h) : -12, fall: between(...k.speed), phase: between(0, 7), sway: between(6, 18), turn: between(0, 7), alpha: between(0.45, 1) };
    }

    const wanted = (t) => !!kind && !calm.matches && document.hasFocus() && !document.hidden && t - typed > TYPING && t - seen < ALONE;

    function step(t) {
      const show = wanted(t);
      canvas.classList.toggle('on', show);
      if (!show && t - last > 1200) {
        running = false; // faded out by now
        canvas.hidden = true;
        return;
      }
      requestAnimationFrame(step);
      if (!show || t - last < FRAME) return;
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const scale = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
      }
      const many = Math.round((KINDS[kind].many * w * h) / 1e6);
      while (flakes.length < many) flakes.push(flake(true));
      flakes.length = many;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.clearRect(0, 0, w, h);
      c.fillStyle = getComputedStyle(canvas).color; // follows light and dark
      flakes.forEach((f, i) => {
        f.y += f.fall * dt;
        f.turn += dt * 0.8;
        const x = f.x + Math.sin(t / 1600 + f.phase) * f.sway;
        c.save();
        c.globalAlpha = f.alpha;
        c.translate(x, f.y);
        c.rotate(f.turn);
        KINDS[kind].draw(c, f, t);
        c.restore();
        if (f.y > h + 14 || f.y < -14) flakes[i] = flake(false);
      });
    }

    function wake() {
      const t = performance.now();
      seen = t;
      if (running || !wanted(t)) return;
      running = true;
      canvas.hidden = false;
      last = t;
      requestAnimationFrame(step);
    }

    window.addEventListener('input', () => (typed = performance.now()), true);
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('focus', wake);

    return {
      /** Looks again at which season it is. */
      update() {
        const next = season();
        if (next === kind) return;
        flakes = [];
        kind = next;
        canvas.dataset.kind = kind || '';
        if (kind) wake();
      },
      get running() {
        return running;
      }
    };
  }

  window.PVSeasons = { create };
})();
