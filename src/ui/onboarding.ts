/**
 * The screens a new player meets (onboarding.ts decides which, onboardingGame.ts runs them): the title over the live
 * campus, the character creator beside your own body, a few lines of welcome, and the controls card that ticks
 * off as you go. Plain DOM over the game, between the game's own panels (z-index under 100) and the loading
 * screen (9999); the controls card sits in the top column (ui/toast.ts) with the lines that fade.
 */
import type { Step } from '../onboarding.ts';
import { topColumn } from './toast.ts';

const CSS = `
body.ho-onb-busy #ho-minimap-container, body.ho-onb-busy #clock, body.ho-onb-busy #help, body.ho-onb-busy #hint,
body.ho-onb-busy #profile-badge, body.ho-onb-busy #ho-hud-col, body.ho-onb-busy #prompt, body.ho-onb-busy .ho-stack,
body.ho-onb-busy #ho-top-col, body.ho-onb-busy #touch-joystick-ring, body.ho-onb-busy #touch-joystick-thumb,
body.ho-onb-busy #touch-joystick-home, body.ho-onb-busy #touch-sprint, body.ho-onb-busy .ho-round, body.ho-onb-busy .ho-greet,
body.ho-onb-busy #ho-talk-prompt, body.ho-onb-busy .ho-toasts, body.ho-onb-busy #drive, body.ho-onb-busy #gait,
body.ho-onb-busy #ho-stall, body.ho-onb-busy #ho-robbery { visibility: hidden !important; }
#ho-onb { position: fixed; inset: 0; z-index: 150; font: 15px/1.45 system-ui, -apple-system, sans-serif; color: #fff;
  pointer-events: none; }
#ho-onb > * { pointer-events: auto; }
#ho-onb button { font: inherit; color: inherit; cursor: pointer; border: 0; }
#ho-onb .shade { position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(90deg, rgba(6, 10, 18, .82) 0%, rgba(6, 10, 18, .45) 42%, rgba(6, 10, 18, 0) 70%); }
#ho-onb .title { position: absolute; left: max(28px, 6vw); bottom: max(32px, 12vh); width: min(420px, calc(100vw - 56px)); }
#ho-onb .title h1 { margin: 0; font-size: clamp(44px, 9vw, 76px); line-height: .95; font-weight: 850; letter-spacing: -2px; }
#ho-onb .title h1 span { color: #f6c628; }
#ho-onb .title .tag { margin: 10px 0 28px; color: rgba(255, 255, 255, .72); font-size: clamp(14px, 2.4vw, 17px); }
#ho-onb .big { display: block; width: 100%; padding: 14px 18px; margin-top: 10px; border-radius: 14px; text-align: left;
  font-size: 18px !important; font-weight: 700; background: #f6c628; color: #1a1300 !important;
  box-shadow: 0 6px 20px rgba(246, 198, 40, .25); transition: transform .12s, filter .12s; }
#ho-onb .big small { display: block; font-size: 13px; font-weight: 500; opacity: .75; }
#ho-onb .big.alt { background: rgba(255, 255, 255, .12); color: #fff !important; box-shadow: none; border: 1px solid rgba(255, 255, 255, .22); }
#ho-onb .big:hover { transform: translateY(-1px); filter: brightness(1.06); }
#ho-onb .big:disabled { opacity: .45; cursor: default; transform: none; }
#ho-onb .keyhint { margin-top: 14px; font-size: 12px; color: rgba(255, 255, 255, .5); }

#ho-onb .panel { position: absolute; top: 12px; right: 12px; bottom: 12px; width: min(380px, calc(100vw - 24px));
  overflow-y: auto; box-sizing: border-box; padding: 20px; border-radius: 18px; background: rgba(10, 14, 22, .86);
  border: 1px solid rgba(255, 255, 255, .12); backdrop-filter: blur(8px); }
#ho-onb .panel h2 { margin: 0 0 4px; font-size: 24px; font-weight: 800; letter-spacing: -.5px; }
#ho-onb .panel .sub { margin: 0 0 16px; color: rgba(255, 255, 255, .6); font-size: 13px; }
#ho-onb .panel label { display: block; margin: 16px 0 8px; font-size: 12px; font-weight: 700; letter-spacing: 1px;
  text-transform: uppercase; color: rgba(255, 255, 255, .55); }
#ho-onb .panel input { width: 100%; box-sizing: border-box; padding: 12px 14px; border-radius: 12px; font: 17px system-ui, sans-serif;
  color: #fff; background: rgba(255, 255, 255, .08); border: 1px solid rgba(255, 255, 255, .2); outline: none; }
#ho-onb .panel input:focus { border-color: #f6c628; }
#ho-onb .chips { display: flex; flex-wrap: wrap; gap: 6px; }
#ho-onb .chip { padding: 8px 11px; border-radius: 999px; font-size: 13px !important; background: rgba(255, 255, 255, .09);
  border: 1px solid rgba(255, 255, 255, .14) !important; }
#ho-onb .chip.on { background: #f6c628; color: #1a1300; border-color: #f6c628 !important; font-weight: 700; }
#ho-onb .sw { width: 30px; height: 30px; border-radius: 50%; padding: 0; border: 2px solid rgba(255, 255, 255, .25) !important; }
#ho-onb .sw.on { outline: 3px solid #f6c628; outline-offset: 2px; }
#ho-onb .sw.own { width: auto; padding: 0 10px; border-radius: 999px; font-size: 12px !important; background: rgba(255, 255, 255, .09); }
#ho-onb .row { display: flex; gap: 8px; margin-top: 22px; }
#ho-onb .row .big { margin-top: 0; text-align: center; }
#ho-onb .row .dice { flex: 0 0 56px; padding: 0; }

#ho-onb .welcome { position: absolute; left: max(28px, 6vw); bottom: max(32px, 12vh);
  width: min(440px, calc(100vw - 56px)); box-sizing: border-box; padding: 22px 22px 18px; border-radius: 18px;
  background: rgba(10, 14, 22, .88); border: 1px solid rgba(255, 255, 255, .12); backdrop-filter: blur(8px); }
#ho-onb .welcome h2 { margin: 0 0 2px; font-size: 26px; font-weight: 800; }
#ho-onb .welcome .ewe { font-size: 12px; color: rgba(255, 255, 255, .5); margin-bottom: 12px; }
#ho-onb .welcome p { margin: 8px 0; color: rgba(255, 255, 255, .85); }
/* A phone has no N key: there you tap your name. */
#ho-onb .tap-way { display: none; }
body.ho-touch #ho-onb .key-way { display: none; }
body.ho-touch #ho-onb .tap-way { display: inline; }
#ho-onb .link { background: none !important; padding: 10px 0 0; font-size: 13px !important; color: rgba(255, 255, 255, .55) !important;
  text-decoration: underline; display: block; margin: 0 auto; }

@media (max-width: 720px), (pointer: coarse) {
  #ho-onb .shade { background: linear-gradient(0deg, rgba(6, 10, 18, .85) 0%, rgba(6, 10, 18, .4) 45%, rgba(6, 10, 18, 0) 75%); }
  #ho-onb .title, #ho-onb .welcome { left: 16px; right: 16px; bottom: 16px; width: auto; }
  #ho-onb .panel { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-height: 56vh; padding: 16px; }
  #ho-onb .keyhint { display: none; }
}
@media (max-height: 460px) {
  #ho-onb .panel { top: 8px; bottom: 8px; left: auto; right: 8px; width: min(340px, 56vw); max-height: none; }
  #ho-onb .title .tag { margin-bottom: 12px; }
}

.ho-onb-card { pointer-events: auto; width: min(400px, 86vw); box-sizing: border-box; padding: 12px 14px; border-radius: 14px;
  font: 14px/1.4 system-ui, sans-serif; color: #fff; background: rgba(10, 14, 22, .82); border: 1px solid rgba(246, 198, 40, .5);
  backdrop-filter: blur(6px); }
.ho-onb-card .hd { display: flex; justify-content: space-between; align-items: baseline; font-size: 11px; font-weight: 700;
  letter-spacing: 1px; text-transform: uppercase; color: #f6c628; }
.ho-onb-card .hd button { font: 12px system-ui, sans-serif; color: rgba(255, 255, 255, .55); background: none; border: 0;
  cursor: pointer; text-decoration: underline; text-transform: none; letter-spacing: 0; padding: 0; }
.ho-onb-card .what { margin-top: 4px; font-size: 17px; font-weight: 750; }
.ho-onb-card .how { color: rgba(255, 255, 255, .82); }
.ho-onb-card .extra { margin-top: 4px; color: #fde68a; font-weight: 600; }
.ho-onb-card .bar { height: 4px; margin-top: 8px; border-radius: 2px; background: rgba(255, 255, 255, .14); overflow: hidden; }
.ho-onb-card .bar i { display: block; height: 100%; width: 0; background: #4ade80; transition: width .15s; }
.ho-onb-card .dots { display: flex; gap: 4px; margin-top: 8px; }
.ho-onb-card .dots i { flex: 1; height: 3px; border-radius: 2px; background: rgba(255, 255, 255, .18); }
.ho-onb-card .dots i.done { background: #4ade80; }
.ho-onb-card .dots i.now { background: #f6c628; }
.ho-onb-card.tick { animation: ho-onb-tick .45s ease-out; }
@keyframes ho-onb-tick { 0% { border-color: #4ade80; transform: scale(1.03); } 100% { transform: none; } }
#ho-onb kbd, .ho-onb-card kbd { display: inline-block; min-width: 1.4em; padding: 0 5px; margin: 0 1px; border-radius: 5px;
  font: 600 12px/1.6 system-ui, sans-serif; text-align: center; color: #fff; background: rgba(255, 255, 255, .16);
  border: 1px solid rgba(255, 255, 255, .28); border-bottom-width: 2px; }
`;

