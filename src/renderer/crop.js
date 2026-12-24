/*
 * Choosing the part of a picture that goes in the round frame. Drag to move it; zoom with the wheel, the
 * slider, two fingers, or + and -. `at` is { x, y, zoom }: the middle of the frame as a part of the
 * picture, and how much larger it is than when it just fills the frame.
 */
(function () {
  'use strict';

  const SIZE = 192; // how large it's kept
  const MOST = 6; // how far you can zoom in
  const PAD = 26; // around the frame, where you see what falls off

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /** A canvas with the picture, small enough to keep, upright, and white behind what's see-through. */
  async function load(from) {
    const image = await createImageBitmap(typeof from === 'string' ? await (await fetch(from)).blob() : from);
    const { width: w, height: h } = image;
    const scale = Math.min(1, Math.max(600 / Math.min(w, h), 1600 / Math.max(w, h)), 8000 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas;
  }

  function normalize(at) {
    const ok = at && [at.x, at.y, at.zoom].every(Number.isFinite);
    return ok ? { x: clamp(at.x, 0, 1), y: clamp(at.y, 0, 1), zoom: clamp(at.zoom, 1, MOST) } : { x: 0.5, y: 0.5, zoom: 1 };
  }

  /** `openSheet` as in app.js. Resolves to { picture, whole, at }, or null when it was cancelled. */
  async function open(openSheet, from, start) {
    const image = await load(from);
    const { width: w, height: h } = image;
    let at = normalize(start);
    /** How many pixels of the picture fit in the frame. */
    const span = () => Math.min(w, h) / at.zoom;
    const fit = () => {
      const half = span() / 2;
      at.x = clamp(at.x, half / w, 1 - half / w);
      at.y = clamp(at.y, half / h, 1 - half / h);
    };
    fit();

    const r = await openSheet({
      html: tr`<h2>Your picture</h2><p>Drag it to the part you like.</p>
        <div class="crop" tabindex="0" role="application" aria-label="Picture. Arrow keys move it, plus and minus zoom"><canvas></canvas><i></i></div>
        <div class="slider crop-zoom"><span>−</span><input type="range" min="0" max="100" value="0" aria-label="Zoom" /><span>+</span></div>`,
      actions: [{ label: tr('Cancel'), value: null }, { label: tr('Save'), value: 'ok', primary: true }],
      onMount(sheet) {
        const box = sheet.querySelector('.crop');
        const canvas = box.querySelector('canvas');
        const range = sheet.querySelector('input');
        const c = canvas.getContext('2d');
        const frame = () => box.clientWidth - 2 * PAD;
        const draw = () => {
          fit();
          const size = box.clientWidth;
          const sharp = window.devicePixelRatio || 1;
          if (canvas.height !== Math.round(size * sharp)) canvas.width = canvas.height = Math.round(size * sharp);
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.clearRect(0, 0, canvas.width, canvas.height);
          const k = (frame() / span()) * sharp;
          c.imageSmoothingQuality = 'high';
          c.setTransform(k, 0, 0, k, canvas.width / 2 - at.x * w * k, canvas.height / 2 - at.y * h * k);
          c.drawImage(image, 0, 0);
          range.value = (Math.log(at.zoom) / Math.log(MOST)) * 100;
          range.setAttribute('aria-valuetext', `${Math.round(at.zoom * 100)}%`);
        };
        const move = (dx, dy) => {
          at.x -= (dx * span()) / frame() / w;
          at.y -= (dy * span()) / frame() / h;
          draw();
        };
        /** Zooms, and keeps the spot at (px, py) from the middle where it is. */
        const zoom = (to, px = 0, py = 0) => {
          const before = span();
          at.zoom = clamp(to, 1, MOST);
          const d = (before - span()) / frame();
          at.x += (px * d) / w;
          at.y += (py * d) / h;
          draw();
        };
        const fingers = new Map();
        const middle = () => {
          const all = [...fingers.values()];
          const b = box.getBoundingClientRect();
          const x = all.reduce((s, f) => s + f.x, 0) / all.length;
          const y = all.reduce((s, f) => s + f.y, 0) / all.length;
          return { x: x - b.left - b.width / 2, y: y - b.top - b.height / 2, apart: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 };
        };
        box.addEventListener('pointerdown', (e) => {
          if (e.button || fingers.size > 1) return;
          e.preventDefault();
          box.focus({ preventScroll: true });
          box.setPointerCapture(e.pointerId);
          fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          box.classList.add('held');
        });
        box.addEventListener('pointermove', (e) => {
          if (!fingers.has(e.pointerId)) return;
          const was = middle();
          fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const now = middle();
          move(now.x - was.x, now.y - was.y);
          if (was.apart && now.apart) zoom((at.zoom * now.apart) / was.apart, now.x, now.y);
        });
        const up = (e) => {
          fingers.delete(e.pointerId);
          if (!fingers.size) box.classList.remove('held');
        };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => box.addEventListener(t, up));
        box.addEventListener(
          'wheel',
          (e) => {
            e.preventDefault();
            const b = box.getBoundingClientRect();
            zoom(at.zoom * Math.exp(-clamp(e.deltaY, -120, 120) / 480), e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
          },
          { passive: false }
        );
        box.addEventListener('keydown', (e) => {
          const step = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
          if (step) move(...step);
          else if (e.key === '+' || e.key === '=') zoom(at.zoom * 1.1);
          else if (e.key === '-') zoom(at.zoom / 1.1);
          else return;
          e.preventDefault();
        });
        range.addEventListener('input', () => zoom(MOST ** (range.value / 100)));
        draw();
        requestAnimationFrame(draw); // once it has its size
        box.focus({ preventScroll: true });
        return () => at;
      }
    });
    if (!r) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    const s = span();
    // Smaller in steps, so that a large part stays sharp.
    let src = image;
    let [sx, sy, sw] = [at.x * w - s / 2, at.y * h - s / 2, s];
    while (sw > SIZE * 2) {
      const half = document.createElement('canvas');
      half.width = half.height = Math.round(sw / 2);
      const x = half.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, sx, sy, sw, sw, 0, 0, half.width, half.width);
      [src, sx, sy, sw] = [half, 0, 0, half.width];
    }
    c.drawImage(src, sx, sy, sw, sw, 0, 0, SIZE, SIZE);
    return { picture: canvas.toDataURL('image/jpeg', 0.86), whole: image.toDataURL('image/jpeg', 0.8), at };
  }

  window.PVCrop = { open };
})();
