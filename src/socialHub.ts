/**
 * Everything between players beyond walking about: emotes and waves, chat lines as speech bubbles, proximity voice,
 * and the people panel. Joins the network (or none, offline), the voice links, the overhead layer and the buttons;
 * main.ts makes one, hands it chat lines, and calls update() each frame.
 */

import * as THREE from 'three';
import { EMOTES, type EmoteId, type SocialClientMessage, type SocialServerMessage } from './network/socialProtocol.ts';
import { VoiceChat, type VoicePeer } from './network/voice.ts';
import { createOverheads, createSocialUI, greetTarget, SELF, type Overheads, type PersonRow, type SocialUI } from './ui/social.ts';

/** What the hub needs from the network client. */
export interface SocialNet {
  readonly myId: string | null;
  readonly connected: boolean;
  readonly remotePlayers: ReadonlyMap<string, { readonly id: string; readonly name: string; readonly voice?: boolean; readonly group: THREE.Object3D }>;
  sendSocial(msg: SocialClientMessage): boolean;
  onSocial: ((msg: SocialServerMessage) => void) | null;
}

/** Where we are and which way we face (characters face (-sin yaw, -cos yaw)). */
export interface Me {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface Peer extends VoicePeer {
  name: string;
}

/** Somebody who waved at us can be waved back at from this far for this long, wherever we face. */
const WAVE_BACK_RANGE = 15;
const WAVE_BACK_MS = 10_000;
/** Ears are at head height. */
const EARS = 1.6;

export class SocialHub {
  private readonly ui: SocialUI;
  private readonly overheads: Overheads;
  private readonly voice: VoiceChat | null;
  private readonly touch: boolean;
  private peers: Peer[] = [];
  private greetId: string | null = null;
  /** The last person who waved at us, until when we can wave back. */
  private waver: { id: string; until: number } | null = null;
  private voiceUiAt = 0;
  private peopleUiAt = 0;
  private readonly look = new THREE.Vector3();
  private readonly me: Me = { x: 0, y: 0, z: 0, yaw: 0 };

  private readonly net: SocialNet | null;
  /** Acts an emote out on a body (main.ts): `who` is SELF for us, else the player's id. */
  private readonly onAct: ((who: string, emote: EmoteId) => void) | null;

  constructor(
    net: SocialNet | null,
    touch: boolean,
    actions: { onInteract?: () => void; onPhone?: () => void; onAct?: (who: string, emote: EmoteId) => void } = {},
  ) {
    this.net = net;
    this.touch = touch;
    this.onAct = actions.onAct ?? null;
    this.voice =
      net && VoiceChat.supported
        ? new VoiceChat({
            signal: (to, data) => void net.sendSocial({ type: 'rtc', to, data }),
            announce: (on) => void net.sendSocial({ type: 'voice', on }),
          })
        : null;
    this.overheads = createOverheads();
    this.ui = createSocialUI({
      touch,
      onEmote: (e) => this.emote(e),
      onGreet: () => this.greet(),
      onWaveAt: (id) => this.waveAt(id),
      onJoinVoice: () => this.joinVoice(),
      onLeaveVoice: () => {
        this.voice?.leave();
        this.ui.toast('Left voice chat.');
      },
      onTalk: (down) => this.talk(down),
      onOpenMic: (on) => this.voice?.setOpenMic(on),
      onMute: (id, muted) => this.voice?.setMuted(id, muted),
      onInteract: actions.onInteract,
      onPhone: actions.onPhone,
    });
    if (net) net.onSocial = (msg) => this.receive(msg);
  }

  /** A chat line arrived (our own included): it shows over the speaker's head too. */
  chat(id: string, text: string): void {
    this.overheads.say(id === this.net?.myId ? SELF : id, text);
  }

