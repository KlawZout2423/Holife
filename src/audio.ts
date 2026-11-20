/**
 * Procedural Web Audio Engine for Ho Life.
 * Synthesizes dynamic footsteps and ambient atmosphere without any audio downloads.
 */

export type Surface = 'concrete' | 'grass' | 'asphalt';

export interface SoundEngine {
  /** Trigger a footstep sound based on movement speed and surface. */
  footstep(surface?: Surface, speed?: number): void;
  /** Set master volume [0..1]. */
  setVolume(vol: number): void;
  destroy(): void;
}

export function createSoundEngine(): SoundEngine {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return { footstep: () => {}, setVolume: () => {}, destroy: () => {} };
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

  // Unlock on first user gesture
  window.addEventListener('click', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  window.addEventListener('touchstart', unlock, { once: true });

  let lastStepTime = 0;

  return {
    setVolume(vol: number) {
      if (masterGain && ctx) {
        masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, vol)), ctx.currentTime);
      }
    },
    destroy() {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
    footstep(surface: Surface = 'concrete', speed = 2.5) {
      if (!ctx || !masterGain || !unlocked) return;

      const now = performance.now();
      // Minimum interval between footsteps (prevents audio clipping on high frame rates)
      if (now - lastStepTime < 180) return;
      lastStepTime = now;

      const t = ctx.currentTime;

      // 1. Synthesize heel impact click (short low-pass white noise burst)
      const bufferSize = Math.floor(ctx.sampleRate * 0.05); // 50ms buffer
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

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
