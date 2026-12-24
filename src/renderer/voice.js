/*
 * Voice typing: records in the dock, has the computer write it down, and puts the text where the
 * cursor was. The writing happens in src-tauri/src/voice.rs; nothing you say leaves the computer.
 */
(function () {
  'use strict';

  const I = window.ICONS;
  const RATE = 16000; // what the speech model listens to
  const LONGEST = 5 * 60; // seconds
  const BARS = 34;

  /** A sound file as 16-bit mono samples. */
  async function samplesOf(file) {
    const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file);
    const out = new Int16Array(sound.length);
    const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
    for (let i = 0; i < out.length; i++) {
      let v = 0;
      for (const c of channels) v += c[i];
      out[i] = Math.max(-1, Math.min(1, v / channels.length)) * 32767;
    }
    return out;
  }
  const bytesOf = (samples) => new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);

  /** The microphones, as { id, name }. Windows only tells their names once the microphone has been used. */
  async function microphones() {
    const list = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    let found = await list();
    if (found.some((d) => !d.label)) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      found = await list();
      stream.getTracks().forEach((t) => t.stop());
    }
    return found.filter((d) => d.deviceId && !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, name: d.label || tr('Microphone') }));
  }

  /** Records from the microphone until stop() or cancel(). When the chosen one is gone it uses another. */
  async function record(microphone) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { ...(microphone ? { deviceId: { ideal: microphone } } : {}), channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true }
    });
    const ctx = new AudioContext();
    const meter = ctx.createAnalyser();
    meter.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(meter);
    const recorder = new MediaRecorder(stream);
    const parts = [];
    recorder.addEventListener('dataavailable', (e) => parts.push(e.data));
    recorder.start();
    const wave = new Float32Array(meter.fftSize);
    const release = () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    };
    return {
      /** How loud it is right now, 0 to 1. */
      level() {
        meter.getFloatTimeDomainData(wave);
        const loud = Math.sqrt(wave.reduce((n, v) => n + v * v, 0) / wave.length);
        return Math.min(1, Math.max(0, 1 + Math.log10(loud + 1e-5) / 2.4));
      },
      /** What was said until now, as samples. */
      async soFar() {
        await new Promise((r) => {
          recorder.addEventListener('dataavailable', r, { once: true });
          recorder.requestData();
        });
        return samplesOf(await new Blob(parts, { type: recorder.mimeType }).arrayBuffer());
      },
      /** The sound as 16-bit mono. */
      async stop() {
        await new Promise((r) => {
          recorder.addEventListener('stop', r);
          recorder.stop();
        });
        release();
        return bytesOf(await samplesOf(await new Blob(parts, { type: recorder.mimeType }).arrayBuffer()));
      },
      cancel() {
        if (recorder.state !== 'inactive') recorder.stop();
        release();
      }
    };
  }

  /** Puts spoken text into a text field at the cursor, with spaces where they belong. Can be undone with Ctrl+Z. */
  function insert(field, text, from, to) {
    const before = field.value.slice(0, from);
    const after = field.value.slice(to);
    const lead = before && !/[\s([{“"'‘/-]$/.test(before) && !/^[\s,.;:!?]/.test(text) ? ' ' : '';
    const tail = after && !/\s$/.test(text) && /^[\p{L}\p{N}]/u.test(after) ? ' ' : '';
    field.focus();
    field.setSelectionRange(from, to);
    document.execCommand('insertText', false, lead + text + tail);
  }

  /**
   * target() says where the text goes: { from, to, field() }, { use(text) } or null; options() gives
   * { language: a code or 'auto', microphone: its id, commands: whether "new line" starts a new line,
   * live: whether to show the words while you speak }. orders { new(), copy() } do what was asked aloud.
   * onFile({ name, done }) tells how far a sound file is, from 0 to 1, and onFile(null) that it's over.
   */
  function create({ api, dock, hud, openSheet, target, options, orders, restore, onFile }) {
    const pane = dock.pane('voice');
    let now = null; // { rec, spot, stage: 'starting' | 'listening' | 'writing' }
    let slow = false; // this computer can't write along
    let job = null; // a sound file being written down: { name, cancelled }
    let download = null; // while it runs: { done: 0 to 1, draw() }

    api.on('voice-progress', (done) => {
      if (!download) return;
      download.done = done;
      if (download.draw) download.draw();
    });

    function draw(stage) {
      pane.innerHTML = tr`<button class="dock-btn round" data-action="voice-cancel" title="Cancel (Esc)" aria-label="Cancel">${I.close}</button>
        <div class="fill"><div class="voice-words"${now && now.words ? '' : ' hidden'}><span></span></div><div class="dock-field voice ${stage}">${
          stage === 'writing'
            ? tr('<span class="voice-label">Writing it down…</span>')
            : `<span class="voice-dot"></span><span class="voice-bars" aria-hidden="true">${'<i></i>'.repeat(BARS)}</span><small>0:00</small>`
        }</div></div>
        ${stage === 'writing' ? '' : tr`<button class="dock-main" data-action="voice-done" title="Enter">${I.checkBig}<span>Done</span></button>`}`;
      if (now && now.words) pane.querySelector('.voice-words span').textContent = now.words;
      dock.setMode('voice');
    }

    const pause = (ms) => new Promise((r) => setTimeout(r, ms));

    /** Shows the words while you speak. What ends up in your text is written down once more, all at once. */
    async function writeAlong(mine) {
      const listening = () => now === mine && mine.stage === 'listening';
      let from = 0; // what's before this won't change anymore
      let kept = '';
      let { language } = options();
      try {
        await api.voice.prepare();
        await pause(900);
        while (listening()) {
          const began = performance.now();
          const part = (await mine.rec.soFar()).subarray(from);
          const long = part.length > RATE * 14;
          const piece = long ? part.slice(0, window.PVSpeech.quietest(part, RATE, 8, 12)) : part.slice();
          if (!listening()) return;
          const said = piece.length < RATE ? { text: '' } : await api.voice.transcribe(bytesOf(piece), language, true);
          // Recognizing the language takes time, so once it's sure that isn't done again.
          if (said.text && said.language && piece.length > RATE * 3) mine.language = language = said.language;
          if (!listening()) return;
          if (said.text) {
            mine.words = `${kept} ${said.text}`.trim();
            const box = pane.querySelector('.voice-words');
            box.firstElementChild.textContent = mine.words;
            if (box.hidden) {
              box.hidden = false;
              dock.fit();
            }
          }
          if (long) {
            kept = mine.words || '';
            from += piece.length;
          }
          const took = performance.now() - began;
          if (took > 5000) {
            slow = true;
            return;
          }
          await pause(Math.max(500, took)); // the computer has other things to do too
        }
      } catch (err) {
        if (listening()) console.warn(tr('Not writing along'), err);
      }
    }

    function follow(mine) {
      const bars = Array.from(pane.querySelectorAll('.voice-bars i'));
      const clock = pane.querySelector('small');
      const levels = Array(BARS).fill(0);
      const began = performance.now();
      let last = 0;
      const step = (t) => {
        if (now !== mine || mine.stage !== 'listening') return;
        requestAnimationFrame(step);
        if (t - last < 55) return;
        last = t;
        levels.push(mine.rec.level());
        levels.shift();
        bars.forEach((b, i) => (b.style.transform = `scaleY(${0.1 + 0.9 * levels[i] ** 1.6})`));
        const s = Math.floor((performance.now() - began) / 1000);
        clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        if (s >= LONGEST) finish();
      };
      requestAnimationFrame(step);
    }

    function end() {
      now = null;
      restore();
    }

    /** Is the speech model there? If not, this offers it. */
    async function ready() {
      const status = await api.voice.status();
      if (!status.supported) hud(tr('This computer’s processor is too old for voice typing'), 'warn');
      else if (!status.installed) offer(status);
      return status.supported && status.installed;
    }

    async function start() {
      if (now) return;
      if (job) {
        hud(tr('Still writing down your sound file'), 'warn');
        return;
      }
      if (!(await ready())) return;
      const spot = target();
      if (!spot || now) return;
      const mine = (now = { spot, stage: 'starting' });
      dock.rest = 'voice';
      api.voice.prepare().catch(() => {}); // a real problem shows up when it writes
      try {
        const rec = await record(options().microphone);
        if (now !== mine) {
          rec.cancel();
          return;
        }
        mine.rec = rec;
      } catch (err) {
        console.warn(tr('No microphone'), err);
        if (now !== mine) return;
        end();
        hud(err.name === 'NotFoundError' ? tr('No microphone found') : tr('Can’t use the microphone. Check Windows Settings → Privacy → Microphone'), 'warn');
        return;
      }
      if (document.activeElement) document.activeElement.blur();
      mine.stage = 'listening';
      draw('listening');
      follow(mine);
      if (options().live && !slow) writeAlong(mine);
    }

    async function finish() {
      const mine = now;
      if (!mine || mine.stage !== 'listening') return;
      mine.stage = 'writing';
      draw('writing');
      let text = '';
      let asked = {};
      let failed = null;
      try {
        const { commands } = options();
        const language = mine.language || options().language;
        const said = await api.voice.transcribe(await mine.rec.stop(), language);
        text = said.text;
        if (commands && !mine.spot.use) {
          asked = window.PVSpeech.orders(text, said.language);
          if (mine.spot.blank && asked.new) asked = { text }; // an ordinary answer there
          text = window.PVSpeech.applyCommands(asked.text, said.language);
        }
      } catch (err) {
        failed = err;
      }
      if (now !== mine) return; // cancelled in the meantime
      end();
      if (failed) {
        console.error(failed);
        hud(typeof failed === 'string' ? failed : tr('Couldn’t write that down'), 'warn');
        return;
      }
      if (!text && !asked.new && !asked.copy) {
        hud(tr('Didn’t hear any words'), 'warn');
        return;
      }
      if (mine.spot.use) {
        mine.spot.use(text);
        return;
      }
      const field = asked.new ? orders.new() : mine.spot.field();
      if (field && text) insert(field, text, asked.new ? 0 : mine.spot.from, asked.new ? 0 : mine.spot.to);
      if (asked.copy) {
        orders.copy();
        return;
      }
      dock.back(); // no hands on the keyboard, and Copy is probably next
    }

    /** Writes down a sound file, part by part. Resolves to the text, or null when it was stopped or failed. */
    async function fromFile(file) {
      if (now || job || !(await ready())) return null;
      const mine = (job = { name: file.name, cancelled: false });
      onFile({ name: file.name, done: 0 });
      try {
        let samples;
        try {
          samples = await samplesOf(await file.arrayBuffer());
        } catch (err) {
          throw tr('Can’t read that file. MP3, WAV, M4A and OGG work');
        }
        if (samples.length > RATE * 3600 * 2) throw tr('That’s longer than two hours. Try a shorter part');
        const parts = window.PVSpeech.split(samples, RATE);
        const texts = [];
        let { language } = options();
        for (const [i, part] of parts.entries()) {
          if (mine.cancelled) return null;
          onFile({ name: file.name, done: i / parts.length });
          const said = await api.voice.transcribe(bytesOf(part.slice()), language);
          if (said.text) {
            texts.push(said.text);
            language = said.language || language; // no need to recognize it again for every part
          }
        }
        if (mine.cancelled) return null;
        if (!texts.length) throw tr('Didn’t hear any words in that file');
        return texts.join(' ');
      } catch (err) {
        console.warn(err);
        if (!mine.cancelled) hud(typeof err === 'string' ? err : tr('Couldn’t write that down'), 'warn');
        return null;
      } finally {
        job = null;
        onFile(null);
      }
    }

    /** Stops after the part it's working on. */
    function stopFile() {
      if (!job) return;
      job.cancelled = true;
      onFile(null);
    }

    function cancel() {
      if (!now) return;
      if (now.rec && now.stage === 'listening') now.rec.cancel();
      end();
    }

    /** Runs the download; the sheet or Settings show how far it is through `download`. */
    async function get() {
      if (download) return false;
      download = { done: 0, draw: null };
      let ok = false;
      try {
        ok = await api.voice.download();
      } catch (err) {
        hud(typeof err === 'string' ? err : tr('Couldn’t download the speech model'), 'warn');
      }
      const { draw: last } = download;
      download = null;
      if (last) last(ok);
      return ok;
    }

    /** Asks before downloading anything. */
    function offer(status) {
      const mb = Math.round(status.size / 1e6);
      let sheetOpen = true;
      const watch = (sheet) => {
        const bar = sheet.querySelector('.progress');
        const [cancelBtn, main] = sheet.querySelectorAll('.sheet-actions .btn');
        const show = (ended) => {
          if (!sheetOpen) return;
          bar.hidden = !download;
          main.textContent = download ? tr('Keep Going in Background') : tr`Download (${mb} MB)`;
          if (download) {
            bar.firstElementChild.style.transform = `scaleX(${download.done})`;
            bar.setAttribute('aria-valuenow', Math.round(download.done * 100));
          } else if (ended === true) cancelBtn.click();
        };
        if (download) download.draw = show;
        show();
      };
      openSheet({
        html: tr`<div class="alert-icon voice-icon">${I.mic}</div><h2>Speak instead of typing</h2>
          <p>Ambren needs a speech model for this: one download of ${mb} MB. After that it works without internet, and <b>nothing you say leaves your computer</b>.</p>
          <p class="muted">It understands about a hundred languages. You can delete it in Settings at any time.</p>
          <div class="progress" role="progressbar" aria-label="Download" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>`,
        actions: [
          { label: tr('Not Now'), value: 'cancel' },
          { label: tr`Download (${mb} MB)`, value: 'ok', primary: true }
        ],
        onMount: (sheet) => watch(sheet),
        validate(value, _, sheet) {
          if (value !== 'ok') {
            if (download) api.voice.cancelDownload();
            return true;
          }
          if (download) return true; // keeps going in the background
          get().then((ok) => ok && hud(tr('Ready. Click Speak and start talking'), 'mic'));
          watch(sheet);
          return false;
        }
      }).then(() => {
        sheetOpen = false;
        if (download) download.draw = null;
      });
    }

    // While it listens, the keyboard belongs to it.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!now) return;
        const k = e.key.toLowerCase();
        if (k === 'escape') cancel();
        else if (k === 'enter' || (k === 'm' && (e.ctrlKey || e.metaKey))) finish();
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
    // Never listen while the window is hidden.
    document.addEventListener('visibilitychange', () => document.hidden && cancel());

    return {
      start,
      finish,
      cancel,
      fromFile,
      stopFile,
      get busy() {
        return !!job;
      },
      get,
      get active() {
        return !!now;
      },
      get download() {
        return download;
      }
    };
  }

  window.PVVoice = { create, insert, microphones };
})();
