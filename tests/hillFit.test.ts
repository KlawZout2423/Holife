import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cutGeometry, fitLate, fitToHills, hangWires } from '../src/scene/hillFit.ts';
import { Hills, setHills, type HillGrid } from '../src/scene/hills.ts';
import { hillChunks, raiseGround, raiseSphere } from '../src/scene/hillShader.ts';
import { boxes, flats, LAYER, roadStrip, single } from '../src/scene/kit.ts';
import { newMotion, RE, stepKeke, type DriveWorld } from '../src/driving.ts';
import { GAIT_SPEED, hillPace, stepLocomotion } from '../src/locomotion.ts';
import { Walls } from '../src/walls.ts';

// A hillside with a swell, a dip and a level plot cut into it.
const GRID: HillGrid = { minX: -64, minZ: -64, cell: 2, cols: 65, rows: 65, tile: 32, unit: 0.005 };
const raw = new Float32Array(GRID.cols * GRID.rows);
for (let j = 0; j < GRID.rows; j++) {
  for (let i = 0; i < GRID.cols; i++) {
    const [x, z] = [GRID.minX + i * 2, GRID.minZ + j * 2];
    raw[j * GRID.cols + i] = x > 30 && z > 30 ? 5 : 0.08 * x + 2 * Math.sin(z / 14) + 1.5 * Math.exp(-((x + 20) ** 2 + (z - 10) ** 2) / 120);
  }
}
const hills = Hills.from(raw, 0.01, GRID);

/** How far the triangles of a geometry part from the ground under them once their corners are raised: the worst place. */
function worstGap(g: THREE.BufferGeometry, m = new THREE.Matrix4(), mirrored = false): number {
  const [pos, idx] = [g.getAttribute('position'), g.getIndex()];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let worst = 0;
  const n = idx ? idx.count : pos.count;
  for (let t = 0; t < n; t += 3) {
    p.forEach((v, c) => v.fromBufferAttribute(pos, idx ? idx.getX(t + c) : t + c).applyMatrix4(m));
    const up = (p[1].z - p[0].z) * (p[2].x - p[0].x) - (p[1].x - p[0].x) * (p[2].z - p[0].z);
    if ((mirrored ? -up : up) < -1e-9 && Math.max(p[0].y, p[1].y, p[2].y) < 0.4) continue; // an underside: left whole, never seen
    const h = p.map((v) => hills.at(v.x, v.z));
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8 - i; j++) {
        const [u, w] = [i / 8, j / 8];
        const o = 1 - u - w;
        const [x, z] = [p[0].x * o + p[1].x * u + p[2].x * w, p[0].z * o + p[1].z * u + p[2].z * w];
        worst = Math.max(worst, Math.abs(hills.at(x, z) - (h[0] * o + h[1] * u + h[2] * w)));
      }
    }
  }
  return worst;
}

function area(g: THREE.BufferGeometry): number {
  const [pos, idx] = [g.getAttribute('position'), g.getIndex()];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let sum = 0;
  const n = idx ? idx.count : pos.count;
  for (let t = 0; t < n; t += 3) {
    const at = (v: THREE.Vector3, k: number) => v.fromBufferAttribute(pos, idx ? idx.getX(k) : k);
    at(a, t);
    at(b, t + 1).sub(a);
    at(c, t + 2).sub(a);
    sum += b.cross(c).length() / 2;
  }
  return sum;
}

test('a road is cut to lie on the hillside, and nothing of it is lost', () => {
  const road = roadStrip([[-60, -50], [-10, 0], [20, 5], [25, 60]], 7, LAYER.tarmac);
  assert.ok(worstGap(road) > 0.3, 'the test road crosses no slope');
  const cut = cutGeometry(road, null, hills)!;
  assert.ok(worstGap(cut) < 0.0025, `parts from the ground by ${(worstGap(cut) * 1000).toFixed(1)} mm`);
  assert.ok(Math.abs(area(cut) - area(road)) < 0.02, `${area(road)} m² became ${area(cut)}`);
  const [pos, nor] = [cut.getAttribute('position'), cut.getAttribute('normal')];
  for (let v = 0; v < pos.count; v++) {
    assert.ok(Math.abs(pos.getY(v) - LAYER.tarmac) < 1e-6, 'a corner left the road surface');
    assert.ok(Math.abs(nor.getY(v) - 1) < 1e-6);
  }
});

