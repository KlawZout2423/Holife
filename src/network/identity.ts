/**
 * Player identity & avatar selection for Ho Life.
 * Persists locally via localStorage without blocking startup or delaying development.
 */
import { cleanLook, cleanName, MAX_NAME } from './protocol.ts';

export interface AvatarOption {
  id: string;
  name: string;
  url: string;
  description: string;
  stride?: { Walk: number; Run: number; Sprint: number };
  female?: boolean;
}

/** Metres per cycle of the women's clips (crowdView.ts WOMEN). */
const WOMEN = { Walk: 1.457, Run: 2.12, Sprint: 3.765 };

export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  { id: 'casual', name: 'Student (Casual)', url: 'models/male_adult_12.glb', description: 'Denim jacket & jeans' },
  { id: 'hoodie', name: 'Student (Hoodie)', url: 'models/male_adult_18.glb', description: 'Grey hoodie & jeans' },
  { id: 'business', name: 'Businesswoman', url: 'models/business_female_01.glb', description: 'Tailored skirt suit', stride: WOMEN, female: true },
  { id: 'sports', name: 'Athlete', url: 'models/sports_male_03.glb', description: 'Football kit' },
  { id: 'builder', name: 'Engineer', url: 'models/construction_male_03.glb', description: 'Overalls & hard hat' },
  { id: 'worker', name: 'Vendor', url: 'models/wood_male_01.glb', description: 'Denim shirt & cap' },
  { id: 'rector', name: 'Rector', url: 'models/rector_01.glb', description: 'Blue T-shirt & jeans' },
  // 2026-11-23: the student crowd (crowdView.ts), offered first in the character creator (onboarding.ts). Added at
  // the end, as the index is what's saved and sent to the other players.
  { id: 'bomber', name: 'Student (Bomber)', url: 'models/male_adult_04.glb', description: 'Bomber jacket & trainers' },
  { id: 'track', name: 'Student (Track top)', url: 'models/male_adult_17.glb', description: 'Track jacket & jeans' },
  { id: 'tee', name: 'Student (Tee & jeans)', url: 'models/female_adult_08.glb', description: 'T-shirt & jeans', stride: WOMEN, female: true },
  { id: 'zip', name: 'Student (Zip hoodie)', url: 'models/female_adult_12.glb', description: 'Zip hoodie & shorts', stride: WOMEN, female: true },
  { id: 'curls', name: 'Student (Curls)', url: 'models/female_party_02.glb', description: 'Curly hair, top & shorts', stride: WOMEN, female: true },
  // 2026-11-25: the 'fly' student, built in Blender (HoLife-rocketbox-spike/tools/fly_*.py: an MPFB body, his own
  // clothes, twists and jewellery, Rocketbox and CMU mocap). He jumps, climbs, waves, talks, shakes hands and dances.
  // Strides from fly_c_anims.py's report (the cool walk's swagger is long).
  { id: 'fly', name: 'Student (Fly)', url: 'models/fly_male_01.glb', description: 'Kente-band tee, cargo joggers & high-tops', stride: { Walk: 1.563, Run: 2.487, Sprint: 4.126 } },
];

export interface PlayerProfile {
  name: string;
  avatarIndex: number;
  /** Skin tone and clothes chosen in the character creator (outfits.ts encodeLook), if any. */
  look?: string;
}

const STORAGE_NAME = 'holife_player_name';
const STORAGE_AVATAR = 'holife_player_avatar';
export const STORAGE_LOOK = 'holife.look.v1';

/** A whole avatar index in range, or null. */
function avatarIndexFrom(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < AVATAR_OPTIONS.length ? n : null;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private window, site data off)
  }
}

/**
 * Returns current player profile immediately without any blocking modals.
 * Prefers URL params (?name=...&avatar=0..6), then localStorage, then a new guest name kept for next time.
 */
export function getProfile(): PlayerProfile {
  let name = `Guest ${1000 + Math.floor(Math.random() * 9000)}`;
  let avatarIndex = 0;

  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    // ?name= and ?avatar= are for this visit only (handy for a second test window), so they aren't saved.
    const urlName = cleanName(params.get('name'));
    const urlAvatar = avatarIndexFrom(params.get('avatar'));
    const storedName = cleanName(readStorage(STORAGE_NAME));
    const storedAvatar = avatarIndexFrom(readStorage(STORAGE_AVATAR));
    if (!storedName) saveProfile({ name, avatarIndex: storedAvatar ?? 0 });
    name = urlName ?? storedName ?? name;
    avatarIndex = urlAvatar ?? storedAvatar ?? 0;
    const look = cleanLook(readStorage(STORAGE_LOOK));
    if (look) return { name, avatarIndex, look };
  }

  return { name, avatarIndex };
}

