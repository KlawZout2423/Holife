import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PassengerRide, pickRideDestinations } from '../src/passengerRide.ts';
import type { FareStop } from '../src/fares.ts';
import { GhanaLife } from '../src/ghanaLife.ts';

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

function fakePurse(initial: number) {
  let p = initial;
  return {
    get pesewas() { return p; },
    spend(n: number) { if (n > p) return false; p -= n; return true; },
    receive(n: number) { p += n; },
  };
}

const STOPS: FareStop[] = [
  { name: 'Here', x: 0, z: 0, wait: { x: 1, z: 0 } },
  { name: 'HTU Gate', x: 0, z: 120, wait: { x: 1, z: 120 } },
  { name: 'Nogora Junction', x: 7, z: 160, wait: { x: 8, z: 160 } },
  { name: 'Mirage', x: 100, z: -1192, wait: { x: 101, z: -1192 } },
];

describe('Paying Passenger Rides', () => {
  it('filters out stops closer than 60 m and prices stops by distance', () => {
    const opts = pickRideDestinations({ x: 0, z: 0 }, STOPS);
    assert.ok(!opts.some((o) => o.stop.name === 'Here'));
    assert.equal(opts.length, 3);
    assert.ok(opts[0].price >= 300);
    assert.ok(opts[2].price > opts[0].price);
  });

  it('supports paying via Cash or Ho MoMo and detects arrival', () => {
    const ride = new PassengerRide();
    const purse = fakePurse(1_000);
    const gl = new GhanaLife(fakeStorage(), 0);
    const startMomo = gl.momoPesewas;

    ride.board(0, { x: 0, z: 0 }, STOPS);
    assert.equal(ride.phase, 'choosing');

    const picked = ride.choose(0, 'momo', purse, gl);
    assert.equal(picked.ok, true);
    assert.equal(ride.phase, 'riding');
    assert.equal(gl.momoPesewas, startMomo - picked.price!);
    assert.equal(purse.pesewas, 1_000);

    // Still far away -> null
    assert.equal(ride.step({ x: 0, z: 50 }, 5, true), null);
    // At stop and slowed down -> arrived
    const dest = ride.destination!;
    assert.equal(ride.step({ x: dest.x, z: dest.z }, 0.2, true), 'arrived');
    assert.equal(ride.phase, 'arrived');

    // Stepping off cleanly resets to idle
    assert.equal(ride.step({ x: dest.x, z: dest.z }, 0, false), 'ended');
    assert.equal(ride.phase, 'idle');
  });

  it('cancels with zero cost if player steps off while choosing', () => {
    const ride = new PassengerRide();
    ride.board(1, { x: 0, z: 0 }, STOPS);
    assert.equal(ride.step({ x: 0, z: 0 }, 0, false), 'ended');
    assert.equal(ride.phase, 'idle');
  });
});
