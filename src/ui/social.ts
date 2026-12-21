/**
 * Reaching other players: what floats over their heads (speech bubbles from chat, emote pops, a speaker when you can
 * hear them talking), the voice / emote / people buttons, the "Wave at ..." prompt when you face somebody, short
 * notices ("Kofi waved at you"), and the people panel (who's here, how far, wave at them, mute their voice).
 *
 * Keys: hold V to talk, G to wave at whoever you face, 1-9 and 0 for emotes (7-0 move the whole body: dance, taunt,
 * shadowbox, play dead), Tab for the people panel.
 * On a phone the same things are three thumb-sized buttons at the bottom right.
 */

import * as THREE from 'three';
import { EMOTES, EMOTE_IDS, type EmoteId } from '../network/socialProtocol.ts';
import { rise } from '../scene/hills.ts';

/** Our own id in the overhead layer (the server's id for us comes and goes with the connection). */
export const SELF = 'self';
/** You can wave at somebody this close (metres)... */
export const GREET_RANGE = 4;
/** ...who is within this angle either side of the way you face. */
const GREET_HALF_ANGLE = (75 * Math.PI) / 180;
/** Overhead things further from the camera than this aren't drawn. */
export const OVERHEAD_RANGE = 45;
/** Height above the feet of the bottom of the overhead stack: just over the name tag. */
const HEAD_TOP = 2.42;

export interface Facing {
  x: number;
  z: number;
  /** Characters face (-sin yaw, -cos yaw). */
  yaw: number;
}

export interface Nearby {
  id: string;
  x: number;
  z: number;
}

/** The person to wave at: the nearest within GREET_RANGE who is roughly in front of you, or null. */
export function greetTarget<T extends Nearby>(me: Facing, people: readonly T[]): T | null {
  const fx = -Math.sin(me.yaw);
  const fz = -Math.cos(me.yaw);
  const cone = Math.cos(GREET_HALF_ANGLE);
  let best: T | null = null;
  let bestD = Infinity;
  for (const p of people) {
    const dx = p.x - me.x;
    const dz = p.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d > GREET_RANGE || d >= bestD) continue;
    // Somebody standing right on top of you counts whichever way you face.
    if (d > 0.4 && (dx * fx + dz * fz) / d < cone) continue;
    best = p;
    bestD = d;
  }
  return best;
}

/** The emote a number key sends (1 is the first, 0 the tenth, as along the keyboard), or null. */
export function emoteForKey(code: string): EmoteId | null {
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  return m ? (EMOTE_IDS[(Number(m[1]) + 9) % 10] ?? null) : null;
}

/** The key for the emote at `i` (0-based): 1-9, then 0. */
function keyLabel(i: number): string {
  return String((i + 1) % 10);
}

/** How big overhead things are drawn at a distance from the camera: full size to 8 m, then shrinking to 55%. */
export function overheadScale(distance: number): number {
  return Math.min(1, Math.max(0.55, 8 / Math.max(distance, 0.001)));
}

/** How long a speech bubble stays up: longer for a longer line, 4 to 12 seconds. */
export function sayDuration(text: string): number {
  return Math.min(12_000, 4000 + 60 * text.length);
}

/** Whole metres for the people panel ("3 m", "120 m"). */
export function formatDistance(d: number): string {
  return `${Math.round(d)} m`;
}

// ---------------------------------------------------------------------------------------------------------------
// Over people's heads

export interface OverheadPerson {
  id: string;
  x: number;
  y: number;
  z: number;
  /** We can hear them talking now. */
  speaking: boolean;
}

export interface Overheads {
  /** Shows a chat line as a speech bubble over that person. */
  say(id: string, text: string): void;
  /** Pops an emote over that person. */
  emote(id: string, emote: EmoteId): void;
  /** Each frame: places everything over the people given; anybody not given is hidden. */
  update(camera: THREE.Camera, people: readonly OverheadPerson[]): void;
  destroy(): void;
}

