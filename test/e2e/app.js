// Drives the real, built app on Windows through WebView2's debugging port, which the workflow
// turns on with a WebView2 policy (the environment variable for it is ignored for administrators).
// Usage: node test/e2e/app.js <path to the .exe> <folder for screenshots>
// Needs playwright-core (CI installs it). Uses a throwaway data folder.
'use strict';

const { chromium } = require('playwright-core');
const { spawn, execFileSync } = require('child_process');
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const exe = path.resolve(process.argv[2]);
const shots = path.resolve(process.argv[3] || 'screenshots');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-e2e-'));
const library = () => JSON.parse(fs.readFileSync(path.join(data, 'library.json'), 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9333;
fs.mkdirSync(shots, { recursive: true });

async function until(what, check, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      if ((last = await check())) return last;
    } catch (err) {
      last = err;
    }
    await wait(100);
  }
  throw new Error(`Timed out waiting for ${what}: ${last && last.message ? last.message : last}`);
}

const powershell = (script) => execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
/** Is one of the app's windows on the screen? (Hidden windows still exist, so this looks it up by its title.) */
const windowVisible = (title = 'Ambren') =>
  powershell(
    `Add-Type -Name V -Namespace W -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(IntPtr c, string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);'; [W.V]::IsWindowVisible([W.V]::FindWindow([IntPtr]::Zero, '${title}'))`
  ) === 'True';

/** The whole screen, which also shows the window's own look. Returns how light the list is, 0 to 255. */
function photographScreen(name) {
  return powershell(
    `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${path.join(shots, name)}'); $p=$i.GetPixel(120,690); ($p.R+$p.G+$p.B)/3`
  );
}

function report(run) {
  try {
    console.error('App running:', !!run && !run.dead);
    console.error(powershell("Get-CimInstance Win32_Process -Filter \"name='msedgewebview2.exe'\" | Select-Object -First 3 -ExpandProperty CommandLine"));
    console.error(powershell("Get-WinEvent -LogName Application -MaxEvents 40 | Where-Object { $_.Message -match 'Prompt' } | Select-Object -First 3 -ExpandProperty Message"));
    photographScreen('failure.png');
  } catch (err) {
    console.error('No report:', err.message);
  }
}

let current = null;
async function start(...args) {
  const app = spawn(exe, args, {
    stdio: 'inherit',
    env: { ...process.env, PV_DATA_DIR: data }
  });
  current = app;
  app.ended = new Promise((r) => app.on('exit', r));
  app.on('exit', () => (app.dead = true));
  const browser = await until('the debugging port', () => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), 40000);
  const page = await until('the page', () => browser.contexts()[0].pages().find((x) => x.url().includes('index.html')));
  page.on('pageerror', (e) => {
    console.error('Page error:', e);
    process.exitCode = 1;
  });
  page.setDefaultTimeout(10000);
  await page.emulateMedia({ colorScheme: null }); // Playwright pretends every page is light otherwise
  await page.waitForSelector('html[data-ready]', { state: 'attached' });
  return { app, page };
}

/** The dock goes away while you type and after a while; moving the mouse brings it back. */
async function toDock(page) {
  await page.mouse.move(300, 300);
  await page.mouse.move(400, 320, { steps: 3 });
  await until('the dock', () => page.evaluate(() => !document.querySelector('#dock').dataset.act));
}

/** Quits the way the tray's Quit does, but through the window: close with "keep running" turned off. */
async function quit({ app, page }) {
  page.evaluate(() => window.PVApi.window.close()).catch(() => {});
  await Promise.race([app.ended, wait(8000)]);
  assert.ok(app.dead, 'the app should have quit');
}

