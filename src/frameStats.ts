// FPS counter maths. Feed it the REAL time between frames (not the game's capped step),
// so a pause where the browser stops drawing shows up instead of hiding.

export interface FrameReading {
  /** Frames per second over the last window (about one second). */
  fps: number;
  avgMs: number;
  worstMs: number;
  /** Frames in this window that took longer than 100 ms. */
  stalls: number;
  /** Lowest FPS among the last ten readings. */
  low10: number;
  /** True if the tab was hidden at some point during this window. */
  hidden: boolean;
}

const WINDOW_SECONDS = 1;
const STALL_SECONDS = 0.1;
const EPSILON = 1e-6; // so 48 frames of 1/48 s count as a full second despite float rounding

export class FrameStats {
  private frames = 0;
  private elapsed = 0;
  private worst = 0;
  private stalls = 0;
  private hidden = false;
  private readonly history: number[] = [];

  /** Call when the page becomes hidden; the next reading will say so. */
  markHidden(): void {
    this.hidden = true;
  }

  /** Adds one frame. Returns a reading once a full window has passed, otherwise null. */
  push(seconds: number): FrameReading | null {
    this.frames++;
    this.elapsed += seconds;
    if (seconds > this.worst) this.worst = seconds;
    if (seconds > STALL_SECONDS) this.stalls++;
    if (this.elapsed < WINDOW_SECONDS - EPSILON) return null;

    const fps = this.frames / this.elapsed;
    this.history.push(fps);
    if (this.history.length > 10) this.history.shift();
    const reading: FrameReading = {
      fps,
      avgMs: (this.elapsed * 1000) / this.frames,
      worstMs: this.worst * 1000,
      stalls: this.stalls,
      low10: Math.min(...this.history),
      hidden: this.hidden,
    };
    this.frames = 0;
    this.elapsed = 0;
    this.worst = 0;
    this.stalls = 0;
    this.hidden = false;
    return reading;
  }
}
