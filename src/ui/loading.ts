/**
 * Loading screen for Ho Life.
 * Shows a fullscreen overlay with a progress bar and status text while
 * the scene and character models are loading. Fades out once ready.
 */

export interface LoadingScreen {
  /** Update the status text shown below the bar. */
  setStatus(text: string): void;
  /** Set progress 0–1. Bar fills to this fraction. */
  setProgress(ratio: number): void;
  /** Fade the loading screen out and remove it. */
  dismiss(): void;
}

export function createLoadingScreen(): LoadingScreen {
  if (typeof document === 'undefined') {
    return { setStatus: () => {}, setProgress: () => {}, dismiss: () => {} };
  }

  const overlay = document.createElement('div');
  overlay.id = 'ho-loading';
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 9999;
    background: #0a0e14;
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    font-family: system-ui, -apple-system, sans-serif;
    color: #fff;
    transition: opacity 0.25s ease;
  `;

  const logo = document.createElement('div');
  logo.style.cssText = `
    font-size: clamp(28px, 6vw, 48px);
    font-weight: 800;
    letter-spacing: -1px;
    margin-bottom: 10px;
    color: #fff;
  `;
  logo.textContent = 'Ho Life';

  const sub = document.createElement('div');
  sub.style.cssText = `
    font-size: clamp(12px, 2.5vw, 16px);
    color: rgba(255,255,255,0.45);
    margin-bottom: 40px;
    letter-spacing: 2px;
    text-transform: uppercase;
  `;
  sub.textContent = 'Ho Technical University · Campus';

  const barWrap = document.createElement('div');
  barWrap.style.cssText = `
    width: min(320px, 72vw); height: 4px;
    background: rgba(255,255,255,0.12); border-radius: 2px; overflow: hidden;
    margin-bottom: 16px;
  `;
  const bar = document.createElement('div');
  bar.style.cssText = `
    height: 100%; width: 0%; background: #2f6fb3;
    border-radius: 2px; transition: width 0.3s ease;
  `;
  barWrap.appendChild(bar);

  const status = document.createElement('div');
  status.style.cssText = `
    font-size: clamp(11px, 2vw, 13px);
    color: rgba(255,255,255,0.4);
    letter-spacing: 0.5px;
  `;
  status.textContent = 'Loading…';

  overlay.append(logo, sub, barWrap, status);
  document.body.appendChild(overlay);

  return {
    setStatus(text) { status.textContent = text; },
    setProgress(ratio) { bar.style.width = `${Math.round(clamp01(ratio) * 100)}%`; },
    dismiss() {
      if (!overlay.isConnected || overlay.dataset.leaving) return; // already gone (e.g. a later avatar change)
      overlay.dataset.leaving = '1';
      overlay.style.pointerEvents = 'none';
      bar.style.width = '100%';
      status.textContent = 'Ready';
      setTimeout(() => {
        overlay.style.opacity = '0';
        setTimeout(() => overlay.remove(), 250);
      }, 120);
    },
  };
}

function clamp01(v: number) { return Math.max(0, Math.min(1, v)); }
