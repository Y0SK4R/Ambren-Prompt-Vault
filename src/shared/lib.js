/*
 * Ambren — shared, dependency-free logic.
 * Loaded as a plain <script> in the renderer (exposes window.PV)
 * and via require() in Node for tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./links'), require('./theme'), require('./writing'), require('./days'));
  else root.PV = factory(root.PVLinks, root.PVTheme, root.PVWriting, root.PVDays);
})(typeof self !== 'undefined' ? self : this, function (Links, Theme, Writing, Days) {
  'use strict';

  const SCHEMA_VERSION = 1;
  const TRASH_DAYS = 30; // unless you choose something else: one of KEEP_DELETED, where 0 is until you delete it
  const KEEP_DELETED = [7, 30, 90, 0];
  const DAY = 24 * 60 * 60 * 1000;
  const COLORS = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'indigo', 'gray'];
  const THEMES = ['system', 'light', 'dark'];
  const SORTS = ['updated', 'created', 'title', 'used', 'rating', 'own'];
  const CLICK_FEELS = ['soft', 'crisp', 'deep', 'own'];
  const KEY_FEELS = { tight: tr('Tight'), full: tr('Full'), creamy: tr('Creamy'), office: tr('Quiet Office'), typewriter: tr('Typewriter') };
  const VOICE_LANGUAGES = {
    auto: tr('Recognize it'),
    en: tr('English'), nl: tr('Dutch'), de: tr('German'), fr: tr('French'), es: tr('Spanish'), it: tr('Italian'), pt: tr('Portuguese'), pl: tr('Polish'),
    sv: tr('Swedish'), da: tr('Danish'), no: tr('Norwegian'), tr: tr('Turkish'), uk: tr('Ukrainian'), ru: tr('Russian'), ar: tr('Arabic'), hi: tr('Hindi'),
    zh: tr('Chinese'), ja: tr('Japanese'), ko: tr('Korean'), id: tr('Indonesian')
  }; // a choice only makes it faster and surer; "auto" knows many more
  const DOCK_SIDES = ['left', 'bottom', 'right'];
  const REMINDERS = [0, 2, 3, 5, 7];
  const DOCK_RESTS = [3, 5, 10, 30, 0, -1]; // seconds; 0 is only while typing, -1 never
  // The parts of the home screen in their first order. `sized` ones can show fewer or more.
  const HOME_PARTS = {
    calendar: { name: tr('Calendar') },
    search: { name: tr('Search') },
    writing: { name: tr('Continue Writing') },
    recent: { name: tr('Use Again'), sized: true },
    daily: { name: tr('Prompt of the Day') },
    favorites: { name: tr('Favorites'), sized: true },
    links: { name: tr('Links'), sized: true },
    categories: { name: tr('Categories') }
  };
  const HOME_SIZES = { small: 3, medium: 6, large: 12 };
  // What can be in the dock. `place` ones are somewhere to go, and the highlight slides between them.
  const DOCK_ITEMS = {
    home: { name: tr('Home'), place: true },
    all: { name: tr('Prompts'), place: true },
    links: { name: tr('Links'), place: true },
    favorites: { name: tr('Favorites'), place: true },
    recent: { name: tr('Recent'), place: true },
    archive: { name: tr('Archive'), place: true },
    trash: { name: tr('Deleted'), place: true },
    new: { name: tr('New') },
    search: { name: tr('Search') },
    settings: { name: tr('Settings') },
    speak: { name: tr('Speak') },
    link: { name: tr('Add Link') },
    surprise: { name: tr('Surprise') }
  };
  const DOCK_FIRST = ['home', 'all', 'links', 'favorites', 'recent', 'new', 'search', 'settings'];
  // The categories of Settings.
  const SETTINGS_PAGES = ['you', 'writing', 'appearance', 'dock', 'home', 'general', 'sorting', 'sounds', 'voice', 'library', 'phone', 'help'];
  const BUZZES = ['off', 'light', 'normal', 'strong'];
  const DOCK_LEAVES = ['bubble', 'slide', 'fade'];
  const BUBBLES = ['round', 'drop', 'star'];
  // For writing: names of fonts, the styles are in styles.css.
  const WRITE_FONTS = { standard: tr('Standard'), system: tr('System'), serif: tr('Serif'), mono: tr('Typewriter') };
  const BOTS = ['ChatGPT', 'Claude', 'Gemini', 'Copilot', 'Perplexity', 'Grok', 'DeepSeek', 'Mistral', 'Meta AI'];
  const DEFAULT_HOTKEY = 'CommandOrControl+Shift+Space';
  const DEFAULT_SETTINGS = Object.freeze({
    theme: 'system', // light, dark, or what Windows uses
    palette: 'classic', // one of the themes in theme.js, or 'custom'
    custom: Theme.DEFAULT_CUSTOM,
    hotkey: DEFAULT_HOTKEY,
    closeToTray: true,
    launchAtLogin: false,
    sort: 'updated',
    linkPreviews: true, // read a page's title, description and icon when a link is saved
    intro: true, // play the opening animation
    startHome: true, // open on the home screen
    home: Object.keys(HOME_PARTS).map((id) => ({ id, size: 'medium', off: false })), // its parts, in order
    name: '', // for the greeting
    picture: '', // a small picture next to it, as a data URL
    backdrop: false, // an own picture behind everything, kept in a file of its own
    backdropStrength: 45, // how clearly you see it, 0 to 100
    compact: false, // lower rows and cards
    dockItems: DOCK_FIRST, // the dock's buttons, in order
    backup: true, // a backup every day
    backupFolder: '', // where; '' is next to the library
    settingsPage: 'you', // the category of Settings that was open last
    lastWrite: null, // where you stopped writing: { id, at, when, words }
    battery: true, // fewer effects on battery power
    buzz: 'normal', // how strongly a phone taps back when you copy, pin or hold something, one of BUZZES
    oneTap: false, // on a phone, tapping a prompt copies it
    float: false, // a bubble with your favorites over other apps, on a phone
    tips: true, // small tips, each once
    tipsSeen: [], // which ones, and the day of the last one
    tipDay: '',
    insertTab: 0, // the tab of Insert that was open last
    showAbout: false, // the date, words and characters above a prompt
    exchanged: {}, // what this library had in common with each connected device, see exchange.js
    joining: null, // how a phone's things and a computer's come together the first time: { bring, give }
    outbox: {}, // what's on its way to each of them
    arrived: [], // what the computer sent to this phone, until it's been looked at
    got: [], // what came from them lately, so that nothing arrives twice
    rules: [], // the user's own sorting rules, see normalizeRules
    introSound: true, // and its sound
    clickSounds: false,
    clickFeel: 'soft', // or one of CLICK_FEELS
    ownClick: null, // the user's own click, { name, sound }
    typeSounds: false,
    keyFeel: 'tight', // or one of KEY_FEELS
    quiet: Theme.DEFAULT_QUIET, // the hours without sounds
    voiceLanguage: 'auto', // or one of VOICE_LANGUAGES
    voiceCommands: true, // "new line" starts a new line
    voiceModel: 'accurate', // or 'fast'
    microphone: null, // { id, name }, or what Windows uses
    round: 100, // how round the corners are, in percent
    glass: 50, // how see-through the dock is, 0 to 100
    magnify: true, // the dock's icons grow under the mouse
    seasonal: true, // snow in December
    dock: 'bottom', // or 'left', 'right'
    dockSize: 100, // in percent
    dockLabels: true, // names under the icons
    dockRest: 5, // when it goes away, one of DOCK_RESTS
    dockLeave: 'bubble', // how it goes, one of DOCK_LEAVES
    bubble: 'round', // the bubble's shape, one of BUBBLES
    dockPop: false, // a soft pop when it turns into a bubble
    vivid: true, // the glass takes on the colors behind it
    shine: true, // a light on the glass follows the mouse
    glow: true, // slow moving color on the home screen
    liveWords: true, // see your words while you speak
    goal: 4, // days a week to use the app; 0 is no goal
    restDays: [], // weekdays (0 is Sunday) that don't end a row of days
    remind: 3, // days away before a gentle reminder; 0 is never
    reminded: '', // the day it was last given for
    yearSeen: '', // the last year whose summary was opened, '2026'
    recapSeen: '', // the last month whose summary was offered, '2026-12'
    hotkeyOpens: 'bar', // or 'app'
    pasteFor: true, // the quick bar pastes into the program you're using
    saveKeys: 'double', // Ctrl+C twice saves what was copied; or a shortcut, or '' for off
    desktopDock: 'off', // a small dock while the window is closed: 'desktop' is behind other windows, 'top' in front
    ownLooks: {}, // how windows of their own look: { id: { see, top } }
    updates: true, // look for new versions and install them
    welcomed: true, // false until the first steps are done
    tour: '', // the version whose news was shown
    black: false, // pure black in dark mode
    schedule: Theme.DEFAULT_SCHEDULE, // themes that change by the time of day
    writeFont: 'standard', // the font of prompts, one of WRITE_FONTS
    writeSize: 15, // and its size
    roleColors: true, // instructions, context and examples have a color in the margin
    plainWords: [], // words the check leaves alone
    tagIdeas: true, // offers tags under a prompt
    showBots: false, // which chatbot a prompt works best with, in the lists
    symbols: [], // the ones used last
    ownRoles: [], // the user's own roles and answer formats to insert
    ownFormats: [],
    keepDeleted: TRASH_DAYS, // days that deleted things are kept, one of KEEP_DELETED
    milestones: null // the highest ones reached, { items, copies }; null until first counted
  });

  // {{ name }}, {{ name: number }} or {{ name | hint }}: any characters except braces and newlines.
  // What's in it begins and ends with something other than a space, so there's only one way to read a long row of spaces.
  const VAR_SOURCE = '\\{\\{\\s*([^\\s{}](?:[^{}\\n]*[^\\s{}])?)\\s*\\}\\}';

  function uid() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  function str(v) {
    return typeof v === 'string' ? v : v == null ? '' : String(v);
  }

  function toTime(v, fallback) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const d = Date.parse(v);
      if (!Number.isNaN(d)) return d;
    }
    return fallback;
  }

  /* ---------- variables ---------- */

  const KINDS = { number: 'number', date: 'date', 'yes/no': 'yesno', 'yes or no': 'yesno', text: 'text', long: 'long' };

  /**
   * What's between the braces: { name, kind, hint }. Only the kinds above count, so "Note: short" is just a name.
   * "tone = formal, friendly" has `options`, of which ": several" allows more than one, and "detail: 1-10" is
   * a slider from `least` to `most`.
   */
  function parseBlank(inner) {
    const bar = inner.indexOf('|');
    const hint = bar > 0 ? inner.slice(bar + 1).trim() : '';
    const name = (bar > 0 ? inner.slice(0, bar) : inner).trim();
    const list = /^([^=]*[^=!<>\s])\s*=(?![=>])([^]*,[^]*)$/.exec(name);
    if (list) {
      const several = /:\s*(?:several|multiple)\s*$/i;
      const options = [...new Set(list[2].replace(several, '').split(',').map((o) => o.trim()).filter(Boolean))];
      if (options.length > 1) return { name: list[1].trim(), kind: several.test(list[2]) ? 'several' : 'choice', hint, options };
    }
    const range = /^([^]*\S)\s*:\s*(\d{1,4})\s*[-–]\s*(\d{1,4})$/.exec(name);
    if (range && Number(range[2]) < Number(range[3])) return { name: range[1], kind: 'slider', hint, least: Number(range[2]), most: Number(range[3]) };
    const colon = name.lastIndexOf(':');
    const kind = colon > 0 ? KINDS[name.slice(colon + 1).trim().toLowerCase()] : undefined;
    return { name: kind ? name.slice(0, colon).trim() : name, kind: kind || 'text', hint };
  }

  /** For lists: only the names, without kinds and hints. */
  const shortBlanks = (text) => text.replace(new RegExp(VAR_SOURCE, 'g'), (_, inner) => `{{${parseBlank(inner).name}}}`);

  /** Each blank once. A kind or hint may be given wherever the blank appears. */
  function extractBlanks(text) {
    const map = new Map();
    for (const m of stripComments(text).matchAll(new RegExp(VAR_SOURCE, 'g'))) {
      const b = parseBlank(m[1]);
      if (!b.name) continue;
      const known = map.get(b.name);
      if (!known) map.set(b.name, b);
      else {
        const hint = known.hint || b.hint;
        if (known.kind === 'text') Object.assign(known, b);
        known.hint = hint;
      }
    }
    return [...map.values()];
  }

  function extractVariables(text) {
    return extractBlanks(text).map((b) => b.name);
  }

  /** A value as it appears in the text. Dates are kept as 2026-12-31 and written out; several choices as lines. */
  function blankText(kind, value) {
    const v = value === undefined || value === null ? '' : String(value);
    if (kind === 'several') return v.split('\n').filter(Boolean).join(', ').replace(/, ([^,]*)$/, tr(' and ') + '$1');
    const d = kind === 'date' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(v);
    return d ? new Date(+d[1], d[2] - 1, +d[3]).toLocaleDateString(tr.dates, { dateStyle: 'long' }) : v;
  }

  /** Splits text into plain parts and blanks: [{ text }, { text, name, value }]. `value` is '' while empty.
   * When it's a piece of a longer text, `whole` is that text. */
  function splitBlanks(text, values, whole) {
    const vals = values || {};
    const s = str(text);
    const kinds = Object.fromEntries(extractBlanks(whole === undefined ? s : whole).map((b) => [b.name, b.kind]));
    const parts = [];
    let last = 0;
    for (const m of s.matchAll(new RegExp(VAR_SOURCE, 'g'))) {
      const { name } = parseBlank(m[1]);
      if (m.index > last) parts.push({ text: s.slice(last, m.index) });
      parts.push({ text: m[0], name, value: Object.prototype.hasOwnProperty.call(vals, name) ? blankText(kinds[name], vals[name]) : '' });
      last = m.index + m[0].length;
    }
    if (last < s.length) parts.push({ text: s.slice(last) });
    return parts;
  }

  function fillVariables(text, values) {
    return splitBlanks(text, values)
      .map((p) => p.value || p.text)
      .join('');
  }

  /* ---------- private comments ---------- */

  // %% only for me %%: the spaces are needed, so that code such as "%%i" or "100%%" is left alone. It ends at the first end there is.
  const COMMENT_SOURCE = '%%(?=\\s)(?:(?!\\s%%(?![%\\w]))[\\s\\S])*\\s%%(?![%\\w])';

  function splitComments(text) {
    const s = str(text);
    const parts = [];
    let last = 0;
    if (s.includes('%%')) {
      for (const m of s.matchAll(new RegExp(COMMENT_SOURCE, 'g'))) {
        parts.push({ text: s.slice(last, m.index), comment: false }, { text: m[0], comment: true });
        last = m.index + m[0].length;
      }
    }
    parts.push({ text: s.slice(last), comment: false });
    return parts;
  }

  /** The text without its private comments, and without the empty lines they'd leave behind. */
  function stripComments(text) {
    const s = str(text);
    if (!s.includes('%%')) return s;
    const out = s
      .replace(new RegExp(`^[ \\t]*${COMMENT_SOURCE}[ \\t]*(?:\\r?\\n|(?![\\s\\S]))`, 'gm'), '')
      .replace(new RegExp(`^${COMMENT_SOURCE}[ \\t]*`, 'gm'), '')
      .replace(new RegExp(`[ \\t]?${COMMENT_SOURCE}`, 'g'), '');
    return out === s || s.endsWith('\n') ? out : out.replace(/\n$/, '');
  }

  const COMMENTS = new RegExp(COMMENT_SOURCE, 'g');

  /** What gets copied: without private comments, and without the signs around ==highlights==. */
  const plainText = (text) => Writing.stripHighlights(stripComments(text));

  /** Where the headings and checklists are in a text. */
  const outline = (text) => Writing.outline(str(text), COMMENTS);

  /** The text as it's shown when the headings with these indexes are folded. */
  const foldText = (text, folded, bodies) => Writing.fold(str(text), folded, bodies, COMMENTS);

  // The marks of a list with what to do and what not: "✓ Be specific".
  const DO_DONT = /^([ \t]*(?:[-*+] )?)([✓✗])(?= )/gm;

  /** The whole text again: { text, folded }, with the indexes of the folded headings. */
  function unfoldText(shown, bodies) {
    const { text, at } = Writing.unfold(shown, bodies);
    return { text, folded: at.length ? outline(text).headings.filter((h) => at.includes(h.from)).map((h) => h.index) : [] };
  }

  /**
   * The text cut into pieces for drawing: [{ text, kinds }], where kinds are those in `more`
   * ([{ kind, from, to }]) and any of 'aside', 'green', 'blue', 'pink', 'blank', 'marked', 'head', 'check', 'done' and 'fold'. `simple` leaves out blanks and comments.
   */
  function editorParts(text, simple, more = []) {
    const ranges = [...more];
    const add = (kind, from, to) => ranges.push({ kind, from, to });
    if (!simple) {
      let at = 0;
      for (const c of splitComments(text)) {
        if (c.comment) add('aside', at, at + c.text.length);
        else {
          let b = at;
          for (const x of splitBlanks(c.text)) {
            if (x.name) add('blank', b, b + x.text.length);
            b += x.text.length;
          }
        }
        at += c.text.length;
      }
    }
    Writing.highlights(text, COMMENTS).forEach((h) => {
      add('marked', h.from, h.to);
      if (h.color !== 'yellow') add(h.color, h.from, h.to);
    });
    const { headings, checks } = outline(text);
    headings.forEach((h) => add('head', h.from, h.from + h.level));
    checks.forEach((c) => {
      add('check', c.from, c.to);
      if (c.done) add('done', c.to + 1, c.lineEnd);
    });
    for (const m of text.matchAll(DO_DONT)) add(m[2] === '✓' ? 'yes' : 'no', m.index + m[1].length, m.index + m[1].length + 1);
    for (const m of text.matchAll(Writing.FOLD)) add('fold', m.index, m.index + m[0].length);
    if (!ranges.length) return [{ text, kinds: [] }];
    const starts = new Map();
    const stops = new Map();
    const push = (map, at, r) => map.set(at, (map.get(at) || []).concat(r));
    ranges.forEach((r) => {
      if (r.to <= r.from) return;
      push(starts, r.from, r);
      push(stops, r.to, r);
    });
    const cuts = [...new Set([0, text.length, ...starts.keys(), ...stops.keys()])].sort((a, b) => a - b);
    const on = new Set();
    const parts = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      (stops.get(cuts[i]) || []).forEach((r) => on.delete(r));
      (starts.get(cuts[i]) || []).forEach((r) => on.add(r));
      parts.push({ text: text.slice(cuts[i], cuts[i + 1]), kinds: [...on].map((r) => r.kind) });
    }
    return parts;
  }

  /** Cuts a text at its highlights: [{ text, marked, color }], without the == signs. */
  function splitHighlights(text) {
    const parts = [];
    let last = 0;
    for (const { from, to, lead, color } of Writing.highlights(text)) {
      parts.push({ text: text.slice(last, from), marked: false }, { text: text.slice(from + lead, to - 2), marked: true, color });
      last = to;
    }
    return parts.concat({ text: text.slice(last), marked: false }).filter((p) => p.text);
  }

  /* ---------- tags ---------- */

  function normalizeTag(t) {
    return str(t)
      .replace(/[,\n\r\t]/g, ' ')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }

  function uniqueTags(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach((t) => {
      const n = normalizeTag(t);
      if (n && !seen.has(n.toLowerCase())) {
        seen.add(n.toLowerCase());
        out.push(n);
      }
    });
    return out;
  }

  /* ---------- pages ---------- */

  /** The pages of a prompt: [{ name, from, start, end }], or [] when it has none. */
  const pagesOf = (p) => (p.paged ? Writing.pages(p.content) : []);

  /** The text of one page, or of the whole prompt when it has no pages. */
  function pageText(p, i = 0) {
    const all = pagesOf(p);
    const page = all[Math.min(i, all.length - 1)];
    return page ? p.content.slice(page.start, page.end) : p.content;
  }

  /** Changes the list of pages: [{ name, text }]. With one page left, the prompt has no pages any more. */
  function setPages(p, list) {
    delete p.folded; // the headings have other numbers now
    if (list.length > 1) {
      p.paged = true;
      p.content = Writing.joinPages(list);
    } else {
      delete p.paged;
      p.content = list[0].text;
    }
  }

  const pageList = (p) => (p.paged ? pagesOf(p).map((x) => ({ name: x.name, text: p.content.slice(x.start, x.end) })) : [{ name: tr('Page 1'), text: p.content }]);

  /** The text of all pages, with their names as headings. */
  const allPages = (p) => (pagesOf(p).length ? pageList(p).map((x) => `## ${x.name}\n\n${x.text.trim()}`).join('\n\n') : p.content);

  /* ---------- model ---------- */

  const MOST_SAVED = 30;
  /** The versions of a prompt that have a name, newest first. */
  function normalizeSaved(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
      .filter((v) => v && typeof v === 'object' && str(v.id) && typeof v.text === 'string' && !seen.has(v.id) && seen.add(v.id))
      .map((v) => ({ id: str(v.id).slice(0, 60), name: str(v.name).trim().slice(0, 60) || tr('Version'), at: toTime(v.at, 0), title: str(v.title), text: v.text, ...(v.paged ? { paged: true } : {}) }))
      .sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1))
      .slice(0, MOST_SAVED);
  }

  function newPrompt(fields, now) {
    const t = typeof now === 'number' ? now : Date.now();
    return normalizePrompt(Object.assign({ id: uid(), createdAt: t, updatedAt: t }, fields || {}), t);
  }

  function normalizePrompt(p, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const src = p && typeof p === 'object' ? p : {};
    const createdAt = toTime(src.createdAt, t);
    const useCount = Number.isFinite(Number(src.useCount)) ? Math.max(0, Math.floor(Number(src.useCount))) : 0;
    const item = {
      id: str(src.id) || uid(),
      title: str(src.title),
      content: str(src.content),
      categoryId: src.categoryId ? str(src.categoryId) : null,
      tags: uniqueTags(src.tags),
      favorite: !!src.favorite,
      createdAt,
      updatedAt: toTime(src.updatedAt, createdAt),
      useCount,
      lastUsedAt: toTime(src.lastUsedAt, null),
      deletedAt: toTime(src.deletedAt, null),
      archivedAt: toTime(src.archivedAt, null)
    };
    const folded = Array.isArray(src.folded) ? [...new Set(src.folded.filter((n) => Number.isInteger(n) && n >= 0))].slice(0, Writing.MOST_FOLDS) : [];
    if (folded.length) item.folded = folded; // the headings whose sections are folded away
    if (src.kind !== 'link') {
      if (src.paged === true && Writing.pages(item.content).length) item.paged = true;
      const saved = normalizeSaved(src.saved);
      if (saved.length) item.saved = saved;
      if (str(src.bot).trim()) item.bot = str(src.bot).trim().slice(0, 30); // the chatbot it works best with
      const { limit } = src;
      if (limit && Number.isInteger(limit.n) && limit.n > 0) item.limit = { n: Math.min(limit.n, 1e6), by: limit.by === 'tokens' ? 'tokens' : 'words' };
    }
    // The devices that this isn't shared with. Every device keeps this to itself, see sync.js.
    const apart = normalizeApart(src.apart);
    if (apart.length) item.apart = apart;
    if (src.pinned === true) item.pinned = true; // stays on top of its lists
    if (Number.isFinite(src.order)) item.order = src.order; // its place in the user's own order
    // A link is a library item with an address; its `content` is the user's own note.
    const url = src.kind === 'link' ? Links.normalizeUrl(src.url) : null;
    if (url) {
      item.kind = 'link';
      item.url = url;
      item.categoryId = null;
      item.description = str(src.description).slice(0, 600);
      item.rating = Number.isInteger(src.rating) && src.rating > 0 ? Math.min(5, src.rating) : 0; // stars; 0 is none
      item.icon = isIcon(src.icon) ? src.icon : '';
      item.typeLocked = !!src.typeLocked && !!linkType(src.linkType);
      item.linkType = linkType(src.linkType) ? src.linkType : Links.classifyLink(item);
    } else if (src.kind === 'link' && str(src.url).trim()) {
      // An address that can't be opened safely is kept as text so nothing is lost.
      item.content = [str(src.url).trim(), item.content].filter(Boolean).join('\n\n');
    }
    return item;
  }

  /* ---------- links ---------- */

  function isLink(p) {
    return !!p && p.kind === 'link';
  }

  function linkType(id) {
    return Links.LINK_TYPES.find((t) => t.id === id) || null;
  }

  function isIcon(v) {
    return typeof v === 'string' && v.length <= 60000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v);
  }

  /** `url` must come from Links.normalizeUrl. The title stays empty until the page or the user gives one. */
  function newLink(url, lib, fields, now) {
    return newPrompt(Object.assign({ kind: 'link', url, linkType: linkTypeFor(lib, { url, tags: fields && fields.tags }) }, fields || {}), now);
  }

  function findLink(lib, url) {
    const key = Links.linkKey(url);
    const same = lib.prompts.filter((p) => isLink(p) && Links.linkKey(p.url) === key);
    return same.find((p) => !p.deletedAt) || same[0] || null;
  }

  /** Fills in what was read from the page. Never replaces a title or type the user chose. */
  function applyPreview(lib, link, preview) {
    const pv = preview || {};
    if (pv.description) link.description = str(pv.description).slice(0, 600);
    if (isIcon(pv.icon)) link.icon = pv.icon;
    // Repository pages have long, noisy titles; "owner/repo" from the address reads better.
    if (!link.title.trim() && !Links.isRepoUrl(link.url)) link.title = Links.pageTitle(pv.title, link.url);
    if (!link.typeLocked) {
      link.linkType = linkTypeFor(lib, Object.assign({}, link, { title: pv.title || link.title }));
    }
  }

  /** The types in use, in their fixed order: [{ id, name, color, count }]. */
  function usedLinkTypes(lib) {
    const counts = countViews(lib).link;
    return Links.LINK_TYPES.filter((t) => counts[t.id]).map((t) => Object.assign({ count: counts[t.id] }, t));
  }

  /** Ids of devices, for what isn't shared with them. */
  const normalizeApart = (list) => [...new Set((Array.isArray(list) ? list : []).filter((d) => typeof d === 'string' && /^[\w-]{1,60}$/.test(d)))];

  function normalizeCategory(c) {
    const src = c && typeof c === 'object' ? c : {};
    const apart = normalizeApart(src.apart);
    return {
      ...(apart.length ? { apart } : {}), // see sync.js
      id: str(src.id) || uid(),
      name: str(src.name).trim().slice(0, 60) || tr('Untitled'),
      color: COLORS.includes(src.color) ? src.color : 'blue',
      ...(src.off === true ? { off: true } : {}) // stays off the phones
    };
  }

  /* ---------- the user's own sorting rules ---------- */

  const RULE_KINDS = { tag: tr('Tagged'), words: tr('Contains'), site: tr('From site') };

  /** [{ by, value, to }]: things tagged / containing / from `value` go to 'cat:<id>' or 'link:<type>'. */
  function normalizeRules(list) {
    return (Array.isArray(list) ? list : [])
      .filter((r) => r && typeof r === 'object' && Object.hasOwn(RULE_KINDS, r.by))
      .slice(0, 100)
      .map((r) => ({ by: r.by, value: str(r.value).slice(0, 120), to: /^(cat|link):./.test(r.to) ? r.to : '' }));
  }

  /** `value` may be several words with commas in between; one of them is enough. */
  function ruleMatches(rule, item) {
    const wanted = rule.value.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
    if (rule.by === 'tag') return wanted.some((w) => (item.tags || []).some((t) => t.toLowerCase() === normalizeTag(w)));
    if (rule.by === 'site') {
      const host = item.url ? Links.hostOf(item.url) : '';
      return !!host && wanted.map((w) => Links.hostOf(Links.normalizeUrl(w) || '')).some((w) => w && (host === w || host.endsWith('.' + w)));
    }
    const text = [item.title, item.content, item.url, item.description].filter(Boolean).join('\n').toLowerCase();
    return wanted.some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(text));
  }

  /** Where the first rule that fits sends an item: 'cat:…', 'link:…' or null. */
  function ruleFor(lib, item) {
    const rules = (lib && lib.settings && lib.settings.rules) || [];
    const exists = (to) => (item.url ? to.startsWith('link:') && !!linkType(to.slice(5)) : to.startsWith('cat:') && lib.categories.some((c) => c.id === to.slice(4)));
    const rule = rules.find((r) => exists(r.to) && ruleMatches(r, item));
    return rule ? rule.to : null;
  }

  /** The type for a link: the user's rules first, then the built-in ones. */
  function linkTypeFor(lib, info) {
    const to = ruleFor(lib, info);
    return to ? to.slice(5) : Links.classifyLink(info, lib ? lib.prompts : []);
  }

  /** Where the rules would move an item to, or null. What the user has filed themselves stays where it is. */
  function sortedPlace(lib, p) {
    if (p.deletedAt || p.archivedAt || (isLink(p) ? p.typeLocked : p.categoryId)) return null;
    const to = ruleFor(lib, p);
    return to && !(isLink(p) && p.linkType === to.slice(5)) ? to : null;
  }

  /* ---------- milestones ---------- */

  const MILESTONES = { items: [10, 50, 100, 250, 500, 1000, 2500, 5000], copies: [100, 500, 1000, 2500, 5000, 10000] };

  function normalizeMilestones(m) {
    if (!m || typeof m !== 'object') return null;
    const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    return { items: n(m.items), copies: n(m.copies) };
  }

  /** The highest milestones this library has passed. */
  function reachedMilestones(lib) {
    const kept = lib.prompts.filter((p) => !p.deletedAt && !isEmptyPrompt(p));
    const count = { items: kept.length, copies: lib.prompts.reduce((n, p) => n + (isLink(p) ? 0 : p.useCount), 0) };
    const last = (key) => MILESTONES[key].filter((m) => m <= count[key]).pop() || 0;
    return { items: last('items'), copies: last('copies') };
  }

  const percent = (v, most, fallback) => (Number.isFinite(v) ? Math.min(most, Math.max(0, Math.round(v))) : fallback);

  /** Half a second of sound at most, as base64. */
  function normalizeClick(c) {
    if (!c || typeof c !== 'object' || typeof c.sound !== 'string') return null;
    if (!c.sound || c.sound.length > 60000 || !/^[A-Za-z0-9+/]+=*$/.test(c.sound)) return null;
    return { name: str(c.name).slice(0, 60) || tr('My sound'), sound: c.sound };
  }

  /** Is this a picture as it's kept, such as "data:image/jpeg;base64,…"? */
  const isPicture = (v) => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);

  /** Known buttons, each once. Settings can always be reached. */
  function normalizeDock(list) {
    if (!Array.isArray(list)) return [...DOCK_FIRST];
    const items = [...new Set(list.filter((id) => Object.hasOwn(DOCK_ITEMS, id)))];
    return items.includes('settings') ? items : items.concat('settings');
  }

  function normalizeExchanged(marks) {
    const all = marks && typeof marks === 'object' && !Array.isArray(marks) ? Object.entries(marks) : [];
    return Object.fromEntries(all.filter(([id, mark]) => /^[\w-]{1,60}$/.test(id) && typeof mark === 'string' && mark && mark.length < 200));
  }

  /** Something sent from one device to another, or null: { id, title, text, link, at }. */
  function normalizeParcel(raw) {
    if (!raw || typeof raw !== 'object' || !str(raw.id) || !str(raw.text).trim()) return null;
    return { id: str(raw.id).slice(0, 59), title: str(raw.title).slice(0, 300), text: str(raw.text).slice(0, 500000), link: raw.link === true, at: Number.isFinite(raw.at) ? raw.at : 0 };
  }

  const MOST_PARCELS = 20;
  function normalizeOutbox(raw) {
    const all = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw) : [];
    const lists = all.filter(([id, list]) => /^[\w-]{1,60}$/.test(id) && Array.isArray(list)).map(([id, list]) => [id, list.map(normalizeParcel).filter(Boolean).slice(-MOST_PARCELS)]);
    return Object.fromEntries(lists.filter(([, list]) => list.length));
  }

  function normalizeHome(list) {
    const parts = new Map();
    (Array.isArray(list) ? list : []).concat(Object.keys(HOME_PARTS).map((id) => ({ id }))).forEach((h) => {
      if (!h || !Object.hasOwn(HOME_PARTS, h.id) || parts.has(h.id)) return;
      parts.set(h.id, { id: h.id, size: Object.hasOwn(HOME_SIZES, h.size) ? h.size : 'medium', off: h.off === true });
    });
    return [...parts.values()];
  }

  function normalizeOwnLooks(raw) {
    const list = Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(-200);
    return Object.fromEntries(list.map(([id, l]) => [id, { see: Math.min(80, percent(l && l.see, 100, 0)), top: !!(l && l.top) }]).filter(([, l]) => l.see || l.top));
  }

  function normalizeLastWrite(w) {
    if (!w || typeof w !== 'object' || !w.id) return null;
    const n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return { id: str(w.id), ...(n(w.page) ? { page: n(w.page) } : {}), at: n(w.at), when: n(w.when), words: str(w.words).slice(-160), on: w.on === 'phone' ? 'phone' : 'computer' };
  }

  /** The user's own texts to insert. */
  const normalizeOwnTexts = (list) => [...new Set((Array.isArray(list) ? list : []).map((t) => str(t).trim().slice(0, 500)).filter(Boolean))].slice(0, 40);

  function normalizeSettings(s) {
    const src = s && typeof s === 'object' ? s : {};
    return {
      theme: THEMES.includes(src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
      palette: Theme.isPalette(src.palette) ? src.palette : DEFAULT_SETTINGS.palette,
      custom: Theme.normalizeCustom(src.custom),
      hotkey: typeof src.hotkey === 'string' ? src.hotkey : DEFAULT_SETTINGS.hotkey,
      closeToTray: typeof src.closeToTray === 'boolean' ? src.closeToTray : DEFAULT_SETTINGS.closeToTray,
      launchAtLogin: typeof src.launchAtLogin === 'boolean' ? src.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
      sort: SORTS.includes(src.sort) ? src.sort : DEFAULT_SETTINGS.sort,
      linkPreviews: typeof src.linkPreviews === 'boolean' ? src.linkPreviews : DEFAULT_SETTINGS.linkPreviews,
      startHome: src.startHome !== false,
      home: normalizeHome(src.home),
      language: tr.names[src.language] ? src.language : '', // '' until it's known
      name: str(src.name).slice(0, 40),
      picture: isPicture(src.picture) && src.picture.length <= 60000 ? src.picture : '',
      backdrop: src.backdrop === true,
      backdropStrength: percent(src.backdropStrength, 100, DEFAULT_SETTINGS.backdropStrength),
      compact: src.compact === true,
      dockItems: normalizeDock(src.dockItems),
      backup: src.backup !== false,
      backupFolder: str(src.backupFolder).slice(0, 1000),
      settingsPage: SETTINGS_PAGES.includes(src.settingsPage) ? src.settingsPage : DEFAULT_SETTINGS.settingsPage,
      lastWrite: normalizeLastWrite(src.lastWrite),
      battery: src.battery !== false,
      buzz: src.buzz === false ? 'off' : BUZZES.includes(src.buzz) ? src.buzz : DEFAULT_SETTINGS.buzz, // it was a switch before 2.5
      oneTap: src.oneTap === true,
      float: src.float === true,
      tips: src.tips !== false,
      tipsSeen: (Array.isArray(src.tipsSeen) ? src.tipsSeen : []).filter((id) => typeof id === 'string' && id.length < 20).slice(-40),
      tipDay: str(src.tipDay).slice(0, 10),
      insertTab: percent(src.insertTab, 3, 0),
      showAbout: src.showAbout === true,
      exchanged: normalizeExchanged(src.exchanged),
      joining: src.joining && typeof src.joining === 'object' ? { bring: src.joining.bring !== false, give: src.joining.give !== false } : null,
      outbox: normalizeOutbox(src.outbox),
      arrived: (Array.isArray(src.arrived) ? src.arrived : []).map(normalizeParcel).filter(Boolean).slice(-MOST_PARCELS),
      got: (Array.isArray(src.got) ? src.got : []).filter((id) => typeof id === 'string' && id && id.length < 60).slice(-40),
      rules: normalizeRules(src.rules),
      intro: typeof src.intro === 'boolean' ? src.intro : DEFAULT_SETTINGS.intro,
      introSound: typeof src.introSound === 'boolean' ? src.introSound : DEFAULT_SETTINGS.introSound,
      clickSounds: src.clickSounds === true,
      clickFeel: CLICK_FEELS.includes(src.clickFeel) && (src.clickFeel !== 'own' || normalizeClick(src.ownClick)) ? src.clickFeel : DEFAULT_SETTINGS.clickFeel,
      ownClick: normalizeClick(src.ownClick),
      typeSounds: src.typeSounds === true,
      quiet: Theme.normalizeQuiet(src.quiet),
      keyFeel: Object.hasOwn(KEY_FEELS, src.keyFeel) ? src.keyFeel : DEFAULT_SETTINGS.keyFeel,
      voiceLanguage: Object.hasOwn(VOICE_LANGUAGES, src.voiceLanguage) ? src.voiceLanguage : DEFAULT_SETTINGS.voiceLanguage,
      voiceCommands: src.voiceCommands !== false,
      voiceModel: src.voiceModel === 'fast' ? 'fast' : 'accurate',
      microphone: src.microphone && src.microphone.id ? { id: str(src.microphone.id), name: str(src.microphone.name).slice(0, 80) || tr('Microphone') } : null,
      round: percent(src.round, 150, DEFAULT_SETTINGS.round),
      glass: percent(src.glass, 100, DEFAULT_SETTINGS.glass),
      magnify: src.magnify !== false,
      seasonal: src.seasonal !== false,
      dock: DOCK_SIDES.includes(src.dock) ? src.dock : DEFAULT_SETTINGS.dock,
      dockSize: Math.max(75, percent(src.dockSize, 130, DEFAULT_SETTINGS.dockSize)),
      dockLabels: src.dockLabels !== false,
      dockRest: DOCK_RESTS.includes(src.dockRest) ? src.dockRest : DEFAULT_SETTINGS.dockRest,
      dockLeave: DOCK_LEAVES.includes(src.dockLeave) ? src.dockLeave : DEFAULT_SETTINGS.dockLeave,
      bubble: BUBBLES.includes(src.bubble) ? src.bubble : DEFAULT_SETTINGS.bubble,
      dockPop: typeof src.dockPop === 'boolean' ? src.dockPop : src.clickSounds === true, // who has click sounds gets this one too
      vivid: src.vivid !== false,
      shine: src.shine !== false,
      glow: src.glow !== false,
      liveWords: src.liveWords !== false,
      black: src.black === true,
      schedule: Theme.normalizeSchedule(src.schedule),
      goal: percent(src.goal, 7, DEFAULT_SETTINGS.goal),
      restDays: Array.isArray(src.restDays) ? [...new Set(src.restDays.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].slice(0, 6) : [],
      remind: REMINDERS.includes(src.remind) ? src.remind : DEFAULT_SETTINGS.remind,
      reminded: str(src.reminded).slice(0, 10),
      yearSeen: str(src.yearSeen).slice(0, 4),
      recapSeen: str(src.recapSeen).slice(0, 7),
      hotkeyOpens: src.hotkeyOpens === 'app' ? 'app' : 'bar',
      pasteFor: src.pasteFor !== false,
      saveKeys: typeof src.saveKeys === 'string' ? src.saveKeys : DEFAULT_SETTINGS.saveKeys,
      desktopDock: ['desktop', 'top'].includes(src.desktopDock) ? src.desktopDock : 'off',
      ownLooks: normalizeOwnLooks(src.ownLooks),
      updates: src.updates !== false,
      welcomed: src.welcomed !== false,
      tour: str(src.tour).slice(0, 12),
      writeFont: Object.hasOwn(WRITE_FONTS, src.writeFont) ? src.writeFont : DEFAULT_SETTINGS.writeFont,
      writeSize: Math.max(13, percent(src.writeSize, 24, DEFAULT_SETTINGS.writeSize)),
      roleColors: src.roleColors !== false,
      plainWords: [...new Set((Array.isArray(src.plainWords) ? src.plainWords : []).map((w) => str(w).trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 60),
      tagIdeas: src.tagIdeas !== false,
      showBots: src.showBots === true,
      symbols: (Array.isArray(src.symbols) ? src.symbols : []).filter((x) => typeof x === 'string' && x && x.length < 4).slice(0, 6),
      ownRoles: normalizeOwnTexts(src.ownRoles),
      ownFormats: normalizeOwnTexts(src.ownFormats),
      keepDeleted: KEEP_DELETED.includes(src.keepDeleted) ? src.keepDeleted : DEFAULT_SETTINGS.keepDeleted,
      milestones: normalizeMilestones(src.milestones)
    };
  }

  /** Accepts a library object, or a bare array of prompts. Never throws. */
  function normalizeLibrary(raw, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const src = Array.isArray(raw) ? { prompts: raw } : raw && typeof raw === 'object' ? raw : {};

    const categories = [];
    const catIds = new Set();
    (Array.isArray(src.categories) ? src.categories : []).forEach((c) => {
      const n = normalizeCategory(c);
      if (catIds.has(n.id)) n.id = uid();
      catIds.add(n.id);
      categories.push(n);
    });

    const prompts = [];
    const ids = new Set();
    (Array.isArray(src.prompts) ? src.prompts : []).forEach((p) => {
      const n = normalizePrompt(p, t);
      if (ids.has(n.id)) n.id = uid();
      ids.add(n.id);
      if (n.categoryId && !catIds.has(n.categoryId)) n.categoryId = null;
      prompts.push(n);
    });

    return {
      version: SCHEMA_VERSION,
      categories,
      prompts,
      days: src.days && typeof src.days === 'object' ? Days.normalize(src.days) : Days.fromItems(prompts),
      dayNotes: Days.normalizeNotes(src.dayNotes),
      uses: Days.normalizeUses(src.uses),
      settings: normalizeSettings(src.settings)
    };
  }

  const daysKept = (lib) => (lib && lib.settings && KEEP_DELETED.includes(lib.settings.keepDeleted) ? lib.settings.keepDeleted : TRASH_DAYS);

  /** Permanently removes what has been in Recently Deleted longer than you chose. */
  function purgeTrash(lib, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const days = daysKept(lib);
    if (!days) return 0;
    const before = lib.prompts.length;
    lib.prompts = lib.prompts.filter((p) => !(p.deletedAt && t - p.deletedAt > days * DAY));
    return before - lib.prompts.length;
  }

  /** Null when it isn't deleted, or stays until you delete it. */
  function daysLeftInTrash(p, now, lib) {
    const days = daysKept(lib);
    if (!p.deletedAt || !days) return null;
    const t = typeof now === 'number' ? now : Date.now();
    return Math.max(0, Math.ceil((p.deletedAt + days * DAY - t) / DAY));
  }

  function isEmptyPrompt(p) {
    return !isLink(p) && !p.title.trim() && !p.content.trim() && p.tags.length === 0;
  }

  /* ---------- querying ---------- */

  function categoryName(lib, id) {
    const c = id ? lib.categories.find((x) => x.id === id) : null;
    return c ? c.name : '';
  }

  /** Returns 0 when the prompt doesn't match, otherwise a relevance score. */
  function matchScore(p, tokens, catName) {
    if (!tokens.length) return 1;
    const link = isLink(p);
    const title = (link ? displayTitle(p) : p.title).toLowerCase();
    const content = (link ? `${p.url} ${p.description} ${p.content}` : p.content).toLowerCase();
    const tags = p.tags.map((x) => x.toLowerCase());
    const cat = (catName || '').toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (tok.startsWith('#') && tok.length > 1) {
        const want = tok.slice(1);
        if (!tags.some((x) => x.includes(want))) return 0;
        score += 5;
        continue;
      }
      let s = 0;
      if (title.includes(tok)) s += 10;
      if (tags.some((x) => x.includes(tok))) s += 5;
      if (cat.includes(tok)) s += 3;
      if (content.includes(tok)) s += 1;
      if (!s) return 0;
      score += s;
    }
    return score;
  }

  function tokenize(query) {
    return str(query).toLowerCase().split(/\s+/).filter(Boolean);
  }

  function compareBy(sort) {
    switch (sort) {
      case 'created':
        return (a, b) => b.createdAt - a.createdAt;
      case 'title':
        return (a, b) => {
          const ta = displayTitle(a).toLowerCase();
          const tb = displayTitle(b).toLowerCase();
          return ta.localeCompare(tb) || b.updatedAt - a.updatedAt;
        };
      case 'rating':
        return (a, b) => (b.rating || 0) - (a.rating || 0) || b.updatedAt - a.updatedAt;
      case 'used':
        return (a, b) => b.useCount - a.useCount || (b.lastUsedAt || 0) - (a.lastUsedAt || 0) || b.updatedAt - a.updatedAt;
      case 'own': // what has no place yet is new, and goes on top
        return (a, b) => (a.order ?? -1) - (b.order ?? -1) || b.createdAt - a.createdAt;
      case 'updated':
      default:
        return (a, b) => b.updatedAt - a.updatedAt;
    }
  }

  /** Gives everything a place in the user's own order, starting from another one. */
  function startOwnOrder(lib, sort) {
    [...lib.prompts].sort(compareBy(sort)).forEach((p, i) => (p.order = i));
  }

  /** Puts an item right before another one in the user's own order, or right after one. */
  function moveInOrder(lib, id, { before, after }) {
    const list = [...lib.prompts].sort(compareBy('own'));
    const from = list.findIndex((p) => p.id === id);
    if (from < 0) return;
    const [item] = list.splice(from, 1);
    const next = list.findIndex((p) => p.id === (before || after));
    if (next < 0) return;
    list.splice(before ? next : next + 1, 0, item);
    list.forEach((p, i) => (p.order = i));
  }

  function inView(p, view) {
    if (view === 'trash') return !!p.deletedAt;
    if (p.deletedAt) return false;
    if (view === 'archive' || p.archivedAt) return view === 'archive' && !!p.archivedAt;
    if (view === 'home') return false; // it has its own page, see homeSections
    if (!view || view === 'all') return !isLink(p);
    if (view === 'links') return isLink(p);
    if (view.startsWith('link:')) return isLink(p) && p.linkType === view.slice(5);
    if (view === 'favorites') return p.favorite;
    if (view === 'recent') return !!p.lastUsedAt;
    if (view === 'uncategorized') return !p.categoryId && !isLink(p);
    if (view.startsWith('cat:')) return p.categoryId === view.slice(4);
    if (view.startsWith('tag:')) {
      const want = view.slice(4).toLowerCase();
      return p.tags.some((x) => x.toLowerCase() === want);
    }
    return true;
  }

  function getVisiblePrompts(lib, opts) {
    const o = opts || {};
    const view = o.view || 'all';
    const tokens = tokenize(o.query);
    let cmp;
    if (view === 'recent') cmp = (a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
    else if (view === 'trash') cmp = (a, b) => (b.deletedAt || 0) - (a.deletedAt || 0);
    else if (view === 'archive') cmp = (a, b) => (b.archivedAt || 0) - (a.archivedAt || 0);
    else cmp = compareBy(o.sort);

    const scored = [];
    for (const p of lib.prompts) {
      // Searching from All Prompts (where the global shortcut usually lands) finds links too.
      const everywhere = view === 'all' && tokens.length > 0 && !p.deletedAt;
      if (!everywhere && !inView(p, view)) continue;
      const score = matchScore(p, tokens, isLink(p) ? linkType(p.linkType).name : categoryName(lib, p.categoryId));
      if (score > 0) scored.push({ p, score });
    }
    // What's archived can be found, but comes last. Lists that are about time have no pins.
    const pins = !tokens.length && !['recent', 'trash', 'archive'].includes(view);
    scored.sort((a, b) => !!a.p.archivedAt - !!b.p.archivedAt || (pins && !!b.p.pinned - !!a.p.pinned) || (tokens.length ? b.score - a.score : 0) || cmp(a.p, b.p));
    let list = scored.map((x) => x.p);
    if (view === 'recent') list = list.slice(0, 50);
    return list;
  }

  function countViews(lib) {
    const counts = { all: 0, favorites: 0, recent: 0, uncategorized: 0, trash: 0, archive: 0, links: 0, cat: {}, tag: {}, link: {} };
    lib.categories.forEach((c) => (counts.cat[c.id] = 0));
    for (const p of lib.prompts) {
      if (p.deletedAt) {
        counts.trash++;
        continue;
      }
      if (p.archivedAt) {
        counts.archive++;
        continue;
      }
      if (p.favorite) counts.favorites++;
      if (p.lastUsedAt) counts.recent++;
      if (isLink(p)) {
        counts.links++;
        counts.link[p.linkType] = (counts.link[p.linkType] || 0) + 1;
        continue;
      }
      counts.all++;
      if (!p.categoryId) counts.uncategorized++;
      else if (p.categoryId in counts.cat) counts.cat[p.categoryId]++;
    }
    counts.recent = Math.min(counts.recent, 50);
    return counts;
  }

  /** What the home screen shows, for its parts as in settings.home. Nothing is in two places. */
  function homeSections(lib, parts = []) {
    const most = (id) => {
      const h = parts.find((x) => x.id === id);
      return h && h.off ? 0 : HOME_SIZES[h ? h.size : 'medium'];
    };
    const live = lib.prompts.filter((p) => !p.deletedAt && !p.archivedAt && !isEmptyPrompt(p));
    const taken = new Set();
    const take = (list, part, cmp) =>
      list
        .filter((p) => !taken.has(p.id))
        .sort(cmp)
        .slice(0, most(part))
        .map((p) => (taken.add(p.id), p));
    const used = live.filter((p) => !isLink(p) && p.lastUsedAt);
    const recent = take(used, 'recent', (a, b) => b.lastUsedAt - a.lastUsedAt);
    const favorites = take(live.filter((p) => p.favorite), 'favorites', (a, b) => b.useCount - a.useCount || b.updatedAt - a.updatedAt);
    return {
      recent,
      favorites,
      fresh: recent.length < 3 ? take(live.filter((p) => !isLink(p)), 'recent', compareBy('updated')) : [],
      links: take(live.filter(isLink), 'links', compareBy('rating')),
      prompts: live.filter((p) => !isLink(p)).length,
      saved: live.filter(isLink).length
    };
  }

  /** One of your own prompts, another one each day. Null while there are only a few. */
  function dailyPrompt(lib, now) {
    const pool = lib.prompts.filter((p) => !isLink(p) && !p.deletedAt && !p.archivedAt && !isEmptyPrompt(p));
    if (pool.length < 3) return null;
    const day = Days.key(now);
    const draw = (id) => {
      let h = 2166136261;
      for (const c of day + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      return (h ^ (h >>> 13)) >>> 0;
    };
    return pool.map((p) => ({ p, n: draw(p.id) })).reduce((a, b) => (b.n < a.n ? b : a)).p;
  }

  /** All tags used by non-deleted prompts: [{ name, count }] sorted by name. */
  function allTags(lib) {
    const map = new Map();
    for (const p of lib.prompts) {
      if (p.deletedAt || p.archivedAt) continue;
      for (const t of p.tags) {
        const k = t.toLowerCase();
        const e = map.get(k);
        if (e) e.count++;
        else map.set(k, { name: t, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }

  function renameTag(lib, from, to) {
    const f = from.toLowerCase();
    const n = normalizeTag(to);
    if (!n) return 0;
    let changed = 0;
    for (const p of lib.prompts) {
      if (!p.tags.some((x) => x.toLowerCase() === f)) continue;
      p.tags = uniqueTags(p.tags.map((x) => (x.toLowerCase() === f ? n : x)));
      changed++;
    }
    return changed;
  }

  function removeTag(lib, tag) {
    const f = tag.toLowerCase();
    let changed = 0;
    for (const p of lib.prompts) {
      const next = p.tags.filter((x) => x.toLowerCase() !== f);
      if (next.length !== p.tags.length) {
        p.tags = next;
        changed++;
      }
    }
    return changed;
  }

  /* ---------- display helpers ---------- */

  const LEAD = /^(?:please|can you|could you|i want you to|i need you to|i would like you to|help me(?: to)?|your (?:task|job|goal) is to|for this (?:conversation|chat|task)),?\s+/i;
  const ROLE = /^(?:you are|you're|you will be|act as|pretend to be|imagine you are|behave as)\s+(?:an?|the|my)?\s*/i;
  const ROLE_END = /\s(?:who|that|which|with|reviewing|helping|working|specializing|and|for|in|at|to|when)\s/i;
  const LOOSE_END = /\s+(?:an?|the|my|your|this|that|these|it|to|of|in|on|for|with|and|or|so|as|at|by|from|into|me|like|below)$/i;

  /** A short title made from the prompt's own words, or ''. */
  function suggestTitle(text) {
    const s = plainText(text).replace(new RegExp(VAR_SOURCE, 'g'), (_, inner) => parseBlank(inner).name);
    const front = /^---\s*\n(?:[^\n]*\n)*?name:\s*([^\n]+)/.exec(s);
    if (front) return front[1].trim().replace(/^["']|["']$/g, '').slice(0, 60);
    const line = s
      .split('\n')
      .map((l) => l.replace(/^[\s#>*\-–•]+/, '').replace(/[*_`]/g, '').trim())
      .find((l) => /[\p{L}\p{N}]{2}/u.test(l));
    if (!line) return '';
    let t = line.split(/[.!?:;](?:\s|$)/)[0].trim();
    while (LEAD.test(t)) t = t.replace(LEAD, '');
    if (ROLE.test(t)) t = t.replace(ROLE, '').split(ROLE_END)[0];
    t = t.split(',')[0].split(/\s+/).slice(0, 6).join(' ');
    while (LOOSE_END.test(t)) t = t.replace(LOOSE_END, '');
    if (t.length > 60) t = t.slice(0, 60).trim();
    return t.length < 3 ? '' : t[0].toUpperCase() + t.slice(1);
  }

  function firstLine(text) {
    const line = str(text).split('\n').find((l) => l.trim());
    return line ? line.trim() : '';
  }

  function displayTitle(p) {
    const t = p.title.trim();
    if (t) return t;
    if (isLink(p)) return Links.titleFromUrl(p.url);
    const l = firstLine(shortBlanks(plainText(pageText(p))));
    return l ? (l.length > 80 ? l.slice(0, 80) + '…' : l) : tr('New Prompt');
  }

  function snippet(p) {
    if (isLink(p)) return (p.description || p.content).replace(/\s+/g, ' ').trim().slice(0, 140);
    let body = plainText(pageText(p));
    if (!p.title.trim()) {
      const lines = body.split('\n');
      const i = lines.findIndex((l) => l.trim());
      body = i >= 0 ? lines.slice(i + 1).join('\n') : '';
    }
    const s = shortBlanks(body)
      .replace(/^[ \t]*(?:#{1,6} |[-*+] \[[ xX]\] )/gm, '') // signs of headings and checklists
      .replace(/\s+/g, ' ')
      .trim();
    return s.length > 140 ? s.slice(0, 140) + '…' : s;
  }

  /* ---------- Markdown export ---------- */

  const HEADING_RE = /^#{1,6}\s/;
  const FRONT_MATTER_RE = /^---[ \t]*\n/;

  /**
   * The prompt as a Markdown document: "# Title", a blank line, then the prompt text.
   * No heading is added when the prompt has no title (its first line already acts as one),
   * when the text starts with its own heading, or when it starts with YAML front matter
   * (as in a SKILL.md), which must stay on the first line.
   */
  function toMarkdown(p, text) {
    const body = str(text === undefined ? p.content : text)
      .replace(/\r\n?/g, '\n')
      .replace(/^\s*\n/, '')
      .replace(/\s+$/, '');
    const title = str(p.title).trim().replace(/\s+/g, ' ');
    if (!title || HEADING_RE.test(firstLine(body)) || FRONT_MATTER_RE.test(body)) return body + '\n';
    return body ? `# ${title}\n\n${body}\n` : `# ${title}\n`;
  }

  const RESERVED_NAME_RE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

  /** A file name that is safe on Windows, built from the prompt's title, ending in .md. */
  function markdownFileName(p) {
    let name = (str(p.title).trim() || firstLine(pageText(p)).replace(/^#+\s*/, ''))
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (name.length > 80) name = name.slice(0, 80).trim();
    name = name.replace(/[. ]+$/, '');
    if (!name) name = tr('Prompt');
    if (RESERVED_NAME_RE.test(name)) name += ' prompt';
    return name + '.md';
  }

  function textStats(text) {
    const s = plainText(text);
    const words = (s.trim().match(/\S+/g) || []).length;
    return { chars: s.length, words, tokens: Math.ceil(s.length / 4) };
  }

  function startOfDay(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  // Making one of these takes long, and a list needs many.
  const formats = {};
  const formatted = (d, o) => {
    const key = JSON.stringify(o);
    return (formats[key] = formats[key] || new Intl.DateTimeFormat(tr.dates, o)).format(d);
  };

  /** Apple Notes–style relative date: time today, "Yesterday", weekday, or date. */
  function formatDate(ts, now) {
    if (!ts) return '';
    const n = typeof now === 'number' ? now : Date.now();
    const days = Math.round((startOfDay(n) - startOfDay(ts)) / DAY);
    const d = new Date(ts);
    if (days <= 0) return formatted(d, { hour: 'numeric', minute: '2-digit' });
    if (days === 1) return tr('Yesterday');
    if (days < 7) return formatted(d, { weekday: 'long' });
    return formatted(d, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /* ---------- import / merge ---------- */

  /**
   * Merges an imported library into `base` without mutating either.
   * Categories match by id, then by name. Prompts with an existing id are
   * replaced only if the imported copy was edited more recently.
   */
  function mergeLibraries(base, incoming) {
    const lib = JSON.parse(JSON.stringify(base));
    const inc = normalizeLibrary(incoming);
    const catMap = new Map();
    let categoriesAdded = 0;
    for (const c of inc.categories) {
      let target = lib.categories.find((x) => x.id === c.id);
      if (!target) target = lib.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (!target) {
        target = Object.assign({}, c);
        lib.categories.push(target);
        categoriesAdded++;
      }
      catMap.set(c.id, target.id);
    }
    let added = 0;
    let updated = 0;
    for (const p of inc.prompts) {
      const copy = Object.assign({}, p, { categoryId: p.categoryId ? catMap.get(p.categoryId) || null : null });
      const i = lib.prompts.findIndex((x) => x.id === p.id);
      if (i === -1) {
        lib.prompts.push(copy);
        added++;
      } else if (p.updatedAt > lib.prompts[i].updatedAt) {
        lib.prompts[i] = copy;
        updated++;
      }
    }
    lib.days = Days.merge(lib.days, inc.days);
    lib.dayNotes = { ...inc.dayNotes, ...lib.dayNotes };
    return { lib, added, updated, categoriesAdded };
  }

  /* ---------- first run ---------- */

  function createDefaultLibrary(now) {
    const t = typeof now === 'number' ? now : Date.now();
    const cats = {
      skills: { id: uid(), name: tr('Skills'), color: 'purple' },
      instructions: { id: uid(), name: tr('Instructions'), color: 'blue' },
      writing: { id: uid(), name: tr('Writing'), color: 'orange' },
      coding: { id: uid(), name: tr('Coding'), color: 'green' }
    };
    const prompts = [
      {
        title: tr('Welcome to Ambren'),
        favorite: true,
        tags: ['tips'],
        content:
          tr('Ambren keeps all your chatbot prompts in one place.\n\n') +
          tr('• Press Ctrl+N to write a new prompt, Ctrl+F to search.\n') +
          tr('• Click Copy (or press Ctrl+Enter) to put a prompt on your clipboard, then paste it into ChatGPT, Claude, Gemini or any chatbot.\n') +
          tr('• Write {{blanks}} like {{this}} and Ambren asks you to fill them in each time you copy.\n') +
          tr('• Press Ctrl+Shift+Space anywhere in Windows to find a prompt in a small bar and paste it.\n') +
          tr('• Copy a text with Ctrl+C and press C once more to save it.\n') +
          tr('• Drag prompts down to the dock to file them. Right-click for more options.\n\n') +
          tr('You can delete this prompt whenever you like.')
      },
      {
        title: tr('Explain it simply'),
        categoryId: cats.instructions.id,
        tags: ['learning'],
        content:
          tr('Explain {{topic}} to me like I am a smart beginner.\n\n') +
          tr('- Start with a one-sentence summary.\n') +
          tr('- Use one everyday analogy.\n') +
          tr('- Then go one level deeper, with a short example.\n') +
          tr('- End with the three things I should remember.')
      },
      {
        title: tr('Senior code reviewer'),
        categoryId: cats.coding.id,
        tags: ['review'],
        content:
          tr('You are a senior {{language}} engineer reviewing a pull request.\n\n') +
          tr('Review the code below for bugs, security problems and readability. ') +
          tr('List the most serious issues first. For each one, quote the line, explain the problem in one sentence and show the fix.\n\n') +
          tr('```\n{{code}}\n```')
      },
      {
        title: tr('Rewrite in my voice'),
        categoryId: cats.writing.id,
        tags: ['editing'],
        content:
          tr('Rewrite the text below so it sounds {{tone}}. Keep my meaning and any facts exactly the same, ') +
          tr('keep it about the same length, and do not add new claims.\n\n{{text}}')
      },
      {
        title: tr('Brainstorm partner skill'),
        categoryId: cats.skills.id,
        tags: ['thinking'],
        content:
          tr('For this conversation, act as my brainstorming partner.\n\n') +
          tr('Rules:\n') +
          tr('1. Ask me one question at a time.\n') +
          tr('2. Build on my answers instead of changing the subject.\n') +
          tr('3. When I say "summarize", give me the best ideas so far as a short list.\n\n') +
          tr('The topic is: {{topic}}')
      }
    ];
    return normalizeLibrary(
      {
        categories: Object.values(cats),
        prompts: prompts.map((p, i) => Object.assign({ id: uid(), createdAt: t - i * 60000, updatedAt: t - i * 60000 }, p)),
        days: {},
        settings: { ...DEFAULT_SETTINGS, welcomed: false }
      },
      t
    );
  }

  return {
    SCHEMA_VERSION,
    TRASH_DAYS,
    KEEP_DELETED,
    WRITE_FONTS,
    BOTS,
    MOST_SAVED,
    normalizeSaved,
    normalizeOwnTexts,
    pagesOf,
    pageText,
    setPages,
    pageList,
    allPages,
    firstLine,
    COLORS,
    THEMES,
    SORTS,
    DEFAULT_HOTKEY,
    DEFAULT_SETTINGS,
    uid,
    MILESTONES,
    DOCK_SIDES,
    DOCK_RESTS,
    REMINDERS,
    HOME_PARTS,
    HOME_SIZES,
    DOCK_ITEMS,
    DOCK_FIRST,
    SETTINGS_PAGES,
    MOST_PARCELS,
    normalizeParcel,
    isPicture,
    startOwnOrder,
    moveInOrder,
    dailyPrompt,
    CLICK_FEELS,
    KEY_FEELS,
    VOICE_LANGUAGES,
    reachedMilestones,
    parseBlank,
    extractBlanks,
    splitBlanks,
    splitComments,
    stripComments,
    plainText,
    outline,
    foldText,
    unfoldText,
    editorParts,
    splitHighlights,
    RULE_KINDS,
    linkTypeFor,
    sortedPlace,
    homeSections,
    suggestTitle,
    extractVariables,
    fillVariables,
    normalizeTag,
    uniqueTags,
    newPrompt,
    normalizePrompt,
    normalizeCategory,
    normalizeSettings,
    normalizeLibrary,
    purgeTrash,
    daysLeftInTrash,
    isEmptyPrompt,
    isLink,
    linkType,
    newLink,
    findLink,
    applyPreview,
    usedLinkTypes,
    categoryName,
    matchScore,
    getVisiblePrompts,
    countViews,
    allTags,
    renameTag,
    removeTag,
    displayTitle,
    snippet,
    toMarkdown,
    markdownFileName,
    textStats,
    formatDate,
    mergeLibraries,
    createDefaultLibrary
  };
});
