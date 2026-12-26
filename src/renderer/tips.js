/*
 * Small tips at the moment they help. Each comes only once, and never more than one a day.
 *
 * app is the page: { esc, lib(), save(), settings(), go(place), shortcut(), info: { phone } }.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const PV = window.PV;
  const STAYS = 14000;

  /** The first tip that fits, or null. `when` is 'wrote' or 'copied', and p the prompt. */
  function choose(when, p, s, copies, phone) {
    const all = {
      wrote: [
        ['pages', !p.paged && p.content.length > 2500, tr('This prompt is getting long. You can split it into pages.'), tr('More, then Add a Page')]
      ],
      copied: [
        ['star', !p.favorite && p.useCount >= 5, tr('You copy this one often. Give it a star, and it’s always quick to find.'), phone ? tr('It’s in the widget then too') : tr('The star is at the top of the prompt')],
        ['oneTap', phone && !s.oneTap && copies >= 12, tr('You can copy a prompt with one tap.'), tr('Settings, General'), 'general'],
        ['bar', !phone && !!s.hotkey && s.hotkeyOpens === 'bar' && copies >= 12, tr('You can find a prompt and paste it without leaving what you’re doing.'), 'shortcut']
      ]
    };
    return all[when].find(([id, fits]) => fits && !s.tipsSeen.includes(id)) || null;
  }

  function create(app) {
    let card = null;
    let timer = 0;

    function away() {
      clearTimeout(timer);
      if (!card) return;
      const old = card;
      card = null;
      old.classList.add('closing');
      setTimeout(() => old.remove(), 200);
    }

    function look(when, p) {
      const s = app.settings();
      const today = window.PVDays.key(Date.now());
      if (!s.tips || card || s.tipDay === today || PV.isLink(p)) return;
      const copies = app.lib().prompts.reduce((n, x) => n + (PV.isLink(x) ? 0 : x.useCount), 0);
      const tip = choose(when, p, s, copies, app.phone);
      if (!tip) return;
      const [id, , text, how, place] = tip;
      s.tipsSeen = [...s.tipsSeen, id];
      s.tipDay = today;
      app.save();
      card = document.createElement('div');
      card.className = 'tip';
      card.setAttribute('role', 'status');
      card.innerHTML = tr`${I.bulb}<div class="grow"><strong>${app.esc(text)}</strong><small>${app.esc(how === 'shortcut' ? app.shortcut() : how)}</small></div>${place ? tr('<button class="btn" data-tip="go">Show Me</button>') : ''}<button class="icon-btn" data-tip="away" aria-label="Close">${I.close}</button>`;
      card.addEventListener('click', (e) => {
        const b = e.target.closest('[data-tip]');
        if (!b) return;
        away();
        if (b.dataset.tip === 'go') app.go(place);
      });
      document.getElementById('overlay-root').append(card);
      timer = setTimeout(away, STAYS);
    }

    return { look, away };
  }

  window.PVTips = { create, choose };
})();
