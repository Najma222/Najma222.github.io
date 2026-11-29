// Web Audio only (no files). Muted by default; nothing is created until the
// user turns sound on, so the AudioContext is born inside a tap/click (iOS
// unlock). The on/off choice lives in memory for this visit only.
//  - chime(i): one soft kalimba-like note per lantern, major pentatonic
//  - a very quiet ambient pad while sound is on
//  - arpeggio(): a rising run for the finale

// C major pentatonic, two octaves from C5.
const ROOT = 523.25;
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
function noteFreq(i) {
  return ROOT * STEPS[i % STEPS.length] * 2 ** Math.floor(i / STEPS.length);
}

export function createChimes() {
  let ctx = null;
  let master = null;
  let pad = null;
  let enabled = false;

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    // Gentle echo for a "garden at night" space.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    master.connect(ctx.destination);
    master.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(ctx.destination);
    return true;
  }

  function startPad() {
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.linearRampToValueAtTime(0.022, ctx.currentTime + 3);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const oscs = [130.81, 196.0, 261.63 * 1.003].map((f, k) => {
      const o = ctx.createOscillator();
      o.type = k === 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
      return o;
    });
    // Slow swell.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.008;
    lfo.connect(lfoGain).connect(out.gain);
    lfo.start();
    lp.connect(out).connect(ctx.destination);
    pad = { out, stop() { for (const o of [...oscs, lfo]) o.stop(); out.disconnect(); } };
  }

  function pluck(freq, when = 0, level = 0.16) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime + when;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0008, t + 2.2);
    // Fundamental + an inharmonic partial: kalimba-ish.
    for (const [mult, amp, type] of [[1, 1, 'sine'], [2.76, 0.22, 'sine'], [5.4, 0.06, 'triangle']]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(env);
      o.start(t);
      o.stop(t + 2.3);
    }
    env.connect(master);
  }

  return {
    get enabled() { return enabled; },

    // Call from a click/tap handler only.
    async setEnabled(on) {
      if (on && !ctx && !init()) return false;
      enabled = on;
      if (!ctx) return enabled;
      if (on) {
        await ctx.resume();
        if (!pad) startPad();
      } else {
        await ctx.suspend();
      }
      return enabled;
    },

    chime(i) { pluck(noteFreq(i)); },

    arpeggio() {
      for (let k = 0; k < 8; k++) pluck(noteFreq(k + 2), k * 0.14, 0.12);
    },

    dispose() {
      pad?.stop();
      ctx?.close();
    },
  };
}
