/*
 * The dock: one piece of glass that changes shape for what you're doing. This file knows how it
 * moves (shapes, the sliding highlight, dragging rows onto it, messages); app.js decides what it does.
 */
(function () {
  'use strict';

  const { spring, tracker, glide, calm } = window.PVMotion;
  const I = window.ICONS;
  const MODES = ['places', 'search', 'fill', 'drop', 'note', 'voice'];
  const BALL = 46; // how wide the bubble is
  const HOP = 20; // how far it jumps before it drops
  const GONE = 112; // far enough to be out of the window
  const PAUSE = 4000; // without typing for this long, you're done

  /* The bubble's other shapes, as points around the middle for `t` from 0 to 1, starting at the top. */
  const R = BALL / 2;
  const POINTS = 60;
  const SHAPES = {
    drop: (t) => [22 * Math.sin(t) * Math.sin(t / 2), -R * Math.cos(t)],
    star: (t) => {
      const r = R * (0.77 + 0.23 * Math.cos(5 * t));
      return [r * Math.sin(t), -r * Math.cos(t)];
    }
  };
  /** Between a circle (0) and a shape (1). */
  function outline(shape, much) {
    return Array.from({ length: POINTS }, (_, i) => {
      const t = (i / POINTS) * 2 * Math.PI;
      const [x, y] = SHAPES[shape](t);
      const mix = (circle, to) => (circle + (to - circle) * much).toFixed(2);
      return `calc(50% + ${mix(R * Math.sin(t), x)}px) calc(50% + ${mix(-R * Math.cos(t), y)}px)`;
    }).join(', ');
  }

  /** onPlace(id): a place was picked. onBubble(): it turned into a bubble. busy(): something is open that belongs to the dock, so it has to stay. */
  function create({ wrap, layer, onPlace, onBubble, busy }) {
    const root = wrap.querySelector('#dock');
    const live = document.getElementById('live');
    const panes = {};
    let act = ''; // what the bubble is doing: '' while there is no bubble
    let mode = 'places';
    let rest = 'places'; // the shape to return to after a message or a drag
    let place = null;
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
          el.style.visibility = o < 0.02 && (el.inert || act) ? 'hidden' : 'visible';
        }, 0.004)
      };
      panes[m].show.set(m === mode ? 1 : 0);
    });

    let scale = 1;
    const width = spring(0, () => paintBox());
    const height = spring(64, () => paintBox());
    const ball = spring(0, () => {
      paintBox();
      if (act === 'shrink' && ball.x > 0.9 && shape === 'round') away();
      else if (act === 'shrink' && ball.x > 0.97 && !morph.target) morph.to(1, { response: 0.24 });
    }, 0.004);
    let shape = 'round';
    const morph = spring(0, (m) => {
      root.style.clipPath = m > 0 ? `polygon(${outline(shape, m)})` : '';
      root.classList.toggle('shaped', m > 0);
      if (act === 'shrink' && m > 0.8) away();
      else if (act === 'rise' && !morph.target && m < 0.15) unfold();
    }, 0.004);
    function away() {
      hop('hop', -HOP, 0.24);
      onBubble();
    }
    function unfold() {
      setAct('open');
      morph.set(0);
      drop.to(0, { response: 0.34, damping: 0.72 });
      ball.to(0, { response: 0.42, damping: 0.8, done: () => act === 'open' && setAct('') });
      panes[mode].show.to(1, { response: 0.4 });
    }
    // How far the bubble is from its place, out of the window being positive.
    const drop = spring(0, () => {
      paintRoot();
      if (act === 'hop' && drop.x < -HOP * 0.8) hop('fall', GONE, 0.42);
      else if (act === 'fall' && drop.x > GONE - 4) setAct('gone');
      else if (act === 'rise' && drop.x < -HOP * 0.7) {
        if (!morph.x) unfold();
        else if (morph.target) morph.to(0, { response: 0.2 }); // round again first
      }
    });
    // On a side, the tall shapes stand in the middle and the wide ones come down to the bottom.
    const middle = spring(0, () => paintRoot(), 0.002);
    const boxHeight = () => height.x + (BALL - height.x) * ball.x;
    function paintBox() {
      root.style.width = width.x + (BALL - width.x) * ball.x + 'px';
      root.style.height = boxHeight() + 'px';
      if (upright()) paintRoot();
    }
    function paintRoot() {
      const y = upright() ? (-middle.x * (window.innerHeight - 36 - boxHeight() * scale)) / 2 : drop.x;
      const x = !upright() ? 0 : side === 'left' ? -drop.x : drop.x;
      root.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }

    /* ---------- the bubble: it shrinks, hops and drops out of the window, and comes back the same way ---------- */

    let way = 'bubble'; // how it leaves: 'bubble', 'slide' or 'fade'
    let restless = 5; // seconds without use before it goes; 0 is only while typing, -1 never
    let idle = null;

    function setAct(a) {
      act = a;
      root.dataset.act = a;
      root.style.visibility = a === 'gone' ? 'hidden' : '';
      root.inert = a === 'gone';
    }

    function hop(a, to, response) {
      setAct(a);
      drop.to(to, { response });
    }

    const free = () => mode === 'places' && rest === 'places' && restless >= 0 && !drag && !(slide && slide.on) && !busy() && !pane.matches(':hover') && !pane.querySelector(':focus-visible');

    function leave() {
      if (['shrink', 'hop', 'fall', 'gone'].includes(act)) return;
      if (calm.matches || way === 'fade') {
        const fade = root.animate({ opacity: [1, 0] }, calm.matches ? 160 : 260);
        act = 'fall';
        fade.finished.then(() => act === 'fall' && setAct('gone'), () => {});
        return;
      }
      shrink();
      if (way === 'slide') {
        hop('fall', GONE, 0.4);
        return;
      }
      setAct('shrink');
      panes.places.show.to(0, { response: 0.22 });
      ball.to(1, { response: 0.36 });
    }

    /** `now`: without the show, for a message or another shape. */
    function come(now) {
      clearTimeout(idle);
      if (act && act !== 'rise' && act !== 'open') {
        const faded = act === 'gone' && (calm.matches || way === 'fade');
        // Without the bubble it comes back the way it went.
        if (calm.matches || now || !ball.target) {
          setAct('');
          morph.set(0);
          if (faded) drop.set(0);
          drop.to(0, { response: 0.34 });
          ball.to(0, { response: 0.36 });
          panes[mode].show.to(1, { response: 0.32 });
          if (faded) root.animate({ opacity: [0, 1] }, 180);
        } else hop('rise', -HOP, act === 'gone' || act === 'fall' ? 0.42 : 0.24);
      }
      wait();
    }

    /** Leaves after a while without use. */
    function wait(ms = restless * 1000) {
      clearTimeout(idle);
      if (restless > 0) idle = setTimeout(() => (free() ? leave() : wait()), ms);
    }

    /** The size you chose, or smaller where that doesn't fit in the window. */
    let wanted = 1;
    function measure() {
      const { offsetWidth: w, offsetHeight: h } = panes.places.el;
      const room = upright() ? (window.innerHeight - 100) / h : (window.innerWidth - 36) / w;
      const next = Math.max(0.5, Math.min(wanted, room || 1));
      if (next === scale) return;
      scale = next;
      document.documentElement.style.setProperty('--dock-size', scale);
      paintRoot();
    }

    function fit(jump) {
      measure();
      width.to(panes[mode].el.offsetWidth, { response: 0.36, jump });
      height.to(panes[mode].el.offsetHeight, { response: 0.36, jump });
      middle.to(upright() && (mode === 'places' || mode === 'drop') ? 1 : 0, { response: 0.36, jump });
    }

    function setMode(m) {
      mode = root.dataset.mode = m;
      panes[m].el.style.visibility = 'visible'; // so that it can take the focus right away
      MODES.forEach((k) => {
        panes[k].el.inert = k !== m;
        panes[k].show.to(k === m ? 1 : 0, { response: k === m ? 0.32 : 0.2 });
      });
      fit();
      come(true);
    }

    /** Back to the resting shape: the places, or the search if that's open. */
    function settle() {
      setMode(rest);
      if (rest === 'search' && (!document.activeElement || document.activeElement === document.body)) root.querySelector('#search').focus();
    }

    /* ---------- places and their sliding highlight ---------- */

    const pane = panes.places.el;
    const thumb = pane.querySelector('.dock-thumb');
    let buttons = Array.from(pane.querySelectorAll('[data-place]:not([hidden])'));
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

    /** Shows these buttons, in this order; see DOCK_ITEMS in lib.js. */
    function arrange(ids) {
      const all = Array.from(pane.querySelectorAll('[data-item]'));
      const seps = pane.querySelectorAll('.dock-sep');
      const last = seps[seps.length - 1];
      const wanted = ids.map((id) => all.find((b) => b.dataset.item === id)).filter(Boolean);
      all.forEach((b) => (b.hidden = !wanted.includes(b)));
      wanted.forEach((b) => pane.insertBefore(b, last));
      // The line stands between places and the rest, as long as they aren't mixed.
      const first = wanted.findIndex((b) => !b.dataset.place);
      const mixed = first < 1 || wanted.slice(first).some((b) => b.dataset.place);
      seps[0].hidden = mixed;
      if (!mixed) pane.insertBefore(seps[0], wanted[first]);
      buttons = wanted.filter((b) => b.dataset.place);
      markPlace(null);
      refit();
    }

    const nearest = (x) => {
      const off = (b) => Math.abs(start(b) + size(b) / 2 - x);
      return buttons.reduce((a, b) => (off(b) < off(a) ? b : a));
    };
    const along = (e) => (upright() ? e.clientY - pane.getBoundingClientRect().top : e.clientX - pane.getBoundingClientRect().left) / scale;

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
        const text = b.querySelector('span');
        // Icon and name stay in the middle of their bubble together, clear of its edge.
        const grow = g < 0.002 ? 0 : g * (text && text.offsetWidth ? 0.16 : 0.4);
        if (icon) icon.style.scale = grow ? 1 + grow : '';
        const down = grow && text && text.offsetWidth ? `0 ${grow * 10}px` : '';
        if (icon) icon.style.translate = down;
        if (text) text.style.translate = down;
      }, 0.002)
    }));
    const shrink = () => icons.forEach((i) => i.size.to(0, { response: 0.3 }));
    pane.addEventListener('pointermove', (e) => {
      if (!magnify || act || calm.matches || e.pointerType !== 'mouse' || (slide && slide.on)) return;
      const x = along(e);
      icons.forEach(({ b, size: s }) => {
        const near = Math.max(0, 1 - Math.abs(start(b) + size(b) / 2 - x) / (upright() ? 80 : 105));
        s.to(near * near * (3 - 2 * near), { response: 0.16 });
      });
    });
    pane.addEventListener('pointerleave', shrink);

    /* ---------- a light on the glass that follows the mouse ---------- */

    const light = root.querySelector('.dock-light');
    let shine = true;
    let spot = null;
    document.addEventListener('pointermove', (e) => {
      if (!shine || e.pointerType !== 'mouse' || calm.matches) return;
      if (!spot) {
        requestAnimationFrame(() => {
          const r = root.getBoundingClientRect();
          const [x, y] = [spot.x - r.left, spot.y - r.top];
          spot = null;
          const away = Math.hypot(Math.max(0, -x, x - r.width), Math.max(0, -y, y - r.height));
          light.style.opacity = shine && !act ? Math.max(0, 1 - away / 90) : 0;
          if (away < 90) light.style.transform = `translate(${x / scale}px, ${y / scale}px)`;
        });
      }
      spot = { x: e.clientX, y: e.clientY };
    });

    /* ---------- messages ---------- */

    let noteTimer = null;
    let undo = false; // whether the message offers it

    /** Shows a message. With `undo` it has an Undo button (data-action="undo") and stays longer. */
    function note(text, o = {}) {
      clearTimeout(noteTimer);
      undo = !!o.undo;
      const el = panes.note.el;
      el.innerHTML = `${o.icon || I.check}<span></span>${undo ? tr('<button data-action="undo">Undo</button>') : ''}`;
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
     * dock's drop shape; accepts(target) and onDrop(target) deal with whatever has data-drop. The row can
     * also land in the list: over({ x, y }) says where it is, or null, and place() is true when it did.
     */
    function grab(e, row, { targets, accepts, onDrop, over, place }) {
      drag = { id: e.pointerId, row, x0: e.clientX, y0: e.clientY, track: tracker(), targets, accepts, onDrop, over, place };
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
      if (drag.over) drag.over(drag.target ? null : { x: e.clientX, y: e.clientY });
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
      if (d.over && (t || !dropped)) d.over(null);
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
        if (d.place) d.place();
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

    // The page moving under a mouse that lies still doesn't count.
    document.addEventListener('pointermove', (e) => Math.abs(e.movementX) + Math.abs(e.movementY) > 1 && come());
    document.addEventListener('pointerdown', () => come(), true);
    document.addEventListener('wheel', () => come(), { passive: true, capture: true });
    // Keys that aren't typing: moving through a list, shortcuts, Tab towards the dock.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && act) come(true);
      else if (!e.target.closest('input, textarea')) come();
    }, true);

    const refit = () => {
      fit(true);
      drawPlace({ jump: true });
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
      arrange,
      pane: (m) => panes[m].el,
      /** 'bottom', 'left' or 'right'; the styles follow data-dock. */
      set side(s) {
        if (window.PVMobile.slim()) s = 'bottom';
        if (s === side && document.documentElement.dataset.dock) return;
        side = s;
        document.documentElement.dataset.dock = s;
        come(true);
        drop.set(0);
        ball.set(0);
        morph.set(0);
        refit();
      },
      /** In percent. */
      set size(percent) {
        wanted = percent / 100;
        refit();
      },
      /** Whether the names are under the icons. */
      set labels(on) {
        document.documentElement.classList.toggle('no-labels', !on);
        refit();
      },
      /** How it leaves ('bubble', 'slide' or 'fade'), and the bubble's shape ('round', 'drop' or 'star'). */
      leaves(how, bubble) {
        if (act) come(true); // back first, so that nothing of the old way is left
        way = how;
        shape = bubble;
        if (act) morph.set(0);
      },
      /** Whether a light follows the mouse. */
      set shine(on) {
        shine = on;
        if (!on) light.style.opacity = 0;
      },
      /** How long it waits before it goes, in seconds. 0: only while you type, -1: it always stays. */
      set waits(seconds) {
        restless = seconds;
        come();
      },
      /** '' while it's there, 'gone' while it isn't, and what the bubble does in between. */
      get act() {
        return act;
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
        clearTimeout(idle);
        if (restless < 0) return;
        if (mode === 'places' && rest === 'places' && !busy()) leave();
        idle = setTimeout(() => come(), PAUSE);
      },
      /** Comes back without waiting for the mouse. */
      back() {
        come();
      }
    };
  }

  window.PVDock = { create };
})();
