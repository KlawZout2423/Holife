// The goat, hen and dog: downloaded models made ready for the game.
//
//   node tools/build_animals.mjs                          (writes source-assets/models/animals/*.glb, unpacked)
//   node tools/build_assets.mjs models/animals            (packs them into public/models/animals/)
//
// Each comes out at its real size in metres, standing on y = 0 and facing +z, with its coat at 512 px. The goat and the
// hen are downloaded as still figures: here they are cut down, given a skeleton (BONES, placed by eye on side and front
// views; every vertex follows the bones nearest to it) and three clips made from the bones' swings: Idle, Walk and Feed.
// The dog keeps its own skeleton and walk and gets an Idle. tests/animalModels.test.ts checks all of it.
// Sources and credits: public/models/ANIMALS-CREDITS.md.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { flatten, join as joinMeshes, metalRough, prune, resample, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOUND = process.env.HOLIFE_FOUND ?? join(ROOT, 'tools', '.cache', 'found_2026-12-19');
const OUT = join(ROOT, 'source-assets', 'models', 'animals');
const COAT = 512;
const PAD = 1 / 30; // s between keys

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const TAU = Math.PI * 2;
const deg = (d) => (d * Math.PI) / 180;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * One leg through a cycle: `p` 0..1, down and pushing back at an even speed for `down` of it, then lifted forward.
 * Returns [swing, bend]: the swing from forward (-1) to back (+1), and how far the joint is folded (0..1).
 */
function step(p, down) {
  p -= Math.floor(p);
  if (p < down) return [-1 + (2 * p) / down, 0];
  const t = (p - down) / (1 - down);
  return [1 - 2 * smooth(t), Math.sin(Math.PI * t) ** 1.2];
}

// --- the goat and the hen: bones, and the swings that make their clips ------------------------------------------------

/**
 * at: the joint; along: the lines the bone holds ([from, to, radius]); all in metres on the finished model (+z forward,
 * +x its left). A vertex follows the lines nearest to it, measured from their radius.
 */
const GOAT = {
  source: 'goat', scale: 2.805, turn: 0, shift: [0, 0, 0], triangles: 2200, roughness: 1,
  bones: {
    root: { at: [0, 0, 0] },
    body: { parent: 'root', at: [0, 0.3, 0], along: [[[0, 0.335, -0.2], [0, 0.335, 0.15], 0.1]] },
    neck: { parent: 'body', at: [0, 0.35, 0.2], along: [[[0, 0.35, 0.22], [0, 0.47, 0.36], 0.05]] },
    head: {
      parent: 'neck', at: [0, 0.49, 0.385],
      along: [
        [[0, 0.5, 0.4], [0, 0.44, 0.5], 0.04],
        [[0, 0.54, 0.4], [0, 0.62, 0.345], 0.04],
        [[-0.1, 0.54, 0.39], [0.1, 0.54, 0.39], 0.02],
        [[0, 0.42, 0.46], [0, 0.35, 0.44], 0.015],
      ],
    },
    tail: { parent: 'body', at: [0, 0.415, -0.26], along: [[[0, 0.41, -0.275], [0, 0.355, -0.39], 0.012]] },
    ...pair('fore', [0.05, 0.25, 0.168], [0.052, 0.118, 0.17], [0.052, 0.036, 0.18], 0.022, 0.016, [[0.052, 0.01, 0.172], [0.052, 0.008, 0.212], 0.018]),
    ...pair('hind', [0.048, 0.3, -0.2], [0.05, 0.135, -0.248], [0.05, 0.036, -0.232], 0.034, 0.016, [[0.05, 0.01, -0.238], [0.05, 0.008, -0.198], 0.018]),
  },
  clips: {
    Idle: { seconds: 4, at: (t) => ({ neck: [4 * Math.sin(TAU * t)], head: [5 * Math.sin(TAU * (t + 0.2)), 8 * Math.sin(TAU * t)], tail: [0, 25 * Math.sin(TAU * 4 * t)] }) },
    Walk: {
      seconds: 1,
      at: (t) => ({
        ...gait({ foreL: t + 0.25, foreR: t + 0.75, hindL: t, hindR: t + 0.5 }, 23, { fore: 112, hind: 106 }, 0.62),
        neck: [5 + 4 * Math.sin(TAU * 2 * t)],
        head: [-4 * Math.sin(TAU * 2 * t)],
        tail: [0, 12 * Math.sin(TAU * t)],
      }),
      sink: 0.011,
    },
    Feed: {
      seconds: 5,
      // Nose down among the grass, tearing at it, with a step of the head from side to side.
      at: (t) => ({ body: [5], neck: [92 + 4 * Math.sin(TAU * 3 * t), 14 * Math.sin(TAU * t)], head: [-12 + 9 * Math.sin(TAU * 5 * t)], tail: [0, 25 * Math.sin(TAU * 4 * t)]}),
    },
  },
};

