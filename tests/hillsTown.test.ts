import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOULEVARD, BOUNDS, EAST, WEST } from '../src/scene/layout.ts';
import { HILLS, unpackHills } from '../src/scene/hills.ts';
import { measure, surveyTown, townPlots } from '../tools/hills_bake.ts';

// The hills that ship with the game, against the town as it stands in the code now. When something here fails after
// roads or buildings were moved, `npm run hills` fits the ground to them again.
const file = readFileSync(new URL('../public/terrain/hills.bin', import.meta.url));
const hills = unpackHills(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const survey = surveyTown();
const m = measure(hills, townPlots(survey), survey.roads);
const again = 'run `npm run hills`';

test('it is the hilly town it should be, in a small file', () => {
  let [low, high] = [Infinity, -Infinity];
  for (let z = BOUNDS.minZ; z <= BOUNDS.maxZ; z += 10) {
    for (let x = BOUNDS.minX; x <= BOUNDS.maxX; x += 10) [low, high] = [Math.min(low, hills.at(x, z)), Math.max(high, hills.at(x, z))];
  }
  assert.ok(high - low > 45 && high - low < 75, `${(high - low).toFixed(1)} m from the lowest spot to the highest`);
  assert.ok(Math.abs(hills.at(0, 0)) < 1, `the gate is at ${hills.at(0, 0).toFixed(2)} m`);
  assert.ok(file.length < 300 * 1024 && m.triangles < 400_000, `${file.length} bytes, ${m.triangles} triangles`);
  assert.ok(hills.h.every((h) => Number.isFinite(h)) && hills.h.length === HILLS.cols * HILLS.rows);
});

test('the campus lies as it does in pictures: the Asogli block well above the auditorium', () => {
  // [copernicus][alos] the ground under one is 5 m over the ground under the other
  const middle = (a: { minX: number; maxX: number; minZ: number; maxZ: number }) => hills.at((a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2);
  const rise = middle(EAST.asogli) - middle(WEST.auditorium);
  assert.ok(rise > 4 && rise < 9, `${rise.toFixed(1)} m`);
});

test('every road can be driven and is level from side to side', () => {
  const [steepest, at] = m.climbs[0];
  assert.ok(steepest < 0.18, `${(steepest * 100).toFixed(1)}% at ${at}: ${again}`);
  const at99 = (list: number[]) => list[Math.floor(0.99 * (list.length - 1))];
  assert.ok(at99(m.climbs.map(([g]) => g).reverse()) < 0.12, `one road in a hundred climbs more than 12%: ${again}`);
  assert.ok(at99(m.leans) < 0.08, `one road in a hundred leans more than 8%: ${again}`);
});

test('the boulevard is level from wall to wall, though the auditorium stands below it and the Asogli block above', () => {
  for (let z = BOULEVARD.medianFrom; z > BOULEVARD.end; z -= 4) {
    const lean = Math.abs(hills.at(BOULEVARD.halfWidth, z) - hills.at(-BOULEVARD.halfWidth, z)) / (2 * BOULEVARD.halfWidth);
    assert.ok(lean < 0.05, `it leans ${(lean * 100).toFixed(1)}% at z ${z}: ${again}`);
  }
});

test('the coach can pull away anywhere on its way', () => {
  for (const [way, [g, at]] of Object.entries(m.coach)) assert.ok(g < 0.12, `${(g * 100).toFixed(1)}% at ${at}, on the way ${way}: ${again}`);
});

test('the auditorium stands a little below the boulevard, not sunk', () => {
  // [photo] square on from across the boulevard: the wall's foot is 1.8 m over its floor, 0.9 to 2.5
  const floor = hills.at((WEST.auditorium.minX + WEST.auditorium.maxX) / 2, (WEST.auditorium.minZ + WEST.auditorium.maxZ) / 2);
  const drop = hills.at(-BOULEVARD.halfWidth, -45) - floor;
  assert.ok(drop > 0.9 && drop < 2.5, `${drop.toFixed(2)} m: ${again}`);
});

test('no building looks dug in: the ground is filled up to its floor, and the compound levelled with it', () => {
  // [user] builders here fill under a building until it is straight, however steep the land
  // What is left is mostly two houses close together at different heights: the smooth ground banks up between them
  // from the lower floor. Before the rule 219 buildings had ground over 50 cm above the floor and the worst 1.32 m;
  // with it 89 and 1.20 m (10 over 80 cm, among them steps on the climb up Nogora's hostel road).
  const over = (d: number) => m.dug.filter(([by]) => by > d).length / m.dug.length;
  assert.ok(m.dug.length > 1500, `only ${m.dug.length} buildings looked at`);
  assert.ok(over(0.5) < 0.06, `${(over(0.5) * 100).toFixed(1)}% have open ground more than 50 cm over the floor: ${again}`);
  assert.ok(over(0.8) < 0.01, `${(over(0.8) * 100).toFixed(1)}% have open ground more than 80 cm over the floor: ${again}`);
  assert.ok(m.dug[0][0] < 1.3, `${m.dug[0][0].toFixed(2)} m at the ${m.dug[0][1]}: ${again}`);
});

test('every building stands on level ground', () => {
  const [out, name] = m.uneven;
  assert.ok(out < 0.15, `${(out * 100).toFixed(0)} cm from one side to the other under the ${name}: ${again}`);
});
