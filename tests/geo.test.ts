// Real-world coordinates to scene metres, checked against OpenStreetMap points the scene already matches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toScene } from '../src/scene/geo.ts';
import { ROUNDABOUT } from '../src/scene/layout.ts';

function near(p: { x: number; z: number }, x: number, z: number, tol: number, label: string): void {
  assert.ok(Math.abs(p.x - x) <= tol && Math.abs(p.z - z) <= tol, `${label}: expected (${x}, ${z}) ± ${tol}, got (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
}

test('the two OSM gate barriers land on the two gate lanes', () => {
  near(toScene(6.5919367, 0.4699198), 3.8, 0.9, 0.3, 'barrier on the +x lane');
  near(toScene(6.5918972, 0.4699764), -3.9, 1.3, 0.3, 'barrier on the -x lane');
});

test('Nogora Junction is 157 m out along Poly Road, 7 m to the +x side', () => {
  near(toScene(6.5930681, 0.4707629), 7.3, 156.9, 0.3, 'Nogora Junction');
});

test("the boulevard's carriageways in OSM end on the scene's roundabout", () => {
  const end = toScene(6.5907409, 0.468978);
  near(end, 4.4, -167.4, 0.3, 'inner end of the +x carriageway');
  const d = Math.hypot(end.x, end.z - ROUNDABOUT.z);
  assert.ok(d > ROUNDABOUT.island && d < ROUNDABOUT.road, `OSM end ${d.toFixed(1)} m from the roundabout's middle`);
});

test('real north points out of the campus and to the +x side, 110.6 m per 0.001°', () => {
  const a = toScene(6.59192, 0.46995);
  const b = toScene(6.59292, 0.46995);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(Math.abs(len - 110.6) < 0.5, `length ${len}`);
  assert.ok(Math.abs((b.x - a.x) / len - 0.616) < 0.01 && Math.abs((b.z - a.z) / len - 0.788) < 0.01);
});
