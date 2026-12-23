/*
 * Slow moving color behind the home screen. It's drawn very small and stretched, which makes it soft
 * and costs next to nothing. The colors are strong here and faded in the styles, or you'd see steps. It stands still while you type, when the window is in the background,
 * after a while without you, and for good on a computer that can't keep up.
 */
(function () {
  'use strict';

  const { calm } = window.PVMotion;
  const W = 64;
  const H = 40;
  const TICK = 80; // ms between two pictures
  const LATE = 220; // slower than this on average is too much for this computer
  const TYPING = 4000;
  const ALONE = 60000;
  const dark = matchMedia('(prefers-color-scheme: dark)');

  /** "#rrggbb" turned around the color wheel, as "r, g, b". */
  function turned(hex, degrees) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const most = Math.max(r, g, b);
    const d = most - Math.min(r, g, b);
    const l = most - d / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d ? 0 : most === r ? ((g - b) / d + 6) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const c = (n) => {
      const k = (n + h * 2 + degrees / 30 + 12) % 12;
      return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [c(0), c(8), c(4)].join(', ');
  }

  // Where each one drifts around, how far, how long a round takes (seconds), its size and its color.
  const BLOBS = [
    { x: 0.16, y: 0.12, far: 0.13, round: 47, r: 0.62, hue: 0 },
    { x: 0.86, y: 0.2, far: 0.12, round: 61, r: 0.55, hue: 42 },
    { x: 0.7, y: 0.92, far: 0.16, round: 53, r: 0.6, hue: -38 },
    { x: 0.2, y: 0.9, far: 0.14, round: 71, r: 0.5, hue: 75 }
  ];

  /** wanted() says whether there should be any. */
  function create(wanted) {
    const app = document.getElementById('app');
    const canvas = document.createElement('canvas');
    canvas.id = 'glow';
    canvas.width = W;
    canvas.height = H;
    canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
    app.prepend(canvas);
    const c = canvas.getContext('2d');
    let time = Math.random() * 100; // seconds of moving so far
    let running = false;
    let tired = false;
    let typed = -TYPING;
    let seen = 0;
    let last = 0;
    let gaps = [];

    function draw() {
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      c.clearRect(0, 0, W, H);
      BLOBS.forEach((b) => {
        const a = (time / b.round) * 2 * Math.PI;
        const x = (b.x + b.far * Math.cos(a)) * W;
        const y = (b.y + b.far * Math.sin(a * 1.3)) * H;
        const g = c.createRadialGradient(x, y, 0, x, y, b.r * W);
        const color = turned(/^#[0-9a-f]{6}$/i.test(accent) ? accent : '#007aff', b.hue);
        g.addColorStop(0, `rgba(${color}, 0.9)`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      });
    }

    const moving = (t) => !canvas.hidden && !tired && !calm.matches && app.classList.contains('at-home') && document.hasFocus() && !document.hidden && t - typed > TYPING && t - seen < ALONE;

    function step(t) {
      if (!moving(t)) {
        running = false;
        return;
      }
      const gap = t - last;
      last = t;
      time += Math.min(gap, 200) / 1000;
      gaps.push(gap);
      if (gaps.length > 40) {
        tired = gaps.reduce((a, b) => a + b) / gaps.length > LATE;
        gaps = [];
      }
      draw();
      setTimeout(() => requestAnimationFrame(step), TICK);
    }

    function wake() {
      const t = performance.now();
      seen = t;
      if (running || !moving(t)) return;
      running = true;
      gaps = [];
      last = t;
      requestAnimationFrame(step);
    }

    window.addEventListener('input', () => (typed = performance.now()), true);
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('focus', wake);
    dark.addEventListener('change', () => update());

    /** Looks again at whether it should be there, and in which colors. */
    function update() {
      canvas.hidden = !wanted(dark.matches);
      if (canvas.hidden) return;
      draw();
      wake();
    }

    return {
      update,
      get running() {
        return running;
      }
    };
  }

  window.PVGlow = { create, turned };
})();
