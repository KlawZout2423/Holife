import type * as THREE from 'three';
import { FrameStats } from './frameStats.ts';

const el = document.getElementById('hud') as HTMLDivElement;
// performance.memory exists in Chrome/Edge only.
const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;

const stats = new FrameStats();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stats.markHidden();
});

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

// The console line covers five readings (about 5 s); its worst frame and stall count are over all five.
const log = { readings: 0, worstMs: 0, stalls: 0, hidden: false };

export interface NetHudInfo {
  connected: boolean;
  pingMs: number;
  playerCount: number;
}

/**
 * Call once per frame with the REAL time since the last frame (not the game's capped step),
 * so pauses show up. Updates the on-screen counter about once a second.
 */
export function updateHud(realSeconds: number, renderer: THREE.WebGLRenderer, net?: NetHudInfo): void {
  const r = stats.push(realSeconds);
  if (!r) return;

  const info = renderer.info.render;
  const heap = mem ? `${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/a (Chrome/Edge only)';
  const canvas = renderer.domElement;
  const netLine = net
    ? net.connected
      ? `Online: ${net.playerCount} player${net.playerCount === 1 ? '' : 's'} (${net.pingMs} ms)\n`
      : `Online: connecting...\n`
    : '';

  el.textContent =
    `FPS ${r.fps.toFixed(0)}   (10 s low ${r.low10.toFixed(0)})\n` +
    `frame ${r.avgMs.toFixed(1)} ms   (worst ${r.worstMs.toFixed(0)} ms)\n` +
    `draw calls ${info.calls}   triangles ${info.triangles}\n` +
    `JS heap ${heap}\n` +
    netLine +
    `${canvas.width}x${canvas.height} @ ${renderer.getPixelRatio()}x\n` +
    gpuLabel;

  log.readings++;
  log.worstMs = Math.max(log.worstMs, r.worstMs);
  log.stalls += r.stalls;
  log.hidden ||= r.hidden;
  if (log.readings >= 5) {
    console.log(
      '[HoLife perf]',
      `FPS ${r.fps.toFixed(0)} (10 s low ${r.low10.toFixed(0)}) | frame ${r.avgMs.toFixed(1)} ms | ` +
        `worst ${log.worstMs.toFixed(0)} ms in 5 s | stalls ${log.stalls} | draw calls ${info.calls} | ` +
        `triangles ${info.triangles} | JS heap ${heap} | ${canvas.width}x${canvas.height}` +
        (log.hidden ? ' | TAB WAS HIDDEN' : ''),
    );
    log.readings = 0;
    log.worstMs = 0;
    log.stalls = 0;
    log.hidden = false;
  }
}
