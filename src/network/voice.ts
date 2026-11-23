/**
 * Proximity voice: talk to the people standing near you. Every pair of players who have both joined voice and are
 * within VOICE_RANGE of each other gets a direct WebRTC audio link (peer to peer: no media server to pay for; the
 * game server only relays the few signalling messages that set a link up). Each voice comes out of a PannerNode at
 * the speaker's head, so it is louder the closer they are and comes from where they stand, and fades to nothing at
 * HEARING metres.
 *
 * Talking is hold-to-talk (V, or holding the mic button) or an open mic (tap the mic button on a phone). Without a
 * microphone (refused, none fitted, or a plain-http page, where browsers don't offer one) you still hear everybody.
 */

import type { RtcSignal } from './socialProtocol.ts';

/** Links open to voice users nearer than this (metres)... */
export const VOICE_RANGE = 30;
/** ...and close once they are further than this, so walking along the edge doesn't open and close one each step. */
export const VOICE_DROP = 40;
/** Most links at once: a link is one audio stream each way, which a phone on a hotspot can only carry so many of. */
export const MAX_LINKS = 8;
/** A voice fades linearly from full at 2 m to silence here. */
export const HEARING = 32;

/** Somebody else in the world, as voice sees them. */
export interface VoicePeer {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Has joined voice. */
  voice: boolean;
}

/**
 * The voice links to open and to close: the MAX_LINKS nearest voice users, taking new ones within VOICE_RANGE and
 * keeping linked ones out to VOICE_DROP. Anyone in `linked` who isn't in `peers` any more (left) is closed.
 */
export function planLinks(
  me: { x: number; z: number },
  peers: readonly VoicePeer[],
  linked: ReadonlySet<string>,
): { open: string[]; close: string[] } {
  const near: { id: string; d: number }[] = [];
  for (const p of peers) {
    if (!p.voice) continue;
    const d = Math.hypot(p.x - me.x, p.z - me.z);
    if (d <= (linked.has(p.id) ? VOICE_DROP : VOICE_RANGE)) near.push({ id: p.id, d });
  }
  near.sort((a, b) => a.d - b.d);
  const want = new Set(near.slice(0, MAX_LINKS).map((n) => n.id));
  return {
    open: [...want].filter((id) => !linked.has(id)),
    close: [...linked].filter((id) => !want.has(id)),
  };
}

/** Of two players, the one who sends the offer; the other answers. Exactly one of each pair, so they never both call. */
export const isCaller = (myId: string, otherId: string): boolean => myId < otherId;

/** What went wrong with the microphone, in words for the player. */
export function describeMicError(err: unknown, secure: boolean): string {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (!secure) return 'Microphones only work on a secure (https) page. You can still hear people.';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone blocked. Allow it from the address bar to talk; you can still hear people.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. You can still hear people.';
  if (name === 'NotReadableError') return 'The microphone is busy in another app. You can still hear people.';
  return 'Microphone unavailable. You can still hear people.';
}

export type VoiceState = 'off' | 'starting' | 'on';

export interface VoiceChatOptions {
  /** Sends a signal to another player through the game server. */
  signal(to: string, data: RtcSignal): void;
  /** Tells the server (and through it everyone) whether we're in voice. */
  announce(on: boolean): void;
  iceServers?: RTCIceServer[];
}

/** Public STUN only (no paid TURN relay): enough for players on one network and for most home routers. */
const DEFAULT_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
/** After a link fails, is refused or is closed for distance, wait this long before calling that player again. */
const RETRY_MS = 10_000;
/** A link that hasn't connected by now never will (blocked by a firewall): give up and retry later. */
const CONNECT_TIMEOUT_MS = 15_000;
/** Loudness (RMS of the waveform) above which somebody counts as speaking, and how long that lasts after. */
const SPEAKING_RMS = 0.015;
const SPEAKING_HOLD_MS = 350;
/** A voice comes from about mouth height. */
const MOUTH = 1.6;

interface Link {
  readonly pc: RTCPeerConnection;
  /** Candidates that arrived before the other side's description, added once it is set. */
  pending: RTCIceCandidateInit[];
  readonly gain: GainNode;
  readonly panner: PannerNode;
  source: MediaStreamAudioSourceNode | null;
  analyser: AnalyserNode | null;
  /** Keeps the stream flowing: Chrome plays a remote WebRTC stream into Web Audio only while a media element has it. */
  el: HTMLAudioElement | null;
  connected: boolean;
  readonly since: number;
  speakingUntil: number;
}