test('whatever else the corners carry is carried across the cuts', () => {
  const g = new THREE.PlaneGeometry(50, 30).rotateX(-Math.PI / 2).translate(0, 0.05, 0); // uv runs 0..1 over it
  g.setAttribute('colour', new THREE.BufferAttribute(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 0]), 3, true));
  const cut = cutGeometry(g, null, hills)!;
  const [pos, uv, colour] = [cut.getAttribute('position'), cut.getAttribute('uv'), cut.getAttribute('colour') as THREE.BufferAttribute];
  assert.ok(colour.normalized && colour.array instanceof Uint8Array);
  for (let v = 0; v < pos.count; v++) {
    assert.ok(Math.abs(uv.getX(v) - (pos.getX(v) + 25) / 50) < 1e-5 && Math.abs(uv.getY(v) - (15 - pos.getZ(v)) / 30) < 1e-5, 'the picture slid');
    assert.ok(Math.abs(colour.getX(v) - uv.getX(v)) < 0.005, 'the colour slid');
  }
});

test('what stands on a level plot, or is small, is left as it is', () => {
  const house = new THREE.BoxGeometry(14, 6, 12).translate(46, 3, 46);
  assert.equal(cutGeometry(house, null, hills), null);
  assert.equal(cutGeometry(new THREE.BoxGeometry(0.4, 1, 0.4).translate(-20, 0.5, 8), null, hills), null);
});

test('a mesh that is moved and turned is cut where it stands', () => {
  const g = new THREE.PlaneGeometry(30, 8).rotateX(-Math.PI / 2);
  const m = new THREE.Matrix4().makeRotationY(0.7).setPosition(-15, 0.04, 8);
  const cut = cutGeometry(g, m, hills)!;
  assert.ok(worstGap(cut, m) < 0.0025, `${worstGap(cut, m)}`);
});

test('groups keep their materials', () => {
  const g = new THREE.BoxGeometry(40, 2, 0.3).translate(-10, 1, 5); // six groups
  const cut = cutGeometry(g, null, hills)!;
  assert.deepEqual(cut.groups.map((q) => q.materialIndex), [0, 1, 2, 3, 4, 5]);
  assert.equal(cut.groups.reduce((n, q) => n + q.count, 0), cut.getIndex()!.count);
  for (const q of cut.groups.slice(0, 2)) assert.equal(q.count, 6, 'the ends are short: whole');
});

test('the built scene: the ground becomes the hills, long slabs and boxes are cut, the rest is untouched', () => {
  const scene = new THREE.Scene();
  scene.add(single('ground', new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial()));
  const paving = flats('paving', [{ x: -20, z: 10, w: 40, d: 20, color: 0xff0000 }, { x: 46, z: 46, w: 10, d: 10, color: 0x00ff00 }], 0xffffff, LAYER.paving);
  const wall = boxes('compound wall', [{ x: 0, z: 0, w: 0.3, d: 80, h: 2 }, { x: 46, z: 40, w: 8, d: 0.3, h: 2 }], 0xffffff);
  const lamp = new THREE.InstancedMesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(), 1);
  scene.add(paving, wall, lamp);
  const report = fitToHills(scene, hills);

  const tiles = scene.getObjectsByProperty('name', 'ground') as THREE.Mesh[];
  assert.equal(tiles.length, 4, 'one for each starting square');
  const total = tiles.reduce((s, t) => s + area(t.geometry), 0);
  assert.ok(Math.abs(total - 128 * 128) < 0.01, `${total} m² of ground`);
  for (const t of tiles) assert.ok(worstGap(t.geometry) < 1e-3);
  assert.ok(report.ground > 8 && report.meshes === 2, JSON.stringify(report));

  assert.equal(paving.count, 1, 'the level slab stays a copy');
  const c = new THREE.Color();
  paving.getColorAt(0, c);
  assert.equal(c.getHex(), 0x00ff00);
  const slab = paving.children[0] as THREE.Mesh;
  assert.ok(worstGap(slab.geometry) < 0.0025 && Math.abs(area(slab.geometry) - 800) < 0.01);
  const colour = slab.geometry.getAttribute('color');
  for (let v = 0; v < colour.count; v++) assert.ok(colour.getX(v) > 0.99 && colour.getY(v) < 0.01);
  assert.ok((slab.material as THREE.Material).vertexColors);

  assert.equal(wall.count, 1);
  assert.ok(worstGap((wall.children[0] as THREE.Mesh).geometry) < 0.04);
  assert.equal(lamp.children.length, 0, 'lamp light moves: not a thing to cut');
});

