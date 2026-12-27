// The garden's sound, all synthesised with Web Audio (no files to download).
// Muted by default; nothing is created until the visitor turns sound on, so the
// AudioContext is born inside a tap / click (iOS unlock, no autoplay). The on/off
// choice lives in memory for this visit only. The garden is complete without it.
//   ambience  crickets (two, panned), a soft night breeze with slow gusts, water
//             lapping at the shore (livelier while the star / boat moves: setMotion),
//             now and then a distant frog; under it all a very quiet pad
//   events    chime(i) one kalimba-like note per lantern (major pentatonic),
//             arpeggio() the finale, bloom() the lotus opening, meteor() + impact()
//             the falling star, najma() the constellation drawing itself,
//             arrive() the boat reaching a stop

// C major pentatonic, two octaves from C5.
const ROOT = 523.25;
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
function noteFreq(i) {
  return ROOT * STEPS[i % STEPS.length] * 2 ** Math.floor(i / STEPS.length);
}

export function createChimes() {
  let ctx = null, master = null, fxBus = null, ambBus = null, noise = null;
  let enabled = false;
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

  // --- events ---
  function pluck(freq, when = 0, level = 0.16, decay = 2.2) {
    if (!enabled || !ctx) return;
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

  return {
    get enabled() { return enabled; },

    // Call from a click / tap handler only.
    async setEnabled(on) {
      if (on && !ctx && !init()) return false;
      enabled = on;
      if (!ctx) return enabled;
      if (on) {
        await ctx.resume();
        if (!started) { started = true; startAmbience(); }
      } else {
        await ctx.suspend();
      }
      return enabled;
    },

    // 0..1: how fast the star / boat is moving (livelier water).
    setMotion(v) { motion = v; },

    chime(i) { pluck(noteFreq(i)); },
    arpeggio() { for (let k = 0; k < 8; k++) pluck(noteFreq(k + 2), k * 0.14, 0.12); },

    // The lotus opens: a soft shimmer rising.
    bloom() {
      if (!enabled) return;
      whoosh(0, 1.6, 600, 2400, 0.025);
      [0, 2, 4, 7].forEach((k, i) => pluck(noteFreq(k + 3), 0.25 + i * 0.22, 0.05, 2.8));
    },
    // The celestial signal (opening): a faint high shimmer drifting left to right,
    // then three small bell notes as it scatters over NAJMA.
    signal() {
      if (!enabled) return;
      whoosh(0, 1.9, 1600, 4800, 0.016, 0.6, -0.5);
      [7, 9, 11].forEach((k, i) => pluck(noteFreq(k + 4), 1.7 + i * 0.16, 0.035, 3.2));
    },
    // The meteor crosses the sky (right to left, as on screen).
    meteor() { if (enabled) whoosh(0, 1.5, 3200, 500, 0.045, 0.7, -0.4); },
    // The opening's meteor streaks left to right above the garden and burns out
    // over NAJMA: a falling rush, then three high bell notes as its dust settles.
    meteorPass() {
      if (!enabled) return;
      whoosh(0, 1.7, 3600, 700, 0.04, -0.6, 0.5);
      [7, 9, 11].forEach((k, i) => pluck(noteFreq(k + 4), 1.65 + i * 0.16, 0.04, 3.2));
    },
    // It meets the far lake: a low soft thump, a splash, a bell.
    impact() {
      if (!enabled) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.9);
      o.connect(g).connect(fxBus); o.start(t); o.stop(t + 1);
      whoosh(0.02, 0.9, 2600, 900, 0.05, -0.3, -0.3);
      pluck(noteFreq(7), 0.12, 0.07, 3.2);
    },
    // NAJMA draws itself: five quiet notes, one per letter.
    najma() { if (enabled) [0, 2, 4, 3, 5].forEach((k, i) => pluck(noteFreq(k + 5) , i * 0.3, 0.045, 3)); },
    // The boat reaches a stop: a low wooden bell.
    arrive() { if (enabled) pluck(ROOT / 2, 0, 0.07, 2.6); },

    dispose() {
      clearInterval(timer);
      for (const n of live) { try { n.stop(); } catch { /* already stopped */ } }
      ctx?.close();
    },
  };
}