export class VoiceChat {
  state: VoiceState = 'off';
  /** In voice without a microphone: why, for the player. */
  micProblem: string | null = null;
  /** Talking all the time, not only while the talk key or button is held. */
  openMic = false;

  private readonly options: VoiceChatOptions;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private mic: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micMeter: AnalyserNode | null = null;
  private held = false;
  private selfSpeakingUntil = 0;
  private myId: string | null = null;
  private readonly links = new Map<string, Link>();
  private readonly retryAt = new Map<string, number>();
  private readonly muted = new Set<string>();
  private readonly peers = new Map<string, VoicePeer>();
  private readonly wave = new Float32Array(512);

  constructor(options: VoiceChatOptions) {
    this.options = options;
  }

  /** Whether this browser can do voice at all. */
  static get supported(): boolean {
    return typeof RTCPeerConnection !== 'undefined' && typeof AudioContext !== 'undefined';
  }

  /**
   * Joins voice: asks for the microphone (listening only if that's refused) and starts linking to people nearby.
   * Call it from a click or key press: browsers only let a page start audio from one.
   */
  async join(): Promise<void> {
    if (this.state !== 'off' || !VoiceChat.supported) return;
    this.state = 'starting';
    // Made and resumed before the first await, while we're still inside the gesture.
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
    }
    void this.ctx.resume().catch(() => {});

