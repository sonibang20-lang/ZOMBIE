/**
 * Web Audio API sound engine combining the user's real rifle recording
 * (sliced cleanly into sample-accurate individual shots + natural outdoor echo tail)
 * with warm, subtle brass shell casing drops on dirt, mechanical rail clicks, and footsteps.
 */

const GUNSHOT_AUDIO_URL = '/assets/aistudio/dennish18-machine-gun-129929_cc7742c9.mp3';
const SHELL_AUDIO_URL =
  '/assets/aistudio/freesound_community-037939_bullet-shells-72619_23f9e3db.mp3';

export type ZombieVocalKind =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'scream'
  | 'chase'
  | 'attack'
  | 'hit'
  | 'death'
  | 'rise';

export interface ZombieVocalOptions {
  dist?: number;
  pan?: number;
  zombieId?: number;
  pitchScale?: number;
  priority?: boolean;
}

type ZombieBufferPoolKey =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'attack'
  | 'hit'
  | 'death'
  | 'rise';

const ZOMBIE_CLIP_URLS: Record<ZombieBufferPoolKey, ReadonlyArray<string>> = {
  patrol: [
    '/audio/zombie/patrol_1.mp3',
    '/audio/zombie/patrol_2.mp3',
    '/audio/zombie/patrol_3.mp3',
  ],
  idle: [
    '/audio/zombie/idle_1.mp3',
    '/audio/zombie/idle_2.mp3',
    '/audio/zombie/idle_3.mp3',
  ],
  alert: [
    '/audio/zombie/alert_1.mp3',
    '/audio/zombie/alert_2.mp3',
    '/audio/zombie/alert_3.mp3',
  ],
  chase: [
    '/audio/zombie/chase_1.mp3',
    '/audio/zombie/chase_2.mp3',
    '/audio/zombie/chase_3.mp3',
  ],
  attack: [
    '/audio/zombie/attack_1.mp3',
    '/audio/zombie/attack_2.mp3',
    '/audio/zombie/attack_3.mp3',
    '/audio/zombie/attack_4.mp3',
  ],
  hit: [
    '/audio/zombie/hit_1.mp3',
    '/audio/zombie/hit_2.mp3',
    '/audio/zombie/hit_3.mp3',
  ],
  death: [
    '/audio/zombie/death_1.mp3',
    '/audio/zombie/death_2.mp3',
    '/audio/zombie/death_3.mp3',
  ],
  rise: ['/audio/zombie/rise_1.mp3'],
};

const HORDE_AMBIENCE_URL = '/audio/zombie/horde_ambience.mp3';

const MAX_ZOMBIE_VOICES = 5;

const ZOMBIE_GLOBAL_COOLDOWNS: Record<ZombieBufferPoolKey, number> = {
  patrol: 1.8,
  idle: 1.9,
  alert: 0.72,
  chase: 1.45,
  attack: 0.24,
  hit: 0.16,
  death: 0.06,
  rise: 0.45,
};

// Verified clean shot transient windows (seconds) inside dennish18-machine-gun-129929_cc7742c9.mp3
const SHOT_SLICES: ReadonlyArray<readonly [number, number]> = [
  [0.023, 0.088],
  [0.107, 0.168],
  [0.193, 0.258],
  [0.278, 0.342],
  [0.366, 0.425],
];

// Natural open-field rolling reverb/echo tail after the final burst round
const ECHO_TAIL_SLICE: readonly [number, number] = [0.415, 1.48];

// Verified crisp single brass shell drop bounces inside freesound_community-037939_bullet-shells-72619_23f9e3db.mp3
const SHELL_PRIMARY_SLICES: ReadonlyArray<readonly [number, number]> = [
  [0.04, 0.18],
  [1.402, 1.545],
  [3.272, 3.36],
  [5.182, 5.275],
  [11.28, 11.365],
  [16.7, 16.8],
  [21.432, 21.52],
  [23.462, 23.56],
];

