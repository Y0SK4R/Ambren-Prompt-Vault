/*
 * The calendar on the home screen: the last seven days, which unfold into every day the app was
 * used when you scroll over them or ask for it. shared/days.js knows what the days mean.
 */
(function () {
  'use strict';

  const D = window.PVDays;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const NAMES = { copied: 'copied', written: 'written', saved: 'saved', tidied: 'organized' };
  const say = (k, options) => D.dateOf(k).toLocaleDateString([], options);
  const LONG = { weekday: 'long', day: 'numeric', month: 'long' };

  /** The day a week starts with here: 1 is Monday, 7 is Sunday. */
  function firstDay() {
    try {
      const here = new Intl.Locale(navigator.language);
      return (here.getWeekInfo ? here.getWeekInfo() : here.weekInfo).firstDay;
    } catch {
      return 1;
    }
  }

  const summary = (counts) => D.KINDS.map((k, i) => (counts && counts[i] ? `${counts[i].toLocaleString()} ${NAMES[k]}` : '')).filter(Boolean).join(', ');

  /** What the calendar says about how it's going. It invites; it never scolds. */
  function cheer(days, now) {
    const today = D.key(now);
    const row = D.streak(days, now);
    const last = Object.keys(days).filter((k) => k < today).sort().pop();
    if (days[today]) return row > 1 ? `${row} days in a row` : last ? 'Good to see you again' : 'Your first day. Nice start!';
    if (row) return row > 1 ? `${row} days in a row. Use one prompt to make it ${row + 1}` : 'You were here yesterday. Make it two in a row?';
    if (!last) return 'Every day you copy, write or save something lights up here';
    const ago = Math.round((D.dateOf(today) - D.dateOf(last)) / 864e5);
    return `Last time was ${ago < 7 ? say(last, { weekday: 'long' }) : say(last, { day: 'numeric', month: 'long' })}. Pick up where you left off?`;
  }

  /**
   * days() is the log. itemsOn(day) gives what belongs to a day as [{ id, name, link }].
   * onItem(id) is called when one is clicked.
   */
  function create(root, { days, itemsOn, onItem }) {
    let open = false;
    let picked = null; // the day you're looking at
    let drawn = '';
    root.className = 'calendar';
    root.innerHTML = `<div class="cal-head"><div><h2></h2><p></p></div><button class="cal-more" aria-expanded="false"></button></div>
      <div class="unfold cal-week open"><div><div class="week"></div></div></div>
      <div class="unfold cal-full"><div><div class="cal-months scroll" tabindex="0" role="group" aria-label="All days"></div></div></div>
      <div class="unfold cal-day"><div></div></div>`;
    const $ = (sel) => root.querySelector(sel);
    const more = $('.cal-more');
    const months = $('.cal-months');

    function dayHtml(k, today, name) {
      const log = days()[k];
      const later = k > today;
      const title = `${say(k, LONG)}${log ? ': ' + summary(log) : ''}`;
      return `<button class="day" data-day="${k}" data-level="${D.level(log)}"${k === today ? ' aria-current="date"' : ''}${later ? ' disabled' : ''} aria-pressed="${k === picked}" title="${esc(title)}" aria-label="${esc(title)}">${name ? `<small>${esc(say(k, { weekday: 'short' }))}</small>` : ''}<i>${Number(k.slice(8))}</i></button>`;
    }

    function monthsHtml(now, today) {
      const first = firstDay();
      // January 5, 2026 is a Monday.
      const letters = Array.from({ length: 7 }, (_, i) => `<b>${esc(new Date(2026, 0, 4 + first + i, 12).toLocaleDateString([], { weekday: 'narrow' }))}</b>`).join('');
      const across = Math.max(1, Math.floor((months.clientWidth + 18) / 262)); // as in the styles: 236 wide, 26 apart
      return D.months(days(), now, first, across)
        .map(({ year, month, lead, keys }) => {
          const name = new Date(year, month, 1, 12).toLocaleDateString([], { month: 'long', year: 'numeric' });
          const used = keys.filter((k) => days()[k]).length;
          return `<section class="month"><h3>${esc(name)}<small>${used ? `${used} ${used === 1 ? 'day' : 'days'}` : ''}</small></h3><div class="grid">${letters}${'<span></span>'.repeat(lead)}${keys.map((k) => dayHtml(k, today)).join('')}</div></section>`;
        })
        .join('');
    }

    function dayDetails() {
      if (!picked) return '';
      const items = itemsOn(picked);
      const log = days()[picked];
      return `<div class="day-info"><strong>${esc(say(picked, LONG))}</strong><span>${log ? esc(summary(log)) : 'Nothing on this day'}</span>${
        items.length ? `<div>${items.slice(0, 12).map((x) => `<button class="chip-btn" data-item="${esc(x.id)}"><span class="dot c-${x.color}"></span><span class="clip">${esc(x.name)}</span></button>`).join('')}</div>` : ''
      }</div>`;
    }

    function draw(now = Date.now()) {
      const today = D.key(now);
      const week = D.week(now);
      const total = D.KINDS.map((_, i) => week.reduce((n, k) => n + (days()[k] ? days()[k][i] : 0), 0));
      const key = JSON.stringify([today, open, picked, open ? days() : week.map((k) => days()[k]), D.streak(days(), now), picked && itemsOn(picked)]);
      if (key === drawn) return;
      drawn = key;
      $('h2').textContent = cheer(days(), now);
      $('p').textContent = total.some(Boolean) ? `This week: ${summary(total)}` : 'This week is still empty';
      $('.week').innerHTML = week.map((k) => dayHtml(k, today, true)).join('');
      if (open) {
        const top = months.scrollTop;
        months.innerHTML = monthsHtml(now, today);
        months.scrollTop = top;
      }
      more.textContent = open ? 'Show less' : 'See full calendar';
      more.setAttribute('aria-expanded', open);
      $('.cal-week').classList.toggle('open', !open);
      $('.cal-week').inert = open;
      $('.cal-full').classList.toggle('open', open);
      $('.cal-full').inert = !open;
      if (picked) $('.cal-day > div').innerHTML = dayDetails(); // stays there while it folds away
      $('.cal-day').classList.toggle('open', !!picked);
      $('.cal-day').inert = !picked;
    }

    function toggle(on = !open) {
      if (on === open) return;
      open = on;
      picked = null;
      draw();
      if (open) months.scrollTop = months.scrollHeight; // today; older months are above
    }

    more.addEventListener('click', () => toggle());
    root.addEventListener('click', (e) => {
      const day = e.target.closest('[data-day]');
      const item = e.target.closest('[data-item]');
      if (item) onItem(item.dataset.item);
      if (!day) return;
      picked = picked === day.dataset.day ? null : day.dataset.day;
      draw();
      const again = root.querySelector(`${open ? '.cal-full' : '.cal-week'} [data-day="${day.dataset.day}"]`);
      if (again) again.focus({ preventScroll: true }); // it was drawn anew
    });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || (!open && !picked)) return;
      e.stopPropagation();
      toggle(false);
      picked = null;
      draw();
      more.focus({ preventScroll: true });
    });

    // Scrolling over the days unfolds them. Not when the page scrolled them under the mouse.
    let meant = false;
    let turned = 0;
    root.addEventListener('pointermove', (e) => (meant = meant || Math.abs(e.movementX) + Math.abs(e.movementY) > 0));
    root.addEventListener('pointerleave', () => (meant = false));
    const page = root.closest('.scroll');
    page.addEventListener('scroll', () => (meant = false), { passive: true });
    root.addEventListener(
      'wheel',
      (e) => {
        if (open || !meant || e.ctrlKey || !e.deltaY) return;
        e.preventDefault();
        turned += Math.abs(e.deltaY);
        if (turned < 40) return;
        turned = 0;
        toggle(true);
      },
      { passive: false }
    );

    return {
      draw,
      close: () => toggle(false),
      get open() {
        return open;
      }
    };
  }

  window.PVCalendar = { create, cheer };
})();