    let mic: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no getUserMedia');
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      this.micProblem = null;
    } catch (err) {
      this.micProblem = describeMicError(err, typeof window === 'undefined' || window.isSecureContext);
    }
    if (this.state !== 'starting') {
      // Left (or was disposed) while the permission prompt was up.
      mic?.getTracks().forEach((t) => t.stop());
      return;
    }
    this.mic = mic;
    if (mic && this.ctx) {
      this.micSource = this.ctx.createMediaStreamSource(mic);
      this.micMeter = this.ctx.createAnalyser();
      this.micMeter.fftSize = this.wave.length;
      this.micSource.connect(this.micMeter);
      // Links made before the microphone arrived send it from now on (no renegotiation: their senders are open).
      for (const link of this.links.values()) this.sendMicOn(link);
    }
    this.state = 'on';
    this.updateTransmit();
    if (this.myId) this.options.announce(true);
  }

  /** Leaves voice: closes every link and lets the microphone go (its light goes out). */
  leave(): void {
    if (this.state === 'off') return;
    const wasOn = this.state === 'on';
    this.state = 'off';
    for (const id of [...this.links.keys()]) this.closeLink(id, true);
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.micSource?.disconnect();
    this.micSource = null;
    this.micMeter = null;
    this.held = false;
    if (wasOn && this.myId) this.options.announce(false);
  }

  /** The talk key or button went down (true) or up (false). */
  setHeld(down: boolean): void {
    this.held = down;
    this.updateTransmit();
  }

  setOpenMic(on: boolean): void {
    this.openMic = on;
    this.updateTransmit();
  }

  /** Whether our microphone is live to the people linked to us. */
  get transmitting(): boolean {
    return this.state === 'on' && this.mic !== null && (this.held || this.openMic);
  }

  get hasMic(): boolean {
    return this.mic !== null;
  }

  /** Links that are carrying audio now. */
  get connectedCount(): number {
    let n = 0;
    for (const l of this.links.values()) if (l.connected) n++;
    return n;
  }

  /** Whether that player's voice is coming through to us now (or they're within reach and in voice). */
  linked(id: string): boolean {
    return this.links.get(id)?.connected ?? false;
  }

  /** Whether we can hear that player speaking right now. */
  speaking(id: string): boolean {
    return (this.links.get(id)?.speakingUntil ?? 0) > performance.now();
  }

  /** Whether our own microphone is picking up speech and sending it. */
  get selfSpeaking(): boolean {
    return this.selfSpeakingUntil > performance.now();
  }

  isMuted(id: string): boolean {
    return this.muted.has(id);
  }

  /** Silences one player for us only (they aren't told). */
  setMuted(id: string, on: boolean): void {
    if (on) this.muted.add(id);
    else this.muted.delete(id);
    const link = this.links.get(id);
    if (link) link.gain.gain.value = on ? 0 : 1;
  }

  /** That player left the game. */
  peerLeft(id: string): void {
    this.closeLink(id, false);
    this.retryAt.delete(id);
    this.peers.delete(id);
  }

  /**
   * Each frame: who's near, where our ears are (the player's head, facing the way the camera looks) and our server id
   * (null while disconnected). Opens and closes links, moves every voice to its speaker, and meters who's talking.
   */
  update(myId: string | null, ears: { x: number; y: number; z: number; fx: number; fz: number }, peers: readonly VoicePeer[]): void {
    if (myId !== this.myId) {
      // A new connection to the server: links were made through the old one, and the server doesn't know we're in.
      for (const id of [...this.links.keys()]) this.closeLink(id, false);
      this.retryAt.clear();
      this.myId = myId;
      if (myId && this.state === 'on') this.options.announce(true);
    }
    this.peers.clear();
    for (const p of peers) this.peers.set(p.id, p);
    if (this.state !== 'on' || !myId || !this.ctx) return;

    const now = performance.now();
    this.placeEars(ears);
    const plan = planLinks(ears, peers, new Set(this.links.keys()));
    for (const id of plan.close) {
      this.closeLink(id, true);
      this.retryAt.set(id, now + RETRY_MS);
    }
    for (const id of plan.open) {
      if (isCaller(myId, id) && (this.retryAt.get(id) ?? 0) <= now) this.call(id);
    }

    for (const [id, link] of this.links) {
      const p = this.peers.get(id);
      if (p) setPosition(link.panner, p.x, p.y + MOUTH, p.z);
      if (link.analyser && this.level(link.analyser) > SPEAKING_RMS) link.speakingUntil = now + SPEAKING_HOLD_MS;
      if (!link.connected && now - link.since > CONNECT_TIMEOUT_MS) {
        this.closeLink(id, true);
        this.retryAt.set(id, now + RETRY_MS);
      }
    }
    if (this.micMeter && this.transmitting && this.level(this.micMeter) > SPEAKING_RMS) this.selfSpeakingUntil = now + SPEAKING_HOLD_MS;
  }

  /** A signal relayed from another player. */
  async handleSignal(from: string, data: RtcSignal): Promise<void> {
    try {
      if ('bye' in data) {
        this.closeLink(from, false);
        this.retryAt.set(from, performance.now() + RETRY_MS);
      } else if ('sdp' in data && data.sdp.type === 'offer') {
        await this.answer(from, data.sdp);
      } else if ('sdp' in data) {
        const link = this.links.get(from);
        if (!link || link.pc.signalingState !== 'have-local-offer') return;
        await link.pc.setRemoteDescription(data.sdp);
        await this.flushCandidates(link);
      } else if ('candidate' in data) {
        const link = this.links.get(from);
        if (!link) return;
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(data.candidate).catch(() => {});
        else link.pending.push(data.candidate);
      }
    } catch (err) {
      console.warn(`[voice] signal from ${from} failed:`, err);
      this.closeLink(from, true);
      this.retryAt.set(from, performance.now() + RETRY_MS);
    }
  }

  dispose(): void {
    this.leave();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  // ---- links ----

  private call(id: string): void {
    const link = this.makeLink(id);
    const track = this.mic?.getAudioTracks()[0];
    // Send-and-receive from the start, so a microphone that arrives (or goes) later needs no new offer.
    if (track && this.mic) link.pc.addTransceiver(track, { direction: 'sendrecv', streams: [this.mic] });
    else link.pc.addTransceiver('audio', { direction: 'sendrecv' });
    void (async () => {
      try {
        await link.pc.setLocalDescription(await link.pc.createOffer());
        if (this.links.get(id) === link) this.options.signal(id, { sdp: { type: 'offer', sdp: link.pc.localDescription!.sdp } });
      } catch (err) {
        console.warn(`[voice] couldn't call ${id}:`, err);
        this.closeLink(id, false);
        this.retryAt.set(id, performance.now() + RETRY_MS);
      }
    })();
  }

  private async answer(from: string, offer: RTCSessionDescriptionInit): Promise<void> {
    const p = this.peers.get(from);
    const tooFar = !p || Math.hypot(p.x - this.lastEars.x, p.z - this.lastEars.z) > VOICE_DROP;
    const full = !this.links.has(from) && this.links.size >= MAX_LINKS;
    if (this.state !== 'on' || !this.myId || tooFar || full) {
      this.options.signal(from, { bye: true });
      return;
    }
    this.closeLink(from, false); // a fresh offer replaces whatever we had with them
    const link = this.makeLink(from);
    await link.pc.setRemoteDescription(offer);
    if (this.links.get(from) !== link) return;
    const t = link.pc.getTransceivers()[0];
    if (t) {
      t.direction = 'sendrecv';
      await t.sender.replaceTrack(this.mic?.getAudioTracks()[0] ?? null);
    }
    await link.pc.setLocalDescription(await link.pc.createAnswer());
    if (this.links.get(from) !== link) return;
    this.options.signal(from, { sdp: { type: 'answer', sdp: link.pc.localDescription!.sdp } });
    await this.flushCandidates(link);
  }

  private async flushCandidates(link: Link): Promise<void> {
    const pending = link.pending;
    link.pending = [];
    for (const c of pending) await link.pc.addIceCandidate(c).catch(() => {});
  }

  private makeLink(id: string): Link {
    const ctx = this.ctx!;
    const pc = new RTCPeerConnection({ iceServers: this.options.iceServers ?? DEFAULT_ICE });
    const gain = ctx.createGain();
    gain.gain.value = this.muted.has(id) ? 0 : 1;
    // HRTF sounds best in headphones but costs more; a phone gets the cheap stereo pan.
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    const panner = new PannerNode(ctx, {
      panningModel: coarse ? 'equalpower' : 'HRTF',
      distanceModel: 'linear',
      refDistance: 2,
      maxDistance: HEARING,
      rolloffFactor: 1,
    });
    gain.connect(panner).connect(this.out!);
    const link: Link = { pc, pending: [], gain, panner, source: null, analyser: null, el: null, connected: false, since: performance.now(), speakingUntil: 0 };
    const current = () => this.links.get(id) === link;

    pc.onicecandidate = (e) => {
      if (!e.candidate || !e.candidate.candidate || !current()) return;
      const { candidate, sdpMid, sdpMLineIndex } = e.candidate;
      this.options.signal(id, { candidate: { candidate, sdpMid, sdpMLineIndex } });
    };
    pc.ontrack = (e) => {
      if (current()) this.hear(link, e.streams[0] ?? new MediaStream([e.track]));
    };
    pc.onconnectionstatechange = () => {
      if (!current()) return;
      if (pc.connectionState === 'connected') link.connected = true;
      else if (pc.connectionState === 'failed') {
        this.closeLink(id, true);
        this.retryAt.set(id, performance.now() + RETRY_MS);
      }
    };
    this.links.set(id, link);
    return link;
  }

  private hear(link: Link, stream: MediaStream): void {
    const ctx = this.ctx!;
    link.source?.disconnect();
    if (!link.el) {
      link.el = new Audio();
      link.el.muted = true; // the sound itself goes through Web Audio, placed in the world
    }
    link.el.srcObject = stream;
    void link.el.play().catch(() => {});
    link.source = ctx.createMediaStreamSource(stream);
    link.analyser = ctx.createAnalyser();
    link.analyser.fftSize = this.wave.length;
    link.source.connect(link.analyser);
    link.source.connect(link.gain);
  }

  private sendMicOn(link: Link): void {
    const sender = link.pc.getTransceivers()[0]?.sender;
    void sender?.replaceTrack(this.mic?.getAudioTracks()[0] ?? null).catch(() => {});
  }

  private closeLink(id: string, sayBye: boolean): void {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    if (sayBye) this.options.signal(id, { bye: true });
    link.pc.onicecandidate = null;
    link.pc.ontrack = null;
    link.pc.onconnectionstatechange = null;
    link.pc.close();
    link.source?.disconnect();
    link.gain.disconnect();
    link.panner.disconnect();
    if (link.el) link.el.srcObject = null;
  }

  // ---- audio ----

  private lastEars = { x: 0, z: 0 };

  private placeEars(e: { x: number; y: number; z: number; fx: number; fz: number }): void {
    this.lastEars = { x: e.x, z: e.z };
    const l = this.ctx!.listener;
    const len = Math.hypot(e.fx, e.fz) || 1;
    const fx = e.fx / len;
    const fz = e.fz / len;
    if (l.positionX) {
      l.positionX.value = e.x;
      l.positionY.value = e.y;
      l.positionZ.value = e.z;
      l.forwardX.value = fx;
      l.forwardY.value = 0;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      // Firefox has only the old setters.
      l.setPosition(e.x, e.y, e.z);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  private updateTransmit(): void {
    const on = this.transmitting;
    for (const t of this.mic?.getAudioTracks() ?? []) t.enabled = on;
  }

  /** Loudness of what's going through an analyser now: the RMS of its last 512 samples. */
  private level(a: AnalyserNode): number {
    a.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (let i = 0; i < this.wave.length; i++) sum += this.wave[i] * this.wave[i];
    return Math.sqrt(sum / this.wave.length);
  }
}

function setPosition(p: PannerNode, x: number, y: number, z: number): void {
  if (p.positionX) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  } else p.setPosition(x, y, z);
}
