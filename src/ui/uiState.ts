/**
 * Lightweight shared UI activity state so notification scheduling and contextual prompts
 * can adapt to what the player is doing (walking, driving, talking, phone, or critical)
 * without polling the DOM or running an extra animation-frame loop.
 */

export type UiActivity = 'walking' | 'driving' | 'talking' | 'phone' | 'critical';

export interface UiFlags {
  driving: boolean;
  talking: boolean;
  phone: boolean;
  critical: boolean;
}

const flags: UiFlags = {
  driving: false,
  talking: false,
  phone: false,
  critical: false,
};

const listeners = new Set<() => void>();

/** Updates one or more activity flags and notifies listeners only if something changed. */
export function setUiActivityState(patch: Partial<UiFlags>): void {
  let changed = false;
  for (const key of ['driving', 'talking', 'phone', 'critical'] as const) {
    const next = patch[key];
    if (next !== undefined && next !== flags[key]) {
      flags[key] = next;
      changed = true;
    }
  }
  if (!changed) return;
  for (const fn of listeners) fn();
}

/** Highest-priority active gameplay/UI state. */
export function getUiActivity(): UiActivity {
  if (flags.critical) return 'critical';
  if (flags.talking) return 'talking';
  if (flags.phone) return 'phone';
  if (flags.driving) return 'driving';
  return 'walking';
}

export function getUiFlags(): Readonly<UiFlags> {
  return { ...flags };
}

export function onUiStateChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Resets all flags and listeners (for unit tests). */
export function resetUiState(): void {
  flags.driving = false;
  flags.talking = false;
  flags.phone = false;
  flags.critical = false;
}
