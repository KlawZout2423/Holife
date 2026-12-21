// Draws dust.ts's puffs: one THREE.Points of soft sprites, refilled each frame (the puffs move on the CPU, at most
// DUST.max of them), in one draw call. Laterite dust is the pale red-brown of the roads' fines; tyre smoke is grey-white.
// The sprite is painted once in a canvas: overlapping soft blobs, so a puff looks billowed rather than a disc, and each
// puff is turned its own way. Sizes are true metres (the camera's field of view and the canvas height), capped on
// screen so a cloud right at the camera can't fill it (the HD 520 pays for every pixel of overdraw).
import * as THREE from 'three';
import { hillUniforms } from './hillShader.ts';
import { DUST, type Dust } from '../dust.ts';

/** [photo-matched by eye] dry-season laterite dust, and tyre smoke. */
const DUST_COLOUR = new THREE.Color(0.8, 0.62, 0.47);
const SMOKE_COLOUR = new THREE.Color(0.86, 0.86, 0.85);
/** The most of the screen's height one puff may cover. */
const MAX_SCREEN = 0.45;

export interface DustView {
  /** Copies the puffs into the sprites, sized for `camera` on a canvas `height` pixels high; `darkness` 0 day .. 1 night. */
  update(dust: Dust, camera: THREE.PerspectiveCamera, height: number, darkness: number): void;
}

/** A soft, billowed puff, white with its shape in the alpha. Null outside a browser. */
function puffTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const n = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d');
  if (!g) return null;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * n * 0.16;
    const x = n / 2 + Math.cos(a) * d;
    const y = n / 2 + Math.sin(a) * d;
    const r = n * (0.16 + rand() * 0.16);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function createDustView(scene: THREE.Scene): DustView {
  const max = DUST.max;
  const pos = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  const look = new Float32Array(max * 3); // shade, kind (0 dust, 1 smoke), spin
  const g = new THREE.BufferGeometry();
  const attr = (name: string, a: Float32Array, n: number) => {
    const b = new THREE.BufferAttribute(a, n);
    b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, b);
    return b;
  };
  const aPos = attr('position', pos, 3);
  const aSize = attr('aSize', size, 1);
  const aAlpha = attr('aAlpha', alpha, 1);
  const aLook = attr('aLook', look, 3);
  g.setDrawRange(0, 0);
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uScale: { value: 400 },
      uMax: { value: 200 },
      uLight: { value: 1 },
      uDust: { value: DUST_COLOUR },
      uSmoke: { value: SMOKE_COLOUR },
      uPuff: { value: null },
      uHasPuff: { value: 0 },
    },
  ]) as Record<string, THREE.IUniform>;
  const tex = puffTexture();
  Object.assign(uniforms, hillUniforms); // shared: the ground it is raised by
  uniforms.uPuff.value = tex;
  uniforms.uHasPuff.value = tex ? 1 : 0;
  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uScale;
      uniform float uMax;
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aLook;
      varying float vAlpha;
      varying vec3 vLook;
      #include <fog_pars_vertex>
      #include <clipping_planes_pars_vertex>
      void main() {
        vec3 transformed = position;
        #include <project_vertex>
        gl_PointSize = min(aSize * uScale / max(0.1, -mvPosition.z), uMax);
        vAlpha = aAlpha;
        vLook = aLook;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uLight;
      uniform vec3 uDust;
      uniform vec3 uSmoke;
      uniform sampler2D uPuff;
      uniform float uHasPuff;
      varying float vAlpha;
      varying vec3 vLook;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float s = sin(vLook.z), c = cos(vLook.z);
        q = mat2(c, -s, s, c) * q;
        float shape = uHasPuff > 0.5 ? texture2D(uPuff, q + 0.5).a : smoothstep(0.5, 0.1, length(q));
        float a = vAlpha * shape;
        if (a < 0.004) discard;
        vec3 col = mix(uDust, uSmoke, vLook.y) * mix(0.86, 1.1, vLook.x) * uLight;
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.name = 'dust';
  points.frustumCulled = false; // the puffs are everywhere the vehicles have been
  points.renderOrder = 3;
  scene.add(points);

  return {
    update(dust, camera, height, darkness) {
      const puffs = dust.puffs;
      const n = Math.min(puffs.length, max);
      for (let i = 0; i < n; i++) {
        const p = puffs[i];
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        size[i] = p.size;
        alpha[i] = p.alpha;
        look[i * 3] = p.shade;
        look[i * 3 + 1] = p.kind === 'smoke' ? 1 : 0;
        look[i * 3 + 2] = p.spin;
      }
      g.setDrawRange(0, n);
      points.visible = n > 0;
      if (!n) return;
      for (const b of [aPos, aSize, aAlpha, aLook]) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, n * b.itemSize);
        b.needsUpdate = true;
      }
      uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      uniforms.uMax.value = height * MAX_SCREEN;
      // lit by the sun by day; at night only what the street lights and headlamps catch
      uniforms.uLight.value = 1 - 0.82 * Math.min(1, Math.max(0, darkness));
    },
  };
}