const HEN = {
  source: 'hen', scale: 0.1032, turn: -90, shift: [0, 0.203, 0.1345], triangles: 1300, roughness: 1,
  bones: {
    root: { at: [0, 0, 0] },
    body: { parent: 'root', at: [0, 0.1, 0], along: [[[0, 0.15, -0.03], [0, 0.15, 0.06], 0.07], [[0, 0.2, -0.07], [0, 0.29, -0.14], 0.035]] },
    neck: { parent: 'body', at: [0, 0.225, 0.095], along: [[[0, 0.245, 0.1], [0, 0.29, 0.125], 0.028]] },
    head: { parent: 'neck', at: [0, 0.305, 0.135], along: [[[0, 0.318, 0.14], [0, 0.318, 0.18], 0.02], [[0, 0.345, 0.15], [0, 0.35, 0.15], 0.012]] },
    ...pair('leg', [0.0175, 0.085, 0], [0.0175, 0.045, 0], [0.0175, 0.012, 0], 0.004, 0.004, [[0.0175, 0.004, -0.012], [0.0175, 0.004, 0.028], 0.006]),
  },
  clips: {
    // Stands looking about in little jerks, as they do.
    Idle: { seconds: 4, at: (t) => ({ neck: [0, 22 * jerk(t, [0, 1, 1, -0.6, -1, 0.3, 0.3, 0])], head: [6 * jerk(t, [0, 0, 1, 1, 0, 0, 1, 0]), 18 * jerk(t, [0, 1, 0.4, -1, -0.5, 0.6, 0, 0])] }) },
    Walk: {
      seconds: 1,
      // The head is thrown forward and then held as the body catches up, once for each foot.
      at: (t) => ({
        ...gait({ legL: t, legR: t + 0.5 }, 34, { leg: 105 }, 0.6),
        body: [3, 0, 5 * Math.sin(TAU * (t + 0.05))],
        neck: [16 * Math.sin(TAU * 2 * t)],
        head: [-16 * Math.sin(TAU * 2 * t)],
      }),
      sink: 0.006,
    },
    Feed: {
      seconds: 3,
      // Bent over, three quick pecks and a look up between them.
      at: (t) => {
        const down = 0.72 + 0.28 * Math.max(0, Math.sin(TAU * 4 * t)) ** 0.6;
        return { body: [44 * down], neck: [68 * down, 10 * Math.sin(TAU * t)], head: [14 * down] };
      },
    },
  },
};

/** A leg's bones on both sides: hip, joint, ankle, and the hoof or toes (a line [from, to, radius]), kept flat as the leg swings. */
function pair(name, hip, joint, ankle, r1, r2, [heel, toe, r3]) {
  const out = {};
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const m = ([x, y, z]) => [x * s, y, z];
    out[name + side] = { parent: 'root', at: m(hip), along: [[m(hip), m(joint), r1]], side: s };
    out[`${name}${side}low`] = { parent: name + side, at: m(joint), along: [[m(joint), m(ankle), r2]], side: s };
    out[`${name}${side}toes`] = { parent: `${name}${side}low`, at: m(ankle), along: [[m(heel), m(toe), r3]], side: s };
  }
  return out;
}

/** The legs' turns at a moment: `phases` per leg, `swing` degrees either way, `fold` degrees at the joint by leg name. */
function gait(phases, swing, fold, down) {
  const out = {};
  for (const [leg, p] of Object.entries(phases)) {
    const [s, b] = step(p, down);
    const bend = fold[leg.slice(0, -1)] * b;
    out[leg] = [s * swing - bend * 0.5];
    out[`${leg}low`] = [bend];
    out[`${leg}toes`] = [-(s * swing + bend * 0.5)];
  }
  return out;
}