export function saveProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_NAME, profile.name);
    localStorage.setItem(STORAGE_AVATAR, String(profile.avatarIndex));
    if (profile.look) localStorage.setItem(STORAGE_LOOK, profile.look);
  } catch {}
}

export interface ProfileUI {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  setOnlineStatus: (status: string, color?: string) => void;
  /** Takes a profile chosen elsewhere (the character creator, onboardingGame.ts): saved, and on the badge. */
  set: (profile: PlayerProfile) => void;
}

/**
 * Creates the non-intrusive in-game profile customizer UI.
 * Accessible anytime via the badge or by pressing 'N'. Never blocks startup.
 */
export function setupProfileUI(onUpdate: (profile: PlayerProfile, changedAvatar: boolean) => void): ProfileUI {
  if (typeof document === 'undefined') {
    return { open: () => {}, close: () => {}, isOpen: () => false, setOnlineStatus: () => {}, set: () => {} };
  }

  let profile = getProfile();
  /** The choices in the open customiser; only Save copies them into `profile`. */
  let draft: PlayerProfile = { ...profile };
  let modalOpen = false;
  let onlineLabel = '';
  let onlineColor = '#4ade80';

  // 1. Discreet top-right profile badge
  const badge = document.createElement('div');
  badge.id = 'profile-badge';
  badge.style.cssText = `
    position: fixed; top: 8px; right: 8px; z-index: 100;
    font: 12px/1.4 system-ui, -apple-system, sans-serif; color: #fff;
    background: rgba(0, 0, 0, 0.65); padding: 6px 12px; border-radius: 6px;
    cursor: pointer; display: flex; align-items: center; gap: 8px;
    user-select: none; border: 1px solid rgba(255, 255, 255, 0.15);
    backdrop-filter: blur(4px); transition: background 0.2s;
    max-width: calc(100vw - 172px); box-sizing: border-box; /* never over the minimap (top-left, up to 148 px) */
  `;
  badge.title = 'Click or press [N] to edit character & name';
  // Phones: just the name and who's online (no avatar name, no [N] key), and the customiser scrolls if the
  // screen is short (landscape).
  const style = document.createElement('style');
  style.textContent = `
    #profile-badge .pb-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    @media (pointer: coarse) { #profile-badge .pb-avatar, #profile-badge kbd { display: none; } }
    #profile-modal > div { max-height: calc(100vh - 24px); overflow-y: auto; box-sizing: border-box; }
  `;
  document.head.appendChild(style);

  function updateBadge() {
    const avatar = AVATAR_OPTIONS[profile.avatarIndex] ?? AVATAR_OPTIONS[0];
    const onlineHtml = onlineLabel
      ? ` <span style="font-size:11px; color:${onlineColor}; margin-left:6px; font-weight:600;">${escapeHtml(onlineLabel)}</span>`
      : '';
    badge.innerHTML = `
      <span class="pb-line">👤 <strong>${escapeHtml(profile.name)}</strong> <small class="pb-avatar" style="color:#aaa">(${escapeHtml(avatar.name)})</small>${onlineHtml}</span>
      <kbd style="font-size:10px; margin:0; padding:1px 4px; box-shadow:none; background:#444; color:#eee;">N</kbd>
    `;
  }
  updateBadge();
  document.body.appendChild(badge);

  // 2. Customizer Modal Overlay
  const overlay = document.createElement('div');
  overlay.id = 'profile-modal';
  overlay.style.cssText = `
    position: fixed; inset: 0; background: rgba(0,0,0,0.65);
    display: none; align-items: center; justify-content: center; z-index: 200;
    font-family: system-ui, -apple-system, sans-serif;
  `;

  const box = document.createElement('div');
  box.style.cssText = `
    background: #1a1c20; color: #eee; width: 440px; max-width: 90vw;
    border-radius: 12px; padding: 22px; box-shadow: 0 12px 36px rgba(0,0,0,0.6);
    border: 1px solid rgba(255,255,255,0.12);
  `;
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  function renderModal() {
    let html = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
        <h3 style="margin:0; font-size:18px;">Customize Character</h3>
        <button id="profile-close-x" style="background:none; border:none; color:#aaa; font-size:20px; cursor:pointer;">&times;</button>
      </div>
      <div style="margin-bottom:16px;">
        <label style="display:block; font-size:12px; font-weight:600; color:#aaa; margin-bottom:6px;">PLAYER NAME</label>
        <input id="profile-name-input" type="text" maxlength="${MAX_NAME}" value="${escapeHtml(draft.name)}"
          style="width:100%; box-sizing:border-box; padding:8px 10px; background:#282b30; border:1px solid #444; border-radius:6px; color:#fff; font-size:14px; outline:none;" />
      </div>
      <div style="margin-bottom:18px;">
        <label style="display:block; font-size:12px; font-weight:600; color:#aaa; margin-bottom:8px;">CHOOSE AVATAR</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
    `;

    AVATAR_OPTIONS.forEach((opt, idx) => {
      const selected = idx === draft.avatarIndex;
      html += `
        <div class="avatar-card" data-idx="${idx}" style="
          padding: 10px; border-radius: 8px; cursor: pointer; user-select: none;
          background: ${selected ? '#2b4260' : '#23262b'};
          border: 1px solid ${selected ? '#5c9ce6' : '#333'};
          transition: border-color 0.15s, background 0.15s;
        ">
          <div style="font-weight:600; font-size:13px; color:${selected ? '#fff' : '#ccc'}">${escapeHtml(opt.name)}</div>
          <div style="font-size:11px; color:#888; margin-top:2px;">${escapeHtml(opt.description)}</div>
        </div>
      `;
    });

    html += `
        </div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button id="profile-cancel" style="padding:8px 14px; background:#333; border:none; border-radius:6px; color:#ccc; cursor:pointer; font-size:13px;">Cancel</button>
        <button id="profile-save" style="padding:8px 18px; background:#2f6fb3; border:none; border-radius:6px; color:#fff; font-weight:600; cursor:pointer; font-size:13px;">Save</button>
      </div>
    `;
    box.innerHTML = html;

    // Attach listeners
    box.querySelector('#profile-close-x')?.addEventListener('click', close);
    box.querySelector('#profile-cancel')?.addEventListener('click', close);

    const input = box.querySelector('#profile-name-input') as HTMLInputElement;
    input?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') close();
    });

    box.querySelectorAll('.avatar-card').forEach((card) => {
      card.addEventListener('click', () => {
        draft.name = (box.querySelector('#profile-name-input') as HTMLInputElement | null)?.value ?? draft.name; // keep what was typed
        draft.avatarIndex = Number(card.getAttribute('data-idx'));
        renderModal();
      });
    });

    box.querySelector('#profile-save')?.addEventListener('click', save);
  }

  function save() {
    const input = box.querySelector('#profile-name-input') as HTMLInputElement;
    const changedAvatar = draft.avatarIndex !== profile.avatarIndex;
    profile = { ...profile, name: cleanName(input?.value) ?? profile.name, avatarIndex: draft.avatarIndex };
    saveProfile(profile);
    updateBadge();
    close();
    onUpdate({ ...profile }, changedAvatar);
  }

  function open() {
    modalOpen = true;
    draft = { ...profile };
    overlay.style.display = 'flex';
    renderModal();
    const input = box.querySelector('#profile-name-input') as HTMLInputElement;
    setTimeout(() => input?.focus(), 50);
  }

  function close() {
    modalOpen = false;
    overlay.style.display = 'none';
  }

  badge.addEventListener('click', open);

  // Global key listener for 'N' and 'Escape'
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && !e.ctrlKey && !e.metaKey && !e.altKey && !modalOpen && !isTyping()) {
      open();
      e.preventDefault();
    } else if (e.key === 'Escape' && modalOpen) {
      close();
      e.preventDefault();
    }
  });

  return {
    open,
    close,
    isOpen: () => modalOpen,
    setOnlineStatus(status: string, color = '#4ade80') {
      if (status === onlineLabel && color === onlineColor) return; // called every frame: only touch the page on a change
      onlineLabel = status;
      onlineColor = color;
      updateBadge();
    },
    set(p: PlayerProfile) {
      profile = { ...p };
      saveProfile(profile);
      updateBadge();
    },
  };
}

/** A text field has the keyboard (chat, the name box): game shortcuts stay off. */
export function isTyping(): boolean {
  const tag = (typeof document !== 'undefined' ? document.activeElement?.tagName : undefined) ?? '';
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
