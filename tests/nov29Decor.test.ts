// The eighteen unique 29 November tevy.dev GLBs still used are baked into one budgeted, plain GLB. This checks the real file:
// exact families, one embedded atlas per family, triangle ceilings, and no compressed-extension leftovers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildNov29Decor, NOV29_BUDGETS, NOV29_PLACEMENTS, NOV29_URL, NOV29_USABLE_SPOTS } from '../src/scene/nov29Decor.ts';
import { STOPS, polyCentreX } from '../src/busRoute.ts';
import { APPROACH, BOUNDS } from '../src/scene/layout.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { INSIDE } from '../src/scene/interiors.ts';
import { OSM_PITCHES } from '../src/scene/osmData.ts';

interface GLBJson {
  buffers?: { uri?: string }[];
  images?: { uri?: string; bufferView?: number }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  meshes?: { primitives: { indices?: number; attributes: { POSITION: number }; material?: number }[] }[];
  nodes?: { name: string; mesh?: number }[];
  accessors?: { count: number; min?: number[]; max?: number[] }[];
  animations?: unknown[];
  cameras?: unknown[];
  skins?: unknown[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  extensions?: { KHR_lights_punctual?: { lights?: unknown[] } };
}

const file = readFileSync(new URL(`../public/${NOV29_URL}`, import.meta.url));
assert.equal(file.toString('ascii', 0, 4), 'glTF', 'not a GLB');
const jsonLength = file.readUInt32LE(12);
const glb = JSON.parse(file.toString('utf8', 20, 20 + jsonLength)) as GLBJson;

test('the eighteen downloaded families are in one small plain GLB under their triangle budgets', () => {
  assert.ok(file.length > 0 && file.length < 20_000_000, `${file.length} bytes is outside the mobile budget`);
  const nodes = glb.nodes ?? [];
  const meshes = glb.meshes ?? [];
  const accessors = glb.accessors ?? [];
  const byName = new Map(nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, meshes[n.mesh!]]));
  assert.deepEqual([...byName.keys()].sort(), Object.keys(NOV29_BUDGETS).sort(), 'the GLB has exactly the placed families');

  const triangles = (primitive: GLBJson['meshes'][0]['primitives'][0]): number =>
    Math.floor((accessors[primitive.indices ?? primitive.attributes.POSITION]?.count ?? 0) / 3);
  for (const [name, budget] of Object.entries(NOV29_BUDGETS)) {
    const mesh = byName.get(name);
    assert.ok(mesh, `${name} is missing from the GLB`);
    const count = mesh.primitives.reduce((sum, p) => sum + triangles(p), 0);
    assert.ok(count > 0 && count <= budget, `${name}: ${count} triangles, budget ${budget}`);
    assert.equal(mesh.primitives.length, 1, `${name} should have one baked material, not a draw call per part`);
    assert.notEqual(mesh.primitives[0].material, undefined, `${name} has no atlas material`);
  }
});

test('every atlas image and buffer is embedded (Meshopt/WebP/KTX2 decoded by shared GLTFLoader)', () => {
  for (const b of glb.buffers ?? []) assert.equal(b.uri, undefined, 'an external buffer URI would break the offline game');
  const images = glb.images ?? [];
  assert.ok(images.length >= Object.keys(NOV29_BUDGETS).length, 'each family needs a baked atlas');
  for (const image of images) {
    assert.equal(image.uri, undefined, 'an external image URI would break the offline game');
    assert.notEqual(image.bufferView, undefined, 'the atlas is not packed into the GLB');
  }
  const textures = new Set((glb.materials ?? []).map((m) => m.pbrMetallicRoughness?.baseColorTexture?.index));
  assert.equal(textures.size, Object.keys(NOV29_BUDGETS).length, 'one diffuse atlas per family');
  assert.ok(!textures.has(undefined), 'a material has no baked diffuse atlas');
  assert.deepEqual(glb.animations ?? [], [], 'decorative copies need no animation');
  assert.deepEqual(glb.cameras ?? [], [], 'decorative copies need no camera');
  assert.deepEqual(glb.skins ?? [], [], 'decorative copies need no skin');
  assert.equal(glb.extensions?.KHR_lights_punctual?.lights?.length ?? 0, 0, 'decorative copies need no light');
});

