// Interactive Ho Life NPC Lifestyles & Roles (browser adapter for src/npcLife.ts).
// Lets the player walk up to any townsperson (students, Poly Road traders, JMTC mechanics,
// footballers, GPRTU drivers, campus guards & staff), see their name, house and current activity,
// and press T (or tap) to greet them and use their group's gameplay role.
import type * as THREE from 'three';
import type { Agent, Crowd } from './crowd.ts';
import type { Motion } from './driving.ts';
import type { FaresGame } from './faresGame.ts';
import { isFemaleModel } from './faresGame.ts';
import type { GhanaLife } from './ghanaLife.ts';
import { wasPressed } from './input.ts';
import { isTyping } from './network/identity.ts';
import {
  buildNpcGreeting,
  HOUSEHOLD_PORCHES,
  isPorchActive,
  NPC_GROUPS,
  profileForAgent,
  scheduleSlotAt,
  tipForGroup,
  type HouseholdPorch,
  type NpcAction,
  type NpcProfile,
} from './npcLife.ts';
import { boardingOf, taken, type Seat } from './seating.ts';
import { dispose, labelSprite } from './ui/fares.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';
import type { WorldInfo } from './world.ts';

const TALK_DIST = 3.2;
const LEAVE_DIST = 5.2;
const SIGN_RANGE = 42;
const PORCH_NEAR = 58;
const PORCH_FAR = 76;

const CSS = `
#ho-npc-prompt {
  position: fixed; z-index: 88; left: 50%; bottom: 120px; transform: translateX(-50%); display: none;
  pointer-events: auto; cursor: pointer; border: 1px solid rgba(255,255,255,.22); border-radius: 999px;
  padding: 7px 15px; background: rgba(14, 18, 28, .9); color: #fff;
  font: 600 13px system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.45);
  max-width: calc(100vw - 24px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#ho-npc-prompt kbd {
  font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18);
  border-radius: 4px; padding: 1px 6px; margin-right: 6px;
}
#ho-npc-prompt .sub { color: rgba(255,255,255,.65); font-weight: 500; margin-left: 5px; }

#ho-npc-card {
  position: fixed; z-index: 95; left: 50%; bottom: 24px; transform: translateX(-50%); display: none;
  pointer-events: auto; width: min(460px, calc(100vw - 28px)); box-sizing: border-box;
  background: rgba(13, 18, 32, .96); color: #fff; border-radius: 16px;
  border: 1px solid rgba(255,255,255,.16); box-shadow: 0 10px 34px rgba(0,0,0,.55);
  padding: 13px 15px; font: 14px/1.38 system-ui, sans-serif;
}
#ho-npc-card .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
#ho-npc-card .name { font-size: 15px; font-weight: 700; }
#ho-npc-card .badge {
  font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: rgba(255,255,255,.12); color: #fff;
}
#ho-npc-card .meta { font-size: 12px; color: rgba(255,255,255,.62); margin-top: 3px; }
#ho-npc-card .line { margin: 9px 0 6px; font-size: 14px; color: #f8fafc; }
#ho-npc-card .reply { margin: 7px 0 4px; font-size: 13.5px; color: #a7f3d0; }
#ho-npc-card .opts { display: flex; flex-direction: column; gap: 6px; margin-top: 9px; }
#ho-npc-card .opts button {
  text-align: left; cursor: pointer; border: 0; border-radius: 9px; padding: 8px 11px;
  background: rgba(255,255,255,.1); color: #fff; font: 13.5px system-ui, sans-serif;
}
#ho-npc-card .opts button:hover { background: rgba(255,255,255,.18); }
#ho-npc-card .opts kbd {
  font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18);
  border-radius: 4px; padding: 1px 6px; margin-right: 6px;
}
`;

export interface VehicleFleetLike {
  readonly spots: readonly { x: number; z: number }[];
  readonly motions: readonly Motion[];
}

export interface NpcLifeGame {
  readonly talking: boolean;
  update(dt: number, hours: number, me: { x: number; z: number }, seated: boolean): void;
  dispose(): void;
}

