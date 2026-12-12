// Synthesised sound for Lantern of the Sunken Vault.
//
// No audio files: every sound is a few WebAudio oscillators and filtered
// noise, created on the first user gesture (browsers refuse earlier). The
// palette is small and warm — stone footsteps, a glassy shard chime, the
// gate's low hum when it unseals, a wisp's cold sigh when it catches you,
// and a short fanfare for the escape. M toggles mute; the choice is kept
// in memory only, so the game writes nothing to disk.

export class VaultAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.stepFlip = false;
  }

  /** Create the context on a user gesture; safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** One enveloped oscillator note. */
  tone(freq, { type = 'sine', at = 0, length = 0.2, gain = 0.2, slideTo = null } = {}) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  /** A short burst of filtered noise: stone, water, breath. */
  noise({ at = 0, length = 0.12, gain = 0.12, from = 900, to = 300 } = {}) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + at;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * length));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), start + length);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(env).connect(this.master);
    source.start(start);
  }

  /** Alternating soft footfalls on wet stone. */
  footstep() {
    this.stepFlip = !this.stepFlip;
    this.noise({ length: 0.09, gain: 0.07, from: this.stepFlip ? 620 : 520, to: 180 });
  }

  /** Bumping into a wall: a dull knock, throttled by the caller. */
  bump() {
    this.tone(92, { type: 'triangle', length: 0.1, gain: 0.1, slideTo: 64 });
    this.noise({ length: 0.06, gain: 0.05, from: 420, to: 140 });
  }

  /** Collecting a sun-shard: a rising glass chime, brighter per shard. */
  shard(index) {
    const base = 660 * Math.pow(2, index / 6);
    this.tone(base, { type: 'sine', length: 0.5, gain: 0.16 });
    this.tone(base * 1.5, { type: 'sine', at: 0.07, length: 0.55, gain: 0.12 });
    this.tone(base * 2, { type: 'triangle', at: 0.14, length: 0.6, gain: 0.07 });
  }

  /** The last shard lands and the gate unseals: a deep hum opening up. */
  gateUnsealed() {
    this.tone(98, { type: 'sine', length: 1.4, gain: 0.22, slideTo: 147 });
    this.tone(196, { type: 'triangle', at: 0.15, length: 1.2, gain: 0.12, slideTo: 294 });
    this.tone(587, { type: 'sine', at: 0.45, length: 0.9, gain: 0.08 });
    this.noise({ at: 0.1, length: 0.8, gain: 0.05, from: 300, to: 1400 });
  }

  /** A wisp catches you: a cold descending sigh. */
  caught() {
    this.tone(880, { type: 'sine', length: 0.55, gain: 0.14, slideTo: 220 });
    this.noise({ length: 0.5, gain: 0.1, from: 2400, to: 400 });
  }

  /** Level complete: three warm notes. */
  levelClear() {
    [523, 659, 784].forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', at: i * 0.13, length: 0.55, gain: 0.15 }),
    );
  }

  /** The whole vault escaped: a small fanfare with a held top note. */
  victory() {
    [392, 523, 659, 784, 1047].forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', at: i * 0.16, length: i === 4 ? 1.2 : 0.5, gain: 0.16 }),
    );
    this.tone(262, { type: 'sine', length: 1.6, gain: 0.1 });
    this.tone(1319, { type: 'sine', at: 0.8, length: 0.9, gain: 0.06 });
  }

  /** UI confirm / start. */
  confirm() {
    this.tone(440, { type: 'triangle', length: 0.16, gain: 0.1 });
    this.tone(660, { type: 'triangle', at: 0.08, length: 0.22, gain: 0.1 });
  }
}
