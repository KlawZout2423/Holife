import type * as THREE from 'three';

const el = document.getElementById('hud') as HTMLDivElement;
// performance.memory exists in Chrome/Edge only.
const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;

let gpuLabel = 'gpu: unknown';

/** Logs which GPU/browser is rendering. Call once at start-up so benchmark logs say what machine they came from. */
export function logDeviceInfo(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  gpuLabel = `gpu: ${gpu.slice(0, 48)}`;
  console.log(
    `[HoLife device] gpu="${gpu}" | webgl2=${gl instanceof WebGL2RenderingContext} | dpr=${window.devicePixelRatio} | ` +
      `screen=${screen.width}x${screen.height} | window=${window.innerWidth}x${window.innerHeight} | ` +
      `cores=${navigator.hardwareConcurrency} | ua=${navigator.userAgent}`,
  );
}

let frames = 0;
let elapsed = 0;
let worstFrame = 0;
let logTimer = 0;
const history: number[] = []; // last ten 1-second FPS readings

/** Call once per frame, after rendering. Updates the on-screen counter once a second. */
export function updateHud(dt: number, renderer: THREE.WebGLRenderer): void {
  frames++;
  elapsed += dt;
  if (dt > worstFrame) worstFrame = dt;
  if (elapsed < 1) return;

  const fps = frames / elapsed;
  history.push(fps);
  if (history.length > 10) history.shift();
  const low = Math.min(...history);

  const r = renderer.info.render;
  const heap = mem ? `${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/a (Chrome/Edge only)';
  const canvas = renderer.domElement;

  const text =
    `FPS ${fps.toFixed(0)}   (10 s low ${low.toFixed(0)})\n` +
    `frame ${(1000 / fps).toFixed(1)} ms   (worst ${(worstFrame * 1000).toFixed(0)} ms)\n` +
    `draw calls ${r.calls}   triangles ${r.triangles}\n` +
    `JS heap ${heap}\n` +
    `${canvas.width}x${canvas.height} @ ${renderer.getPixelRatio()}x\n` +
    gpuLabel;
  el.textContent = text;

  logTimer += elapsed;
  if (logTimer >= 5) {
    console.log('[HoLife perf]', text.replace(/\n/g, ' | '));
    logTimer = 0;
  }

  frames = 0;
  elapsed = 0;
  worstFrame = 0;
}
