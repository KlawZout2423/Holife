/**
 * Procedural Web Audio Engine for Ho Life.
 * Synthesizes dynamic footsteps and ambient atmosphere without any audio downloads.
 */

export type Surface = 'concrete' | 'grass' | 'asphalt' | 'earth';

const SURFACE_STEP: Record<Surface, { type: BiquadFilterType; freq: number; q: number; bodyStart: number; bodyEnd: number; bodyLevel: number }> = {
  concrete: { type: 'lowpass', freq: 850, q: 0.8, bodyStart: 125, bodyEnd: 45, bodyLevel: 0.35 },
  asphalt: { type: 'lowpass', freq: 600, q: 0.7, bodyStart: 105, bodyEnd: 42, bodyLevel: 0.32 },
  earth: { type: 'bandpass', freq: 1600, q: 1.1, bodyStart: 95, bodyEnd: 40, bodyLevel: 0.25 },
  grass: { type: 'bandpass', freq: 1200, q: 1.5, bodyStart: 85, bodyEnd: 38, bodyLevel: 0.18 },
};

/** Seconds of silence before an unused engine voice is stopped and released. */
const ENGINE_IDLE_FREE_S = 5;

/** Which horn: a keke's buzzy disc horn, a car's two-tone electric horns, the coach's air horn. */
export type HornKind = 'keke' | 'car' | 'bus';

/** Which vehicle engine voice to synthesize. */
export type VehicleKind = 'keke' | 'car' | 'bus' | 'bike';

/** Ambience beds from the downloaded nature/town recordings (level 0..1). */
export type AmbienceKind = 'birds' | 'wind' | 'crickets' | 'chatter';

/** Short UI confirmations: the interaction accept click and the important-notice chime. */
export type UiSoundKind = 'accept' | 'notify';

/**
 * Optional decoded-sample layer. Every entry is a relative app-base path copied byte-for-byte from the 28 November
 * game downloads or the 29 November UI downloads. The procedural engine below is the fallback: none of these files
 * is needed for audio to work.
 */
const SAMPLE_URLS = {
  bike: 'audio/bike-exhaust.mp3',
  bus: 'audio/bus-engine-idle.mp3',
  keke: 'audio/auto-engine.mp3',
  car: 'audio/car-driving.mp3',
  carAccel: 'audio/car-acceleration.mp3',
  carAway: 'audio/car-driving-away.mp3',
  door: 'audio/car-door.mp3',
  crash: 'audio/car-crash.mp3',
  brake: 'audio/car-brake.mp3',
  birds: 'audio/jungle-birds.mp3',
  wind: 'audio/wind-trees.mp3',
  crickets: 'audio/night-crickets.mp3',
  chatter: 'audio/cinema-chatter.mp3',
  accept: 'audio/camera-accept.mp3',
  notify: 'audio/notification-chime.mp3',
} as const;

/** UI clips are fetched on their first use, not with the engine/door/ambience startup bundle. */
const UI_SOUND_KEYS = new Set<UiSoundKind>(['accept', 'notify']);

/** At most this many short sample events may be in flight; further ones are dropped, as on a low-end phone. */
const MAX_ONESHOTS = 4;
const ONESHOT_WINDOW_MS = 4000;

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
   * The engine of the nearest/driven vehicle, every frame: its revs (rpm; 0 when off), load (0..1),
   * vehicle type ('keke' | 'car' | 'bus' | 'bike'), and optional distance attenuation (0..1).
   */
  engine(rpm: number, load: number, kind?: VehicleKind, distanceGain?: number): void;
  /** Something hit (a keke/car into a wall), 0..1 hard. */
  thud(strength: number): void;
  /** Vehicle door opening or latching shut (`bus` uses pneumatic air-door hiss + heavy seal). */
  door(event: 'open' | 'close', bus?: boolean, distanceGain?: number): void;
  /** Braking / tyre scrub / handbrake squeal every frame while driving (`braking`, `speed` m/s, `slip` 0..1+). */
  brake(braking: boolean, speed: number, kind?: VehicleKind, slip?: number): void;
  /**
   * A held horn, every frame while it may sound: `id` names whose it is (the player's, a remote player's), `level`
   * 0..1 (0 lets go; after a moment of silence its voice is freed).
   */
  horn(id: string, kind: HornKind, level: number): void;
  /** A short toot that ends by itself (an AI driver), `volume` 0..1 (how near it is). */
  honk(kind: HornKind, volume: number, seconds: number): void;
  /** Optional downloaded ambience bed, level 0..1 (0 releases it); silent if the sample is missing. */
  ambience(kind: AmbienceKind, level: number): void;
  /** Short UI confirmation from the 29 November downloads, with a procedural fallback if the file is unavailable. */
  ui(kind: UiSoundKind, level?: number): void;
  /** Set master volume [0..1]. */
  setVolume(vol: number): void;
  destroy(): void;
}