async function main() {
  /* first start: opening animation, the first steps, prompts */
  let run = await start();
  let { page } = run;
  await until('the window', () => windowVisible());
  await page.waitForSelector('#intro', { state: 'detached' });
  await page.waitForSelector('#welcome');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'welcome.png') });
  await page.click('[data-language=en]');
  await page.click('.w-next');
  await page.waitForSelector('#welcome[data-step=terms]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'welcome-terms.png') });
  await page.click('.w-next');
  await page.fill('.w-name', 'Sam');
  await page.click('.w-next');
  for (const step of ['uses', 'bring', 'look', 'sounds', 'controls', 'try']) {
    await page.waitForSelector(`#welcome[data-step=${step}]`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, `welcome-${step}.png`) });
    await page.click('.w-next');
  }
  await page.click('#welcome[data-step=done] .w-next');
  await page.waitForSelector('#welcome', { state: 'detached' });
  await until('the first steps to be remembered', () => library().settings.welcomed && library().settings.name === 'Sam');
  await page.locator('#home h1', { hasText: ', Sam' }).waitFor();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(shots, 'home.png') });
  await toDock(page);
  await page.click('[data-place=all]');
  assert.equal(await page.locator('.row').count(), 5);
  assert.equal(await page.evaluate(() => document.fonts.check('13px "Inter Variable"')), true);
  await page.screenshot({ path: path.join(shots, 'prompts.png') });

  await page.locator('.row', { hasText: 'Brainstorm' }).click();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+n');
  await page.fill('#title-input', 'Windows prompt');
  await page.fill('#content-input', 'Copied “text” — ✨');
  await page.keyboard.press('Control+Enter');
  await page.locator('[data-pane=note]:not([inert])', { hasText: 'Copied' }).waitFor();
  assert.equal(powershell('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw'), 'Copied “text” — ✨');
  await until('the save', () => library().prompts.some((p) => p.title === 'Windows prompt' && p.useCount === 1));

  /* links: reading a real page, and one that can't be visited */
  const add = async (url) => {
    await page.keyboard.press('Control+l');
    await page.fill('#link-address', url);
    await page.keyboard.press('Enter');
  };
  await page.evaluate(() => document.activeElement.blur());
  await add('https://lucide.dev');
  await until('the page details', () => library().prompts.some((p) => p.kind === 'link' && /lucide/i.test(p.title) && p.icon && p.description), 25000);
  await page.evaluate(() => document.activeElement.blur());
  await add('localhost:3000');
  await until('the local link', () => library().prompts.some((p) => p.url === 'http://localhost:3000/'));
  assert.equal(await page.evaluate(() => window.PVApi.previewLink('http://127.0.0.1:9333/json')), null);
  assert.equal(await page.evaluate(() => window.PVApi.openLink('javascript:alert(1)')), false);
  assert.equal(await page.evaluate(() => window.PVApi.openLink('file:///C:/Windows/notepad.exe')), false);
  await page.locator('.link-row', { hasText: 'ucide' }).click();
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(shots, 'links.png') });

  /* dragging a prompt onto a category in the dock, and undoing it */
  await toDock(page);
  await page.locator('[data-place=all]').click();
  const from = await page.locator('.row', { hasText: 'Windows prompt' }).boundingBox();
  await page.mouse.move(from.x + 60, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 100, from.y + 80, { steps: 4 });
  await page.waitForTimeout(600); // the dock turns into places to drop it
  const to = await page.locator('.drop', { hasText: 'Writing' }).boundingBox();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.screenshot({ path: path.join(shots, 'dragging.png') });
  await page.mouse.up();
  await until('the move', () => {
    const lib = library();
    const p = lib.prompts.find((x) => x.title === 'Windows prompt');
    return lib.categories.some((c) => c.id === p.categoryId && c.name === 'Writing');
  });

  await page.keyboard.press('Control+z');
  await until('the undo', () => library().prompts.find((x) => x.title === 'Windows prompt').categoryId === null);

  /* the dock asks for blanks */
  await page.locator('.row', { hasText: 'Explain it simply' }).click();
  await page.keyboard.press('Control+Enter');
  await page.fill('#fill-value', 'black holes');
  await page.keyboard.press('Enter');
  await until('the filled in copy', () => /black holes/.test(powershell('Get-Clipboard -Raw')));

  /* a private comment stays behind, a number has its own control, and Space looks closer */
  await page.locator('.row', { hasText: 'Windows prompt' }).click();
  await page.fill('#content-input', '%% only for me %%\n{{count: number | how many?}} ideas');
  await page.keyboard.press('Control+Enter');
  await page.click('[data-step="1"]');
  await page.click('[data-step="1"]');
  await page.keyboard.press('Enter');
  await until('the copy without the comment', () => powershell('Get-Clipboard -Raw') === '2 ideas');
  await page.keyboard.press('Space');
  await page.locator('.peek', { hasText: 'ideas' }).waitFor();
  await page.screenshot({ path: path.join(shots, 'quick-look.png') });
  await page.keyboard.press('Space');
  await page.waitForSelector('.peek', { state: 'detached' });

  /* a section folds and a box is ticked, and it's all still copied; the marker isn't */
  await page.fill('#content-input', '# Rules\nBe ==kind==\n# Steps\n- [ ] read');
  await page.click('.fold >> nth=0');
  assert.ok(!(await page.inputValue('#content-input')).includes('kind'));
  await page.click('.box');
  await page.keyboard.press('Control+Enter');
  await until('the copy of a folded prompt', () => powershell('Get-Clipboard -Raw').replace(/\r/g, '') === '# Rules\nBe kind\n# Steps\n- [x] read');

  /* copied with its formatting, for apps that can use it */
  await page.evaluate(() => window.PVApi.copy('**bold** text', '<p><strong>bold</strong> text</p>'));
  await until('the formatted copy', () => /<strong>bold<\/strong>/.test(powershell('Get-Clipboard -TextFormatType Html')));
  assert.equal(powershell('Get-Clipboard -Raw'), '**bold** text');

  /* the whole of your picture is kept, to choose another part of it later */
  const portrait = { image: 'data:image/png;base64,iVBORw0KGgo=', at: { x: 0.5, y: 0.5, zoom: 1 } };
  assert.deepEqual(await page.evaluate(async (v) => {
    await window.PVApi.kept.save('portrait', v);
    const back = await window.PVApi.kept.load('portrait');
    await window.PVApi.kept.save('portrait', null);
    return back;
  }, portrait), portrait);

  /* a prompt in its own window */
  await page.keyboard.press('Control+o');
  const ownShown = () =>
    powershell("Get-Process | Where-Object { $_.MainWindowTitle -eq 'Windows prompt' } | Measure-Object | Select-Object -ExpandProperty Count") !== '0' ||
    run.page.context().pages().some((x) => x.url().includes('own.html'));
  await until('the own window', ownShown);
  const own = await until('its page', () => page.context().pages().find((x) => x.url().includes('own.html')), 5000).catch(() => null);
  if (own) {
    await own.waitForSelector('html[data-ready]', { state: 'attached' });
    assert.equal(await own.inputValue('#title-input'), 'Windows prompt');
    await own.fill('#content-input', 'written in its own window');
    await until('the text in the main window', async () => (await page.inputValue('#content-input')) === 'written in its own window');
    await own.screenshot({ path: path.join(shots, 'own-window.png') });
    photographScreen('own-window-desktop.png');
    await own.click('[data-own=pin]');
    own.click('[data-own=close]').catch(() => {});
    await until('the own window to close', () => own.isClosed());
    assert.ok(windowVisible(), 'the main window should still be there');
  } else console.log('::warning::The own window opened, but its page could not be looked at.');

  /* archive, and back */
  await page.locator('.row', { hasText: 'Windows prompt' }).click();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+Shift+a');
  await until('the archive', () => library().prompts.find((x) => x.title === 'Windows prompt').archivedAt);
  await page.keyboard.press('Control+z');
  await until('it to come back', () => !library().prompts.find((x) => x.title === 'Windows prompt').archivedAt);
  await page.locator('.row', { hasText: 'Windows prompt' }).click();

  /* spell check: Windows draws the red lines, so this counts red pixels. Only reported, since it depends on the PC's languages. */
  await page.click('#content-input');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Thiss sentense is mispeled. ', { delay: 30 });
  await wait(2500);
  try {
    const file = path.join(shots, 'spelling.png');
    await page.locator('#content-input').screenshot({ path: file });
    const red = powershell(
      `Add-Type -AssemblyName System.Drawing; $i=New-Object Drawing.Bitmap '${file}'; $n=0; for($x=0;$x -lt [Math]::Min(400,$i.Width);$x++){for($y=0;$y -lt [Math]::Min(40,$i.Height);$y++){$p=$i.GetPixel($x,$y); if($p.R -gt 180 -and $p.G -lt 140 -and $p.B -lt 140){$n++}}}; $n`
    );
    console.log(`Spell check: ${red} red pixels under the misspelled words`);
  } catch (err) {
    console.log('Spell check: could not tell', err.message);
  }

  /* voice typing: the real speech model writes down a recording that stands in for the microphone */
  await page.fill('#content-input', '');
  await page.click('[data-action=speak]');
  const status = await page.evaluate(() => window.PVApi.voice.status());
  console.log('Voice typing:', JSON.stringify(status));
  if (status.supported) {
    await page.locator('.sheet', { hasText: '190 MB' }).waitFor();
    await page.click('.sheet .btn-primary');
    const voice = () => page.evaluate(() => window.PVApi.voice.status());
    await wait(500);
    await until('the end of the download', async () => !(await voice()).downloading, 150000);
    // The model comes from another website, which isn't this app's fault when it's down.
    if ((await voice()).installed) {
      await page.waitForSelector('.sheet', { state: 'detached' });
      await page.evaluate((mp3) => {
        navigator.mediaDevices.getUserMedia = async () => {
          const ctx = new AudioContext();
          const source = ctx.createBufferSource();
          source.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(mp3), (c) => c.charCodeAt(0)).buffer);
          const out = ctx.createMediaStreamDestination();
          source.connect(out);
          source.start();
          return out.stream;
        };
      }, fs.readFileSync(path.join(__dirname, 'speech.mp3')).toString('base64'));
      await page.click('[data-action=speak]');
      await page.waitForSelector('.voice-bars');
      await wait(11500);
      await page.screenshot({ path: path.join(shots, 'voice.png') });
      const along = await page.textContent('.voice-words');
      console.log(along ? `While speaking: ${along}` : '::warning::No words were shown while speaking. This computer may be too slow for it.');
      const began = Date.now();
      await page.click('[data-action=voice-done]');
      const text = await until('the spoken words', () => page.inputValue('#content-input'), 90000);
      console.log(`Heard in ${((Date.now() - began) / 1000).toFixed(1)} s: ${text}`);
      assert.match(text, /what your country can do for you/i);
      await page.evaluate(() => window.PVApi.voice.delete());
      assert.equal((await voice()).installed, false);
    } else console.log('::warning::The speech model could not be downloaded, so voice typing was not tried.');
  }
  await page.fill('#content-input', '2 ideas');

  /* settings: theme, appearance, shortcut, tray */
  await toDock(page);
  await page.click('[data-action=settings]');
  await page.click('.set-nav [data-page=appearance]');
  await page.click('[data-palette=ocean]');
  await page.click('[data-set-theme=dark]');
  await page.click('.set-nav [data-page=dock]');
  await page.click('[data-set-dock=left]');
  await until('the dock to be on the left', async () => (await page.locator('#dock').boundingBox()).x < 40);
  await page.click('[data-set-dock=bottom]');
  await until('the theme to be saved', () => library().settings.palette === 'ocean');
  await until('dark mode', () => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches));
  assert.equal(await page.locator('.settings-row .warn').count(), 0, 'the global shortcut should be free');

  /* a backup of everything, and reading it back */
  await page.click('.set-nav [data-page=library]');
  await page.click('[data-set=backupNow]');
  await until('a backup', async () => /from today/.test(await page.textContent('#backup-hint')));
  const kept = fs.readdirSync(path.join(data, 'backups')).filter((f) => f.endsWith('.ambren'));
  assert.equal(kept.length, 1, kept.join());
  const backup = await page.evaluate((name) => window.PVApi.backup.read('', name), kept[0]);
  assert.equal(backup.library.prompts.length, library().prompts.length);
  await page.screenshot({ path: path.join(shots, 'settings.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(shots, 'dark.png') });
  const lightness = Number(photographScreen('desktop.png'));
  console.log(`Dark list: lightness ${lightness}`);
  assert.ok(lightness < 60, 'the list should be dark in dark mode');

  /* window buttons */
  const size = () => page.evaluate(() => innerWidth);
  const before = await size();
  await page.click('.tl-max');
  await until('maximize', async () => (await size()) !== before || before >= (await page.evaluate(() => screen.availWidth)));
  await page.click('.tl-max');
  await until('restore', async () => (await size()) === before);

  /* closing hides to the tray; a second start brings the window back instead of opening another */
  await page.click('.tl-close');
  await until('the window to hide', () => !windowVisible());
  assert.ok(!run.app.dead);
  const second = spawn(exe, [], { env: { ...process.env, PV_DATA_DIR: data } });
  await new Promise((r) => second.on('exit', r));
  await until('the window to return', () => windowVisible());

  const hotkey = () =>
    powershell(
      `Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, int e);'; 0x11,0x10,0x20 | % { [W.K]::keybd_event($_,0,0,0) }; Start-Sleep -m 80; 0x20,0x10,0x11 | % { [W.K]::keybd_event($_,0,2,0) }`
    );

  /* the dock on the desktop is there while the window is away */
  await page.keyboard.press('Control+,');
  await page.click('.set-nav [data-page=general]');
  await page.click('[data-choose=desktopDock][data-value=top]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.click('.tl-close');
  await until('the dock on the desktop', () => windowVisible('Ambren: dock'));
  await wait(1200);
  photographScreen('desktop-dock.png');

  /* the global shortcut opens the quick bar, which copies a prompt */
  hotkey();
  await until('the quick bar', () => windowVisible('Ambren: find'));
  const bar = await until('its page', () => page.context().pages().find((x) => x.url().includes('bar.html')), 5000).catch(() => null);
  if (bar) {
    await bar.waitForSelector('.bar-row');
    await bar.keyboard.type('windows prompt');
    await wait(300);
    photographScreen('quick-bar.png');
    await bar.keyboard.press('Enter');
    await until('the copy from the quick bar', () => powershell('Get-Clipboard -Raw') === '2 ideas');
  } else {
    console.log('::warning::The quick bar opened, but its page could not be looked at.');
    hotkey();
  }
  await until('the quick bar to go away', () => !windowVisible('Ambren: find'));

  /* into another program: a field in a browser, and a box like that of a chat app. No release without this. */
  const edge = await chromium.launch({ channel: 'msedge', headless: false });
  const site = await edge.newPage();
  await site.setContent(`<title>Insert test</title><textarea id="field"></textarea><div id="chat" contenteditable style="border:1px solid;min-height:60px"></div>
    <script>window.sent = 0; chat.addEventListener('keydown', (e) => e.key === 'Enter' && sent++);</script>`);
  const keys = (...k) =>
    powershell(`Add-Type -AssemblyName System.Windows.Forms; (New-Object -ComObject WScript.Shell).AppActivate('Insert test') | Out-Null; Start-Sleep -m 400; ${k.map((x) => `[Windows.Forms.SendKeys]::SendWait('${x}'); Start-Sleep -m 100`).join('; ')}`);
  const said = (box) => site.evaluate((id) => (document.getElementById(id).value ?? document.getElementById(id).innerText).trim(), box);
  for (const box of ['field', 'chat']) {
    // Another window can come in front on this computer, so it may try again.
    for (let left = 3; (await said(box)) !== '2 ideas'; left--) {
      assert.ok(left, `nothing was pasted into the ${box}`);
      await site.click(`#${box}`);
      keys();
      hotkey();
      try {
        await until('the quick bar', () => windowVisible('Ambren: find'), 5000);
        await bar.keyboard.type('windows prompt');
        await wait(300);
        await bar.keyboard.press('Enter');
        await until('the pasted prompt', async () => (await said(box)) === '2 ideas', 5000);
      } catch (err) {
        console.log(`::warning::Pasting into the ${box}: ${err.message}`);
        photographScreen(`not-pasted-${box}-${left}.png`);
        if (windowVisible('Ambren: find')) await bar.keyboard.press('Escape');
        await wait(500);
      }
    }
  }
  assert.equal(await site.evaluate(() => window.sent), 0, 'it never sends');
  photographScreen('pasted.png');
  console.log('Pasting into a browser and a chat box works.');

  /* Ctrl+C twice saves. Only reported. */
  try {
    await site.fill('#field', 'Explain zebras to me');
    await site.click('#field');
    keys('^a', '^c', '^c'); // as fast as a person: both in the same instant is missed
    await until('the message', () => windowVisible('Ambren: message'), 5000);
    photographScreen('saved.png');
    await until('the saved prompt', () => library().prompts.some((p) => p.content === 'Explain zebras to me'), 5000);
    console.log('Saving from another program works.');
  } catch (err) {
    console.log(`::warning::Saving from another program: ${err.message}`);
    photographScreen('not-saved.png');
  }
  await edge.close();
  await page.evaluate(() => window.PVApi.showMain());
  await until('the window to return', () => windowVisible());
  await until('the dock on the desktop to go away', () => !windowVisible('Ambren: dock'));
  await page.keyboard.press('Control+,');
  await page.click('[data-choose=hotkeyOpens][data-value=app]');
  await page.click('[data-choose=desktopDock][data-value=off]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  /* or it hides the window when it's in front, and brings it back with the search focused */
  await page.evaluate(() => document.activeElement.blur());
  hotkey();
  await wait(700);
  if (windowVisible()) hotkey(); // it wasn't in front the first time, but is now
  await until('the shortcut to hide the window', () => !windowVisible());
  hotkey();
  await until('the shortcut to show the window', () => windowVisible());
  await until('the search box', () => page.evaluate(() => document.activeElement.id === 'search'));

  /* typing right before quitting is saved */
  await page.keyboard.press('Control+,');
  await page.click('[data-set=closeToTray]');
  await page.keyboard.press('Escape');
  await page.locator('.row', { hasText: 'Windows prompt' }).click();
  await page.fill('#content-input', 'last words');
  await page.keyboard.press('Control+o'); // comes back with the app
  await until('the own window', ownShown);
  await wait(600);
  await quit(run);
  assert.ok(library().prompts.some((p) => p.content === 'last words'), 'the last edit should be saved');
  assert.ok(fs.existsSync(path.join(data, 'window-state.json')));

  /* started hidden: no window, no animation */
  run = await start('--hidden');
  await wait(1500);
  assert.equal(windowVisible(), false);
  assert.equal(await run.page.locator('#intro').count(), 0);
  assert.equal(await run.page.locator('#welcome').count(), 0);
  await until('the own window to come back', ownShown);
  await quit(run);
  console.log('The app works.');
}

main().catch((err) => {
  console.error(err);
  report(current);
  process.exit(1);
});
