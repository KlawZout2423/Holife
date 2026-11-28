// The campus boundary along Gbalave Street (src/scene/perimeter.ts), from Street View of May 2026: the low railing
// wall from the front wall's corner, the small gate by the Nunya Library with its gatehouse and path, the billboards
// at the corner, the verge trees, and the bush that closes the rest of that side. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPerimeter, bushRing, PERIMETER, perimeterPaths, perimeterTrees, smallGate, wallPath } from '../src/scene/perimeter.ts';
import { collidersFromScene, ringsFromScene } from '../src/colliders.ts';
import { overlapsAny } from '../src/collision.ts';
import { APPROACH, BOUNDS, WALL, type Point2 } from '../src/scene/layout.ts';
import { OSM_BUILDINGS, OSM_ROADS } from '../src/scene/osmData.ts';
import { pointInRing, Walls } from '../src/walls.ts';

const scene = new THREE.Scene();
buildPerimeter(scene);
const rects = collidersFromScene(scene);
const walls = new Walls(ringsFromScene(scene));
/** Does a person (radius r) standing at (x, z) bump into anything solid built here? */
const blocked = (x: number, z: number, r = 0.3) => walls.overlaps(x, z, r) || overlapsAny(x, z, r, rects);

/** Distance from (x, z) to a polyline. */
function toLine(line: readonly Point2[], x: number, z: number): number {
  let best = Infinity;
  for (let k = 1; k < line.length; k++) {
    const [[ax, az], [bx, bz]] = [line[k - 1], line[k]];
    const [ex, ez] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez));
  }
  return best;
}
const gbalave = APPROACH.gbalave as Point2[];
/** Points every `step` metres along a polyline. */
function along(line: readonly Point2[], step: number): Point2[] {
  const out: Point2[] = [];
  for (let k = 1; k < line.length; k++) {
    const [[ax, az], [bx, bz]] = [line[k - 1], line[k]];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let i = 0; i < n; i++) out.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  }
  out.push(line[line.length - 1]);
  return out;
}

test('the wall carries on from the front wall\'s corner and keeps its distance from the street', () => {
  const path = wallPath();
  assert.deepEqual(path.points[0], [WALL.reach.east, 0], 'starts where the front wall ends');
  for (const [x, z] of along(path.points, 2)) {
    const d = toLine(gbalave, x, z);
    assert.ok(Math.abs(d - PERIMETER.wallOffset) < 0.6, `(${x.toFixed(1)}, ${z.toFixed(1)}) is ${d.toFixed(2)} m off the centreline`);
  }
  // [photo] the wall reaches about x 239 on the street, the bush takes over there.
  const end = path.points[path.points.length - 1];
  assert.ok(end[0] > 230 && end[0] < 245, `ends at x ${end[0].toFixed(1)}`);
});

test('the wall is solid along its length, but the street, its shoulder and the verge in front are free', () => {
  const path = wallPath();
  const gate = smallGate();
  let solid = 0;
  let open = 0;
  for (const [x, z] of along(path.points, 1.5)) {
    if (Math.abs(path.project([x, z]) - gate.s) < PERIMETER.smallGate.opening / 2 + PERIMETER.smallGate.pier + 0.3) continue;
    if (blocked(x, z, 0.1)) solid++;
    else open++;
  }
  assert.equal(open, 0, `${open} gaps in the wall`);
  assert.ok(solid > 100);
  for (const [x, z] of along(gbalave.slice(0, PERIMETER.wallEndsAt + 1), 3)) assert.ok(!blocked(x, z), `the street at (${x.toFixed(1)}, ${z.toFixed(1)})`);
});

test('the small gate stands by the Nunya Library, where the photos put it, and you can walk through it to the paved walk', () => {
  const gate = smallGate();
  assert.ok(Math.hypot(gate.p[0] - 162, gate.p[1] + 91) < 3, `gate at (${gate.p[0].toFixed(1)}, ${gate.p[1].toFixed(1)})`);
  // The Nunya Library (Google: 6.5916221, 0.4683796 -> scene (116.6, -131.4)) is the OSM E-Library, a stone's throw in.
  const library = OSM_BUILDINGS.find((b) => b.name === 'E-Library')!;
  const lx = library.ring.filter((_, i) => i % 2 === 0);
  const lz = library.ring.filter((_, i) => i % 2 === 1);
  const centre = [lx.reduce((a, b) => a + b) / lx.length, lz.reduce((a, b) => a + b) / lz.length];
  assert.ok(Math.hypot(gate.p[0] - centre[0], gate.p[1] - centre[1]) < 60, 'within 60 m of the library');
  const [way] = perimeterPaths();
  assert.equal(way.line.length, 4);
  for (const [x, z] of along(way.line, 0.5)) assert.ok(!blocked(x, z), `the way through at (${x.toFixed(1)}, ${z.toFixed(1)})`);
  // It ends on OSM's paved walk past the library (way 1339060848).
  const walk = OSM_ROADS.find((r) => r.id === 1339060848)!;
  const walkLine: Point2[] = [];
  for (let i = 0; i < walk.line.length; i += 2) walkLine.push([walk.line[i], walk.line[i + 1]]);
  const [ex, ez] = way.line[way.line.length - 1];
  assert.ok(toLine(walkLine, ex, ez) < 0.5, 'joins the paved walk');
});

