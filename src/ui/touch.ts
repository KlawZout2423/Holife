/**
 * Mobile virtual joystick + camera-drag touch controls for Ho Life.
 *
 * Left half of screen  → movement joystick
 * Right half of screen → camera look drag
 */

export interface TouchMove {
  /** Normalized direction [-1..1] in screen space. Zero when not touching. */
  x: number;
  z: number;
  /** True while the user has held the joystick past the sprint ring for >200 ms. */
  sprint: boolean;
}

export interface TouchControls {
  /** Call once per frame; drains accumulated camera-look delta (pixels). */
  takeLook(): { dx: number; dy: number };
  /** Current movement intent from the left joystick. */
  readonly move: TouchMove;
  /** True when any touch is active on the left half (used to suppress keyboard). */
  readonly active: boolean;
  destroy(): void;
}

/** Diameter of the joystick UI in CSS pixels. */
const STICK_RADIUS = 56;
const SPRINT_RATIO = 0.75;
const SPRINT_HOLD_MS = 200;

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export function initTouch(canvas: HTMLCanvasElement): TouchControls {
  const look = { dx: 0, dy: 0 };
  const move: TouchMove = { x: 0, z: 0, sprint: false };
  let leftId: number | null = null;
  let rightId: number | null = null;
  let originX = 0, originY = 0;
  let sprintTimer = 0;
  let sprintHeld = false;
  let active = false;
  const prevRight = { x: 0, y: 0 };

  // ---- Joystick DOM ----
  const ring = document.createElement('div');
  ring.id = 'touch-joystick-ring';
  ring.style.cssText = `
    position: fixed; display: none; pointer-events: none; z-index: 50;
    width: ${STICK_RADIUS * 2}px; height: ${STICK_RADIUS * 2}px;
    border-radius: 50%; background: rgba(0, 0, 0, 0.25);
    border: 2px solid rgba(255, 255, 255, 0.4);
    transform: translate(-50%, -50%);
    box-shadow: 0 4px 16px rgba(0,0,0,0.3);
  `;
  const thumb = document.createElement('div');
  thumb.id = 'touch-joystick-thumb';
  thumb.style.cssText = `
    position: absolute; top: 50%; left: 50%;
    width: ${STICK_RADIUS * 0.75}px; height: ${STICK_RADIUS * 0.75}px;
    border-radius: 50%; background: rgba(255, 255, 255, 0.75);
    transform: translate(-50%, -50%);
    transition: background 0.1s;
    box-shadow: 0 2px 8px rgba(0,0,0,0.4);
  `;
  ring.appendChild(thumb);
  document.body.appendChild(ring);

  function showJoystick(cx: number, cy: number) {
    ring.style.display = '';
    ring.style.left = `${cx}px`;
    ring.style.top = `${cy}px`;
    thumb.style.transform = 'translate(-50%, -50%)';
    thumb.style.background = 'rgba(255, 255, 255, 0.75)';
  }

  function moveThumb(offX: number, offY: number, isSprint: boolean) {
    const r = STICK_RADIUS;
    const cx = clamp(offX, -r, r);
    const cy = clamp(offY, -r, r);
    thumb.style.transform = `translate(calc(-50% + ${cx}px), calc(-50% + ${cy}px))`;
    thumb.style.background = isSprint ? 'rgba(255, 160, 50, 0.9)' : 'rgba(255, 255, 255, 0.75)';
  }

  function hideJoystick() {
    ring.style.display = 'none';
    move.x = 0;
    move.z = 0;
    move.sprint = false;
    sprintTimer = 0;
    sprintHeld = false;
  }

  function isLeftSide(clientX: number) {
    return clientX < window.innerWidth / 2;
  }

  function onStart(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (isLeftSide(t.clientX) && leftId === null) {
        leftId = t.identifier;
        originX = t.clientX;
        originY = t.clientY;
        active = true;
        showJoystick(originX, originY);
      } else if (!isLeftSide(t.clientX) && rightId === null) {
        rightId = t.identifier;
        prevRight.x = t.clientX;
        prevRight.y = t.clientY;
      }
    }
  }

  function onMove(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === leftId) {
        const offX = t.clientX - originX;
        const offY = t.clientY - originY;
        const dist = Math.sqrt(offX * offX + offY * offY);
        const ratio = Math.min(dist / STICK_RADIUS, 1);
        const norm = dist > 1 ? 1 / dist : 0;
        const isSprint = ratio >= SPRINT_RATIO;
        if (isSprint) sprintTimer += 16;
        else sprintTimer = 0;
        sprintHeld = sprintTimer >= SPRINT_HOLD_MS;

        move.x = offX * norm * ratio;
        move.z = offY * norm * ratio;
        move.sprint = sprintHeld;

        moveThumb(offX, offY, sprintHeld);
      } else if (t.identifier === rightId) {
        look.dx += (t.clientX - prevRight.x) * 1.5;
        look.dy += (t.clientY - prevRight.y) * 1.5;
        prevRight.x = t.clientX;
        prevRight.y = t.clientY;
      }
    }
  }

  function onEnd(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === leftId) {
        leftId = null;
        active = false;
        hideJoystick();
      }
      if (t.identifier === rightId) {
        rightId = null;
      }
    }
  }

  const isTouchDevice = typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);

  if (isTouchDevice) {
    canvas.addEventListener('touchstart', onStart, { passive: true });
    canvas.addEventListener('touchmove', onMove, { passive: true });
    canvas.addEventListener('touchend', onEnd, { passive: true });
    canvas.addEventListener('touchcancel', onEnd, { passive: true });
  }

  return {
    takeLook() {
      const out = { dx: look.dx, dy: look.dy };
      look.dx = 0;
      look.dy = 0;
      return out;
    },
    get move() { return move; },
    get active() { return active; },
    destroy() {
      if (isTouchDevice) {
        canvas.removeEventListener('touchstart', onStart);
        canvas.removeEventListener('touchmove', onMove);
        canvas.removeEventListener('touchend', onEnd);
        canvas.removeEventListener('touchcancel', onEnd);
      }
      ring.remove();
    },
  };
}
