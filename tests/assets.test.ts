// The real assets (docs/assets.md): every file the code names is there, the props model has every mesh the game
// asks for, windows and doors follow what a building is, and the props stand where they belong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';
import { PHOTOS, SHEETS } from '../src/scene/nature.ts';
import { doorFor, OPENING_CELLS, openingUv, windowFor } from '../src/scene/openings.ts';
import { PROP_MODELS, type PropName, type PropPlacement } from '../src/scene/realProps.ts';
import { SKY_PHOTO } from '../src/scene/sky.ts';
import { TERRAIN } from '../src/scene/terrainData.ts';

const pub = (path: string) => new URL(`../public/${path}`, import.meta.url);

test('every texture, sky, land and model file the code names is in public/', () => {
  const files = [
    ...Object.values(PHOTOS).flatMap((p) => [`${p.folder}diff.jpg`, `${p.folder}nor.jpg`]),
    ...Object.values(SHEETS).flatMap((s) => [`${s.folder}diff.jpg`, `${s.folder}nor.jpg`]),
    'textures/red_laterite_soil_stones/diff.jpg',
    'textures/red_laterite_soil_stones/nor.jpg',
    'textures/openings/atlas.jpg',
    SKY_PHOTO.url,
    TERRAIN.heights,
    TERRAIN.satellite,
    'models/props.glb',
    'models/props-atlas.jpg',
    'models/r8.glb',
    'models/gt500.glb',
    'models/bus.glb',
  ];
  for (const f of files) assert.ok(existsSync(pub(f)), `missing public/${f}`);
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
scene.traverse((o) => {
  if (o.name.endsWith('(placements)')) placed.push(...(o.userData.props as typeof placed));
});

test('the street has its real props: chairs, gallons, pots, gas, crates, stools, produce', () => {
  const count = (n: PropName) => placed.filter((x) => x.name === n).length;
  for (const n of ['chair', 'gallon', 'pot', 'gas', 'crate', 'stool', 'onion'] as PropName[]) assert.ok(count(n) > 0, `no ${n} in the world`);
  for (const { name, p } of placed) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), `${name} at a bad place`);
    assert.ok((p.y ?? 0) >= 0 && (p.y ?? 0) < 3, `${name} at height ${p.y}`);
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