function style(): void {
  if (document.getElementById('ho-onb-css')) return;
  const s = document.createElement('style');
  s.id = 'ho-onb-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
/** Text with its [keys] drawn as keycaps. */
export const keycaps = (s: string) => esc(s).replace(/\[([^\]]{1,12})\]/g, '<kbd>$1</kbd>');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export type TitleChoice = 'start' | 'continue' | 'new';

export interface CreatorDraft {
  name: string;
  avatar: number;
  skin: number;
  top: number;
  bottom: number;
  dye: boolean;
}

export interface CreatorOptions {
  /** The bodies on offer: index into AVATAR_OPTIONS and a short label. */
  avatars: readonly { index: number; label: string }[];
  skins: readonly string[];
  tops: readonly string[];
  bottoms: readonly string[];
  maxName: number;
  /** Whether a name will do (protocol.ts cleanName). */
  validName: (name: string) => boolean;
}

export class OnboardingView {
  private readonly root: HTMLDivElement;
  private card: HTMLDivElement | null = null;
  private onKey: ((e: KeyboardEvent) => void) | null = null;

  constructor() {
    style();
    this.root = el('div');
    this.root.id = 'ho-onb';
    document.body.appendChild(this.root);
  }

  /** While a screen is up the game's own panels (map, clock, badge, cards) step aside. */
  busy(on: boolean): void {
    document.body.classList.toggle('ho-onb-busy', on);
  }

