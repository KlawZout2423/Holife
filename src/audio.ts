/**
 * Procedural Web Audio Engine for Ho Life.
 * Synthesizes dynamic footsteps and ambient atmosphere without any audio downloads.
 */

export type Surface = 'concrete' | 'grass' | 'asphalt';

/** Which horn: a keke's buzzy disc horn, a car's two-tone electric horns, the coach's air horn. */
export type HornKind = 'keke' | 'car' | 'bus';

/**
 * [guess] The horns, by ear: a Bajaj's single 12 V disc horn is a nasal, buzzy beep near 470 Hz; a car's pair of
 * electric horns sounds two notes about a major third apart (415 and 520 Hz); a coach's air horn is low and brassy.
 */
const HORNS: Record<HornKind, { notes: readonly number[]; wave: OscillatorType; cut: number; attack: number; level: number }> = {
  keke: { notes: [470], wave: 'square', cut: 2400, attack: 0.006, level: 0.2 },
  car: { notes: [415, 520], wave: 'sawtooth', cut: 2600, attack: 0.01, level: 0.22 },
  bus: { notes: [233, 294, 349], wave: 'sawtooth', cut: 1500, attack: 0.05, level: 0.26 },
};

export interface SoundEngine {
  /** Trigger a footstep sound based on movement speed and surface. */
  footstep(surface?: Surface, speed?: number): void;
  /**
   * The engine of the keke being driven, every frame: its revs (rpm; 0 when it's off) and how hard it's working (0..1).
   */
  engine(rpm: number, load: number): void;
  /** Something hit (a keke into a wall), 0..1 hard. */
  thud(strength: number): void;
  /**
   * A held horn, every frame while it may sound: `id` names whose it is (the player's, a remote player's), `level`
   * 0..1 (0 lets go; after a moment of silence its voice is freed).
   */
  horn(id: string, kind: HornKind, level: number): void;
  /** A short toot that ends by itself (an AI driver), `volume` 0..1 (how near it is). */
  honk(kind: HornKind, volume: number, seconds: number): void;
  /** Set master volume [0..1]. */
  setVolume(vol: number): void;
  destroy(): void;
}

