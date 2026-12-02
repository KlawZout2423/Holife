import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSoundEngine, type Surface } from '../src/audio.ts';

async function withMockAudio(fn: (state: {
  time: number;
  masterGains: number[];
  stoppedSources: number;
  closed: boolean;
  filterConfigs: { type: string; freq: number }[];
  engineGainTargets: number[];
  activeSources: Set<object>;
}) => void | Promise<void>): Promise<void> {
  const listeners = new Map<string, Set<() => void>>();
  const state = {
    time: 0,
    masterGains: [] as number[],
    stoppedSources: 0,
    closed: false,
    filterConfigs: [] as { type: string; freq: number }[],
    engineGainTargets: [] as number[],
    activeSources: new Set<object>(),
  };

  const makeParam = (onSet?: (v: number) => void) => ({
    value: 0,
    setValueAtTime(v: number) {
      this.value = v;
      onSet?.(v);
    },
    setTargetAtTime(v: number) {
      this.value = v;
      onSet?.(v);
    },
    linearRampToValueAtTime(v: number) {
      this.value = v;
      onSet?.(v);
    },
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
      onSet?.(v);
    },
  });

  class MockAudioContext {
    sampleRate = 44100;
    state = 'running';
    destination = {};
    get currentTime() {
      return state.time;
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      state.closed = true;
      return Promise.resolve();
    }
    createGain() {
      const isMaster = state.masterGains.length === 0;
      const g = {
        gain: makeParam((v) => {
          if (isMaster) state.masterGains.push(v);
          else state.engineGainTargets.push(v);
        }),
        connect() {},
        disconnect() {},
      };
      return g;
    }
    createBiquadFilter() {
      const cfg = { type: 'lowpass', freq: 0 };
      const f = {
        get type() { return cfg.type; },
        set type(v: string) { cfg.type = v; },
        frequency: makeParam((v) => {
          cfg.freq = v;
          state.filterConfigs.push({ type: cfg.type, freq: v });
        }),
        Q: makeParam(),
        connect() {},
        disconnect() {},
      };
      return f;
    }
    createBuffer(_ch: number, len: number) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      const src = {
        buffer: null as unknown,
        loop: false,
        playbackRate: makeParam(),
        connect() {},
        disconnect() {},
        start() {
          state.activeSources.add(src);
        },
        stop() {
          if (state.activeSources.delete(src)) state.stoppedSources++;
        },
      };
      return src;
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(),
        detune: makeParam(),
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevAudioCtx = (globalThis as Record<string, unknown>).AudioContext;
  (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;
  (globalThis as Record<string, unknown>).window = {
    AudioContext: MockAudioContext,
    addEventListener(ev: string, cb: () => void) {
      let set = listeners.get(ev);
      if (!set) listeners.set(ev, (set = new Set()));
      set.add(cb);
    },
    removeEventListener(ev: string, cb: () => void) {
      listeners.get(ev)?.delete(cb);
    },
    unlock() {
      for (const cb of [...(listeners.get('click') ?? [])]) cb();
    },
  };

  try {
    await fn(state);
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).AudioContext = prevAudioCtx;
  }
}

test('setVolume applies before and after gesture unlock and clamps to [0, 1]', async () => {
  await withMockAudio((state) => {
    const audio = createSoundEngine();
    audio.setVolume(0.8);
    (globalThis.window as unknown as { unlock: () => void }).unlock();
    assert.equal(state.masterGains.at(-1), 0.8);

    audio.setVolume(1.5);
    assert.equal(state.masterGains.at(-1), 1);
    audio.setVolume(-0.2);
    assert.equal(state.masterGains.at(-1), 0);
    audio.destroy();
    assert.equal(state.closed, true);
  });
});

