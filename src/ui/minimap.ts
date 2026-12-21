/**
 * HUD minimap for Ho Life: a round radar in the top-left with the roads, buildings and pitches round the player over
 * the newest satellite picture of the town (terrainData.ts TOWN_PHOTO),
 * named places, other players online (green, with names), the player's arrow, and N where north really is.
 * The scene's -z (into the campus, compass 218°) is up, as you see it walking in at the gate.
 * Click it to enlarge (it also shows more ground); [M] hides it.
 */

import type { RemotePlayer } from '../network/remotePlayer.ts';
import { isTyping } from '../network/identity.ts';
import { TOWN_PHOTO } from '../scene/terrainData.ts';
import type { MapData } from './mapData.ts';

export interface MinimapOptions {
  /** Radius in meters shown within the radar view (default 120m; 1.6 times that when enlarged). */
  viewRadius?: number;
}

export interface Minimap {
  update(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    remotePlayers?: Map<string, RemotePlayer>
  ): void;
  /**
   * Things to find (fares.ts: people waving a keke down, passengers' stops; life: where your missions are), drawn
   * until the next call for the same `layer`.
   */
  setMarkers(markers: readonly MapMarker[], layer?: string): void;
  toggle(): void;
  destroy(): void;
}

/** A coloured dot on the radar, or an arrow on its rim pointing the way when it's further than the radar shows. */
export interface MapMarker {
  x: number;
  z: number;
  color: string;
  label?: string;
}

/**
 * Where world point (wx, wz) lands on a radar of `radius` px centred on (cx, cy) round the player at (px, pz), at
 * `scale` px per metre; a point beyond the rim (less `margin` px) is put on it, in the direction it lies.
 */
export function radarPoint(wx: number, wz: number, px: number, pz: number, cx: number, cy: number, radius: number, scale: number, margin: number): { x: number; y: number; inside: boolean } {
  const [dx, dy] = [(wx - px) * scale, (wz - pz) * scale];
  const d = Math.hypot(dx, dy);
  const r = radius - margin;
  if (d <= r) return { x: cx + dx, y: cy + dy, inside: true };
  return { x: cx + (dx / d) * r, y: cy + (dy / d) * r, inside: false };
}

/** Diameter in CSS px: 136 on a laptop, less on a phone (30% of its short side), so it leaves room to play. */
const smallSize = () => Math.max(96, Math.min(136, Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.3)));
const largeSize = () => Math.min(220, Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.55));
/** Pixels per metre of the pre-drawn map (enough for the radar's scale, which is under 1.2 px/m at 2x DPR). */
const MAP_PPM = 1.5;
/** How far the satellite picture is darkened, so the roads, names and markers stand out on it. */
const PHOTO_SHADE = 0.35;

interface MapLayer {
  canvas: HTMLCanvasElement;
  minX: number;
  minZ: number;
  ppm: number;
}

/**
 * Draws the roads, buildings and pitches at MAP_PPM onto a canvas the radar then copies from: once straight away, and
 * again over the satellite picture when that has loaded (without it the map is as it always was, on plain dark).
 */
function createMapLayer(data: MapData): MapLayer {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const grow = (x: number, z: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  };
  for (const r of data.roads) for (const [x, z] of r.line) grow(x, z);
  for (const ring of data.buildings) for (let i = 0; i < ring.length; i += 2) grow(ring[i], ring[i + 1]);
  // Out to the picture's edges, past the last road: the enlarged radar then has ground under it all the way round.
  grow(TOWN_PHOTO.minX, TOWN_PHOTO.minZ);
  grow(TOWN_PHOTO.minX + TOWN_PHOTO.width, TOWN_PHOTO.minZ + TOWN_PHOTO.depth);
  const ppm = Math.min(MAP_PPM, 4096 / (maxX - minX), 4096 / (maxZ - minZ));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((maxX - minX) * ppm);
  canvas.height = Math.ceil((maxZ - minZ) * ppm);
  const layer = { canvas, minX, minZ, ppm };
  const g = canvas.getContext('2d');
  if (!g) return layer;
  paintMap(g, data, layer);
  const photo = new Image();
  photo.onload = () => paintMap(g, data, layer, photo);
  photo.onerror = () => console.warn(`[minimap] ${TOWN_PHOTO.url} did not load; the map has no satellite picture`);
  photo.src = TOWN_PHOTO.url;
  return layer;
}