interface Tag {
  el: HTMLDivElement;
  say: HTMLDivElement;
  sayText: HTMLDivElement;
  emote: HTMLDivElement;
  voice: HTMLDivElement;
  sayUntil: number;
  emoteUntil: number;
  /** The bubble's width in pixels at full size, measured once per line (0: not yet). */
  sayWidth: number;
}

const EMOTE_MS = 3500;
/** Gap kept between a bubble and the edge of the screen. */
const EDGE = 6;

export function createOverheads(): Overheads {
  if (typeof document === 'undefined') {
    return { say: () => {}, emote: () => {}, update: () => {}, destroy: () => {} };
  }
  injectStyles();
  const layer = document.createElement('div');
  layer.id = 'ho-overheads';
  document.body.appendChild(layer);
  const tags = new Map<string, Tag>();
  const v = new THREE.Vector3();
  const eye = new THREE.Vector3();

  function tag(id: string): Tag {
    let t = tags.get(id);
    if (t) return t;
    const el = div('ho-over');
    const inner = div('ho-over-in');
    const say = div('ho-say');
    const sayText = div('ho-say-text');
    say.append(sayText, div('ho-say-tail'));
    const emote = div('ho-emote');
    const voice = div('ho-voice');
    voice.textContent = '🔊';
    inner.append(say, emote, voice);
    el.appendChild(inner);
    layer.appendChild(el);
    t = { el, say, sayText, emote, voice, sayUntil: 0, emoteUntil: 0, sayWidth: 0 };
    tags.set(id, t);
    return t;
  }

  return {
    say(id, text) {
      const t = tag(id);
      t.sayText.textContent = text;
      t.sayUntil = performance.now() + sayDuration(text);
      t.sayWidth = 0;
    },
    emote(id, emote) {
      const t = tag(id);
      t.emote.textContent = EMOTES[emote].emoji;
      // Restart the pop even if the same emote is still showing.
      t.emote.style.animation = 'none';
      void t.emote.offsetWidth;
      t.emote.style.animation = '';
      t.emoteUntil = performance.now() + EMOTE_MS;
    },
    update(camera, people) {
      const now = performance.now();
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.getWorldPosition(eye);
      const shown = new Set<string>();
      for (const p of people) {
        const t = tags.get(p.id);
        const saying = !!t && t.sayUntil > now;
        const emoting = !!t && t.emoteUntil > now;
        if (!saying && !emoting && !p.speaking) continue;
        v.set(p.x, p.y + HEAD_TOP + rise(p.x, p.z) - rise(eye.x, eye.z), p.z); // as they are drawn, on the hills
        const d = v.distanceTo(eye);
        v.project(camera);
        if (d > OVERHEAD_RANGE || v.z > 1 || Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) continue;
        const tg = t ?? tag(p.id);
        shown.add(p.id);
        let x = ((v.x + 1) / 2) * w;
        const y = ((1 - v.y) / 2) * h;
        const scale = overheadScale(d);
        tg.el.style.display = '';
        tg.say.style.display = saying ? '' : 'none';
        tg.emote.style.display = emoting ? '' : 'none';
        tg.voice.style.display = p.speaking ? '' : 'none';
        if (saying) {
          // Slide the bubble along to keep it on screen (somebody at the edge of the view would cut it off).
          if (!tg.sayWidth) tg.sayWidth = tg.say.offsetWidth;
          const half = (tg.sayWidth / 2) * scale;
          x = Math.min(Math.max(x, half + EDGE), Math.max(half + EDGE, w - half - EDGE));
        }
        tg.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)})`;
        // Nearer people's bubbles on top: two people in line with the camera would otherwise hide the nearer one.
        tg.el.style.zIndex = String(Math.max(0, 1000 - Math.round(d * 10)));
      }
      for (const [id, t] of tags) {
        if (shown.has(id)) continue;
        t.el.style.display = 'none';
        // Free people who are long gone (left the game) once they have nothing left to show.
        if (t.sayUntil < now && t.emoteUntil < now) {
          t.el.remove();
          tags.delete(id);
        }
      }
    },
    destroy() {
      layer.remove();
      tags.clear();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Buttons, prompt, notices and the people panel

export interface PersonRow {
  id: string;
  name: string;
  distance: number;
  /** Has joined voice. */
  voice: boolean;
  /** Their voice reaches us now. */
  linked: boolean;
  speaking: boolean;
  muted: boolean;
}

export interface VoiceView {
  state: 'off' | 'starting' | 'on' | 'unsupported';
  /** Connected to the multiplayer server (voice needs it to find people). */
  online: boolean;
  transmitting: boolean;
  openMic: boolean;
  hasMic: boolean;
  /** Our microphone is picking up speech. */
  speaking: boolean;
  /** Why there's no microphone, if there isn't. */
  problem: string | null;
  /** Voices coming through now. */
  links: number;
}

export interface SocialUIOptions {
  /** A phone or tablet: tap to toggle the mic instead of holding, no key hints. */
  touch: boolean;
  onEmote(emote: EmoteId): void;
  /** Wave at whoever the prompt names (G, or a tap on it). */
  onGreet(): void;
  /** Wave at one person from the people panel. */
  onWaveAt(id: string): void;
  onJoinVoice(): void;
  onLeaveVoice(): void;
  /** The talk key or button went down or up. */
  onTalk(down: boolean): void;
  onOpenMic(on: boolean): void;
  onMute(id: string, muted: boolean): void;
  /** Mobile Controls panel: the two actions that live outside this module. Optional so desktop/tests need nothing. */
  onInteract?(): void;
  onPhone?(): void;
}

export interface SocialUI {
  /** Who the wave prompt names, or null to hide it. `back`: they just waved at us. */
  setGreet(name: string | null, back?: boolean): void;
  setVoice(view: VoiceView): void;
  setPeople(rows: readonly PersonRow[]): void;
  /** A short notice at the top of the screen. */
  toast(text: string): void;
  readonly panelOpen: boolean;
  destroy(): void;
}

export function createSocialUI(o: SocialUIOptions): SocialUI {
  if (typeof document === 'undefined') {
    return { setGreet: () => {}, setVoice: () => {}, setPeople: () => {}, toast: () => {}, panelOpen: false, destroy: () => {} };
  }
  injectStyles();
  const root = div('ho-social');
  if (o.touch) root.classList.add('touch');

  // ---- the button column ----
  const stack = div('ho-stack');
  const micBtn = button('ho-btn ho-mic', '🎙', 'Voice chat');
  const emoteBtn = button('ho-btn', '😀', 'Emotes (1-9, 0)');
  const peopleBtn = button('ho-btn', '👥', 'People here (Tab)');
  const controlsBtn = button('ho-btn ho-controls-btn', '🎮', 'Controls');
  const badge = document.createElement('span');
  badge.className = 'ho-badge';
  peopleBtn.appendChild(badge);
  stack.append(controlsBtn, peopleBtn, emoteBtn, micBtn);
  if (!o.touch) controlsBtn.style.display = 'none';

  const tray = div('ho-tray');
  EMOTE_IDS.forEach((id, i) => {
    const b = button('ho-tray-btn', EMOTES[id].emoji, `${EMOTES[id].label}${o.touch ? '' : ` (${keyLabel(i)})`}`);
    if (!o.touch) {
      const k = document.createElement('span');
      k.className = 'ho-key';
      k.textContent = keyLabel(i);
      b.appendChild(k);
    }
    b.addEventListener('click', () => {
      o.onEmote(id);
      tray.classList.remove('open');
    });
    tray.appendChild(b);
  });

  // ---- wave prompt and notices ----
  const greet = button('ho-greet', '', 'Wave');
  const toasts = div('ho-toasts');

  // ---- mobile Controls panel: the actions that have no thumb button yet ----
  const controls = div('ho-controls');
  const controlsHead = div('ho-panel-head');
  const controlsTitle = div('ho-panel-title');
  controlsTitle.textContent = 'Controls';
  const controlsClose = button('ho-x', '✕', 'Close');
  controlsHead.append(controlsTitle, controlsClose);
  const actGrid = div('ho-act-grid');
  const interactBtn = button('ho-act', '🚶 Sit / Enter', 'Sit, stand or get in');
  const phoneBtn = button('ho-act', '📱 Phone', 'Open the phone');
  const talkBtn = button('ho-act', '🎙 Talk', 'Push to talk');
  const waveBtn = button('ho-act', '👋 Wave', 'Wave at whoever is near');
  const emoteOpenBtn = button('ho-act', '😀 Emote', 'Choose an emote');
  actGrid.append(interactBtn, phoneBtn, talkBtn, waveBtn, emoteOpenBtn);
  const controlsTip = div('ho-controls-tip');
  controlsTip.textContent = 'Left stick: move · Right drag: look · SPRINT: run';
  controls.append(controlsHead, actGrid, controlsTip);
  if (!o.touch) controls.style.display = 'none';

  // ---- people panel ----
  const panel = div('ho-panel');
  const head = div('ho-panel-head');
  const title = div('ho-panel-title');
  const close = button('ho-x', '✕', 'Close');
  head.append(title, close);
  const voiceBox = div('ho-voicebox');
  const voiceLine = div('ho-voiceline');
  const voiceBtn = button('ho-pill', 'Join voice', 'Join voice chat');
  const openMicBtn = button('ho-pill', '', 'Keep the microphone on');
  const voiceProblem = div('ho-problem');
  const voiceRow = div('ho-row-btns');
  voiceRow.append(voiceBtn, openMicBtn);
  voiceBox.append(voiceLine, voiceRow, voiceProblem);
  const list = div('ho-list');
  const empty = div('ho-empty');
  const keys = div('ho-keys');
  keys.innerHTML = '<kbd>V</kbd> hold to talk · <kbd>G</kbd> wave · <kbd>1</kbd>–<kbd>6</kbd> emotes · <kbd>Tab</kbd> this list';
  panel.append(head, voiceBox, list, empty);
  if (!o.touch) panel.append(keys);

  root.append(stack, tray, greet, toasts, panel, controls);
  document.body.appendChild(root);

  // Controls panel: stop propagation so a tap on a button never becomes a camera drag on the canvas.
  const toggleControls = (open?: boolean) => {
    const show = open ?? !controls.classList.contains('open');
    controls.classList.toggle('open', show);
    if (show) tray.classList.remove('open');
  };
  controlsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleControls(); });
  controlsClose.addEventListener('click', (e) => { e.stopPropagation(); toggleControls(false); });
  const act = (b: HTMLButtonElement, fn: () => void) =>
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  act(interactBtn, () => o.onInteract?.());
  act(phoneBtn, () => o.onPhone?.());
  let talkHeld = false;
  act(talkBtn, () => {
    talkHeld = !talkHeld;
    o.onTalk(talkHeld);
    talkBtn.classList.toggle('active', talkHeld);
  });
  act(waveBtn, () => o.onGreet());
  act(emoteOpenBtn, () => { toggleControls(false); tray.classList.add('open'); });

  let voice: VoiceView = { state: 'off', online: false, transmitting: false, openMic: false, hasMic: false, speaking: false, problem: null, links: 0 };
  let greetShown: string | null = null;
  const rows = new Map<string, { el: HTMLDivElement; name: HTMLSpanElement; info: HTMLSpanElement; wave: HTMLButtonElement; mute: HTMLButtonElement }>();

  function togglePanel(open = !panel.classList.contains('open')) {
    panel.classList.toggle('open', open);
    if (open) tray.classList.remove('open');
  }

  function toast(text: string) {
    const t = div('ho-toast');
    t.textContent = text;
    toasts.appendChild(t);
    while (toasts.children.length > 3) toasts.firstChild!.remove();
    setTimeout(() => t.classList.add('gone'), 3600);
    setTimeout(() => t.remove(), 4200);
  }

  // ---- mic button: tap to join; then hold (mouse) or tap to toggle (touch) to talk ----
  let micHeldBy: number | null = null;
  micBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (voice.state === 'unsupported') return toast('This browser can’t do voice chat.');
    if (!voice.online) return toast('Voice needs the multiplayer server: you’re playing offline.');
    if (voice.state === 'off') return o.onJoinVoice();
    if (voice.state !== 'on') return;
    if (!voice.hasMic) return toast(voice.problem ?? 'No microphone: you can still hear people.');
    if (e.pointerType === 'mouse') {
      micHeldBy = e.pointerId;
      micBtn.setPointerCapture?.(e.pointerId);
      o.onTalk(true);
    } else o.onOpenMic(!voice.openMic);
  });
  const release = (e: PointerEvent) => {
    if (micHeldBy !== e.pointerId) return;
    micHeldBy = null;
    o.onTalk(false);
  };
  micBtn.addEventListener('pointerup', release);
  micBtn.addEventListener('pointercancel', release);
  micBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  emoteBtn.addEventListener('click', () => {
    tray.classList.toggle('open');
    panel.classList.remove('open');
  });
  peopleBtn.addEventListener('click', () => togglePanel());
  close.addEventListener('click', () => togglePanel(false));
  greet.addEventListener('click', () => o.onGreet());
  voiceBtn.addEventListener('click', () => {
    if (voice.state === 'off') {
      if (!voice.online) toast('Voice needs the multiplayer server: you’re playing offline.');
      else o.onJoinVoice();
    } else o.onLeaveVoice();
  });
  openMicBtn.addEventListener('click', () => o.onOpenMic(!voice.openMic));

  // ---- keys ----
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const a = document.activeElement as HTMLElement | null;
    return t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || a?.tagName === 'INPUT' || a?.tagName === 'TEXTAREA';
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (e.code === 'Tab') {
      e.preventDefault(); // it would move focus to the browser's own controls
      if (!e.repeat) togglePanel();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyV') o.onTalk(true);
    else if (e.code === 'KeyG') o.onGreet();
    else if (e.code === 'Escape') {
      togglePanel(false);
      tray.classList.remove('open');
    } else {
      const em = emoteForKey(e.code);
      if (em) o.onEmote(em);
    }
  };
  // Released wherever focus is (it may have gone to the chat box while V was down).
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'KeyV') o.onTalk(false);
  };
  const onBlur = () => o.onTalk(false);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  function rowFor(id: string) {
    let r = rows.get(id);
    if (r) return r;
    const el = div('ho-person');
    const name = document.createElement('span');
    name.className = 'ho-person-name';
    const info = document.createElement('span');
    info.className = 'ho-person-info';
    const wave = button('ho-mini', '👋', 'Wave');
    const mute = button('ho-mini', '🔈', 'Mute');
    wave.addEventListener('click', () => o.onWaveAt(id));
    mute.addEventListener('click', () => o.onMute(id, mute.dataset.muted !== '1'));
    el.append(name, info, wave, mute);
    list.appendChild(el);
    r = { el, name, info, wave, mute };
    rows.set(id, r);
    return r;
  }

  return {
    setGreet(name, back = false) {
      const text = name ? `${back ? 'Wave back at' : 'Wave at'} ${name}` : null;
      if (text === greetShown) return;
      greetShown = text;
      greet.classList.toggle('show', !!text);
      if (text) greet.innerHTML = `${o.touch ? '' : '<kbd>G</kbd>'}👋 ${escapeHtml(text)}`;
    },
    setVoice(v) {
      voice = v;
      micBtn.classList.toggle('on', v.state === 'on');
      micBtn.classList.toggle('starting', v.state === 'starting');
      micBtn.classList.toggle('live', v.transmitting);
      micBtn.classList.toggle('speaking', v.speaking);
      micBtn.classList.toggle('nomic', v.state === 'on' && !v.hasMic);
      micBtn.title =
        v.state === 'off' ? 'Join voice chat'
        : !v.hasMic ? 'Listening only (no microphone)'
        : o.touch ? (v.openMic ? 'Tap to mute your microphone' : 'Tap to talk')
        : 'Hold to talk (or hold V)';
      voiceLine.textContent =
        v.state === 'unsupported' ? 'Voice chat isn’t available in this browser.'
        : !v.online ? 'Voice: offline (no multiplayer server).'
        : v.state === 'off' ? 'Voice: off. Join to hear the people near you.'
        : v.state === 'starting' ? 'Voice: starting…'
        : `Voice: on · ${v.links === 0 ? 'nobody in voice nearby' : v.links === 1 ? 'hearing 1 person' : `hearing ${v.links} people`}${v.transmitting ? ' · you’re live' : ''}`;
      voiceBtn.textContent = v.state === 'off' ? 'Join voice' : 'Leave voice';
      voiceBtn.disabled = v.state === 'unsupported' || v.state === 'starting';
      openMicBtn.style.display = v.state === 'on' && v.hasMic ? '' : 'none';
      openMicBtn.textContent = v.openMic ? '🎙 Mic open: tap to close' : o.touch ? '🎙 Open mic' : '🎙 Open mic (instead of holding V)';
      openMicBtn.classList.toggle('active', v.openMic);
      voiceProblem.textContent = v.state === 'on' ? (v.problem ?? '') : '';
    },
    setPeople(people) {
      const seen = new Set<string>();
      const sorted = [...people].sort((a, b) => a.distance - b.distance);
      for (const p of sorted) {
        seen.add(p.id);
        const r = rowFor(p.id);
        r.name.textContent = p.name;
        r.info.textContent = `${formatDistance(p.distance)}${p.speaking && !p.muted ? ' · 🔊' : p.linked ? ' · 🎧' : p.voice ? ' · 🎙' : ''}`;
        r.mute.style.visibility = p.voice ? 'visible' : 'hidden';
        r.mute.textContent = p.muted ? '🔇' : '🔈';
        r.mute.title = p.muted ? `Unmute ${p.name}` : `Mute ${p.name}`;
        r.mute.dataset.muted = p.muted ? '1' : '0';
        r.wave.title = `Wave at ${p.name}`;
        list.appendChild(r.el); // keeps the list in distance order
      }
      for (const [id, r] of rows) {
        if (seen.has(id)) continue;
        r.el.remove();
        rows.delete(id);
      }
      title.textContent = people.length ? `People here · ${people.length}` : 'People here';
      empty.textContent = people.length ? '' : voice.online ? 'Nobody else is here yet. Share the link with a friend!' : 'Playing offline: nobody else can join.';
      badge.textContent = people.length ? String(people.length) : '';
    },
    toast,
    get panelOpen() {
      return panel.classList.contains('open');
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      root.remove();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------

function div(className: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = className;
  return d;
}

function button(className: string, text: string, title: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let styled = false;

function injectStyles(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.id = 'ho-social-style';
  s.textContent = `
#ho-overheads { position: fixed; inset: 0; pointer-events: none; z-index: 40; overflow: hidden; }
#ho-overheads .ho-over { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
#ho-overheads .ho-over-in { transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center; gap: 4px; }
.ho-say { display: flex; flex-direction: column; align-items: center; }
.ho-say-text {
  max-width: 220px; width: max-content; background: #fff; color: #161616; text-align: center;
  font: 14px/1.35 system-ui, -apple-system, sans-serif; padding: 6px 11px; border-radius: 14px;
  box-shadow: 0 2px 10px rgba(0,0,0,.35); overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
}
.ho-say-tail { width: 0; height: 0; border: 7px solid transparent; border-top-color: #fff; border-bottom: 0; margin-top: -1px; }
.ho-emote { font-size: 40px; line-height: 1; animation: ho-pop 3.5s ease-out forwards; filter: drop-shadow(0 2px 4px rgba(0,0,0,.45)); }
.ho-voice { font-size: 14px; line-height: 1; padding: 4px 7px; border-radius: 999px; background: rgba(22,163,74,.92);
  box-shadow: 0 0 0 0 rgba(34,197,94,.7); animation: ho-ring 1s ease-out infinite; }
@keyframes ho-pop {
  0% { transform: translateY(12px) scale(.3); opacity: 0; } 12% { transform: scale(1.18); opacity: 1; }
  22% { transform: scale(1); } 80% { transform: translateY(-14px); opacity: 1; } 100% { transform: translateY(-26px); opacity: 0; }
}
@keyframes ho-ring { to { box-shadow: 0 0 0 9px rgba(34,197,94,0); } }

.ho-social { font: 14px/1.4 system-ui, -apple-system, sans-serif; color: #fff; }
.ho-social button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ho-stack {
  position: fixed; z-index: 85; display: flex; flex-direction: column; gap: 10px; align-items: center;
  right: max(12px, env(safe-area-inset-right)); bottom: max(14px, env(safe-area-inset-bottom));
}
.ho-btn {
  position: relative; width: 48px; height: 48px; border-radius: 50%; font-size: 22px !important; line-height: 1;
  display: flex; align-items: center; justify-content: center; cursor: pointer; user-select: none; -webkit-user-select: none;
  background: rgba(0,0,0,.6); border: 1px solid rgba(255,255,255,.28); backdrop-filter: blur(4px);
  box-shadow: 0 2px 10px rgba(0,0,0,.35); transition: background .15s, transform .1s;
}
.ho-btn:active { transform: scale(.93); }
.ho-mic { width: 58px; height: 58px; font-size: 26px !important; opacity: .85; }
.ho-mic.starting { opacity: .5; }
.ho-mic.on { opacity: 1; border: 2px solid rgba(34,197,94,.9); }
.ho-mic.nomic { border-color: rgba(251,191,36,.9); }
.ho-mic.live { background: rgba(220,38,38,.85); border-color: #fecaca; }
.ho-mic.live.speaking { box-shadow: 0 0 0 6px rgba(248,113,113,.45), 0 2px 10px rgba(0,0,0,.35); }
.ho-badge { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box;
  border-radius: 9px; background: #2563eb; font: bold 11px/18px system-ui, sans-serif; text-align: center; }
.ho-badge:empty { display: none; }

.ho-controls {
  position: fixed; z-index: 86; display: none; flex-direction: column; gap: 10px; box-sizing: border-box;
  right: max(12px, env(safe-area-inset-right)); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 250px);
  width: min(280px, calc(100vw - 24px)); padding: 12px;
  background: rgba(0,0,0,.78); border: 1px solid rgba(255,255,255,.2); border-radius: 16px; backdrop-filter: blur(6px);
}
.ho-controls.open { display: flex; }
.ho-act-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.ho-act { min-height: 44px; padding: 8px; border-radius: 10px; border: 0; cursor: pointer;
  background: rgba(255,255,255,.1); font-size: 13px !important; }
.ho-act.active { background: rgba(37,99,235,.85); }
.ho-controls-tip { font-size: 11px; color: #9ca3af; line-height: 1.4; }

.ho-tray {
  position: fixed; z-index: 86; display: none; grid-template-columns: repeat(5, 48px); gap: 8px; padding: 10px;
  right: calc(max(12px, env(safe-area-inset-right)) + 66px); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 62px);
  background: rgba(0,0,0,.72); border: 1px solid rgba(255,255,255,.2); border-radius: 16px; backdrop-filter: blur(6px);
}
.ho-tray.open { display: grid; }
@media (max-width: 400px) { .ho-tray { grid-template-columns: repeat(4, 48px); } }
.ho-tray-btn { position: relative; width: 48px; height: 48px; border-radius: 12px; font-size: 26px !important; line-height: 1;
  background: rgba(255,255,255,.1); border: 0; cursor: pointer; }
.ho-tray-btn:hover { background: rgba(255,255,255,.22); }
.ho-key { position: absolute; bottom: 2px; right: 4px; font: bold 10px system-ui, sans-serif; color: rgba(255,255,255,.75); }

.ho-greet {
  position: fixed; z-index: 84; left: 50%; transform: translateX(-50%); bottom: calc(22% + 46px); display: none;
  padding: 8px 16px; border-radius: 999px; cursor: pointer; white-space: nowrap; max-width: calc(100vw - 32px);
  overflow: hidden; text-overflow: ellipsis; background: rgba(0,0,0,.62); border: 1px solid rgba(255,255,255,.3);
  font-size: 16px !important;
}
.ho-greet.show { display: block; }
.ho-greet kbd { display: inline-block; min-width: 1.2em; padding: 0 5px; margin-right: 6px; text-align: center;
  font: bold 13px/1.6 system-ui, sans-serif; color: #111; background: #f2f2f2; border-radius: 4px; box-shadow: 0 2px 0 #999; }

.ho-toasts { position: fixed; z-index: 95; top: 52px; left: 50%; transform: translateX(-50%); display: flex;
  flex-direction: column; align-items: center; gap: 6px; pointer-events: none; width: max-content; max-width: calc(100vw - 32px); }
.ho-toast { background: rgba(17,24,39,.88); border: 1px solid rgba(255,255,255,.18); padding: 7px 14px; border-radius: 10px;
  text-align: center; transition: opacity .5s, transform .5s; animation: ho-in .25s ease-out; }
.ho-toast.gone { opacity: 0; transform: translateY(-6px); }
@keyframes ho-in { from { opacity: 0; transform: translateY(-8px); } }

.ho-panel {
  position: fixed; z-index: 90; display: none; flex-direction: column; gap: 10px; box-sizing: border-box;
  top: max(52px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right));
  width: min(340px, calc(100vw - 24px)); max-height: calc(100vh - 52px - 210px); overflow-y: auto; overscroll-behavior: contain;
  padding: 12px 14px; background: rgba(12,16,24,.9); border: 1px solid rgba(255,255,255,.18); border-radius: 14px;
  backdrop-filter: blur(8px); box-shadow: 0 8px 30px rgba(0,0,0,.45);
}
.ho-panel.open { display: flex; }
.ho-panel-head { display: flex; align-items: center; justify-content: space-between; }
.ho-panel-title { font-weight: 700; font-size: 15px; }
.ho-x { width: 36px; height: 36px; border-radius: 50%; border: 0; background: rgba(255,255,255,.1); cursor: pointer; }
.ho-voicebox { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 10px; background: rgba(255,255,255,.06); }
.ho-voiceline { font-size: 13px; color: #d1d5db; }
.ho-row-btns { display: flex; flex-wrap: wrap; gap: 8px; }
.ho-pill { min-height: 36px; padding: 6px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25);
  background: rgba(37,99,235,.85); cursor: pointer; }
.ho-pill:disabled { opacity: .5; cursor: default; }
.ho-pill.active { background: rgba(220,38,38,.85); }
.ho-problem { font-size: 12px; color: #fbbf24; }
.ho-problem:empty { display: none; }
.ho-list { display: flex; flex-direction: column; gap: 4px; }
.ho-person { display: grid; grid-template-columns: 1fr auto 40px 40px; align-items: center; gap: 6px; padding: 4px 4px 4px 8px;
  border-radius: 8px; background: rgba(255,255,255,.04); }
.ho-person-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ho-person-info { font-size: 12px; color: #9ca3af; white-space: nowrap; }
.ho-mini { width: 40px; height: 40px; border-radius: 10px; border: 0; background: rgba(255,255,255,.08); font-size: 18px !important; cursor: pointer; }
.ho-mini:hover { background: rgba(255,255,255,.18); }
.ho-empty { font-size: 13px; color: #9ca3af; }
.ho-empty:empty { display: none; }
.ho-keys { font-size: 12px; color: #9ca3af; }
.ho-keys kbd { font: bold 11px system-ui, sans-serif; color: #111; background: #e5e7eb; border-radius: 3px; padding: 0 4px; }

@media (max-height: 480px) {
  .ho-stack { gap: 8px; }
  .ho-btn { width: 44px; height: 44px; }
  .ho-mic { width: 52px; height: 52px; }
  .ho-panel { max-height: calc(100vh - 64px); right: calc(max(12px, env(safe-area-inset-right)) + 64px); }
  .ho-greet { bottom: calc(22% + 40px); }
}
`;
  document.head.appendChild(s);
}