/** Holds each value in turn, moving quickly from one to the next. */
function jerk(t, values) {
  const f = (t - Math.floor(t)) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(f));
  return values[i] + (values[i + 1] - values[i]) * smooth(Math.min(1, Math.max(0, (f - i - 0.35) / 0.3)));
}

/** Degrees about x (nose down is positive), y (to its left) and z, as a quaternion: x first, then y, then z. */
function turn([x = 0, y = 0, z = 0]) {
  const q = (v, i) => { const o = [0, 0, 0, Math.cos(deg(v) / 2)]; o[i] = Math.sin(deg(v) / 2); return o; };
  const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
  return mul(q(z, 2), mul(q(y, 1), q(x, 0)));
}

function toLine([px, py, pz], [ax, ay, az], [bx, by, bz]) {
  const d = [bx - ax, by - ay, bz - az];
  const l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = l ? Math.min(1, Math.max(0, ((px - ax) * d[0] + (py - ay) * d[1] + (pz - az) * d[2]) / l)) : 0;
  return Math.hypot(px - ax - d[0] * t, py - ay - d[1] * t, pz - az - d[2] * t);
}

/** For a model made to be shown unlit, with none of its own: each corner's faces averaged, across the picture's seams too. */
function smoothNormals(prim) {
  const pos = prim.getAttribute('POSITION').getArray();
  const idx = prim.getIndices().getArray();
  const key = (i) => `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)}`;
  const sums = new Map();
  for (let f = 0; f < idx.length; f += 3) {
    const [a, b, c] = [idx[f] * 3, idx[f + 1] * 3, idx[f + 2] * 3];
    const [ux, uy, uz, vx, vy, vz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) {
      const at = sums.get(key(idx[f + k])) ?? [0, 0, 0];
      sums.set(key(idx[f + k]), at.map((v, i) => v + n[i]));
    }
  }
  return Float32Array.from({ length: pos.length }, (_, i) => sums.get(key(Math.floor(i / 3)))?.[i % 3] ?? 0);
}

