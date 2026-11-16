// Tracks which keys are held down. Uses key codes so layout does not matter.
const down = new Set<string>();

window.addEventListener('keydown', (e) => {
  down.add(e.code);
  if (e.code.startsWith('Arrow')) e.preventDefault(); // stop page scrolling
});
window.addEventListener('keyup', (e) => down.delete(e.code));
window.addEventListener('blur', () => down.clear()); // release keys when the tab loses focus

// "Virtual" keys let the benchmark (?autowalk) drive the character without a real keyboard.
const virtual = new Set<string>();

export function setVirtualKeys(codes: readonly string[]): void {
  virtual.clear();
  for (const c of codes) virtual.add(c);
}

export const isDown = (...codes: string[]): boolean => codes.some((c) => down.has(c) || virtual.has(c));
