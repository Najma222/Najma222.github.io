// The garden's sound, all synthesised with Web Audio (no files to download).
// ON by default (owner, 2026-12-27), one mute toggle. Browsers only let audio start
// after the visitor's first tap / click / key, so boot() tries at once (some allow
// it) and unlock() starts it inside the first gesture (iOS needs that too). Until
// then every sound is silently skipped. The mute choice lives in memory for this
// visit only. The garden is complete without sound.
//   ambience  crickets (two, panned), a soft night breeze with slow gusts, water
//             lapping at the shore (livelier while the star / boat moves: setMotion),
//             now and then a distant frog; under it all a very quiet pad
//   events    chime(i) one kalimba-like note per lantern (major pentatonic),
//             arpeggio() the finale, najma() the constellation drawing itself,
//             arrive() the boat reaching a stop; starVoice() the falling star's
//             live rush (driven each frame), twinkle(), splash() its gentle
//             landing, kindle() a lantern lighting, gust() the breeze swelling,
//             boatGlide() / board() oars and wood, uiOpen() / uiTap() the interface

// C major pentatonic, two octaves from C5.
const ROOT = 523.25;
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
function noteFreq(i) {
  return ROOT * STEPS[i % STEPS.length] * 2 ** Math.floor(i / STEPS.length);
}