export function createSoundEngine(): SoundEngine {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return { footstep: () => {}, engine: () => {}, thud: () => {}, horn: () => {}, honk: () => {}, setVolume: () => {}, destroy: () => {} };
  }

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let unlocked = false;

  function initContext() {
    if (ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.35, ctx.currentTime);
      masterGain.connect(ctx.destination);
    } catch {
      // Audio not supported
    }
  }

  function unlock() {
    if (unlocked) return;
    initContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => {
        unlocked = true;
      }).catch(() => {});
    } else if (ctx) {
      unlocked = true;
    }
  }

  // Unlock on a user gesture. Not `once`: if the first resume() is refused, the next gesture tries again.
  const gestures = ['click', 'keydown', 'touchstart'] as const;
  function onGesture() {
    unlock();
    if (unlocked) for (const g of gestures) window.removeEventListener(g, onGesture);
  }
  for (const g of gestures) window.addEventListener(g, onGesture);

  /**
   * The keke's engine: a 236 cc single-cylinder four-stroke fires once every two turns of the crank, so what you hear
   * is a train of exhaust pops at rpm / 120 a second (11 a second at idle, 46 at the top of a gear): the putt-putt.
   * One pop is made once (a thump through the exhaust pipe, a rattle of the tappets, a hiss) and looped, its playback
   * rate following the revs; a low-pass filter opens up and the level rises as the throttle does.
   */
  let engineNodes: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  const ENGINE_REF = 3000; // rpm the pop is recorded at: one pop every 40 ms

  function makeEngine(c: AudioContext, out: AudioNode) {
    const rate = c.sampleRate;
    const n = Math.floor(rate * (120 / ENGINE_REF));
    const buf = c.createBuffer(1, n, rate);
    const d = buf.getChannelData(0);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const pop = Math.exp(-t / 0.009) * (Math.sin(2 * Math.PI * 85 * t) + 0.55 * Math.sin(2 * Math.PI * 170 * t + 0.6));
      const tick = Math.exp(-Math.max(0, t - 0.018) / 0.0015) * (t > 0.018 ? 1 : 0) * 0.22 * Math.sin(2 * Math.PI * 2300 * t);
      const hiss = Math.exp(-t / 0.004) * 0.35 * rnd();
      d[i] = 0.8 * pop + tick + hiss;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start();
    return { src, filter, gain };
  }

  /** One horn's voice: its oscillators through a low-pass filter into a gain (0 while silent). */
  function makeHorn(c: AudioContext, out: AudioNode, kind: HornKind) {
    const h = HORNS[kind];
    const gain = c.createGain();
    gain.gain.value = 0;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = h.cut;
    filter.Q.value = 1.2;
    const oscs = h.notes.map((f, i) => {
      const o = c.createOscillator();
      o.type = h.wave;
      o.frequency.value = f;
      o.detune.value = i % 2 ? 7 : -5; // two horns are never quite in tune
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(gain);
    gain.connect(out);
    const stop = (at = 0) => {
      for (const o of oscs) o.stop(at);
    };
    return { gain, stop, quiet: 0 };
  }
  const horns = new Map<string, ReturnType<typeof makeHorn>>();

  let lastStepTime = 0;
  /** 50 ms of white noise, made once and replayed for every step (a new buffer per step was garbage at 3 steps/s). */
  let noise: AudioBuffer | null = null;

  return {
    setVolume(vol: number) {
      if (masterGain && ctx) {
        masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, vol)), ctx.currentTime);
      }
    },
    destroy() {
      for (const g of gestures) window.removeEventListener(g, onGesture);
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
    engine(rpm: number, load: number) {
      if (!ctx || !masterGain || !unlocked) return;
      if (!engineNodes) {
        if (rpm <= 0) return;
        engineNodes = makeEngine(ctx, masterGain);
      }
      const t = ctx.currentTime;
      const on = Math.min(1, rpm / 600); // dies away as the revs run down
      engineNodes.src.playbackRate.setTargetAtTime(Math.max(0.05, rpm / ENGINE_REF), t, 0.04);
      engineNodes.filter.frequency.setTargetAtTime(500 + rpm * 0.25 + 2200 * load, t, 0.05);
      engineNodes.gain.gain.setTargetAtTime(on * (0.32 + 0.45 * load), t, 0.06);
    },
    horn(id: string, kind: HornKind, level: number) {
      if (!ctx || !masterGain || !unlocked) return;
      let v = horns.get(id);
      if (!v) {
        if (level <= 0) return;
        v = makeHorn(ctx, masterGain, kind);
        horns.set(id, v);
      }
      const on = Math.max(0, Math.min(1, level));
      v.gain.gain.setTargetAtTime(on * HORNS[kind].level, ctx.currentTime, on > 0 ? HORNS[kind].attack : 0.03);
      v.quiet = on > 0 ? 0 : v.quiet + 1;
      if (v.quiet > 30) {
        // half a second of silence: free its voice
        v.stop();
        horns.delete(id);
      }
    },
    honk(kind: HornKind, volume: number, seconds: number) {
      if (!ctx || !masterGain || !unlocked || volume <= 0.01) return;
      const t = ctx.currentTime;
      const v = makeHorn(ctx, masterGain, kind);
      const top = Math.min(1, volume) * HORNS[kind].level;
      v.gain.gain.setValueAtTime(0, t);
      v.gain.gain.linearRampToValueAtTime(top, t + HORNS[kind].attack * 2);
      v.gain.gain.setValueAtTime(top, t + seconds);
      v.gain.gain.linearRampToValueAtTime(0, t + seconds + 0.06);
      v.stop(t + seconds + 0.1);
    },
    thud(strength: number) {
      if (!ctx || !masterGain || !unlocked || strength <= 0) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(95, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.18);
      g.gain.setValueAtTime(Math.min(1, strength) * 0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    },
    footstep(surface: Surface = 'concrete', speed = 2.5) {
      if (!ctx || !masterGain || !unlocked) return;

      const now = performance.now();
      // Minimum interval between footsteps (prevents audio clipping on high frame rates)
      if (now - lastStepTime < 180) return;
      lastStepTime = now;

      const t = ctx.currentTime;

      // 1. Synthesize heel impact click (short low-pass white noise burst)
      if (!noise) {
        const bufferSize = Math.floor(ctx.sampleRate * 0.05); // 50ms buffer
        noise = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noise.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noise;
      // A slightly different pitch each step, so the one buffer doesn't sound like a loop.
      whiteNoise.playbackRate.value = 0.85 + Math.random() * 0.3;

      const filter = ctx.createBiquadFilter();
      if (surface === 'grass') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1200, t);
        filter.Q.setValueAtTime(1.5, t);
      } else {
        // Concrete / asphalt
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(750, t);
        filter.Q.setValueAtTime(0.8, t);
      }

      // Envelope
      const gain = ctx.createGain();
      const intensity = Math.min(1.2, 0.4 + (speed / 6.0) * 0.8);
      gain.gain.setValueAtTime(intensity * 0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      whiteNoise.start(t);
      whiteNoise.stop(t + 0.05);

      // 2. Add subtle bass body thud for shoe contact
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.04);

      oscGain.gain.setValueAtTime(intensity * 0.35, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(t);
      osc.stop(t + 0.045);
    },
  };
}
