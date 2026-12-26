/*
 * Ambren — reads the title, description and icon address out of a page's HTML.
 * Pure text processing: nothing on the page is run or added to the app. No network.
 */
(function (root, factory) {
  const page = factory();
  if (typeof module === 'object' && module.exports) module.exports = page;
  else root.PVPage = page;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', reg: '®', trade: '™', copy: '©', laquo: '«', raquo: '»' };

  function decode(text) {
    return String(text)
      .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, name) => {
        if (name[0] !== '#') return ENTITIES[name.toLowerCase()] || whole;
        const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/[\s\u0000-\u001f]+/g, ' ')
      .trim();
  }

  function attributes(tag) {
    const out = {};
    const re = /(?<![^\s"'<>/=])([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    let m;
    while ((m = re.exec(tag))) {
      const name = m[1].toLowerCase();
      if (!(name in out)) out[name] = m[2] ?? m[3] ?? m[4];
    }
    return out;
  }

  /** { title, description, iconUrl } from a page's HTML. */
  function parsePreview(html, baseUrl) {
    const end = html.search(/<\/head\s*>/i);
    const head = end > 0 ? html.slice(0, end) : html;
    const meta = {};
    let icon = null;

    const finder = /<(?:meta|link)\s/gi;
    let m;
    for (let n = 0; n < 500 && (m = finder.exec(head)); n++) {
      const chunk = head.slice(m.index, m.index + 4000);
      const tag = /^<(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(chunk);
      if (!tag) continue;
      const a = attributes(tag[0]);
      if (/^<meta/i.test(tag[0])) {
        const key = (a.property || a.name || '').toLowerCase();
        if (key && a.content && !(key in meta)) meta[key] = decode(a.content);
      } else if (a.href) {
        const rel = (a.rel || '').toLowerCase().split(/\s+/);
        const rank = rel.includes('apple-touch-icon') ? 2 : rel.includes('icon') ? 1 : 0;
        if (rank && (!icon || rank > icon.rank)) icon = { rank, href: decode(a.href) };
      }
    }

    const t = /<title[^>]{0,500}>([^<]{0,2000})/i.exec(head);
    let iconUrl = null;
    try {
      iconUrl = new URL(icon ? icon.href : '/favicon.ico', baseUrl).href;
    } catch {
      /* no usable icon address */
    }
    return {
      title: (meta['og:title'] || (t && decode(t[1])) || meta['twitter:title'] || '').slice(0, 200),
      description: (meta.description || meta['og:description'] || meta['twitter:description'] || '').slice(0, 600),
      iconUrl
    };
  }

  return { parsePreview };
});
