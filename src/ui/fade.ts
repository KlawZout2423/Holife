// A quick fade of the view to black and back: getting into or out of a keke, the screen dims as the first step is
// taken and clears with the player in their seat (or out on the road). Over the 3D view and the name tags (40),
// under the touch controls, chat, minimap and menus (50 and up), so those stay put.

let veil: HTMLDivElement | null = null;
let dark = 0;

/** How dark the view is now: 0 clear, 1 black. */
export function screenFade(): number {
  return dark;
}

/** How dark the view is: 0 clear, 1 black. Only remembered outside a browser. */
export function setScreenFade(level: number): void {
  dark = Math.min(1, Math.max(0, level));
  if (typeof document === 'undefined') return;
  if (!veil) {
    if (level <= 0) return;
    veil = document.createElement('div');
    veil.id = 'ho-fade';
    veil.style.cssText = 'position: fixed; inset: 0; background: #000; pointer-events: none; z-index: 45; opacity: 0;';
    document.body.appendChild(veil);
  }
  veil.style.opacity = String(Math.min(1, Math.max(0, level)));
  veil.style.display = level > 0 ? 'block' : 'none';
}
