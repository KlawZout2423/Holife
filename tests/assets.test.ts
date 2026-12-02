// The real assets (docs/assets.md): every file the code names is there, the props model has every mesh the game
// asks for, windows and doors follow what a building is, and the props stand where they belong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { buildWorld } from '../src/world.ts';
import { allRoads, roadDistance } from '../src/scene/grounds.ts';
import { PHOTOS, SHEETS } from '../src/scene/nature.ts';
import { doorFor, OPENING_CELLS, openingUv, windowFor } from '../src/scene/openings.ts';
import { NEW_27_28_PROPS, PROP_MODELS, type PropName, type PropPlacement } from '../src/scene/realProps.ts';
import { DETAILS_URL } from '../src/scene/downloadedDetails.ts';
import { NOV29_URL } from '../src/scene/nov29Decor.ts';
import { SCOPED_ENVIRONMENTS } from '../src/scene/scopedEnvironments.ts';
import { SKY_PHOTO } from '../src/scene/sky.ts';
import { TERRAIN } from '../src/scene/terrainData.ts';
import { CHARACTER_URL, GESTURE_URL, VEHICLE_GESTURE_URL } from '../src/character.ts';
import { CROWD_MODELS } from '../src/crowdView.ts';
import { AVATAR_OPTIONS } from '../src/network/identity.ts';

const pub = (path: string) => new URL(`../public/${path}`, import.meta.url);

test('every texture, sky, land and model file the code names is in public/', () => {
  const files = [
    ...Object.values(PHOTOS).flatMap((p) => [`${p.folder}diff.jpg`, `${p.folder}nor.jpg`]),
    ...Object.values(SHEETS).flatMap((s) => [`${s.folder}diff.jpg`, `${s.folder}nor.jpg`]),
    'textures/red_laterite_soil_stones/diff.jpg',
    'textures/red_laterite_soil_stones/nor.jpg',
    'textures/gravelly_sand/diff.jpg',
    'textures/gravelly_sand/nor.jpg',
    'textures/asphalt_02/diff.jpg',
    'textures/asphalt_02/nor.jpg',
    ...Object.values(SCOPED_ENVIRONMENTS),
    'textures/openings/atlas.jpg',
    SKY_PHOTO.url,
    TERRAIN.heights,
    TERRAIN.satellite,
    'models/props.glb',
    'models/props-atlas.png',
    'models/r8.glb',
    'models/gt500.glb',
    'models/bus.glb',
    'models/motorbike.glb',
    DETAILS_URL,
    NOV29_URL,
    CHARACTER_URL,
    GESTURE_URL,
    VEHICLE_GESTURE_URL,
    ...AVATAR_OPTIONS.map((a) => a.url),
    ...CROWD_MODELS.map((m) => m.url),
  ];
  for (const f of files) assert.ok(existsSync(pub(f)), `missing public/${f}`);
  for (const f of new Set(files.filter((f) => f.endsWith('.glb')))) {
    const glb = readFileSync(pub(f));
    assert.equal(glb.toString('ascii', 0, 4), 'glTF', `invalid GLB header for ${f}`);
  }
});

test('the two scoped HDRIs are small readable EXRs, and the world never sets scene.environment', () => {
  for (const [kind, url] of Object.entries(SCOPED_ENVIRONMENTS)) {
    const buf = readFileSync(pub(url));
    assert.ok(buf.length < 2_000_000, `${kind}: ${buf.length} bytes is too big for the low-end budget`);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const exr = new EXRLoader().parse(ab);
    assert.equal(exr.width, 512, kind);
    assert.equal(exr.height, 256, kind);
  }
  assert.equal(scene.environment, null, 'the real Ho sky stays the background; only opt-in materials get an env map');
});

test('props.glb has a mesh for every prop the game places, and nothing it does not', () => {
  const glb = readFileSync(pub('models/props.glb'));
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)) as { meshes: { name: string }[]; nodes: { name: string; mesh?: number }[] };
  const names = new Set(json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name));
  const wanted = new Set(Object.values(PROP_MODELS).map((m) => m.mesh));
  for (const m of wanted) assert.ok(names.has(m), `props.glb has no ${m}`);
  for (const n of names) assert.ok(wanted.has(n), `props.glb ships ${n}, which nothing places`);
});