function paintMap(g: CanvasRenderingContext2D, data: MapData, { canvas, minX, minZ, ppm }: MapLayer, photo?: HTMLImageElement): void {
  const X = (x: number) => (x - minX) * ppm;
  const Z = (z: number) => (z - minZ) * ppm;
  const ring = (r: readonly number[]) => {
    g.beginPath();
    g.moveTo(X(r[0]), Z(r[1]));
    for (let i = 2; i < r.length; i += 2) g.lineTo(X(r[i]), Z(r[i + 1]));
    g.closePath();
  };

  g.clearRect(0, 0, canvas.width, canvas.height);
  if (photo) {
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(photo, X(TOWN_PHOTO.minX), Z(TOWN_PHOTO.minZ), TOWN_PHOTO.width * ppm, TOWN_PHOTO.depth * ppm);
    g.fillStyle = `rgba(8, 12, 18, ${PHOTO_SHADE})`;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }

  g.fillStyle = 'rgba(64, 140, 74, 0.55)';
  for (const p of data.pitches) { ring(p); g.fill(); }

  g.strokeStyle = 'rgba(150, 156, 168, 0.85)';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const r of [...data.roads].sort((a, b) => a.width - b.width)) {
    g.lineWidth = Math.max(1.5, r.width * ppm);
    g.beginPath();
    r.line.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
    g.stroke();
  }

  g.fillStyle = 'rgba(214, 196, 160, 0.75)';
  g.strokeStyle = 'rgba(30, 30, 30, 0.6)';
  g.lineWidth = 1;
  for (const b of data.buildings) { ring(b); g.fill(); g.stroke(); }
}

