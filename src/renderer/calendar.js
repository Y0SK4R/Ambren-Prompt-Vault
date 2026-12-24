/*
 * The calendar on the home screen: a small square for each day, darker when you did more. The last
 * months are always there; scrolling over them, or a click, unfolds the whole year.
 * shared/days.js knows what the days mean.
 */
(function () {
  'use strict';

  const D = window.PVDays;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const NAMES = { copied: 'copied', written: 'written', saved: 'saved', tidied: 'organized' };
  const say = (k, options) => D.dateOf(k).toLocaleDateString(tr.dates, options);
  const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
  const many = (n, word) => `${n.toLocaleString(tr.dates)} ${tr(word + (n === 1 ? '' : 's'))}`;

  /** The day a week starts with here: 1 is Monday, 7 is Sunday. */
  const firstDay = (() => {
    try {
      const here = new Intl.Locale(navigator.language);
      return (here.getWeekInfo ? here.getWeekInfo() : here.weekInfo).firstDay;
    } catch {
      return 1;
    }
  })();

  const summary = (counts) => D.KINDS.map((k, i) => (counts && counts[i] ? `${counts[i].toLocaleString(tr.dates)} ${tr(NAMES[k], counts[i] === 1 && 'one')}` : '')).filter(Boolean).join(', ');

  /** What the calendar says about how it's going: [headline, more]. It invites; it never scolds. */
  function cheer(days, now, { goal = 0, rest } = {}) {
    const today = D.key(now);
    const row = D.streak(days, now, rest);
    const last = Object.keys(days).filter((k) => k < today).sort().pop();
    const done = D.thisWeek(days, now, firstDay);
    const left = goal - done;
    const week = !goal ? tr`${many(done, 'day')} this week` : left > 0 ? tr`${left === 1 ? tr('One more day') : tr`${left} more days`} and you reach this week’s goal` : tr('You reached this week’s goal');
    if (days[today]) return [row > 1 ? tr`${row} days in a row` : last ? tr('Good to see you again') : tr('Your first day. Nice start!'), week];
    if (row) return [row > 1 ? tr`${row} days in a row` : tr('You were here last time too'), row > 1 ? tr`Use one prompt to make it ${row + 1}` : tr('Use one prompt to make it two in a row')];
    if (!last) return [tr('Your days'), tr('Each day you copy, write or save something lights up')];
    const ago = D.daysAway(days, now);
    return [tr('Welcome back'), tr`Last time was ${ago < 7 ? say(last, { weekday: 'long' }) : say(last, { day: 'numeric', month: 'long' })}. Pick up where you left off?`];
  }

  /**
   * days() is the log, notes() the notes by day, and look() gives { goal, rest }.
   * itemsOn(day) gives what belongs to a day as [{ id, name, color }]; onItem(id) opens one.
   * onNote(day, text) keeps a note; onRecap(month) shows a month in numbers.
   */
  function create(root, { days, notes, look, itemsOn, onItem, onNote, onRecap }) {
    let open = false;
    let year = null; // null is the last twelve months
    let picked = null; // the day you're looking at
    let drawn = '';
    root.className = 'calendar';
    root.innerHTML = tr`<div class="cal-bar">
        <svg class="goal" viewBox="0 0 44 44" role="img"><circle cx="22" cy="22" r="18.5"/><circle class="done" cx="22" cy="22" r="18.5" pathLength="100"/><text x="22" y="26.5"></text></svg>
        <div class="cal-words"><h2></h2><p></p></div>
        <button class="cal-strip" aria-expanded="false" title="See the whole year" aria-label="See the whole year"></button>
        <button class="cal-more" data-cal="less">Show less</button></div>
      <div class="unfold cal-full"><div>
        <div class="cal-top"><span></span><div class="cal-years"></div></div>
        <div class="cal-year"><div class="cal-months"></div><div class="cal-names"></div><div class="cal-grid" role="group" aria-label="All days"></div></div>
        <div class="cal-foot"><span class="cal-hint" role="status"></span><span class="cal-key">Less<i class="sq" data-level="0"></i><i class="sq" data-level="1"></i><i class="sq" data-level="2"></i><i class="sq" data-level="3"></i>More</span></div>
      </div></div>
      <div class="unfold cal-day"><div></div></div>
      <div class="cal-before"></div>`;
    const $ = (sel) => root.querySelector(sel);
    const strip = $('.cal-strip');
    const grid = $('.cal-grid');
    const hint = $('.cal-hint');

    const title = (k) => `${say(k, LONG)}: ${days()[k] ? summary(days()[k]) : tr('nothing yet')}${notes()[k] ? ` · “${notes()[k]}”` : ''}`;
    const square = (k, today) => (!k || k > today ? '<i></i>' : `<i class="sq${notes()[k] ? ' noted' : ''}" data-level="${D.level(days()[k])}"${k === today ? ' data-today' : ''}></i>`);

    function dayButton(k, today) {
      if (!k || k > today) return '<i></i>';
      return `<button class="sq${notes()[k] ? ' noted' : ''}" data-day="${k}" data-level="${D.level(days()[k])}" tabindex="${k === (picked || today) ? 0 : -1}"${k === today ? ' data-today aria-current="date"' : ''} aria-pressed="${k === picked}" aria-label="${esc(title(k))}"></button>`;
    }

    function drawYear(now, today) {
      const weeks = year ? D.yearWeeks(year, firstDay) : D.weeks(now, 53, firstDay);
      grid.style.setProperty('--weeks', weeks.length);
      $('.cal-months').style.setProperty('--weeks', weeks.length);
      grid.innerHTML = weeks.flat().map((k) => dayButton(k, today)).join('');
      // A month's name goes above the week with its first day, unless there's no room for it.
      let last = -3;
      $('.cal-months').innerHTML = weeks
        .map((w, i) => {
          const start = w.find((k) => k && k.endsWith('-01'));
          if (!start || i - last < 3 || i > weeks.length - 2) return '';
          last = i;
          return tr`<button data-cal="recap" data-month="${start.slice(0, 7)}" style="grid-column:${i + 1}" title="${esc(say(start, { month: 'long' }))} in numbers">${esc(say(start, { month: 'short' }))}</button>`;
        })
        .join('');
      // January 5, 2026 is a Monday.
      $('.cal-names').innerHTML = Array.from({ length: 7 }, (_, i) => `<span>${i % 2 ? esc(new Date(2026, 0, 4 + firstDay + i, 12).toLocaleDateString(tr.dates, { weekday: 'short' })) : ''}</span>`).join('');
      const seen = weeks.flat().filter((k) => k && days()[k]);
      const best = D.longest(Object.fromEntries(seen.map((k) => [k, 1])), look().rest);
      $('.cal-top > span').textContent = seen.length ? `${many(seen.length, 'day')} ${year ? tr`in ${year}` : tr('in the last twelve months')}${best > 1 ? tr` · longest row: ${best} days` : ''}` : tr('Nothing here yet');
      const now_ = D.dateOf(today).getFullYear();
      const first = Object.keys(days()).sort()[0];
      const from = first ? Math.max(now_ - 9, Number(first.slice(0, 4))) : now_;
      const years = Array.from({ length: now_ - from + 1 }, (_, i) => now_ - i);
      $('.cal-years').innerHTML = years.length > 1 ? [null, ...years].map((y) => `<button data-cal="year" data-year="${y || ''}" aria-pressed="${y === year}">${y || tr('12 months')}</button>`).join('') : '';
    }

    function dayDetails() {
      const items = itemsOn(picked);
      return tr`<div class="day-info"><strong>${esc(say(picked, LONG))}</strong><span>${days()[picked] ? esc(summary(days()[picked])) : tr('Nothing on this day')}</span>
        <input class="text-field" data-note maxlength="${D.NOTE}" placeholder="Add a little note" aria-label="Note for this day" value="${esc(notes()[picked] || '')}" />
        ${items.length ? `<div>${items.slice(0, 12).map(chip).join('')}</div>` : ''}</div>`;
    }
    const chip = (x) => `<button class="chip-btn" data-item="${esc(x.id)}"><span class="dot c-${x.color}"></span><span class="clip">${esc(x.name)}</span></button>`;

    /** What was made on this day a month or a year ago. */
    function beforeHtml(now) {
      for (const { key, months } of D.sameDayBefore(now)) {
        const items = itemsOn(key, true).slice(0, 3);
        if (items.length) return `<span>${months < 12 ? tr`${many(months, 'month')} ago today` : tr`${many(months / 12, 'year')} ago today`}</span>${items.map(chip).join('')}`;
      }
      return '';
    }

    function draw(now = Date.now()) {
      const today = D.key(now);
      const { goal, rest } = look();
      const [headline, more] = cheer(days(), now, { goal, rest });
      const before = beforeHtml(now);
      const key = JSON.stringify([today, open, year, picked, goal, rest, headline, more, days(), notes(), picked && itemsOn(picked), before]);
      if (key === drawn) return;
      const typing = document.activeElement && root.contains(document.activeElement) && document.activeElement.dataset.note !== undefined;
      drawn = key;
      const done = D.thisWeek(days(), now, firstDay);
      const ring = $('.goal');
      ring.toggleAttribute('hidden', !goal);
      ring.classList.toggle('reached', done >= goal);
      ring.setAttribute('aria-label', tr`${done} of ${goal} days this week`);
      ring.querySelector('.done').style.strokeDasharray = `${done ? Math.min(100, (done / (goal || 1)) * 100) : 0} 200`;
      ring.querySelector('text').textContent = `${done}/${goal}`;
      $('h2').textContent = headline;
      $('.cal-words p').textContent = more;
      strip.innerHTML = D.weeks(now, 26, firstDay).map((w) => `<span>${w.map((k) => square(k, today)).join('')}</span>`).join('');
      strip.setAttribute('aria-expanded', open);
      root.classList.toggle('open', open);
      if (open) drawYear(now, today);
      if (!hint.textContent) hint.textContent = title(today);
      $('.cal-full').classList.toggle('open', open);
      $('.cal-full').inert = !open;
      if (picked && !typing) $('.cal-day > div').innerHTML = dayDetails(); // stays there while it folds away
      $('.cal-day').classList.toggle('open', !!picked);
      $('.cal-day').inert = !picked;
      $('.cal-before').innerHTML = before;
      $('.cal-before').hidden = !before;
    }

    function toggle(on = !open) {
      if (on === open) return;
      open = on;
      year = picked = null;
      hint.textContent = '';
      draw();
    }

    function pick(k) {
      picked = k;
      if (k) hint.textContent = title(k);
      draw();
    }

    root.addEventListener('click', (e) => {
      const day = e.target.closest('[data-day]');
      const item = e.target.closest('[data-item]');
      const b = e.target.closest('[data-cal]');
      if (item) onItem(item.dataset.item);
      else if (e.target.closest('.cal-strip')) {
        toggle(true);
        const t = grid.querySelector('[tabindex="0"]');
        if (t && e.detail === 0) t.focus({ preventScroll: true }); // with the keyboard
      } else if (day) {
        pick(picked === day.dataset.day ? null : day.dataset.day);
        const again = grid.querySelector(`[data-day="${day.dataset.day}"]`);
        if (again) again.focus({ preventScroll: true }); // it was drawn anew
      } else if (b && b.dataset.cal === 'less') toggle(false);
      else if (b && b.dataset.cal === 'recap') onRecap(b.dataset.month);
      else if (b && b.dataset.cal === 'year') {
        year = Number(b.dataset.year) || null;
        picked = null;
        draw();
      }
    });
    root.addEventListener('pointerover', (e) => {
      const day = e.target.closest('[data-day]');
      if (day) hint.textContent = title(day.dataset.day);
    });
    root.addEventListener('input', (e) => {
      if (e.target.dataset.note === undefined) return;
      onNote(picked, e.target.value);
      hint.textContent = title(picked);
      draw();
    });
    root.addEventListener('keydown', (e) => {
      const day = e.target.dataset.day;
      const step = day && { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (step) {
        e.preventDefault();
        const next = grid.querySelector(`[data-day="${D.shift(day, step)}"]`);
        if (!next) return;
        e.target.tabIndex = -1;
        next.tabIndex = 0;
        next.focus({ preventScroll: true });
        hint.textContent = title(next.dataset.day);
      } else if (e.key === 'Escape' && (open || picked)) {
        e.stopPropagation();
        toggle(false);
        strip.focus({ preventScroll: true });
      } else if (e.key === 'Enter' && e.target.dataset.note !== undefined) e.target.blur();
    });

    // Scrolling over it unfolds the year. Not when the page scrolled it under the mouse.
    let meant = false;
    let turned = 0;
    root.addEventListener('pointermove', (e) => (meant = meant || Math.abs(e.movementX) + Math.abs(e.movementY) > 0));
    root.addEventListener('pointerleave', () => (meant = false));
    root.closest('.scroll').addEventListener('scroll', () => (meant = false), { passive: true });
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

  window.PVCalendar = { create, cheer, summary, firstDay };
})();