test('a wire hangs straight between its poles whatever the ground does', () => {
  // two spans from pole to pole to pole, 10 lines each, sagging
  const held = [[-50, -20], [-12, 4], [28, 20]];
  const pts: number[] = [];
  for (let s = 0; s < 2; s++) {
    const [[ax, az], [bx, bz]] = [held[s], held[s + 1]];
    const at = (t: number) => [ax + (bx - ax) * t, 8 - 0.8 * 4 * t * (1 - t), az + (bz - az) * t];
    for (let k = 0; k < 10; k++) pts.push(...at(k / 10), ...at((k + 1) / 10));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial());
  hangWires(wires, hills);
  const pos = g.getAttribute('position');
  for (let v = 0; v < pos.count; v++) {
    const s = v < 20 ? 0 : 1;
    const [[ax, az], [bx, bz]] = [held[s], held[s + 1]];
    const t = (pos.getX(v) - ax) / (bx - ax);
    const drawn = pos.getY(v) + hills.at(pos.getX(v), pos.getZ(v));
    const want = hills.at(ax, az) * (1 - t) + hills.at(bx, bz) * t + 8 - 0.8 * 4 * t * (1 - t);
    assert.ok(Math.abs(drawn - want) < 1e-3, `point ${v} hangs at ${drawn.toFixed(2)}, not ${want.toFixed(2)}`);
  }
});

test('the sphere tested against the view holds everything in it once raised', () => {
  const out = new THREE.Sphere();
  for (const [x, y, z, r] of [[0, 1, 0, 1], [-20, 2, 10, 5], [10, 0, -30, 20], [0, 5, 0, 60], [40, 1, 28, 7]]) {
    raiseSphere(hills, new THREE.Sphere(new THREE.Vector3(x, y, z), r), out);
    for (let k = 0; k < 400; k++) {
      const [a, b] = [(k * 2.399963) % (2 * Math.PI), Math.acos(1 - (2 * (k + 0.5)) / 400)];
      const p = new THREE.Vector3(x + r * Math.sin(b) * Math.cos(a), y + r * Math.cos(b), z + r * Math.sin(b) * Math.sin(a));
      p.y += hills.at(p.x, p.z);
      assert.ok(p.distanceTo(out.center) <= out.radius + 1e-6, `a point of the sphere at ${x}, ${z} sticks out`);
    }
  }
});

test('three.js still builds its shaders the way hillShader.ts changes them', () => {
  const c = hillChunks(hills);
  assert.match(c.project_vertex, /hillAt\( hillPlace \)/);
  assert.match(c.normal_pars_vertex, /#define HILL_NORMAL/);
  assert.match(c.clipping_planes_pars_vertex, /vec2\( 64\.0, 64\.0 \)/);
  const placed = ['basic', 'lambert', 'phong', 'standard', 'physical', 'points', 'sprite'] as const;
  for (const name of placed) assert.ok(THREE.ShaderLib[name].vertexShader.includes('#include <clipping_planes_pars_vertex>'), name);
  for (const name of placed) if (name !== 'sprite') assert.ok(THREE.ShaderLib[name].vertexShader.includes('#include <project_vertex>'), name);
  for (const name of ['background', 'backgroundCube'] as const) assert.ok(!THREE.ShaderLib[name].vertexShader.includes('#include <clipping_planes_pars_vertex>'), `${name}: the sky stays where it is`);
  assert.ok(THREE.ShaderLib.sprite.vertexShader.includes('vec4 mvPosition = modelViewMatrix[ 3 ];'));
});

test('a hill is felt: slower up it on foot, and a keke let go on one rolls', () => {
  assert.equal(hillPace(0), 1);
  assert.ok(hillPace(0.1) < 0.9 && hillPace(0.1) > 0.75);
  assert.ok(hillPace(-0.03) > 1 && hillPace(0.5) >= 0.65);
  const loco = { speed: 0, heading: 0 };
  for (let k = 0; k < 200; k++) stepLocomotion(loco, { x: 0, z: -1, gait: 'walk' }, 1 / 60, hillPace(0.1));
  assert.ok(Math.abs(loco.speed - GAIT_SPEED.walk * hillPace(0.1)) < 1e-6);

  const world: DriveWorld = { colliders: [], walls: new Walls([]), bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 }, ground: () => 0 };
  const roll = (on: Hills | null) => {
    setHills(on);
    const c = { x: 0, y: 0, z: -40, yaw: Math.PI / 2, pitch: 0, roll: 0 } as Parameters<typeof stepKeke>[0]; // faces +x: up the 8% side
    const m = newMotion();
    for (let k = 0; k < 120; k++) stepKeke(c, m, { pedal: 0, steer: 0, handbrake: false }, world, 1 / 60, [], 0, true);
    const free = m.speed;
    const held = newMotion();
    for (let k = 0; k < 120; k++) stepKeke(c, held, { pedal: 0, steer: 0, handbrake: true }, world, 1 / 60, [], 0, true);
    return [free, held.speed];
  };
  try {
    assert.deepEqual(roll(null), [0, 0]);
    const [free, held] = roll(hills);
    assert.ok(free < -0.3, `rolled at ${free.toFixed(2)} m/s`);
    assert.equal(held, 0, 'the parking brake holds it');
  } finally {
    setHills(null);
  }
  assert.ok(RE.pull / ((RE.mass + 3 * RE.passenger) * 9.81) > 0.12, 'a full keke can climb the steepest street');
});

