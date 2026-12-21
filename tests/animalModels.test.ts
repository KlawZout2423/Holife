// The goat, hen and dog models (tools/build_animals.mjs): real size, standing on the ground and facing +z as everything
// in the game does, with a walk whose feet keep pace with the ground and, for the goat and hen, a mouth that reaches it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ANIMALS, type AnimalKind } from '../src/animals.ts';
import { animalGltf } from './animalGltf.ts';

const KINDS = Object.keys(ANIMALS) as AnimalKind[];
/** Real sizes (m): how tall and how long, nose to tail. */
const SIZE: Record<AnimalKind, { tall: [number, number]; long: [number, number] }> = {
  goat: { tall: [0.55, 0.7], long: [0.8, 1.05] }, // a West African dwarf goat, horns included
  hen: { tall: [0.3, 0.42], long: [0.28, 0.42] },
  dog: { tall: [0.5, 0.7], long: [0.95, 1.25] }, // ears up, tail straight out
};

/** m: how high each foot comes up as it swings forward, at the least. */
const LIFT: Record<AnimalKind, number> = { goat: 0.03, hen: 0.015, dog: 0.02 };

interface Model {
  root: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  clips: Map<string, THREE.AnimationClip>;
  triangles: number;
}

const models = new Map<AnimalKind, Promise<Model>>();
function model(kind: AnimalKind): Promise<Model> {
  const load = async (): Promise<Model> => {
    const gltf = await animalGltf(kind);
    const found: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && found.push(o as THREE.SkinnedMesh));
    assert.equal(found.length, 1, `${kind}: one body, one draw`);
    return { root: gltf.scene, mesh: found[0], clips: new Map(gltf.animations.map((c) => [c.name, c])), triangles: found[0].geometry.index!.count / 3 };
  };
  if (!models.has(kind)) models.set(kind, load());
  return models.get(kind)!;
}

/** Every vertex in the world with `clip` at `t` of its length (0..1), as [x, y, z, ...]. */
function pose(m: Model, clip: string, t: number): Float64Array {
  const c = m.clips.get(clip);
  assert.ok(c, `no ${clip} clip`);
  const mixer = new THREE.AnimationMixer(m.root);
  mixer.clipAction(c).play();
  mixer.setTime(Math.min(t, 1 - 1e-6) * c.duration);
  m.root.updateMatrixWorld(true);
  const n = m.mesh.geometry.getAttribute('position').count;
  const out = new Float64Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) m.mesh.getVertexPosition(i, v).applyMatrix4(m.mesh.matrixWorld).toArray(out, i * 3);
  mixer.stopAllAction();
  return out;
}

function span(p: Float64Array, axis: 0 | 1 | 2, only?: readonly number[]): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  const n = only?.length ?? p.length / 3;
  for (let k = 0; k < n; k++) {
    const v = p[(only ? only[k] : k) * 3 + axis];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** The vertices of each foot: what is nearly on the ground when standing, by side and (four-legged) by end. */
function feet(p: Float64Array, kind: AnimalKind): number[][] {
  const groups = new Map<string, number[]>();
  const mid = kind === 'hen' ? 0 : (span(p, 2)[0] + span(p, 2)[1]) / 2;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] > 0.02) continue;
    const key = `${p[i] > 0 ? 'left' : 'right'}${kind === 'hen' ? '' : p[i + 2] > mid ? ' fore' : ' hind'}`;
    groups.set(key, [...(groups.get(key) ?? []), i / 3]);
  }
  return [...groups.values()];
}