export function createNpcLifeGame(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  fares: FaresGame | null;
  ghana: GhanaLife | null;
  fleets: readonly (VehicleFleetLike | null | undefined)[];
  blocked: () => boolean;
}): NpcLifeGame | null {
  const { scene, world, crowd, fares, ghana, fleets, blocked } = opts;
  if (!crowd || typeof document === 'undefined') return null;

  if (!document.getElementById('ho-npc-css')) {
    const style = document.createElement('style');
    style.id = 'ho-npc-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const promptEl = document.createElement('button');
  promptEl.id = 'ho-npc-prompt';
  promptEl.type = 'button';
  document.body.appendChild(promptEl);

  const cardEl = document.createElement('div');
  cardEl.id = 'ho-npc-card';
  document.body.appendChild(cardEl);

  let nearest: Agent | null = null;
  let activeAgent: Agent | null = null;
  let activeProfile: NpcProfile | null = null;
  let activeActions: readonly NpcAction[] = [];
  let tipClicks = 0;
  let lastHours = 9;
  const claimedDay = new Set<string>();

  // Visible household signboards (shown only when within SIGN_RANGE so the town skyline stays clean).
  const signs = HOUSEHOLD_PORCHES.map((porch) => {
    const group = NPC_GROUPS[porch.groupId];
    const sprite = labelSprite(porch.signText, 'rgba(13, 18, 32, .86)', group.accent, 0.52);
    const { x, z } = porch.house.door;
    sprite.position.set(x, world.ground(x, z) + 2.85, z);
    sprite.visible = false;
    scene.add(sprite);
    return { porch, sprite };
  });

  // Porch/yard residents keyed by `${house.id}:${idx}`, with their explicit household profile.
  const porchAgents = new Map<string, Agent>();
  const residentProfiles = new Map<number, NpcProfile>();

  const profileOf = (a: Agent): NpcProfile =>
    residentProfiles.get(a.id) ?? profileForAgent(a.id, a.role ?? 'student', isFemaleModel(a.model));

  const freePorchSeat = (at: { x: number; z: number }): Seat | null => {
    let best: Seat | null = null;
    let bestD = 9;
    for (const s of world.seats) {
      if (taken.has(s) || boardingOf(s)) continue;
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };

  const syncPorches = (hours: number, me: { x: number; z: number }) => {
    for (const { porch, sprite } of signs) {
      const d = Math.hypot(porch.house.door.x - me.x, porch.house.door.z - me.z);
      sprite.visible = d <= SIGN_RANGE;
      const active = isPorchActive(porch, hours);
      porch.residents.forEach((res, idx) => {
        const key = `${porch.house.id}:${idx}`;
        const existing = porchAgents.get(key);
        if (!active || d > PORCH_FAR) {
          if (existing) {
            residentProfiles.delete(existing.id);
            porchAgents.delete(key);
            if (activeAgent === existing) close();
            crowd.dismiss(existing);
          }
          return;
        }
        if (existing && crowd.agents.includes(existing)) return;
        if (existing) {
          residentProfiles.delete(existing.id);
          porchAgents.delete(key);
        }
        if (d > PORCH_NEAR) return;
        const group = NPC_GROUPS[porch.groupId];
        const rx = porch.house.door.x + res.offset[0];
        const rz = porch.house.door.z + res.offset[1];
        const seat = freePorchSeat({ x: rx, z: rz });
        const modelOk = (m: number) => isFemaleModel(m) === res.female;
        let agent: Agent | null = null;
        if (seat) {
          // Try seating them on a nearby porch/compound bench or chair if one is free.
          for (let m = 0; m < 20; m++) {
            if (!modelOk(m)) continue;
            agent = crowd.placeSeated(seat, m);
            if (agent) break;
          }
        }
        if (!agent) {
          agent = crowd.placeWaiting(rx, rz, me.x - rx, me.z - rz, modelOk);
        }
        if (agent) {
          porchAgents.set(key, agent);
          residentProfiles.set(agent.id, {
            id: agent.id,
            name: res.name,
            female: res.female,
            group,
            house: porch.house,
            roleTitle: `${porch.house.name} Neighbour`,
          });
        }
      });
    }
  };

  const nearestDamagedVehicle = (me: { x: number; z: number }): Motion | null => {
    let best: Motion | null = null;
    let bestD = 18;
    for (const f of fleets) {
      if (!f) continue;
      for (let i = 0; i < f.spots.length; i++) {
        const m = f.motions[i];
        if (!m || m.condition >= 0.99) continue;
        const d = Math.hypot(f.spots[i].x - me.x, f.spots[i].z - me.z);
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
    }
    return best;
  };

  const close = () => {
    activeAgent = null;
    activeProfile = null;
    activeActions = [];
    cardEl.style.display = 'none';
  };

  const renderCard = (reply?: string) => {
    if (!activeAgent || !activeProfile) return;
    const day = Math.floor(lastHours / 24);
    const claimKey = `${day}:${activeProfile.id}`;
    const g = buildNpcGreeting(activeProfile, lastHours, {
      nearestVehicleDamaged: nearestDamagedVehicle(activeAgent) !== null,
      claimedToday: claimedDay.has(claimKey),
    });
    activeActions = g.actions;
    const btns = g.actions
      .map((a, idx) => `<button type="button" data-idx="${idx}"><kbd>${idx + 1}</kbd>${a.label}</button>`)
      .join('');
    cardEl.innerHTML =
      `<div class="head"><span class="name" style="color:${g.profile.group.accent}">${g.profile.name}</span><span class="badge">${g.profile.group.badge}</span></div>` +
      `<div class="meta">🏠 Lives at ${g.profile.house.name} (${g.profile.house.district}) · ${g.slot.doing}</div>` +
      `<div class="line">“${g.line}”</div>` +
      (reply ? `<div class="reply">${reply}</div>` : '') +
      `<div class="opts">${btns}<button type="button" data-close="1"><kbd>Esc</kbd>Catch you later</button></div>`;
    cardEl.style.display = 'block';
  };

  const runAction = (idx: number) => {
    const act = activeActions[idx];
    if (!act || !activeAgent || !activeProfile) return;
    const day = Math.floor(lastHours / 24);
    const claimKey = `${day}:${activeProfile.id}`;
    if (act.perk === 'snack') {
      const cost = act.costPesewas ?? 300;
      if (fares && !fares.wallet.spend(cost)) {
        renderCard(`You need ${cedis(cost)} cash for a fresh snack.`);
        return;
      }
      const energy = ghana?.boostEnergy(25, 'Roadside snack') ?? 100;
      toast(`🥭 Bought street snack from ${activeProfile.name} · Energy ${energy}%`, 'money');
      renderCard(`“Enjoy! Fresh from Poly Road.” (Energy now ${energy}%)`);
    } else if (act.perk === 'tuneup') {
      const damaged = nearestDamagedVehicle(activeAgent);
      if (!damaged) {
        renderCard('“Your ride looks clean already — bring it by if you scrape a wall!”');
        return;
      }
      const cost = act.costPesewas ?? 500;
      if (fares && !fares.wallet.spend(cost)) {
        renderCard(`A quick roadside tune-up costs ${cedis(cost)}.`);
        return;
      }
      damaged.condition = Math.min(1, damaged.condition + 0.25);
      const pct = Math.round(damaged.condition * 100);
      toast(`🔧 ${activeProfile.name} patched your vehicle to ${pct}%!`, 'money');
      renderCard(`“Tightened the bolts and patched the body — you’re up to ${pct}%!”`);
    } else if (act.perk === 'study-tip') {
      if (claimedDay.has(claimKey)) {
        renderCard(tipForGroup(activeProfile, ++tipClicks));
        return;
      }
      claimedDay.add(claimKey);
      fares?.wallet.receive(500);
      toast(`📚 ${activeProfile.name} tipped you GH₵ 5.00 for the study notes!`, 'money');
      renderCard(`“Chale, these notes just saved my quiz! Take GH₵ 5 for waakye.”`);
    } else if (act.perk === 'pep-boost') {
      if (claimedDay.has(claimKey)) {
        renderCard(tipForGroup(activeProfile, ++tipClicks));
        return;
      }
      claimedDay.add(claimKey);
      const energy = ghana?.boostEnergy(15) ?? 100;
      toast(`⚽ Warm-up pep with ${activeProfile.name} · Energy ${energy}%`, 'friend');
      renderCard(`“Keep your shoulders loose and breathe steady! Energy up to ${energy}%.”`);
    } else {
      renderCard(`“${tipForGroup(activeProfile, ++tipClicks)}”`);
    }
  };

  const openTalk = (agent: Agent, me: { x: number; z: number }) => {
    activeAgent = agent;
    activeProfile = profileOf(agent);
    if (!agent.seated) crowd.perform(agent, 'Wave', 1.6, me);
    if (document.pointerLockElement) document.exitPointerLock();
    renderCard();
  };

  promptEl.addEventListener('click', () => {
    if (nearest && !activeAgent) openTalk(nearest, { x: nearest.x, z: nearest.z });
  });

  cardEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.close) close();
    else if (btn.dataset.idx !== undefined) runAction(Number(btn.dataset.idx));
  });

  const onKey = (e: KeyboardEvent) => {
    if (!activeAgent || isTyping()) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : NaN;
    if (digit >= 1 && digit <= activeActions.length) {
      e.preventDefault();
      e.stopPropagation();
      runAction(digit - 1);
    }
  };
  window.addEventListener('keydown', onKey, true);

  let shownPrompt = '';

  return {
    get talking() {
      return activeAgent !== null;
    },
    update(_dt, hours, me, seated) {
      lastHours = hours;
      syncPorches(hours, me);
      if (activeAgent) {
        promptEl.style.display = 'none';
        shownPrompt = '';
        const gone = !crowd.agents.includes(activeAgent) || Math.hypot(activeAgent.x - me.x, activeAgent.z - me.z) > LEAVE_DIST;
        if (gone || blocked() || seated) close();
        return;
      }
      if (seated || blocked()) {
        nearest = null;
        if (shownPrompt) {
          promptEl.style.display = 'none';
          shownPrompt = '';
        }
        return;
      }
      // If cast or housing prompt is already visible on screen, don't stack a second T prompt on top of it.
      const castVisible = document.getElementById('ho-cast-prompt')?.style.display === 'block' ||
        document.getElementById('ho-hg-prompt')?.style.display === 'block';
      if (castVisible) {
        nearest = null;
        if (shownPrompt) {
          promptEl.style.display = 'none';
          shownPrompt = '';
        }
        return;
      }

      let best: Agent | null = null;
      let bestD = TALK_DIST;
      for (const a of crowd.agents) {
        const isResident = residentProfiles.has(a.id);
        if (!isResident && (a.seated || a.seat)) continue;
        // Skip held agents from main cast / housing / first-day unless they are porch residents, guards or staff.
        if (a.held && !isResident && a.role !== 'guard' && a.role !== 'staff') continue;
        const d = Math.hypot(a.x - me.x, a.z - me.z);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      nearest = best;
      if (!best) {
        if (shownPrompt) {
          promptEl.style.display = 'none';
          shownPrompt = '';
        }
        return;
      }
      const prof = profileOf(best);
      const slot = scheduleSlotAt(prof, hours);
      const activity = residentProfiles.has(best.id) ? `at ${prof.house.name}` : slot.doing;
      const html = `<kbd>T</kbd>${prof.name} · ${prof.roleTitle}<span class="sub">(${activity})</span>`;
      if (html !== shownPrompt) {
        shownPrompt = html;
        promptEl.innerHTML = html;
      }
      promptEl.style.display = 'block';
      if (!isTyping() && wasPressed('KeyT')) openTalk(best, me);
    },
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      for (const a of porchAgents.values()) crowd.dismiss(a);
      porchAgents.clear();
      residentProfiles.clear();
      for (const { sprite } of signs) {
        scene.remove(sprite);
        dispose(sprite);
      }
      promptEl.remove();
      cardEl.remove();
    },
  };
}
