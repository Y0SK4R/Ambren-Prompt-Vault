/*
 * The opening animation. #intro covers the window from the first paint; play() draws the vault,
 * unlocks it and sends the app's own elements flying into place. dismiss() ends it at any point.
 */
(function () {
  'use strict';

  const root = document.getElementById('intro');
  const UNLOCK_AT = 1050;
  const REVEAL_AT = 1500;
  const REVEAL_FOR = 1100;
  const timers = [];
  const flying = [];
  let done = false;

  const ART = `<div class="intro-glow"><i></i><i></i><i></i></div>
    <svg class="intro-vault" viewBox="0 0 280 280" fill="none">
      <defs>
        <linearGradient id="iv-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#6E6BFF"/><stop offset=".55" stop-color="#3A7BFF"/><stop offset="1" stop-color="#0A9CFF"/>
        </linearGradient>
        <linearGradient id="iv-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <g class="iv-dial">
        <circle class="iv-ring" cx="140" cy="140" r="120" pathLength="100"/>
        <circle class="iv-ticks" cx="140" cy="140" r="108" pathLength="360"/>
        <circle class="iv-knob" cx="140" cy="20" r="6"/>
      </g>
      <g class="iv-tile">
        <rect class="iv-fill" x="76" y="76" width="128" height="128" rx="29" fill="url(#iv-bg)"/>
        <rect class="iv-fill" x="76" y="76" width="128" height="128" rx="29" fill="url(#iv-shine)"/>
        <rect class="iv-outline" x="76" y="76" width="128" height="128" rx="29" pathLength="100"/>
        <g class="iv-card iv-card-back"><rect x="111" y="102" width="65" height="77" rx="9" fill="#fff" fill-opacity=".38" transform="rotate(9 143.5 140.5)"/></g>
        <g class="iv-card iv-card-front"><g transform="rotate(-5 136.5 144)">
          <rect x="104" y="105" width="65" height="77" rx="9" fill="#fff"/>
          <path d="M118 116h12a4.5 4.5 0 0 1 4.5 4.5v5a4.5 4.5 0 0 1-4.5 4.5h-7l-5.5 5 .7-5a4.5 4.5 0 0 1-4.7-4.5v-5a4.5 4.5 0 0 1 4.5-4.5z" fill="#3A7BFF"/>
          <path class="iv-lines" d="M115.5 143h43M115.5 152h37M115.5 161h25" stroke="#C9D3EE" stroke-width="4" stroke-linecap="round"/>
        </g></g>
        <g class="iv-spark"><path d="M175 100c1.6 7.8 4.1 10.2 11.8 11.9-7.7 1.7-10.2 4.1-11.8 11.9-1.6-7.8-4.1-10.2-11.8-11.9 7.7-1.7 10.2-4.1 11.8-11.9z" fill="#fff"/></g>
      </g>
    </svg>`;

  function cleanUp() {
    flying.splice(0).forEach((el) => {
      el.classList.remove('fly-in');
      el.style.removeProperty('--fly-delay');
      el.style.removeProperty('--fly-x');
      el.style.removeProperty('--fly-y');
    });
  }

  function dismiss() {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    cleanUp();
  }

  function onKey(e) {
    // A key that only skips must not also act on the library (Delete, Enter…). Ctrl shortcuts still work.
    if (!e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    skip();
  }

  function skip() {
    window.PVSound.close();
    dismiss();
  }

  function fly(selector, { x = 0, y = 0, start = 0, step = 28, max = 16 }) {
    Array.from(document.querySelectorAll(selector)).forEach((el, i) => {
      el.style.setProperty('--fly-x', x + 'px');
      el.style.setProperty('--fly-y', y + 'px');
      el.style.setProperty('--fly-delay', start + Math.min(i, max) * step + 'ms');
      el.classList.add('fly-in');
      flying.push(el);
    });
  }

  function reveal() {
    root.classList.add('leaving');
    fly('.traffic, #list-header, #chips', { x: -56, step: 60 });
    fly('#list > .row, #list > .list-empty', { y: 60, start: 120, step: 45, max: 10 });
    fly('#detail > .toolbar, #detail .detail-body > *, #detail > .detail-empty', { x: 56, start: 150, step: 45 });
    fly('#home .home-body > header, #home .home-search, #home section', { y: 70, start: 80, step: 90 });
    const side = document.documentElement.dataset.dock;
    fly('#dock-wrap', { x: side === 'left' ? -110 : side === 'right' ? 110 : 0, y: side === 'bottom' ? 110 : 0, start: 380 });
  }

  /** Plays the animation, and the sound that goes with it if `sound` is on. */
  function play(sound) {
    if (done) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dismiss();
      return;
    }
    root.innerHTML = ART;
    root.classList.add('playing');
    if (sound) window.PVSound.open();
    root.addEventListener('mousedown', skip);
    window.addEventListener('keydown', onKey, true);
    timers.push(setTimeout(() => root.classList.add('unlocked'), UNLOCK_AT));
    timers.push(setTimeout(reveal, REVEAL_AT));
    timers.push(setTimeout(dismiss, REVEAL_AT + REVEAL_FOR));
  }

  /** Only the last part: everything flies into place. After the first steps. */
  function assemble() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    reveal();
    setTimeout(cleanUp, REVEAL_FOR + 900);
  }

  window.PVIntro = { play, dismiss, assemble };
})();
