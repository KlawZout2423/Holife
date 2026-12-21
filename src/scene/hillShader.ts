// Puts the hills (hills.ts) into the picture. The game is level: every vertex it draws is raised by the height of the
// ground under it, here, on the graphics card, whatever it belongs to: a road, a wall, a person, a keke, a name tag.
//
// How: three.js builds its shaders from shared pieces (ShaderChunk). Three of them are changed, once, before anything
// is compiled, so every built-in material follows, with whatever its own onBeforeCompile adds:
//   clipping_planes_pars_vertex  in every vertex shader that places things in the world: declares the two pictures of
//                                the ground and hillAt(), the same sum as Hills.at
//   project_vertex               raises the vertex, and leans its normal with the slope
//   normal_pars_vertex           says whether there is a normal to lean
// A ShaderMaterial written by hand must include the first two (dustView.ts, props.ts smoke), or it stays behind at y = 0.
//
// The eye goes up with the ground under it: only the view matrix does, for the length of one render, so the camera's
// own position stays level like everything else (what is how far from it, reflections). The lamps' real lights and the
// spheres three.js tests against the edges of the view are raised the same way, on the processor.
import * as THREE from 'three';
import type { Hills } from './hills.ts';

/** The pictures of the ground every material reads; hand-written ones share these objects in their own uniforms. */
export const hillUniforms: Record<'hillHeights' | 'hillSlopes', THREE.IUniform<THREE.Texture | null>> = {
  hillHeights: { value: null },
  hillSlopes: { value: null },
};

/** Metres between the points of the picture of slopes, in grid cells. */
const SLOPE_STEP = 2;

let installed = false;
/** The hills the render under way is being raised by; null the rest of the time. */
let raising: Hills | null = null;

/**
 * Draws `scene` on the hills from now on. Call once, before anything is rendered: materials compiled earlier stay level.
 * `lamps`: the scene's point lights, which move (nightLights.ts).
 */
export function raiseGround(scene: THREE.Scene, hills: Hills): void {
  if (installed) throw new Error('the ground is already raised');
  installed = true;
  const { heights, slopes } = groundPictures(hills);
  hillUniforms.hillHeights.value = heights;
  hillUniforms.hillSlopes.value = slopes;
  patchShaders(hills);
  patchCulling();

  const lamps: THREE.PointLight[] = [];
  scene.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) lamps.push(o as THREE.PointLight);
  });
  const up = new THREE.Matrix4();
  // three.js calls this after it has worked out where everything is and before it asks what is in view.
  scene.onBeforeRender = (_renderer, _scene, camera) => {
    raising = hills;
    const m = camera.matrixWorld.elements;
    // lowering the world by the eye's rise, then looking at it as before, is the same as raising the eye
    camera.matrixWorldInverse.multiply(up.makeTranslation(0, -hills.at(m[12], m[14]), 0));
    for (const l of lamps) l.matrixWorld.elements[13] += hills.at(l.matrixWorld.elements[12], l.matrixWorld.elements[14]);
  };
  scene.onAfterRender = (_renderer, _scene, camera) => {
    raising = null;
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    for (const l of lamps) l.matrixWorld.elements[13] -= hills.at(l.matrixWorld.elements[12], l.matrixWorld.elements[14]);
  };
}

