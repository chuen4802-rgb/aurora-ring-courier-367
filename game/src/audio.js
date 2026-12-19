// Synthesised sound: a throaty prop engine that follows the throttle, wind
// rush that grows with airspeed, and little musical cues for rings, warnings
// and touchdowns. No audio files — everything is oscillators and filtered noise.
export class FlightAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engineNodes = null;
  }

  // Browsers require a user gesture before audio; called on first click/key.
  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch tied to RPM.
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 58;
    const oscB = ctx.createOscillator(); oscB.type = 'square'; oscB.frequency.value = 29;
    const oscBGain = ctx.createGain(); oscBGain.gain.value = 0.55;
    oscA.connect(engineFilter);
    oscB.connect(oscBGain); oscBGain.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(this.master);
    oscA.start(); oscB.start();

    // Wind: looped noise through a band-pass whose centre climbs with speed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer; windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 480; windFilter.Q.value = 0.7;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    windSource.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
    windSource.start();

    this.engineNodes = { oscA, oscB, engineGain, engineFilter, windFilter, windGain };
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  // Called every frame with the flight state.
  update(state, flying) {
    if (!this.context || !this.engineNodes) return;
    const t = this.context.currentTime;
    const nodes = this.engineNodes;
    const rpm = flying ? 0.16 + state.throttle * 0.84 : 0;
    const baseFrequency = 52 + rpm * 118;
    nodes.oscA.frequency.setTargetAtTime(baseFrequency, t, 0.08);
    nodes.oscB.frequency.setTargetAtTime(baseFrequency * 0.5 + 1.5, t, 0.08);
    nodes.engineFilter.frequency.setTargetAtTime(340 + rpm * 980, t, 0.1);
    nodes.engineGain.gain.setTargetAtTime(flying ? 0.05 + state.throttle * 0.11 : 0, t, 0.12);
    const windAmount = flying ? Math.min(0.20, Math.max(0, (state.speed - 18)) * 0.0028) : 0;
    nodes.windGain.gain.setTargetAtTime(windAmount, t, 0.15);
    nodes.windFilter.frequency.setTargetAtTime(380 + state.speed * 11, t, 0.15);
  }

  tone(frequency, { type = 'sine', duration = 0.22, gain = 0.16, delay = 0, slideTo = null } = {}) {
    if (!this.context) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    osc.connect(envelope); envelope.connect(this.master);
    osc.start(start); osc.stop(start + duration + 0.05);
  }

  ringChime(combo = 0) {
    const base = 740 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, { type: 'triangle', duration: 0.34, gain: 0.20 });
    this.tone(base * 1.5, { type: 'sine', duration: 0.42, gain: 0.14, delay: 0.07 });
  }

  warningBeep() { this.tone(1180, { type: 'square', duration: 0.11, gain: 0.045 }); }
  gearClunk() { this.tone(120, { type: 'triangle', duration: 0.18, gain: 0.22, slideTo: 64 }); }
  cargoRelease() { this.tone(520, { type: 'sine', duration: 0.5, gain: 0.12, slideTo: 190 }); }
  touchdownThump(hard = false) {
    this.tone(hard ? 70 : 92, { type: 'sine', duration: 0.34, gain: hard ? 0.4 : 0.24, slideTo: 44 });
  }
  crashBoom() {
    this.tone(58, { type: 'sawtooth', duration: 0.9, gain: 0.42, slideTo: 28 });
    this.tone(190, { type: 'square', duration: 0.4, gain: 0.16, slideTo: 52 });
  }
  missionFanfare() {
    [523, 659, 784, 1046].forEach((note, i) =>
      this.tone(note, { type: 'triangle', duration: 0.5, gain: 0.17, delay: i * 0.13 }));
  }
  menuArpeggio() {
    [392, 494, 587, 784].forEach((note, i) =>
      this.tone(note, { type: 'sine', duration: 0.7, gain: 0.07, delay: i * 0.16 }));
  }
}
