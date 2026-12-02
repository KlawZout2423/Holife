/**
 * Ho Living — Poly Road Modern Hostel & Housing Agency NPCs and guided room tour.
 * Spawns Agent Kojo outside the glass entrance and a dedicated Desk Officer seated at the agency computer.
 */
import type * as THREE from 'three';
import type { Agent, Crowd } from './crowd.ts';
import { CROWD_MODELS } from './crowdView.ts';
import { isTyping } from './network/identity.ts';
import { SHOWROOM } from './scene/showroom.ts';
import { beacon, dispose, labelSprite } from './ui/fares.ts';
import type { Minimap } from './ui/minimap.ts';
import { toast } from './ui/toast.ts';
import type { WorldInfo } from './world.ts';

const CSS = `
#ho-hg-prompt {
  position: fixed; z-index: 91; left: 50%; bottom: 120px; transform: translateX(-50%); display: none;
  pointer-events: auto; cursor: pointer; border: 0; border-radius: 999px; padding: 8px 16px;
  background: rgba(14, 18, 28, .9); color: #fff; font: 600 14px system-ui, sans-serif;
  border: 1px solid rgba(52, 211, 153, .45); box-shadow: 0 4px 16px rgba(0,0,0,.45);
}
#ho-hg-prompt kbd { font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18); border-radius: 4px; padding: 1px 6px; margin-right: 6px; }

#ho-hg-talk {
  position: fixed; z-index: 96; left: 50%; bottom: 24px; transform: translateX(-50%); display: none;
  pointer-events: auto; width: min(480px, calc(100vw - 32px)); box-sizing: border-box;
  background: rgba(13, 18, 32, .96); color: #fff; border-radius: 16px;
  border: 1px solid rgba(52, 211, 153, .28); box-shadow: 0 10px 34px rgba(0,0,0,.55);
  padding: 12px 14px; font: 14px/1.35 system-ui, sans-serif;
}
#ho-hg-talk .who { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#ho-hg-talk .who b { font-size: 15px; color: #34d399; }
#ho-hg-talk .who span { font-size: 12px; color: rgba(255,255,255,.55); }
#ho-hg-talk .line { margin: 7px 0 4px; font-size: 15px; }
#ho-hg-talk .reply { margin: 7px 0 4px; font-size: 14px; color: #a7f3d0; }
#ho-hg-talk .opts { display: flex; flex-direction: column; gap: 6px; margin-top: 9px; }
#ho-hg-talk .opts button {
  text-align: left; cursor: pointer; border: 0; border-radius: 9px; padding: 8px 11px;
  background: rgba(255,255,255,.1); color: #fff; font: 14px system-ui, sans-serif;
}
#ho-hg-talk .opts button:hover { background: rgba(255,255,255,.18); }
#ho-hg-talk .opts kbd { font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18); border-radius: 4px; padding: 1px 6px; margin-right: 6px; }
`;

const TALK_DIST = 3.4;
const LEAVE_DIST = 5.5;
const LOFT_TARGET = { x: 34.8, z: 422.5 };

type NpcId = 'agent' | 'officer';

interface TalkOption {
  id: string;
  label: string;
}

interface NpcDialog {
  name: string;
  role: string;
  line: string;
  options: TalkOption[];
}

const DIALOGS: Record<NpcId, NpcDialog> = {
  agent: {
    name: 'Kojo',
    role: 'Housing Agent · Ho Living',
    line: 'Welcome to Ho Living! Looking for a clean hostel bed or a modern loft near HTU?',
    options: [
      { id: 'tour', label: 'Show me the loft upstairs (↑)' },
      { id: 'prices', label: 'What are the monthly rates?' },
      { id: 'close', label: 'Maybe later' },
    ],
  },
  officer: {
    name: 'Efua',
    role: 'Agency Desk Officer',
    line: 'Good day! I handle tenancy paperwork, student ID checks, and key handovers here.',
    options: [
      { id: 'docs', label: 'What do I need to rent a room?' },
      { id: 'close', label: 'Thanks, just looking around' },
    ],
  },
};

