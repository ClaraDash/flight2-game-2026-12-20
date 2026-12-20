// Synthesized WebAudio: engine, wind over the cable, the release clunk,
// anchor chime, touchdown thud and warning beeps. No audio files.

export class FlightSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.lastBeep = 0;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 82;
    const engineSub = ctx.createOscillator();
    engineSub.type = 'triangle';
    engineSub.frequency.value = 41;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 520;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    engineSub.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    engineSub.start();
    this.engineSub = engineSub;

    // Wind: looped filtered noise, gain follows airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }

  updateFlight(state, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const engineLevel = flying ? 0.028 + state.throttle * 0.075 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.12);
    this.engineOsc.frequency.setTargetAtTime(64 + state.throttle * 88 + state.speed * 0.35, t, 0.1);
    this.engineSub.frequency.setTargetAtTime(32 + state.throttle * 44, t, 0.1);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, state.speed * 0.0026) : 0, t, 0.2);
    if (flying && state.warning.startsWith('STALL') && t - this.lastBeep > 0.55) {
      this.lastBeep = t;
      this.tone(880, 0.14, 0.05, 'square');
    }
    if (flying && state.phase === 'tow' && state.alignment >= 80 && t - this.lastBeep > 1.1) {
      this.lastBeep = t;
      this.tone(1320, 0.09, 0.035, 'sine');
    }
  }

  tone(freq, dur, vol, type = 'sine', when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  releaseClunk() {
    this.tone(140, 0.28, 0.16, 'triangle', 0, 52);
    this.tone(1180, 0.12, 0.05, 'sine', 0.05);
    this.tone(1560, 0.18, 0.045, 'sine', 0.16);
  }

  retowClick() {
    this.tone(520, 0.1, 0.07, 'square');
    this.tone(780, 0.14, 0.06, 'square', 0.09);
  }

  touchdownThud(hard) {
    this.tone(hard ? 70 : 95, 0.4, hard ? 0.22 : 0.13, 'sine', 0, 38);
    this.tone(240, 0.16, 0.05, 'triangle', 0.02, 120);
  }

  crashNoise() {
    this.tone(60, 0.9, 0.24, 'sawtooth', 0, 28);
    this.tone(190, 0.5, 0.1, 'square', 0.03, 45);
  }

  winArpeggio() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 0.07, 'triangle', i * 0.13));
  }

  uiClick() {
    this.tone(740, 0.07, 0.04, 'sine');
  }
}
