/*
 * Motion: springs that start from what's on the screen, keep their speed and can be
 * redirected at any moment. With reduced motion turned on they jump straight to the end.
 */
(function () {
  'use strict';

  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /** paint(value) draws it. `eps` is the difference that can't be seen (0.1 for pixels, less for opacity and scale). */
  function spring(x, paint, eps = 0.1) {
    let v = 0; // speed per second
    let target = x;
    let damping = 1; // 1 settles without bouncing
    let response = 0.35; // seconds; lower is snappier
    let done = null;
    let frame = 0;
    let last = 0;

    function step(now) {
      let dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = (2 * Math.PI) / response;
      for (; dt > 1e-6; dt -= 0.004) {
        const h = Math.min(0.004, dt);
        v += (-w * w * (s.x - target) - 2 * damping * w * v) * h;
        s.x += v * h;
      }
      const settled = Math.abs(s.x - target) < eps && Math.abs(v) < eps * 10;
      if (settled) {
        s.x = target;
        v = 0;
      }
      frame = settled ? 0 : requestAnimationFrame(step);
      paint(s.x);
      if (settled) finish();
    }
    function finish() {
      const f = done;
      done = null;
      if (f) f();
    }

    const s = {
      x,
      get target() {
        return target;
      },
      get moving() {
        return !!frame;
      },
      to(t, o = {}) {
        if (o.jump || calm.matches) {
          s.set(t);
          if (o.done) o.done();
          return;
        }
        target = t;
        damping = o.damping || 1;
        response = o.response || 0.35;
        done = o.done || null;
        if (o.speed != null) v = o.speed;
        if (!frame) {
          last = performance.now();
          frame = requestAnimationFrame(step);
        }
      },
      set(value) {
        cancelAnimationFrame(frame);
        frame = 0;
        v = 0;
        done = null;
        s.x = target = value;
        paint(value);
      }
    };
    return s;
  }

  /** Follows a pointer to know how fast it was going when it let go. */
  function tracker() {
    const points = [];
    return {
      add(e) {
        points.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
        while (e.timeStamp - points[0].t > 90) points.shift();
      },
      speed(e) {
        const a = points[0];
        const b = points[points.length - 1];
        if (!a || a.t === b.t || e.timeStamp - b.t > 80) return { x: 0, y: 0 };
        const s = (b.t - a.t) / 1000;
        return { x: (b.x - a.x) / s, y: (b.y - a.y) / s };
      }
    };
  }

  /** How far something with this speed would still glide. */
  const glide = (speed) => speed * 0.099;

  // How the icon of a button moves when you click it. Each move says what the button does.
  const turn = (degrees) => [{ rotate: '0deg' }, { rotate: `${degrees}deg` }];
  const pop = [{ transform: 'none' }, { transform: 'scale(0.78)', offset: 0.25 }, { transform: 'scale(1.16)', offset: 0.6 }, { transform: 'none' }];
  const hop = [{ transform: 'none' }, { transform: 'translateY(-3px) scale(0.96, 1.06)', offset: 0.35 }, { transform: 'translateY(0.5px) scale(1.06, 0.94)', offset: 0.7 }, { transform: 'none' }];
  const shake = [0, -14, 11, -7, 4, 0].map((d) => ({ rotate: `${d}deg` }));
  const MOVES = {
    settings: turn(90),
    'dock-new': turn(90),
    recent: turn(360),
    home: hop,
    all: hop,
    favorites: [{ rotate: '0deg', transform: 'none' }, { rotate: '40deg', transform: 'scale(1.2)', offset: 0.5 }, { rotate: '72deg', transform: 'none' }],
    links: shake,
    search: shake,
    trash: shake,
    archive: hop
  };
  MOVES['toggle-fav'] = MOVES.favorites;
  MOVES['home-arrange'] = MOVES.links;

  function nudge(button, what) {
    const icon = button.querySelector('.icon');
    if (!icon || calm.matches) return;
    icon.getAnimations().forEach((a) => a.effect.getKeyframes && a.id === 'nudge' && a.cancel());
    icon.animate(MOVES[what] || pop, { duration: 380, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', id: 'nudge' });
  }

  window.PVMotion = { spring, tracker, glide, calm, nudge };
})();
