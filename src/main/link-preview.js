'use strict';

/*
 * Reads the title, description and icon of a page the user saved as a link.
 * This is the only code in the app that connects to the internet.
 * No cookies are sent, no page scripts run, and local addresses are never visited.
 */

const { isPublicUrl } = require('../shared/links');

const TIMEOUT = 10000;
const MAX_HTML = 1536 * 1024;
const MAX_ICON = 256 * 1024;
const MAX_REDIRECTS = 5;
const ICON_TYPE = /^image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon)$/;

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
  const re = /([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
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

/** Follows redirects one at a time so that none can lead to a private address. */
async function get(url, accept, fetchFn, signal) {
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    if (!isPublicUrl(url)) return null;
    const res = await fetchFn(url, {
      redirect: 'manual',
      credentials: 'omit',
      signal,
      headers: { accept, 'accept-language': 'en;q=0.9,*;q=0.5', 'user-agent': 'Mozilla/5.0 (compatible; PromptVault)' }
    });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) return res.ok ? { res, url } : discard(res);
    discard(res);
    url = new URL(next, url).href;
  }
  return null;
}

function discard(res) {
  if (res.body) res.body.cancel().catch(() => {});
  return null;
}

/** Up to `max` bytes of the body. Longer bodies are cut, or refused when `whole` is set. */
async function readBody(res, max, whole) {
  const chunks = [];
  let size = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      chunks.push(chunk);
      size += chunk.length;
      if (size > max) {
        if (whole) return null;
        break;
      }
    }
  }
  return Buffer.concat(chunks).subarray(0, max);
}

function toText(buffer, contentType) {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType) || /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(buffer.subarray(0, 2048).toString('latin1'));
  try {
    return new TextDecoder(charset ? charset[1] : 'utf-8').decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

async function fetchIcon(url, fetchFn, signal) {
  try {
    const got = url && (await get(url, 'image/*', fetchFn, signal));
    if (!got) return '';
    const type = (got.res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ICON_TYPE.test(type)) {
      discard(got.res);
      return '';
    }
    const body = await readBody(got.res, MAX_ICON, true);
    return body && body.length ? `data:${type};base64,${body.toString('base64')}` : '';
  } catch {
    return '';
  }
}

/** Resolves to { title, description, icon }, or null when the page can't be read. Never rejects. */
async function fetchPreview(url, options) {
  const o = options || {};
  const fetchFn = o.fetch || fetch;
  const signal = AbortSignal.timeout(o.timeout || TIMEOUT);
  try {
    const got = await get(url, 'text/html,application/xhtml+xml', fetchFn, signal);
    if (!got) return null;
    const type = got.res.headers.get('content-type') || '';
    if (!/^(text\/html|application\/xhtml\+xml)/i.test(type)) return discard(got.res);
    const page = parsePreview(toText(await readBody(got.res, MAX_HTML), type), got.url);
    return { title: page.title, description: page.description, icon: await fetchIcon(page.iconUrl, fetchFn, signal) };
  } catch {
    return null;
  }
}

module.exports = { fetchPreview, parsePreview };