test('footstep distinguishes concrete, asphalt, earth, and grass surfaces', async () => {
  await withMockAudio((state) => {
    const audio = createSoundEngine();
    (globalThis.window as unknown as { unlock: () => void }).unlock();

    const origNow = performance.now;
    let now = 1000;
    performance.now = () => now;
    try {
      const surfaces: Surface[] = ['concrete', 'asphalt', 'earth', 'grass'];
      for (const s of surfaces) {
        now += 250;
        audio.footstep(s, 3);
      }
      assert.deepEqual(
        state.filterConfigs.map((f) => `${f.type}:${f.freq}`),
        ['lowpass:850', 'lowpass:600', 'bandpass:1600', 'bandpass:1200'],
      );
    } finally {
      performance.now = origNow;
      audio.destroy();
    }
  });
});

test('engine idle is audible and silent engine voices are freed after 5 seconds', async () => {
  await withMockAudio((state) => {
    const audio = createSoundEngine();
    (globalThis.window as unknown as { unlock: () => void }).unlock();

    // Idle RPM (1300) should produce audible gain > 0.
    audio.engine(1300, 0, 'keke', 1);
    assert.equal(state.activeSources.size, 1);
    const idleGain = state.engineGainTargets.at(-1) ?? 0;
    assert.ok(idleGain > 0.15, `expected audible idle gain, got ${idleGain}`);

    // Silence starts the 5s release timer.
    state.time = 1;
    audio.engine(0, 0, 'keke', 1);
    assert.equal(state.activeSources.size, 1);

    // Still active before 5s elapses.
    state.time = 5.5;
    audio.engine(0, 0, 'keke', 1);
    assert.equal(state.activeSources.size, 1);

    // Freed once >= 5s of silence has elapsed.
    state.time = 6.1;
    audio.engine(0, 0, 'keke', 1);
    assert.equal(state.activeSources.size, 0);
    assert.equal(state.stoppedSources, 1);

    audio.destroy();
  });
});

test('door, thud, and brake synthesize multi-layered events cleanly', async () => {
  await withMockAudio((state) => {
    const audio = createSoundEngine();
    (globalThis.window as unknown as { unlock: () => void }).unlock();

    // Car and bus door open/close
    audio.door('open', false, 1);
    audio.door('close', false, 1);
    audio.door('open', true, 1);
    audio.door('close', true, 1);
    assert.ok(state.filterConfigs.some((f) => f.type === 'bandpass' && f.freq === 2500));
    assert.ok(state.filterConfigs.some((f) => f.type === 'lowpass' && f.freq === 420));

    // Crash thud triggers crunch + debris above 0.35
    const beforeThud = state.filterConfigs.length;
    audio.thud(0.8);
    assert.ok(state.filterConfigs.length > beforeThud);

    // Braking engages scrub voice and releases bus air-brake on stop
    audio.brake(true, 10, 'bus', 0);
    assert.equal(state.activeSources.size, 1);
    const beforeAir = state.filterConfigs.length;
    audio.brake(true, 0.4, 'bus', 0);
    assert.ok(state.filterConfigs.slice(beforeAir).some((f) => f.type === 'highpass' && f.freq === 2600));

    audio.destroy();
    assert.equal(state.activeSources.size, 0);
  });
});

test('a failed sample fetch leaves the procedural engine working', async () => {
  await withMockAudio(async (state) => {
    const audio = createSoundEngine();
    const w = globalThis.window as unknown as { unlock: () => void; fetch?: (url: string) => Promise<Response> };
    let attempts = 0;
    w.fetch = async () => {
      attempts++;
      throw new Error('offline');
    };

    w.unlock();
    // Let the post-gesture microtask reach (and fail) the lazy loader before asserting.
    await Promise.resolve();
    await Promise.resolve();

    audio.engine(1300, 0, 'keke', 1);
    assert.ok(attempts > 0, 'sample loading should start after the gesture');
    assert.equal(state.activeSources.size, 1, 'the procedural voice is still the one playing');
    assert.ok((state.engineGainTargets.at(-1) ?? 0) > 0.15);
    audio.destroy();
  });
});
