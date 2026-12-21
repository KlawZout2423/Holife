// The look of the picture: how bright the light is taken, and how it is turned into colours on the screen.
//
// three.js's filmic curve (ACES) pulls bright colours towards white, so a sunny town of pale walls came out chalky. This
// one keeps their colour: a filmic curve on each channel, more contrast about mid grey, a little more colour than the
// camera saw, and warm lights over cool shade, as a game (or a film) is graded. Every material runs it in its own
// shader, the sky too; nothing is drawn twice.
import * as THREE from 'three';

export const LOOK = {
  /** How bright the light is taken by day. */
  exposure: 0.68,
  /** Contrast about mid grey. */
  contrast: 1.08,
  /** Colour: 1 is what the light made. The strongest colours (grass, signs) get less of the extra. */
  colour: 1.25,
  /** Warm lights and cool shade: how far red and blue are pulled apart. */
  warmth: 0.03,
  /** After dark the eye opens up: this many times the day's exposure at full night. */
  night: 2.1,
  /** In a room, out of the sun, it opens up too. */
  indoors: 1.45,
} as const;

const n = (v: number) => v.toFixed(5);

/** The curve in GLSL, in the place three.js leaves for one's own (CustomToneMapping). `toneMappingExposure` is declared there. */
export function lookGlsl(look: typeof LOOK = LOOK): string {
  return /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
	vec3 c = 0.18 * pow( max( color * toneMappingExposure, vec3( 1e-6 ) ) / 0.18, vec3( ${n(look.contrast)} ) );
	c = ( c * ( 2.51 * c + 0.03 ) ) / ( c * ( 2.43 * c + 0.59 ) + 0.14 );
	float light = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	float most = max( c.r, max( c.g, c.b ) );
	float strong = ( most - min( c.r, min( c.g, c.b ) ) ) / max( most, 1e-4 );
	c = light + ( c - light ) * mix( ${n(look.colour)}, 1.0, strong * strong );
	c *= mix( vec3( ${n(1 - look.warmth)}, 1.0, ${n(1 + look.warmth)} ), vec3( ${n(1 + look.warmth)}, 1.0, ${n(1 - look.warmth)} ), light );
	return clamp( c, 0.0, 1.0 );
}`;
}

const BLANK = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** Gives the renderer the game's look. Call before anything is compiled. */
export function setLook(renderer: THREE.WebGLRenderer): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  if (chunks.tonemapping_pars_fragment.includes(BLANK)) chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace(BLANK, () => lookGlsl());
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = LOOK.exposure;
}

/** The eye getting used to the light: follows the time of day at once, and stepping in or out of a room over a second or so. */
export class Exposure {
  private room = 1;

  /** The exposure now. `darkness` 0..1 (dayclock.ts); `inside` a building. */
  update(dt: number, darkness: number, inside: boolean): number {
    const want = inside ? 1 + (LOOK.indoors - 1) * (1 - darkness) : 1;
    this.room += (want - this.room) * (1 - Math.exp(-2.5 * dt));
    return LOOK.exposure * (1 + (LOOK.night - 1) * darkness) * this.room;
  }
}