export function createMinimap(data: MapData, options: MinimapOptions = {}): Minimap {
  if (typeof document === 'undefined') {
    return { update: () => {}, setMarkers: () => {}, toggle: () => {}, destroy: () => {} };
  }
  const layers = new Map<string, readonly MapMarker[]>();

  const baseRadius = options.viewRadius ?? 120;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const map = createMapLayer(data);
  const SMALL = smallSize();

  const container = document.createElement('div');
  container.id = 'ho-minimap-container';
  container.style.cssText = `
    position: fixed; top: 12px; left: 12px; z-index: 90;
    width: ${SMALL}px; height: ${SMALL}px;
    border-radius: 50%; overflow: hidden;
    background: rgba(12, 16, 24, 0.75);
    border: 2px solid rgba(255, 255, 255, 0.25);
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.5);
    cursor: pointer; user-select: none;
  `;
  container.title = `Minimap · click to enlarge · [M] to hide\nSatellite: ${TOWN_PHOTO.taken}, contains modified Copernicus Sentinel data`;

  const canvas = document.createElement('canvas');
  canvas.width = SMALL * DPR;
  canvas.height = SMALL * DPR;
  canvas.style.cssText = `width: 100%; height: 100%; display: block;`;
  container.appendChild(canvas);
  document.body.appendChild(container);

  const ctx = canvas.getContext('2d');
  let visible = true;
  let expanded = false;

  function toggle() {
    expanded = !expanded;
    const s = expanded ? largeSize() : SMALL;
    container.style.width = `${s}px`;
    container.style.height = `${s}px`;
    canvas.width = s * DPR;
    canvas.height = s * DPR;
  }

  container.addEventListener('click', toggle);

  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyM' || e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
    visible = !visible;
    container.style.display = visible ? 'block' : 'none';
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  return {
    toggle,
    setMarkers(list, layer = 'default') {
      layers.set(layer, list);
    },
    destroy() {
      window.removeEventListener('keydown', onKey);
      container.remove();
    },
    update(playerX: number, playerZ: number, playerYaw: number, remotePlayers?: Map<string, RemotePlayer>) {
      if (!visible || !ctx) return;

      const w = canvas.width;
      const cx = w / 2;
      const cy = w / 2;
      const radius = w / 2 - 2 * DPR;
      const viewRadius = expanded ? baseRadius * 1.6 : baseRadius;
      const scale = radius / viewRadius; // canvas px per metre
      const toRadar = (wx: number, wz: number): [number, number] => [cx + (wx - playerX) * scale, cy + (wz - playerZ) * scale];
      const inside = (rx: number, ry: number, margin = 0) => (rx - cx) ** 2 + (ry - cy) ** 2 < (radius - margin) ** 2;

      ctx.clearRect(0, 0, w, w);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // The map: the square of ground round the player, copied from the pre-drawn layer.
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        map.canvas,
        (playerX - viewRadius - map.minX) * map.ppm,
        (playerZ - viewRadius - map.minZ) * map.ppm,
        2 * viewRadius * map.ppm,
        2 * viewRadius * map.ppm,
        cx - radius,
        cy - radius,
        2 * radius,
        2 * radius,
      );

      // Distance rings every 50 m.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = DPR;
      for (let d = 50; d < viewRadius; d += 50) {
        ctx.beginPath();
        ctx.arc(cx, cy, d * scale, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Named places: a dot each, and a label where it doesn't run into one already drawn.
      ctx.font = `${Math.round(8 * DPR)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const taken: [number, number, number, number][] = [];
      for (const p of data.places) {
        const [rx, ry] = toRadar(p.x, p.z);
        if (!inside(rx, ry, 4 * DPR)) continue;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(rx, ry, 2 * DPR, 0, Math.PI * 2);
        ctx.fill();
        const tw = ctx.measureText(p.name).width;
        const box: [number, number, number, number] = [rx - tw / 2, ry - 12 * DPR, rx + tw / 2, ry - 2 * DPR];
        // Only whole labels: not cut by the rim, not on top of another.
        if (!inside(box[0], box[1]) || !inside(box[2], box[1]) || !inside(box[0], box[3]) || !inside(box[2], box[3])) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillText(p.name, rx + DPR, ry - 6 * DPR + DPR);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillText(p.name, rx, ry - 6 * DPR);
      }

      // Other players online.
      if (remotePlayers) {
        ctx.font = `bold ${Math.round(8 * DPR)}px system-ui, sans-serif`;
        for (const rp of remotePlayers.values()) {
          const [rx, ry] = toRadar(rp.group.position.x, rp.group.position.z);
          if (!inside(rx, ry)) continue;
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.arc(rx, ry, 3.5 * DPR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(rp.name, rx, ry - 7 * DPR);
        }
      }

      // Markers: a dot with a white edge where it is, or an arrow on the rim pointing the way.
      ctx.font = `bold ${Math.round(8 * DPR)}px system-ui, sans-serif`;
      for (const mk of [...layers.values()].flat()) {
        const p = radarPoint(mk.x, mk.z, playerX, playerZ, cx, cy, radius, scale, 7 * DPR);
        ctx.fillStyle = mk.color;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.lineWidth = 1.5 * DPR;
        if (p.inside) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5 * DPR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          if (mk.label) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.fillText(mk.label, p.x + DPR, p.y - 8 * DPR + DPR);
            ctx.fillStyle = mk.color;
            ctx.fillText(mk.label, p.x, p.y - 8 * DPR);
          }
        } else {
          const a = Math.atan2(p.y - cy, p.x - cx);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(6 * DPR, 0);
          ctx.lineTo(-4 * DPR, 5 * DPR);
          ctx.lineTo(-4 * DPR, -5 * DPR);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // The player: an arrow at the centre. The front is -z, i.e. (-sin yaw, -cos yaw), which is up at yaw 0.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-playerYaw);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 * DPR;
      ctx.beginPath();
      ctx.moveTo(0, -7 * DPR);
      ctx.lineTo(5 * DPR, 5 * DPR);
      ctx.lineTo(0, 3 * DPR);
      ctx.lineTo(-5 * DPR, 5 * DPR);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore(); // the clip

      // N on the rim, where north is.
      const nx = cx + data.north.x * (radius - 8 * DPR);
      const ny = cy + data.north.z * (radius - 8 * DPR);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.arc(nx, ny, 6.5 * DPR, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `bold ${Math.round(9 * DPR)}px system-ui, sans-serif`;
      ctx.fillStyle = '#ff5555';
      ctx.fillText('N', nx, ny + 0.5 * DPR);
    },
  };
}
