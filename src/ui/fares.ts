/**
 * What the keke fares (fares.ts) look like: your cedis and how much of the keke is paid off, top right under your
 * name badge; who's waiting and who's riding where, under that; short lines from the passengers in the middle at the
 * top; a sign over the head of anybody waving you down; and a green beam over every passenger's stop.
 */

import * as THREE from 'three';
import type { Fare, FareEvent } from '../fares.ts';
import { cedis, WORK_AND_PAY, type Wallet } from '../wallet.ts';
import { labelNearScale } from './labelScale.ts';
import { hudColumn, toast, type LineKind } from './toast.ts';

const CSS = `
#ho-fares { display: flex; flex-direction: column; gap: 6px; }
#ho-hud-col .card { background: rgba(12, 16, 24, .84); border: 1px solid rgba(255, 255, 255, .14); border-radius: 12px;
  padding: 10px 12px; box-shadow: 0 6px 18px rgba(0, 0, 0, .38); }
#ho-fares .cash { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
#ho-fares .cash b { font-size: 19px; color: #f6c628; letter-spacing: .3px; }
#ho-fares .cash span { font-size: 11px; color: rgba(255, 255, 255, .6); }
#ho-fares .bar { height: 5px; border-radius: 3px; background: rgba(255, 255, 255, .14); margin: 6px 0 3px; overflow: hidden; }
#ho-fares .bar i { display: block; height: 100%; background: #f6c628; border-radius: 3px; transition: width .4s; }
#ho-fares .owe { font-size: 11px; color: rgba(255, 255, 255, .72); }
#ho-fares .job { display: none; }
#ho-hud-col .row { display: flex; gap: 7px; align-items: flex-start; padding: 3px 0; }
#ho-hud-col .row + .row { border-top: 1px solid rgba(255, 255, 255, .08); }
#ho-hud-col .dot { flex: none; width: 9px; height: 9px; border-radius: 50%; margin-top: 4px; }
#ho-hud-col .what { flex: 1; min-width: 0; }
#ho-hud-col .what small { display: block; color: rgba(255, 255, 255, .6); font-size: 11px; }
#ho-hud-col .tip { font-size: 12px; color: rgba(255, 255, 255, .8); }
`;

/** Waiting: yellow, like a keke. Riding: green, like the beam over their stop. */
export const WAITING_COLOR = '#f6c628';
export const RIDING_COLOR = '#4ade80';

/** A dot on the minimap for each person waiting and each passenger's stop. */
export interface FareMarker {
  x: number;
  z: number;
  color: string;
  label: string;
}

const m = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** What a passenger says, or what's said of them, when something happens. [ho] Ghanaian English; "Akpe" is Ewe for thank you. */
export function fareLine(e: FareEvent): { text: string; kind?: 'money' | 'big' } {
  const f = e.fare;
  switch (e.kind) {
    case 'hail':
      return { text: `${f.name} is waving you down at ${f.from.name}` };
    case 'aboard':
      return { text: `${f.name}: "Driver, ${f.to.name}. ${cedis(f.price)}, abi?"` };
    case 'bump':
      return { text: `${f.name}: "Driver, take time o!"` };
    case 'paid': {
      if (e.taken.nowOwned) return { text: `The keke is paid off. It's yours now, and so is every fare!`, kind: 'big' };
      const tip = e.tip ? ` + ${cedis(e.tip)} tip` : '';
      const owner = e.taken.owner ? ` (${cedis(e.taken.owner)} to ${WORK_AND_PAY.owner})` : '';
      return { text: `${f.name}: "Akpe!" ${cedis(f.price)}${tip}${owner}`, kind: 'money' };
    }
    case 'left':
      return {
        text:
          e.why === 'waited'
            ? `${f.name} got tired of waiting at ${f.from.name}`
            : e.why === 'gaveUp'
              ? `${f.name} found another keke`
              : `${f.name} got down and walked`,
      };
  }
}

/** A canvas-lettered sprite: always drawn on top, so you can find it behind a wall. */
export function labelSprite(text: string, bg: string, ink: string, height: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = 'bold 44px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 44;
  canvas.width = w;
  canvas.height = 72;
  ctx.font = font;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, 68, 22);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
  const [sw, sh] = [(height * w) / 72, height];
  sprite.scale.set(sw, sh, 1);
  sprite.renderOrder = 10;
  // Up close the tag shrinks with the distance (ui/labelScale.ts), so the one over somebody you walk up to talk to
  // never covers the screen. Scaled just before it's drawn, for the camera drawing it.
  sprite.onBeforeRender = (_r, _s, camera) => {
    const k = labelNearScale(camera.position.distanceTo(tagAt.setFromMatrixPosition(sprite.matrixWorld)));
    if (sprite.scale.y === sh * k) return;
    sprite.scale.set(sw * k, sh * k, 1);
    sprite.updateMatrixWorld(true);
  };
  return sprite;
}
const tagAt = new THREE.Vector3();

export function dispose(o: THREE.Object3D): void {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material & { map?: THREE.Texture | null };
    if (mat) {
      mat.map?.dispose();
      mat.dispose();
    }
  });
  o.removeFromParent();
}

/** A beam of light standing over a stop, a ring on the road round it, and its name. */
export function beacon(name: string, color: string = RIDING_COLOR, label = 'rgba(16, 60, 32, .85)'): THREE.Group {
  const g = new THREE.Group();
  g.name = `fare stop ${name}`;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.7, 36, 20, 1, true).translate(0, 18, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.2, 40).rotateX(-Math.PI / 2).translate(0, 0.06, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  const sign = labelSprite(name, label, '#ffffff', 0.9);
  sign.position.y = 4.2;
  g.add(beam, ring, sign);
  return g;
}

