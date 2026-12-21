// Tests for Ho Life NPC Households, Lifestyles & Gameplay Roles (src/npcLife.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNpcGreeting,
  HOUSEHOLD_PORCHES,
  isPorchActive,
  lifestyleGoalFor,
  NPC_GROUPS,
  NPC_HOUSES,
  profileForAgent,
  scheduleSlotAt,
  tipForGroup,
} from '../src/npcLife.ts';

test('every NPC group has real Ho houses, a complete 24-hour schedule, greetings, and tips', () => {
  for (const group of Object.values(NPC_GROUPS)) {
    assert.ok(group.houses.length >= 1, `${group.id} needs at least one house`);
    assert.ok(group.schedule.length >= 4, `${group.id} needs a multi-part daily schedule`);
    assert.ok(group.tips.length >= 1, `${group.id} needs at least one tip`);
    // Every hour of the 24h day maps to a valid schedule slot with finite coordinates
    for (let h = 0; h < 24; h += 0.5) {
      const profile = { id: 1, name: 'Test', female: false, group, house: group.houses[0], roleTitle: group.label };
      const slot = scheduleSlotAt(profile, h);
      assert.ok(Number.isFinite(slot.at.x) && Number.isFinite(slot.at.z), `${group.id} at ${h}h has valid coords`);
      assert.ok(slot.doing.length > 0 && slot.place.length > 0);
    }
  }
  assert.ok(Object.keys(NPC_HOUSES).length >= 6, 'multiple distinct houses/hostels/compounds across Ho');
});

test('ordinary crowd walkers are deterministically distributed across students, traders, mechanics, and drivers with homes', () => {
  const seenGroups = new Set<string>();
  const seenHouses = new Set<string>();
  for (let id = 1; id <= 40; id++) {
    const p1 = profileForAgent(id, 'student', id % 2 === 0);
    const p2 = profileForAgent(id, 'student', id % 2 === 0);
    assert.deepEqual(p1, p2, 'deterministic profile for same agent id');
    seenGroups.add(p1.group.id);
    seenHouses.add(p1.house.id);
  }
  assert.ok(seenGroups.has('students') && seenGroups.has('traders') && seenGroups.has('mechanics') && seenGroups.has('drivers'));
  assert.ok(seenHouses.size >= 4, 'townspeople live in multiple distinct houses/hostels');
});

test('at night home hours, NPCs route back to their own house door; by day they go to work/campus', () => {
  const student = profileForAgent(1, 'student', false);
  const nightSlot = scheduleSlotAt(student, 23);
  const daySlot = scheduleSlotAt(student, 10);
  assert.equal(nightSlot.atHome, true);
  assert.deepEqual(nightSlot.at, student.house.door, 'night slot anchors to this NPC’s own house');
  assert.notDeepEqual(daySlot.at, nightSlot.at, 'daytime routine leaves home for campus/work');

  const g = lifestyleGoalFor(1, 'student', false, 23);
  assert.deepEqual(g, student.house.door);
});

test('each NPC group exposes its gameplay role action in buildNpcGreeting', () => {
  // Find one trader and one mechanic
  let trader = null;
  let mechanic = null;
  for (let id = 1; id < 50; id++) {
    const p = profileForAgent(id, 'student', true);
    if (p.group.id === 'traders' && !trader) trader = p;
    if (p.group.id === 'mechanics' && !mechanic) mechanic = p;
  }
  assert.ok(trader && mechanic);

  const traderG = buildNpcGreeting(trader, 10);
  assert.ok(traderG.actions.some((a) => a.perk === 'snack' && a.costPesewas === 300));

  const mechDamaged = buildNpcGreeting(mechanic, 11, { nearestVehicleDamaged: true });
  assert.ok(mechDamaged.actions.some((a) => a.perk === 'tuneup' && a.costPesewas === 500));

  const mechClean = buildNpcGreeting(mechanic, 11, { nearestVehicleDamaged: false });
  assert.ok(!mechClean.actions.some((a) => a.perk === 'tuneup'));

  const guard = profileForAgent(7, 'guard', false);
  assert.equal(guard.roleTitle, 'HTU Security Guard');
  assert.ok(tipForGroup(guard).length > 10);
});

test('every Ho household has a visible signboard, named porch residents, and morning/evening active windows', () => {
  assert.equal(HOUSEHOLD_PORCHES.length, Object.keys(NPC_HOUSES).length);
  for (const porch of HOUSEHOLD_PORCHES) {
    assert.ok(porch.signText.includes('🏠'), `${porch.house.id} sign text`);
    assert.ok(porch.residents.length >= 1, `${porch.house.id} has porch residents`);
    assert.equal(isPorchActive(porch, 7), true, `${porch.house.id} active in morning`);
    assert.equal(isPorchActive(porch, 19), true, `${porch.house.id} active in evening`);
    assert.equal(isPorchActive(porch, 2), false, `${porch.house.id} asleep at 02:00`);
  }
});
