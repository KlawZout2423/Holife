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

export function initTouch(canvas: HTMLCanvasElement): TouchControls {
  const look = { dx: 0, dy: 0 };
  const move: TouchMove = { x: 0, z: 0, sprint: false };
  let leftId: number | null = null;
  let rightId: number | null = null;
  let originX = 0, originY = 0;
  /** When the thumb went past the sprint ring (performance.now()), or null while inside it. */
  let sprintSince: number | null = null;
  let manualSprint = false;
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

  // A faint home ring and an explicit sprint button make the two hidden gestures discoverable on a phone.
  const home = document.createElement('div');
  home.id = 'touch-joystick-home';
  home.style.cssText = `
    position: fixed; z-index: 49; pointer-events: none; display: none;
    left: calc(max(14px, env(safe-area-inset-left)) + 8px);
    bottom: calc(max(14px, env(safe-area-inset-bottom)) + 62px);
    width: ${STICK_RADIUS * 2}px; height: ${STICK_RADIUS * 2}px;
    border-radius: 50%; border: 2px dashed rgba(255, 255, 255, 0.22);
    background: rgba(0, 0, 0, 0.12); box-sizing: border-box;
  `;
  const sprintBtn = document.createElement('button');
  sprintBtn.id = 'touch-sprint';
  sprintBtn.type = 'button';
  sprintBtn.textContent = 'SPRINT';
  sprintBtn.title = 'Sprint (or push the stick past the ring)';
  sprintBtn.style.cssText = `
    position: fixed; z-index: 51; display: none;
    left: calc(max(14px, env(safe-area-inset-left)) + 52px);
    bottom: max(14px, env(safe-area-inset-bottom));
    width: 64px; height: 44px; border-radius: 22px;
    background: rgba(0, 0, 0, 0.55); color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.35);
    font: 600 12px system-ui, sans-serif; touch-action: manipulation;
  `;
  document.body.append(home, sprintBtn);

  function showJoystick(cx: number, cy: number) {
    ring.style.display = '';
    ring.style.left = `${cx}px`;
    ring.style.top = `${cy}px`;
    thumb.style.transform = 'translate(-50%, -50%)';
    thumb.style.background = 'rgba(255, 255, 255, 0.75)';
  }

  function moveThumb(offX: number, offY: number) {
    // Kept on the ring (a circle, not the square a per-axis clamp gives).
    const d = Math.hypot(offX, offY);
    const k = d > STICK_RADIUS ? STICK_RADIUS / d : 1;
    thumb.style.transform = `translate(calc(-50% + ${offX * k}px), calc(-50% + ${offY * k}px))`;
  }

  function hideJoystick() {
    ring.style.display = 'none';
    move.x = 0;
    move.z = 0;
    move.sprint = false;
    sprintSince = null;
  }

  /** Sprinting once the thumb has stayed past the ring for SPRINT_HOLD_MS, even if it hasn't moved since. */
  function updateSprint(now: number) {
    const held = manualSprint || (sprintSince !== null && now - sprintSince >= SPRINT_HOLD_MS);
    if (held !== move.sprint) {
      move.sprint = held;
      thumb.style.background = held ? 'rgba(255, 160, 50, 0.9)' : 'rgba(255, 255, 255, 0.75)';
      sprintBtn.style.background = held ? 'rgba(255, 160, 50, 0.9)' : 'rgba(0, 0, 0, 0.55)';
    }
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
        const now = performance.now();
        if (ratio < SPRINT_RATIO) sprintSince = null;
        else sprintSince ??= now;
        updateSprint(now);

        move.x = offX * norm * ratio;
        move.z = offY * norm * ratio;

        moveThumb(offX, offY);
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
    home.style.display = '';
    sprintBtn.style.display = 'block';
    sprintBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      manualSprint = !manualSprint;
      updateSprint(performance.now());
    });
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
    get move() {
      updateSprint(performance.now());
      return move;
    },
    get active() { return active; },
    destroy() {
      if (isTouchDevice) {
        canvas.removeEventListener('touchstart', onStart);
        canvas.removeEventListener('touchmove', onMove);
        canvas.removeEventListener('touchend', onEnd);
        canvas.removeEventListener('touchcancel', onEnd);
      }
      ring.remove();
      home.remove();
      sprintBtn.remove();
    },
  };
}
