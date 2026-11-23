// Keyboard and mouse. Keys use codes, so the keyboard layout doesn't matter. The mouse looks around once the
// page has captured it (click the game; Esc lets it go), or while the left button is held if capture isn't allowed.
const down = new Set<string>();
const pressed = new Set<string>(); // went down since the last endFrame()
let capsLock = false;
let mouseMove = false;
const look = { dx: 0, dy: 0 };
let zoom = 0;

/** Keys the game uses that the page would otherwise act on (scrolling). */
const OWN = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

if (typeof window !== 'undefined') {
  // (No window in the Node tests: nothing is ever held down there.)
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
    capsLock = e.getModifierState('CapsLock');
    if (OWN.has(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    down.delete(e.code);
    capsLock = e.getModifierState('CapsLock');
  });
  window.addEventListener('blur', () => {
    // Release keys (and the right-button run) when the tab loses focus: their keyup/mouseup goes elsewhere.
    down.clear();
    mouseMove = false;
  });
}

export const isDown = (...codes: string[]): boolean => codes.some((c) => down.has(c));

/** True if any of the keys went down this frame (not held from before). */
export const wasPressed = (...codes: string[]): boolean => codes.some((c) => pressed.has(c));

/** Caps Lock on: walk instead of jog. Read from the keyboard's own Caps Lock, so it matches the light. */
export const walkToggled = (): boolean => capsLock;

/** True if moving forward via mouse (holding right click, both buttons, or trackpad drag). */
export const mouseMovingForward = (): boolean => mouseMove;

/** Mouse movement since the last call, in pixels (right and down are positive). */
export function takeLook(): { dx: number; dy: number } {
  const out = { dx: look.dx, dy: look.dy };
  look.dx = 0;
  look.dy = 0;
  return out;
}

/** Scroll since the last call, in wheel notches (towards you is positive). */
export function takeZoom(): number {
  const z = zoom;
  zoom = 0;
  return z;
}

/** Call at the end of each frame, after everything has read its key presses. */
export function endFrame(): void {
  pressed.clear();
}

let captured = false;
const listeners: ((on: boolean) => void)[] = [];

/** Whether the mouse is captured for looking around. */
export const mouseCaptured = (): boolean => captured;

/** Called with true when the mouse is captured and false when it's let go. */
export function onCapture(fn: (on: boolean) => void): void {
  listeners.push(fn);
}

/** Mouse look and scroll zoom on the game canvas. Call once. */
export function initMouse(canvas: HTMLCanvasElement): void {
  canvas.addEventListener('click', () => {
    if (!captured) canvas.requestPointerLock?.()?.catch?.(() => {}); // can be refused (e.g. too soon after Esc)
  });
  document.addEventListener('pointerlockchange', () => {
    captured = document.pointerLockElement === canvas;
    for (const fn of listeners) fn(captured);
  });
  window.addEventListener('mousemove', (e) => {
    if (captured || (e.buttons & 1 && e.target === canvas)) {
      look.dx += e.movementX;
      look.dy += e.movementY;
    }
    // Update mouse movement state: right click (2) or both clicks (3) moves forward
    mouseMove = (e.buttons & 2) !== 0 || e.buttons === 3;
  });
  window.addEventListener('mousedown', (e) => {
    if ((e.buttons & 2) !== 0 || e.buttons === 3) {
      mouseMove = true;
    }
  });
  window.addEventListener('mouseup', (e) => {
    if ((e.buttons & 2) === 0 && e.buttons !== 3) {
      mouseMove = false;
    }
  });
  window.addEventListener(
    'wheel',
    (e) => {
      // Ctrl + wheel would zoom the whole page (and blur it); zoom the camera instead.
      e.preventDefault();
      const notches = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaMode === 2 ? e.deltaY : e.deltaY / 100;
      zoom += notches;
    },
    { passive: false },
  );
}
