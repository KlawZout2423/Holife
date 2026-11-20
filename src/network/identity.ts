/**
 * Player identity & avatar selection for Ho Life.
 * Persists locally via localStorage without blocking startup or delaying development.
 */

export interface AvatarOption {
  id: string;
  name: string;
  url: string;
  description: string;
  stride?: { Walk: number; Run: number; Sprint: number };
}

export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  { id: 'casual', name: 'Student (Casual)', url: 'models/male_adult_12.glb', description: 'Red polo & jeans' },
  { id: 'hoodie', name: 'Student (Hoodie)', url: 'models/male_adult_18.glb', description: 'Grey hoodie & jeans' },
  {
    id: 'business',
    name: 'Businesswoman',
    url: 'models/business_female_01.glb',
    description: 'Tailored skirt suit',
    stride: { Walk: 1.457, Run: 2.12, Sprint: 3.765 },
  },
  { id: 'sports', name: 'Athlete', url: 'models/sports_male_03.glb', description: 'Football kit' },
  { id: 'builder', name: 'Engineer', url: 'models/construction_male_03.glb', description: 'Overalls & hard hat' },
  { id: 'worker', name: 'Vendor', url: 'models/wood_male_01.glb', description: 'Denim shirt & cap' },
  { id: 'rector', name: 'Rector', url: 'models/rector_01.glb', description: 'Blue blazer & check shirt' },
];

export interface PlayerProfile {
  name: string;
  avatarIndex: number;
}

const STORAGE_NAME = 'holife_player_name';
const STORAGE_AVATAR = 'holife_player_avatar';

/**
 * Returns current player profile immediately without any blocking modals.
 * Prefers URL params (?name=...&avatar=0..5), then localStorage, then sensible dev defaults.
 */
export function getProfile(): PlayerProfile {
  let name = 'Eugene';
  let avatarIndex = 0;

  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const urlName = params.get('name');
    const urlAvatar = params.get('avatar');

    if (urlName) {
      name = urlName.slice(0, 20);
    } else {
      const stored = localStorage.getItem(STORAGE_NAME);
      if (stored) name = stored;
    }

    if (urlAvatar !== null && !isNaN(Number(urlAvatar))) {
      avatarIndex = Math.max(0, Math.min(AVATAR_OPTIONS.length - 1, Number(urlAvatar)));
    } else {
      const stored = localStorage.getItem(STORAGE_AVATAR);
      if (stored !== null && !isNaN(Number(stored))) {
        avatarIndex = Math.max(0, Math.min(AVATAR_OPTIONS.length - 1, Number(stored)));
      }
    }

    // Persist default so it is consistent
    try {
      localStorage.setItem(STORAGE_NAME, name);
      localStorage.setItem(STORAGE_AVATAR, String(avatarIndex));
    } catch {}
  }

  return { name, avatarIndex };
}

export function saveProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_NAME, profile.name);
    localStorage.setItem(STORAGE_AVATAR, String(profile.avatarIndex));
  } catch {}
}

export interface ProfileUI {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  setOnlineStatus: (status: string, color?: string) => void;
}

/**
 * Creates the non-intrusive in-game profile customizer UI.
 * Accessible anytime via the badge or by pressing 'N'. Never blocks startup.
 */
export function setupProfileUI(onUpdate: (profile: PlayerProfile) => void): ProfileUI {
  if (typeof document === 'undefined') {
    return { open: () => {}, close: () => {}, isOpen: () => false, setOnlineStatus: () => {} };
  }

  let profile = getProfile();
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
  `;
  badge.title = 'Click or press [N] to edit character & name';

  function updateBadge() {
    const avatar = AVATAR_OPTIONS[profile.avatarIndex] ?? AVATAR_OPTIONS[0];
    const onlineHtml = onlineLabel
      ? ` <span style="font-size:11px; color:${onlineColor}; margin-left:6px; font-weight:600;">${escapeHtml(onlineLabel)}</span>`
      : '';
    badge.innerHTML = `
      <span>👤 <strong>${escapeHtml(profile.name)}</strong> <small style="color:#aaa">(${escapeHtml(avatar.name)})</small>${onlineHtml}</span>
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
        <input id="profile-name-input" type="text" maxlength="20" value="${escapeHtml(profile.name)}"
          style="width:100%; box-sizing:border-box; padding:8px 10px; background:#282b30; border:1px solid #444; border-radius:6px; color:#fff; font-size:14px; outline:none;" />
      </div>
      <div style="margin-bottom:18px;">
        <label style="display:block; font-size:12px; font-weight:600; color:#aaa; margin-bottom:8px;">CHOOSE AVATAR</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
    `;

    AVATAR_OPTIONS.forEach((opt, idx) => {
      const selected = idx === profile.avatarIndex;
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
        const idx = Number(card.getAttribute('data-idx'));
        profile.avatarIndex = idx;
        renderModal();
      });
    });

    box.querySelector('#profile-save')?.addEventListener('click', save);
  }

  function save() {
    const input = box.querySelector('#profile-name-input') as HTMLInputElement;
    if (input) {
      const trimmed = input.value.trim();
      if (trimmed) profile.name = trimmed;
    }
    saveProfile(profile);
    updateBadge();
    close();
    onUpdate(profile);
  }

  function open() {
    modalOpen = true;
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
    if (e.key.toLowerCase() === 'n' && !modalOpen && document.activeElement?.tagName !== 'INPUT') {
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
      onlineLabel = status;
      onlineColor = color;
      updateBadge();
    },
  };
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
