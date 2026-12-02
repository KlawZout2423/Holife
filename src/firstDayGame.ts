/**
 * World & UI integration for Chapter 01 · Fresh Start ("First Day in Ho").
 * Uses existing crowd waiting, 3D beacon, minimap markers, toast, and uiState systems. The bus run is booked through
 * busLineGame.ts; the seated admissions clerk is the housing agency's furnished desk officer, lent to the story for
 * the office beat; the room card and side notices are their own small UI pieces.
 */
import type * as THREE from 'three';
import { BAYS } from './busRoute.ts';
import type { BusLineGame } from './busLineGame.ts';
import type { Agent, Crowd } from './crowd.ts';
import { CROWD_MODELS } from './crowdView.ts';
import { FirstDayStory, BUS_OBJECTIVE_COLOR, type FirstDayStage } from './firstDay.ts';
import type { HousingGame } from './housingGame.ts';
import {
  currentLifestyle,
  DUES,
  lifestyleLabel,
  readLifestyle,
  setCurrentLifestyle,
  workNudge,
  writeLifestyle,
} from './lifestyle.ts';
import { isTyping } from './network/identity.ts';
import { browserStorage } from './settings.ts';
import { SHOWROOM } from './scene/showroom.ts';
import { beacon, dispose, labelSprite } from './ui/fares.ts';
import type { MapMarker, Minimap } from './ui/minimap.ts';
import type { MissionRow } from './ui/phone.ts';
import { openRoomModal } from './ui/roomModal.ts';
import { clearSideNotices, showSideNotice } from './ui/sideNotice.ts';
import { toast } from './ui/toast.ts';
import { setUiActivityState } from './ui/uiState.ts';
import { START_CASH, type Wallet } from './wallet.ts';
import type { WorldInfo } from './world.ts';

const CSS = `
#ho-fd-title {
  position: fixed; left: 50%; top: 18%; transform: translateX(-50%);
  text-align: center; pointer-events: none; z-index: 92; color: #fff;
  opacity: 0; transition: opacity .8s ease;
  text-shadow: 0 2px 18px rgba(0,0,0,.75);
}
#ho-fd-title.show { opacity: 1; }
#ho-fd-title .ch { font: 700 11px/1.2 system-ui, sans-serif; letter-spacing: 2.2px; color: #f6c628; text-transform: uppercase; }
#ho-fd-title h1 { margin: 4px 0 2px; font: 850 clamp(28px, 6vw, 46px)/1 system-ui, sans-serif; letter-spacing: -1px; }
#ho-fd-title .sub { font: 500 14px/1.3 system-ui, sans-serif; color: rgba(255,255,255,.85); }

#ho-fd-banner {
  position: fixed; left: 50%; top: 14%; transform: translate(-50%, -8px);
  width: min(360px, 86vw); pointer-events: none; z-index: 92;
  background: rgba(12, 16, 26, .92); color: #fff; border-radius: 14px;
  border: 1px solid rgba(246, 198, 40, .45); box-shadow: 0 10px 30px rgba(0,0,0,.5);
  padding: 12px 16px; font: 14px/1.35 system-ui, sans-serif;
  opacity: 0; transition: opacity .45s ease, transform .45s ease;
}
#ho-fd-banner.show { opacity: 1; transform: translate(-50%, 0); }
#ho-fd-banner .kicker { font-size: 10px; font-weight: 800; letter-spacing: 1.4px; color: #f6c628; text-transform: uppercase; }
#ho-fd-banner .ttl { font-size: 16px; font-weight: 700; margin-top: 2px; }
#ho-fd-banner .desc { font-size: 13px; color: rgba(255,255,255,.78); margin-top: 3px; }

#ho-fd-prompt {
  position: fixed; z-index: 91; left: 50%; bottom: 120px; transform: translateX(-50%); display: none;
  pointer-events: auto; cursor: pointer; border: 0; border-radius: 999px; padding: 8px 16px;
  background: rgba(14, 18, 28, .9); color: #fff; font: 600 14px system-ui, sans-serif;
  border: 1px solid rgba(246, 198, 40, .4); box-shadow: 0 4px 16px rgba(0,0,0,.45);
}
#ho-fd-prompt kbd { font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18); border-radius: 4px; padding: 1px 6px; margin-right: 6px; }

#ho-fd-talk {
  position: fixed; z-index: 96; left: 50%; bottom: 24px; transform: translateX(-50%); display: none;
  pointer-events: auto; width: min(480px, calc(100vw - 32px)); box-sizing: border-box;
  background: rgba(13, 18, 32, .96); color: #fff; border-radius: 16px;
  border: 1px solid rgba(255,255,255,.18); box-shadow: 0 10px 34px rgba(0,0,0,.55);
  padding: 12px 14px; font: 14px/1.35 system-ui, sans-serif;
}
#ho-fd-talk .who { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#ho-fd-talk .who b { font-size: 15px; color: #f6c628; }
#ho-fd-talk .who span { font-size: 12px; color: rgba(255,255,255,.55); }
#ho-fd-talk .line { margin: 7px 0 4px; font-size: 15px; }
#ho-fd-talk .reply { margin: 7px 0 4px; font-size: 14px; color: #bae6fd; }
#ho-fd-talk .opts { display: flex; flex-direction: column; gap: 6px; margin-top: 9px; }
#ho-fd-talk .opts button {
  text-align: left; cursor: pointer; border: 0; border-radius: 9px; padding: 8px 11px;
  background: rgba(255,255,255,.1); color: #fff; font: 14px system-ui, sans-serif;
}
#ho-fd-talk .opts button:hover { background: rgba(255,255,255,.18); }
#ho-fd-talk .opts kbd { font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18); border-radius: 4px; padding: 1px 6px; margin-right: 6px; }

#ho-fd-lifestyle {
  position: fixed; z-index: 89; right: 8px; top: 38px; pointer-events: none;
  font: 600 11px/1.3 system-ui, sans-serif; color: #dbeafe;
  background: rgba(12, 18, 30, .72); border: 1px solid rgba(96,165,250,.35);
  border-radius: 999px; padding: 3px 9px;
}
`;

