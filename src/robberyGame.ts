// The robbery in the game (robbery.ts rules): at night in a quiet spot a young man turns up from well behind you (a
// townsperson, crowd.ts), walks up and demands your money. H hands it over, K pushes him off, or run. Afterwards he
// runs off and is gone. Report it at the guard houses by the main gate (R there, on foot): the campus security post,
// until the V Block office is in the world.
import type { Crowd, Agent } from './crowd.ts';
import { CROWD_MODELS } from './crowdView.ts';
import { Robbery, type Purse } from './robbery.ts';
import { GESTURE_SECONDS } from './bodyEmotes.ts';
import { GATEHOUSE } from './scene/layout.ts';
import { wasPressed } from './input.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';

/** In front of each guard house's door (gate.ts buildGatehouses): where you report to security. */
const POSTS = [-1, 1].map((side) => ({ x: side * (GATEHOUSE.innerX + GATEHOUSE.width / 2), z: GATEHOUSE.front + 1.5 }));
const AT_POST = 5; // m

export interface RobberyGame {
  readonly rules: Robbery;
  update(dt: number, hours: number, me: { x: number; z: number; yaw: number }, seated: boolean): void;
}

export function createRobbery(o: { crowd: Crowd; wallet: Purse; ready: () => boolean; seed?: number }): RobberyGame {
  const rules = new Robbery();
  let seed = o.seed ?? 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let robber: Agent | null = null;
  let day = 0;
  let prev = -1;
  let minute = -1;
  let chase = 0;
  const box = document.createElement('div');
  box.id = 'ho-robbery';
  box.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);max-width:92vw;padding:10px 14px;border-radius:10px;background:rgba(20,20,24,.85);color:#fff;font:15px system-ui;z-index:30;display:none;text-align:center';
  document.body.appendChild(box);
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  let shown = '';
  const show = (html: string, buttons: [string, () => void][] = []) => {
    if (html === shown) return;
    shown = html;
    box.style.display = html ? '' : 'none';
    box.innerHTML = html;
    for (const [label, act] of buttons) {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'margin:8px 6px 0;padding:8px 14px;border:0;border-radius:8px;font:600 15px system-ui';
      b.addEventListener('click', act);
      box.appendChild(b);
    }
  };
  const answer = (kind: 'comply' | 'push') => after(rules.answer(kind, o.wallet));
  const after = (what: string | null) => {
    if (!what || !robber) return;
    const inc = rules.incidents[rules.incidents.length - 1];
    if (what === 'robbed') toast(inc.taken ? `He grabbed ${cedis(inc.taken)} and ran. Report it at the gate's security post.` : 'You had nothing on you. He spat and ran.');
    else if (what === 'fought off') {
      toast('You shoved him off. He ran. You can still report him at the gate.');
      // He reels back from the shove first (crowd.ts perform holds him through the clip, then he runs).
      if (inc) o.crowd.perform(robber, 'Uppercut', GESTURE_SECONDS.Uppercut, { x: inc.x, z: inc.z });
    }
    else if (what === 'escaped') toast('You got away. Report him at the gate.');
    const dx = robber.x - (inc?.x ?? 0);
    const dz = robber.z - (inc?.z ?? 0);
    const l = Math.hypot(dx, dz) || 1;
    o.crowd.sendTo(robber, robber.x + (dx / l) * 60, robber.z + (dz / l) * 60);
  };

  // In the capture phase, so H and K answer him here and do nothing else meanwhile.
  window.addEventListener(
    'keydown',
    (e) => {
      if (rules.phase !== 'demand' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyH') answer('comply');
      else if (e.code === 'KeyK') answer('push');
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  return {
    rules,
    update(dt, hours, me, seated) {
      if (prev >= 0 && hours < prev - 12) day++; // past midnight
      prev = hours;
      const now = day * 24 + hours;
      const near = (r: number) => o.crowd.agents.filter((a) => a !== robber && Math.hypot(a.x - me.x, a.z - me.z) < r).length;

      if (rules.phase === 'none' && !robber && !seated && o.ready() && Math.floor(now * 60) !== minute) {
        minute = Math.floor(now * 60);
        // From well behind you, where you aren't looking.
        const back = { x: me.x + Math.sin(me.yaw) * 30, z: me.z + Math.cos(me.yaw) * 30 };
        if (rules.tryStart(now, me, back, near(20), rand)) {
          robber = o.crowd.placeWaiting(back.x, back.z, me.x, me.z, (m) => !CROWD_MODELS[m].female);
          if (!robber) rules.phase = 'none';
          chase = 0;
        }
      }
      if (robber) {
        if (rules.phase === 'approach' && (chase -= dt) <= 0) {
          chase = 1;
          o.crowd.sendTo(robber, me.x, me.z);
        }
        const what = rules.step(dt, now, me, robber, o.wallet);
        if (what === 'demand') toast('"Chale, give me your money. Now."');
        else if (what === 'gone') {
          o.crowd.dismiss(robber);
          robber = null;
        } else after(what);
        if (rules.phase === 'demand') {
          rules.witnessed(near(15));
        }
      }
      // Reporting at the gate.
      const open = rules.incidents.some((i) => !i.reported);
      const atPost = !seated && POSTS.some((p) => Math.hypot(p.x - me.x, p.z - me.z) < AT_POST);
      const report = () => {
        const res = rules.report(now, o.wallet);
        if (res === 'caught') toast(`🛡️ Security caught him from your description${rules.incidents[rules.incidents.length - 1].taken ? ' and got your money back' : ''}.`, 'money');
        else if (res === 'lost') toast('🛡️ Security took your report, but nobody saw where he went. They will keep an eye out.');
      };
      if (atPost && open && wasPressed('KeyR')) report();
      // (A phone has no keys: its buttons say it.)
      if (rules.phase === 'demand') show(touch ? 'A young man blocks your way: "Give me your money." Or run.' : 'A young man blocks your way: "Give me your money."<br><kbd>H</kbd> hand it over · <kbd>K</kbd> push him off · or run', [['Hand it over', () => answer('comply')], ['Push him off', () => answer('push')]]);
      else if (atPost && open) show(touch ? 'Campus security post.' : 'Campus security post. <kbd>R</kbd> report the robbery', [['Report', report]]);
      else show('');
    },
  };
}