/** The ground as two pictures: every grid point's height, and how it slopes (smoothed), a quarter as many. */
function groundPictures(hills: Hills): { heights: THREE.DataTexture; slopes: THREE.DataTexture } {
  const { minX, minZ, cell, cols, rows } = hills.grid;
  const heights = new THREE.DataTexture(hills.h, cols, rows, THREE.RedFormat, THREE.FloatType);
  heights.minFilter = heights.magFilter = THREE.NearestFilter;
  const [w, d] = slopeSize(hills);
  const lean = new Uint16Array(w * d * 2);
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < w; i++) {
      const s = hills.slope(minX + i * SLOPE_STEP * cell, minZ + j * SLOPE_STEP * cell);
      lean[(j * w + i) * 2] = THREE.DataUtils.toHalfFloat(s.x);
      lean[(j * w + i) * 2 + 1] = THREE.DataUtils.toHalfFloat(s.z);
    }
  }
  const slopes = new THREE.DataTexture(lean, w, d, THREE.RGFormat, THREE.HalfFloatType);
  slopes.minFilter = slopes.magFilter = THREE.LinearFilter;
  for (const t of [heights, slopes]) {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    // three.js copies a built-in material's uniforms for each material, pictures and all: one copy on the card will do
    t.clone = () => t as never;
  }
  heights.name = 'hill heights';
  slopes.name = 'hill slopes';
  return { heights, slopes };
}

const slopeSize = (hills: Hills): [number, number] => [(hills.grid.cols - 1) / SLOPE_STEP + 1, (hills.grid.rows - 1) / SLOPE_STEP + 1];

const float = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/** What every vertex shader gets: the pictures, and the height and slope of the ground at a place (x, z). */
export function hillGlsl(hills: Hills): string {
  const { minX, minZ, cell, cols, rows } = hills.grid;
  const [w, d] = slopeSize(hills);
  return /* glsl */ `
#define HILLS
uniform highp sampler2D hillHeights;
uniform highp sampler2D hillSlopes;
vec2 hillGrid( vec2 place ) {
	return clamp( ( place - vec2( ${float(minX)}, ${float(minZ)} ) ) / ${float(cell)}, vec2( 0.0 ), vec2( ${float(cols - 1)}, ${float(rows - 1)} ) );
}
float hillAt( vec2 place ) {
	vec2 g = hillGrid( place );
	ivec2 c = min( ivec2( g ), ivec2( ${cols - 2}, ${rows - 2} ) );
	vec2 f = g - vec2( c );
	float a = texelFetch( hillHeights, c, 0 ).r;
	float b = texelFetch( hillHeights, c + ivec2( 1, 0 ), 0 ).r;
	float l = texelFetch( hillHeights, c + ivec2( 0, 1 ), 0 ).r;
	float r = texelFetch( hillHeights, c + ivec2( 1, 1 ), 0 ).r;
	if ( ( ( c.x + c.y ) & 1 ) == 0 ) return f.x > f.y ? a + f.x * ( b - a ) + f.y * ( r - b ) : a + f.y * ( l - a ) + f.x * ( r - l );
	return f.x + f.y < 1.0 ? a + f.x * ( b - a ) + f.y * ( l - a ) : r + ( 1.0 - f.x ) * ( l - r ) + ( 1.0 - f.y ) * ( b - r );
}
vec2 hillSlope( vec2 place ) {
	return texture2D( hillSlopes, ( hillGrid( place ) / ${float(SLOPE_STEP)} + 0.5 ) / vec2( ${float(w)}, ${float(d)} ) ).rg;
}
`;
}

/** Replaces `find`, which must be there exactly once: a new three.js that words it otherwise is caught here. */
function swap(text: string, find: string, by: string, where: string): string {
  if (text.split(find).length !== 2) throw new Error(`hillShader: three.js ${THREE.REVISION} has changed ${where}; "${find}" is not there once`);
  return text.replace(find, () => by);
}

