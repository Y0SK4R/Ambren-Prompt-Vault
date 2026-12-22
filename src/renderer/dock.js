/*
 * The dock: one piece of glass that changes shape for what you're doing. This file knows how it
 * moves (shapes, the sliding highlight, dragging rows onto it, messages); app.js decides what it does.
 */
(function () {
  'use strict';

  const { spring, tracker, glide, calm } = window.PVMotion;
  const I = window.ICONS;
  const MODES = ['places', 'search', 'fill', 'drop', 'note', 'voice'];

  /** onPlace(id): a place was picked. */
  function create({ wrap, layer, onPlace }) {
    const root = wrap.querySelector('#dock');
    const live = document.getElementById('live');
    const panes = {};
    let mode = 'places';
    let rest = 'places'; // the shape to return to after a message or a drag
    let place = null;
    let typing = false; // since the last time the mouse moved
    let side = 'bottom';
    const upright = () => side !== 'bottom';

    MODES.forEach((m) => {
      const el = root.querySelector(`[data-pane="${m}"]`);
      el.inert = m !== mode;
      panes[m] = {
        el,
        show: spring(m === mode ? 1 : 0, (o) => {
          el.style.opacity = o;
          el.style.transform = `translate(var(--pane-x), var(--pane-y)) scale(${0.9 + 0.1 * o})`;
          el.style.filter = o < 0.97 ? `blur(${(1 - o) * 7}px)` : '';
          el.style.visibility = o < 0.02 && el.inert ? 'hidden' : 'visible';
        }, 0.004)
      };
      panes[m].show.set(m === mode ? 1 : 0);
    });

    const width = spring(0, (v) => (root.style.width = v + 'px'));
    const height = spring(60, (v) => {
      root.style.height = v + 'px';
      if (upright()) paintRoot();
    });
    const away = spring(0, (p) => {
      paintRoot();
      root.style.opacity = 1 - p;
      root.style.visibility = p > 0.98 ? 'hidden' : '';
    }, 0.004);
    // On a side, the tall shapes stand in the middle and the wide ones come down to the bottom.
    const middle = spring(0, () => paintRoot(), 0.002);
    function paintRoot() {
      const y = upright() ? (-middle.x * (window.innerHeight - 36 - height.x)) / 2 : calm.matches ? 0 : away.x * 92;
      root.style.transform = y ? `translateY(${y}px)` : '';
    }

    function fit(jump) {
      width.to(panes[mode].el.offsetWidth, { response: 0.36, jump });
      height.to(panes[mode].el.offsetHeight, { response: 0.36, jump });
      middle.to(upright() && (mode === 'places' || mode === 'drop') ? 1 : 0, { response: 0.36, jump });
    }

    function setMode(m) {
      mode = m;
      panes[m].el.style.visibility = 'visible'; // so that it can take the focus right away
      MODES.forEach((k) => {
        panes[k].el.inert = k !== m;
        panes[k].show.to(k === m ? 1 : 0, { response: k === m ? 0.32 : 0.2 });
      });
      fit();
      away.to(0);
    }

    /** Back to the resting shape: the places, or the search if that's open. */
    function settle() {
      setMode(rest);
      if (typing && rest === 'places' && !upright()) away.to(1);
      if (rest === 'search' && (!document.activeElement || document.activeElement === document.body)) root.querySelector('#search').focus();
    }

    /* ---------- places and their sliding highlight ---------- */

    const pane = panes.places.el;
    const thumb = pane.querySelector('.dock-thumb');
    const buttons = Array.from(pane.querySelectorAll('[data-place]'));
    const paintThumb = () => {
      thumb.style.transform = `translate${upright() ? 'Y' : 'X'}(${tx.x}px) scale(${lift.x})`;
      thumb.style.width = upright() ? '' : tw.x + 'px';
      thumb.style.height = upright() ? tw.x + 'px' : '';
    };
    // Places are in a row or, on a side, in a column.
    const start = (b) => (upright() ? b.offsetTop : b.offsetLeft);
    const size = (b) => (upright() ? b.offsetHeight : b.offsetWidth);
    const tx = spring(0, () => paintThumb());
    const tw = spring(0, () => paintThumb());
    const lift = spring(1, () => paintThumb(), 0.004);
    const shown = spring(0, (o) => (thumb.style.opacity = o), 0.004);
    let slide = null;

    function markPlace(b) {
      buttons.forEach((x) => (x === b ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current')));
    }

    function drawPlace(o = {}) {
      if (slide && slide.on) return;
      const b = buttons.find((x) => x.dataset.place === place);
      markPlace(b);
      if (b) {
        const jump = o.jump || shown.x < 0.05;
        tx.to(start(b), { ...o, jump });
        tw.to(size(b), { jump });
      }
      shown.to(b ? 1 : 0, { response: 0.25, jump: o.jump });
    }

    function setPlace(id) {
      if (id === place) return;
      place = id;
      drawPlace();
    }

    const nearest = (x) => {
      const off = (b) => Math.abs(start(b) + size(b) / 2 - x);
      return buttons.reduce((a, b) => (off(b) < off(a) ? b : a));
    };
    const along = (e) => (upright() ? e.clientY - pane.getBoundingClientRect().top : e.clientX - pane.getBoundingClientRect().left);

    pane.addEventListener('click', (e) => {
      const b = e.target.closest('[data-place]');
      if (b) onPlace(b.dataset.place);
    });
    pane.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-place]');
      if (!b || e.button) return;
      const x = along(e);
      const onThumb = shown.x > 0.5 && x >= tx.x && x <= tx.x + tw.x;
      slide = { id: e.pointerId, from: x, grip: onThumb ? x - tx.x : size(b) / 2, track: tracker() };
      slide.track.add(e);
    });
    pane.addEventListener('pointermove', (e) => {
      if (!slide || e.pointerId !== slide.id) return;
      const x = along(e);
      if (!slide.on) {
        if (Math.abs(x - slide.from) < 8) return;
        slide.on = true;
        pane.setPointerCapture(e.pointerId);
        lift.to(1.07, { response: 0.25 });
        shown.to(1, { response: 0.2 });
      }
      slide.track.add(e);
      const lo = start(buttons[0]);
      const hi = start(buttons[buttons.length - 1]);
      const want = x - slide.grip;
      const resist = (over) => (over * 15.4) / (28 + 0.55 * Math.abs(over));
      tx.set(want < lo ? lo + resist(want - lo) : want > hi ? hi + resist(want - hi) : want);
      const b = nearest(tx.x + tw.x / 2);
      tw.to(size(b));
      markPlace(b);
    });
    const endSlide = (e) => {
      if (!slide || e.pointerId !== slide.id) return;
      const s = slide;
      slide = null;
      if (!s.on) return;
      lift.to(1);
      if (e.type === 'pointercancel') {
        drawPlace();
        return;
      }
      const v = s.track.speed(e)[upright() ? 'y' : 'x'];
      place = nearest(tx.x + tw.x / 2 + glide(v)).dataset.place;
      drawPlace({ speed: v, damping: Math.abs(v) > 120 ? 0.8 : 1 });
      onPlace(place);
    };
    pane.addEventListener('pointerup', endSlide);
    pane.addEventListener('pointercancel', endSlide);

    /* ---------- icons that grow under the mouse ---------- */

    let magnify = true;
    const icons = Array.from(pane.querySelectorAll('.dock-btn')).map((b) => ({
      b,
      size: spring(0, (g) => {
        const icon = b.querySelector('.icon');
        if (icon) icon.style.scale = g > 0.002 ? 1 + g * (upright() ? 0.3 : 0.5) : '';
      }, 0.002)
    }));
    const shrink = () => icons.forEach((i) => i.size.to(0, { response: 0.3 }));
    pane.addEventListener('pointermove', (e) => {
      if (!magnify || calm.matches || e.pointerType !== 'mouse' || (slide && slide.on)) return;
      const x = along(e);
      icons.forEach(({ b, size: s }) => {
        const near = Math.max(0, 1 - Math.abs(start(b) + size(b) / 2 - x) / (upright() ? 80 : 105));
        s.to(near * near * (3 - 2 * near), { response: 0.16 });
      });
    });
    pane.addEventListener('pointerleave', shrink);

    /* ---------- messages ---------- */

    let noteTimer = null;
    let undo = false; // whether the message offers it

    /** Shows a message. With `undo` it has an Undo button (data-action="undo") and stays longer. */
    function note(text, o = {}) {
      clearTimeout(noteTimer);
      undo = !!o.undo;
      const el = panes.note.el;
      el.innerHTML = `${o.icon || I.check}<span></span>${undo ? '<button data-action="undo">Undo</button>' : ''}`;
      el.classList.toggle('warn', !!o.warn);
      el.classList.toggle('plain', !undo);
      el.children[1].textContent = text;
      live.textContent = '';
      live.textContent = text;
      setMode('note');
      const wait = () => {
        noteTimer = setTimeout(() => {
          if (mode !== 'note') return;
          if (undo && el.matches(':hover')) {
            wait();
            return;
          }
          settle();
        }, o.long === false ? 2200 : undo ? 5000 : o.warn ? 2200 : 1300);
      };
      wait();
    }

    /* ---------- dragging a row onto the dock (or a category above the list) ---------- */

    let drag = null;

    /**
     * Call on pointerdown on a row. It lifts once the pointer moves. targets() gives the HTML for the
     * dock's drop shape; accepts(target) and onDrop(target) deal with whatever has data-drop.
     */
    function grab(e, row, { targets, accepts, onDrop }) {
      drag = { id: e.pointerId, row, x0: e.clientX, y0: e.clientY, track: tracker(), targets, accepts, onDrop };
      drag.track.add(e);
    }

    function raise() {
      const d = drag;
      const r = d.row.getBoundingClientRect();
      const ghost = d.row.cloneNode(true);
      d.on = true;
      d.gripX = d.x0 - r.left;
      d.gripY = d.y0 - r.top;
      ghost.removeAttribute('style');
      ghost.className += ' ghost selected';
      ghost.style.width = r.width + 'px';
      ghost.style.transformOrigin = `${d.gripX}px ${d.gripY}px`;
      layer.append(ghost);
      const paint = () => (ghost.style.transform = `translate(${d.x.x + (upright() ? (side === 'left' ? -2 : 2) * d.up.x : 0)}px, ${d.y.x + (upright() ? 0 : d.up.x)}px) scale(${d.size.x})`);
      d.ghost = ghost;
      d.x = spring(r.left, () => paint());
      d.y = spring(r.top, () => paint());
      d.up = spring(0, () => paint());
      d.size = spring(1, () => paint(), 0.004);
      d.fade = spring(1, (o) => (ghost.style.opacity = o), 0.004);
      paint();
      d.size.to(0.82, { response: 0.3 });
      d.row.classList.add('dragging');
      document.documentElement.setPointerCapture(d.id);
      panes.drop.el.innerHTML = d.targets();
      setMode('drop');
    }

    function dropAt(x, y) {
      const under = document.elementFromPoint(x, y);
      const t = under && under.closest('[data-drop]');
      return t && drag.accepts(t.dataset.drop) ? t : null;
    }

    function aim(t) {
      if (t === drag.target) return;
      if (drag.target) drag.target.classList.remove('drop-target');
      if (t) t.classList.add('drop-target');
      drag.target = t;
      drag.size.to(t ? 0.42 : 0.82, { response: 0.28 });
      drag.up.to(t && root.contains(t) ? -46 : 0, { response: 0.28 }); // don't cover the target's name
    }

    /** More categories than fit: the strip scrolls while the pointer is near its end. */
    function scrollStrip() {
      if (!drag || !drag.on) return;
      const strip = panes.drop.el.querySelector('.drop-strip');
      if (strip) {
        const r = strip.getBoundingClientRect();
        if (upright()) {
          if (drag.px > r.left - 20 && drag.px < r.right + 20 && drag.py > r.top && drag.py < r.bottom) {
            if (drag.py < r.top + 34) strip.scrollTop -= 6;
            else if (drag.py > r.bottom - 34) strip.scrollTop += 6;
            aim(dropAt(drag.px, drag.py));
          }
        } else if (drag.py > r.top - 20 && drag.px > r.left && drag.px < r.right) {
          if (drag.px < r.left + 44) strip.scrollLeft -= 6;
          else if (drag.px > r.right - 44) strip.scrollLeft += 6;
          aim(dropAt(drag.px, drag.py));
        }
      }
      requestAnimationFrame(scrollStrip);
    }

    window.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.track.add(e);
      drag.px = e.clientX;
      drag.py = e.clientY;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
        raise();
        requestAnimationFrame(scrollStrip);
      }
      drag.x.set(e.clientX - drag.gripX);
      drag.y.set(e.clientY - drag.gripY);
      aim(dropAt(e.clientX, e.clientY));
    });

    function endDrag(e) {
      if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
      const d = drag;
      if (!d.on) {
        drag = null;
        return;
      }
      const dropped = e.type === 'pointerup';
      const v = dropped ? d.track.speed(e) : { x: 0, y: 0 };
      let t = dropped ? d.target : null;
      // A flick towards the dock counts too: it lands where it was heading.
      const r = root.getBoundingClientRect();
      if (dropped && !t && upright()) {
        const x = e.clientX + glide(v.x);
        if (side === 'left' ? v.x < -500 && x < r.right : v.x > 500 && x > r.left)
          t = dropAt(r.left + r.width / 2, Math.max(r.top + 12, Math.min(r.bottom - 12, e.clientY + glide(v.y))));
      } else if (dropped && !t && v.y > 500) {
        if (e.clientY + glide(v.y) > r.top) t = dropAt(Math.max(r.left + 12, Math.min(r.right - 12, e.clientX + glide(v.x))), r.top + 30);
      }
      if (d.target) d.target.classList.remove('drop-target');
      drag = null;
      const end = () => {
        d.ghost.remove();
        d.row.classList.remove('dragging');
      };
      d.up.to(0, { response: 0.28 });
      if (t) {
        const r = t.getBoundingClientRect();
        d.x.to(r.left + r.width / 2 - d.gripX, { speed: v.x, response: 0.28 });
        d.y.to(r.top + r.height / 2 - d.gripY, { speed: v.y, response: 0.28 });
        d.size.to(0.12, { response: 0.28 });
        d.fade.to(0, { response: 0.26, done: end });
        d.row.classList.remove('dragging');
        settle();
        d.onDrop(t.dataset.drop);
      } else {
        const r = d.row.getBoundingClientRect();
        const damping = Math.hypot(v.x, v.y) > 200 ? 0.8 : 1;
        d.size.to(1);
        d.x.to(r.left, { speed: v.x, damping });
        d.y.to(r.top, { speed: v.y, damping });
        settle();
        const wait = () => (d.x.moving || d.y.moving || d.size.moving ? requestAnimationFrame(wait) : end());
        wait();
      }
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
    window.addEventListener(
      'keydown',
      (e) => {
        if (!drag || !drag.on) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === 'Escape') endDrag(e);
      },
      true
    );

    /* ---------- out of the way while typing ---------- */

    document.addEventListener('pointermove', (e) => {
      if (!typing || Math.abs(e.movementX) + Math.abs(e.movementY) <= 1) return;
      typing = false;
      away.to(0);
    });

    const refit = () => {
      drawPlace({ jump: true });
      fit(true);
      paintRoot();
    };
    window.addEventListener('resize', refit);
    document.fonts.ready.then(refit);

    return {
      setMode,
      setPlace,
      settle,
      fit,
      note,
      grab,
      pane: (m) => panes[m].el,
      /** 'bottom', 'left' or 'right'; the styles follow data-dock. */
      set side(s) {
        if (s === side && document.documentElement.dataset.dock) return;
        side = s;
        document.documentElement.dataset.dock = s;
        away.to(0, { jump: true });
        refit();
      },
      /** Whether the icons grow under the mouse. */
      set magnify(on) {
        magnify = on;
        if (!on) shrink();
      },
      get mode() {
        return mode;
      },
      set rest(m) {
        rest = m;
      },
      typing() {
        typing = true;
        if (mode === 'places' && !upright()) away.to(1);
      },
      /** Comes back without waiting for the mouse. */
      back() {
        typing = false;
        away.to(0);
      }
    };
  }

  window.PVDock = { create };
})();
