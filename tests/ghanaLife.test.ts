import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GhanaLife,
  gridZoneOf,
  isZoneDumsor,
  lampPowerAt,
  MOMO_STEP,
  SUSU_CONTRIBUTION,
  SUSU_PAYOUT,
  SUSU_TARGET_STEPS,
} from '../src/ghanaLife.ts';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

function fakePurse(initial = 0) {
  let pesewas = initial;
  return {
    get pesewas() {
      return pesewas;
    },
    spend(n: number) {
      if (n > pesewas) return false;
      pesewas -= n;
      return true;
    },
    receive(n: number) {
      pesewas += n;
    },
  };
}

describe('GhanaLife living systems (MoMo, Susu, Energy, Battery, Dumsor)', () => {
  it('separates pocket cash from safe Ho MoMo through deposit & withdraw', () => {
    const store = fakeStorage();
    const purse = fakePurse(6_000);
    const gl = new GhanaLife(store, 0);
    const startMomo = gl.momoPesewas;

    const dep = gl.depositMomo(purse, MOMO_STEP);
    assert.equal(dep.ok, true);
    assert.equal(purse.pesewas, 4_000);
    assert.equal(gl.momoPesewas, startMomo + MOMO_STEP);

    const wd = gl.withdrawMomo(purse, MOMO_STEP);
    assert.equal(wd.ok, true);
    assert.equal(purse.pesewas, 6_000);
    assert.equal(gl.momoPesewas, startMomo);

    // Persistence check
    gl.depositMomo(purse, MOMO_STEP);
    const reloaded = new GhanaLife(store, 0);
    assert.equal(reloaded.momoPesewas, startMomo + MOMO_STEP);
  });

  it('enforces one Campus Susu round per game day and pays GH₵ 100 on step 5', () => {
    const gl = new GhanaLife(fakeStorage(), 0);
    const purse = fakePurse(20_000);
    const startMomo = gl.momoPesewas;

    for (let i = 1; i < SUSU_TARGET_STEPS; i++) {
      const hour = (i - 1) * 24 + 9;
      const r = gl.paySusu(purse, hour);
      assert.equal(r.ok, true);
      assert.equal(r.payout, false);
      assert.equal(gl.susuStep, i);
      // Same game day cannot pay twice
      const dup = gl.paySusu(purse, hour + 2);
      assert.equal(dup.ok, false);
    }

    const final = gl.paySusu(purse, (SUSU_TARGET_STEPS - 1) * 24 + 9);
    assert.equal(final.ok, true);
    assert.equal(final.payout, true);
    assert.equal(gl.susuStep, 0);
    assert.equal(gl.susuCirclesDone, 1);
    const totalRemaining = purse.pesewas + gl.momoPesewas;
    assert.equal(totalRemaining, 20_000 + startMomo + SUSU_PAYOUT - SUSU_CONTRIBUTION * SUSU_TARGET_STEPS);

    // After reloading, the session clock starts back at day 0 — Susu must unlock instead of locking for hours
    const futureStore = fakeStorage();
    const g1 = new GhanaLife(futureStore, 0);
    assert.equal(g1.paySusu(fakePurse(5_000), 3 * 24 + 10).ok, true);
    const gReloaded = new GhanaLife(futureStore, 0);
    assert.equal(gReloaded.canPaySusu(10), true);
  });

  it('restores energy from street food, does not refill while driving, and recharges battery from cables', () => {
    const gl = new GhanaLife(fakeStorage(), 0);
    const startEnergy = gl.energy;
    gl.step(20, 14, { moving: false, sprinting: false, seated: true, driving: true, indoors: false, x: 12, z: 320, phoneOpen: false });
    assert.ok(gl.energy < startEnergy, 'Driving should not trigger bench rest regen');

    // Sprint until tired
    for (let i = 0; i < 420; i++) {
      gl.step(1, 14, { moving: true, sprinting: true, seated: false, driving: false, indoors: false, x: 12, z: 320, phoneOpen: true });
    }
    assert.ok(gl.fatigued, `Expected fatigued after long sprint, energy=${gl.energy}`);

    const eat = gl.consume('waakye');
    assert.equal(eat.ok, true);
    assert.ok(!gl.fatigued);
    assert.equal(gl.lastMeal, 'Waakye');

    const beforeBatt = gl.phoneBattery;
    const chg = gl.consume('cable');
    assert.equal(chg.ok, true);
    assert.ok(gl.phoneBattery >= beforeBatt);
  });

  it('rotates ECG dumsor between Campus and Ho Town (including Mirage/Maryland) and announces first outage', () => {
    assert.equal(gridZoneOf(0, -40), 'campus');
    assert.equal(gridZoneOf(12, 320), 'town');
    assert.equal(gridZoneOf(100.1, -1192.4), 'town', 'Mirage is town, not campus');
    assert.equal(gridZoneOf(-527.5, -341.4), 'town', 'Maryland is town, not campus');

    // Hour 0..5 -> phase 0 -> campus dumsor, town on
    assert.equal(isZoneDumsor(2, 'campus', 0), true);
    assert.equal(isZoneDumsor(2, 'town', 0), false);
    assert.equal(lampPowerAt(2, 0, -40, 'street', 0), 0);
    assert.ok(lampPowerAt(2, 0, -40, 'stall', 0) > 0.5, 'Stalls stay dimly lit on generator/lantern');
    assert.equal(lampPowerAt(2, 12, 320, 'street', 0), 1);

    // Hour 12..17 -> phase 2 (both on), then Hour 18..23 -> phase 0 (campus blackout) announces on first outage!
    const gl = new GhanaLife(fakeStorage(), 0);
    const boot = gl.step(0.1, 14, { moving: false, sprinting: false, seated: false, indoors: false, x: 0, z: -40, phoneOpen: false });
    assert.equal(boot.gridAlert, undefined);
    const outage = gl.step(0.1, 19, { moving: false, sprinting: false, seated: false, indoors: false, x: 0, z: -40, phoneOpen: false });
    assert.ok(outage.gridAlert?.includes('Dumsor'), `Expected Dumsor alert, got ${outage.gridAlert}`);
  });

  it('builds situational NPC AI context reflecting live dumsor and recent food', () => {
    const gl = new GhanaLife(fakeStorage(), 0);
    gl.consume('kelewele');
    const ctx = gl.npcContext(20, 12, 320, '1x Sobolo');
    assert.ok(ctx.includes('Poly Road'));
    assert.ok(ctx.includes('Kelewele'));
    assert.ok(ctx.includes('Sobolo'));
  });
});