test('the gatehouse and the billboards are solid; the billboards face the street', () => {
  const hut = scene.getObjectByName('small gatehouse walls')!;
  const ring = (hut.userData.solidRings as number[][])[0];
  const cx = (ring[0] + ring[4]) / 2;
  const cz = (ring[1] + ring[5]) / 2;
  assert.ok(blocked(cx, cz), 'the gatehouse');
  const gate = smallGate();
  // Inside the wall, not on the way through.
  assert.ok((cx - gate.p[0]) * gate.n[0] + (cz - gate.p[1]) * gate.n[1] > 4, 'stands inside the gate');
  const faces: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if (o.name.startsWith('billboard (')) faces.push(o as THREE.Mesh);
  });
  assert.equal(faces.length, PERIMETER.boards.length);
  for (const f of faces) {
    const g = f.geometry as THREE.BufferGeometry;
    g.computeBoundingBox();
    const mid = g.boundingBox!.getCenter(new THREE.Vector3());
    const normal = new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal') as THREE.BufferAttribute, 0);
    // The nearest point on the street's centreline: the face's normal points that way.
    let best: Point2 = gbalave[0];
    let bestD = Infinity;
    for (const p of along(gbalave, 0.5)) {
      const d = Math.hypot(p[0] - mid.x, p[1] - mid.z);
      if (d < bestD) [best, bestD] = [p, d];
    }
    assert.ok(normal.x * (best[0] - mid.x) + normal.z * (best[1] - mid.z) > 0, `${f.name} faces the street`);
    assert.ok(bestD > APPROACH.sideRoadWidth / 2 + APPROACH.shoulder, `${f.name} stands off the shoulder (${bestD.toFixed(1)} m)`);
  }
});

test('the bush closes the rest of that side: solid between the wall\'s end and the campus corner, off the street', () => {
  const ring = bushRing();
  const W = new Walls([ring]);
  const path = wallPath();
  const end = path.points[path.points.length - 1];
  // Just past the wall's end the bush begins, so there is no way round the wall's end.
  const gap = Math.min(...along([[ring[0], ring[1]], [ring[ring.length - 2], ring[ring.length - 1]]], 0.2).map(([x, z]) => Math.hypot(x - end[0], z - end[1])));
  assert.ok(gap < 2.5, `bush starts ${gap.toFixed(1)} m from the wall's end`);
  for (const [x, z] of along(gbalave.slice(PERIMETER.wallEndsAt), 3)) {
    if (x > PERIMETER.bush.toX) break;
    assert.ok(!W.overlaps(x, z, 0.3), `the street at (${x.toFixed(1)}, ${z.toFixed(1)}) is clear`);
  }
  // No building, and no road or path into the campus, runs into it inside the walkable world.
  for (const b of OSM_BUILDINGS) {
    for (let i = 0; i < b.ring.length; i += 2) {
      const [x, z] = [b.ring[i], b.ring[i + 1]];
      if (x > BOUNDS.maxX || z < BOUNDS.minZ) continue;
      assert.ok(!pointInRing(x, z, ring), `OSM building ${b.id} reaches into the bush`);
    }
  }
  for (const r of OSM_ROADS) {
    if (r.name === 'Gbalave Street') continue;
    for (let i = 0; i < r.line.length; i += 2) {
      const [x, z] = [r.line[i], r.line[i + 1]];
      if (x > BOUNDS.maxX) continue;
      assert.ok(!pointInRing(x, z, ring), `OSM road ${r.id} runs into the bush at (${x}, ${z})`);
    }
  }
});

test('the wall, gate and gatehouse keep clear of every OSM building', () => {
  const path = wallPath();
  for (const [x, z] of along(path.points, 1)) {
    for (const b of OSM_BUILDINGS) assert.ok(!pointInRing(x, z, b.ring), `the wall at (${x.toFixed(1)}, ${z.toFixed(1)}) runs through OSM ${b.id}`);
  }
});

test('the verge trees stand between the shoulder and the wall, clear of the gate', () => {
  const trees = perimeterTrees();
  assert.ok(trees.length >= 10, `${trees.length} trees`);
  const gate = smallGate();
  for (const t of trees) {
    const d = toLine(gbalave, t.x, t.z);
    assert.ok(d > APPROACH.sideRoadWidth / 2 + APPROACH.shoulder && d < PERIMETER.wallOffset - 1, `tree ${d.toFixed(1)} m off the centreline`);
    assert.ok(Math.hypot(t.x - gate.p[0], t.z - gate.p[1]) > 4, 'clear of the gate');
    // world.ts treeSpace drops a tree within 1.2 m of a keep-clear ring: the wall's reaches treesOffWall off its line.
    const fromWall = toLine(wallPath().points, t.x, t.z);
    assert.ok(fromWall > PERIMETER.treesOffWall + 1.2, `tree ${fromWall.toFixed(2)} m off the wall: treeSpace would drop it`);
  }
});
