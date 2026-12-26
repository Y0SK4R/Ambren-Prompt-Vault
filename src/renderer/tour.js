/*
 * What's new after an update, one thing at a time, and the list of keyboard shortcuts.
 */
(function () {
  'use strict';

  const I = window.ICONS;

  /* Small drawings in the theme's own colors. */
  const squares = () => {
    let html = '';
    for (let i = 0; i < 7 * 17; i++) html += `<i class="sq" data-level="${[0, 1, 3, 2, 0, 2, 3, 1, 0, 3, 2][(i * 7 + (i % 5) * 3) % 11]}"></i>`;
    return `<div class="art-squares">${html}</div>`;
  };
  const NEWS = {
    '2.7.5': [
      { art: `<div class="art-icons">${I.copy}${I.forward}${I.info}</div>`, pc: true, title: tr('It says so when it can’t paste'), text: tr('Windows doesn’t let Ambren type into a program that runs as administrator. Now a message tells you: the prompt is copied, and you press Ctrl + V yourself.') },
      { art: `<div class="art-icons">${I.tray}${I.star}${I.copy}</div>`, phone: true, title: tr('Copy a prompt from any app'), text: tr('Add a button to Android’s quick settings: swipe down, tap it, and tap a favorite to copy it. It’s in Settings, under General. To save a text from another app, share it to Ambren.') }
    ],
    '2.7': [
      { art: tr`<div class="art-bar"><div>${I.search}<b>email|</b></div><p class="on"><i></i>Polish my email</p><p><i></i>Reply to a customer</p></div>`, pc: true, title: tr('It pastes for you'), text: tr('Press {shortcut} while you’re typing somewhere, choose a prompt and press Enter. It appears right where you were. It’s never sent for you.') },
      { art: `<div class="art-icons">${I.copy}${I.forward}${I.tray}</div>`, pc: true, title: tr('Copy twice to save'), text: tr('Found a good prompt? Copy it with Ctrl + C and press C once more. Ambren saves it, with a title and a category, and you can undo it right away. Settings has other keys for it, under General.') }
    ],
    '2.6': [
      { art: `<div class="art-icons">${I.flags.en}${I.flags.es}</div>`, title: tr('Ambren en español'), text: tr('The whole app is now in Spanish too. Choose the flag in Settings, under General. What you wrote yourself stays as it is, and each device has its own language.') }
    ],
    '2.5': [
      { art: `<div class="art-icons">${I.ellipsis}${I.braces}${I.info}</div>`, title: tr('Calmer to work in'), text: tr('The menu of a prompt is shorter: the rest is under More. Insert is a panel with tabs. And the date and the number of words wait behind one small button.') },
      { art: `<div class="art-icons">${I.copy}${I.star}${I.phone}</div>`, title: tr('Quicker on your phone'), text: tr('Let one tap copy a prompt, and put your favorites in a bubble over other apps. Both are in Settings, under General, and off until you want them.') },
      { art: `<div class="art-icons">${I.qr}${I.camera}${I.person}</div>`, title: tr('Give a prompt to a friend'), text: tr('It’s in the menu of a prompt, under More. They scan the code on your screen: on their phone, New and then Scan a Prompt.') },
      { art: `<div class="art-icons">${I.undo}${I.bulb}${I.brush}</div>`, title: tr('And also'), text: tr('Undo in more places, a softer dark mode, small tips that come only once, and you choose how strongly your phone vibrates.') }
    ],
    '2.4': [
      { art: `<div class="art-icons">${I.gauge}${I.check}${I.pencil}</div>`, title: tr('Check a prompt'), text: tr('A new panel shows what a strong prompt has and what’s still missing, points out filler and vague words, and keeps an eye on the length you set. Everything happens on your own device.') },
      { art: `<div class="art-icons">${I.braces}${I.table}${I.person}</div>`, title: tr('More to insert'), text: tr('Blanks can now be choices, a slider or a large box. And there are ready-made roles and answer formats, tables, symbols, four marker colors, and a do and don’t list.') },
      { art: `<div class="art-icons">${I.duplicate}${I.grip}${I.clock}</div>`, title: tr('Room for long prompts'), text: tr('Give a prompt pages, move a paragraph by its handle, and save a version with a name. In Settings, under Writing, you choose the font and size.') },
      { art: `<div class="art-icons">${I.window}${I.refresh}${I.phone}</div>`, title: tr('You decide what’s shared'), text: tr('Choose what goes where when a phone connects, and keep a category off your phone. Update Ambren on both: they wait for each other until then.') },
      { art: `<div class="art-icons">${I.person}${I.crop}${I.tray}</div>`, title: tr('And also'), text: tr('Crop your picture the way you like it, choose how long deleted things stay, and let Ambren try your latest backup once a week.') },
      { art: `<div class="art-icons">${I.book}${I.check}</div>`, title: tr('Ambren is open source'), text: tr('It falls under the GNU General Public License, version 3: you may use it, share it and change it. It comes without warranty, so keep the daily backup on. What you save stays on your own devices.'), act: tr('Read the License') }
    ],
    '2.3': [
      { art: `<div class="art-icons">${I.window}${I.refresh}${I.phone}</div>`, title: tr('Ambren on your phone'), text: tr('The same prompts and links on your Android phone, over your own Wi-Fi. Open Settings, then Phone, and scan the code. Each code works once.') },
      { art: `<div class="art-icons">${I.phone}${I.forward}${I.window}</div>`, title: tr('From one to the other'), text: tr('Send a prompt or link to your phone, or from your phone to here, ready to paste. And continue on one where you stopped writing on the other.') },
      { art: `<div class="art-icons">${I.camera}${I.image}${I.star}</div>`, title: tr('Made for a phone'), text: tr('Take a photo of text and it becomes a prompt. Put your favorite prompts on the home screen, and lock Ambren with your fingerprint.') }
    ],
    '2.2': [
      { art: `<div class="art-icons">${I.person}${I.brush}${I.dock}${I.gear}</div>`, title: tr('Settings without the scrolling'), text: tr('They now cover the whole window, with a category for everything. Search looks through all of them at once.') },
      { art: `<div class="art-icons">${I.person}${I.image}${I.pin}</div>`, title: tr('Make it yours'), text: tr('Add your own picture next to the greeting, and one behind everything. Pin prompts to the top, or sort by “Your Own Order” and drag them where you like. In Settings you choose which buttons are in the dock.') },
      { art: `<div class="art-icons">${I.tray}${I.clock}${I.undo}</div>`, title: tr('Nothing gets lost'), text: tr('Every day, Ambren makes one small backup with everything in it. And each prompt remembers how it was: choose Earlier Versions in its menu to go back to any date.') },
      { art: `<div class="art-icons">${I.speaker}${I.mic}${I.sparkle}</div>`, title: tr('And also'), text: tr('Clicks only sound on what you can click. Voice typing is done much sooner, with a faster speech model if you want it. There’s a compact view, and your year in numbers.') }
    ],
    '2.1': [
      { art: '<div class="art-name"><s>Prompt Vault</s><b>Ambren</b></div>', title: tr('A new name'), text: tr('Prompt Vault is now called Ambren, after Dominican amber, which keeps what’s inside it safe for millions of years. Everything you saved is still here.') },
      { art: `<div class="art-icons">${I.sparkle}${I.star}${I.sliders}</div>`, title: tr('More color, more life'), text: tr('Soft colors drift behind the home screen, the dock takes on the colors behind it, and a light follows your mouse. Cards grow into the page you open.') },
      { art: `<div class="art-icons">${I.home}${I.forward}${I.star}</div>`, title: tr('The dock leaves your way'), text: tr('It can turn into a round bubble, a drop or a star, slide away like a drawer, or fade. You find it in Settings, under Dock. Its soft pop is under Sounds.') },
      { art: tr`<div class="art-bar"><div>${I.mic}<b>New prompt. Write a…</b></div><p class="on"><i></i>Copy that.</p></div>`, title: tr('See your words as you speak'), text: tr('Voice typing shows what it hears before you’re done. Start with “new prompt” to write a new one, and end with “copy that” to copy it.') }
    ],
    '2.0': [
      { art: squares(), title: tr('A new calendar'), text: tr('Every square is a day, darker when you did more. Click it, or scroll over it, for the whole year. You can set a goal for the week and add a note to a day.') },
      {
        art: tr`<div class="art-bar"><div>${I.search}<b>summ|</b></div><p class="on"><i></i>Summarize an article</p><p><i></i>Notes to a summary</p></div>`,
        title: tr('Find a prompt from anywhere'),
        text: tr('{shortcut} now opens a small bar on top of what you’re doing. Type a few letters, press Enter, and the prompt is copied. In Settings you can let the shortcut open the whole app again.')
      },
      { art: `<div class="art-icons">${I.back}${I.forward}${I.keyboard}${I.search}</div>`, title: tr('Getting around'), text: tr('Arrows at the top take you back and forward. Press ? to see every shortcut. And Settings has a search field.') },
      { art: `<div class="art-files"><b>.txt</b><b>.md</b>${I.forward}<p><i></i><i></i><i></i></p></div>`, title: tr('Bring your text files'), text: tr('Drop text files on the window. Ambren finds the prompts in them, names them and puts them in the right category. You check them first.') },
      { art: `<div class="art-icons">${I.qr}${I.window}${I.usb}${I.refresh}</div>`, title: tr('And also'), text: tr('QR codes for links, a small dock on your desktop, see-through prompt windows that come back where they were, a copy of the app for a USB stick, and updates that install themselves.') }
    ]
  };

  /** Where the news of a version is: its own, or the latest before it. -1 when there was none yet. */
  const place = (version) => (/^\d/.test(version) ? Object.keys(NEWS).findIndex((v) => v.localeCompare(version, 'en', { numeric: true }) <= 0) : -1);
  /** The news of a version, and what came after the version you had: `seen`, '' if that was before there was news. */
  const newsFor = (version, seen) => {
    const all = Object.keys(NEWS); // newest first
    const from = place(version);
    if (from < 0) return null;
    // Without what's only for the other kind of device; a version can have nothing left then.
    const here = (v) => NEWS[v].filter((p) => !(window.PVMobile.on ? p.pc : p.phone));
    if (seen === undefined) return all.slice(from).map(here).find((pages) => pages.length);
    const until = place(seen);
    const pages = all.slice(from, until < 0 ? undefined : until).flatMap(here);
    return pages.length ? pages : null;
  };

  /** Shows the news of a version. Resolves once it's closed. */
  function show(version, { openSheet, shortcut, seen, act }) {
    const all = newsFor(version, seen);
    const pages = [...all.filter((p) => !p.act), ...all.filter((p) => p.act)]; // that one comes last
    let at = 0;
    const html = `<div class="tour"><div class="tour-pages">${pages
      .map((p) => `<section><div class="tour-art">${p.art}</div><h2>${p.title}</h2><p>${p.text.replace('{shortcut}', shortcut || tr('The shortcut in Settings'))}</p>${p.act ? `<button class="btn" data-act>${p.act}</button>` : ''}</section>`)
      .join('')}</div><div class="dots">${pages.map((_, i) => tr`<button data-page="${i}" aria-label="Page ${i + 1} of ${pages.length}"></button>`).join('')}</div></div>`;
    let wanted = false; // the button on the last page
    return openSheet({
      html,
      actions: [{ label: tr('Skip'), value: null }, { label: tr('Next'), value: 'next', primary: true }],
      onMount(sheet) {
        const draw = () => {
          sheet.querySelector('.tour-pages').style.transform = `translateX(${-100 * at}%)`;
          sheet.querySelectorAll('.tour section').forEach((s, i) => {
            s.inert = i !== at;
            s.classList.toggle('on', i === at);
          });
          sheet.querySelectorAll('.dots button').forEach((d, i) => d.setAttribute('aria-current', i === at));
          sheet.querySelector('.btn-primary').textContent = at === pages.length - 1 ? tr('Done') : tr('Next');
          sheet.querySelector('.btn:not(.btn-primary):not([data-act])').style.visibility = at === pages.length - 1 ? 'hidden' : '';
        };
        const go = (n) => {
          at = Math.max(0, Math.min(pages.length - 1, n));
          draw();
        };
        sheet.addEventListener('click', (e) => {
          if (e.target.dataset.page) go(Number(e.target.dataset.page));
          else if (e.target.closest('[data-act]')) {
            wanted = true;
            sheet.querySelector('.btn-primary').click(); // the last page, so this closes it
          }
        });
        sheet.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight') go(at + 1);
          else if (e.key === 'ArrowLeft') go(at - 1);
        });
        sheet.goOn = () => {
          if (at === pages.length - 1) return true;
          go(at + 1);
          return false;
        };
        draw();
      },
      validate: (value, _, sheet) => value === null || sheet.goOn()
    }).then((r) => (wanted ? act() : r));
  }

  const KEYS = [
    [tr('Anywhere'), [['{shortcut}', tr('Find and paste')], ['{save}', tr('Save what you copied')], ['Ctrl F', tr('Search')], ['Ctrl N', tr('New prompt')], ['Ctrl L', tr('Add a link')], ['Ctrl Z', tr('Undo')], ['Ctrl M', tr('Speak instead of typing')], ['Ctrl ,', tr('Settings')], ['?', tr('This list')]]],
    [tr('Going places'), [['Ctrl H', tr('Home')], ['Ctrl 1', tr('Prompts')], ['Ctrl 2', tr('Links')], ['Ctrl 3', tr('Favorites')], ['Ctrl 4', tr('Recently used')], ['Alt ←', tr('Back')], ['Alt →', tr('Forward')], ['↑ ↓', tr('Another item')]]],
    [tr('With a prompt or link'), [['Ctrl Enter', tr('Copy')], [tr('Space'), tr('Quick Look')], ['Ctrl O', tr('Own window, or open the link')], ['Ctrl D', tr('Duplicate')], ['Ctrl E', tr('Save as a file')], ['Ctrl Shift A', tr('Archive')], [tr('Delete', 'key'), tr('Delete')]]],
    [tr('While writing'), [['Ctrl Shift H', tr('Highlight')], ['Ctrl Shift L', tr('Checklist')], ['Alt ↑', tr('Move the paragraph up')], ['Alt ↓', tr('Move the paragraph down')], ['Tab', tr('Next cell of a table')], ['{{ }}', tr('A blank to fill in when you copy')]]]
  ];

  function shortcuts({ openSheet, shortcut, saveKeys }) {
    const keys = (k) => (k === '{{ }}' ? [k] : k.split(' ')).map((x) => `<kbd>${x}</kbd>`).join('');
    const own = { '{shortcut}': shortcut, '{save}': saveKeys };
    const line = ([k, what]) => (own[k] === '' ? '' : `<div><span>${what}</span><span>${keys(k in own ? own[k].replace(/ \+ /g, ' ') : k)}</span></div>`);
    return openSheet({
      wide: true,
      html: tr`<h2>Keyboard shortcuts</h2><div class="keys">${KEYS.map(([name, list]) => `<section><h3>${name}</h3>${list.map(line).join('')}</section>`).join('')}</div>`,
      actions: [{ label: tr('Done'), value: 'ok', primary: true }]
    });
  }

  window.PVTour = { newsFor, show, shortcuts };
})();