const OBJECTIVE_COLOR = '#f6c628';
const TALK_DIST = 3.4;
const LEAVE_DIST = 5.5;
/** The office desk used for admissions is the furnished Ho Living agency desk. */
const OFFICE = { x: SHOWROOM.cx, z: SHOWROOM.cz };
const OFFICE_NAME = 'HTU Admissions Desk · Ho Living';

export interface FirstDayGame {
  /** True once Chapter 01 has reached the end lead or completed (lets normal phone offers run). */
  readonly readyForLife: boolean;
  /** True while a Chapter 01 dialogue card is open. */
  readonly talking: boolean;
  /** True while the seated clerk should belong to the story rather than the housing agent. */
  readonly needsOffice: boolean;
  /** Start Chapter 01 for a fresh character. */
  start(): void;
  /** Reset Chapter 01 state on New game. */
  reset(): void;
  /** Skip Chapter 01 (?debug / ?autowalk). */
  skip(): void;
  /** Notify when the player opens their phone (can advance the last beat). */
  onPhoneOpened(): void;
  /** Called by busLineGame.ts when the opening bus run ends. */
  onBusRunResult(result: 'done' | 'failed', stars: number): void;
  /** Optional mission row for the HUD Missions card. */
  missionRow(): MissionRow | null;
  /** Frame update. */
  update(dt: number, me: { x: number; z: number }): void;
}