for (const kind of KINDS) {
  test(`${kind}: real size, light enough for a laptop, feet on the ground, facing +z`, async () => {
    const m = await model(kind);
    const p = pose(m, 'Idle', 0);
    const [y0, y1] = span(p, 1);
    const [z0, z1] = span(p, 2);
    const s = SIZE[kind];
    assert.ok(y1 - y0 >= s.tall[0] && y1 - y0 <= s.tall[1], `${(y1 - y0).toFixed(2)} m tall`);
    assert.ok(z1 - z0 >= s.long[0] && z1 - z0 <= s.long[1], `${(z1 - z0).toFixed(2)} m long`);
    assert.ok(Math.abs(y0) < 0.012, `stands ${y0.toFixed(3)} m off the ground`);
    assert.ok(m.triangles <= 2600, `${m.triangles} triangles`);
    // The head (the highest thing on all three) is at the front.
    let top = 0;
    for (let i = 0; i < p.length; i += 3) if (p[i + 1] > p[top + 1]) top = i;
    assert.ok(p[top + 2] > (z0 + z1) / 2 + 0.05, `its head is at z ${p[top + 2].toFixed(2)}, between ${z0.toFixed(2)} and ${z1.toFixed(2)}`);
    assert.equal(feet(p, kind).length, kind === 'hen' ? 2 : 4, 'feet on the ground');
  });

  test(`${kind}: walking, its feet push back as fast as the ground goes by, never sink in, and the steps loop`, async () => {
    const m = await model(kind);
    const groups = feet(pose(m, 'Idle', 0), kind);
    const n = 24;
    const frames = Array.from({ length: n + 1 }, (_, k) => pose(m, 'Walk', k / n));
    for (const f of frames) assert.ok(span(f, 1)[0] > -0.022, `sinks ${(-span(f, 1)[0] * 100).toFixed(1)} cm into the ground`);
    for (let i = 0; i < frames[0].length; i++) assert.ok(Math.abs(frames[0][i] - frames[n][i]) < 0.015, 'the last step does not meet the first');
    // Ground covered in one cycle, from each foot while it is down: how far back it goes a frame, times the frames.
    const strides: number[] = [];
    for (const g of groups) {
      const at = frames.map((f) => ({ y: span(f, 1, g)[0], z: g.reduce((s, i) => s + f[i * 3 + 2], 0) / g.length }));
      const back: number[] = [];
      let lift = 0;
      for (let k = 0; k < n; k++) {
        lift = Math.max(lift, at[k].y);
        const dz = at[k + 1].z - at[k].z;
        if (dz < 0 && at[k].y < 0.012 && at[k + 1].y < 0.012) back.push(-dz * n);
      }
      assert.ok(lift > LIFT[kind], `a foot only lifts ${(lift * 100).toFixed(1)} cm: it drags`);
      assert.ok(back.length >= n * 0.3, `a foot is down for ${back.length} of ${n} frames`);
      back.sort((a, b) => a - b);
      strides.push(back[Math.floor(back.length / 2)]);
    }
    const stride = strides.reduce((a, b) => a + b, 0) / strides.length;
    const want = ANIMALS[kind].stride;
    assert.ok(Math.abs(stride - want) < want * 0.2, `the feet cover ${stride.toFixed(3)} m a cycle (${strides.map((s) => s.toFixed(2))}), the game moves it ${want}`);
  });
}

for (const kind of ['goat', 'hen'] as const) {
  test(`${kind}: feeding, its mouth gets down to the ground while its feet stay put`, async () => {
    const m = await model(kind);
    const still = pose(m, 'Idle', 0);
    const [, front] = span(still, 2);
    const mouth: number[] = [];
    for (let i = 0; i < still.length; i += 3) if (still[i + 2] > front - 0.03) mouth.push(i / 3);
    const planted = feet(still, kind).flat();
    let reach = Infinity;
    for (let k = 0; k < 24; k++) {
      const p = pose(m, 'Feed', k / 24);
      reach = Math.min(reach, span(p, 1, mouth)[0]);
      assert.ok(span(p, 1)[0] > -0.02, `${(-span(p, 1)[0] * 100).toFixed(1)} cm into the ground`);
      for (const i of planted) assert.ok(Math.hypot(p[i * 3] - still[i * 3], p[i * 3 + 2] - still[i * 3 + 2]) < 0.015, 'a foot slides');
    }
    assert.ok(reach < 0.07, `its mouth stops ${(reach * 100).toFixed(0)} cm up`);
  });
}
