// Procedural Web Audio ambient bed and subtle reaction sounds (zero external assets).
// Stays silent until toggled on from a user gesture so browser autoplay rules are respected.

function createNoiseBuffer(ctx, seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    // Soft brown-pink blend for warm rain/room tone instead of harsh white hiss.
    last = (last + 0.04 * white) / 1.04;
    data[i] = Math.max(-1, Math.min(1, last * 3.2));
  }
  return buf;
}

export function makeAudio() {
  let ctx = null;
  let master = null;
  let rainGain = null;
  let nightGain = null;
  let enabled = false;
  let toggling = false;
  let lastRain = 0;
  let lastNight = false;

  const ensure = () => {
    if (ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const noiseBuf = createNoiseBuffer(ctx, 2.5);

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.55;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(rainGain).connect(master);
    rainSrc.start();

    const nightSrc = ctx.createBufferSource();
    nightSrc.buffer = noiseBuf;
    nightSrc.loop = true;
    const nightFilter = ctx.createBiquadFilter();
    nightFilter.type = 'lowpass';
    nightFilter.frequency.value = 260;
    nightGain = ctx.createGain();
    nightGain.gain.value = 0;
    nightSrc.connect(nightFilter).connect(nightGain).connect(master);
    nightSrc.start();
    return true;
  };

  const applyEnv = () => {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(enabled ? 0.24 : 0, now, 0.18);
    rainGain?.gain.setTargetAtTime(Math.min(1, lastRain) * 0.42, now, 0.35);
    nightGain?.gain.setTargetAtTime(lastNight ? 0.10 : 0.03, now, 0.4);
  };

  const tone = (freq0, freq1, dur, vol, type = 'sine', delay = 0) => {
    if (!enabled || !ctx || !master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq0, t0);
    if (freq1 !== freq0) osc.frequency.exponentialRampToValueAtTime(freq1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  return {
    get enabled() { return enabled; },
    async toggle() {
      if (toggling) return enabled;
      toggling = true;
      try {
        if (!ensure()) return false;
        if (ctx.state === 'suspended') await ctx.resume();
        enabled = !enabled;
        applyEnv();
        if (enabled) tone(523.25, 659.25, 0.16, 0.12);
        return enabled;
      } catch {
        return enabled;
      } finally {
        toggling = false;
      }
    },
    setAmbient({ rain = 0, night = false }) {
      const r = Math.round(Math.min(1, Math.max(0, rain)) * 100) / 100;
      const n = Boolean(night);
      if (r === lastRain && n === lastNight) return;
      lastRain = r;
      lastNight = n;
      if (enabled) applyEnv();
    },
    playTap() { tone(392, 310, 0.09, 0.10, 'triangle'); },
    playPet() {
      tone(587.33, 587.33, 0.12, 0.09, 'sine', 0);
      tone(880.0, 880.0, 0.22, 0.08, 'sine', 0.08);
    },
    playClock() { tone(784, 784, 0.14, 0.09, 'sine'); },
  };
}
