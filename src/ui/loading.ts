/**
 * The loading screen. Its markup and styles are in index.html, so it is up from the first moment, before any of the
 * game's code has arrived (on the dev server that alone can take a minute); this drives it: the bar, the line over it,
 * the percentage, and the fade into the title screen.
 *
 * How far along the bar is comes from LoadProgress: start-up in main.ts goes through the stages below, each its own
 * stretch of the bar. Inside a stage the bar follows what main.ts reports (the shader batches, the files the loaders
 * have finished) and otherwise creeps on towards the stage's end, slower and slower, so it never sits still and never
 * runs ahead of the work. It only ever moves forward.
 */

export type StageKey = 'page' | 'ground' | 'town' | 'hills' | 'life' | 'lights' | 'people';

export interface Stage {
  key: StageKey;
  /** The line over the bar while it runs. */
  label: string;
  /** Where on the bar (0–1) the stage ends; it starts where the one before it ends. */
  to: number;
  /** About how long it takes on the HD 520 laptop (s): how fast the bar creeps through it with nothing reported. */
  expect: number;
}

/** Start-up, in order (main.ts). The shares are rough times on the HD 520 laptop against the dev server. */
export const STAGES: readonly Stage[] = [
  { key: 'page', label: 'Loading the game', to: 0.1, expect: 20 }, // index.html's own creep, till the code arrives
  { key: 'ground', label: 'Laying the land round Ho', to: 0.14, expect: 2 },
  { key: 'town', label: 'Building the campus and the town', to: 0.42, expect: 8 },
  { key: 'hills', label: 'Setting the town on its hills', to: 0.5, expect: 3 },
  { key: 'life', label: 'Bringing the town to life', to: 0.6, expect: 4 },
  { key: 'lights', label: 'Lighting Ho', to: 0.88, expect: 8 },
  { key: 'people', label: 'Dressing your character', to: 1, expect: 10 },
];

/** How much of a stage the bar creeps through with nothing reported. */
export const CREEP = 0.9;
/** The highest the bar goes before the screen is dismissed. */
export const ALMOST = 0.99;
/** After this long (s) in the last stage the line says what it is still waiting for. */
export const SLOW_PEOPLE = 8;

/** The bar's position, from the stages main.ts goes through. Times are in ms (performance.now()). */
export class LoadProgress {
  private readonly stages: readonly Stage[];
  private index = 0;
  private since: number;
  private within = 0;
  private shown: number;

  constructor(now: number, start = 0, stages: readonly Stage[] = STAGES) {
    this.stages = stages;
    this.since = now;
    this.shown = clamp01(start);
  }

  get stage(): Stage {
    return this.stages[this.index];
  }

  /** Seconds since the current stage began. */
  elapsed(now: number): number {
    return Math.max(0, now - this.since) / 1000;
  }

  /** Moves on to a stage. Never back to an earlier one, and entering the current one again changes nothing. */
  enter(key: StageKey, now: number): void {
    const i = this.stages.findIndex((s) => s.key === key);
    if (i <= this.index) return;
    this.index = i;
    this.since = now;
    this.within = 0;
  }

  /** How far through the current stage the work is (0–1), when main.ts knows. */
  set(fraction: number): void {
    if (Number.isFinite(fraction)) this.within = Math.max(this.within, clamp01(fraction));
  }

  /** Where the bar stands now: never back, never past ALMOST till finished. */
  value(now: number): number {
    const s = this.stage;
    const from = this.index > 0 ? this.stages[this.index - 1].to : 0;
    const creep = CREEP * (1 - Math.exp(-this.elapsed(now) / Math.max(0.1, s.expect)));
    const at = from + (s.to - from) * Math.max(this.within, creep);
    this.shown = Math.max(this.shown, Math.min(ALMOST, at));
    return this.shown;
  }

  finish(): number {
    this.shown = 1;
    return 1;
  }
}

/** "37%": rounded down, so it says 100% only once everything is in. */
export function percent(ratio: number): string {
  return `${Math.floor(clamp01(ratio) * 100 + 1e-9)}%`;
}

/** "Dressing your character · 143 of 210 files": the files only once some are known, and only in the last stage. */
export function statusLine(stage: Stage, files: { loaded: number; total: number }, elapsed: number): string {
  if (stage.key !== 'people') return stage.label;
  const label = elapsed > SLOW_PEOPLE ? 'Still loading your character' : stage.label;
  return files.total > 0 ? `${label} · ${Math.min(files.loaded, files.total)} of ${files.total} files` : label;
}