const SILENT_KEYS = [
  'solid', 'solidRings', 'occluders', 'seats', 'indoors', 'floor', 'ground', 'surface', 'paint',
  'fixtures', 'lamps', 'nightGlow', 'treesOut', 'props', 'vehicles', 'kekes', 'bikes', 'fronts',
  'plan', 'model', 'rig', 'scopedEnvironment', 'stage1EnvBase', 'hlLook',
] as const;
/** These live against an existing floor or counter; only the others need road/gate clearance. */
const INTERIOR_FAMILIES = new Set([
  'movingBoxes', 'cornerSofa', 'cubiclePod', 'doubleBed', 'groceryShelves',
  'laserPrinter', 'produceDisplay', 'wallClock',
]);
const placement = (mesh: string) => {
  const found = NOV29_PLACEMENTS.filter((p) => p.mesh === mesh);
  assert.equal(found.length, 1, `${mesh} should have exactly one visual copy`);
  return found[0];
};

test('the runtime holder is an empty, silent placement list in Node', () => {
  const scene = new THREE.Scene();
  buildNov29Decor(scene);
  const holder = scene.getObjectByName('29 November downloaded decoration (visual copies)') as THREE.Object3D | undefined;
  assert.ok(holder, 'the placement holder is in the scene');
  assert.equal(holder.children.length, 0, 'Node adds no mesh, so the copies add no collider or seat');
  assert.equal(holder.userData.decor, NOV29_PLACEMENTS, 'the holder exposes only the placement data');
  for (const key of SILENT_KEYS) assert.equal(holder.userData[key], undefined, `${key} must stay with the world kit`);
});

test('every family has one finite visual placement and no gameplay metadata', () => {
  assert.deepEqual([...new Set(NOV29_PLACEMENTS.map((p) => p.mesh))].sort(), Object.keys(NOV29_BUDGETS).sort());
  assert.equal(NOV29_PLACEMENTS.length, Object.keys(NOV29_BUDGETS).length, 'no duplicate visual copy of the shelter or goal');
  for (const p of NOV29_PLACEMENTS) {
    assert.ok([p.x, p.y, p.z, p.rotY].every(Number.isFinite), `${p.mesh} at a bad pose`);
    assert.ok(p.scale === undefined || (Number.isFinite(p.scale) && p.scale > 0), `${p.mesh} has a bad scale`);
    for (const key of SILENT_KEYS) assert.equal((p as Record<string, unknown>)[key], undefined, `${p.mesh} writes ${key}`);
  }
  const spots = NOV29_PLACEMENTS.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  assert.equal(new Set(spots).size, spots.length, 'two families are stacked at the same spot');
});

test('street copies stand off roads, inside BOUNDS and clear of the gate approach', () => {
  const roads = allRoads();
  for (const p of NOV29_PLACEMENTS) {
    assert.ok(p.x >= BOUNDS.minX && p.x <= BOUNDS.maxX && p.z >= BOUNDS.minZ && p.z <= BOUNDS.maxZ, `${p.mesh} is outside BOUNDS`);
    assert.ok(!(p.z > -2 && p.z < 56 && Math.abs(p.x) < 10.5), `${p.mesh} is in the gate approach`);
    if (p.mesh === 'drainChannel') {
      const off = roadDistance(roads, p.x, p.z); // a lid over the gutter, which runs 0.4 m off the tarmac
      assert.ok(off > 0.3 && off < 0.5, `the drain's cover is ${off.toFixed(2)} m off the road, not over the gutter`);
    } else if (!INTERIOR_FAMILIES.has(p.mesh)) {
      assert.ok(roadDistance(roads, p.x, p.z) > 1, `${p.mesh} is on a mapped road`);
    } else {
      assert.ok(Number.isFinite(p.y) && p.y > 0, `${p.mesh} is not on a floor`);
    }
  }
});