async function rigged(name, A) {
  const src = await io.read(join(FOUND, A.source, `${A.source}.glb`));
  await src.transform(flatten(), joinMeshes(), weld());
  const prims = src.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
  if (prims.length !== 1) throw new Error(`${name}: expected one piece, found ${prims.length}`);
  const before = prims[0].getIndices().getCount() / 3;
  await src.transform(simplify({ simplifier: MeshoptSimplifier, ratio: A.triangles / before, error: 0.02 }), prune());
  const node = src.getRoot().listNodes().find((n) => n.getMesh());
  const prim = node.getMesh().listPrimitives()[0];
  const M = node.getWorldMatrix();
  const [c, s] = [Math.cos(deg(A.turn)), Math.sin(deg(A.turn))];
  const place = ([x, y, z], w) => {
    const v = [0, 1, 2].map((r) => M[r] * x + M[4 + r] * y + M[8 + r] * z + (w ? M[12 + r] : 0));
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  };

  const normals = prim.getAttribute('NORMAL')?.getArray() ?? smoothNormals(prim);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (array, type) => doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const count = prim.getAttribute('POSITION').getCount();
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const names = Object.keys(A.bones);
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const p = place(prim.getAttribute('POSITION').getElement(i, []), 1).map((v, k) => v * A.scale + A.shift[k]);
    pos.set(p, i * 3);
    const n = place(normals.subarray(i * 3, i * 3 + 3), 0);
    const l = Math.hypot(...n) || 1;
    nor.set(n.map((v) => v / l), i * 3);
    const pull = names.map((b, k) => {
      const bone = A.bones[b];
      if (!bone.along || (bone.side && Math.sign(p[0]) === -bone.side)) return [0, k];
      const d = Math.min(...bone.along.map(([a, e, r]) => Math.max(0, toLine(p, a, e) - r)));
      return [1 / (d + 0.006) ** 3, k];
    }).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const sum = pull.reduce((a, b) => a + b[0], 0);
    pull.forEach(([w, k], j) => { weights[i * 4 + j] = w / sum; joints[i * 4 + j] = w ? k : 0; });
  }

  const coat = doc.createTexture(`${name} coat`).setMimeType('image/png')
    .setImage(await sharp(Buffer.from(prim.getMaterial().getBaseColorTexture().getImage())).resize(COAT, COAT, { fit: 'fill' }).png().toBuffer());
  const material = doc.createMaterial(name).setBaseColorTexture(coat).setMetallicFactor(0).setRoughnessFactor(A.roughness).setDoubleSided(true);
  const mesh = doc.createMesh(name).addPrimitive(doc.createPrimitive().setMaterial(material)
    .setIndices(accessor(new Uint16Array(prim.getIndices().getArray()), 'SCALAR'))
    .setAttribute('POSITION', accessor(pos, 'VEC3')).setAttribute('NORMAL', accessor(nor, 'VEC3'))
    .setAttribute('TEXCOORD_0', accessor(new Float32Array(prim.getAttribute('TEXCOORD_0').getArray()), 'VEC2'))
    .setAttribute('JOINTS_0', accessor(joints, 'VEC4')).setAttribute('WEIGHTS_0', accessor(weights, 'VEC4')));
  const skin = doc.createSkin(name);
  const bones = new Map();
  const bind = new Float32Array(names.length * 16);
  names.forEach((b, k) => {
    const { at, parent } = A.bones[b];
    const from = parent ? A.bones[parent].at : [0, 0, 0];
    const bone = doc.createNode(b).setTranslation(at.map((v, i) => v - from[i]));
    bones.set(b, bone);
    if (parent) bones.get(parent).addChild(bone);
    skin.addJoint(bone);
    bind.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1], k * 16);
  });
  skin.setInverseBindMatrices(accessor(bind, 'MAT4')).setSkeleton(bones.get('root'));
  const holder = doc.createNode(name).addChild(bones.get('root')).addChild(doc.createNode(`${name} body`).setMesh(mesh).setSkin(skin));
  doc.getRoot().setDefaultScene(doc.createScene().addChild(holder));
  for (const [clip, { seconds, at, sink = 0 }] of Object.entries(A.clips)) {
    const n = Math.round(seconds / PAD);
    const times = accessor(Float32Array.from({ length: n + 1 }, (_, k) => (k / n) * seconds), 'SCALAR');
    const poses = Array.from({ length: n + 1 }, (_, k) => at(k / n));
    const anim = doc.createAnimation(clip);
    const track = (bone, path, values, type) => {
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(accessor(new Float32Array(values.flat()), type)).setInterpolation('LINEAR');
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(bones.get(bone)).setTargetPath(path).setSampler(sampler));
    };
    for (const b of names) {
      if (b !== 'root') track(b, 'rotation', poses.map((p) => turn(p[b] ?? [])), 'VEC4'); // every bone in every clip, so one fades cleanly into another
    }
    // Legs at a slant reach less far down: the body drops by what they lose, on average, so the feet meet the ground.
    track('root', 'translation', [...poses.map(() => [0, -sink, 0])], 'VEC3');
  }
  return [doc, before];
}

// --- the dog ----------------------------------------------------------------------------------------------------------

// Measured as its skeleton poses it (its bare mesh is another size): 10 units tall, its feet's middle at x -1.34, z 1.66.
const DOG = { source: 'dog_walking', scale: 0.055, clip: 'Take 001', middle: [-1.34, 1.66] };

