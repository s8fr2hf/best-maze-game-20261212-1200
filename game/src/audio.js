// Every sound is synthesised with WebAudio — no audio files. A soft pad
// drones under the descent, footsteps tick, embers chime up a pentatonic
// ladder the faster you gather them, and the sun key and the exit get
// little fanfares. The context is created on the first user gesture.

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let emberStreak = 0;
  let lastEmberAt = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startPad();
    return true;
  }

  function tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.15, gain = 0.1, freq = 800, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter).connect(env).connect(master);
    source.start(t0);
  }

  /** Two detuned triangles through a slow filter: cave air, not music. */
  function startPad() {
    const padGain = ctx.createGain();
    padGain.gain.value = 0.028;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(filter.frequency);
    for (const freq of [110, 164.81, 220.5]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    filter.connect(padGain).connect(master);
    lfo.start();
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    step() {
      noise({ dur: 0.05, gain: 0.035, freq: 500 });
    },
    bump() {
      tone(90, { type: 'sine', dur: 0.09, gain: 0.1, slide: -30 });
    },
    ember() {
      const now = performance.now();
      emberStreak = now - lastEmberAt < 1600 ? Math.min(emberStreak + 1, PENTATONIC.length - 1) : 0;
      lastEmberAt = now;
      tone(PENTATONIC[emberStreak], { type: 'sine', dur: 0.32, gain: 0.13 });
      tone(PENTATONIC[emberStreak] * 2, { type: 'sine', dur: 0.18, gain: 0.04 });
    },
    bronzeKey() {
      tone(880, { type: 'triangle', dur: 0.14, gain: 0.14 });
      tone(1318.51, { type: 'triangle', dur: 0.22, gain: 0.12, delay: 0.08 });
    },
    sunKey() {
      [659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        tone(f, { type: 'triangle', dur: 0.34, gain: 0.15, delay: i * 0.09 });
      });
    },
    door() {
      noise({ dur: 0.55, gain: 0.14, freq: 300 });
      tone(65, { type: 'sawtooth', dur: 0.5, gain: 0.05, slide: 25 });
      tone(392, { type: 'triangle', dur: 0.25, gain: 0.1, delay: 0.42 });
    },
    locked() {
      tone(140, { type: 'square', dur: 0.1, gain: 0.06 });
      tone(110, { type: 'square', dur: 0.14, gain: 0.06, delay: 0.11 });
    },
    hurt() {
      tone(220, { type: 'sawtooth', dur: 0.28, gain: 0.14, slide: -140 });
      noise({ dur: 0.2, gain: 0.1, freq: 1200 });
    },
    sentinelNear() {
      tone(1174.66, { type: 'sine', dur: 0.4, gain: 0.035, slide: -300 });
    },
    levelClear() {
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => {
        tone(f, { type: 'triangle', dur: 0.4, gain: 0.15, delay: i * 0.13 });
      });
    },
    gameOver() {
      [392, 329.63, 261.63, 196].forEach((f, i) => {
        tone(f, { type: 'triangle', dur: 0.55, gain: 0.14, delay: i * 0.22 });
      });
    },
  };
}