test('a patch of shadow or lamp light gets corners enough to bend with the ground, and stays where it was', () => {
  const scene = new THREE.Scene();
  const patch = (w: number, d: number, dz: number, scale: number[]) => {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, 0, dz), new THREE.MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(scale[0], 1, scale[1]));
    mesh.setMatrixAt(1, new THREE.Matrix4().makeScale(0, 0, 0));
    scene.add(mesh);
    return mesh;
  };
  const car = patch(1, 1, 0, [2.2, 5]);
  const beam = patch(4.6, 13, 7.7, [0, 0]); // put away until dark
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), 1);
  scene.add(glow);
  fitToHills(scene, hills);
  const size = (m: THREE.InstancedMesh) => new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute);
  assert.equal(car.geometry.getAttribute('position').count, 3 * 5);
  assert.equal(beam.geometry.getAttribute('position').count, 5 * 11);
  assert.equal(glow.geometry.getAttribute('position').count, 4);
  assert.ok(Math.abs(size(beam).min.z - 1.2) < 1e-6 && Math.abs(size(beam).max.z - 14.2) < 1e-6 && Math.abs(size(beam).max.x - 2.3) < 1e-6);
  // the picture on it the same way round: its first corner is the far left one, as it was
  const uv = beam.geometry.getAttribute('uv');
  const pos = beam.geometry.getAttribute('position');
  for (let v = 0; v < pos.count; v++) {
    assert.ok(Math.abs(uv.getX(v) - (pos.getX(v) + 2.3) / 4.6) < 1e-5);
    assert.ok(Math.abs(uv.getY(v) - (14.2 - pos.getZ(v)) / 13) < 1e-5);
  }
});

test('a sheet from a model file, its corners packed as small whole numbers, is cut when it arrives', () => {
  // 64 m x 40 m, the way a compressed GLB stores it: shorts with a gap after every three, scaled up by the mesh
  const packed = new THREE.InterleavedBuffer(new Int16Array([-32767, 0, -32767, 0, -32767, 0, 32767, 0, 32767, 0, 32767, 0, 32767, 0, -32767, 0]), 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 0, true));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const sheet = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  sheet.scale.set(32, 1, 20);
  sheet.position.set(-20, 0.04, 0);
  const root = new THREE.Object3D();
  root.add(sheet);
  fitLate(root);
  assert.equal(sheet.geometry, g, 'a level town leaves it alone');
  setHills(hills);
  fitLate(root);
  setHills(null);
  assert.ok(sheet.geometry.getIndex()!.count > 60, `${sheet.geometry.getIndex()!.count} corners`);
  const box = new THREE.Box3().setFromObject(sheet);
  assert.ok(Math.abs(box.min.x + 52) < 0.01 && Math.abs(box.max.z - 20) < 0.01 && Math.abs(box.max.y - 0.04) < 1e-6, JSON.stringify(box));
  const gap = worstGap(sheet.geometry, sheet.matrixWorld);
  assert.ok(gap < 0.01, `${gap.toFixed(3)} m off the ground`);
});

test('a mirrored model is cut the same as it would be the right way round', () => {
  const slab = new THREE.BoxGeometry(30, 0.2, 12).translate(0, 0.1, 0);
  const cut = (side: number) => {
    const m = new THREE.Matrix4().makeScale(side, 1, 1).setPosition(-20, 0, 5);
    const g = cutGeometry(slab, m, hills);
    assert.ok(g, `side ${side}: not cut`);
    return { gap: worstGap(g, m, side < 0), count: g.getIndex()!.count };
  };
  const [plain, mirrored] = [cut(1), cut(-1)];
  assert.equal(mirrored.count, plain.count);
  assert.ok(mirrored.gap < 0.01, `${mirrored.gap.toFixed(3)} m off the ground`);
});

// Last: it changes three.js for the rest of this file.
test('the sky is round the eye however high the ground under it is', () => {
  raiseGround(new THREE.Scene(), hills);
  // three.js puts the sky's box at the camera's own, level, place; a view from higher up would look at it from outside
  const sky = THREE.ShaderLib.backgroundCube.vertexShader;
  assert.ok(!sky.includes('#include <project_vertex>'), 'placed like everything else, by a view that has been raised');
  assert.match(sky, /mat3\( viewMatrix \)/);
  assert.match(sky, /gl_Position\.z = gl_Position\.w/);
});