async function dog() {
  const doc = await io.read(join(FOUND, DOG.source, `${DOG.source}.glb`));
  await doc.transform(metalRough());
  const root = doc.getRoot();
  const material = root.listMaterials()[0].setName('dog').setMetallicFactor(0).setRoughnessFactor(1).setMetallicRoughnessTexture(null).setNormalTexture(null);
  for (const e of material.listExtensions()) material.setExtension(e.extensionName, null);
  // Its coat is nearly black; most of Ho's town dogs are tan with paler feet and muzzle. The markings stay.
  const coat = material.getBaseColorTexture().setName('dog coat');
  const { data, info } = await sharp(Buffer.from(coat.getImage())).removeAlpha().resize(COAT, COAT).raw().toBuffer({ resolveWithObject: true });
  const gain = [2.2, 2.65, 1.75];
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, 255 * Math.sqrt(data[i] / 255) * gain[i % 3]);
  coat.setMimeType('image/png').setImage(await sharp(data, { raw: info }).png().toBuffer());

  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const holder = doc.createNode('dog').setRotation([0, Math.SQRT1_2, 0, Math.SQRT1_2]).setScale([DOG.scale, DOG.scale, DOG.scale]); // it was made facing -x
  for (const n of scene.listChildren()) holder.addChild(n);
  scene.addChild(holder);
  holder.setTranslation([-DOG.middle[1] * DOG.scale, 0, DOG.middle[0] * DOG.scale]);

  const walk = root.listAnimations().find((a) => a.getName() === DOG.clip).setName('Walk');
  const seconds = 3;
  const n = Math.round(seconds / PAD);
  const buffer = root.listBuffers()[0];
  const times = doc.createAccessor().setArray(Float32Array.from({ length: n + 1 }, (_, k) => (k / n) * seconds)).setType('SCALAR').setBuffer(buffer);
  const idle = doc.createAnimation('Idle');
  // At rest its bones are left in mid-run. The pose it was skinned in is the one it stands in, so the Idle holds every
  // bone there, turned about the world's up where it wags its tail and looks round.
  const about = { Tail_Base_021: (t) => 24 * Math.sin(TAU * 4 * t), Head_03: (t) => 20 * jerk(t, [0, 0.8, 0.8, -0.7, -1, 0]) };
  const skin = root.listSkins()[0];
  const joints = skin.listJoints();
  const bound = joints.map((_, k) => new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(k, [])).invert());
  // ... with its feet on the ground under its middle, and the walk's size: that pose was kept some way off, 12.8 times as big.
  const top = new Matrix4().fromArray(joints[0].getWorldMatrix());
  const shrink = 1 / new Vector3().setFromMatrixScale(bound[1]).x;
  const fit = new Matrix4().copy(top).multiply(new Matrix4().makeScale(shrink, shrink, shrink));
  const skinned = new Matrix4().copy(fit).multiply(new Matrix4().copy(bound[0]).invert());
  const corners = root.listMeshes()[0].listPrimitives()[0].getAttribute('POSITION');
  const placed = Array.from({ length: corners.getCount() }, (_, i) => new Vector3().fromArray(corners.getElement(i, [])).applyMatrix4(skinned));
  const floor = Math.min(...placed.map((v) => v.y));
  const soles = placed.filter((v) => v.y < floor + 0.03).map((v) => v.z);
  const down = new Matrix4().makeTranslation(0, -floor, -(Math.min(...soles) + Math.max(...soles)) / 2);
  const stands = new Map([[joints[0], top]]);
  const hold = (node, path, type, values) => {
    const sampler = doc.createAnimationSampler().setInput(times).setInterpolation('LINEAR')
      .setOutput(doc.createAccessor().setArray(new Float32Array(values.flat())).setType(type).setBuffer(buffer));
    idle.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  for (const [k, joint] of joints.entries()) {
    if (k === 0) continue;
    const parent = joint.getParentNode();
    const own = new Matrix4().copy(bound[joints.indexOf(parent)]).invert().multiply(bound[k]);
    if (parent === joints[0]) own.premultiply(new Matrix4().copy(top).invert().multiply(down).multiply(fit));
    stands.set(joint, new Matrix4().multiplyMatrices(stands.get(parent), own));
    const [at, turned, size] = [new Vector3(), new Quaternion(), new Vector3()];
    own.decompose(at, turned, size);
    const up = new Vector3(0, 1, 0).transformDirection(new Matrix4().copy(stands.get(joint)).invert());
    const move = about[joint.getName()];
    hold(joint, 'translation', 'VEC3', Array.from({ length: n + 1 }, () => at.toArray()));
    hold(joint, 'rotation', 'VEC4', Array.from({ length: n + 1 }, (_, i) =>
      (move ? turned.clone().multiply(new Quaternion().setFromAxisAngle(up, deg(move(i / n)))) : turned).toArray()));
  }
  await doc.transform(resample(), prune());
  return [doc, root.listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3];
}

await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
for (const [name, make] of [['goat', () => rigged('goat', GOAT)], ['hen', () => rigged('hen', HEN)], ['dog', dog]]) {
  const [doc, before] = await make();
  const file = join(OUT, `${name}.glb`);
  mkdirSync(dirname(file), { recursive: true });
  await io.write(file, doc);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  console.log(`${name}: ${before} -> ${prim.getIndices().getCount() / 3} triangles, clips ${doc.getRoot().listAnimations().map((a) => a.getName()).join(', ')}`);
}