test('the big copies are based on real ground and the baked apartment has its base at y=0', () => {
  const apartment = placement('apartmentBlock');
  assert.ok(Math.abs(apartment.y) < 1e-9, 'the apartment is not recentred to ground');
  const mesh = (glb.nodes ?? []).find((n) => n.name === 'apartmentBlock')!.mesh!;
  const primitive = (glb.meshes ?? [])[mesh].primitives[0];
  const pos = (glb.accessors ?? [])[primitive.attributes.POSITION];
  assert.ok(Math.abs(pos.min![1]) < 0.01 && pos.max![1]! > 20, 'the baked apartment still floats at its authored height');
  const flat = (glb.nodes ?? []).find((n) => n.name === 'footballPitch')!.mesh!;
  const flatPos = (glb.accessors ?? [])[(glb.meshes ?? [])[flat].primitives[0].attributes.POSITION];
  assert.ok(flatPos.max![1]! - flatPos.min![1]! < 0.01, 'the football pitch copy is still a 3-D slab');
  const pitch = placement('footballPitch');
  assert.equal(pitch.floor, undefined);
  assert.equal(pitch.ground, undefined);
});

test('the existing OSM pitch, Mirage stop and enterable interiors anchor the copies', () => {
  const ring = OSM_PITCHES[0].ring;
  const cx = (ring[0] + ring[2] + ring[4] + ring[6]) / 4;
  const cz = (ring[1] + ring[3] + ring[5] + ring[7]) / 4;
  const pitch = placement('footballPitch');
  assert.ok(Math.hypot(pitch.x - cx, pitch.z - cz) < 0.01, 'the flat pitch is not centred on the OSM ring');
  const goal = placement('footballGoal');
  assert.ok(Math.hypot(goal.x - cx, goal.z - cz) > 30 && Math.hypot(goal.x - cx, goal.z - cz) < 50, 'the visual goal is not beside its pitch');

  const shelter = placement('glassShelter');
  const fromStop = Math.hypot(shelter.x - STOPS.mirage.x, shelter.z - STOPS.mirage.z);
  assert.ok(Math.abs(fromStop - (9 / 2 + APPROACH.shoulder)) < 0.01, "the shelter is off the Mawuli School stop's shoulder");
  assert.equal(STOPS.mirage.name, 'Mawuli School', 'the stop is at Mawuli School on Sogakofe Road');

  const office = placement('cubiclePod');
  const printer = placement('laserPrinter');
  const clock = placement('wallClock');
  for (const p of [office, printer, clock]) assert.ok(Math.abs(p.y - INSIDE.floor) < 3, 'an office detail left its floor');
  assert.ok(clock.y > INSIDE.floor + 1.5, 'the wall clock is not hung above the floor');
  const shop = placement('movingBoxes');
  assert.ok(shop.z > APPROACH.shopStrip.fromZ && shop.z < APPROACH.shopStrip.toZ, 'shop stock is outside the enterable strip');
});

test('usable colliders, seats, and interactive interior spots are registered so players cannot walk through furniture', () => {
  const scene = new THREE.Scene();
  buildNov29Decor(scene);
  const usable = scene.getObjectByName('29 November usable colliders & seats') as THREE.Object3D | undefined;
  assert.ok(usable, 'usable collider & seat node exists');
  const rings = usable.userData.solidRings as number[][] | undefined;
  const seats = usable.userData.seats as { x: number; y: number; z: number; yaw: number }[] | undefined;
  assert.ok(rings && rings.length >= 10, `expected solid footprints, got ${rings?.length}`);
  assert.ok(seats && seats.length >= 5, `expected usable seats on sofa/bed/cubicle/shelter, got ${seats?.length}`);
  assert.ok(NOV29_USABLE_SPOTS.some((s) => s.kind === 'bed'), 'usable bed spot');
  assert.ok(NOV29_USABLE_SPOTS.some((s) => s.kind === 'shop-shelf'), 'usable shop shelf spots');
  assert.ok(NOV29_USABLE_SPOTS.some((s) => s.kind === 'printer'), 'usable office printer spot');
});
