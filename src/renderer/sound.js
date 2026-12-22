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

  /* ---------- soft clicks ---------- */

  const CLICKS = {
    tap: [[1250, 900, 0.05, 0.03]],
    copy: [[880, 880, 0.06, 0.12], [1318, 1318, 0.05, 0.2, 0.07]],
    move: [[520, 780, 0.07, 0.12]],
    trash: [[420, 180, 0.1, 0.16]],
    undo: [[780, 520, 0.07, 0.12]],
    warn: [[240, 210, 0.1, 0.18]],
    party: [[659, 659, 0.06, 0.3], [784, 784, 0.06, 0.3, 0.09], [1047, 1047, 0.06, 0.5, 0.18]]
  }; // each tone: from Hz, to Hz, loudness, seconds, delay
  let clicks = null;
  let idle = null;

  async function click(kind) {
    try {
      clicks = clicks || new AudioContext();
      clearTimeout(idle);
      idle = setTimeout(() => clicks.suspend(), 8000);
      if (clicks.state !== 'running') await clicks.resume();
      CLICKS[kind].forEach(([from, to, loud, long, delay = 0]) => {
        const at = clicks.currentTime + delay;
        const o = clicks.createOscillator();
        const gain = clicks.createGain();
        o.frequency.setValueAtTime(from, at);
        o.frequency.exponentialRampToValueAtTime(to, at + long);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(loud, at + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + long);
        o.connect(gain).connect(clicks.destination);
        o.start(at);
        o.stop(at + long + 0.02);
      });
    } catch (err) {
      console.warn('No click sound', err);
    }
  }

  window.PVSound = { open, close, compose, click, LENGTH };
})();