test('window and door pictures map inside their own atlas cells', () => {
  for (const kind of Object.keys(OPENING_CELLS) as (keyof typeof OPENING_CELLS)[]) {
    const uv = openingUv(kind);
    assert.equal(uv.length, 8);
    for (const v of uv) assert.ok(v >= 0 && v <= 1, `${kind}: ${v}`);
    const [x, , w] = OPENING_CELLS[kind];
    assert.ok(Math.abs(uv[0] - (x + w) / 2048) < 1e-9 && Math.abs(uv[2] - x / 2048) < 1e-9, `${kind}: u`);
  }
});

test('windows and doors follow what a building is: campus blocks, older houses, newer houses', () => {
  for (let id = 1; id < 400; id++) {
    assert.equal(windowFor(id, true, true), 'campus');
    assert.notEqual(windowFor(id, false, false), 'sliding', 'an older house with sliding windows');
    assert.notEqual(windowFor(id, false, true), 'shutter', 'a newer house with wooden shutters');
    assert.notEqual(windowFor(id, false, false), 'campus');
    assert.equal(doorFor(id, true).kind, 'double');
    assert.notEqual(doorFor(id, false).kind, 'double');
  }
});

const scene = new THREE.Scene();
const world = buildWorld(scene);
const placed: { name: PropName; p: PropPlacement }[] = [];
const streetPlaced: typeof placed = [];
scene.traverse((o) => {
  if (!o.name.endsWith('(placements)')) return;
  const items = o.userData.props as typeof placed;
  placed.push(...items);
  if (o.name === 'street props (placements)') streetPlaced.push(...items);
});

test('the street has its real props: chairs, gallons, pots, gas, crates, stools, produce', () => {
  const count = (n: PropName) => streetPlaced.filter((x) => x.name === n).length;
  for (const n of ['chair', 'gallon', 'pot', 'gas', 'crate', 'stool', 'onion'] as PropName[]) assert.ok(count(n) > 0, `no ${n} in the street`);
  for (const { name, p } of streetPlaced) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), `${name} at a bad place`);
    assert.ok((p.y ?? 0) >= 0 && (p.y ?? 0) < 3, `${name} at height ${p.y}`);
  }
});

test('all 12 downloaded 27–28 props are placed off the road and out of the gate lanes', () => {
  const count = (n: PropName) => placed.filter((x) => x.name === n).length;
  for (const n of NEW_27_28_PROPS) assert.ok(count(n) > 0, `no ${n} in the world`);
  // RealProps only bakes visuals: it adds no b.blocks entry, seat or ground-height record. These are the pieces big
  // enough to matter if that ever changes, and the gate test keeps both carriageways and the pedestrian gates clear.
  const large = new Set<PropName>(['crate2', 'shutter', 'rim', 'coveredCar', 'airduct', 'fence', 'pillows']);
  const roads = allRoads();
  for (const { name, p } of placed.filter((x) => large.has(x.name))) {
    assert.ok(roadDistance(roads, p.x, p.z) > 1, `${name} at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) is on a road`);
    assert.ok(!(p.z > -2 && p.z < 56 && Math.abs(p.x) < 10.5), `${name} is in the gate approach`);
  }
});

test('every plastic chair is a place to sit, at the same spot', () => {
  for (const { p } of placed.filter((x) => x.name === 'chair')) {
    const seat = world.seats.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 0.05);
    assert.ok(seat, `chair at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) has no seat`);
  }
});

test('stools are as high as their seats, and produce sits on the tables, not the ground', () => {
  const stoolTop = PROP_MODELS.stool.size[1];
  for (const { p } of placed.filter((x) => x.name === 'stool')) {
    assert.ok(world.seats.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 0.05 && Math.abs(s.y - stoolTop) < 1e-6), `stool at (${p.x}, ${p.z})`);
  }
  for (const { name, p } of placed.filter((x) => ['onion', 'sweetPotato', 'citrus', 'avocado'].includes(x.name))) {
    assert.ok((p.y ?? 0) > 0.7, `${name} on the ground at (${p.x}, ${p.z})`);
  }
});
