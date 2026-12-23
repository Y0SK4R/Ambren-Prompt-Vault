/*
 * Collects the licenses of everything that's built into the apps, for the page in Settings.
 * Run it with `npm run licenses` after the libraries change. A test notices when it was forgotten.
 */
'use strict';
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'src/renderer/licenses.js');
const TARGETS = { pc: 'x86_64-pc-windows-msvc', phone: 'aarch64-linux-android' };
const read = (file) => fs.readFileSync(path.resolve(ROOT, file), 'utf8').replace(/\r\n?/g, '\n').trim();

/** Changes when a library does, but not when only Ambren's own version does. */
const lockId = () => crypto.createHash('sha256').update(read('src-tauri/Cargo.lock').replace(/(name = "prompt-vault"\n)version = .*\n/, '$1')).digest('hex').slice(0, 16);

// What isn't a Rust library: name, license, where it is (both when left out), and the files with the texts.
const APACHE = 'LICENSES/Apache-2.0.txt';
const OTHERS = [
  ['Inter, the font', 'OFL-1.1', '', ['src/renderer/fonts/LICENSE.txt']],
  ['jsQR 1.4.0, reads QR codes. Copyright Cosmo Wolfe', 'Apache-2.0', '', [APACHE]],
  ['PP-OCRv5_mobile_det and latin_PP-OCRv5_mobile_rec, read text in pictures. By the PaddlePaddle Authors', 'Apache-2.0', 'phone', [APACHE]],
  ['Android Jetpack (AndroidX) and Material Components. By The Android Open Source Project', 'Apache-2.0', 'phone', [APACHE]],
  ['Kotlin, kotlinx.coroutines, kotlinx.serialization and annotations. By JetBrains s.r.o. and contributors', 'Apache-2.0', 'phone', [APACHE]],
  ['Jackson 2.15.3', 'Apache-2.0', 'phone', ['LICENSES/Jackson-NOTICE.txt', APACHE]],
  ['Guava ListenableFuture. By The Guava Authors', 'Apache-2.0', 'phone', [APACHE]],
  ['JSpecify. By The JSpecify Authors', 'Apache-2.0', 'phone', [APACHE]],
  ['WebView2 loader. By Microsoft Corporation', 'BSD-3-Clause', 'pc', ['LICENSES/WebView2.txt']],
  ['NSIS, the installer', 'Zlib AND CPL-1.0 AND bzip2-1.0.6', 'pc', ['LICENSES/NSIS.txt']],
  ['nsis-tauri-utils, in the installer', 'MIT', 'pc', ['LICENSES/nsis-tauri-utils.txt']]
];

// Libraries that come without the text, and where the same one is: another library, or a file here.
const MISSING = {
  'alloc-stdlib': 'alloc-no-stdlib',
  'clipboard-win': 'error-code',
  selectors: 'cssparser',
  'webview2-com': 'LICENSES/webview2-rs.txt',
  'webview2-com-macros': 'LICENSES/webview2-rs.txt',
  'webview2-com-sys': 'LICENSES/webview2-rs.txt'
};

function collect() {
  const cargo = (...args) => execFileSync('cargo', args, { cwd: path.join(ROOT, 'src-tauri'), encoding: 'utf8', maxBuffer: 1 << 28 });
  const packages = JSON.parse(cargo('metadata', '--locked', '--format-version', '1')).packages;
  const used = new Map();
  for (const [where, target] of Object.entries(TARGETS)) {
    for (const line of cargo('tree', '--locked', '-e', 'normal', '--target', target, '--prefix', 'none', '-f', '{p}').split('\n')) {
      const [name, version] = line.split(' ');
      if (!name || name === 'prompt-vault') continue;
      const id = `${name} ${version.slice(1)}`;
      used.set(id, (used.get(id) || new Set()).add(where));
    }
  }

  const texts = [];
  const known = new Map();
  /** The place of a text in the list. The same words with other line breaks count as the same. */
  const keep = (text) => {
    const same = text.replace(/\s+/g, ' ').trim();
    if (!same) throw new Error('An empty license');
    if (!known.has(same)) known.set(same, texts.push(text.trim()) - 1);
    return known.get(same);
  };

  const filesOf = (p) => {
    const dir = path.dirname(p.manifest_path);
    const all = fs.readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice|copyright|unlicense)/i.test(f) && !/\.spdx$/i.test(f) && fs.statSync(path.join(dir, f)).isFile() && fs.statSync(path.join(dir, f)).size > 60).sort();
    // With a choice of licenses, MIT is the short one. The others needn't come along then.
    const choice = !/ AND /.test(p.license) && /\bMIT\b/.test(p.license) && all.some((f) => /mit/i.test(f));
    const files = (choice ? all.filter((f) => !/apache|unlicense|zlib|bsl|boost|0bsd|cc0|bsd/i.test(f)) : all).map((f) => path.join(dir, f));
    if (p.name === 'whisper-rs-sys') files.push(path.join(path.dirname(packages.find((x) => x.name === 'whisper-rs').manifest_path), 'LICENSE'), path.join(dir, 'whisper.cpp/LICENSE'));
    if (files.length) return files;
    const other = MISSING[p.name];
    if (other) return other.includes('/') ? [other] : filesOf(packages.find((x) => x.name === other));
    if (/Apache-2\.0/.test(p.license)) return [APACHE];
    throw new Error(`${p.name} ${p.version} (${p.license}) has no license text. Add it to MISSING.`);
  };

  const own = keep(read('LICENSE'));
  const parts = OTHERS.map(([name, license, on, files]) => ({ name, license, on, texts: files.map((f) => keep(read(f))) }));
  for (const [id, on] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const p = packages.find((x) => `${x.name} ${x.version}` === id);
    const name = p.name === 'whisper-rs-sys' ? `${id}, with whisper.cpp` : id;
    parts.push({ name, license: p.name === 'whisper-rs-sys' ? `${p.license} AND MIT` : p.license.replace(/ ?\/ ?/g, ' OR '), on: on.size > 1 ? '' : [...on][0], crate: `${p.name}/${p.version}`, texts: [...new Set(filesOf(p).map((f) => keep(read(f))))] });
  }
  return { lock: lockId(), own, parts, texts };
}

module.exports = { lockId };
if (require.main === module) {
  const all = collect();
  fs.writeFileSync(OUT, `/* Made by scripts/licenses.js. Don't change it by hand. */\nwindow.PVLicenses = ${JSON.stringify(all, null, 1).replace(/</g, '\\u003c')};\n`);
  console.log(`${all.parts.length} parts, ${all.texts.length} texts, ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
}
