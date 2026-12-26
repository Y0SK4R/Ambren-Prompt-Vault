/*
 * The first steps for someone who is new: a name, what the app is for, how it looks and sounds, how
 * to control it, and a try at the real things. Every step can be skipped, and everything chosen
 * here can be changed in Settings later. It covers the window; app.js decides when it's shown.
 */
(function () {
  'use strict';

  const PV = window.PV;
  const Theme = window.PVTheme;
  const Links = window.PVLinks;
  const { PACKS } = window.PVStarters;
  const I = window.ICONS;
  const { calm } = window.PVMotion;

  const LOGO = `<svg viewBox="0 0 128 128" fill="none" aria-hidden="true"><defs><linearGradient id="wl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6E6BFF"/><stop offset=".55" stop-color="#3A7BFF"/><stop offset="1" stop-color="#0A9CFF"/></linearGradient></defs>
    <rect width="128" height="128" rx="29" fill="url(#wl)"/><rect x="35" y="26" width="65" height="77" rx="9" fill="#fff" fill-opacity=".38" transform="rotate(9 67.5 64.5)"/><g transform="rotate(-5 60.5 68)"><rect x="28" y="29" width="65" height="77" rx="9" fill="#fff"/><path d="M42 40h12a4.5 4.5 0 0 1 4.5 4.5v5A4.5 4.5 0 0 1 54 54h-7l-5.5 5 .7-5a4.5 4.5 0 0 1-4.7-4.5v-5A4.5 4.5 0 0 1 42 40z" fill="#3A7BFF"/><path d="M39.5 67h43M39.5 76h37M39.5 85h25" stroke="#C9D3EE" stroke-width="4" stroke-linecap="round"/></g></svg>`;
  const EXAMPLE = tr('Write a warm birthday message for my best friend. Keep it short and a little funny.');
  const BLANK = tr('Explain {{topic}} to me in three simple sentences.');
  const SITE = 'https://www.wikipedia.org';

  /** What's good to know before you start: free and open source, no warranty, and what stays with you. */
  const termsHtml = (phone) => tr`<div class="w-terms">
      <section>${I.book}<div><strong>Free and open source</strong><p>Ambren falls under the GNU General Public License, version 3. You may use it, share it and change it.</p></div></section>
      <section>${I.warning}<div><strong>No warranty</strong><p>It’s made with care, but without any warranty. Keep the daily backup on, so that you can always go back.</p></div></section>
      <section>${phone ? I.phone : I.home}<div><strong>Yours stays yours</strong><p>What you save stays on your own devices. Ambren only goes online to look for new versions${phone ? tr(' and to read the page of a link you save') : tr(', to read the page of a link you save, and to download the speech model when you ask for it')}. You can turn that off in Settings.</p></div></section>
      <section>${I.sparkle}<div><strong>Chatbots have their own rules</strong><p>What you paste into a chatbot falls under the terms of that chatbot.</p></div></section></div>`;

  /**
   * app has what the steps need: settings(), save(change), look() to repaint, apply() to tell Windows,
   * hear(keys, feel), bring(files) and so on. onDone() is called when the last step ends, or `skipped`.
   */
  function start(app) {
    const { esc, plural, settings } = app;
    const root = document.createElement('div');
    root.id = 'welcome';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', tr('Welcome to Ambren'));
    root.innerHTML = tr`<div class="titlebar drag"><div class="traffic no-drag"><button class="tl tl-close" data-w="close" aria-label="Close"></button><button class="tl tl-min" data-w="minimize" aria-label="Minimize"></button><button class="tl tl-max" data-w="toggleMaximize" aria-label="Maximize"></button></div></div>
      <div class="w-stage scroll"></div>
      <footer><button class="btn w-back">Back</button><div class="dots"></div><div class="w-end"><button class="w-skip">Skip</button><button class="btn btn-primary w-next"></button></div></footer>`;
    const $ = (sel) => root.querySelector(sel);
    const $$ = (sel) => [...root.querySelectorAll(sel)];
    const stage = $('.w-stage');

    const uses = new Set();
    let brought = 0;
    let at = app.language ? 1 : 0;
    let voice = null; // what's known about the speech model
    const tried = { write: null, copy: false, blank: '', link: null };

    const seg = (key, all, label) => `<div class="segmented" role="radiogroup" aria-label="${label}">${all.map(([v, name]) => `<button role="radio" data-key="${key}" data-value="${v}">${name}</button>`).join('')}</div>`;
    const row = (label, hint, control) => `<div class="settings-row"><div class="lbl">${label}${hint ? `<small>${hint}</small>` : ''}</div>${control}</div>`;
    const toggle = (key, label, hint) => row(label, hint, `<button class="switch" data-switch="${key}" role="switch" aria-label="${label}"></button>`);
    const name = () => settings().name.trim();

    const terms = {
      id: 'terms',
      must: true,
      html: () => tr`<h1>Good to know</h1>${termsHtml(app.phone)}<button class="w-link" data-w="license">Read the License</button>`
    };
    const nameStep = {
      id: 'name',
      html: () => tr`<h1>What’s your name?</h1><p>Just for the greeting on your home screen. Add a picture if you like.</p><button class="me large" data-w="picture" title="Choose a picture" aria-label="Choose a picture"></button><input class="w-name" maxlength="40" placeholder="Your name" spellcheck="false" autocomplete="off" aria-label="Your name" value="${esc(settings().name)}" />`,
      focus: app.phone ? '' : '.w-name'
    };

    // Before there's a language, so it's in both.
    const LANGUAGE = {
      id: 'language',
      choose: true,
      html: () => `<div class="w-logo">${LOGO}</div><h1 class="w-both"><span lang="en">Choose your language</span><span lang="es">Elige tu idioma</span></h1><div class="w-flags">${Object.entries(tr.names).map(([l, name]) => `<button data-language="${l}" lang="${l}">${I.flags[l]}<strong>${name}</strong></button>`).join('')}</div>`
    };

    const PC = [
      LANGUAGE,
      {
        id: 'hello',
        next: tr('Get Started'),
        html: () => tr`<div class="w-logo">${LOGO}</div><h1>Welcome to Ambren</h1><p>One place for the prompts you use with ChatGPT, Claude and other chatbots, and for the links you want to keep. Find one, copy it, and carry on.</p><p class="w-small">${I.check}Everything stays on this computer. Setting it up takes about two minutes.</p>`
      },
      terms,
      nameStep,
      {
        id: 'uses',
        html: () => tr`<h1>What will you use it for${name() ? `, ${esc(name())}` : ''}?</h1><p>Pick as many as you like. Each one becomes a category with an example or two.</p>
          <div class="w-uses">${Object.entries(PACKS).map(([id, p]) => `<button data-use="${id}" role="checkbox" aria-checked="${uses.has(id)}"><b class="c-${p.color}">${I[p.icon]}</b><span><strong>${p.name}</strong><small>${p.about}</small></span><i>${I.check}</i></button>`).join('')}</div>`
      },
      {
        id: 'bring',
        html: () => tr`<h1>Do you have prompts already?</h1><p>In text files, or in one long list? Ambren finds the separate prompts, names them and puts them in the right category. You check them before they’re added.</p>
          <button class="w-drop" data-w="files">${brought ? I.checkBig : I.file}<strong>${brought ? tr`${plural(brought, 'item')} added` : tr('Choose text files')}</strong><small>${brought ? tr('Choose more') : tr('or drop them here (.txt or .md)')}</small></button>`
      },
      {
        id: 'look',
        html: () => tr`<h1>Make it yours</h1><p>Pick a theme. You see it right away.</p>
          <div class="themes w-themes" role="radiogroup" aria-label="Theme">${Theme.PALETTES.map((t) => `<button class="theme-card" data-palette="${t.id}" role="radio"><span class="theme-art"><i></i><b></b><u></u></span><span>${t.name}</span></button>`).join('')}</div>
          <div class="settings-card">${row(tr('Appearance'), '', seg('theme', [['system', tr('Like Windows')], ['light', tr('Light')], ['dark', tr('Dark')]], tr('Appearance')))}</div>`
      },
      {
        id: 'sounds',
        html: () => tr`<h1>How should it sound?</h1><p>Turn something on and you hear it.</p><div class="settings-card">
          ${toggle('clickSounds', tr('Clicks'), tr('A soft click for what you press, copy and move.'))}
          ${toggle('typeSounds', tr('Typing'), tr('A mechanical keyboard while you type.'))}
          ${toggle('introSound', tr('Opening'), tr('A sound with the opening animation.'))}</div>
          <div class="settings-card w-voice"><div class="settings-row"><div class="lbl">Talk instead of typing<small class="w-voice-hint"></small><i class="bar"><b></b></i></div><button class="btn" data-w="voice"></button></div></div>`
      },
      {
        id: 'controls',
        html: () => tr`<h1>How do you like to work?</h1><p>Small things that make it fit you.</p><div class="settings-card">
          ${row(tr('Where the dock is'), tr('The bar with the buttons.'), seg('dock', [['left', tr('Left')], ['bottom', tr('Bottom')], ['right', tr('Right')]], tr('Dock position')))}
          ${row(tr('Quick shortcut'), tr('Finds a prompt from anywhere in Windows, and pastes it.'), `<button class="select-btn" data-w="hotkey"></button>`)}
          ${row(tr('Save what you copy'), tr('Saves a text you copied in any program.'), `<button class="select-btn" data-w="saveKeys"></button>`)}
          ${app.portable ? '' : toggle('launchAtLogin', tr('Start with Windows'), tr('Waits quietly next to the clock, so the shortcut always works.'))}
          ${row(tr('Weekly goal'), tr('Days a week you’d like to use it. A ring on your home screen fills up.'), `<button class="select-btn" data-w="goal"></button>`)}</div>`
      },
      {
        id: 'try',
        html: () => tr`<h1>Try it</h1><p>Four small things, and you know the app.</p><div class="w-tasks">
          <section data-task="write"><h2><i></i>Write a prompt</h2><div><textarea class="text-field" rows="2" aria-label="Your first prompt" placeholder="Ask a chatbot for something…"></textarea><span class="w-line"><button class="w-link" data-w="example">Use an example</button><button class="btn" data-w="write">Save</button></span></div></section>
          <section data-task="copy"><h2><i></i>Copy it</h2><div><div class="w-card"><span></span><button class="btn btn-primary btn-pill" data-w="copy">${I.copy}Copy</button></div><small>Now you could paste it into any chatbot.</small></div></section>
          <section data-task="blank"><h2><i></i>Fill in a blank</h2><div><p class="w-text">Explain <mark>topic</mark> to me in three simple sentences.</p><span class="w-line"><input class="text-field" placeholder="A topic, like volcanoes" aria-label="topic" /><button class="btn" data-w="blank">Copy</button></span><small>Write {{topic}} in a prompt, and it asks you each time.</small></div></section>
          <section data-task="link"><h2><i></i>Save a link</h2><div><span class="w-line"><input class="text-field" placeholder="Paste a web address" spellcheck="false" aria-label="Web address" /><button class="btn" data-w="link">Save</button></span><button class="w-link" data-w="site">Use wikipedia.org</button></div></section></div>`
      },
      {
        id: 'done',
        next: tr('Open Ambren'),
        html: () => tr`<div class="w-logo">${LOGO}</div><h1>${name() ? tr`You’re all set, ${esc(name())}` : tr('You’re all set')}</h1><p>${settings().hotkey ? tr`<strong>${esc(app.hotkeyLabel())}</strong> finds a prompt from anywhere and pastes it.` : tr('Your prompts are one click away.')}${settings().saveKeys ? tr`<br /><strong>${esc(app.saveKeysLabel())}</strong> saves what you copied.` : ''}</p><p class="w-small">You can change everything in Settings, and go through these steps again there.</p>`
      }
    ];

    /* On a phone it starts with one question, and that decides what follows. */
    const pick = (ids) => PC.filter((s) => ids.includes(s.id));
    const START = {
      id: 'start',
      choose: true,
      html: () => {
        const to = app.computer();
        return tr`<div class="w-logo">${LOGO}</div><h1>Welcome to Ambren</h1><p>Your prompts and links, always with you.</p><div class="w-ways">
          <button data-way="${to ? 'tips' : 'connect'}">${I.window}<span><strong>${to ? tr('Show Me Around') : tr('Connect to My Computer')}</strong><small>${to ? tr`You’re connected to ${esc(to)}` : tr('Have the same prompts and links on both')}</small></span></button>
          <button data-way="alone">${I.phone}<span><strong>Only on This Phone</strong><small>${to ? tr('The steps for a phone on its own') : tr('You can always connect later, in Settings')}</small></span></button></div>`;
      }
    };
    const tip = (id, icon, title, text) => ({ id, html: () => `<div class="w-tip tip-${id}">${icon}</div><h1>${title}</h1><p>${text}</p>` });
    const CONNECTED = [
      tip('swipe', `<div class="tip-row"><i>${I.copy}</i><b></b><i>${I.star}</i></div>`, tr('Swipe to copy'), tr('In the list, swipe a prompt to the right to copy it. Swipe it to the left for your favorites, or to delete it.')),
      tip('hold', `<div class="tip-hold">${I.compose}</div>`, tr('Hold for more'), tr('Hold a prompt, a link or a button, and you get everything you can do with it.')),
      { ...tip('share', `<div class="tip-share">${I.openOut}${I.forward}${I.tray}</div>`, tr('Share to Ambren'), tr('In any other app, choose Share and then Ambren. A link, a text or a screenshot is saved right away.')), next: tr('Open Ambren') }
    ];
    const ALONE = [
      terms,
      nameStep,
      ...pick(['uses']),
      {
        id: 'look',
        html: () => tr`<h1>Light or dark?</h1><p>And pick a theme. You see it right away.</p>
          <div class="settings-card">${row(tr('Appearance'), '', seg('theme', [['system', tr('Like phone')], ['light', tr('Light')], ['dark', tr('Dark')]], tr('Appearance')))}</div>
          <div class="themes w-themes" role="radiogroup" aria-label="Theme">${Theme.PALETTES.map((t) => `<button class="theme-card" data-palette="${t.id}" role="radio"><span class="theme-art"><i></i><b></b><u></u></span><span>${t.name}</span></button>`).join('')}</div>`
      },
      {
        id: 'safe',
        html: () => tr`<h1>Keep it safe</h1><p>A lock for other people, and a backup for yourself.</p><div class="w-lock">${app.lockHtml}</div>
          <div class="settings-card">${toggle('backup', tr('A backup every day'), tr('One small file with everything in it.'))}
          ${row(tr('Where it goes'), '<span class="w-folder"></span>', tr('<button class="btn" data-w="folder">Choose…</button>'))}</div>`
      },
      {
        id: 'try',
        html: () => tr`<h1>Try it</h1><p>Write one, copy it, and you know how it works.</p><div class="w-tasks">
          <section data-task="write"><h2><i></i>Write a prompt</h2><div><textarea class="text-field" rows="3" aria-label="Your first prompt" placeholder="Ask a chatbot for something…"></textarea><span class="w-line"><button class="w-link" data-w="example">Use an example</button><button class="btn" data-w="write">Save</button></span></div></section>
          <section data-task="copy"><h2><i></i>Copy it</h2><div><div class="w-card"><span></span><button class="btn btn-primary btn-pill" data-w="copy">${I.copy}Copy</button></div><small>Now you could paste it into any chatbot.</small></div></section></div>`
      },
      {
        id: 'done',
        next: tr('Open Ambren'),
        html: () => tr`<div class="w-logo">${LOGO}</div><h1>${name() ? tr`You’re all set, ${esc(name())}` : tr('You’re all set')}</h1><p>Tap New to write a prompt. In other apps, choose Share and then Ambren to save a link or a text.</p><p class="w-small">Swipe a prompt to copy it. Hold it for more.</p>`
      }
    ];
    let STEPS = app.phone ? [LANGUAGE, START] : PC;

    /* ---------- drawing ---------- */

    function draw(from) {
      const step = STEPS[at];
      root.dataset.step = step.id;
      const page = document.createElement('div');
      page.className = 'w-page';
      page.innerHTML = step.html();
      const old = stage.firstElementChild;
      stage.replaceChildren(page);
      stage.scrollTop = 0;
      if (old && !calm.matches) {
        [...page.children].forEach((el, i) => el.animate([{ opacity: 0, transform: `translateX(${from * 34}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 45, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)', fill: 'backwards' }));
      }
      $('.dots').innerHTML = (STEPS.length > 2 ? STEPS : []).map((_, i) => `<i${i === at ? ' class="on"' : ''}></i>`).join('');
      $('.w-back').style.visibility = at ? '' : 'hidden';
      $('.w-skip').textContent = at > 1 ? (app.phone ? tr('Skip') : tr('Skip this')) : tr('Skip setup');
      $('.w-skip').hidden = !!step.must || (at === STEPS.length - 1 && !step.choose);
      $('.w-next').hidden = !!step.choose;
      $('.w-next').textContent = step.next || tr('Continue');
      if (step.id === 'sounds') lookAtVoice();
      if (step.id === 'try') drawTasks();
      if (step.id === 'safe' && $('.w-lock').firstElementChild) app.mountLock($('.w-lock'));
      sync();
      const first = step.focus && $(step.focus);
      (first || (step.choose ? $('[data-way]') || $(`[data-language=${navigator.language.startsWith('es') ? 'es' : 'en'}]`) : $('.w-next'))).focus({ preventScroll: true });
    }

    function sync() {
      const s = settings();
      const mark = (b, on) => {
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
      };
      $$('[data-key]').forEach((b) => mark(b, s[b.dataset.key] === b.dataset.value));
      $$('[data-switch]').forEach((b) => mark(b, s[b.dataset.switch]));
      $$('[data-palette]').forEach((b) => mark(b, s.palette === b.dataset.palette));
      if ($('[data-w=hotkey]')) $('[data-w=hotkey]').innerHTML = esc(app.hotkeyLabel()) + I.chevronDown;
      if ($('[data-w=saveKeys]')) $('[data-w=saveKeys]').innerHTML = esc(app.saveKeysLabel()) + I.chevronDown;
      if ($('.me')) app.drawMe($('.me'));
      if ($('.w-folder')) $('.w-folder').textContent = app.folderName() || tr('Inside Ambren. A folder of your own is safer: it stays when you remove Ambren.');
      if ($('[data-w=goal]')) $('[data-w=goal]').innerHTML = (s.goal ? plural(s.goal, 'day') : tr('No goal')) + I.chevronDown;
    }

    async function lookAtVoice() {
      const progress = app.voiceProgress();
      if (!progress) voice = await app.voiceStatus();
      if (!root.isConnected || !$('[data-w=voice]')) return;
      const mb = Math.round(voice.size / 1e6);
      const b = $('[data-w=voice]');
      b.disabled = !voice.supported || voice.installed;
      b.textContent = progress ? tr('Cancel') : voice.installed ? tr('Ready') : tr('Download');
      $('.w-voice .bar').hidden = !progress;
      $('.w-voice .bar b').style.width = `${(progress ? progress.done : 0) * 100}%`;
      $('.w-voice-hint').textContent = !voice.supported
        ? tr('This computer’s processor is too old for it.')
        : progress
          ? tr`Downloading: ${Math.round(progress.done * 100)}% of ${mb} MB. You can go on meanwhile.`
          : voice.installed
            ? tr('Press Ctrl+M and speak. Nothing you say leaves your computer.')
            : tr`Optional. One download of ${mb} MB, then it works without internet. You can also do this later in Settings.`;
      if (progress) progress.draw = lookAtVoice;
    }

    function drawTasks() {
      const { write, copy, blank, link } = tried;
      const done = { write: !!write, copy, ...(app.phone ? {} : { blank: !!blank, link: !!link }) };
      const open = Object.keys(done).find((k) => !done[k]);
      $$('[data-task]').forEach((el) => {
        const { task } = el.dataset;
        el.classList.toggle('done', done[task]);
        el.classList.toggle('open', task === open);
        el.querySelector('div').inert = task !== open;
        el.querySelector('h2 i').innerHTML = done[task] ? I.check : '';
      });
      $('.w-card span').textContent = write ? write.content : '';
      const field = open && $(`[data-task=${open}] :is(textarea, input)`);
      if (field) field.focus({ preventScroll: true });
      else if (open === 'copy') $('[data-w=copy]').focus({ preventScroll: true });
      else if (!open) $('.w-next').focus();
      $('.w-skip').hidden = !open;
    }

    /* ---------- moving ---------- */

    function leave(step) {
      if (step.id === 'uses' && uses.size) app.useStarters([...uses]);
    }

    function go(by) {
      if (at + by < 0) return;
      if (by > 0) leave(STEPS[at]);
      if (at + by >= STEPS.length) {
        finish(false);
        return;
      }
      at += by;
      draw(by);
    }

    /** After the first question on a phone. */
    async function choose(way) {
      if (way === 'connect' && !(await app.connect())) return;
      STEPS = [LANGUAGE, START, ...(way === 'alone' ? ALONE : CONNECTED)];
      at = 2;
      draw(1);
    }

    function finish(skipped) {
      window.removeEventListener('keydown', onKey, true);
      app.onDone(skipped);
      root.classList.add('leaving');
      setTimeout(() => root.remove(), calm.matches ? 0 : 480);
    }

    /* ---------- what you can press ---------- */

    const TASKS = {
      write() {
        const text = $('[data-task=write] textarea').value.trim();
        if (text) tried.write = app.addPrompt(text);
      },
      async copy() {
        await app.copy(tried.write);
        tried.copy = true;
      },
      async blank() {
        const topic = $('[data-task=blank] input').value.trim();
        if (!topic) return;
        await app.copyText(BLANK.replace(/\{\{.+?\}\}/, () => topic));
        tried.blank = topic;
      },
      link() {
        const url = Links.normalizeUrl($('[data-task=link] input').value);
        if (url) tried.link = app.addLink(url);
        else $('[data-task=link] input').select();
      }
    };

    const ACTIONS = {
      close: () => app.window.close(),
      minimize: () => app.window.minimize(),
      toggleMaximize: () => app.window.toggleMaximize(),
      files: async () => addFiles(await app.chooseTexts()),
      license: () => app.readLicense(),
      async picture() {
        await app.choosePicture();
        if (root.isConnected) sync();
      },
      async folder() {
        await app.chooseFolder();
        sync();
      },
      hotkey: (b) => app.chooseHotkey(b, sync),
      saveKeys: (b) => app.chooseSaveKeys(b, sync),
      goal: (b) => app.chooseGoal(b, sync),
      async voice() {
        if (app.voiceProgress()) await app.voiceCancel();
        else app.voiceGet().then(lookAtVoice);
        setTimeout(lookAtVoice, 60);
      },
      example() {
        const t = $('[data-task=write] textarea');
        t.value = EXAMPLE;
        t.focus();
      },
      site: () => (($('[data-task=link] input').value = SITE), $('[data-task=link] input').focus())
    };

    async function addFiles(chosen) {
      if (!chosen || !(chosen.files.length || chosen.unreadable)) return;
      const n = await app.bring(chosen);
      if (!n) return;
      brought += n;
      if (STEPS[at].id === 'bring') draw(1);
    }

    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const { w, use, key, palette, way, language } = b.dataset;
      if (language) {
        if (language === tr.lang) go(1);
        else await app.setLanguage(language);
      } else if (way) await choose(way);
      else if (b.dataset.lock) await app.pressLock(b);
      else if (b.classList.contains('w-next')) go(1);
      else if (b.classList.contains('w-back')) go(-1);
      else if (b.classList.contains('w-skip')) {
        if (at < 2) finish(true);
        else {
          if (STEPS[at].id === 'uses') uses.clear();
          go(1);
        }
      } else if (use) {
        uses[uses.has(use) ? 'delete' : 'add'](use);
        b.setAttribute('aria-checked', uses.has(use));
      } else if (palette) app.save({ palette });
      else if (key) app.save({ [key]: b.dataset.value });
      else if (b.dataset.switch) {
        const on = !settings()[b.dataset.switch];
        app.save({ [b.dataset.switch]: on });
        if (on) app.hear(b.dataset.switch);
      } else if (TASKS[w]) {
        await TASKS[w]();
        drawTasks();
      } else if (ACTIONS[w]) ACTIONS[w](b);
      if (root.isConnected) sync();
    });
    root.addEventListener('input', (e) => {
      if (e.target.classList.contains('w-name')) app.save({ name: e.target.value });
    });

    // Files can be dropped at every step; other keys and drops stay in here.
    root.addEventListener('dragover', (e) => e.preventDefault());
    root.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer.files.length) addFiles(await window.PVBring.read(e.dataTransfer.files));
    });

    function onKey(e) {
      if (app.busy()) return; // a sheet or menu above this has the keys
      if (e.key === 'Enter' && !e.shiftKey && e.target.closest && e.target.closest('[data-task]') && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        e.target.closest('[data-task]').querySelector('.btn').click();
      } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'Tab') {
        // Stays inside: the app is behind it.
        const all = $$('button, input, textarea').filter((x) => !x.disabled && !x.closest('[inert]') && x.offsetParent && x.style.visibility !== 'hidden');
        const i = all.indexOf(document.activeElement);
        if (i < 0 || (e.shiftKey ? i === 0 : i === all.length - 1)) {
          e.preventDefault();
          all[e.shiftKey ? all.length - 1 : 0].focus();
        }
      }
      e.stopImmediatePropagation();
    }
    window.addEventListener('keydown', onKey, true);

    document.body.append(root);
    draw(1);
    return {
      get step() {
        return STEPS[at].id;
      },
      /** Back to the step before this one. False at the first. */
      back() {
        if (!at) return false;
        go(-1);
        return true;
      }
    };
  }

  window.PVWelcome = { start, termsHtml };
})();