// Softer secondary rattle/settle bounces from the same real recording
const SHELL_SECONDARY_SLICES: ReadonlyArray<readonly [number, number]> = [
  [0.215, 0.38],
  [0.405, 0.555],
  [17.04, 17.18],
  [1.68, 1.9],
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainActive = false;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Decoded real gunshot sample assets
  private rawGunPromise: Promise<ArrayBuffer | null> | null = null;
  private gunDecoding = false;
  private gunShotBuffers: AudioBuffer[] = [];
  private gunTailBuffer: AudioBuffer | null = null;
  private lastShotIdx = -1;
  private activeTailSource: AudioBufferSourceNode | null = null;
  private activeTailGain: GainNode | null = null;

  // Decoded real brass shell casing bounce assets
  private rawShellPromise: Promise<ArrayBuffer | null> | null = null;
  private shellDecoding = false;
  private shellPrimaryBuffers: AudioBuffer[] = [];
  private shellSecondaryBuffers: AudioBuffer[] = [];
  private lastShellIdx = -1;

  // Decoded real cropped zombie vocal pools & seamless horde ambience
  private rawZombiePromises = new Map<string, Promise<ArrayBuffer | null>>();
  private zombieBuffers: Record<ZombieBufferPoolKey, AudioBuffer[]> = {
    patrol: [],
    idle: [],
    alert: [],
    chase: [],
    attack: [],
    hit: [],
    death: [],
    rise: [],
  };
  private zombieDecoding = false;
  private zombieDecodedOnce = false;
  private lastZombieIdx: Record<ZombieBufferPoolKey, number> = {
    patrol: -1,
    idle: -1,
    alert: -1,
    chase: -1,
    attack: -1,
    hit: -1,
    death: -1,
    rise: -1,
  };
  private lastZombiePlayTime: Record<ZombieBufferPoolKey, number> = {
    patrol: -99,
    idle: -99,
    alert: -99,
    chase: -99,
    attack: -99,
    hit: -99,
    death: -99,
    rise: -99,
  };
  private lastZombieHitById = new Map<number, number>();
  private activeZombieVoices = new Map<
    number,
    { src: AudioBufferSourceNode; gain: GainNode; kind: ZombieBufferPoolKey }
  >();
  private activeZombieVoiceCount = 0;

  private hordeBuffer: AudioBuffer | null = null;
  private hordeSource: AudioBufferSourceNode | null = null;
  private hordeGain: GainNode | null = null;
  private hordeTargetLevel = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      // Pre-fetch compact real MP3 recordings early so zero delay on first action
      this.prefetchGunAudio();
      this.prefetchShellAudio();
      this.prefetchZombieAudio();
    }
  }

  private prefetchGunAudio(): Promise<ArrayBuffer | null> {
    if (!this.rawGunPromise) {
      this.rawGunPromise = fetch(GUNSHOT_AUDIO_URL)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
    return this.rawGunPromise;
  }

  private prefetchShellAudio(): Promise<ArrayBuffer | null> {
    if (!this.rawShellPromise) {
      this.rawShellPromise = fetch(SHELL_AUDIO_URL)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
    return this.rawShellPromise;
  }

  private prefetchUrl(url: string): Promise<ArrayBuffer | null> {
    let p = this.rawZombiePromises.get(url);
    if (!p) {
      p = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      this.rawZombiePromises.set(url, p);
    }
    return p;
  }

  private prefetchZombieAudio() {
    (Object.keys(ZOMBIE_CLIP_URLS) as ZombieBufferPoolKey[]).forEach((key) => {
      for (const url of ZOMBIE_CLIP_URLS[key]) {
        this.prefetchUrl(url);
      }
    });
    this.prefetchUrl(HORDE_AMBIENCE_URL);
  }

  private ensureZombieBuffersDecoded(ctx: AudioContext) {
    if (this.zombieDecodedOnce || this.zombieDecoding) return;
    this.zombieDecoding = true;
    this.prefetchZombieAudio();

    const tasks: Array<Promise<void>> = [];
    // Decode high-priority reaction pools first so alert/attack/hit/death are instant
    const order: ZombieBufferPoolKey[] = [
      'alert',
      'attack',
      'hit',
      'death',
      'chase',
      'patrol',
      'idle',
      'rise',
    ];
    for (const key of order) {
      for (const url of ZOMBIE_CLIP_URLS[key]) {
        const task = this.prefetchUrl(url)
          .then((arr) => (arr ? ctx.decodeAudioData(arr.slice(0)) : null))
          .then((buf) => {
            if (buf) this.zombieBuffers[key].push(buf);
          })
          .catch(() => {
            // Silently ignore individual decode failures
          });
        tasks.push(task);
      }
    }

    const hordeTask = this.prefetchUrl(HORDE_AMBIENCE_URL)
      .then((arr) => (arr ? ctx.decodeAudioData(arr.slice(0)) : null))
      .then((buf) => {
        if (buf) {
          this.hordeBuffer = buf;
          if (this.hordeTargetLevel > 0.005 && !this.muted) {
            this.ensureHordeNode(ctx);
            this.syncHordeGain();
          }
        }
      })
      .catch(() => {
        // Silently ignore ambience decode failure
      });
    tasks.push(hordeTask);

    Promise.allSettled(tasks).finally(() => {
      this.zombieDecoding = false;
      this.zombieDecodedOnce = true;
    });
  }

  private ensureHordeNode(ctx: AudioContext) {
    if (this.hordeSource || !this.hordeBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.hordeBuffer;
    src.loop = true;

    // Gentle lowpass warmth so distant horde sounds eerie & organic without muddying gunshots
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2650;
    lp.Q.value = 0.6;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.hordeSource = src;
    this.hordeGain = gain;
  }

  private syncHordeGain() {
    if (!this.ctx || !this.hordeGain) return;
    const now = this.ctx.currentTime;
    const target =
      !this.muted && this.hordeTargetLevel > 0.005
        ? Math.min(0.22, this.hordeTargetLevel * 0.19)
        : 0.0001;
    try {
      this.hordeGain.gain.cancelScheduledValues(now);
      this.hordeGain.gain.setTargetAtTime(target, now, 0.45);
    } catch {
      // ignore
    }
  }

  /** Smoothly adjusts the distant seamless zombie horde ambience bed (0 = silent, 1 = close horde). */
  public setZombieAmbience(intensity: number) {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (Math.abs(clamped - this.hordeTargetLevel) < 0.015) return;
    this.hordeTargetLevel = clamped;
    if (clamped <= 0.005 || this.muted || !this.ctx || this.ctx.state !== 'running') {
      this.syncHordeGain();
      return;
    }
    this.ensureZombieBuffersDecoded(this.ctx);
    if (this.hordeBuffer && !this.hordeSource) {
      this.ensureHordeNode(this.ctx);
    }
    this.syncHordeGain();
  }

  private buildSliceBuffer(
    ctx: AudioContext,
    src: AudioBuffer,
    startSec: number,
    endSec: number,
    fadeInSec: number,
    fadeOutSec: number,
    normalizePeak?: number
  ): AudioBuffer {
    const sr = src.sampleRate;
    const startFrame = Math.max(0, Math.floor(startSec * sr));
    const endFrame = Math.min(src.length, Math.ceil(endSec * sr));
    const frameCount = Math.max(1, endFrame - startFrame);
    const out = ctx.createBuffer(src.numberOfChannels, frameCount, sr);

    const fadeInFrames = Math.min(frameCount, Math.floor(fadeInSec * sr));
    const fadeOutFrames = Math.min(frameCount, Math.floor(fadeOutSec * sr));

    let peak = 0;
    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      const inData = src.getChannelData(ch);
      const outData = out.getChannelData(ch);
      for (let i = 0; i < frameCount; i++) {
        let env = 1.0;
        if (i < fadeInFrames && fadeInFrames > 0) {
          // Smooth raised-cosine fade in (zero click)
          env *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeInFrames);
        }
        const rem = frameCount - 1 - i;
        if (rem < fadeOutFrames && fadeOutFrames > 0) {
          // Smooth raised-cosine fade out (zero click)
          env *= 0.5 - 0.5 * Math.cos((Math.PI * rem) / fadeOutFrames);
        }
        const val = inData[startFrame + i] * env;
        outData[i] = val;
        const abs = Math.abs(val);
        if (abs > peak) peak = abs;
      }
    }

    if (normalizePeak && peak > 0.001) {
      const scale = normalizePeak / peak;
      for (let ch = 0; ch < out.numberOfChannels; ch++) {
        const outData = out.getChannelData(ch);
        for (let i = 0; i < frameCount; i++) {
          outData[i] *= scale;
        }
      }
    }
    return out;
  }

  private ensureGunBuffersDecoded(ctx: AudioContext) {
    if (this.gunShotBuffers.length > 0 || this.gunDecoding) return;
    this.gunDecoding = true;
    this.prefetchGunAudio()
      .then((arr) => {
        if (!arr) return null;
        // Slice a copy so decodeAudioData never detaches shared cache
        return ctx.decodeAudioData(arr.slice(0));
      })
      .then((decoded) => {
        if (!decoded) return;
        this.gunShotBuffers = SHOT_SLICES.map(([s, e]) =>
          this.buildSliceBuffer(ctx, decoded, s, e, 0.0018, 0.016)
        );
        this.gunTailBuffer = this.buildSliceBuffer(
          ctx,
          decoded,
          ECHO_TAIL_SLICE[0],
          ECHO_TAIL_SLICE[1],
          0.014,
          0.09
        );
      })
      .catch(() => {
        // Silently keep procedural fallback if decode fails
      })
      .finally(() => {
        this.gunDecoding = false;
      });
  }

  private ensureShellBuffersDecoded(ctx: AudioContext) {
    if (this.shellPrimaryBuffers.length > 0 || this.shellDecoding) return;
    this.shellDecoding = true;
    this.prefetchShellAudio()
      .then((arr) => {
        if (!arr) return null;
        return ctx.decodeAudioData(arr.slice(0));
      })
      .then((decoded) => {
        if (!decoded) return;
        this.shellPrimaryBuffers = SHELL_PRIMARY_SLICES.map(([s, e]) =>
          this.buildSliceBuffer(ctx, decoded, s, e, 0.0012, 0.018, 0.62)
        );
        this.shellSecondaryBuffers = SHELL_SECONDARY_SLICES.map(([s, e]) =>
          this.buildSliceBuffer(ctx, decoded, s, e, 0.0012, 0.02, 0.56)
        );
      })
      .catch(() => {
        // Keep gentle procedural fallback if decode fails
      })
      .finally(() => {
        this.shellDecoding = false;
      });
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    this.ensureGunBuffersDecoded(this.ctx);
    this.ensureShellBuffersDecoded(this.ctx);
    this.ensureZombieBuffersDecoded(this.ctx);
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && this.ctx) {
      if (this.activeTailSource) {
        try {
          this.activeTailSource.stop();
        } catch {
          // ignore
        }
        this.activeTailSource = null;
        this.activeTailGain = null;
      }
      // Fade/stop active zombie vocal voices immediately on mute
      this.activeZombieVoices.forEach((v) => {
        try {
          v.src.stop();
        } catch {
          // ignore
        }
      });
      this.activeZombieVoices.clear();
      this.activeZombieVoiceCount = 0;
    }
    this.syncRainGain();
    this.syncHordeGain();
  }

  private syncRainGain() {
    if (!this.ctx || !this.rainGain) return;
    const now = this.ctx.currentTime;
    const target = this.rainActive && !this.muted ? 0.14 : 0.0001;
    try {
      this.rainGain.gain.cancelScheduledValues(now);
      this.rainGain.gain.setTargetAtTime(target, now, 0.25);
    } catch {
      // ignore
    }
  }

  public setRainActive(active: boolean) {
    this.rainActive = active;
    if (!active) {
      this.syncRainGain();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (!this.rainSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      // Soft warm rain hiss: highpass removes mud + lowpass removes harsh hiss
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 340;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2850;
      lp.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.rainSource = src;
      this.rainGain = gain;
    }
    this.syncRainGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    this.ensureContext();
  }

  public playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.1);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLand() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.1);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    if (this.noiseBuffer) {
      const grit = ctx.createBufferSource();
      grit.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.075, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      grit.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      grit.start(now);
      grit.stop(now + 0.09);
    }
  }

  /**
   * Real recorded rifle gunshot sliced sample-accurately from the user's uploaded MP3.
   * Alternates crisp individual round transients with seamless rolling outdoor echo tail
   * (zero overlapping muddy tails when firing full-auto, full natural echo on release).
   */
  public playShoot() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.gunShotBuffers.length > 0) {
      // Pick a different round variation from the previous shot for natural auto-fire realism
      let idx = Math.floor(Math.random() * this.gunShotBuffers.length);
      if (this.gunShotBuffers.length > 1 && idx === this.lastShotIdx) {
        idx = (idx + 1) % this.gunShotBuffers.length;
      }
      this.lastShotIdx = idx;

      const rate = 0.97 + Math.random() * 0.06;

      // 1. Crisp individual gunshot transient (balanced punch, zero clipping)
      const shotSrc = ctx.createBufferSource();
      shotSrc.buffer = this.gunShotBuffers[idx];
      shotSrc.playbackRate.setValueAtTime(rate, now);
      const shotGain = ctx.createGain();
      shotGain.gain.setValueAtTime(0.86, now);
      shotSrc.connect(shotGain);
      shotGain.connect(ctx.destination);
      shotSrc.start(now);

      // 2. Smoothly crossfade out any previous echo tail so full-auto stays clean & sharp
      if (this.activeTailGain && this.activeTailSource) {
        const prevGain = this.activeTailGain;
        const prevSrc = this.activeTailSource;
        try {
          prevGain.gain.cancelScheduledValues(now);
          prevGain.gain.setValueAtTime(prevGain.gain.value, now);
          prevGain.gain.linearRampToValueAtTime(0.0001, now + 0.03);
          prevSrc.stop(now + 0.036);
        } catch {
          // already ended
        }
        this.activeTailGain = null;
        this.activeTailSource = null;
      }

      // 3. Trigger natural outdoor rolling echo tail right after the shot punch
      if (this.gunTailBuffer) {
        const tailSrc = ctx.createBufferSource();
        tailSrc.buffer = this.gunTailBuffer;
        tailSrc.playbackRate.setValueAtTime(0.98 + Math.random() * 0.04, now);
        const tailGain = ctx.createGain();
        tailGain.gain.setValueAtTime(0.62, now);
        tailSrc.connect(tailGain);
        tailGain.connect(ctx.destination);
        tailSrc.onended = () => {
          if (this.activeTailSource === tailSrc) {
            this.activeTailSource = null;
            this.activeTailGain = null;
          }
        };
        tailSrc.start(now + 0.042);
        this.activeTailSource = tailSrc;
        this.activeTailGain = tailGain;
      }
      return;
    }

    // Minimal clean procedural fallback only while the MP3 decodes on first frame
    if (this.noiseBuffer) {
      const blast = ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2100, now);
      lp.frequency.exponentialRampToValueAtTime(260, now + 0.16);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      blast.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      blast.start(now);
      blast.stop(now + 0.2);
    }
  }

  /**
   * Real recorded brass shell casing bounce sliced cleanly from the user's uploaded MP3.
   * Each bounce plays a normalized variation panned slightly right (ejection side)
   * with natural progressive attenuation and gentle warmth filtering.
   */
  public playShellPing(bounceIndex = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const pool =
      bounceIndex === 0
        ? this.shellPrimaryBuffers
        : this.shellSecondaryBuffers.length > 0
          ? this.shellSecondaryBuffers
          : this.shellPrimaryBuffers;

    if (pool.length > 0) {
      let idx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && idx === this.lastShellIdx) {
        idx = (idx + 1) % pool.length;
      }
      this.lastShellIdx = idx;

      const src = ctx.createBufferSource();
      src.buffer = pool[idx];

      // Subtle organic pitch drift + natural slight rise on smaller secondary bounces
      const baseRate = bounceIndex === 0 ? 0.96 : bounceIndex === 1 ? 1.03 : 1.08;
      src.playbackRate.setValueAtTime(baseRate + Math.random() * 0.08, now);

      // Gentle warmth rolloff so real brass stays crisp & pleasant without harsh piercing peaks
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(bounceIndex === 0 ? 7200 : 6200, now);

      const vol = bounceIndex === 0 ? 0.42 : bounceIndex === 1 ? 0.24 : 0.12;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, now);

      src.connect(lp);
      lp.connect(gain);

      // Slightly right-panned to match physical ejection from the right port
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(0.22 + Math.random() * 0.22, now);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        gain.connect(ctx.destination);
      }

      src.start(now);
      return;
    }

    // Minimal gentle fallback only while the MP3 decodes on first frame
    const volScale = bounceIndex === 0 ? 1.0 : bounceIndex === 1 ? 0.52 : 0.26;
    const pitchBase = (2250 + Math.random() * 420) * (1 + bounceIndex * 0.05);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitchBase, now);
    osc.frequency.exponentialRampToValueAtTime(pitchBase * 0.96, now + 0.06);
    gain.gain.setValueAtTime(0.025 * volScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0003, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** Crisp tactical button switch click for Laser / Senter. */
  public playSwitch(on: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 1050 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 1620 : 380, now + 0.03);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  /** Satisfying steel rail lock click when attaching or detaching Scope / Senter. */
  public playAttach(attached: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const first = ctx.createOscillator();
    const g1 = ctx.createGain();
    first.type = 'square';
    first.frequency.setValueAtTime(attached ? 420 : 640, now);
    first.frequency.exponentialRampToValueAtTime(attached ? 260 : 310, now + 0.04);
    g1.gain.setValueAtTime(0.05, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    first.connect(g1);
    g1.connect(ctx.destination);
    first.start(now);
    first.stop(now + 0.05);

    const second = ctx.createOscillator();
    const g2 = ctx.createGain();
    second.type = 'triangle';
    second.frequency.setValueAtTime(attached ? 1320 : 480, now + 0.055);
    second.frequency.exponentialRampToValueAtTime(attached ? 920 : 280, now + 0.1);
    g2.gain.setValueAtTime(0.08, now + 0.055);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    second.connect(g2);
    g2.connect(ctx.destination);
    second.start(now + 0.055);
    second.stop(now + 0.11);
  }

  /** Realistic dry wooden plank bullet impact thwack + subtle splinter snap. */
  public playImpactWood() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Hollow woody body knock
    const knock = ctx.createOscillator();
    const kGain = ctx.createGain();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(290 + Math.random() * 80, now);
    knock.frequency.exponentialRampToValueAtTime(88, now + 0.085);
    kGain.gain.setValueAtTime(0.18, now);
    kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    knock.connect(kGain);
    kGain.connect(ctx.destination);
    knock.start(now);
    knock.stop(now + 0.1);

    if (this.noiseBuffer) {
      // Mid woody punch
      const thump = ctx.createBufferSource();
      thump.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(760 + Math.random() * 240, now);
      bp.Q.setValueAtTime(1.4, now);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.16, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      thump.connect(bp);
      bp.connect(tGain);
      tGain.connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.08);

      // Dry crisp splinter crack
      const snap = ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const snapBp = ctx.createBiquadFilter();
      snapBp.type = 'bandpass';
      snapBp.frequency.setValueAtTime(2400 + Math.random() * 600, now + 0.01);
      snapBp.Q.setValueAtTime(1.9, now + 0.01);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.075, now + 0.01);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      snap.connect(snapBp);
      snapBp.connect(sGain);
      sGain.connect(ctx.destination);
      snap.start(now + 0.01);
      snap.stop(now + 0.06);
    }
  }

  /** Realistic steel target plate bullet impact: crisp lead smack + metallic ringing clang + occasional subtle ricochet. */
  public playImpactMetal() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 1080 + Math.random() * 220;

    // Steel plate ringing harmonic modes (clear metallic ping, gentle balanced level)
    const modes: Array<[number, number, number]> = [
      [1.0, 0.095, 0.36],
      [1.58, 0.062, 0.25],
      [2.29, 0.04, 0.16],
      [3.12, 0.022, 0.09],
    ];
    for (const [ratio, peak, dur] of modes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = ratio === 1.0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(base * ratio * 0.992, now + dur);
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    }

    // Sharp initial bullet-on-steel smack transient
    if (this.noiseBuffer) {
      const smack = ctx.createBufferSource();
      smack.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400, now);
      bp.Q.setValueAtTime(1.8, now);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.11, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      smack.connect(bp);
      bp.connect(sGain);
      sGain.connect(ctx.destination);
      smack.start(now);
      smack.stop(now + 0.036);
    }

    // Occasional subtle ricochet zing
    if (Math.random() < 0.42) {
      const zing = ctx.createOscillator();
      const zGain = ctx.createGain();
      zing.type = 'sine';
      zing.frequency.setValueAtTime(3100 + Math.random() * 900, now + 0.018);
      zing.frequency.exponentialRampToValueAtTime(1400 + Math.random() * 400, now + 0.19);
      zGain.gain.setValueAtTime(0.032, now + 0.018);
      zGain.gain.exponentialRampToValueAtTime(0.0004, now + 0.2);
      zing.connect(zGain);
      zGain.connect(ctx.destination);
      zing.start(now + 0.018);
      zing.stop(now + 0.21);
    }
  }

  /** Realistic tempered glass bullet impact crack + delicate crystalline tinkle chimes (board stays intact). */
  public playImpactGlass() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sharp brittle glass fracture snap
    if (this.noiseBuffer) {
      const crack = ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2900, now);
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.13, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      crack.connect(hp);
      hp.connect(cGain);
      cGain.connect(ctx.destination);
      crack.start(now);
      crack.stop(now + 0.085);
    }

    // Delicate crystalline crack & shard tinkle chimes
    const chimes = 4;
    for (let i = 0; i < chimes; i++) {
      const delay = i * 0.018 + Math.random() * 0.016;
      const freq = 3400 + Math.random() * 3200;
      const dur = 0.065 + Math.random() * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + delay + dur);
      gain.gain.setValueAtTime((0.045 - i * 0.007) * (0.85 + Math.random() * 0.3), now + delay);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.01);
    }
  }

  /** Dry-fire metallic trigger click when magazine is empty. */
  public playEmpty() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.setValueAtTime(2.0, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.05);
  }

  /** Mechanical AK-74M magazine release/lock & bolt rack cues synced to reload animations. */
  public playReload(kind: 'fast' | 'full') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const cues: ReadonlyArray<readonly [number, number, number]> =
      kind === 'fast'
        ? [
            [0.36, 1750, 0.22],
            [1.12, 1180, 0.28],
          ]
        : [
            [0.38, 1750, 0.22],
            [1.1, 1180, 0.28],
            [1.92, 2900, 0.26],
            [2.16, 2150, 0.24],
          ];
    for (const [offset, freq, vol] of cues) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, now + offset);
      bp.Q.setValueAtTime(1.5, now + offset);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.085);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      src.start(now + offset);
      src.stop(now + offset + 0.09);
    }
  }

  public playStep(running: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(running ? 520 : 340, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(running ? 0.06 : 0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.068);
    }
  }

  /** Visceral bullet flesh thump + crisp bone crack on headshot + real pain vocal grunt on non-lethal hits. */
  public playZombieHit(
    isHeadshot: boolean,
    dist = 8,
    opts?: { zombieId?: number; pan?: number; killed?: boolean; pitchScale?: number }
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const atten = Math.max(0.18, Math.min(1.0, 1.0 / (1 + dist * 0.045)));

    // Low meaty impact punch
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(isHeadshot ? 175 : 135, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    tGain.gain.setValueAtTime((isHeadshot ? 0.24 : 0.17) * atten, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thump.connect(tGain);
    tGain.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.13);

    if (this.noiseBuffer) {
      // Wet flesh impact burst
      const squelch = ctx.createBufferSource();
      squelch.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isHeadshot ? 1450 : 920, now);
      bp.Q.setValueAtTime(1.5, now);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime((isHeadshot ? 0.16 : 0.11) * atten, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      squelch.connect(bp);
      bp.connect(sGain);
      sGain.connect(ctx.destination);
      squelch.start(now);
      squelch.stop(now + 0.085);

      // Sharp satisfying skull crack cue on headshot
      if (isHeadshot) {
        const crack = ctx.createBufferSource();
        crack.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2800 + Math.random() * 500, now);
        hp.Q.setValueAtTime(2.2, now);
        const cGain = ctx.createGain();
        cGain.gain.setValueAtTime(0.18 * atten, now);
        cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        crack.connect(hp);
        hp.connect(cGain);
        cGain.connect(ctx.destination);
        crack.start(now);
        crack.stop(now + 0.065);
      }
    }

    // Layer crisp short real zombie recoil grunt on non-lethal hits (guarded against rapid spray overlap)
    if (opts && !opts.killed) {
      this.playZombieGroan('hit', {
        dist,
        pan: opts.pan,
        zombieId: opts.zombieId,
        pitchScale: opts.pitchScale,
      });
    }
  }

  private stopZombieVoice(zombieId: number, fadeSec = 0.055) {
    const existing = this.activeZombieVoices.get(zombieId);
    if (!existing || !this.ctx) return;
    this.activeZombieVoices.delete(zombieId);
    const now = this.ctx.currentTime;
    try {
      existing.gain.gain.cancelScheduledValues(now);
      existing.gain.gain.setValueAtTime(Math.max(0.0001, existing.gain.gain.value), now);
      existing.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      existing.src.stop(now + fadeSec + 0.01);
    } catch {
      // already ended
    }
  }

  /**
   * Plays real cropped zombie recordings matched to the zombie's exact state/reaction,
   * with stereo panning, distance air-absorption lowpass, archetype pitch shift,
   * smooth crossfade cancellation on death, and anti-cacophony cooldowns.
   */
  public playZombieGroan(kind: ZombieVocalKind, distOrOpts: number | ZombieVocalOptions = 10) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const opts: ZombieVocalOptions =
      typeof distOrOpts === 'number' ? { dist: distOrOpts } : distOrOpts;
    const dist = opts.dist ?? 10;
    const pan = opts.pan ?? 0;
    const zombieId = opts.zombieId;
    const pitchScale = opts.pitchScale ?? 1.0;
    const priority = opts.priority ?? (kind === 'death' || kind === 'attack');

    const atten = Math.max(0.0, Math.min(1.0, 1.0 / (1 + Math.max(0, dist - 2.2) * 0.085)));
    if (atten < 0.08) return;

    const poolKey: ZombieBufferPoolKey = kind === 'scream' ? 'alert' : kind;
    const now = ctx.currentTime;

    // Anti-cacophony global category cooldown
    const cooldown = ZOMBIE_GLOBAL_COOLDOWNS[poolKey];
    if (now - this.lastZombiePlayTime[poolKey] < cooldown && !priority) {
      return;
    }

    // Per-zombie hit cooldown so full-auto rifle spray produces crisp staggered grunts
    if (poolKey === 'hit' && zombieId !== undefined) {
      const lastHit = this.lastZombieHitById.get(zombieId) ?? -99;
      if (now - lastHit < 0.28) return;
      this.lastZombieHitById.set(zombieId, now);
    }

    // Never let a quiet idle/patrol/chase groan interrupt an active death/scream/attack from same zombie
    if (zombieId !== undefined) {
      const prev = this.activeZombieVoices.get(zombieId);
      if (prev) {
        if (poolKey === 'death') {
          this.stopZombieVoice(zombieId, 0.055);
        } else if (poolKey === 'attack' || poolKey === 'alert' || poolKey === 'hit') {
          if (prev.kind !== 'death') {
            this.stopZombieVoice(zombieId, 0.045);
          } else {
            return;
          }
        } else {
          return;
        }
      }
    }

    // Respect simultaneous voice cap for crisp mix & mobile CPU safety
    if (this.activeZombieVoiceCount >= MAX_ZOMBIE_VOICES && !priority) {
      return;
    }

    const pool = this.zombieBuffers[poolKey];
    if (pool && pool.length > 0) {
      let idx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && idx === this.lastZombieIdx[poolKey]) {
        idx = (idx + 1) % pool.length;
      }
      this.lastZombieIdx[poolKey] = idx;
      this.lastZombiePlayTime[poolKey] = now;

      const src = ctx.createBufferSource();
      src.buffer = pool[idx];

      // Subtle natural pitch drift + archetype vocal character
      const jitter = 0.94 + Math.random() * 0.12;
      src.playbackRate.setValueAtTime(
        Math.max(0.76, Math.min(1.26, jitter * pitchScale)),
        now
      );

      // Distance-based air-absorption lowpass so distant zombies sit naturally outdoors
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const distNorm = Math.max(0, Math.min(1, (dist - 3) / 24));
      lp.frequency.setValueAtTime(10500 - distNorm * 8200, now);
      lp.Q.setValueAtTime(0.6, now);

      const categoryGain =
        poolKey === 'alert'
          ? 0.62
          : poolKey === 'attack'
            ? 0.72
            : poolKey === 'death'
              ? 0.68
              : poolKey === 'hit'
                ? 0.56
                : poolKey === 'chase'
                  ? 0.5
                  : poolKey === 'rise'
                    ? 0.5
                    : poolKey === 'patrol'
                      ? 0.34
                      : 0.28; // idle breaths/rattles stay atmospheric

      const targetVol = categoryGain * atten;
      const gain = ctx.createGain();
      // Ultra-short safety ramp-in guarantees zero click even during rapid voice switching
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetVol, now + 0.018);

      src.connect(lp);
      lp.connect(gain);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.82, Math.min(0.82, pan)), now);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        gain.connect(ctx.destination);
      }

      this.activeZombieVoiceCount++;
      const entry = { src, gain, kind: poolKey };
      if (zombieId !== undefined) {
        this.activeZombieVoices.set(zombieId, entry);
      }

      src.onended = () => {
        this.activeZombieVoiceCount = Math.max(0, this.activeZombieVoiceCount - 1);
        if (zombieId !== undefined && this.activeZombieVoices.get(zombieId)?.src === src) {
          this.activeZombieVoices.delete(zombieId);
        }
      };

      src.start(now);
      return;
    }

    // Minimal procedural fallback only while the compact MP3 clips finish decoding
    this.lastZombiePlayTime[poolKey] = now;
    const dur =
      poolKey === 'alert' ? 0.95 : poolKey === 'death' ? 0.72 : poolKey === 'attack' ? 0.45 : 0.7;
    const fStart =
      poolKey === 'alert'
        ? 138 + Math.random() * 24
        : poolKey === 'death'
          ? 96 + Math.random() * 14
          : poolKey === 'attack'
            ? 112 + Math.random() * 18
            : 68 + Math.random() * 16;
    const fEnd =
      poolKey === 'alert'
        ? fStart * 0.68
        : poolKey === 'death'
          ? 38
          : poolKey === 'attack'
            ? fStart * 0.78
            : fStart * 0.84;
    const baseVol =
      (poolKey === 'alert' ? 0.12 : poolKey === 'attack' ? 0.11 : poolKey === 'death' ? 0.1 : 0.06) *
      atten;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(fStart * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, fEnd * pitchScale), now + dur);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(poolKey === 'alert' ? 680 : 390, now);
    formant.frequency.exponentialRampToValueAtTime(poolKey === 'alert' ? 420 : 250, now + dur);
    formant.Q.setValueAtTime(poolKey === 'alert' ? 3.2 : 2.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(baseVol, now + Math.min(0.12, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}

export const soundEngine = new SoundEngine();
