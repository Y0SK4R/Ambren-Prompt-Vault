/*
 * The opening sound, made on the spot instead of played from a file. Each part belongs to a moment
 * in the opening animation (intro.js and its styles): the dial, the lock, the cards, the landing.
 */
(function () {
  'use strict';

  const VOLUME = 0.8;
  const LENGTH = 4; // seconds, with the last echo
  let playing = null;

  /** When the turning dial passes `part` (0 to 1) of a turn; the inverse of its ease-in-out curve. */
  const passes = (part) => (part < 0.5 ? Math.cbrt(part / 4) : 1 - Math.cbrt((1 - part) / 4));

  /** Puts the whole sound on `ctx`'s clock. `zero` is when the animation started; what's past is left out. */
  function compose(ctx, zero) {
    const master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // A small, soft room.
    const echo = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = echo.getChannelData(side);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3.5);
    }
    const room = ctx.createConvolver();
    room.buffer = echo;
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 4200;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    room.connect(soften).connect(wet).connect(master);

    /** One sound: rises for `attack` seconds to `loud`, then fades until `at + long`. */
    const voice = (source, at, { loud, attack = 0.004, long, pan = 0, filter }) => {
      const start = zero + at;
      if (start < ctx.currentTime) return;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loud, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + long);
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      (filter ? source.connect(filter) : source).connect(gain).connect(side);
      side.connect(master);
      side.connect(room);
      source.start(start);
      source.stop(start + long + 0.02);
    };
    const tone = (at, from, options) => {
      const o = ctx.createOscillator();
      o.type = options.type || 'sine';
      o.frequency.setValueAtTime(from, Math.max(0, zero + at));
      if (options.to) o.frequency.exponentialRampToValueAtTime(options.to, Math.max(0, zero + at) + (options.slide || options.long));
      voice(o, at, options);
    };
    const air = (at, from, options) => {
      const n = ctx.createBufferSource();
      n.buffer = noise;
      n.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = options.q || 1;
      filter.frequency.setValueAtTime(from, Math.max(0, zero + at));
      if (options.to) filter.frequency.exponentialRampToValueAtTime(options.to, Math.max(0, zero + at) + options.long);
      voice(n, at, { ...options, filter });
    };
    const bell = (at, pitch, loud, pan) => {
      tone(at, pitch, { loud, long: 1.5, pan });
      tone(at, pitch * 2.004, { loud: loud * 0.28, long: 0.7, pan });
      tone(at, pitch * 5.4, { loud: loud * 0.07, long: 0.16, pan });
    };

    // The vault is drawn: a quiet breath in.
    tone(0, 73.4, { loud: 0.06, attack: 0.7, long: 1.35 });
    tone(0, 146.8, { loud: 0.03, attack: 0.8, long: 1.3 });
    air(0, 300, { to: 1100, loud: 0.03, attack: 0.6, long: 1.05, q: 0.8 });

    // The dial: a tick for every notch, one way (130 degrees) and then back (190).
    const TURN = 0.65 * 0.55;
    const BACK = 0.65 * 0.45;
    const tick = (at, pitch, pan) => {
      air(at, pitch, { loud: 0.6, attack: 0.001, long: 0.03, q: 4, pan });
      tone(at, pitch / 2, { loud: 0.09, attack: 0.001, long: 0.035, pan });
    };
    for (let i = 1; i < 7; i++) tick(0.4 + TURN * passes(i / 7), 2300 + i * 40, i / 14);
    for (let i = 1; i < 10; i++) tick(0.4 + TURN + BACK * passes(i / 10), 2050 - i * 30, 0.4 - i / 12);

    // Unlocked: a solid clunk, and the cards slide up.
    tone(1.05, 170, { to: 52, slide: 0.12, loud: 0.5, long: 0.34 });
    air(1.05, 1500, { loud: 0.34, attack: 0.001, long: 0.05, q: 1.2 });
    air(1.085, 3100, { loud: 0.12, attack: 0.001, long: 0.03, q: 4 });
    air(1.07, 500, { to: 3200, loud: 0.09, attack: 0.16, long: 0.42, q: 1.1 });

    // The spark.
    bell(1.23, 1760, 0.07, 0.25);
    bell(1.3, 2217.5, 0.045, 0.35);

    // Everything flies into place: air, a warm chord and a few notes going up.
    air(1.5, 400, { to: 2400, loud: 0.07, attack: 0.22, long: 0.75, q: 0.7 });
    [146.8, 220, 277.2, 329.6].forEach((pitch, i) => {
      tone(1.5, pitch, { type: 'triangle', loud: 0.055, attack: 0.3, long: 2.1, pan: i % 2 ? 0.35 : -0.35 });
    });
    [440, 554.4, 659.3, 880].forEach((pitch, i) => bell(1.66 + i * 0.09, pitch, 0.1 - i * 0.012, -0.4 + i * 0.25));

    // The dock lands.
    tone(2.16, 110, { to: 73.4, slide: 0.1, loud: 0.26, long: 0.5 });
    bell(2.16, 1108.7, 0.07, 0);
    return master;
  }

  /** Never in the way: without a working sound device, nothing happens. */
  async function open() {
    const began = performance.now();
    close();
    let ctx = null;
    try {
      ctx = new AudioContext();
      const mine = (playing = { ctx });
      await ctx.resume();
      if (playing !== mine) return; // skipped in the meantime
      mine.master = compose(ctx, ctx.currentTime - (performance.now() - began) / 1000);
      // Let go of the sound device afterwards.
      mine.timer = setTimeout(() => playing === mine && close(), LENGTH * 1000);
    } catch (err) {
      console.warn(tr('No opening sound'), err);
    }
  }

  /** Fades out quickly, for when the animation is skipped. */
  function close() {
    if (!playing) return;
    const { ctx, master, timer } = playing;
    playing = null;
    clearTimeout(timer);
    if (master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    setTimeout(() => ctx.close().catch(() => {}), 250);
  }

  /* ---------- clicks and keys ---------- */

  /*
   * A real click is not a tone: something hard touches something, and both ring for a few
   * thousandths of a second. So each click is a puff of noise plus a few quickly fading resonances
   * that don't form a chord. [Hz, seconds until it fades, loudness]
   */
  const FEELS = {
    soft: { rings: [[310, 0.011, 0.6], [790, 0.006, 0.55], [1730, 0.003, 0.4]], noise: 0.5, air: 0.35, long: 0.0016 },
    crisp: { rings: [[640, 0.007, 0.4], [1870, 0.0045, 0.6], [3950, 0.002, 0.5]], noise: 0.75, air: 0.75, long: 0.0011 },
    deep: { rings: [[155, 0.018, 0.8], [370, 0.011, 0.6], [980, 0.004, 0.35]], noise: 0.45, air: 0.2, long: 0.002 }
  };

  /*
   * Keys clatter rather than ring: every pitch at once, some more than others, each fading at its
   * own speed. The numbers are measurements of real mechanical keyboards.
   * bands: [from Hz, to Hz, share of the sound, seconds until it fades].
   * rise: seconds until it's at its loudest. rest: how much keeps rattling, for `after` seconds.
   */
  const KEYS = {
    tight: {
      rise: 0.0003,
      rest: 0.1,
      after: 0.012,
      bands: [
        [80, 300, 1.4, 0.012], [300, 700, 1.5, 0.005], [700, 1000, 3.8, 0.0035], [1000, 1400, 5.9, 0.002],
        [1400, 1900, 9.5, 0.0018], [1900, 2500, 31.4, 0.0016], [2500, 3300, 43.8, 0.0016], [3300, 4500, 2.1, 0.0014],
        [4500, 9000, 0.5, 0.001]
      ]
    },
    full: {
      rise: 0.0035,
      rest: 0.02,
      after: 0.012,
      bands: [
        [80, 300, 1.4, 0.02], [300, 700, 1.2, 0.015], [700, 1000, 2, 0.012], [1000, 1400, 13.5, 0.0105],
        [1400, 1900, 9.9, 0.0105], [1900, 2500, 14.3, 0.0105], [2500, 3300, 25.8, 0.0085], [3300, 4500, 9.1, 0.009],
        [4500, 6500, 4.1, 0.0075], [6500, 9000, 18, 0.0045], [9000, 14000, 5.4, 0.0045]
      ]
    },
    // The rest is made by ear and by the book, not measured. level: how loud it is next to the others.
    creamy: {
      level: 1.15,
      rise: 0.0012,
      rest: 0.05,
      after: 0.018,
      bands: [
        [90, 180, 12, 0.016], [180, 320, 28, 0.013], [320, 520, 28, 0.01], [520, 800, 15, 0.008],
        [800, 1300, 8, 0.006], [1300, 2200, 6, 0.004], [2200, 4000, 3, 0.0025]
      ]
    },
    office: {
      level: 0.5,
      rise: 0.0025,
      rest: 0.03,
      after: 0.014,
      bands: [
        [120, 300, 16, 0.012], [300, 600, 24, 0.009], [600, 1000, 22, 0.008], [1000, 1700, 18, 0.006],
        [1700, 2800, 12, 0.005], [2800, 5000, 8, 0.004]
      ]
    },
    typewriter: {
      level: 1.15,
      rise: 0.0002,
      rest: 0.14,
      after: 0.024,
      bands: [
        [100, 250, 10, 0.02], [250, 600, 10, 0.012], [600, 1200, 14, 0.007], [1200, 2200, 20, 0.005],
        [2200, 3500, 22, 0.004], [3500, 5500, 16, 0.0035], [5500, 9000, 8, 0.0025]
      ]
    }
  };

  // What you do, as clicks: [pitch, loudness, delay in seconds].
  const CLICKS = {
    tap: [[1, 0.5]],
    release: [[1.28, 0.22]],
    copy: [[1, 0.42], [1.35, 0.5, 0.075]],
    move: [[0.9, 0.45]],
    trash: [[0.62, 0.6]],
    undo: [[1.2, 0.4], [0.88, 0.45, 0.075]],
    warn: [[0.7, 0.5], [0.7, 0.5, 0.1]],
    key: [[1, 0.8]],
    space: [[0.84, 0.95]],
    enter: [[0.88, 1], [1.05, 0.2, 0.024]],
    erase: [[0.96, 0.85]],
    lift: [[1.07, 0.32]]
  };
  // Bells: [Hz, seconds, delay, loudness].
  const PARTY = [[659, 0.3, 0, 0.06], [784, 0.3, 0.09, 0.06], [1047, 0.5, 0.18, 0.06]];
  const CARRIAGE = [[2349, 0.8, 0.07, 0.05], [4717, 0.4, 0.07, 0.018]];

  /** One key press: many short tones per band, too close together to hear as tones. */
  function clatter({ rise, rest, after, bands }, rate) {
    const out = new Float32Array(Math.round(rate * 0.09));
    const many = 16;
    const ring = Math.exp(-1 / (rate * after));
    for (const [from, to, share, fade] of bands) {
      // A band that fades quickly has to be louder to carry the same share.
      const loud = Math.sqrt(share / many / fade) * (0.75 + Math.random() * 0.5);
      const drop = Math.exp(-1 / (rate * fade));
      for (let n = 0; n < many; n++) {
        // Turns a point around a circle, which is much faster than Math.sin for every sample.
        const step = (2 * Math.PI * (from + ((n + Math.random()) / many) * (to - from))) / rate;
        const c = Math.cos(step);
        const d = Math.sin(step);
        const start = Math.random() * 2 * Math.PI;
        let x = Math.cos(start);
        let y = Math.sin(start);
        let hit = loud * (1 - rest);
        let rattle = loud * rest;
        for (let i = 0; i < out.length; i++) {
          out[i] += y * (hit + rattle);
          const turned = x * c - y * d;
          y = x * d + y * c;
          x = turned;
          hit *= drop;
          rattle *= ring;
        }
      }
    }
    return out.map((v, i) => v * Math.min(1, i / rate / rise));
  }

  function normalized(sound) {
    const top = sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return sound.map((v) => v / top);
  }

  /** One click or key as sound samples, between -1 and 1. */
  function shape(feel, rate) {
    if (KEYS[feel]) return normalized(clatter(KEYS[feel], rate));
    const { rings, noise, air, long } = FEELS[feel];
    const out = new Float32Array(Math.round(rate * 0.09));
    let low = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      low += (Math.random() * 2 - 1 - low) * air; // less air is a duller puff
      let v = low * noise * Math.exp(-t / long);
      for (const [hz, fade, loud] of rings) v += Math.sin(2 * Math.PI * hz * t) * loud * Math.exp(-t / fade);
      out[i] = v * Math.min(1, t / 0.0004); // no hard edge
    }
    return normalized(out);
  }

  let clicks = null;
  let idle = null;
  const shapes = {};

  /** A bubble that pops, softly: one short tone that slips up. */
  function pop() {
    const at = clicks.currentTime;
    const o = clicks.createOscillator();
    const gain = clicks.createGain();
    o.frequency.setValueAtTime(310, at);
    o.frequency.exponentialRampToValueAtTime(760, at + 0.07);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.13, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    o.connect(gain).connect(clicks.destination);
    o.start(at);
    o.stop(at + 0.14);
  }

  function ring(bells) {
    bells.forEach(([hz, long, delay, loud]) => {
      const at = clicks.currentTime + delay;
      const o = clicks.createOscillator();
      const gain = clicks.createGain();
      o.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(loud, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + long);
      o.connect(gain).connect(clicks.destination);
      o.start(at);
      o.stop(at + long + 0.02);
    });
  }

  /* ---------- your own click ---------- */

  const OWN_RATE = 32000;
  const OWN_LONG = 0.5;

  /** Makes a click of a sound file: from the first real sound, half a second at most. Gives base64. */
  async function makeOwn(file) {
    const sound = await new OfflineAudioContext(1, 1, OWN_RATE).decodeAudioData(file);
    const mono = new Float32Array(sound.length);
    for (let ch = 0; ch < sound.numberOfChannels; ch++) sound.getChannelData(ch).forEach((v, i) => (mono[i] += v / sound.numberOfChannels));
    const top = mono.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    if (top < 0.001) return null; // silence
    const from = Math.max(0, mono.findIndex((v) => Math.abs(v) > top * 0.06) - 30);
    const part = mono.slice(from, from + OWN_RATE * OWN_LONG);
    const fade = Math.min(part.length, OWN_RATE * 0.03);
    const bytes = new Uint8Array(new Int16Array(part.map((v, i) => (v / top) * 32000 * Math.min(1, (part.length - i) / fade))).buffer);
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  }

  /** The user's own click, as made by makeOwn; null for none. */
  function setOwn(base64) {
    delete shapes.own;
    if (!base64) return;
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
    const samples = Float32Array.from(new Int16Array(bytes.buffer, 0, bytes.length >> 1), (v) => v / 32768);
    const buffer = new AudioBuffer({ length: Math.max(1, samples.length), sampleRate: OWN_RATE });
    buffer.copyToChannel(samples, 0);
    shapes.own = [buffer];
  }

  /** kind: one of CLICKS, 'party' or 'pop'. feel: one of FEELS, or of KEYS for typing. */
  async function click(kind, feel = 'soft') {
    try {
      clicks = clicks || new AudioContext({ latencyHint: 'interactive' });
      clearTimeout(idle);
      idle = setTimeout(() => clicks.suspend(), 20000);
      if (clicks.state !== 'running') await clicks.resume();
      if (kind === 'pop') {
        pop();
        return;
      }
      if (kind === 'party') {
        ring(PARTY);
        return;
      }
      if (feel === 'typewriter' && kind === 'enter') ring(CARRIAGE); // the end of the line
      if (feel === 'own') {
        if (kind === 'release') return; // your sound is the whole click
        if (!shapes.own) return;
      }
      // A few of each, because no two real clicks are the same, and keys differ even more.
      shapes[feel] = shapes[feel] || Array.from({ length: KEYS[feel] ? 8 : 4 }, () => {
        const buffer = clicks.createBuffer(1, Math.round(clicks.sampleRate * 0.09), clicks.sampleRate);
        buffer.copyToChannel(shape(feel, clicks.sampleRate), 0);
        return buffer;
      });
      const level = (KEYS[feel] && KEYS[feel].level) || 1;
      const pick = shapes[feel][Math.floor(Math.random() * shapes[feel].length)];
      const vary = 0.95 + Math.random() * 0.1;
      CLICKS[kind].forEach(([pitch, loud, delay = 0]) => {
        const source = clicks.createBufferSource();
        const gain = clicks.createGain();
        source.buffer = pick;
        source.playbackRate.value = pitch * vary;
        gain.gain.value = loud * (0.8 + Math.random() * 0.2) * 0.55 * level;
        source.connect(gain).connect(clicks.destination);
        source.start(clicks.currentTime + delay);
      });
    } catch (err) {
      console.warn(tr('No click sound'), err);
    }
  }

  window.PVSound = { open, close, compose, click, shape, makeOwn, setOwn, CLICKS, LENGTH };
})();