export class FaresView {
  private readonly scene: THREE.Scene;
  private readonly root: HTMLDivElement;
  private readonly cash: HTMLElement;
  private readonly cashNote: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly owe: HTMLElement;
  private readonly job: HTMLDivElement;
  private readonly hails = new Map<number, THREE.Sprite>();
  private readonly beacons = new Map<number, THREE.Group>();
  private shownJob = '';
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    if (!document.getElementById('ho-fares-css')) {
      const style = document.createElement('style');
      style.id = 'ho-fares-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.root = document.createElement('div');
    this.root.id = 'ho-fares';
    this.root.innerHTML = `
      <div class="card">
        <div class="cash"><b></b><span></span></div>
        <div class="bar"><i></i></div>
        <div class="owe"></div>
      </div>
      <div class="card job"></div>`;
    hudColumn().prepend(this.root);
    this.cash = this.root.querySelector('.cash b')!;
    this.cashNote = this.root.querySelector('.cash span')!;
    this.bar = this.root.querySelector('.bar i')!;
    this.owe = this.root.querySelector('.owe')!;
    this.job = this.root.querySelector('.job')!;
  }

  /** Your money, and the keke: how much is paid off, or that it's yours. */
  money(w: Wallet): void {
    this.cash.textContent = cedis(w.pesewas);
    this.cashNote.textContent = w.trips === 1 ? '1 trip' : `${w.trips} trips`;
    const part = Math.min(1, w.paidOwner / WORK_AND_PAY.price);
    this.bar.style.width = `${(part * 100).toFixed(1)}%`;
    this.owe.textContent = w.owned
      ? 'Your own keke: every fare is yours'
      : `Work and pay: ${cedis(w.paidOwner)} of ${cedis(WORK_AND_PAY.price)} paid to ${WORK_AND_PAY.owner}`;
  }

  /** A line in the middle at the top for a few seconds. */
  line(text: string, kind?: LineKind): void {
    toast(text, kind);
  }

  /**
   * Each frame: the list of who's waiting and riding (distances from `me`), a sign over each person waiting
   * (`where` finds them), a beam over each passenger's stop, and a hint when you aren't driving. Returns the
   * minimap's markers.
   */
  update(dt: number, fares: readonly Fare[], where: (rider: number) => { x: number; z: number } | null, me: { x: number; z: number }, driving: boolean): FareMarker[] {
    this.time += dt;
    const markers: FareMarker[] = [];
    const rows: string[] = [];
    const live = new Set<number>();
    for (const f of fares) {
      live.add(f.id);
      if (f.state === 'waiting' || f.state === 'boarding') {
        const p = where(f.rider) ?? f.from.wait;
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        markers.push({ x: p.x, z: p.z, color: WAITING_COLOR, label: f.name });
        rows.push(this.row(WAITING_COLOR, f.state === 'boarding' ? `${f.name} is getting in` : `${f.name} is waving at ${f.from.name}`, `${m(d)} · going to ${f.to.name}`));
        let s = this.hails.get(f.id);
        if (!s) {
          s = labelSprite(`🙋 ${cedis(f.price)}`, 'rgba(246, 198, 40, .95)', '#1a1a1a', 0.55);
          this.hails.set(f.id, s);
          this.scene.add(s);
        }
        s.visible = f.state === 'waiting';
        s.position.set(p.x, 2.35 + 0.08 * Math.sin(this.time * 3 + f.id), p.z);
      } else {
        this.drop(this.hails, f.id);
      }
      if (f.state === 'riding' || f.state === 'alighting') {
        const d = Math.hypot(f.to.x - me.x, f.to.z - me.z);
        markers.push({ x: f.to.x, z: f.to.z, color: RIDING_COLOR, label: f.to.name });
        rows.push(this.row(RIDING_COLOR, `${f.name} to ${f.to.name}`, f.state === 'alighting' ? 'getting down' : `${m(d)} · ${cedis(f.price)}`));
        let b = this.beacons.get(f.id);
        if (!b) {
          b = beacon(f.to.name);
          b.position.set(f.to.x, 0, f.to.z);
          this.beacons.set(f.id, b);
          this.scene.add(b);
        }
        // The beam fades as you get close, so it doesn't fill the screen when you stop in it, and the name goes
        // (you're there: it would only cover the passengers' lines).
        const beam = b.children[0] as THREE.Mesh;
        (beam.material as THREE.MeshBasicMaterial).opacity = 0.22 * Math.min(1, Math.max(0.15, (d - 6) / 40));
        b.children[2].visible = d > 18;
      } else {
        this.drop(this.beacons, f.id);
      }
    }
    for (const id of [...this.hails.keys()]) if (!live.has(id)) this.drop(this.hails, id);
    for (const id of [...this.beacons.keys()]) if (!live.has(id)) this.drop(this.beacons, id);

    let html = rows.join('');
    if (!html) {
      html = driving
        ? `<div class="tip">Drive round: people wave down a keke at the named places.</div>`
        : `<div class="tip">Kekes wait at the gate. Get in the driver's seat (<b>F</b>) to carry passengers.</div>`;
    }
    if (html !== this.shownJob) {
      this.shownJob = html;
      this.job.innerHTML = html;
      this.job.style.display = 'block';
    }
    return markers;
  }

  private row(color: string, what: string, sub: string): string {
    return `<div class="row"><span class="dot" style="background:${color}"></span><span class="what">${esc(what)}<small>${esc(sub)}</small></span></div>`;
  }

  private drop<T extends THREE.Object3D>(map: Map<number, T>, id: number): void {
    const o = map.get(id);
    if (!o) return;
    dispose(o);
    map.delete(id);
  }
}