export function createFirstDay(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  minimap: Minimap | null;
  playerName: () => string;
  bus: BusLineGame | null;
  housing: HousingGame | null;
  wallet?: Wallet | null;
  onComplete?: () => void;
}): FirstDayGame | null {
  const { scene, crowd, minimap } = opts;
  if (!crowd) return null;

  if (!document.getElementById('ho-fd-css')) {
    const style = document.createElement('style');
    style.id = 'ho-fd-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const storage = browserStorage();
  const story = new FirstDayStory(storage, opts.playerName);
  const wallet = opts.wallet ?? null;
  const cash = () => wallet?.pesewas ?? START_CASH;
  readLifestyle(storage);
  setCurrentLifestyle(story.state.lifestyle);

  // DOM elements
  const titleEl = document.createElement('div');
  titleEl.id = 'ho-fd-title';
  titleEl.innerHTML = `<div class="ch">Chapter 01 · Fresh Start</div><h1>HO LIFE</h1><div class="sub">Ho, Ghana · A new chapter begins.</div>`;
  document.body.appendChild(titleEl);

  const bannerEl = document.createElement('div');
  bannerEl.id = 'ho-fd-banner';
  document.body.appendChild(bannerEl);

  const promptEl = document.createElement('button');
  promptEl.id = 'ho-fd-prompt';
  document.body.appendChild(promptEl);

  const talkEl = document.createElement('div');
  talkEl.id = 'ho-fd-talk';
  document.body.appendChild(talkEl);

  const lifestyleEl = document.createElement('div');
  lifestyleEl.id = 'ho-fd-lifestyle';
  document.body.appendChild(lifestyleEl);
  const showLifestyle = () => {
    lifestyleEl.textContent = `◆ ${lifestyleLabel(currentLifestyle())}`;
  };
  showLifestyle();

  let bannerTimer = 0;
  const showBanner = (kicker: string, title: string, desc: string, seconds = 5.5) => {
    bannerEl.innerHTML = `<div class="kicker">${kicker}</div><div class="ttl">${title}</div><div class="desc">${desc}</div>`;
    bannerEl.classList.add('show');
    bannerTimer = seconds;
  };

  // World NPCs & beacon
  let seniorAgent: Agent | null = null;
  let seniorTag: THREE.Sprite | null = null;
  let clerkAgent: Agent | null = null;
  let clerkTag: THREE.Sprite | null = null;
  let deptBeacon: THREE.Group | null = null;

  // Positions: Senior Kwame starts near the Poly Road gate approach, then waits just outside the office — beside,
  // never on top of, the housing agent's own spot at the glass entrance.
  const SENIOR_GATE_POS = { x: 3.2, z: 124 };
  const SENIOR_OFFICE_POS = { x: SHOWROOM.agentPos.x - 3.4, z: SHOWROOM.agentPos.z - 4.2 };

  let activeTalkNpc: 'senior' | 'clerk' | null = null;
  let greetingShown = false;
  let runBooked = false;
  let lastMe = { x: 0, z: 0 };

  const cleanupWorld = () => {
    if (seniorAgent) {
      crowd.release(seniorAgent);
      seniorAgent = null;
    }
    if (seniorTag) {
      dispose(seniorTag);
      seniorTag = null;
    }
    // The clerk belongs to housingGame.ts; we borrow the seat, never release their agent.
    clerkAgent = null;
    if (clerkTag) {
      dispose(clerkTag);
      clerkTag = null;
    }
    if (deptBeacon) {
      dispose(deptBeacon);
      deptBeacon = null;
    }
    minimap?.setMarkers([], 'firstDay');
    opts.housing?.setDeskOfficerSuspended(false);
    promptEl.style.display = 'none';
    if (activeTalkNpc) {
      activeTalkNpc = null;
      talkEl.style.display = 'none';
      setUiActivityState({ talking: false });
    }
  };

  const spawnSenior = (pos: { x: number; z: number }) => {
    if (seniorAgent) crowd.release(seniorAgent);
    if (seniorTag) dispose(seniorTag);
    seniorAgent = crowd.placeWaiting(pos.x, pos.z, pos.x - 1, pos.z + 1, (m) => !(CROWD_MODELS[m] as { female?: boolean }).female);
    seniorTag = labelSprite('💬 Senior Kwame', 'rgba(246, 198, 40, .92)', '#1a1300', 0.45);
    scene.add(seniorTag);
  };

  /** Borrow the seated officer already in the furnished office; no second agent on the same seat. */
  const spawnClerk = () => {
    const officer = opts.housing?.deskOfficer ?? null;
    clerkAgent = officer;
    if (clerkTag) dispose(clerkTag);
    clerkTag = labelSprite('💬 Madam Akosua · Admissions', 'rgba(96, 165, 250, .92)', '#0b1220', 0.45);
    scene.add(clerkTag);
  };

  const ensureDeptBeacon = () => {
    if (deptBeacon) return;
    deptBeacon = beacon('Admissions desk', OBJECTIVE_COLOR, 'rgba(20, 24, 36, .9)');
    deptBeacon.position.set(OFFICE.x, 0, OFFICE.z);
    scene.add(deptBeacon);
  };

  const closeTalk = () => {
    activeTalkNpc = null;
    talkEl.style.display = 'none';
    setUiActivityState({ talking: false });
  };

  const openTalk = (npc: 'senior' | 'clerk') => {
    const dlg = story.dialogueFor(npc);
    if (!dlg) return;
    activeTalkNpc = npc;
    setUiActivityState({ talking: true });
    promptEl.style.display = 'none';
    if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock();
    // A standing student talks with his hands; the seated clerk answers with the sitting clip and turns to the player.
    const face = { x: lastMe.x, z: lastMe.z };
    if (npc === 'senior' && seniorAgent) crowd.perform(seniorAgent, 'Talk', 2.5, face);
    if (npc === 'clerk' && clerkAgent) crowd.performSeated(clerkAgent, 'Talk', 2.2, face);

    talkEl.innerHTML = `
      <div class="who"><b>${dlg.speaker}</b><span>${dlg.role}</span></div>
      <div class="line">“${dlg.line}”</div>
      <div class="opts">${dlg.choices
        .map((c, i) => `<button data-id="${c.id}"><kbd>${i + 1}</kbd>${c.label}</button>`)
        .join('')}</div>`;
    talkEl.style.display = 'block';
  };

  const bookBusRun = () => {
    if (runBooked || !opts.bus) return;
    if (opts.bus.startStoryRun()) runBooked = true;
  };

  const handleStageChange = (stage: FirstDayStage | null) => {
    if (!stage) return;
    if (stage === 'bus_run') {
      bookBusRun();
      showBanner('FIRST JOB', 'Drive the HTU bus', 'Carry the students safely, drop them at their stops, and bring the bus back to Defiat Hostel.', 7);
    } else if (stage === 'senior_gate') {
      titleEl.classList.remove('show');
      if (!seniorAgent) spawnSenior(SENIOR_GATE_POS);
      showBanner('NEW OBJECTIVE', 'Ask a student', 'Senior Kwame is by the HTU entrance. He knows where the admissions desk is.');
    } else if (stage === 'find_dept') {
      ensureDeptBeacon();
      spawnClerk();
      opts.housing?.setDeskOfficerSuspended(true);
      spawnSenior(SENIOR_OFFICE_POS);
      showBanner('NEW OBJECTIVE', 'Find the admissions desk', `Walk to ${story.state.deptName} by Poly Road and confirm your registration.`);
    } else if (stage === 'confirm_reg') {
      spawnClerk();
      opts.housing?.setDeskOfficerSuspended(true);
    } else if (stage === 'dues') {
      spawnClerk();
      opts.housing?.setDeskOfficerSuspended(true);
      showBanner('AT THE DESK', 'Pay your dues', `GH₵ ${(DUES / 100).toFixed(2)} to complete registration for tomorrow's class.`);
    } else if (stage === 'housing_choice') {
      if (deptBeacon) {
        dispose(deptBeacon);
        deptBeacon = null;
      }
      opts.housing?.setDeskOfficerSuspended(false);
      clerkAgent = null;
      if (clerkTag) {
        dispose(clerkTag);
        clerkTag = null;
      }
      if (!seniorAgent) spawnSenior(SENIOR_OFFICE_POS);
      showBanner('NEW OBJECTIVE', 'Choose where to sleep', 'Ask Senior Kwame for the room grades, then pick one within your budget.');
    } else if (stage === 'lead_received') {
      // The dues notice already delivered "classes start tomorrow". The room beat earns one distinct, forced nudge:
      // the 30 s throttle still applies to every other side notice, so the edge of the screen stays calm.
      showSideNotice(workNudge(currentLifestyle()), 'Your lifestyle', { force: true });
      toast('📱 Senior Kwame: "Ei, are you still looking for a room? I heard about one near Poly Road. But please, don\'t pay anything until you\'ve seen it."', 'friend');
      showBanner('A NEW LEAD', 'Room near Poly Road', 'Unlocked for tomorrow — inspect it before paying anything.', 6.5);
    } else if (stage === 'done') {
      cleanupWorld();
      opts.onComplete?.();
    }
  };

  const openRoomCard = () => {
    closeTalk();
    const handle = openRoomModal({
      cash: cash(),
      onChoose: (choice) => {
        if (!choice.room) return;
        if (!wallet || wallet.spend(choice.room.price)) {
          const next = story.recordRoom(choice.room.id, choice.room.lifestyle);
          writeLifestyle(storage, choice.room.lifestyle);
          setCurrentLifestyle(choice.room.lifestyle);
          showLifestyle();
          if (next) handleStageChange(next);
        } else {
          toast('Not enough cash for that room yet — work a bus run or a fare first.', 'big');
        }
      },
    });
    if (!handle) toast('Room card unavailable here.', 'big');
  };

  const pickOption = (choiceId: string) => {
    if (!activeTalkNpc) return;
    const npc = activeTalkNpc;
    const { reply, nextStage } = story.pickChoice(npc, choiceId);
    if (!reply) {
      closeTalk();
      return;
    }
    if (npc === 'senior' && choiceId === 'rooms') {
      openRoomCard();
      return;
    }
    if (npc === 'clerk' && choiceId === 'pay') {
      const paid = story.payDues(cash());
      if (!paid.ok) {
        talkEl.innerHTML = `
          <div class="who"><b>Madam Akosua</b><span>Admissions Desk</span></div>
          <div class="reply">“${paid.reason ?? 'Come back when you have the dues.'}”</div>
          <div class="opts"><button data-close="1"><kbd>Enter</kbd>Continue</button></div>`;
        return;
      }
      if (!wallet || wallet.spend(DUES)) {
        showSideNotice('Registration complete — classes start tomorrow. Bring your ID photo for the card.', 'Admissions office');
      }
      talkEl.innerHTML = `
        <div class="who"><b>Madam Akosua</b><span>Admissions Desk</span></div>
        <div class="reply">“${reply}”</div>
        <div class="opts"><button data-close="1"><kbd>Enter</kbd>Continue</button></div>`;
      handleStageChange(paid.nextStage);
      return;
    }
    talkEl.innerHTML = `
      <div class="who"><b>${npc === 'senior' ? 'Senior Kwame' : 'Madam Akosua'}</b><span>Chapter 01 · Fresh Start</span></div>
      <div class="reply">“${reply}”</div>
      <div class="opts"><button data-close="1"><kbd>Enter</kbd>Continue</button></div>`;
    handleStageChange(nextStage);
  };

  talkEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.close) closeTalk();
    else if (btn.dataset.id) pickOption(btn.dataset.id);
  });

  promptEl.addEventListener('click', () => {
    if (nearNpc) openTalk(nearNpc);
  });

  let nearNpc: 'senior' | 'clerk' | null = null;
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
    if (activeTalkNpc) {
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
        closeTalk();
        e.preventDefault();
        return;
      }
      if (e.code === 'Digit1' || e.code === 'Digit2') {
        const btns = talkEl.querySelectorAll<HTMLButtonElement>('.opts button[data-id]');
        const idx = e.code === 'Digit1' ? 0 : 1;
        if (btns[idx]?.dataset.id) {
          pickOption(btns[idx].dataset.id);
          e.preventDefault();
        }
      }
      return;
    }
    if (e.code === 'KeyT' && nearNpc) {
      openTalk(nearNpc);
      e.preventDefault();
    }
  });

  // Restore world state if mid-Chapter 01 on page reload
  const syncFromSaved = () => {
    const s = story.state.stage;
    if (s === 'bus_run') bookBusRun();
    else if (s === 'senior_gate') spawnSenior(SENIOR_GATE_POS);
    else if (s === 'find_dept' || s === 'confirm_reg' || s === 'dues') {
      ensureDeptBeacon();
      spawnClerk();
      opts.housing?.setDeskOfficerSuspended(true);
      spawnSenior(SENIOR_OFFICE_POS);
    } else if (s === 'housing_choice') spawnSenior(SENIOR_OFFICE_POS);
  };
  if (story.active) syncFromSaved();

  return {
    get readyForLife() {
      return story.readyForLife;
    },
    get talking() {
      return activeTalkNpc !== null;
    },
    get needsOffice() {
      const s = story.state.stage;
      return s === 'find_dept' || s === 'confirm_reg' || s === 'dues';
    },
    start() {
      greetingShown = false;
      runBooked = false;
      story.start(OFFICE_NAME);
      titleEl.classList.add('show');
      spawnSenior(SENIOR_GATE_POS);
    },
    reset() {
      cleanupWorld();
      clearSideNotices();
      titleEl.classList.remove('show');
      bannerEl.classList.remove('show');
      greetingShown = false;
      runBooked = false;
      story.reset();
      setCurrentLifestyle('plain');
      writeLifestyle(storage, 'plain');
      showLifestyle();
    },
    skip() {
      cleanupWorld();
      titleEl.classList.remove('show');
      bannerEl.classList.remove('show');
      story.skip();
    },
    onPhoneOpened() {
      const next = story.onPhoneOpened();
      if (next) handleStageChange(next);
    },
    onBusRunResult(result, stars) {
      if (result === 'failed') {
        showSideNotice('The run was not paid. The transport office has another departure — take it and drive gently.', 'Transport office');
      }
      const next = story.onBusRunResult(result === 'done', stars);
      if (next) handleStageChange(next);
    },
    missionRow(): MissionRow | null {
      const obj = story.objective();
      if (!obj) return null;
      return {
        color: obj.color,
        title: obj.locked ? `🔒 ${obj.title}` : obj.title,
        sub: obj.sub,
      };
    },
    update(dt, me) {
      lastMe = me;
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) bannerEl.classList.remove('show');
      }
      if (!story.active) return;

      const dSeniorGate = Math.hypot(me.x - SENIOR_GATE_POS.x, me.z - SENIOR_GATE_POS.z);
      const advanced = story.update(dt, dSeniorGate);
      if (advanced) handleStageChange(advanced);
      if (story.state.stage === 'bus_run') bookBusRun();
      opts.housing?.setDeskOfficerSuspended(this.needsOffice);

      // Update floating tags
      if (seniorAgent && seniorTag) {
        seniorTag.position.set(seniorAgent.x, seniorAgent.y + 2.25, seniorAgent.z);
        seniorTag.visible = Math.hypot(me.x - seniorAgent.x, me.z - seniorAgent.z) < 35;
      }
      if (clerkAgent && clerkTag) {
        clerkTag.position.set(clerkAgent.x, clerkAgent.y + 2.25, clerkAgent.z);
        clerkTag.visible = Math.hypot(me.x - clerkAgent.x, me.z - clerkAgent.z) < 35;
      }

      // Arriving at the office moves us from walking there to talking to the clerk.
      if (story.state.stage === 'find_dept' && Math.hypot(me.x - OFFICE.x, me.z - OFFICE.z) < 14) {
        handleStageChange(story.onReachedDept());
      }

      if (story.state.stage === 'senior_gate' && !greetingShown && seniorAgent && Math.hypot(me.x - seniorAgent.x, me.z - seniorAgent.z) < 11) {
        greetingShown = true;
        toast('Senior Kwame: "Freshman? You just came? Have you completed your registration?"', 'friend');
      }

      // Minimap markers
      const marks: MapMarker[] = [];
      if (story.state.stage === 'bus_run') {
        marks.push({ x: BAYS[1].x, z: BAYS[1].z, color: BUS_OBJECTIVE_COLOR, label: 'Bus park' });
      } else if (story.state.stage === 'senior_gate' && seniorAgent) {
        marks.push({ x: seniorAgent.x, z: seniorAgent.z, color: OBJECTIVE_COLOR, label: 'Kwame' });
      } else if (story.state.stage === 'find_dept' || story.state.stage === 'confirm_reg' || story.state.stage === 'dues') {
        marks.push({ x: OFFICE.x, z: OFFICE.z, color: OBJECTIVE_COLOR, label: 'Admissions' });
      } else if (story.state.stage === 'housing_choice' && seniorAgent) {
        marks.push({ x: seniorAgent.x, z: seniorAgent.z, color: '#34d399', label: 'Kwame' });
      }
      minimap?.setMarkers(marks, 'firstDay');

      // Proximity check for talk prompt
      let candidate: 'senior' | 'clerk' | null = null;
      if (story.dialogueFor('clerk') && clerkAgent && Math.hypot(me.x - clerkAgent.x, me.z - clerkAgent.z) <= TALK_DIST) {
        candidate = 'clerk';
      } else if (story.dialogueFor('senior') && seniorAgent && Math.hypot(me.x - seniorAgent.x, me.z - seniorAgent.z) <= TALK_DIST) {
        candidate = 'senior';
      }
      nearNpc = candidate;

      if (activeTalkNpc) {
        const target = activeTalkNpc === 'senior' ? seniorAgent : clerkAgent;
        if (target && Math.hypot(me.x - target.x, me.z - target.z) > LEAVE_DIST) closeTalk();
      } else if (candidate) {
        const who = candidate === 'senior' ? 'Talk to Senior Kwame' : 'Talk to the Admissions Clerk';
        promptEl.innerHTML = `<kbd>T</kbd>${who}`;
        promptEl.style.display = 'block';
      } else {
        promptEl.style.display = 'none';
      }
    },
  };
}