export interface HousingGame {
  readonly talking: boolean;
  /** The clerk at the furnished desk, lent to Chapter 01 while the admissions conversation is happening. */
  readonly deskOfficer: Agent | null;
  /** Let the opening story own the seated clerk's prompt and talk card while the office objective is active. */
  setDeskOfficerSuspended(on: boolean): void;
  update(dt: number, me: { x: number; z: number }): void;
  dispose(): void;
}

export function createHousingGame(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  minimap: Minimap | null;
}): HousingGame | null {
  const { scene, world, crowd, minimap } = opts;
  if (!crowd) return null;

  if (typeof document !== 'undefined' && !document.getElementById('ho-hg-css')) {
    const style = document.createElement('style');
    style.id = 'ho-hg-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // Spawn Agent Kojo just outside the glass entrance facing Poly Road.
  const agentModelFilter = (m: number) => {
    const entry = CROWD_MODELS[m];
    return !!entry && !entry.female && (entry.role === 'staff' || entry.url.includes('male_adult_04'));
  };
  const { x, z, faceX, faceZ } = SHOWROOM.agentPos;
  const kojoAgent: Agent | null = crowd.placeWaiting(x, z, faceX - x, faceZ - z, agentModelFilter);
  const kojoTag = labelSprite('💬 Kojo · Agent', 'rgba(16, 185, 129, .92)', '#042f2e', 0.45);
  scene.add(kojoTag);

  // Seat a dedicated office worker at the housing agency computer desk.
  const staffIndex = CROWD_MODELS.findIndex((m) => m.url.includes('business_female_01'));
  const officerAgent: Agent | null = crowd.placeSeated(world.showroom.agencySeat, staffIndex >= 0 ? staffIndex : 0);
  const officerTag = labelSprite('Efua · Desk Officer', 'rgba(30, 41, 59, .92)', '#f8fafc', 0.38);
  scene.add(officerTag);

  const promptEl = document.createElement('button');
  promptEl.id = 'ho-hg-prompt';
  document.body.appendChild(promptEl);

  const talkEl = document.createElement('div');
  talkEl.id = 'ho-hg-talk';
  document.body.appendChild(talkEl);

  let activeNpc: NpcId | null = null;
  let nearNpc: NpcId | null = null;
  let tourBeacon: THREE.Group | null = null;
  let tourActive = false;
  let officerSuspended = false;

  const clearTour = () => {
    tourActive = false;
    if (tourBeacon) {
      dispose(tourBeacon);
      tourBeacon = null;
    }
    minimap?.setMarkers([], 'housing');
  };

  const startTour = () => {
    clearTour();
    tourActive = true;
    tourBeacon = beacon('#34d399');
    tourBeacon.position.set(LOFT_TARGET.x, SHOWROOM.loftY, LOFT_TARGET.z);
    scene.add(tourBeacon);
    minimap?.setMarkers([{ x: LOFT_TARGET.x, z: LOFT_TARGET.z, color: '#34d399', label: 'Loft' }], 'housing');
    toast('Follow the floating timber stairs up to inspect the loft bedroom.', 'friend');
  };

  const closeTalk = () => {
    activeNpc = null;
    talkEl.style.display = 'none';
  };

  const renderTalk = (npc: NpcId, reply?: string) => {
    const d = DIALOGS[npc];
    const btns = d.options
      .map((o, i) => `<button type="button" data-id="${o.id}"><kbd>${i + 1}</kbd>${o.label}</button>`)
      .join('');
    talkEl.innerHTML = `
      <div class="who"><b>${d.name}</b><span>${d.role}</span></div>
      <div class="line">${d.line}</div>
      ${reply ? `<div class="reply">${reply}</div>` : ''}
      <div class="opts">${btns}</div>
    `;
    talkEl.style.display = 'block';
    promptEl.style.display = 'none';
  };

  const openTalk = (npc: NpcId) => {
    activeNpc = npc;
    renderTalk(npc);
  };

  const pickOption = (id: string) => {
    if (!activeNpc) return;
    if (id === 'close') {
      closeTalk();
      return;
    }
    if (id === 'tour') {
      startTour();
      renderTalk('agent', 'Head inside past the lounge and climb the floating timber stairs to the loft!');
      return;
    }
    if (id === 'prices') {
      renderTalk(
        'agent',
        'Shared Hostel: GH₵ 120/mo · Studio Loft: GH₵ 320/mo · Premium: GH₵ 550/mo. Always inspect before paying!',
      );
      return;
    }
    if (id === 'docs') {
      renderTalk('officer', 'Bring your HTU student ID, an emergency contact, and inspect the room with Kojo first.');
    }
  };

  const onTalkClick = (e: MouseEvent) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (btn?.dataset.id) pickOption(btn.dataset.id);
  };
  const onPromptClick = () => {
    if (nearNpc) openTalk(nearNpc);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
    if (activeNpc) {
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
        closeTalk();
        e.preventDefault();
        return;
      }
      const keyIdx = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : e.code === 'Digit3' ? 2 : -1;
      if (keyIdx >= 0) {
        const btns = talkEl.querySelectorAll<HTMLButtonElement>('.opts button[data-id]');
        const id = btns[keyIdx]?.dataset.id;
        if (id) {
          pickOption(id);
          e.preventDefault();
        }
      }
      return;
    }
    if (e.code === 'KeyT' && nearNpc) {
      openTalk(nearNpc);
      e.preventDefault();
    }
  };

  talkEl.addEventListener('click', onTalkClick);
  promptEl.addEventListener('click', onPromptClick);
  window.addEventListener('keydown', onKeyDown);

  return {
    get talking() {
      return activeNpc !== null;
    },
    get deskOfficer() {
      return officerAgent;
    },
    setDeskOfficerSuspended(on: boolean) {
      officerSuspended = on;
      if (on && activeNpc === 'officer') closeTalk();
      if (on && nearNpc === 'officer') promptEl.style.display = 'none';
    },
    update(dt, me) {
      if (kojoAgent) {
        kojoTag.position.set(kojoAgent.x, kojoAgent.y + 2.22, kojoAgent.z);
        kojoTag.visible = Math.hypot(me.x - kojoAgent.x, me.z - kojoAgent.z) < 28;
      } else {
        kojoTag.visible = false;
      }
      if (officerAgent) {
        officerTag.position.set(officerAgent.x, officerAgent.y + 1.85, officerAgent.z);
        // During Chapter 01 the opening story labels this same seated agent as the admissions clerk.
        officerTag.visible = !officerSuspended && Math.hypot(me.x - officerAgent.x, me.z - officerAgent.z) < 14;
      } else {
        officerTag.visible = false;
      }

      if (tourActive) {
        if (tourBeacon) tourBeacon.rotation.y += dt * 1.4;
        if (Math.hypot(me.x - LOFT_TARGET.x, me.z - LOFT_TARGET.z) < 2.2) {
          clearTour();
          toast('Loft Bedroom: modern bed, study desk, wardrobe & balcony.', 'friend');
        }
      }

      let candidate: NpcId | null = null;
      if (kojoAgent && Math.hypot(me.x - kojoAgent.x, me.z - kojoAgent.z) <= TALK_DIST) {
        candidate = 'agent';
      } else if (!officerSuspended && officerAgent && Math.hypot(me.x - officerAgent.x, me.z - officerAgent.z) <= TALK_DIST) {
        candidate = 'officer';
      }
      nearNpc = candidate;

      if (activeNpc) {
        const target = activeNpc === 'agent' ? kojoAgent : officerAgent;
        if (target && Math.hypot(me.x - target.x, me.z - target.z) > LEAVE_DIST) closeTalk();
      } else if (candidate) {
        const label = candidate === 'agent' ? 'Talk to Kojo (Agent)' : 'Talk to Efua (Desk Officer)';
        promptEl.innerHTML = `<kbd>T</kbd>${label}`;
        promptEl.style.display = 'block';
      } else {
        promptEl.style.display = 'none';
      }
    },
    dispose() {
      clearTour();
      if (kojoAgent) crowd.release(kojoAgent);
      if (officerAgent) crowd.release(officerAgent);
      dispose(kojoTag);
      dispose(officerTag);
      talkEl.removeEventListener('click', onTalkClick);
      promptEl.removeEventListener('click', onPromptClick);
      window.removeEventListener('keydown', onKeyDown);
      promptEl.remove();
      talkEl.remove();
    },
  };
}
