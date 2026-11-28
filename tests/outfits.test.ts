// Each townsperson's own clothes and skin (outfits.ts): which bones carry the top and the bottom, how skin is told
// apart from cloth in a texture, and that looks are drawn from the student palettes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { boneZone, skinness, pickLook, addZones, TOPS, BOTTOMS, SKINS, encodeLook, decodeLook, lookOf, randomPlayerLook, type PlayerLook } from '../src/outfits.ts';

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

test('the spine and arms carry the top, the hips and legs the bottom; head, hands and feet keep their own', () => {
  for (const b of ['Bip01_Spine', 'Bip01_Spine2', 'Bip01_Neck', 'Bip01_L_Clavicle', 'Bip01_R_UpperArm', 'Bip01_L_Forearm']) {
    assert.equal(boneZone(b), 'top', b);
  }
  for (const b of ['Bip01_Pelvis', 'Bip01_L_Thigh', 'Bip01_R_Calf']) assert.equal(boneZone(b), 'bottom', b);
  for (const b of ['Bip01_Head', 'Bip01_L_Hand', 'Bip01_R_Finger21', 'Bip01_L_Foot', 'Bip01_R_Toe0', 'Bip01_MJaw']) {
    assert.equal(boneZone(b), null, b);
  }
});

test('skin, dark or light, reads as skin; grey, black, denim and a red shirt do not', () => {
  for (const s of ['#5a3826', '#3d2418', '#8c5d3c', '#e6bfa8', '#b07050']) assert.ok(skinness(...rgb(s)) > 0.8, `skin ${s}`);
  for (const c of ['#808080', '#111111', '#2f4a6d', '#6f8fb3', '#c0392b', '#f2f0ea', '#1e7a4c']) {
    assert.ok(skinness(...rgb(c)) < 0.2, `cloth ${c}`);
  }
});

test('lips count as skin only on the face', () => {
  const lips = rgb('#b06060');
  assert.ok(skinness(...lips, true) > 0.8);
  assert.ok(skinness(...lips) < 0.2);
});

test('a look is drawn from the palettes, the same seed gives the same look, and most people wear dyed clothes', () => {
  const seeded = (seed: number) => {
    let s = seed;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  };
  const hexes = (list: readonly string[]) => new Set(list.map((h) => new THREE.Color(h).getHex()));
  const tops = hexes(TOPS);
  const bottoms = hexes(BOTTOMS);
  const skins = hexes(SKINS);
  const r = seeded(7);
  let dyed = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 400; i++) {
    const look = pickLook(r);
    assert.ok(tops.has(look.top.getHex()), 'top from TOPS');
    assert.ok(bottoms.has(look.bottom.getHex()), 'bottom from BOTTOMS');
    assert.ok(skins.has(look.skin.getHex()), 'skin from SKINS');
    if (look.dye > 0) dyed++;
    seen.add(look.top.getHex() * 31 + look.bottom.getHex());
  }
  assert.ok(dyed > 240 && dyed < 360, `${dyed} of 400 dyed`);
  assert.ok(seen.size > 60, `${seen.size} different top+bottom pairs`);
  const a = pickLook(seeded(3));
  const b = pickLook(seeded(3));
  assert.equal(a.top.getHex(), b.top.getHex());
  assert.equal(a.bottom.getHex(), b.bottom.getHex());
});

test('zones follow the skin weights: a vertex half on the spine and half on the pelvis is half top, half bottom', () => {
  const names = ['Bip01_Pelvis', 'Bip01_Spine', 'Bip01_L_Thigh', 'Bip01_Head', 'Bip01_L_Hand'];
  const bones = names.map((n) => Object.assign(new THREE.Bone(), { name: n }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(4 * 3).fill(0), 3));
  // vertex 0: all spine; 1: half spine, half pelvis; 2: all thigh; 3: head and hand
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 4, 0, 0], 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.7, 0.3, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
  mesh.bind(new THREE.Skeleton(bones));
  addZones(mesh);
  const z = g.getAttribute('zone');
  const at = (i: number) => [z.getX(i), z.getY(i)].map((v) => Math.round(v * 100) / 100);
  assert.deepEqual(at(0), [1, 0]);
  assert.deepEqual(at(1), [0.5, 0.5]);
  assert.deepEqual(at(2), [0, 1]);
  assert.deepEqual(at(3), [0, 0]);
  addZones(mesh); // a second wearer of the same geometry changes nothing
  assert.equal(g.getAttribute('zone'), z);
});

test("a player's own look (skin, top, bottom, own clothes or dyed) is kept as a short code and read back", () => {
  const look: PlayerLook = { skin: 2, top: 5, bottom: 1, dye: true };
  assert.deepEqual(decodeLook(encodeLook(look)), look);
  const own: PlayerLook = { skin: 0, top: 0, bottom: 7, dye: false };
  assert.deepEqual(decodeLook(encodeLook(own)), own);
  assert.ok(encodeLook(look).length <= 16, 'short enough to send to the other players');
  for (const bad of [null, '', 'junk', '1.2', '9.0.0.1', '0.99.0.1', '0.0.-1.1', '0.0.0.2', '1.5.2.1.4', 7, {}]) {
    assert.equal(decodeLook(bad), null, String(bad));
  }
});

test("a player's look becomes the colours the outfit shader wears", () => {
  const l = lookOf({ skin: 3, top: 8, bottom: 2, dye: true });
  assert.equal(l.skin.getHexString(), new THREE.Color(SKINS[3]).getHexString());
  assert.equal(l.top.getHexString(), new THREE.Color(TOPS[8]).getHexString());
  assert.equal(l.bottom.getHexString(), new THREE.Color(BOTTOMS[2]).getHexString());
  assert.equal(l.dye, 1);
  assert.equal(lookOf({ skin: 3, top: 8, bottom: 2, dye: false }).dye, 0, 'own clothes: not dyed');
});

test('a random player look is always a valid one', () => {
  let s = 7;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 200; i++) {
    const l = randomPlayerLook(r);
    assert.deepEqual(decodeLook(encodeLook(l)), l);
  }
});
