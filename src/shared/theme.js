/*
 * Themes: turns a palette, or the user's own colors, into the app's color variables.
 * Text colors are adjusted until they're readable, whatever was picked.
 * Loaded as a plain <script> in the renderer (exposes window.PVTheme) and via require() in Node.
 */
if (typeof module === 'object' && module.exports) require('./tongue');
(function (root, theme) {
  if (typeof module === 'object' && module.exports) module.exports = theme;
  else root.PVTheme = theme;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  const PALETTES = [
    { id: 'classic', name: tr('Classic'), accent: '#007aff', accentDark: '#0a84ff', tint: '#007aff', strength: 0 },
    { id: 'ocean', name: tr('Ocean'), accent: '#0a8ea6', accentDark: '#17a2bb', tint: '#00a7c7', strength: 55 },
    { id: 'forest', name: tr('Forest'), accent: '#2b8a57', accentDark: '#38a169', tint: '#3aa868', strength: 55 },
    { id: 'sunset', name: tr('Sunset'), accent: '#e5540f', accentDark: '#f0652a', tint: '#ff7a2f', strength: 55 },
    { id: 'lavender', name: tr('Lavender'), accent: '#8052d6', accentDark: '#9a6ff0', tint: '#8f5cff', strength: 55 }
  ];
  const SWATCHES = ['#007aff', '#5856d6', '#af52de', '#ff2d55', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#30b0c7', '#8e8e93'];
  const DEFAULT_CUSTOM = Object.freeze({ accent: '#ff2d55', tint: '#ff2d55', strength: 50 });

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  /** `amount` (0 to 1) of b in a. */
  const mix = (a, b, amount) => {
    const y = rgb(b);
    return hex(rgb(a).map((v, i) => v + (y[i] - v) * amount));
  };
  const alpha = (color, a) => `rgba(${rgb(color).join(', ')}, ${a})`;

  function luminance(color) {
    const [r, g, b] = rgb(color).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  /** Moves a color towards black or white until it's readable on every one of the backgrounds. */
  function readable(color, backgrounds, ratio, dark) {
    for (let i = 0; i <= 20; i++) {
      const c = mix(color, dark ? '#ffffff' : '#000000', i / 20);
      if (backgrounds.every((bg) => contrast(c, bg) >= ratio)) return c;
    }
    return dark ? '#ffffff' : '#000000';
  }

  const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  const isPalette = (id) => id === 'custom' || PALETTES.some((p) => p.id === id);

  function normalizeCustom(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const n = Number(src.strength);
    return {
      accent: isColor(src.accent) ? src.accent.toLowerCase() : DEFAULT_CUSTOM.accent,
      tint: isColor(src.tint) ? src.tint.toLowerCase() : DEFAULT_CUSTOM.tint,
      strength: src.strength != null && Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : DEFAULT_CUSTOM.strength
    };
  }

  /* ---------- themes that change by themselves ---------- */

  const DEFAULT_SCHEDULE = Object.freeze({ on: false, day: 'ocean', night: 'lavender', dayAt: '07:00', nightAt: '19:00' });
  const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

  function normalizeSchedule(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const or = (ok, key) => (ok(src[key]) ? src[key] : DEFAULT_SCHEDULE[key]);
    return { on: src.on === true, day: or(isPalette, 'day'), night: or(isPalette, 'night'), dayAt: or(isTime, 'dayAt'), nightAt: or(isTime, 'nightAt') };
  }

  /** 'day' or 'night'. The day may start after the night does, for people who live that way. */
  function partOfDay(schedule, date) {
    return isBetween(schedule.dayAt, schedule.nightAt, date) ? 'day' : 'night';
  }

  /** The palette to show at this moment. */
  const activePalette = (settings, date) => (settings.schedule && settings.schedule.on ? settings.schedule[partOfDay(settings.schedule, date)] : settings.palette);

  /** Is it between two times of the day? The end may be the next morning. */
  function isBetween(from, to, date) {
    const now = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    return from <= to ? now >= from && now < to : now >= from || now < to;
  }

  const DEFAULT_QUIET = Object.freeze({ on: false, from: '22:00', to: '07:00' });
  function normalizeQuiet(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return { on: src.on === true, from: isTime(src.from) ? src.from : DEFAULT_QUIET.from, to: isTime(src.to) ? src.to : DEFAULT_QUIET.to };
  }
  const isQuiet = (quiet, date) => quiet.on && isBetween(quiet.from, quiet.to, date);

  /** The seasonal look for a day, or null. */
  const season = (date) => ({ 3: 'blossom', 6: 'fireflies', 9: 'leaves', 11: 'snow' })[date.getMonth()] || null;

  /** The color variables (without "--") for settings { palette, custom, glass }. */
  function colors(settings, dark) {
    const p = settings.palette === 'custom' ? normalizeCustom(settings.custom) : PALETTES.find((x) => x.id === settings.palette) || PALETTES[0];
    const accent = (dark && p.accentDark) || p.accent;
    const tinted = (base, most) => mix(base, p.tint, (most * p.strength) / 100);
    const black = dark && settings.black; // for screens that turn black pixels off
    const win = black ? '#000000' : dark ? tinted('#1f1f22', 0.13) : tinted('#ffffff', 0.09);
    const list = black ? '#000000' : dark ? tinted('#1b1b1e', 0.17) : tinted('#fafafb', 0.17);
    const elevated = dark ? tinted(black ? '#1f1f22' : '#2e2e33', 0.15) : tinted('#ffffff', 0.05);
    const all = [win, list, elevated];
    // 0 is solid, 50 is how it's meant to be, 100 is nearly clear.
    const see = settings.glass == null ? 50 : settings.glass;
    const normal = dark ? 0.6 : 0.62;
    const solid = see <= 50 ? 1 - (see / 50) * (1 - normal) : normal - ((see - 50) / 50) * (normal - 0.35);
    return {
      accent,
      'accent-hover': mix(accent, dark ? '#ffffff' : '#000000', 0.13),
      'accent-soft': alpha(accent, dark ? 0.24 : 0.14),
      'accent-text': readable(accent, all, 4.5, dark),
      'on-accent': contrast('#ffffff', accent) >= 3 ? '#ffffff' : '#1d1d1f',
      window: win,
      detail: win,
      list,
      elevated,
      glass: alpha(dark ? tinted('#424248', 0.22) : tinted('#ffffff', 0.12), Math.round(solid * 100) / 100),
      text: readable(dark ? '#e6e6eb' : '#1d1d1f', all, 7, dark),
      'text-2': readable(dark ? '#a1a1a6' : '#6e6e73', all, 4.5, dark),
      'text-3': readable(dark ? '#86868b' : '#8e8e93', all, 3, dark)
    };
  }

  /**
   * The style sheet for the settings, with the light and the dark colors, so that switching between
   * them is up to the browser. `previews` adds the colors for the theme cards in Settings.
   */
  function css(settings, date, previews) {
    const { custom, glass, round, black } = settings;
    const looks = [[':root', activePalette(settings, date)]];
    if (previews) PALETTES.map((t) => t.id).concat('custom').forEach((id) => looks.push([`[data-palette="${id}"] .theme-art`, id]));
    const rules = (dark) =>
      looks
        .map(([selector, id]) => {
          const all = Object.entries(colors({ palette: id, custom, glass, black }, dark));
          return `${selector} { ${all.map(([name, value]) => `--${name}: ${value}`).join('; ')} }`;
        })
        .join('\n');
    return `:root { --round: ${round / 100} }\n${rules(false)}\n@media (prefers-color-scheme: dark) {\n${rules(true)}\n}`;
  }

  return { css, PALETTES, SWATCHES, DEFAULT_CUSTOM, DEFAULT_SCHEDULE, colors, contrast, normalizeCustom, normalizeSchedule, DEFAULT_QUIET, normalizeQuiet, isQuiet, season, partOfDay, activePalette, isPalette };
})());