export function createSoundEngine(): SoundEngine {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return { footstep: () => {}, engine: () => {}, thud: () => {}, door: () => {}, brake: () => {}, horn: () => {}, honk: () => {}, ambience: () => {}, ui: () => {}, setVolume: () => {}, destroy: () => {} };
  }

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let volume = 0.35;
  let unlocked = false;

  // ---- Optional downloaded-sample layer: lazy, cached, and never fatal ----
  const sampleCache = new Map<string, AudioBuffer>();
  const pendingSamples = new Set<string>();
  const ambienceLevel: Record<AmbienceKind, number> = { birds: 0, wind: 0, crickets: 0, chatter: 0 };
  /** Beds the game has actually asked for: the large recordings are fetched only when a place needs them. */
  const wantedAmbience = new Set<AmbienceKind>();
  const ambienceVoices = new Map<AmbienceKind, { src: AudioBufferSourceNode; gain: GainNode }>();
  const engineSampleVoices = new Map<VehicleKind, { src: AudioBufferSourceNode; gain: GainNode; quietSince: number | null }>();
  const oneShots: { src: AudioBufferSourceNode; gain: GainNode; at: number }[] = [];
  let brakeSampleVoice: { src: AudioBufferSourceNode; gain: GainNode; quietSince: number | null } | null = null;
  let samplesRequested = false;
  let carAccelArmed = false;
  let carEngineWasOn = false;

  function makeSampleVoice(buf: AudioBuffer): { src: AudioBufferSourceNode; gain: GainNode } | null {
    if (!ctx || !masterGain || !unlocked) return null;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(masterGain);
      src.start();
      return { src, gain };
    } catch {
      return null;
    }
  }

  function playOneShot(key: keyof typeof SAMPLE_URLS, level: number, rate = 1, offset = 0): boolean {
    const buf = sampleCache.get(key);
    if (!ctx || !masterGain || !unlocked || !buf || level <= 0.001) return false;
    const now = performance.now();
    for (let i = oneShots.length - 1; i >= 0; i--) {
      if (now - oneShots[i].at > ONESHOT_WINDOW_MS) oneShots.splice(i, 1);
    }
    if (oneShots.length >= MAX_ONESHOTS) return false;
    let entry: { src: AudioBufferSourceNode; gain: GainNode; at: number } | null = null;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = Math.min(1, level);
      src.connect(gain);
      gain.connect(masterGain);
      const captured = { src, gain, at: now };
      entry = captured;
      oneShots.push(captured);
      src.onended = () => {
        const i = oneShots.indexOf(captured);
        if (i >= 0) oneShots.splice(i, 1);
        try { src.disconnect(); gain.disconnect(); } catch {}
      };
      const t = ctx.currentTime;
      src.start(t, Math.max(0, Math.min(offset, buf.duration - 0.05)));
      src.stop(t + Math.min(buf.duration / Math.max(0.1, rate), 4));
      return true;
    } catch {
      if (entry) {
        const i = oneShots.indexOf(entry);
        if (i >= 0) oneShots.splice(i, 1);
        try { entry.src.disconnect(); entry.gain.disconnect(); } catch {}
      }
      return false;
    }
  }

  /** Promise-form decodeAudioData with the legacy callback form as a fallback. */
  function decodeSample(c: AudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ok = (buf: AudioBuffer) => { if (!settled) { settled = true; resolve(buf); } };
      const fail = (err?: unknown) => { if (!settled) { settled = true; reject(err); } };
      try {
        const p = c.decodeAudioData(bytes.slice(0), ok, fail);
        if (p && typeof p.then === 'function') p.then(ok, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  async function loadSample(key: keyof typeof SAMPLE_URLS): Promise<void> {
    if (sampleCache.has(key) || pendingSamples.has(key) || !ctx || typeof window.fetch !== 'function') return;
    pendingSamples.add(key);
    try {
      const res = await window.fetch(SAMPLE_URLS[key], { cache: 'force-cache' });
      if (!res || !res.ok) return;
      const bytes = await res.arrayBuffer();
      const buf = await decodeSample(ctx, bytes);
      sampleCache.set(key, buf);
      if (key in ambienceLevel) applyAmbience(key as AmbienceKind);
    } catch {
      // Missing, offline or undecodable sample: the procedural layer stays audible.
    } finally {
      pendingSamples.delete(key);
    }
  }

  async function loadSamples(): Promise<void> {
    for (const key of Object.keys(SAMPLE_URLS) as (keyof typeof SAMPLE_URLS)[]) {
      if (!ctx || !unlocked) return;
      // Engines and one-shots are always useful; an ambience bed is fetched only if a caller asked for it, and the
      // two UI clips only when toast.ts or an interaction actually plays one.
      if (key in ambienceLevel && !wantedAmbience.has(key as AmbienceKind)) continue;
      if (UI_SOUND_KEYS.has(key as UiSoundKind)) continue;
      await loadSample(key);
    }
  }

  function scheduleSampleLoad(): void {
    if (samplesRequested || !ctx || !unlocked) return;
    samplesRequested = true;
    // Never block the gesture handler (or module evaluation); failures are swallowed in loadSample.
    Promise.resolve().then(() => { void loadSamples(); }).catch(() => {});
  }

  function applyAmbience(kind: AmbienceKind): void {
    const level = ambienceLevel[kind];
    const buf = sampleCache.get(kind);
    if (!ctx || !masterGain || !unlocked || !buf) return;
    if (level > 0.001) {
      let v = ambienceVoices.get(kind);
      if (!v) {
        const made = makeSampleVoice(buf);
        if (!made) return;
        v = made;
        ambienceVoices.set(kind, v);
      }
      v.gain.gain.setTargetAtTime(level * 0.14, ctx.currentTime, 0.3);
    } else {
      const v = ambienceVoices.get(kind);
      if (v) v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    }
  }

  function engineSample(rpm: number, load: number, kind: VehicleKind, atten: number): void {
    const key: keyof typeof SAMPLE_URLS = kind === 'bike' ? 'bike' : kind === 'bus' ? 'bus' : kind === 'keke' ? 'keke' : 'car';
    const buf = sampleCache.get(key);
    if (!ctx || !masterGain || !unlocked || !buf) return;
    const t = ctx.currentTime;
    if (kind === 'car') {
      if (rpm > 0 && atten > 0.01) carEngineWasOn = true;
      else if (carEngineWasOn && rpm <= 0) {
        carEngineWasOn = false;
        playOneShot('carAway', 0.1 * atten, 1);
      }
    }
    let v = engineSampleVoices.get(kind);
    if (rpm > 0 && atten > 0.01) {
      if (!v) {
        const made = makeSampleVoice(buf);
        if (!made) return;
        v = { ...made, quietSince: null };
        engineSampleVoices.set(kind, v);
      }
      v.quietSince = null;
      const refRpm = kind === 'car' ? 2400 : kind === 'bus' ? 1600 : kind === 'bike' ? 3400 : 3000;
      const rev = Math.min(1, rpm / refRpm);
      v.src.playbackRate.setTargetAtTime(Math.max(0.05, rpm / refRpm), t, 0.04);
      v.gain.gain.setTargetAtTime(atten * (0.045 + 0.075 * rev + 0.05 * Math.min(1, Math.max(0, load))), t, 0.06);
      if (kind === 'car') {
        if (load > 0.55 && !carAccelArmed) {
          carAccelArmed = true;
          playOneShot('carAccel', 0.11 * atten, 0.9 + Math.random() * 0.2);
        } else if (load < 0.25) {
          carAccelArmed = false;
        }
      }
    } else if (v) {
      v.gain.gain.setTargetAtTime(0, t, 0.06);
      if (v.quietSince === null) v.quietSince = t;
      else if (t - v.quietSince >= ENGINE_IDLE_FREE_S) {
        try { v.src.stop(); } catch {}
        v.src.disconnect();
        v.gain.disconnect();
        engineSampleVoices.delete(kind);
      }
    }
  }

  function brakeSample(level: number): void {
    const buf = sampleCache.get('brake');
    if (!ctx || !masterGain || !unlocked || !buf) return;
    const t = ctx.currentTime;
    if (level > 0.001) {
      if (!brakeSampleVoice) {
        const made = makeSampleVoice(buf);
        if (!made) return;
        brakeSampleVoice = { ...made, quietSince: null };
      }
      brakeSampleVoice.quietSince = null;
      brakeSampleVoice.gain.gain.setTargetAtTime(Math.min(0.2, level), t, 0.05);
    } else if (brakeSampleVoice) {
      brakeSampleVoice.gain.gain.setTargetAtTime(0, t, 0.05);
      if (brakeSampleVoice.quietSince === null) brakeSampleVoice.quietSince = t;
      else if (t - brakeSampleVoice.quietSince >= ENGINE_IDLE_FREE_S) {
        try { brakeSampleVoice.src.stop(); } catch {}
        brakeSampleVoice.src.disconnect();
        brakeSampleVoice.gain.disconnect();
        brakeSampleVoice = null;
      }
    }
  }

  function initContext() {
    if (ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(volume, ctx.currentTime);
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
        scheduleSampleLoad();
      }).catch(() => {});
    } else if (ctx) {
      unlocked = true;
      scheduleSampleLoad();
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
  interface EngineVoice {
    src: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    refRpm: number;
    baseCut: number;
    rpmCut: number;
    loadCut: number;
    baseGain: number;
    loadGain: number;
    quietSince: number | null;
  }
  const engineVoices = new Map<VehicleKind, EngineVoice>();

  function makeEngine(c: AudioContext, out: AudioNode, kind: VehicleKind): EngineVoice {
    const rate = c.sampleRate;
    const refRpm = kind === 'car' ? 2400 : kind === 'bus' ? 1600 : kind === 'bike' ? 3400 : 3000;
    const period = kind === 'car' ? 60 / refRpm : 120 / refRpm;
    const n = Math.max(256, Math.floor(rate * period));
    const buf = c.createBuffer(1, n, rate);
    const d = buf.getChannelData(0);
    let seed = kind === 'bus' ? 19 : kind === 'car' ? 13 : kind === 'bike' ? 29 : 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      if (kind === 'car') {
        // Smooth 4-cylinder petrol purr: warm fundamental + 2nd/3rd harmonics + subtle intake rush
        const ph = (i / n) * Math.PI * 2;
        const hum = 0.6 * Math.sin(ph) + 0.35 * Math.sin(ph * 2 + 0.4) + 0.18 * Math.sin(ph * 3 + 1.1);
        d[i] = hum + 0.08 * rnd();
      } else if (kind === 'bus') {
        // Heavy turbo-diesel rumble: deep 55 Hz chug + metallic injector clatter
        const chug = Math.exp(-t / 0.016) * (Math.sin(2 * Math.PI * 55 * t) + 0.65 * Math.sin(2 * Math.PI * 110 * t + 0.5));
        const clatter = Math.exp(-Math.max(0, t - 0.012) / 0.0025) * (t > 0.012 ? 1 : 0) * 0.28 * Math.sin(2 * Math.PI * 1350 * t);
        d[i] = 0.85 * chug + clatter + 0.14 * Math.exp(-t / 0.01) * rnd();
      } else if (kind === 'bike') {
        // Crisp 150 cc okada/motorbike exhaust bark
        const bark = Math.exp(-t / 0.007) * (Math.sin(2 * Math.PI * 145 * t) + 0.6 * Math.sin(2 * Math.PI * 290 * t + 0.4));
        const snap = Math.exp(-t / 0.003) * 0.3 * rnd();
        d[i] = 0.78 * bark + snap;
      } else {
        // 236 cc keke single-cylinder putt-putt
        const pop = Math.exp(-t / 0.009) * (Math.sin(2 * Math.PI * 85 * t) + 0.55 * Math.sin(2 * Math.PI * 170 * t + 0.6));
        const tick = Math.exp(-Math.max(0, t - 0.018) / 0.0015) * (t > 0.018 ? 1 : 0) * 0.22 * Math.sin(2 * Math.PI * 2300 * t);
        const hiss = Math.exp(-t / 0.004) * 0.35 * rnd();
        d[i] = 0.8 * pop + tick + hiss;
      }
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = kind === 'bus' ? 1.4 : kind === 'car' ? 0.7 : 0.9;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start();
    return {
      src,
      filter,
      gain,
      refRpm,
      baseCut: kind === 'bus' ? 280 : kind === 'car' ? 360 : kind === 'bike' ? 680 : 500,
      rpmCut: kind === 'car' ? 0.22 : kind === 'bike' ? 0.38 : 0.25,
      loadCut: kind === 'car' ? 1600 : kind === 'bike' ? 2600 : 2200,
      baseGain: kind === 'car' ? 0.24 : kind === 'bus' ? 0.38 : 0.32,
      loadGain: kind === 'car' ? 0.34 : 0.45,
      quietSince: null,
    };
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
  let lastThudTime = 0;
  let wasBusBraking = false;
  /** 50 ms of white noise, made once and replayed for every step (a new buffer per step was garbage at 3 steps/s). */
  let noise: AudioBuffer | null = null;
  /** 1 s noise loop shared by continuous brake scrub / squeal. */
  let longNoise: AudioBuffer | null = null;
  let brakeVoice: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;

  function ensureNoise(c: AudioContext, seconds: number, existing: AudioBuffer | null): AudioBuffer {
    if (existing) return existing;
    const len = Math.max(256, Math.floor(c.sampleRate * seconds));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const out = buf.getChannelData(0);
    for (let i = 0; i < len; i++) out[i] = Math.random() * 2 - 1;
    return buf;
  }

  function playNoiseBurst(
    c: AudioContext,
    out: AudioNode,
    at: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peakGain: number,
    rate = 1,
  ) {
    longNoise = ensureNoise(c, 0.6, longNoise);
    const src = c.createBufferSource();
    src.buffer = longNoise;
    src.loop = duration > 0.5;
    src.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, at);
    f.Q.setValueAtTime(q, at);
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, at);
    g.gain.linearRampToValueAtTime(Math.max(0.002, peakGain), at + Math.min(0.015, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, at + duration);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(at);
    src.stop(at + duration + 0.02);
  }

  /** Audible when a UI clip is missing, still undecodable or capped out of the one-shot window. */
  function playUiFallback(kind: UiSoundKind, level: number): void {
    if (!ctx || !masterGain || !unlocked || level <= 0.001) return;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, Math.min(1, level) * 0.16);
    const tone = (freq: number, delay: number, duration: number, gainPeak: number) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + delay);
      gain.gain.setValueAtTime(0.0001, t + delay);
      gain.gain.linearRampToValueAtTime(gainPeak, t + delay + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + delay + duration);
      osc.connect(gain);
      gain.connect(masterGain!);
      osc.start(t + delay);
      osc.stop(t + delay + duration + 0.02);
    };
    if (kind === 'accept') {
      playNoiseBurst(ctx, masterGain, t, 0.028, 'bandpass', 2200, 1.8, peak * 0.8);
      tone(880, 0.012, 0.05, peak * 0.5);
    } else {
      tone(523.25, 0, 0.11, peak * 0.45);
      tone(783.99, 0.075, 0.14, peak * 0.38);
    }
  }

  return {
    setVolume(vol: number) {
      volume = Math.max(0, Math.min(1, vol));
      if (masterGain && ctx) {
        masterGain.gain.setValueAtTime(volume, ctx.currentTime);
      }
    },
    destroy() {
      for (const g of gestures) window.removeEventListener(g, onGesture);
      for (const v of engineVoices.values()) {
        try { v.src.stop(); } catch {}
        v.src.disconnect();
        v.filter.disconnect();
        v.gain.disconnect();
      }
      engineVoices.clear();
      for (const v of engineSampleVoices.values()) {
        try { v.src.stop(); } catch {}
        v.src.disconnect();
        v.gain.disconnect();
      }
      engineSampleVoices.clear();
      for (const v of ambienceVoices.values()) {
        try { v.src.stop(); } catch {}
        v.src.disconnect();
        v.gain.disconnect();
      }
      ambienceVoices.clear();
      if (brakeSampleVoice) {
        try { brakeSampleVoice.src.stop(); } catch {}
        brakeSampleVoice.src.disconnect();
        brakeSampleVoice.gain.disconnect();
        brakeSampleVoice = null;
      }
      for (const shot of oneShots) {
        try { shot.src.stop(); } catch {}
        try { shot.src.disconnect(); shot.gain.disconnect(); } catch {}
      }
      oneShots.length = 0;
      sampleCache.clear();
      pendingSamples.clear();
      wantedAmbience.clear();
      for (const h of horns.values()) {
        try { h.stop(); } catch {}
      }
      horns.clear();
      if (brakeVoice) {
        try { brakeVoice.src.stop(); } catch {}
        brakeVoice.src.disconnect();
        brakeVoice.filter.disconnect();
        brakeVoice.gain.disconnect();
        brakeVoice = null;
      }
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
        masterGain = null;
      }
    },
    engine(rpm: number, load: number, kind: VehicleKind = 'keke', distanceGain = 1) {
      if (!ctx || !masterGain || !unlocked) return;
      const t = ctx.currentTime;
      const atten = Math.max(0, Math.min(1, distanceGain));
      engineSample(rpm, load, kind, atten);
      if (rpm > 0 && atten > 0.01 && !engineVoices.has(kind)) {
        engineVoices.set(kind, makeEngine(ctx, masterGain, kind));
      }
      for (const [k, v] of engineVoices) {
        if (k !== kind || rpm <= 0 || atten <= 0.01) {
          v.gain.gain.setTargetAtTime(0, t, 0.06);
          if (v.quietSince === null) v.quietSince = t;
          else if (t - v.quietSince >= ENGINE_IDLE_FREE_S) {
            try { v.src.stop(); } catch {}
            v.src.disconnect();
            v.filter.disconnect();
            v.gain.disconnect();
            engineVoices.delete(k);
          }
          continue;
        }
        v.quietSince = null;
        const rev = Math.min(1, rpm / v.refRpm);
        const on = Math.min(1, rpm / 400) * (0.45 + 0.55 * rev) * atten;
        v.src.playbackRate.setTargetAtTime(Math.max(0.05, rpm / v.refRpm), t, 0.04);
        v.filter.frequency.setTargetAtTime(v.baseCut + rpm * v.rpmCut + v.loadCut * load, t, 0.05);
        v.gain.gain.setTargetAtTime(on * (v.baseGain + v.loadGain * load), t, 0.06);
      }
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
    ambience(kind: AmbienceKind, level: number) {
      ambienceLevel[kind] = Math.max(0, Math.min(1, level));
      if (ambienceLevel[kind] > 0.001) {
        wantedAmbience.add(kind);
        // If the first gesture has already happened, fetch on demand; before it, loadSamples() picks this up.
        if (unlocked) void loadSample(kind);
      } else {
        wantedAmbience.delete(kind);
      }
      applyAmbience(kind);
    },
    ui(kind: UiSoundKind, level = 1) {
      if (!ctx || !masterGain || !unlocked || level <= 0.001) return;
      // Fetch on first use only; the startup sample bundle skips UI keys, and loadSample deduplicates pending fetches.
      Promise.resolve().then(() => { void loadSample(kind); }).catch(() => {});
      if (!playOneShot(kind, 0.28 * Math.min(1, level))) playUiFallback(kind, level);
    },
    thud(strength: number) {
      if (!ctx || !masterGain || !unlocked || strength <= 0) return;
      const now = performance.now();
      if (now - lastThudTime < 80) return;
      lastThudTime = now;

      const s = Math.max(0.1, Math.min(1, strength));
      const t = ctx.currentTime;

      // 1. Sub-bass body punch
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(125, t);
      sub.frequency.exponentialRampToValueAtTime(32, t + 0.24);
      subGain.gain.setValueAtTime(s * 0.95, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      sub.connect(subGain);
      subGain.connect(masterGain);
      sub.start(t);
      sub.stop(t + 0.28);

      // 2. Metallic body crunch (low-passed sawtooth + mid-band noise transient)
      const metal = ctx.createOscillator();
      const metalFilter = ctx.createBiquadFilter();
      const metalGain = ctx.createGain();
      metal.type = 'sawtooth';
      metal.frequency.setValueAtTime(210, t);
      metal.frequency.exponentialRampToValueAtTime(75, t + 0.14);
      metalFilter.type = 'lowpass';
      metalFilter.frequency.setValueAtTime(950 + s * 600, t);
      metalGain.gain.setValueAtTime(s * 0.42, t);
      metalGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      metal.connect(metalFilter);
      metalFilter.connect(metalGain);
      metalGain.connect(masterGain);
      metal.start(t);
      metal.stop(t + 0.17);

      playNoiseBurst(ctx, masterGain, t, 0.12 + s * 0.08, 'bandpass', 950, 1.1, s * 0.65);
      if (s > 0.35) {
        playNoiseBurst(ctx, masterGain, t + 0.02, 0.16 + s * 0.12, 'highpass', 2000, 0.8, s * 0.35, 1.15);
      }
      playOneShot('crash', 0.24 * s, 0.9 + Math.random() * 0.2);
    },
    door(event: 'open' | 'close', bus = false, distanceGain = 1) {
      if (!ctx || !masterGain || !unlocked) return;
      const atten = Math.max(0, Math.min(1, distanceGain));
      if (atten <= 0.02) return;
      const t = ctx.currentTime;

      if (bus) {
        // Pneumatic air-door hiss + mechanical fold/seal thump
        playNoiseBurst(ctx, masterGain, t, event === 'open' ? 0.22 : 0.16, 'bandpass', 2500, 1.4, 0.28 * atten);
        const clunk = ctx.createOscillator();
        const cg = ctx.createGain();
        clunk.type = 'triangle';
        if (event === 'open') {
          clunk.frequency.setValueAtTime(210, t + 0.03);
          clunk.frequency.exponentialRampToValueAtTime(115, t + 0.11);
          cg.gain.setValueAtTime(0.24 * atten, t + 0.03);
          cg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
          clunk.start(t + 0.03);
          clunk.stop(t + 0.14);
        } else {
          clunk.frequency.setValueAtTime(105, t + 0.08);
          clunk.frequency.exponentialRampToValueAtTime(38, t + 0.2);
          cg.gain.setValueAtTime(0.45 * atten, t + 0.08);
          cg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          clunk.start(t + 0.08);
          clunk.stop(t + 0.24);
        }
        clunk.connect(cg);
        cg.connect(masterGain);
        return;
      }

      playOneShot('door', 0.16 * atten, event === 'open' ? 1 : 0.93);

      if (event === 'open') {
        // Crisp latch release click + subtle hinge movement
        playNoiseBurst(ctx, masterGain, t, 0.025, 'bandpass', 1800, 2.2, 0.32 * atten, 1.2);
        const hinge = ctx.createOscillator();
        const hg = ctx.createGain();
        hinge.type = 'triangle';
        hinge.frequency.setValueAtTime(175, t + 0.02);
        hinge.frequency.linearRampToValueAtTime(250, t + 0.11);
        hg.gain.setValueAtTime(0.12 * atten, t + 0.02);
        hg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        hinge.connect(hg);
        hg.connect(masterGain);
        hinge.start(t + 0.02);
        hinge.stop(t + 0.13);
      } else {
        // Solid car-door thump + latch click
        const thump = ctx.createOscillator();
        const tg = ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(115, t);
        thump.frequency.exponentialRampToValueAtTime(42, t + 0.11);
        tg.gain.setValueAtTime(0.55 * atten, t);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        thump.connect(tg);
        tg.connect(masterGain);
        thump.start(t);
        thump.stop(t + 0.14);
        playNoiseBurst(ctx, masterGain, t, 0.055, 'lowpass', 420, 1.0, 0.38 * atten);
        playNoiseBurst(ctx, masterGain, t + 0.012, 0.02, 'bandpass', 2100, 2.0, 0.25 * atten);
      }
    },
    brake(braking: boolean, speed: number, kind: VehicleKind = 'car', slip = 0) {
      if (!ctx || !masterGain || !unlocked) return;
      const t = ctx.currentTime;
      const absSpeed = Math.abs(speed);

      // Bus air-brake release hiss when coming to a halt
      if (kind === 'bus' && wasBusBraking && (!braking || absSpeed < 0.7)) {
        playNoiseBurst(ctx, masterGain, t, 0.16, 'highpass', 2600, 1.1, 0.26);
      }
      wasBusBraking = kind === 'bus' && braking && absSpeed >= 0.7;

      const slipFactor = Math.min(1, Math.max(0, slip) / 4);
      const active = (braking && absSpeed > 1.2) || slipFactor > 0.25;
      if (!active && !brakeVoice) {
        brakeSample(0);
        return;
      }

      if (!brakeVoice) {
        longNoise = ensureNoise(ctx, 0.6, longNoise);
        const src = ctx.createBufferSource();
        src.buffer = longNoise;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        filter.Q.value = 2.0;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);
        src.start(t);
        brakeVoice = { src, filter, gain };
      }

      if (!active) {
        brakeVoice.gain.gain.setTargetAtTime(0, t, 0.05);
        brakeSample(0);
        return;
      }

      const speedFactor = Math.min(1, absSpeed / 14);
      const squeal = slipFactor > 0.3 ? 1 : 0;
      const freq = squeal ? 1850 + slipFactor * 550 : 750 + speedFactor * 650;
      const q = squeal ? 5.5 : 1.8;
      const targetGain = Math.min(0.42, (braking ? 0.18 * speedFactor : 0) + slipFactor * 0.28);
      brakeVoice.filter.frequency.setTargetAtTime(freq, t, 0.04);
      brakeVoice.filter.Q.setTargetAtTime(q, t, 0.04);
      brakeVoice.gain.gain.setTargetAtTime(targetGain, t, 0.04);
      brakeSample(targetGain);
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

      const surf = SURFACE_STEP[surface] ?? SURFACE_STEP.concrete;
      const filter = ctx.createBiquadFilter();
      filter.type = surf.type;
      filter.frequency.setValueAtTime(surf.freq, t);
      filter.Q.setValueAtTime(surf.q, t);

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
      osc.frequency.setValueAtTime(surf.bodyStart, t);
      osc.frequency.exponentialRampToValueAtTime(surf.bodyEnd, t + 0.04);

      oscGain.gain.setValueAtTime(intensity * surf.bodyLevel, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(t);
      osc.stop(t + 0.045);
    },
  };
}