export function createChimes() {
  let ctx = null, master = null, fxBus = null, ambBus = null, noise = null;
  let enabled = true; // on by default; audible once the browser lets audio run
  let started = false;
  let timer = 0;
  let motion = 0;
  const live = []; // long-running nodes (stopped on dispose)

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    // a gentle echo for the "garden at night" space (events only)
    fxBus = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    fxBus.connect(master);
    fxBus.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(master);
    ambBus = ctx.createGain();
    ambBus.gain.value = 0;
    ambBus.connect(master);
    // 2 s of white noise, shared by breeze, water and the splash
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function noiseSource() {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }

  // --- ambience ---
  let breezeGain = null, waterGain = null, waterLp = null;
  function startAmbience() {
    // breeze: band-passed noise with a slow swell
    const b = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.6;
    breezeGain = ctx.createGain(); breezeGain.gain.value = 0.018;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.012;
    lfo.connect(lfoG).connect(breezeGain.gain);
    b.connect(bp).connect(breezeGain).connect(ambBus);
    b.start(); lfo.start();
    // water: low-passed noise, shaped into soft laps by the scheduler
    const w = noiseSource();
    waterLp = ctx.createBiquadFilter(); waterLp.type = 'lowpass'; waterLp.frequency.value = 520; waterLp.Q.value = 0.4;
    waterGain = ctx.createGain(); waterGain.gain.value = 0.004;
    w.connect(waterLp).connect(waterGain).connect(ambBus);
    w.start();
    // a very quiet pad (the old ambient bed)
    const out = ctx.createGain(); out.gain.value = 0.012;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650;
    const oscs = [130.81, 196.0, 261.63 * 1.003].map((f, k) => {
      const o = ctx.createOscillator();
      o.type = k === 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
      return o;
    });
    lp.connect(out).connect(ambBus);
    live.push(b, lfo, w, ...oscs);
    ambBus.gain.setValueAtTime(0, ctx.currentTime);
    ambBus.gain.linearRampToValueAtTime(1, ctx.currentTime + 3);
    // a small look-ahead scheduler for the crickets, laps and the frog
    let nextCricket = [ctx.currentTime + 0.5, ctx.currentTime + 1.3];
    let nextLap = ctx.currentTime + 0.4;
    let nextFrog = ctx.currentTime + 8 + Math.random() * 10;
    const pans = [-0.55, 0.6], pitch = [4350, 3980];
    timer = setInterval(() => {
      if (!enabled) return;
      const now = ctx.currentTime, ahead = now + 0.6;
      for (let k = 0; k < 2; k++) {
        while (nextCricket[k] < ahead) {
          const t = Math.max(nextCricket[k], now);
          // a cricket: 3-4 quick pulses, then a pause (sometimes a longer one)
          const pulses = 3 + (Math.random() < 0.4 ? 1 : 0);
          for (let p = 0; p < pulses; p++) cricketPulse(t + p * 0.045, pitch[k], pans[k]);
          nextCricket[k] = t + 0.55 + Math.random() * 0.5 + (Math.random() < 0.12 ? 2.5 : 0);
        }
      }
      while (nextLap < ahead) {
        const t = Math.max(nextLap, now);
        const lvl = 0.016 + motion * 0.03;
        waterGain.gain.setTargetAtTime(lvl * (0.6 + Math.random() * 0.4), t, 0.18);
        waterGain.gain.setTargetAtTime(0.004 + motion * 0.006, t + 0.45, 0.35);
        waterLp.frequency.setTargetAtTime(420 + motion * 500 + Math.random() * 200, t, 0.3);
        nextLap = t + (motion > 0.2 ? 0.7 : 1.4) + Math.random() * 1.6;
      }
      if (nextFrog < ahead) {
        const t = Math.max(nextFrog, now);
        frog(t);
        nextFrog = t + 16 + Math.random() * 22;
      }
    }, 200);
  }

  function cricketPulse(t, f, pan) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.006, t + 0.008);
    g.gain.linearRampToValueAtTime(0, t + 0.03);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; o.connect(g).connect(p).connect(ambBus); } else o.connect(g).connect(ambBus);
    o.start(t); o.stop(t + 0.04);
  }
  function frog(t) {
    // two soft low croaks, far away (low-passed)
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.32;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(150, s); o.frequency.linearRampToValueAtTime(115, s + 0.16);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.012, s + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, s + 0.2);
      o.connect(lp).connect(g).connect(ambBus);
      o.start(s); o.stop(s + 0.22);
    }
  }

  const ready = () => enabled && ctx && ctx.state === 'running';
  function start() { // the context runs: begin the ambience once
    if (ctx.state === 'running' && !started) { started = true; startAmbience(); }
  }

  // --- events ---
  function pluck(freq, when = 0, level = 0.16, decay = 2.2) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    // fundamental + an inharmonic partial: kalimba-ish
    for (const [mult, amp, type] of [[1, 1, 'sine'], [2.76, 0.22, 'sine'], [5.4, 0.06, 'triangle']]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(env);
      o.start(t);
      o.stop(t + decay + 0.1);
    }
    env.connect(fxBus);
  }
  function whoosh(when, dur, f0, f1, level, pan0 = 0, pan1 = 0) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const s = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    let last = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan0, t); p.pan.linearRampToValueAtTime(pan1, t + dur);
      g.connect(p); last = p;
    }
    s.connect(bp).connect(g);
    last.connect(fxBus);
    s.start(t); s.stop(t + dur + 0.05);
  }

  // a short sine "blip" (droplets, ticks, knocks), optionally gliding in pitch
  function blip(when, f0, f1, dur, level, type = 'sine', pan = 0) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    let last = o.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; last = last.connect(p); }
    last.connect(fxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // a noise burst through a filter (splash, swish, fwoomp)
  function burst(when, dur, type, freq, q, level, attack = 0.01, pan = 0) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const s = noiseSource();
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    let last = s.connect(f).connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; last = last.connect(p); }
    last.connect(fxBus);
    s.start(t); s.stop(t + dur + 0.05);
  }

  // The falling star's live voice: an airy rush + a faint singing tone, created on
  // first use and steered every frame (level, pitch, pan) by the opening.
  let sv = null;
  function starVoiceNodes() {
    const s = noiseSource();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.6; bp.frequency.value = 4200;
    const tone = ctx.createOscillator(); tone.type = 'sine'; tone.frequency.value = 2200;
    const vib = ctx.createOscillator(); vib.frequency.value = 6.5;
    const vibG = ctx.createGain(); vibG.gain.value = 14;
    vib.connect(vibG).connect(tone.frequency);
    const toneG = ctx.createGain(); toneG.gain.value = 0.16;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.connect(bp).connect(g); tone.connect(toneG).connect(g);
    if (p) g.connect(p).connect(fxBus); else g.connect(fxBus);
    s.start(); tone.start(); vib.start();
    sv = { s, bp, tone, vib, g, p };
  }

  return {
    get enabled() { return enabled; },
    // true once sound is really playing (on, and the browser let audio start)
    get playing() { return ready(); },

    // At load: try to start at once (allowed in some browsers; otherwise the
    // context waits, suspended, for unlock()).
    boot() {
      if (!enabled || ctx) return;
      if (!init()) return;
      ctx.resume().then(start, () => {});
      ctx.onstatechange = start;
    },
    // Call from the first tap / click / key (any): lets audio start.
    unlock() {
      if (!enabled) return Promise.resolve(false);
      if (!ctx && !init()) return Promise.resolve(false);
      return ctx.resume().then(() => { start(); return ready(); }, () => false);
    },
    // The mute toggle. Call from a click / tap handler only.
    async setEnabled(on) {
      if (on && !ctx && !init()) return false;
      enabled = on;
      if (!ctx) return enabled;
      if (on) { await ctx.resume(); start(); } else await ctx.suspend();
      return enabled;
    },

    // 0..1: how fast the star / boat is moving (livelier water).
    setMotion(v) { motion = v; },

    chime(i) { pluck(noteFreq(i)); },
    arpeggio() { for (let k = 0; k < 8; k++) pluck(noteFreq(k + 2), k * 0.14, 0.12); },

    // The falling star's live voice (the default opening), every frame while it
    // falls: p 0..1 along its fall, pan -1..1 = where it is on screen. Its rush
    // grows as it nears and falls in pitch; starVoice(-1) silences it at once.
    starVoice(p, pan = 0) {
      if (!ready()) return;
      if (p < 0) { if (sv) sv.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); return; }
      if (!sv) starVoiceNodes();
      const t = ctx.currentTime, c = Math.min(1, Math.max(0, p));
      sv.g.gain.setTargetAtTime(0.012 + 0.05 * c * c, t, 0.08);
      sv.bp.frequency.setTargetAtTime(4600 - 3200 * c, t, 0.1);
      sv.tone.frequency.setTargetAtTime(2300 - 1300 * c, t, 0.1);
      sv.p?.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), t, 0.1);
    },
    // a tiny high glint (the star's sparks, a spark reaching NAJMA)
    twinkle(pan = 0) {
      if (!ready()) return;
      const f = noteFreq(10 + Math.floor(Math.random() * 5));
      blip(0, f, f * 1.01, 0.5 + Math.random() * 0.4, 0.012 + Math.random() * 0.01, 'sine', pan);
    },
    // The star lands, gently: a small plop, a soft splash, droplets falling back,
    // then a quiet shimmer as the lake wakes.
    splash(pan = 0) {
      if (!ready()) return;
      if (sv) sv.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      blip(0, 520, 160, 0.16, 0.08, 'sine', pan);           // the plop
      blip(0, 120, 60, 0.45, 0.05, 'sine', pan);            // a soft body under it
      burst(0.01, 0.5, 'bandpass', 2400, 0.9, 0.045, 0.006, pan); // the splash
      burst(0.03, 0.9, 'lowpass', 900, 0.5, 0.03, 0.02, pan);    // water settling
      for (let i = 0; i < 6; i++) {                          // droplets falling back
        const f = 900 + Math.random() * 900;
        blip(0.12 + Math.random() * 0.6, f, f * 1.6, 0.07, 0.014 + Math.random() * 0.01, 'sine', pan + (Math.random() - 0.5) * 0.3);
      }
      [7, 9, 12].forEach((k, i) => pluck(noteFreq(k + 2), 0.55 + i * 0.22, 0.035, 3.4)); // the lake wakes
      if (waterGain) { // a swell of the shore's water as the rings arrive
        const t = ctx.currentTime;
        waterGain.gain.setTargetAtTime(0.03, t + 0.6, 0.25);
        waterGain.gain.setTargetAtTime(0.004, t + 1.8, 0.6);
      }
    },
    // A lantern lights: a soft warm fwoomp under its note.
    kindle(i = 0) {
      if (!ready()) return;
      burst(0, 0.55, 'lowpass', 520, 0.7, 0.03, 0.12);
      pluck(noteFreq(i % 10), 0.05, 0.05, 2.4);
    },
    // A gust through the blossom: the breeze swells and settles.
    gust(v = 1) {
      if (!ready() || !breezeGain) return;
      const t = ctx.currentTime, a = Math.min(1, Math.max(0, v));
      breezeGain.gain.setTargetAtTime(0.018 + 0.045 * a, t, 0.35);
      breezeGain.gain.setTargetAtTime(0.018, t + 1.2, 0.9);
      whoosh(0, 2.2, 380, 820, 0.018 * a, -0.4, 0.4);
    },
    // The boat: two slow oar strokes through the water.
    boatGlide() {
      if (!ready()) return;
      burst(0, 0.9, 'lowpass', 700, 0.6, 0.03, 0.25, -0.2);
      burst(1.1, 0.9, 'lowpass', 650, 0.6, 0.026, 0.25, 0.2);
    },
    // Stepping into / out of the boat: a hollow wooden knock and a small slosh.
    board(out = false) {
      if (!ready()) return;
      blip(0, out ? 240 : 200, out ? 200 : 150, 0.18, 0.06, 'triangle');
      blip(0.09, 170, 130, 0.16, 0.035, 'triangle');
      burst(0.05, 0.6, 'lowpass', 800, 0.6, 0.025, 0.05);
    },
    // The interface: a card opening (two soft notes up), a quiet tick for buttons.
    uiOpen() { if (ready()) { pluck(noteFreq(4), 0, 0.04, 1.6); pluck(noteFreq(7), 0.09, 0.035, 1.8); } },
    uiTap() { if (ready()) blip(0, 1900, 1700, 0.045, 0.012); },
    // NAJMA draws itself: five quiet notes, one per letter.
    najma() { if (ready()) [0, 2, 4, 3, 5].forEach((k, i) => pluck(noteFreq(k + 5) , i * 0.3, 0.045, 3)); },
    // The boat reaches a stop: a low wooden bell.
    arrive() { if (ready()) pluck(ROOT / 2, 0, 0.07, 2.6); },

    dispose() {
      clearInterval(timer);
      if (sv) { try { sv.s.stop(); sv.tone.stop(); sv.vib.stop(); } catch { /* stopped */ } }
      for (const n of live) { try { n.stop(); } catch { /* already stopped */ } }
      ctx?.close();
    },
  };
}