/** The changed pieces, from three.js's own. */
export function hillChunks(hills: Hills, chunks: Record<string, string> = THREE.ShaderChunk as unknown as Record<string, string>): Record<string, string> {
  const line = 'mvPosition = modelViewMatrix * mvPosition;';
  return {
    clipping_planes_pars_vertex: hillGlsl(hills) + chunks.clipping_planes_pars_vertex,
    normal_pars_vertex: swap(chunks.normal_pars_vertex, 'varying vec3 vNormal;', '#define HILL_NORMAL\n\tvarying vec3 vNormal;', 'normal_pars_vertex'),
    // viewMatrix[ 1 ] is "up" as the eye sees it, [ 0 ] and [ 2 ] the two ways along the ground.
    // Shadows: the sun draws its picture of the raised town, so where a vertex is in it must be raised too.
    shadowmap_vertex: swap(
      chunks.shadowmap_vertex,
      'shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );',
      'shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 ) + vec4( 0.0, hillAt( worldPosition.xz ), 0.0, 0.0 );',
      'shadowmap_vertex',
    ),
    project_vertex: swap(
      chunks.project_vertex,
      line,
      /* glsl */ `#ifdef HILLS
	vec2 hillPlace = ( modelMatrix * mvPosition ).xz;
#endif
${line}
#ifdef HILLS
	mvPosition.xyz += viewMatrix[ 1 ].xyz * hillAt( hillPlace );
	#ifdef HILL_NORMAL
		vec2 hillLean = hillSlope( hillPlace );
		vNormal = normalize( vNormal - ( viewMatrix[ 0 ].xyz * hillLean.x + viewMatrix[ 2 ].xyz * hillLean.y ) * dot( vNormal, viewMatrix[ 1 ].xyz ) );
	#endif
#endif`,
      'project_vertex',
    ),
  };
}

function patchShaders(hills: Hills): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  Object.assign(chunks, hillChunks(hills));
  // The sky is a 1 m box three.js keeps round the camera's own, level, place. The raised view would look at it from
  // outside, so it is drawn by which way the eye is turned alone.
  const sky = THREE.ShaderLib.backgroundCube;
  sky.vertexShader = swap(
    sky.vertexShader,
    '#include <project_vertex>',
    'vec4 mvPosition = vec4( mat3( viewMatrix ) * transformed, 1.0 );\n\tgl_Position = projectionMatrix * mvPosition;',
    'the sky shader',
  );
  for (const [name, lib] of Object.entries(THREE.ShaderLib) as [string, { uniforms: Record<string, THREE.IUniform>; vertexShader: string }][]) {
    // not the sky's: see above
    if (!lib.vertexShader.includes('#include <clipping_planes_pars_vertex>')) continue;
    Object.assign(lib.uniforms, hillUniforms);
    // a sprite has no vertices of its own to raise: the point it hangs from is
    if (name === 'sprite') {
      const line = 'vec4 mvPosition = modelViewMatrix[ 3 ];';
      lib.vertexShader = swap(lib.vertexShader, line, `${line}\n\tmvPosition.xyz += viewMatrix[ 1 ].xyz * hillAt( modelMatrix[ 3 ].xz );`, 'the sprite shader');
    }
  }
}

/**
 * Every test of "is this in view" in three.js ends at Frustum.intersectsSphere, meshes, instances and sprites alike.
 * While a picture is being drawn, the sphere is first moved to where the ground under it puts it.
 */
function patchCulling(): void {
  const level = THREE.Frustum.prototype.intersectsSphere;
  const raised = new THREE.Sphere();
  THREE.Frustum.prototype.intersectsSphere = function (sphere: THREE.Sphere): boolean {
    if (!raising) return level.call(this, sphere);
    raiseSphere(raising, sphere, raised);
    return level.call(this, raised);
  };
}

/** A sphere that holds everything in `sphere` once each part is raised by the ground under it. */
export function raiseSphere(hills: Hills, sphere: THREE.Sphere, out: THREE.Sphere): void {
  const { x, y, z } = sphere.center;
  const r = sphere.radius;
  out.center.copy(sphere.center);
  if (r < SMALL) {
    out.center.y = y + hills.at(x, z);
    out.radius = r * (1 + STEEPEST);
    return;
  }
  const { low, high } = hills.range(x, z, r);
  out.center.y = y + (low + high) / 2;
  out.radius = r + (high - low) / 2;
}

/** Spheres under this (m) are raised by the ground at their middle, and grown as if it were this steep on every side. */
const SMALL = 8;
const STEEPEST = 0.75;