  /** Clears whatever screen is up (not the controls card). */
  clear(): void {
    this.root.replaceChildren();
    if (this.onKey) window.removeEventListener('keydown', this.onKey);
    this.onKey = null;
  }

  /** Enter does `fn` while this screen is up (unless typing in a box, which handles its own Enter). */
  private enter(fn: () => void): void {
    this.onKey = (e) => {
      if (e.key !== 'Enter' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      e.preventDefault();
      e.stopImmediatePropagation(); // not the chat box, which also opens on Enter
      fn();
    };
    window.addEventListener('keydown', this.onKey, true);
  }

  title(choices: readonly TitleChoice[], played: string | null, pick: (c: TitleChoice) => void): void {
    this.clear();
    const box = el('div', 'title', `<h1>Ho <span>Life</span></h1><div class="tag">Student life at Ho Technical University, Ghana</div>`);
    const label: Record<TitleChoice, string> = {
      start: 'Start',
      continue: `Continue${played ? `<small>${esc(played)} played</small>` : ''}`,
      new: 'New game<small>New character, a fresh start</small>',
    };
    choices.forEach((c, i) => {
      const b = el('button', i === 0 ? 'big' : 'big alt', label[c]);
      b.addEventListener('click', () => pick(c));
      box.appendChild(b);
    });
    box.appendChild(el('div', 'keyhint', `<kbd>Enter</kbd> ${choices[0] === 'continue' ? 'continue' : 'start'}`));
    this.root.append(el('div', 'shade'), box);
    this.enter(() => pick(choices[0]));
  }

  /** The character creator. `change` runs as each choice is made (the body in the world wears it at once). */
  creator(draft: CreatorDraft, o: CreatorOptions, change: (d: CreatorDraft) => void, done: (d: CreatorDraft) => void, random: () => CreatorDraft): void {
    this.clear();
    const d = { ...draft };
    const panel = el('div', 'panel', `<h2>Who are you?</h2><p class="sub">First year at HTU. Pick a name and a look; you can change it later <span class="key-way">with <kbd>N</kbd></span><span class="tap-way">by tapping your name, top right</span>.</p>`);
    panel.appendChild(el('label', '', 'Name'));
    const name = el('input');
    name.maxLength = o.maxName;
    name.placeholder = 'Your name';
    name.autocomplete = 'off';
    name.spellcheck = false;
    name.value = d.name;
    panel.appendChild(name);

    const go = el('button', 'big', "That's me →");
    const sections: { redraw: () => void }[] = [];
    const section = <T,>(title: string, items: readonly T[], make: (item: T, i: number) => HTMLButtonElement, on: (item: T, i: number) => boolean, set: (item: T, i: number) => void) => {
      panel.appendChild(el('label', '', title));
      const wrap = el('div', 'chips');
      const buttons = items.map((item, i) => {
        const b = make(item, i);
        b.addEventListener('click', () => {
          set(item, i);
          redrawAll();
          change({ ...d });
        });
        wrap.appendChild(b);
        return b;
      });
      panel.appendChild(wrap);
      sections.push({ redraw: () => buttons.forEach((b, i) => b.classList.toggle('on', on(items[i], i))) });
    };
    const swatch = (hex: string, title: string) => {
      const b = el('button', 'sw');
      b.style.background = hex;
      b.title = title;
      b.setAttribute('aria-label', title);
      return b;
    };
    section('Look', o.avatars, (a) => el('button', 'chip', esc(a.label)), (a) => a.index === d.avatar, (a) => (d.avatar = a.index));
    section('Skin', o.skins, (h, i) => swatch(h, `Skin tone ${i + 1}`), (_, i) => i === d.skin, (_, i) => (d.skin = i));
    const tops = ['own', ...o.tops];
    section('Top', tops, (h) => (h === 'own' ? Object.assign(el('button', 'sw own', 'Original'), { title: 'The clothes as they come' }) : swatch(h, h)),
      (h, i) => (h === 'own' ? !d.dye : d.dye && i - 1 === d.top), (h, i) => (h === 'own' ? (d.dye = false) : ((d.top = i - 1), (d.dye = true))));
    section('Bottom', o.bottoms, (h) => swatch(h, h), (_, i) => d.dye && i === d.bottom, (_, i) => ((d.bottom = i), (d.dye = true)));

    const row = el('div', 'row');
    const dice = el('button', 'big alt dice', '🎲');
    dice.title = 'Surprise me';
    dice.addEventListener('click', () => {
      Object.assign(d, random(), { name: d.name });
      redrawAll();
      change({ ...d });
    });
    row.append(dice, go);
    panel.appendChild(row);

    const valid = () => o.validName(d.name);
    function redrawAll() {
      for (const s of sections) s.redraw();
      go.disabled = !valid();
    }
    const finish = () => {
      if (valid()) done({ ...d });
      else name.focus();
    };
    name.addEventListener('input', () => {
      d.name = name.value;
      go.disabled = !valid();
    });
    name.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the game's keys (F, M, G, N, P...) aren't for the name box
      if (e.key === 'Enter') finish();
    });
    go.addEventListener('click', finish);
    redrawAll();
    this.root.appendChild(panel);
    this.enter(finish);
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => name.focus(), 50); // phones: no keyboard over the body
  }

  welcome(name: string, tutorial: boolean, go: () => void, skip: () => void): void {
    this.clear();
    const box = el(
      'div',
      'welcome',
      `<h2>Woezɔ, ${esc(name)}!</h2><div class="ewe">Welcome, in Ewe</div>` +
        `<p>You've just started at Ho Technical University. Get to your lectures, link up with friends, and drive a keke round town for some cedis.</p>` +
        `<p>${tutorial ? 'First, the basics: six quick things.' : 'Your phone will buzz when something comes up.'}</p>`,
    );
    const b = el('button', 'big', tutorial ? "Let's go" : 'Into Ho');
    b.style.textAlign = 'center';
    b.addEventListener('click', go);
    box.appendChild(b);
    if (tutorial) {
      const s = el('button', 'link', 'I know how to play: skip the basics');
      s.addEventListener('click', skip);
      box.appendChild(s);
    }
    this.root.append(el('div', 'shade'), box);
    this.enter(go);
  }

  /** The controls card, in the top column. */
  tutorial(skip: () => void): void {
    this.card?.remove();
    const c = el('div', 'ho-onb-card', `<div class="hd"><span class="n"></span><button>Skip</button></div><div class="what"></div><div class="how"></div><div class="extra"></div><div class="bar"><i></i></div><div class="dots"></div>`);
    c.querySelector('button')!.addEventListener('click', skip);
    topColumn().prepend(c);
    this.card = c;
  }

  /** The card showing step `i` of `steps` (`progress` 0..1, `extra` a line under it, e.g. the way to a seat). */
  step(steps: readonly Step[], i: number, progress: number, extra: string, ticked: boolean): void {
    const c = this.card;
    if (!c) return;
    const s = steps[i];
    if (!s) return;
    const n = c.querySelector('.n')!;
    const label = `The basics · ${i + 1} of ${steps.length}`;
    if (n.textContent !== label) {
      n.textContent = label;
      c.querySelector('.what')!.textContent = s.title;
      c.querySelector('.how')!.innerHTML = keycaps(s.how);
      c.querySelector('.dots')!.innerHTML = steps.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('');
    }
    const ex = c.querySelector('.extra') as HTMLElement;
    if (ex.textContent !== extra) ex.textContent = extra;
    ex.style.display = extra ? '' : 'none';
    const bar = c.querySelector('.bar') as HTMLElement;
    bar.style.display = s.id === 'look' || s.id === 'move' || s.id === 'sprint' ? '' : 'none';
    (bar.firstElementChild as HTMLElement).style.width = `${Math.round(progress * 100)}%`;
    if (ticked) {
      c.classList.remove('tick');
      void c.offsetWidth; // restart the animation
      c.classList.add('tick');
    }
  }

  endTutorial(): void {
    this.card?.remove();
    this.card = null;
  }
}
