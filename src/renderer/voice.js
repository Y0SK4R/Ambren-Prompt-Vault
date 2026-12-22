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

  /** Records from the microphone until stop() or cancel(). */
  async function record() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true }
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
      /** The sound as 16-bit mono. */
      async stop() {
        await new Promise((r) => {
          recorder.addEventListener('stop', r);
          recorder.stop();
        });
        release();
        const file = await new Blob(parts, { type: recorder.mimeType }).arrayBuffer();
        const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file);
        const out = new Int16Array(sound.length);
        const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
        for (let i = 0; i < out.length; i++) {
          const v = channels.reduce((n, c) => n + c[i], 0) / channels.length;
          out[i] = Math.max(-1, Math.min(1, v)) * 32767;
        }
        return new Uint8Array(out.buffer);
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
    const lead = before && !/[\s([{“"'‘/-]$/.test(before) ? ' ' : '';
    const tail = after && /^[\p{L}\p{N}]/u.test(after) ? ' ' : '';
    field.focus();
    field.setSelectionRange(from, to);
    document.execCommand('insertText', false, lead + text + tail);
  }

  /**
   * target() says where the text goes: { from, to, field() } or null; language() is a code or 'auto'.
   */
  function create({ api, dock, hud, openSheet, target, language, restore }) {
    const pane = dock.pane('voice');
    let now = null; // { rec, spot, stage: 'starting' | 'listening' | 'writing' }
    let download = null; // while it runs: { done: 0 to 1, draw() }

    api.on('voice-progress', (done) => {
      if (!download) return;
      download.done = done;
      if (download.draw) download.draw();
    });

    function draw(stage) {
      pane.innerHTML = `<button class="dock-btn round" data-action="voice-cancel" title="Cancel (Esc)" aria-label="Cancel">${I.close}</button>
        <div class="dock-field voice ${stage}">${
          stage === 'writing'
            ? '<span class="voice-label">Writing it down…</span>'
            : `<span class="voice-dot"></span><span class="voice-bars" aria-hidden="true">${'<i></i>'.repeat(BARS)}</span><small>0:00</small>`
        }</div>
        ${stage === 'writing' ? '' : `<button class="dock-main" data-action="voice-done" title="Enter">${I.checkBig}<span>Done</span></button>`}`;
      dock.setMode('voice');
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

    async function start() {
      if (now) return;
      const status = await api.voice.status();
      if (!status.supported) {
        hud('This computer’s processor is too old for voice typing', 'warn');
        return;
      }
      if (!status.installed) {
        offer(status);
        return;
      }
      const spot = target();
      if (!spot || now) return;
      const mine = (now = { spot, stage: 'starting' });
      dock.rest = 'voice';
      api.voice.prepare().catch(() => {}); // a real problem shows up when it writes
      try {
        const rec = await record();
        if (now !== mine) {
          rec.cancel();
          return;
        }
        mine.rec = rec;
      } catch (err) {
        console.warn('No microphone', err);
        if (now !== mine) return;
        end();
        hud(err.name === 'NotFoundError' ? 'No microphone found' : 'Can’t use the microphone. Check Windows Settings → Privacy → Microphone', 'warn');
        return;
      }
      if (document.activeElement) document.activeElement.blur();
      mine.stage = 'listening';
      draw('listening');
      follow(mine);
    }

    async function finish() {
      const mine = now;
      if (!mine || mine.stage !== 'listening') return;
      mine.stage = 'writing';
      draw('writing');
      let text = '';
      let failed = null;
      try {
        text = await api.voice.transcribe(await mine.rec.stop(), language());
      } catch (err) {
        failed = err;
      }
      if (now !== mine) return; // cancelled in the meantime
      end();
      if (failed) {
        console.error(failed);
        hud(typeof failed === 'string' ? failed : 'Couldn’t write that down', 'warn');
        return;
      }
      if (!text) {
        hud('Didn’t hear any words', 'warn');
        return;
      }
      const field = mine.spot.field();
      if (field) insert(field, text, mine.spot.from, mine.spot.to);
      dock.back(); // no hands on the keyboard, and Copy is probably next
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
        hud(typeof err === 'string' ? err : 'Couldn’t download the speech model', 'warn');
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
          main.textContent = download ? 'Keep Going in Background' : `Download (${mb} MB)`;
          if (download) {
            bar.firstElementChild.style.transform = `scaleX(${download.done})`;
            bar.setAttribute('aria-valuenow', Math.round(download.done * 100));
          } else if (ended === true) cancelBtn.click();
        };
        if (download) download.draw = show;
        show();
      };
      openSheet({
        html: `<div class="alert-icon voice-icon">${I.mic}</div><h2>Speak instead of typing</h2>
          <p>Prompt Vault needs a speech model for this: one download of ${mb} MB. After that it works without internet, and <b>nothing you say leaves your computer</b>.</p>
          <p class="muted">It understands about a hundred languages. You can delete it in Settings at any time.</p>
          <div class="progress" role="progressbar" aria-label="Download" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>`,
        actions: [
          { label: 'Not Now', value: 'cancel' },
          { label: `Download (${mb} MB)`, value: 'ok', primary: true }
        ],
        onMount: (sheet) => watch(sheet),
        validate(value, _, sheet) {
          if (value !== 'ok') {
            if (download) api.voice.cancelDownload();
            return true;
          }
          if (download) return true; // keeps going in the background
          get().then((ok) => ok && hud('Ready. Click Speak and start talking', 'mic'));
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
      get,
      get active() {
        return !!now;
      },
      get download() {
        return download;
      }
    };
  }

  window.PVVoice = { create, insert };
})();