  /** Each frame, after the camera has moved. `me` is the local player's feet and facing. */
  update(camera: THREE.Camera, me: Me): void {
    Object.assign(this.me, me);
    const net = this.net;
    const now = performance.now();
    this.peers = [];
    if (net) {
      for (const rp of net.remotePlayers.values()) {
        const p = rp.group.position;
        this.peers.push({ id: rp.id, name: rp.name, x: p.x, y: p.y, z: p.z, voice: !!rp.voice });
      }
    }

    camera.getWorldDirection(this.look);
    this.voice?.update(net?.myId ?? null, { x: me.x, y: me.y + EARS, z: me.z, fx: this.look.x, fz: this.look.z }, this.peers);

    // Who G would wave at: whoever we face, or else whoever just waved at us.
    const facing = greetTarget(me, this.peers);
    const back = !facing ? this.waveBackTarget(now) : null;
    const target = facing ?? back;
    this.greetId = target?.id ?? null;
    this.ui.setGreet(target?.name ?? null, !!target && target.id === this.waver?.id && this.waver.until > now);

    const voice = this.voice;
    this.overheads.update(camera, [
      ...this.peers.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, speaking: !!voice && voice.speaking(p.id) && !voice.isMuted(p.id) })),
      { id: SELF, x: me.x, y: me.y, z: me.z, speaking: voice?.selfSpeaking ?? false },
    ]);

    if (now >= this.voiceUiAt) {
      this.voiceUiAt = now + 100;
      this.ui.setVoice({
        state: voice ? voice.state : 'unsupported',
        online: !!net?.connected,
        transmitting: voice?.transmitting ?? false,
        openMic: voice?.openMic ?? false,
        hasMic: voice?.hasMic ?? false,
        speaking: voice?.selfSpeaking ?? false,
        problem: voice?.micProblem ?? null,
        links: voice?.connectedCount ?? 0,
      });
    }
    if (now >= this.peopleUiAt) {
      this.peopleUiAt = now + 250;
      this.ui.setPeople(this.peers.map((p): PersonRow => ({
        id: p.id,
        name: p.name,
        distance: Math.hypot(p.x - me.x, p.z - me.z),
        voice: p.voice,
        linked: voice?.linked(p.id) ?? false,
        speaking: voice?.speaking(p.id) ?? false,
        muted: voice?.isMuted(p.id) ?? false,
      })));
    }
  }

  dispose(): void {
    this.voice?.dispose();
    this.overheads.destroy();
    this.ui.destroy();
    if (this.net) this.net.onSocial = null;
  }

  /** Shows an emote over our head, acts it out on our body, and sends it to the others (`target`: aimed at them). */
  emote(emote: EmoteId, target?: string): void {
    this.overheads.emote(SELF, emote);
    this.onAct?.(SELF, emote);
    this.net?.sendSocial(target ? { type: 'emote', emote, target } : { type: 'emote', emote });
  }

  // ---- actions ----

  /** G or the prompt: wave at whoever the prompt names, or just wave if nobody's there. */
  private greet(): void {
    if (this.greetId) this.waveAt(this.greetId);
    else this.emote('wave');
  }

  private waveAt(id: string): void {
    const p = this.peers.find((q) => q.id === id);
    if (!p) return;
    this.emote('wave', id);
    if (this.waver?.id === id) this.waver = null;
    this.ui.toast(`You waved at ${p.name} 👋`);
  }

  private joinVoice(): void {
    if (!this.voice) return this.ui.toast('This browser can’t do voice chat.');
    if (!this.net?.connected) return this.ui.toast('Voice needs the multiplayer server: you’re playing offline.');
    if (this.voice.state !== 'off') return;
    const voice = this.voice;
    void voice.join().then(() => {
      if (voice.state !== 'on') return;
      if (!voice.hasMic) this.ui.toast(voice.micProblem ?? 'No microphone: you can still hear people.');
      else this.ui.toast(this.touch ? 'Voice on. Tap 🎙 to talk, tap again to stop.' : 'Voice on. Hold V (or the 🎙 button) to talk.');
    });
  }

  private talk(down: boolean): void {
    if (!this.voice) return;
    // The first V press joins voice; the key then works as hold-to-talk.
    if (down && this.voice.state === 'off') this.joinVoice();
    this.voice.setHeld(down);
  }

  private receive(msg: SocialServerMessage): void {
    if (msg.type === 'rtc') {
      void this.voice?.handleSignal(msg.from, msg.data);
      return;
    }
    this.overheads.emote(msg.id, msg.emote);
    this.onAct?.(msg.id, msg.emote);
    if (msg.target && msg.target === this.net?.myId) {
      const name = this.net.remotePlayers.get(msg.id)?.name ?? 'Somebody';
      const e = EMOTES[msg.emote];
      this.ui.toast(`${name} ${e.past} you ${e.emoji}`);
      this.waver = { id: msg.id, until: performance.now() + WAVE_BACK_MS };
    }
  }

  private waveBackTarget(now: number): Peer | null {
    if (!this.waver || this.waver.until <= now) return null;
    const p = this.peers.find((q) => q.id === this.waver!.id);
    return p && Math.hypot(p.x - this.me.x, p.z - this.me.z) <= WAVE_BACK_RANGE ? p : null;
  }
}
