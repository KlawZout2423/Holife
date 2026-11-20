/**
 * High-performance HUD Minimap & Campus Radar for Ho Life.
 *
 * Renders a circular radar overlay showing:
 *  - Campus roads and key landmark labels
 *  - Player position & orientation arrow
 *  - Remote multiplayer players (colored dots + names)
 *  - Compass North indicator
 *  - Can be toggled with [M] key or tapped to toggle size
 */

import type { RemotePlayer } from '../network/remotePlayer.ts';

export interface MinimapOptions {
  /** Radius in meters shown within the radar view (default 120m). */
  viewRadius?: number;
}

export interface Minimap {
  update(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    remotePlayers?: Map<string, RemotePlayer>
  ): void;
  toggle(): void;
  destroy(): void;
}

const LANDMARKS: { name: string; x: number; z: number }[] = [
  { name: 'HTU Gate', x: 0, z: 0 },
  { name: 'Roundabout', x: -2.5, z: -125 },
  { name: 'IT Dept (Octagon)', x: -91, z: -163 },
  { name: 'Academic Core', x: 70, z: -188 },
  { name: 'Ho Poly Park', x: 200, z: -270 },
  { name: 'Halls of Residence', x: 170, z: -350 },
  { name: 'Nogora Junction', x: 1, z: 155 },
];

export function createMinimap(options: MinimapOptions = {}): Minimap {
  if (typeof document === 'undefined') {
    return { update: () => {}, toggle: () => {}, destroy: () => {} };
  }

  const viewRadius = options.viewRadius ?? 120;
  const SIZE = 136; // Canvas diameter in CSS px
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  // Minimap container in top-left
  const container = document.createElement('div');
  container.id = 'ho-minimap-container';
  container.style.cssText = `
    position: fixed; top: 12px; left: 12px; z-index: 90;
    width: ${SIZE}px; height: ${SIZE}px;
    border-radius: 50%; overflow: hidden;
    background: rgba(12, 16, 24, 0.75);
    border: 2px solid rgba(255, 255, 255, 0.25);
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(6px);
    cursor: pointer; user-select: none;
    transition: transform 0.2s ease, opacity 0.2s ease;
  `;
  container.title = 'Minimap · Tap or press [M] to toggle';

  const canvas = document.createElement('canvas');
  canvas.width = SIZE * DPR;
  canvas.height = SIZE * DPR;
  canvas.style.cssText = `width: 100%; height: 100%; display: block;`;
  container.appendChild(canvas);

  // Compass indicator badge
  const northBadge = document.createElement('div');
  northBadge.style.cssText = `
    position: absolute; top: 3px; left: 50%; transform: translateX(-50%);
    font: bold 9px system-ui, sans-serif; color: #ff5555; pointer-events: none;
    text-shadow: 0 1px 2px #000;
  `;
  northBadge.textContent = 'N';
  container.appendChild(northBadge);

  document.body.appendChild(container);

  const ctx = canvas.getContext('2d');
  let visible = true;
  let expanded = false;

  function toggle() {
    expanded = !expanded;
    const s = expanded ? 200 : SIZE;
    container.style.width = `${s}px`;
    container.style.height = `${s}px`;
    canvas.width = s * DPR;
    canvas.height = s * DPR;
  }

  container.addEventListener('click', toggle);

  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'm' && document.activeElement?.tagName !== 'INPUT') {
      visible = !visible;
      container.style.display = visible ? 'block' : 'none';
      e.preventDefault();
    }
  });

  return {
    toggle,
    destroy() {
      container.remove();
    },
    update(playerX: number, playerZ: number, playerYaw: number, remotePlayers?: Map<string, RemotePlayer>) {
      if (!visible || !ctx) return;

      const currentSize = expanded ? 200 : SIZE;
      const w = currentSize * DPR;
      const h = currentSize * DPR;
      const cx = w / 2;
      const cy = h / 2;
      const radius = (w / 2) - 4 * DPR;
      const scale = radius / viewRadius;

      ctx.clearRect(0, 0, w, h);

      // Radar clipping circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Background concentric distance rings (30m, 60m, 90m)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1 * DPR;
      for (const dist of [30, 60, 90]) {
        ctx.beginPath();
        ctx.arc(cx, cy, dist * scale, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw cardinal crosshairs
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx, cy + radius);
      ctx.moveTo(cx - radius, cy);
      ctx.lineTo(cx + radius, cy);
      ctx.stroke();

      // World-to-Radar transform:
      // Player is at (playerX, playerZ).
      // Radar center is (cx, cy).
      // Screen X = cx + (worldX - playerX) * scale
      // Screen Y = cy + (worldZ - playerZ) * scale
      const toRadar = (wx: number, wz: number): [number, number] => {
        return [cx + (wx - playerX) * scale, cy + (wz - playerZ) * scale];
      };

      // Draw Landmarks
      ctx.font = `${Math.round(8 * DPR)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const lm of LANDMARKS) {
        const [rx, ry] = toRadar(lm.x, lm.z);
        const distSq = (rx - cx) * (rx - cx) + (ry - cy) * (ry - cy);
        if (distSq < radius * radius) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.beginPath();
          ctx.arc(rx, ry, 2.5 * DPR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.fillText(lm.name, rx, ry - 6 * DPR);
        }
      }

      // Draw Remote Players (green dots)
      if (remotePlayers && remotePlayers.size > 0) {
        for (const rp of remotePlayers.values()) {
          const [rx, ry] = toRadar(rp.group.position.x, rp.group.position.z);
          const distSq = (rx - cx) * (rx - cx) + (ry - cy) * (ry - cy);
          if (distSq < radius * radius) {
            // Player dot
            ctx.fillStyle = '#4ade80';
            ctx.beginPath();
            ctx.arc(rx, ry, 3.5 * DPR, 0, Math.PI * 2);
            ctx.fill();

            // Nametag
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${Math.round(8 * DPR)}px system-ui, sans-serif`;
            ctx.fillText(rp.name, rx, ry - 6 * DPR);
          }
        }
      }

      // Draw Local Player Arrow at center
      ctx.save();
      ctx.translate(cx, cy);
      // playerYaw in three.js: heading 0 means facing -Z (screen up).
      // Rotate arrow by playerYaw
      ctx.rotate(-playerYaw);

      ctx.fillStyle = '#38bdf8'; // Sky blue arrow
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 * DPR;

      ctx.beginPath();
      ctx.moveTo(0, -7 * DPR); // tip
      ctx.lineTo(5 * DPR, 5 * DPR);
      ctx.lineTo(0, 3 * DPR);
      ctx.lineTo(-5 * DPR, 5 * DPR);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.restore(); // restore clip
    },
  };
}
