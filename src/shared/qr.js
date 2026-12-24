/*
 * Makes QR codes, for opening a link on a phone. Text goes in as bytes, with error correction M
 * (up to 15% may be unreadable). Follows ISO/IEC 18004.
 * Loaded as a plain <script> in the renderer (exposes window.PVQr) and via require() in Node.
 */
if (typeof module === 'object' && module.exports) require('./tongue');
(function (root, qr) {
  if (typeof module === 'object' && module.exports) module.exports = qr;
  else root.PVQr = qr;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  // For versions 1 to 40 with correction M: error correction bytes per block, and the number of blocks.
  const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

  /** How many bits fit besides the fixed patterns. */
  function room(v) {
    let n = (16 * v + 128) * v + 64;
    if (v >= 2) {
      const a = Math.floor(v / 7) + 2;
      n -= (25 * a - 10) * a - 55;
      if (v >= 7) n -= 36;
    }
    return n;
  }
  const dataBytes = (v) => (room(v) >> 3) - ECC[v - 1] * BLOCKS[v - 1];

  /* Arithmetic in GF(256) */
  const EXP = [];
  const LOG = [];
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x = (x << 1) ^ (x & 128 ? 0x11d : 0);
  }
  const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

  function correction(data, length) {
    let g = [1];
    for (let i = 0; i < length; i++) g = [...g, 0].map((c, j) => c ^ (j ? times(g[j - 1], EXP[i]) : 0));
    const rest = new Array(length).fill(0);
    for (const b of data) {
      const f = b ^ rest.shift();
      rest.push(0);
      g.slice(1).forEach((c, i) => (rest[i] ^= times(c, f)));
    }
    return rest;
  }

  function codewords(bytes, v) {
    const bits = [];
    const put = (value, n) => {
      while (n--) bits.push((value >> n) & 1);
    };
    put(4, 4);
    put(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const size = dataBytes(v);
    put(0, Math.min(4, size * 8 - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let i = 0; data.length < size; i++) data.push(i % 2 ? 0x11 : 0xec);

    const many = BLOCKS[v - 1];
    const short = Math.floor(size / many);
    const long = size % many; // this many blocks have one more
    const blocks = [];
    for (let i = 0, at = 0; i < many; i++) {
      const n = short + (i >= many - long ? 1 : 0);
      const part = data.slice(at, (at += n));
      blocks.push({ part, ecc: correction(part, ECC[v - 1]) });
    }
    const out = [];
    for (let i = 0; i <= short; i++) blocks.forEach((b) => i < b.part.length && out.push(b.part[i]));
    for (let i = 0; i < ECC[v - 1]; i++) blocks.forEach((b) => out.push(b.ecc[i]));
    return out;
  }

  const MASKS = [
    (x, y) => (x + y) % 2,
    (x, y) => y % 2,
    (x) => x % 3,
    (x, y) => (x + y) % 3,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x, y) => ((x * y) % 2) + ((x * y) % 3),
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2
  ];

  /** How hard a code is to read; lower is better. */
  function penalty(m) {
    const n = m.length;
    let score = 0;
    const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]))];
    for (const line of lines) {
      const s = line.map((b) => (b ? 1 : 0)).join('');
      for (const run of s.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
      for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) score += 40;
    }
    for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) if (m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) score += 3;
    const dark = m.flat().filter(Boolean).length;
    return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
  }

  /** The code as rows of true (dark) and false, or null when the text is too long. */
  function make(text) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1;
    while (v <= 40 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(v) * 8) v++;
    if (v > 40) return null;
    const n = v * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(false));
    const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, dark) => {
      if (x < 0 || y < 0 || x >= n || y >= n) return;
      m[y][x] = dark;
      fixed[y][x] = true;
    };

    for (let i = 0; i < n; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
        const far = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, far !== 2 && far !== 4);
      }
    }
    if (v > 1) {
      const count = Math.floor(v / 7) + 2;
      const step = v === 32 ? 26 : Math.ceil((n - 13) / (count * 2 - 2)) * 2;
      const at = [6, ...Array.from({ length: count - 1 }, (_, i) => n - 7 - i * step).reverse()];
      at.forEach((cy, i) => at.forEach((cx, j) => {
        if ((i === 0 && (j === 0 || j === count - 1)) || (i === count - 1 && j === 0)) return;
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
      }));
    }
    const format = (mask) => {
      let rest = mask; // correction M is 00
      for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
      const bits = ((mask << 10) | rest) ^ 0x5412;
      const bit = (i) => ((bits >> i) & 1) === 1;
      for (let i = 0; i < 6; i++) set(8, i, bit(i));
      set(8, 7, bit(6));
      set(8, 8, bit(7));
      set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
      set(8, n - 8, true);
    };
    format(0);
    if (v >= 7) {
      let rest = v;
      for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
      const bits = (v << 12) | rest;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >> i) & 1) === 1;
        set(n - 11 + (i % 3), Math.floor(i / 3), dark);
        set(Math.floor(i / 3), n - 11 + (i % 3), dark);
      }
    }

    const words = codewords(bytes, v);
    let i = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let k = 0; k < n; k++) {
        const y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
        for (const x of [right, right - 1]) {
          if (fixed[y][x]) continue;
          m[y][x] = i < words.length * 8 && ((words[i >> 3] >> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }

    const flip = (mask) => m.forEach((row, y) => row.forEach((_, x) => {
      if (!fixed[y][x] && MASKS[mask](x, y) === 0) row[x] = !row[x];
    }));
    let best = 0;
    let least = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      flip(mask);
      format(mask);
      const p = penalty(m);
      if (p < least) [best, least] = [mask, p];
      flip(mask);
    }
    flip(best);
    format(best);
    return m;
  }

  /** As an SVG drawing, with the quiet border that readers need. */
  function svg(text) {
    const m = make(text);
    if (!m) return '';
    const n = m.length + 8;
    const d = m.map((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
    return tr`<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }

  return { make, svg };
})());
