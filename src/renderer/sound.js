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
      console.warn('No opening sound', err);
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
    deep: { rings: [[155, 0.018, 0.8], [370, 0.011, 0.6], [980, 0.004, 0.35]], noise: 0.45, air: 0.2, long: 0.002 },
    // The two halves of a mechanical key: the switch that trips, and the key that hits the bottom.
    tick: { rings: [[2900, 0.0026, 0.5], [4300, 0.0019, 0.7], [6200, 0.0011, 0.45]], noise: 0.9, air: 0.95, long: 0.0008 },
    clack: { rings: [[430, 0.009, 0.35], [1150, 0.006, 0.5], [1950, 0.0042, 0.6], [2750, 0.0026, 0.45]], noise: 0.8, air: 0.6, long: 0.0022 }
  };

  // What you do, as clicks: [pitch, loudness, delay in seconds, feel if it's always the same].
  const CLICKS = {
    tap: [[1, 0.5]],
    release: [[1.28, 0.22]],
    copy: [[1, 0.42], [1.35, 0.5, 0.075]],
    move: [[0.9, 0.45]],
    trash: [[0.62, 0.6]],
    undo: [[1.2, 0.4], [0.88, 0.45, 0.075]],
    warn: [[0.7, 0.5], [0.7, 0.5, 0.1]],
    key: [[1, 0.42, 0, 'tick'], [1, 0.6, 0.009, 'clack']],
    space: [[0.85, 0.34, 0, 'tick'], [0.66, 0.75, 0.011, 'clack'], [1.1, 0.12, 0.024, 'clack']],
    enter: [[0.9, 0.42, 0, 'tick'], [0.78, 0.75, 0.01, 'clack'], [1.2, 0.12, 0.022, 'clack']],
    erase: [[1.05, 0.42, 0, 'tick'], [0.9, 0.62, 0.009, 'clack']],
    lift: [[1.2, 0.2, 0, 'tick'], [1.35, 0.16, 0.005, 'clack']]
  };
  const PARTY = [[659, 0.3, 0], [784, 0.3, 0.09], [1047, 0.5, 0.18]];

  /** One click as sound samples, between -1 and 1. */
  function shape(feel, rate) {
    const { rings, noise, air, long } = FEELS[feel];
    const out = new Float32Array(Math.round(rate * 0.09));
    let low = 0;
    let top = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      low += (Math.random() * 2 - 1 - low) * air; // less air is a duller puff
      let v = low * noise * Math.exp(-t / long);
      for (const [hz, fade, loud] of rings) v += Math.sin(2 * Math.PI * hz * t) * loud * Math.exp(-t / fade);
      out[i] = v * Math.min(1, t / 0.0004); // no hard edge
      top = Math.max(top, Math.abs(out[i]));
    }
    return out.map((v) => v / top);
  }

  let clicks = null;
  let idle = null;
  const shapes = {};

  /** kind: one of CLICKS or 'party'. feel: 'soft', 'crisp' or 'deep'. */
  async function click(kind, feel = 'soft') {
    try {
      clicks = clicks || new AudioContext({ latencyHint: 'interactive' });
      clearTimeout(idle);
      idle = setTimeout(() => clicks.suspend(), 20000);
      if (clicks.state !== 'running') await clicks.resume();
      if (kind === 'party') {
        PARTY.forEach(([hz, long, delay]) => {
          const at = clicks.currentTime + delay;
          const o = clicks.createOscillator();
          const gain = clicks.createGain();
          o.frequency.value = hz;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(0.06, at + 0.004);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + long);
          o.connect(gain).connect(clicks.destination);
          o.start(at);
          o.stop(at + long + 0.02);
        });
        return;
      }
      const spread = CLICKS[kind][0][3] ? 0.14 : 0.08; // keys differ more from each other than clicks do
      const vary = 1 + (Math.random() - 0.5) * spread;
      CLICKS[kind].forEach(([pitch, loud, delay = 0, always]) => {
        const name = always || feel;
        // A few of each, because no two real clicks are the same.
        shapes[name] = shapes[name] || Array.from({ length: 4 }, () => {
          const buffer = clicks.createBuffer(1, Math.round(clicks.sampleRate * 0.09), clicks.sampleRate);
          buffer.copyToChannel(shape(name, clicks.sampleRate), 0);
          return buffer;
        });
        const source = clicks.createBufferSource();
        const gain = clicks.createGain();
        source.buffer = shapes[name][Math.floor(Math.random() * 4)];
        source.playbackRate.value = pitch * vary;
        gain.gain.value = loud * (0.88 + Math.random() * 0.12) * 0.55;
        source.connect(gain).connect(clicks.destination);
        source.start(clicks.currentTime + delay);
      });
    } catch (err) {
      console.warn('No click sound', err);
    }
  }

  window.PVSound = { open, close, compose, click, shape, CLICKS, LENGTH };
})();