export interface LoadingScreen {
  /** Moves the bar on to a stage of start-up; `fraction` is how far through it the work is, when known. */
  stage(key: StageKey, fraction?: number): void;
  /** The files the loaders have finished, of those asked for so far (three.js's DefaultLoadingManager). */
  files(loaded: number, total: number): void;
  /** Puts the bar where it stands now and lets the browser draw it before the next long step of start-up. */
  paint(): Promise<void>;
  /** Fills the bar, fades the screen out and removes it. */
  dismiss(): void;
  readonly done: boolean;
}

export function createLoadingScreen(): LoadingScreen {
  if (typeof document === 'undefined') {
    return { stage() {}, files() {}, paint: () => Promise.resolve(), dismiss() {}, done: true };
  }
  const overlay = document.getElementById('ho-loading') ?? buildOverlay();
  const fill = overlay.querySelector<HTMLElement>('.ho-ld-fill');
  const bar = overlay.querySelector<HTMLElement>('.ho-ld-bar');
  const status = overlay.querySelector<HTMLElement>('.ho-ld-status');
  const pct = overlay.querySelector<HTMLElement>('.ho-ld-pct');

  // Take over from the page's own creep where it has got to.
  let early = 0;
  if (fill) {
    const t = getComputedStyle(fill).transform;
    if (t && t !== 'none' && typeof DOMMatrix !== 'undefined') early = new DOMMatrix(t).a;
  }
  const progress = new LoadProgress(performance.now(), early);
  progress.enter('ground', performance.now());
  const files = { loaded: 0, total: 0 };
  let done = false;
  let shownText = '';
  let shownPct = '';

  function draw(ratio: number, text: string): void {
    if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    const p = percent(ratio);
    if (p !== shownPct) {
      shownPct = p;
      if (pct) pct.textContent = p;
      bar?.setAttribute('aria-valuenow', String(parseInt(p, 10)));
    }
    if (text !== shownText) {
      shownText = text;
      if (status) status.textContent = text;
    }
  }
  function update(): void {
    if (done) return;
    const now = performance.now();
    draw(progress.value(now), statusLine(progress.stage, files, progress.elapsed(now)));
  }
  if (fill) fill.style.transform = `scaleX(${early.toFixed(4)})`;
  overlay.classList.add('js'); // the page's creep stops; the bar is ours from here
  update();
  const timer = setInterval(update, 200);

  return {
    get done() {
      return done;
    },
    stage(key, fraction) {
      if (done) return;
      progress.enter(key, performance.now());
      if (fraction !== undefined) progress.set(fraction);
      update();
    },
    files(loaded, total) {
      files.loaded = loaded;
      files.total = total;
      if (done || progress.stage.key !== 'people' || total <= 0) return;
      progress.set(loaded / total);
    },
    paint() {
      update();
      return nextPaint();
    },
    dismiss() {
      if (done) return;
      done = true;
      clearInterval(timer);
      draw(progress.finish(), 'Ready');
      overlay.style.pointerEvents = 'none';
      setTimeout(() => {
        overlay.classList.add('leaving');
        setTimeout(() => overlay.remove(), 650);
      }, 220);
    },
  };
}

/**
 * Resolves once the browser has drawn a frame, so the bar shows where it stands before the next long step. A tab out
 * of sight gets no frames: then a short timer goes on instead, rather than holding start-up till it is looked at.
 */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      setTimeout(resolve, 0);
    };
    requestAnimationFrame(go);
    setTimeout(go, 60);
  });
}

/** Only if index.html has lost its own copy: the same parts, so the page's styles still find them. */
function buildOverlay(): HTMLElement {
  const overlay = document.createElement('div');
  overlay.id = 'ho-loading';
  overlay.innerHTML =
    '<div class="ho-ld-shade"></div><div class="ho-ld-main"><h1>Ho <span>we dey</span></h1>' +
    '<div class="ho-ld-row" role="status"><span class="ho-ld-status"></span><span class="ho-ld-pct">0%</span></div>' +
    '<div class="ho-ld-bar" role="progressbar" aria-label="Loading Ho we dey" aria-valuemin="0" aria-valuemax="100">' +
    '<div class="ho-ld-fill"></div></div></div>';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b111b;color:#fff;font-family:system-ui,sans-serif';
  document.body.appendChild(overlay);
  return overlay;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
