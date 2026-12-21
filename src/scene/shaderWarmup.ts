import * as THREE from 'three';

/**
 * Compiles every material in the scene before the first frame, so walking up to the far end of the campus doesn't
 * stall the first time something new comes into view, and does it without freezing the page where the browser can
 * compile shaders in the background (KHR_parallel_shader_compile: Chrome and Edge have it). The scene goes in batches,
 * a frame between them, so the loading screen keeps moving and its bar follows the work.
 *
 * Where the browser can't compile in the background, three.js still sets every program up here and the browser
 * finishes them at the first frame, as the one renderer.compile() at start-up used to.
 */
export interface WarmupResult {
  meshes: number;
  batches: number;
  ms: number;
  /** True if `timeoutMs` ran out first: the first frame then waits for the rest, as before. */
  timedOut: boolean;
}

export interface WarmupOptions {
  /** Batches to split the scene into (fewer when there are fewer things than that). */
  batches?: number;
  /** The longest to wait for the browser to finish (ms). */
  timeoutMs?: number;
  /** Called with how far along it is (0–1). */
  onProgress?: (fraction: number) => void;
  /** Lets the page draw between batches (the loading screen's paint()). */
  yieldFrame?: () => Promise<void>;
}

/** How much of the bar setting the programs up takes; the rest is the browser compiling them. */
export const SETUP_SHARE = 0.3;

export async function warmShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, options: WarmupOptions = {}): Promise<WarmupResult> {
  const t0 = performance.now();
  const drawn = drawables(scene);
  const batches = splitEven(drawn, options.batches ?? 16);
  const report = options.onProgress ?? (() => {});
  const pending: Promise<unknown>[] = [];
  let ready = 0;
  for (let i = 0; i < batches.length; i++) {
    // The batch stands in for the scene's objects, the scene itself for its lights, fog and sky.
    const job = renderer.compileAsync(batchOf(batches[i]), camera, scene).then(() => {
      ready++;
      report(SETUP_SHARE + (1 - SETUP_SHARE) * (ready / batches.length));
    });
    pending.push(job);
    report(SETUP_SHARE * ((i + 1) / batches.length));
    if (options.yieldFrame) await options.yieldFrame();
  }
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(pending),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve();
      }, options.timeoutMs ?? 30000);
    }),
  ]);
  clearTimeout(timer);
  return { meshes: drawn.length, batches: batches.length, ms: performance.now() - t0, timedOut };
}

/** Everything three.js draws with a material, as renderer.compile() finds them (hidden ones too). */
export function drawables(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    const d = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if ((d.isMesh || d.isPoints || d.isLine || d.isSprite) && d.material) out.push(o);
  });
  return out;
}

/** Splits a list into at most `n` runs of near-equal length, in order, none empty. */
export function splitEven<T>(list: readonly T[], n: number): T[][] {
  const count = Math.max(1, Math.min(Math.floor(n) || 1, list.length));
  if (!list.length) return [];
  const out: T[][] = [];
  for (let i = 0; i < count; i++) {
    out.push(list.slice(Math.floor((i * list.length) / count), Math.floor(((i + 1) * list.length) / count)));
  }
  return out;
}

/**
 * What renderer.compile() needs of a "scene" to set up one batch's materials: traverse() over the batch. Its
 * traverseVisible() finds no lights, so the real scene's lights (passed as the target scene) are counted once, as
 * they will be when it is drawn, and every program comes out the one the frame will ask for.
 */
function batchOf(list: readonly THREE.Object3D[]): THREE.Object3D {
  const stand = {
    traverse(callback: (o: THREE.Object3D) => void) {
      for (const o of list) callback(o);
    },
    traverseVisible() {},
  };
  return stand as unknown as THREE.Object3D;
}
