import * as THREE from 'three';
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { soundEngine } from '../lib/audio';
import { createZombieWoundDecalTexture } from './fxTextures';
import { applyZombieWetShaderGrade } from './lightShaders';

export type ZombieHitZone = 'head' | 'chest' | 'belly' | 'arm' | 'leg';
export type ZombieArchetype = 'limper' | 'twitcher' | 'stalker';
export type ZombieState =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'attack'
  | 'hit'
  | 'dead'
  | 'rising';

export interface ObstacleBox {
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
}

export interface ZombieHitResult {
  zombieId: number;
  zone: ZombieHitZone;
  boneIdx: number;
  t: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  damage: number;
  killed: boolean;
  isHeadshot: boolean;
}

interface ZombieClipBundle {
  model: THREE.Group;
  baseScale: number;
  baseWalkSpeed: number;
  clips: {
    scream: THREE.AnimationClip;
    walk: THREE.AnimationClip;
    walkSlow: THREE.AnimationClip | null;
    runStd: THREE.AnimationClip | null;
    attackWalk: THREE.AnimationClip | null;
    idleAgitated: THREE.AnimationClip | null;
    deaths: THREE.AnimationClip[];
  };
}

interface HitSphereDef {
  boneA: string;
  boneB?: string;
  radius: number;
  surfaceRadius: number;
  zone: ZombieHitZone;
}

interface SmoothBoneEntry {
  bone: THREE.Object3D;
  speed: number;
  q: THREE.Quaternion | null;
}

interface LegIkSample {
  side: 'Left' | 'Right';
  thigh: THREE.Object3D;
  calf: THREE.Object3D;
  foot: THREE.Object3D;
  footPos: THREE.Vector3;
  footRot: THREE.Quaternion;
  l1: number;
  l2: number;
}

interface UndoEntry {
  bone: THREE.Object3D;
  quat: THREE.Quaternion;
}

// Module-scope reusable math objects (zero GC churn inside animation loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vKnee = new THREE.Vector3();
const _vRem = new THREE.Vector3();
const _vClosest = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qOrigin = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();
const _qSave = new THREE.Quaternion();
const _eTmp = new THREE.Euler();
const _vLegA = new THREE.Vector3();
const _vLegB = new THREE.Vector3();
const _vLegC = new THREE.Vector3();

const ZOMBIE_BASE_URL = '/models/zombie';
const STRIP_PREFIX = /^mixamorig\d*:?/;

const _vWoundPos = new THREE.Vector3();
const _vWoundLocal = new THREE.Vector3();
const _vWoundScale = new THREE.Vector3();
const _vWoundFwd = new THREE.Vector3(0, 0, 1);
const _qWoundWorld = new THREE.Quaternion();
const _qWoundBoneInv = new THREE.Quaternion();
const _qWoundRoll = new THREE.Quaternion();

function createCurvedWoundGeometry(): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 3, 3);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, -(x * x + y * y) * 0.42);
  }
  g.computeVertexNormals();
  return g;
}

const HIT_ZONE_DEFS: ReadonlyArray<HitSphereDef> = [
  { boneA: 'Head', boneB: 'HeadTop_End', radius: 0.19, surfaceRadius: 0.105, zone: 'head' },
  { boneA: 'Neck', radius: 0.165, surfaceRadius: 0.068, zone: 'head' },
  { boneA: 'Spine2', radius: 0.265, surfaceRadius: 0.138, zone: 'chest' },
  { boneA: 'Spine1', radius: 0.255, surfaceRadius: 0.132, zone: 'chest' },
  { boneA: 'LeftShoulder', boneB: 'LeftArm', radius: 0.16, surfaceRadius: 0.092, zone: 'chest' },
  { boneA: 'RightShoulder', boneB: 'RightArm', radius: 0.16, surfaceRadius: 0.092, zone: 'chest' },
  { boneA: 'Hips', boneB: 'Spine', radius: 0.255, surfaceRadius: 0.135, zone: 'belly' },
  { boneA: 'LeftArm', boneB: 'LeftForeArm', radius: 0.135, surfaceRadius: 0.058, zone: 'arm' },
  { boneA: 'RightArm', boneB: 'RightForeArm', radius: 0.135, surfaceRadius: 0.058, zone: 'arm' },
  { boneA: 'LeftForeArm', boneB: 'LeftHand', radius: 0.115, surfaceRadius: 0.048, zone: 'arm' },
  { boneA: 'RightForeArm', boneB: 'RightHand', radius: 0.115, surfaceRadius: 0.048, zone: 'arm' },
  { boneA: 'LeftUpLeg', boneB: 'LeftLeg', radius: 0.15, surfaceRadius: 0.084, zone: 'leg' },
  { boneA: 'RightUpLeg', boneB: 'RightLeg', radius: 0.15, surfaceRadius: 0.084, zone: 'leg' },
  { boneA: 'LeftLeg', boneB: 'LeftFoot', radius: 0.13, surfaceRadius: 0.060, zone: 'leg' },
  { boneA: 'RightLeg', boneB: 'RightFoot', radius: 0.13, surfaceRadius: 0.060, zone: 'leg' },
];

const BODY_CAPSULE_PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ['Hips', 'Spine2', 0.17],
  ['Spine2', 'Neck', 0.155],
  ['Head', 'HeadTop_End', 0.12],
  ['LeftUpLeg', 'LeftLeg', 0.1],
  ['RightUpLeg', 'RightLeg', 0.1],
];

const SMOOTH_BONE_SPECS: ReadonlyArray<readonly [string, number]> = [
  ['Spine', 20],
  ['Spine1', 19],
  ['Spine2', 18],
  ['Neck', 17],
  ['Head', 15],
  ['LeftShoulder', 18],
  ['RightShoulder', 18],
  ['LeftArm', 14],
  ['RightArm', 14],
  ['LeftForeArm', 11],
  ['RightForeArm', 11],
  ['LeftHand', 8.5],
  ['RightHand', 8.5],
];

const GROUND_FOOT_BONES = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'] as const;
const GROUND_BODY_BONES = [
  'Hips',
  'Spine',
  'Spine2',
  'Head',
  'LeftFoot',
  'RightFoot',
  'LeftToeBase',
  'RightToeBase',
  'LeftHand',
  'RightHand',
] as const;

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

async function fetchFbxBuffer(file: string): Promise<ArrayBuffer> {
  const res = await fetch(`${ZOMBIE_BASE_URL}/${file}`);
  if (!res.ok) {
    throw new Error(`Gagal memuat aset zombie: ${file}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Bulletproof gzip detection (handles proxies that auto-decompress or keep raw gzip bytes)
  const raw = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
}

function filterNativeClip(
  clip: THREE.AnimationClip,
  boneNameMap: Record<string, string>,
  stripHorizontalRootMotion: boolean,
  outName: string
): THREE.AnimationClip {
  const cloned = clip.clone();
  cloned.name = outName;
  cloned.tracks = cloned.tracks.filter((tr) => {
    const dot = tr.name.lastIndexOf('.');
    const clean = tr.name.slice(0, dot).replace(STRIP_PREFIX, '');
    const prop = tr.name.slice(dot + 1);
    const mapped = boneNameMap[clean];
    if (!mapped) return false;
    if (!(prop === 'quaternion' || (prop === 'position' && clean === 'Hips'))) return false;
    tr.name = `${mapped}.${prop}`;
    return true;
  });

  if (stripHorizontalRootMotion) {
    const posTrack = cloned.tracks.find((tr) => tr.name.endsWith('.position'));
    if (posTrack && posTrack.times.length >= 2) {
      const vals = posTrack.values;
      const n = posTrack.times.length;
      const t0 = posTrack.times[0];
      const dt = Math.max(0.001, posTrack.times[n - 1] - t0);
      const dx = vals[(n - 1) * 3] - vals[0];
      const dz = vals[(n - 1) * 3 + 2] - vals[2];
      for (let i = 0; i < n; i++) {
        const f = (posTrack.times[i] - t0) / dt;
        vals[i * 3] -= dx * f;
        vals[i * 3 + 2] -= dz * f;
      }
    }
  }
  return cloned;
}

/**
 * Retarget an external Mixamo FBX animation clip onto the Ch10 skeleton in world-space.
 * Supports sub-window slicing [tStart, tEnd], yaw-offset alignment (so mocap clips face +Z),
 * seamless loop edge blending, and compact 20fps sampling to cut startup CPU & RAM.
 */
function retargetExternalClip(
  srcObj: THREE.Group,
  targetBones: Array<{ bone: THREE.Object3D; cleanName: string; worldQ: THREE.Quaternion; localQ: THREE.Quaternion }>,
  targetHips: THREE.Object3D,
  targetHipsLocalOffset: THREE.Vector3,
  targetModelPos: THREE.Vector3,
  inPlace: boolean,
  clipName: string,
  tStart = 0,
  tEnd = -1,
  yawOffsetDeg = 0,
  sampleFps = 22
): THREE.AnimationClip | null {
  const srcClip = srcObj.animations.slice().sort((a, b) => b.duration - a.duration)[0];
  if (!srcClip) return null;

  const fullDur = srcClip.duration;
  const start = THREE.MathUtils.clamp(tStart, 0, Math.max(0, fullDur - 0.1));
  const end = tEnd > start ? Math.min(fullDur, tEnd) : fullDur;
  const sliceDur = Math.max(0.2, end - start);

  srcObj.updateMatrixWorld(true);
  const srcMap: Record<string, { bone: THREE.Object3D; invWorldQ: THREE.Quaternion }> = {};
  let srcHips: THREE.Object3D | null = null;
  srcObj.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      const clean = o.name.replace(STRIP_PREFIX, '');
      if (!srcMap[clean]) {
        srcMap[clean] = {
          bone: o,
          invWorldQ: o.getWorldQuaternion(new THREE.Quaternion()).invert(),
        };
      }
      if (clean === 'Hips' && !srcHips) {
        srcHips = o;
      }
    }
  });
  if (!srcHips) return null;

  const yawAlignQ = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    THREE.MathUtils.degToRad(yawOffsetDeg)
  );
  const srcHipsInit = (srcHips as THREE.Object3D).getWorldPosition(new THREE.Vector3());
  const heightRatio = Math.abs(srcHipsInit.y) > 0.001 ? targetHipsLocalOffset.y / srcHipsInit.y : 1;

  const mixer = new THREE.AnimationMixer(srcObj);
  mixer.clipAction(srcClip).play();

  const sampleCount = Math.max(8, Math.ceil(sliceDur * sampleFps) + 1);
  const times = new Float32Array(sampleCount);
  const hipsPos = new Float32Array(sampleCount * 3);
  const boneRots = targetBones.map(() => new Float32Array(sampleCount * 4));

  const worldCache = new Map<THREE.Object3D, THREE.Quaternion>();
  const tmpPos = new THREE.Vector3();
  const tmpPosStart = new THREE.Vector3();
  const parentQ = new THREE.Quaternion();
  const wqTmp = new THREE.Quaternion();
  const localQTmp = new THREE.Quaternion();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();

  for (let i = 0; i < sampleCount; i++) {
    const frac = i / (sampleCount - 1);
    const localT = frac * sliceDur;
    const srcT = Math.min(start + localT, Math.max(0, fullDur - 1e-4));
    times[i] = localT;
    mixer.setTime(srcT);
    srcObj.updateMatrixWorld(true);
    worldCache.clear();

    for (let k = 0; k < targetBones.length; k++) {
      const tb = targetBones[k];
      const pa = tb.bone.parent!;
      if (worldCache.has(pa)) {
        parentQ.copy(worldCache.get(pa)!);
      } else {
        pa.getWorldQuaternion(parentQ);
      }
      const s = srcMap[tb.cleanName];
      const wq = new THREE.Quaternion();
      if (s) {
        s.bone.getWorldQuaternion(wqTmp);
        wq.copy(yawAlignQ).multiply(wqTmp).multiply(s.invWorldQ).multiply(tb.worldQ);
      } else {
        wq.copy(parentQ).multiply(tb.localQ);
      }
      worldCache.set(tb.bone, wq);
      localQTmp.copy(parentQ).invert().multiply(wq);
      localQTmp.toArray(boneRots[k], i * 4);
    }

    (srcHips as THREE.Object3D).getWorldPosition(tmpPos).sub(srcHipsInit);
    tmpPos.applyQuaternion(yawAlignQ).multiplyScalar(heightRatio);
    if (i === 0) tmpPosStart.copy(tmpPos);
    if (inPlace) {
      tmpPos.x -= tmpPosStart.x;
      tmpPos.z -= tmpPosStart.z;
    }
    tmpPos.add(targetHipsLocalOffset).add(targetModelPos);
    targetHips.parent!.worldToLocal(tmpPos);
    tmpPos.toArray(hipsPos, i * 3);
  }

  mixer.stopAllAction();

  if (inPlace) {
    for (const axis of [0, 2]) {
      const delta = hipsPos[(sampleCount - 1) * 3 + axis] - hipsPos[axis];
      for (let i = 0; i < sampleCount; i++) {
        hipsPos[i * 3 + axis] -= (delta * i) / (sampleCount - 1);
      }
    }
  }

  // Smooth loop seam blend over final 8% of sliced clip so repeating loops never visibly pop
  const blendFrames = Math.min(6, Math.floor(sampleCount * 0.08));
  if (blendFrames >= 2 && sliceDur >= 1.2) {
    for (let b = 0; b < blendFrames; b++) {
      const i = sampleCount - 1 - b;
      const w = (1 - b / blendFrames) * (1 - b / blendFrames);
      for (let k = 0; k < targetBones.length; k++) {
        const arr = boneRots[k];
        qA.fromArray(arr, i * 4);
        qB.fromArray(arr, 0);
        qA.slerp(qB, w).toArray(arr, i * 4);
      }
      for (let axis = 0; axis < 3; axis++) {
        hipsPos[i * 3 + axis] = THREE.MathUtils.lerp(hipsPos[i * 3 + axis], hipsPos[axis], w);
      }
    }
  }

  const tracks: THREE.KeyframeTrack[] = targetBones.map(
    (tb, k) => new THREE.QuaternionKeyframeTrack(`${tb.bone.name}.quaternion`, times, boneRots[k])
  );
  tracks.push(new THREE.VectorKeyframeTrack(`${targetHips.name}.position`, times, hipsPos));
  return new THREE.AnimationClip(clipName, sliceDur, tracks);
}

/** Check if a Ch10 material belongs to the lower pants/boots mesh (`Ch10_body1`). */
function isZombiePantsMat(name?: string): boolean {
  if (!name) return false;
  return /body1|1002|pant|jean|trouser|leg|cloth/i.test(name);
}

/** Upgrade FBX Phong/Lambert materials to crisp, rich, deeply shaded PBR MeshStandardMaterial. */
function upgradeZombieMaterial(mat: THREE.Material, maxAniso: number): THREE.Material {
  const std = mat as THREE.MeshStandardMaterial & {
    map?: THREE.Texture | null;
    normalMap?: THREE.Texture | null;
    bumpMap?: THREE.Texture | null;
    color?: THREE.Color;
    transparent?: boolean;
    opacity?: number;
    alphaTest?: number;
    side?: THREE.Side;
    name?: string;
  };
  const isPants = isZombiePantsMat(std.name);
  // Pants/boots get a noticeably deeper, richer charcoal-brown tone so denim & stitching pop!
  const tint = isPants
    ? new THREE.Color(0x6e625a)
    : std.color
      ? std.color.clone().multiplyScalar(0.92)
      : new THREE.Color(0xe6dfd9);

  const next = new THREE.MeshStandardMaterial({
    name: std.name || 'zombie_mat',
    color: tint,
    map: std.map ?? null,
    normalMap: std.normalMap ?? null,
    bumpMap: std.bumpMap ?? null,
    normalScale: new THREE.Vector2(isPants ? 1.32 : 1.15, isPants ? 1.32 : 1.15),
    bumpScale: isPants ? 0.11 : 0.085,
    roughness: isPants ? 0.68 : 0.44,
    metalness: isPants ? 0.02 : 0.04,
    envMapIntensity: isPants ? 0.22 : 0.36,
    transparent: Boolean(std.transparent),
    opacity: std.opacity ?? 1,
    alphaTest: std.alphaTest ?? 0,
    side: std.side ?? THREE.FrontSide,
  });
  next.userData.isPants = isPants;

  if (next.map) {
    next.map.colorSpace = THREE.SRGBColorSpace;
    next.map.anisotropy = Math.min(isPants ? 8 : 6, maxAniso);
    next.map.needsUpdate = true;
  }
  if (next.normalMap) {
    next.normalMap.anisotropy = Math.min(6, maxAniso);
    next.normalMap.needsUpdate = true;
  }
  if (isPants) {
    // Rich dark contrast & crisp stitch detail, minimal glossy rim
    applyZombieWetShaderGrade(next, 1.24, 1.26, 0.08);
  } else {
    // Moist realistic skin & deep vivid blood wounds (toned down from plastic shine)
    applyZombieWetShaderGrade(next, 1.16, 1.26, 0.15);
  }
  return next;
}

class ZombieActor {
  public readonly id: number;
  public readonly archetype: ZombieArchetype;
  public readonly root: THREE.Group;
  private readonly model: THREE.Group;
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly mixer: THREE.AnimationMixer;
  private readonly bones: Record<string, THREE.Object3D> = {};
  private readonly hips: THREE.Object3D | null = null;
  private readonly smoothBones: SmoothBoneEntry[] = [];
  private readonly undoPool: UndoEntry[] = [];
  private undoCount = 0;
  private readonly capsulePool: Array<{ ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }> = [];
  private readonly legIkPool: LegIkSample[] = [];
  private savedHipsPos = new THREE.Vector3();
  private hasSavedHipsPos = false;
  private readonly baseScale: number;
  private readonly baseWalkSpeed: number;
  private readonly worldScaleY: number;
  private readonly flankAngle: number;

  // Animation actions
  private readonly actions: {
    scream: THREE.AnimationAction;
    walk: THREE.AnimationAction;
    walkSlow: THREE.AnimationAction;
    runStd: THREE.AnimationAction;
    attackWalk: THREE.AnimationAction;
    idleAgitated: THREE.AnimationAction;
    deaths: THREE.AnimationAction[];
  };
  private currentAction: THREE.AnimationAction;
  private activeDeathAction: THREE.AnimationAction | null = null;
  private activeDeathDuration = 2.0;

  // AI & physics state
  public pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private state: ZombieState = 'patrol';
  private stateTimer = 0;
  private patrolTarget = new THREE.Vector3();
  private spawnPos = new THREE.Vector3();
  private hp = 100;
  private legHits = 0;
  private crippled = false;
  private killedByHeadshot = false;
  private fadeOpacity = 1;
  private materials: THREE.MeshStandardMaterial[] = [];
  private bodyMeshes: THREE.Mesh[] = [];
  private baseColors: THREE.Color[] = [];
  private appliedWetness = -1;

  // Procedural timers
  private animTime: number;
  private hitTimer = 9;
  private hitZone: ZombieHitZone = 'chest';
  private screamTimer = 0;
  private groanCooldown: number;
  private attackCooldown = 0;
  private riseTimer = -1;
  private groundYOffset = 0;
  private groundedReady = false;
  private hitFlashTimer = 0;
  private pendingDeath = false;
  private pendingDeathIdx = 0;
  private pendingDeathDelay = 0;
  // Lifelike horde & injury behavior timers (zero allocations)
  private headLookYaw = 0;
  private headLookPitch = 0;
  private pendingAlertDelay = -1;
  private bloodDripCooldown = 0.6;
  private attackLungeTimer = 0;
  private readonly screamNotified = { active: false };
  private readonly voicePitch: number;
  private lastListenerYaw = 0;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private lodAccumDt = 0;
  private lodTick = 0;
  private shadowEnabledDesired = true;
  private corpseSleeping = false;

  // Cached hit zone points for ultra-fast raycasting
  public readonly hitSpheres: Array<{ center: THREE.Vector3; radius: number; zone: ZombieHitZone }> = [];

  // Pooled curved bone-attached bullet wounds (entry + blown-out exit craters; zero per-frame JS work)
  private readonly woundEntryMat: THREE.MeshBasicMaterial;
  private readonly woundExitMat: THREE.MeshBasicMaterial;
  private readonly woundPool: THREE.Mesh[] = [];
  private woundCursor = 0;

  constructor(
    id: number,
    archetype: ZombieArchetype,
    bundle: ZombieClipBundle,
    spawnX: number,
    spawnZ: number,
    shadowGeo: THREE.PlaneGeometry,
    shadowTex: THREE.CanvasTexture,
    woundGeo: THREE.PlaneGeometry,
    woundEntryTex: THREE.CanvasTexture,
    woundExitTex: THREE.CanvasTexture,
    castShadow: boolean
  ) {
    this.id = id;
    this.lodTick = id;
    this.shadowEnabledDesired = castShadow;
    this.archetype = archetype;
    this.voicePitch =
      archetype === 'limper' ? 0.89 : archetype === 'twitcher' ? 1.1 : 1.0;
    this.animTime = Math.random() * 10;
    this.groanCooldown = 2.5 + Math.random() * 5.0;
    // Slight deterministic flank spread so zombies surround the player naturally instead of piling up
    this.flankAngle = id === 1 ? -0.78 : id === 3 ? 0.78 : 0.0;
    this.spawnPos.set(spawnX, 0, spawnZ);
    this.pos.set(spawnX, 0, spawnZ);

    this.root = new THREE.Group();
    this.root.position.set(spawnX, 0, spawnZ);

    // Independent skinned clone sharing geometry & textures
    const clone = cloneSkinned(bundle.model) as THREE.Group;
    const heightVar = archetype === 'twitcher' ? 0.96 : archetype === 'limper' ? 1.03 : 1.0;
    this.baseScale = bundle.baseScale * heightVar;
    clone.scale.setScalar(this.baseScale);
    this.worldScaleY = this.baseScale;
    this.baseWalkSpeed = bundle.baseWalkSpeed * heightVar;

    clone.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const clean = o.name.replace(STRIP_PREFIX, '');
        this.bones[clean] = o;
      }
      if ((o as THREE.Mesh).isMesh) {
        const mesh = o as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        this.bodyMeshes.push(mesh);
        // Clone material instances so per-zombie fade/flash never affects siblings
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const c = (m as THREE.MeshStandardMaterial).clone();
            this.materials.push(c);
            this.baseColors.push(c.color.clone());
            return c;
          });
        } else if (mesh.material) {
          const c = (mesh.material as THREE.MeshStandardMaterial).clone();
          this.materials.push(c);
          this.baseColors.push(c.color.clone());
          mesh.material = c;
        }
      }
    });

    this.hips = this.bones['Hips'] ?? null;
    this.model = clone;
    this.root.add(clone);

    // Grounded soft radial contact shadow (never floats, expands smoothly on collapse!)
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.018;
    this.root.add(this.shadowMesh);

    // Pre-allocate curved torn-flesh wound crater decals per zombie (reused in circular ring buffer)
    this.woundEntryMat = new THREE.MeshBasicMaterial({
      map: woundEntryTex,
      transparent: true,
      opacity: 1,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.woundExitMat = new THREE.MeshBasicMaterial({
      map: woundExitTex,
      transparent: true,
      opacity: 1,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    for (let w = 0; w < 14; w++) {
      const wm = new THREE.Mesh(woundGeo, this.woundEntryMat);
      wm.visible = false;
      wm.renderOrder = 2;
      this.woundPool.push(wm);
    }

    // Register smooth damped core skeleton list (skips 30 finger bones to cut per-frame CPU drastically)
    for (const [n, spd] of SMOOTH_BONE_SPECS) {
      const b = this.bones[n];
      if (b) this.smoothBones.push({ bone: b, speed: spd, q: null });
    }
    // Pre-allocate capsule & leg IK buffers for zero GC churn in render loop
    for (const [, , r] of BODY_CAPSULE_PAIRS) {
      this.capsulePool.push({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r });
    }
    for (const side of ['Left', 'Right'] as const) {
      const thigh = this.bones[`${side}UpLeg`];
      const calf = this.bones[`${side}Leg`];
      const foot = this.bones[`${side}Foot`];
      if (thigh && calf && foot) {
        this.legIkPool.push({
          side,
          thigh,
          calf,
          foot,
          footPos: new THREE.Vector3(),
          footRot: new THREE.Quaternion(),
          l1: 0.4,
          l2: 0.4,
        });
      }
    }

    // Create animation mixer & actions
    this.mixer = new THREE.AnimationMixer(clone);

    const mkLoop = (clip: THREE.AnimationClip) => {
      const a = this.mixer.clipAction(clip);
      a.setLoop(THREE.LoopRepeat, Infinity);
      return a;
    };
    const mkOnce = (clip: THREE.AnimationClip) => {
      const a = this.mixer.clipAction(clip);
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      return a;
    };

    const walk = mkLoop(bundle.clips.walk);
    const scream = mkOnce(bundle.clips.scream);
    const walkSlow = mkLoop(bundle.clips.walkSlow ?? bundle.clips.walk);
    const runStd = mkLoop(bundle.clips.runStd ?? bundle.clips.walk);
    const attackWalk = mkLoop(bundle.clips.attackWalk ?? bundle.clips.walk);
    const idleAgitated = mkLoop(bundle.clips.idleAgitated ?? bundle.clips.scream);
    const deaths = bundle.clips.deaths.map(mkOnce);

    this.actions = {
      scream,
      walk,
      walkSlow,
      runStd,
      attackWalk,
      idleAgitated,
      deaths,
    };

    this.currentAction = idleAgitated;
    this.currentAction.reset().play();
    this.mixer.update(Math.random() * 1.2);
    this.snapToGroundImmediate();

    // Initialize hit sphere storage
    for (const def of HIT_ZONE_DEFS) {
      this.hitSpheres.push({
        center: new THREE.Vector3(),
        radius: def.radius,
        zone: def.zone,
      });
    }

    this.pickNextPatrolPoint();
    this.yaw = Math.atan2(-spawnX, 6 - spawnZ);
    this.root.rotation.y = this.yaw;
    this.transitionTo('patrol', 0.2);
    this.updateHitSpheres();
  }

  public get isAlive(): boolean {
    return this.state !== 'dead';
  }

  public get isTargetable(): boolean {
    return this.state !== 'dead';
  }

  public get isAggro(): boolean {
    return this.state === 'chase' || this.state === 'attack' || this.state === 'alert';
  }

  private transitionTo(nextState: ZombieState, fadeDur = 0.28, syncPhase = false) {
    if (this.state === nextState && nextState !== 'hit') return;
    const prevAction = this.currentAction;
    this.state = nextState;
    this.stateTimer = 0;

    let nextAction: THREE.AnimationAction = this.actions.idleAgitated;
    if (nextState === 'idle') {
      nextAction = this.actions.idleAgitated;
    } else if (nextState === 'patrol') {
      nextAction =
        this.archetype === 'limper' || this.crippled ? this.actions.walk : this.actions.walkSlow;
    } else if (nextState === 'alert') {
      nextAction = this.actions.scream;
      this.screamTimer = 0;
    } else if (nextState === 'chase') {
      if (this.crippled || this.archetype === 'limper') {
        nextAction = this.actions.walk;
      } else {
        // Use verified forward-facing sprint clip for both stalker & twitcher (run_fast.bin spun 180° backward!)
        nextAction = this.actions.runStd;
      }
    } else if (nextState === 'attack') {
      nextAction = this.actions.attackWalk;
    } else if (nextState === 'hit') {
      // Keep current posture clip and layer crisp directional bone recoil + leg IK (prevents falling/spinning mid-fight)
      nextAction = this.currentAction;
    } else if (nextState === 'dead') {
      const idx = this.pendingDeathIdx % this.actions.deaths.length;
      nextAction = this.actions.deaths[idx];
      this.activeDeathAction = nextAction;
      this.activeDeathDuration = nextAction.getClip().duration;
    } else if (nextState === 'rising') {
      return; // handled directly inside startRising()
    }

    if (nextAction !== prevAction) {
      nextAction.enabled = true;
      nextAction.paused = false;
      nextAction.reset();
      if (syncPhase && prevAction.getClip().duration > 0.01 && nextAction.getClip().duration > 0.01) {
        const phase = (prevAction.time % prevAction.getClip().duration) / prevAction.getClip().duration;
        nextAction.time = phase * nextAction.getClip().duration;
      }
      nextAction.play();
      nextAction.crossFadeFrom(prevAction, fadeDur, false);
      this.currentAction = nextAction;
    } else if (nextState === 'hit' || nextState === 'alert') {
      nextAction.reset().play();
    }
  }

  private pickNextPatrolPoint() {
    const angle = Math.random() * Math.PI * 2;
    const rad = 2.5 + Math.random() * 6.5;
    this.patrolTarget.set(
      THREE.MathUtils.clamp(this.spawnPos.x + Math.cos(angle) * rad, -19, 19),
      0,
      THREE.MathUtils.clamp(this.spawnPos.z + Math.sin(angle) * rad, -21, -8.5)
    );
  }

  public queueDelayedAlert(delaySec: number) {
    if (
      (this.state === 'idle' || this.state === 'patrol') &&
      this.pendingAlertDelay < 0
    ) {
      this.pendingAlertDelay = Math.max(0.15, delaySec);
    }
  }

  private calcStereoPan(playerX: number, playerZ: number, listenerYaw: number): number {
    const dx = this.pos.x - playerX;
    const dz = this.pos.z - playerZ;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    const rx = Math.cos(listenerYaw);
    const rz = -Math.sin(listenerYaw);
    return THREE.MathUtils.clamp(((dx / d) * rx + (dz / d) * rz) * 0.78, -0.78, 0.78);
  }

  private playVocal(
    kind:
      | 'idle'
      | 'patrol'
      | 'alert'
      | 'scream'
      | 'chase'
      | 'attack'
      | 'hit'
      | 'death'
      | 'rise',
    dist: number,
    priority = false
  ) {
    soundEngine.playZombieGroan(kind, {
      dist,
      pan: this.calcStereoPan(this.lastPlayerX, this.lastPlayerZ, this.lastListenerYaw),
      zombieId: this.id,
      pitchScale: this.voicePitch,
      priority,
    });
  }

  public alertByGunshot(playerPos: THREE.Vector3) {
    if (this.state === 'dead' || this.state === 'rising' || this.state === 'chase' || this.state === 'attack') {
      return;
    }
    this.lastPlayerX = playerPos.x;
    this.lastPlayerZ = playerPos.z;
    const dist = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    if (dist < 28 && (this.state === 'idle' || this.state === 'patrol')) {
      this.pendingAlertDelay = -1;
      this.transitionTo('alert', 0.22);
      this.screamNotified.active = true;
      this.playVocal('alert', dist);
    }
  }

  public applyHit(
    zone: ZombieHitZone,
    damage: number,
    distToPlayer: number,
    bulletDirX = 0,
    bulletDirZ = 0
  ): { killed: boolean; isHeadshot: boolean } {
    if (this.state === 'dead' || this.pendingDeath) {
      return { killed: false, isHeadshot: zone === 'head' };
    }

    const isHeadshot = zone === 'head';
    this.hp -= damage;
    this.hitZone = zone;
    this.hitTimer = 0;
    this.hitFlashTimer = 0.08;
    this.pendingAlertDelay = -1;

    // Physical bullet knockback momentum along shot trajectory (stops charging zombies cold!)
    const knockPower = isHeadshot ? 3.8 : zone === 'chest' ? 2.45 : zone === 'belly' ? 2.05 : zone === 'leg' ? 1.85 : 1.15;
    this.vel.x += bulletDirX * knockPower;
    this.vel.z += bulletDirZ * knockPower;

    if (zone === 'leg') {
      this.legHits++;
      if (this.legHits >= 2 && !this.crippled) {
        this.crippled = true;
      }
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.killedByHeadshot = isHeadshot;
      // Pick contextual realistic death animation based on hit location!
      if (isHeadshot) {
        this.pendingDeathIdx = 6; // death7: violent headshot snap-back
        this.pendingDeath = true;
        this.pendingDeathDelay = 0.09; // quick head whip before collapse!
      } else if (zone === 'belly') {
        this.pendingDeathIdx = Math.random() < 0.5 ? 1 : 4; // death2 / death5
        this.pendingDeath = true;
        this.pendingDeathDelay = 0.06;
      } else if (zone === 'leg') {
        this.pendingDeathIdx = Math.random() < 0.5 ? 0 : 2; // death1 / death3
        this.pendingDeath = true;
        this.pendingDeathDelay = 0.04;
      } else {
        this.pendingDeathIdx = Math.floor(Math.random() * 5);
        this.pendingDeath = true;
        this.pendingDeathDelay = 0.06;
      }
      const pan = this.calcStereoPan(this.lastPlayerX, this.lastPlayerZ, this.lastListenerYaw);
      soundEngine.playZombieHit(isHeadshot, distToPlayer, {
        zombieId: this.id,
        pan,
        killed: true,
        pitchScale: this.voicePitch,
      });
      this.playVocal('death', distToPlayer, true);
      return { killed: true, isHeadshot };
    }

    const willAlert = this.state === 'idle' || this.state === 'patrol';
    const pan = this.calcStereoPan(this.lastPlayerX, this.lastPlayerZ, this.lastListenerYaw);
    soundEngine.playZombieHit(isHeadshot, distToPlayer, {
      zombieId: this.id,
      pan,
      killed: willAlert, // let the wake-up alert scream take vocal priority cleanly
      pitchScale: this.voicePitch,
    });

    // Visceral directional recoil (procedural bone impulse + IK) without breaking forward stance
    if (this.state !== 'rising') {
      if (willAlert) {
        this.transitionTo('alert', 0.16);
        this.screamNotified.active = true;
        this.playVocal('alert', distToPlayer);
      } else if (zone === 'chest' || zone === 'belly' || zone === 'head') {
        this.transitionTo('hit', 0.05);
      }
    }
    return { killed: false, isHeadshot };
  }

  private startRising() {
    if (!this.activeDeathAction) {
      this.resetFresh();
      return;
    }
    this.state = 'rising';
    this.stateTimer = 0;
    this.riseTimer = 0;
    this.hp = this.crippled ? 65 : 100;
    this.killedByHeadshot = false;
    this.pendingDeath = false;
    this.activeDeathAction.stopFading();
    this.activeDeathAction.setEffectiveWeight(1);
    this.activeDeathAction.paused = true;
    this.activeDeathAction.time = this.activeDeathDuration;
    this.currentAction = this.activeDeathAction;
    const riseDist = Math.hypot(this.lastPlayerX - this.pos.x, this.lastPlayerZ - this.pos.z);
    this.playVocal('rise', riseDist);
  }

  private resetFresh() {
    this.pos.copy(this.spawnPos);
    this.vel.set(0, 0, 0);
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.hp = 100;
    this.legHits = 0;
    this.crippled = false;
    this.killedByHeadshot = false;
    this.pendingDeath = false;
    this.riseTimer = -1;
    this.hitTimer = 9;
    this.fadeOpacity = 1;
    this.corpseSleeping = false;
    this.lodAccumDt = 0;
    this.setOpacity(1);
    this.applyShadowCasting(this.shadowEnabledDesired);
    this.clearWounds();
    this.root.visible = true;
    for (const s of this.smoothBones) s.q = null;
    this.activeDeathAction = null;
    this.transitionTo('patrol', 0.05);
    this.pickNextPatrolPoint();
  }

  private clearWounds() {
    for (let i = 0; i < this.woundPool.length; i++) {
      const wm = this.woundPool[i];
      wm.visible = false;
      if (wm.parent) wm.parent.remove(wm);
    }
    this.woundCursor = 0;
  }

  public setWoundShade(shade: number) {
    this.woundEntryMat.color.setScalar(shade);
    this.woundExitMat.color.setScalar(shade);
  }

  /**
   * Attach a curved HD torn-flesh bullet crater directly onto the struck Mixamo bone so it
   * moves organically with every animation frame, recoil, fall & death pose (zero floating!).
   */
  public attachBulletWound(
    zone: ZombieHitZone,
    boneIdx: number,
    outNormal: THREE.Vector3,
    isExit: boolean
  ) {
    const def = HIT_ZONE_DEFS[boneIdx];
    if (!def) return;
    const bone = this.bones[def.boneA] ?? this.bones['Spine2'] ?? this.hips;
    if (!bone) return;

    bone.updateWorldMatrix(true, false);
    const sphere = this.hitSpheres[boneIdx];
    if (!sphere || sphere.radius <= 0) return;

    // Pull smoothly from hitbox sphere onto real anatomical skin/cloth surface radius
    const lift = isExit ? 0.010 : 0.008;
    _vWoundPos.copy(sphere.center).addScaledVector(outNormal, def.surfaceRadius + lift);

    // Orient decal outward along hit normal with subtle random roll (keeps blood drips mostly downward)
    _qWoundWorld.setFromUnitVectors(_vWoundFwd, outNormal);
    _qWoundRoll.setFromAxisAngle(_vWoundFwd, (Math.random() - 0.5) * 0.72);
    _qWoundWorld.multiply(_qWoundRoll);

    // Convert world transform cleanly into bone local space (handles FBX centimeter bone scale!)
    bone.worldToLocal(_vWoundLocal.copy(_vWoundPos));
    bone.getWorldQuaternion(_qWoundBoneInv).invert();
    _qWoundWorld.premultiply(_qWoundBoneInv);
    bone.getWorldScale(_vWoundScale);
    const avgScale = Math.max(0.0001, (_vWoundScale.x + _vWoundScale.y + _vWoundScale.z) / 3);

    let worldDiam =
      zone === 'head'
        ? isExit ? 0.24 : 0.16
        : zone === 'chest' || zone === 'belly'
          ? isExit ? 0.29 : 0.19
          : isExit ? 0.17 : 0.125;
    worldDiam *= 0.88 + Math.random() * 0.28;

    const wm = this.woundPool[this.woundCursor % this.woundPool.length];
    this.woundCursor++;
    if (wm.parent !== bone) {
      bone.add(wm);
    }
    wm.material = isExit ? this.woundExitMat : this.woundEntryMat;
    wm.position.copy(_vWoundLocal);
    wm.quaternion.copy(_qWoundWorld);
    wm.scale.setScalar(worldDiam / avgScale);
    wm.visible = true;
  }

  private setOpacity(alpha: number) {
    const a = THREE.MathUtils.clamp(alpha, 0, 1);
    for (const m of this.materials) {
      const needTrans = a < 0.995;
      if (m.transparent !== needTrans) {
        m.transparent = needTrans;
        m.depthWrite = !needTrans;
        m.needsUpdate = true;
      }
      m.opacity = a;
    }
    this.woundEntryMat.opacity = a;
    this.woundExitMat.opacity = a;
    this.shadowMat.opacity = 0.65 * a;
  }

  private recordUndo(bone: THREE.Object3D) {
    let entry = this.undoPool[this.undoCount];
    if (!entry) {
      entry = { bone, quat: new THREE.Quaternion() };
      this.undoPool.push(entry);
    } else {
      entry.bone = bone;
    }
    entry.quat.copy(bone.quaternion);
    this.undoCount++;
  }

  private restoreUndo() {
    while (this.undoCount > 0) {
      this.undoCount--;
      const entry = this.undoPool[this.undoCount];
      entry.bone.quaternion.copy(entry.quat);
    }
    if (this.hasSavedHipsPos && this.hips) {
      this.hips.position.copy(this.savedHipsPos);
      this.hasSavedHipsPos = false;
    }
  }

  private pushRot(bone: THREE.Object3D | undefined, rx: number, ry: number, rz: number) {
    if (!bone) return;
    this.recordUndo(bone);
    _qTmp.setFromEuler(_eTmp.set(rx, ry, rz));
    bone.quaternion.multiply(_qTmp);
  }

  private aimBone(boneName: string, childName: string, wx: number, wy: number, wz: number, weight = 1) {
    const bone = this.bones[boneName];
    const child = this.bones[childName];
    if (!bone || !child || weight <= 0.001) return;
    this.recordUndo(bone);
    _qOrigin.copy(bone.quaternion);
    bone.updateWorldMatrix(true, true);
    bone.getWorldPosition(_vA);
    child.getWorldPosition(_vB);
    _vC.copy(_vB).sub(_vA);
    if (_vC.lengthSq() < 1e-6) return;
    _vC.normalize();
    _vD.set(wx, wy, wz);
    if (_vD.lengthSq() < 1e-6) return;
    _vD.normalize();

    _qWorld.setFromUnitVectors(_vC, _vD);
    bone.parent!.getWorldQuaternion(_qParent);
    _qParentInv.copy(_qParent).invert();
    _qTarget.copy(bone.quaternion).premultiply(_qParent).premultiply(_qWorld).premultiply(_qParentInv);

    if (weight < 0.999) {
      bone.quaternion.copy(_qOrigin).slerp(_qTarget, weight);
    } else {
      bone.quaternion.copy(_qTarget);
    }
  }

  private curlFingers(side: 'Left' | 'Right', amt: number) {
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky'] as const) {
      for (let i = 1; i <= 3; i++) {
        this.pushRot(this.bones[`${side}Hand${f}${i}`], amt, 0, 0);
      }
    }
  }

  /** Planted 2-bone leg IK so feet stay glued to the ground when crouching/recoil-bending (zero GC!). */
  private dropHipsWithLegIK(dy: number, dz: number) {
    if (!this.hips || dy < 0.002 || this.legIkPool.length === 0) return;
    this.hips.updateWorldMatrix(true, true);

    for (let i = 0; i < this.legIkPool.length; i++) {
      const k = this.legIkPool[i];
      k.thigh.getWorldPosition(_vLegA);
      k.calf.getWorldPosition(_vLegB);
      k.foot.getWorldPosition(_vLegC);
      k.footPos.copy(_vLegC);
      k.foot.getWorldQuaternion(k.footRot);
      k.l1 = _vLegA.distanceTo(_vLegB);
      k.l2 = _vLegB.distanceTo(_vLegC);
    }

    this.savedHipsPos.copy(this.hips.position);
    this.hasSavedHipsPos = true;
    this.hips.position.y -= dy / this.worldScaleY;
    this.hips.position.z += dz / this.worldScaleY;
    this.hips.updateWorldMatrix(true, true);

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    for (let i = 0; i < this.legIkPool.length; i++) {
      const k = this.legIkPool[i];
      k.thigh.getWorldPosition(_vA);
      _vB.copy(k.footPos).sub(_vA);
      const maxReach = (k.l1 + k.l2) * 0.996;
      const d = Math.max(0.05, Math.min(_vB.length(), maxReach));
      _vC.copy(_vB).normalize();

      _vFwd.set(sinY, 0, cosY);
      _vFwd.addScaledVector(_vC, -_vFwd.dot(_vC));
      if (_vFwd.lengthSq() < 1e-5) _vFwd.set(sinY, 0, cosY);
      _vFwd.normalize();

      const x = (k.l1 * k.l1 - k.l2 * k.l2 + d * d) / (2 * d);
      const y = Math.sqrt(Math.max(0, k.l1 * k.l1 - x * x));
      _vKnee.copy(_vC).multiplyScalar(x).addScaledVector(_vFwd, y);
      _vRem.copy(k.footPos).sub(_vA).sub(_vKnee);

      this.aimBone(`${k.side}UpLeg`, `${k.side}Leg`, _vKnee.x, _vKnee.y, _vKnee.z);
      this.aimBone(`${k.side}Leg`, `${k.side}Foot`, _vRem.x, _vRem.y, _vRem.z);

      this.recordUndo(k.foot);
      k.foot.updateWorldMatrix(true, false);
      k.foot.parent!.getWorldQuaternion(_qParent);
      k.foot.quaternion.copy(_qParent.invert().multiply(k.footRot));
    }
  }

  /** Capsule self-collision pushout (single pass, pre-allocated pool — zero GC churn). */
  private preventArmClipping() {
    if (!this.hips || this.capsulePool.length === 0) return;
    this.model.updateMatrixWorld(true);
    let capIdx = 0;
    for (let i = 0; i < BODY_CAPSULE_PAIRS.length; i++) {
      const [na, nb, r] = BODY_CAPSULE_PAIRS[i];
      const ba = this.bones[na];
      const bb = this.bones[nb];
      if (!ba || !bb) continue;
      ba.getWorldPosition(_vA);
      bb.getWorldPosition(_vB);
      const cap = this.capsulePool[capIdx++];
      cap.ax = _vA.x;
      cap.ay = _vA.y;
      cap.az = _vA.z;
      cap.bx = _vB.x;
      cap.by = _vB.y;
      cap.bz = _vB.z;
      cap.r = r;
    }

    const pushJoint = (bone: THREE.Object3D, sideSign: number, p: THREE.Vector3, jointRadius: number) => {
      for (let i = 0; i < capIdx; i++) {
        const cap = this.capsulePool[i];
        _vA.set(cap.ax, cap.ay, cap.az);
        _vB.set(cap.bx, cap.by, cap.bz);
        _vC.copy(_vB).sub(_vA);
        const lenSq = Math.max(1e-6, _vC.lengthSq());
        const t = THREE.MathUtils.clamp(_vD.copy(p).sub(_vA).dot(_vC) / lenSq, 0, 1);
        _vClosest.copy(_vA).addScaledVector(_vC, t);
        _vOut.copy(p).sub(_vClosest);
        const dist = _vOut.length();
        const minDist = cap.r + jointRadius;
        if (dist < minDist) {
          if (dist < 0.02) {
            _vOut.set(sideSign * Math.cos(this.yaw), 0.1, -sideSign * Math.sin(this.yaw));
          }
          _vOut.normalize();
          _vE.copy(_vClosest).addScaledVector(_vOut, minDist);
          bone.getWorldPosition(_vA);
          _vB.copy(p).sub(_vA);
          _vC.copy(_vE).sub(_vA);
          if (_vB.lengthSq() > 1e-6 && _vC.lengthSq() > 1e-6) {
            this.recordUndo(bone);
            _qWorld.setFromUnitVectors(_vB.normalize(), _vC.normalize());
            bone.parent!.getWorldQuaternion(_qParent);
            _qParentInv.copy(_qParent).invert();
            bone.quaternion.premultiply(_qParent).premultiply(_qWorld).premultiply(_qParentInv);
            bone.updateWorldMatrix(false, true);
          }
          return;
        }
      }
    };

    for (const side of ['Left', 'Right'] as const) {
      const sign = side === 'Left' ? 1 : -1;
      const arm = this.bones[`${side}Arm`];
      const fore = this.bones[`${side}ForeArm`];
      const hand = this.bones[`${side}Hand`];
      if (!arm || !fore || !hand) continue;
      fore.getWorldPosition(_vD);
      pushJoint(arm, sign, _vD, 0.042);
      hand.getWorldPosition(_vD);
      pushJoint(fore, sign, _vD, 0.036);
    }
  }

  /** Critically-damped bone smoothing (`luwes`) with zero per-frame allocations. */
  private applySmoothBones(dt: number) {
    const fastMul = this.hitTimer < 1.2 || this.state === 'dead' ? 1.85 : 1.0;
    for (let i = 0; i < this.smoothBones.length; i++) {
      const entry = this.smoothBones[i];
      _qSave.copy(entry.bone.quaternion);
      if (!entry.q) {
        entry.q = _qSave.clone();
      } else {
        const alpha = 1 - Math.exp(-dt * entry.speed * fastMul);
        entry.q.slerp(_qSave, alpha);
      }
      this.recordUndo(entry.bone);
      entry.bone.quaternion.copy(entry.q);
    }
  }

  private applyProceduralLayers(dt: number) {
    const t = this.animTime;
    const isDead = this.state === 'dead';
    const isRising = this.state === 'rising';

    // Subtle organic breathing + eerie locked-on head gaze + wounded hunch & tremor
    if (!isDead) {
      const breath = Math.sin(t * 1.9);
      const sway = Math.sin(t * 0.72);
      const woundedFactor = this.hp < 55 ? Math.min(1, (55 - this.hp) / 40) : 0;
      const tremor = woundedFactor > 0.05 ? Math.sin(t * 21) * 0.018 * woundedFactor : 0;
      this.pushRot(this.bones['Spine'], breath * 0.025 + 0.1 * woundedFactor, sway * 0.035, tremor);
      // Eerie active gaze tracking straight toward player (capped naturally at ±38°)
      this.pushRot(
        this.bones['Neck'],
        this.headLookPitch * 0.35 - 0.05 * woundedFactor,
        this.headLookYaw * 0.38,
        0
      );
      this.pushRot(
        this.bones['Head'],
        breath * 0.02 + this.headLookPitch * 0.65,
        sway * 0.06 + this.headLookYaw * 0.62,
        sway * 0.04 + tremor * 1.4
      );
      this.pushRot(this.bones['LeftArm'], breath * 0.032, 0, sway * 0.025);
      this.pushRot(this.bones['RightArm'], breath * 0.032, 0, -sway * 0.025);
      for (const [side, ph] of [
        ['Left', 0],
        ['Right', 2.2],
      ] as const) {
        const w1 = Math.sin(t * 1.35 + ph);
        const w2 = Math.sin(t * 2.25 + ph * 1.7);
        this.pushRot(this.bones[`${side}ForeArm`], 0, 0.04 * w1, 0);
        this.pushRot(this.bones[`${side}Hand`], 0.06 * w2, 0, 0.05 * w1);
        this.curlFingers(side, 0.14 + 0.07 * Math.sin(t * 1.8 + ph) + 0.12 * woundedFactor);
      }
    }

    // Archetype locomotion character overlays (limper / twitcher / stalker)
    if (this.state === 'patrol' || (this.state === 'chase' && (this.crippled || this.archetype === 'limper'))) {
      const tremor = Math.sin(t * 34) * 0.6 + Math.sin(t * 21) * 0.4;
      const sway = Math.sin(t * 3.1);
      if (this.crippled || this.archetype === 'limper') {
        const p = Math.sin(t * 3.4);
        this.pushRot(this.bones['Spine'], 0.16, 0.08 * p, 0.13 + 0.09 * p);
        this.pushRot(this.bones['Spine1'], 0.12, 0, 0.07);
        this.pushRot(this.bones['Neck'], 0, 0, -0.16);
        this.pushRot(this.bones['Head'], 0.1 + 0.05 * p, 0.09 * sway, -0.22);
        this.curlFingers('Right', 0.65);
      } else if (this.archetype === 'twitcher') {
        const twitch = Math.pow(Math.max(0, Math.sin(t * 4.3) * Math.sin(t * 1.9 + 1)), 3);
        this.pushRot(this.bones['Spine'], 0.12, 0.1 * sway + 0.16 * twitch, 0.05 * tremor * twitch);
        this.pushRot(this.bones['Head'], -0.06 + 0.06 * tremor * twitch, 0.34 * twitch * Math.sign(sway || 1), 0.22 * sway);
      } else {
        this.pushRot(this.bones['Spine'], 0.18, 0.07 * sway, 0);
        this.pushRot(this.bones['Spine1'], 0.12, 0.05 * sway, 0);
        this.pushRot(this.bones['Head'], -0.14, 0.18 * Math.sin(t * 1.2), 0.06 * sway);
      }
    }

    // Struggle tremor while rising back from the dead (`usaha`)
    if (isRising && this.riseTimer >= 0) {
      const diam = Math.max(0, Math.sin(Math.min(1, this.riseTimer / 1.0) * Math.PI));
      const x = Math.max(0, this.riseTimer - 1.0);
      const w = Math.max(diam, Math.min(1, x * 2) * Math.max(0, 1 - x / 2.8));
      const g = Math.sin(this.riseTimer * 26) * 0.6 + Math.sin(this.riseTimer * 17) * 0.4;
      const l = Math.sin(this.riseTimer * 4);
      this.pushRot(this.bones['Spine1'], 0.05 * l * w, 0.05 * g * w, 0);
      this.pushRot(this.bones['Head'], 0.08 * l * w, 0.13 * l * w, 0.09 * g * w);
      this.curlFingers('Left', 0.28 * (1 + g) * w);
      this.curlFingers('Right', 0.28 * (1 + g) * w);
    }

    // Alert scream upper-body arch
    if (this.state === 'alert') {
      this.screamTimer += dt;
      const w = smoothstep(this.screamTimer / 0.2) * (1 - smoothstep((this.screamTimer - 1.2) / 0.55));
      this.pushRot(this.bones['Spine'], -0.12 * w, 0, Math.sin(t * 16) * 0.025 * w);
      this.pushRot(this.bones['Head'], -0.16 * w, Math.sin(t * 21) * 0.05 * w, 0);
    }

    // Visceral directional gunshot recoil with planted 2-bone leg IK!
    if (this.hitTimer < 1.15 && !isDead) {
      this.hitTimer += dt;
      const x = this.hitTimer;
      const impulse =
        x <= 0 ? 0 : x < 0.085 ? Math.sin((x / 0.085) * (Math.PI / 2)) : Math.exp(-(x - 0.085) * 6.4) * Math.cos((x - 0.085) * 6.2);
      const decay = 1 - smoothstep((x - 0.45) / 0.7);
      const w = Math.max(0, impulse) * decay;

      if (this.hitZone === 'head') {
        this.pushRot(this.bones['Spine2'], -0.18 * w, 0.08 * w, 0);
        this.pushRot(this.bones['Neck'], -0.35 * w, 0.14 * w, 0);
        this.pushRot(this.bones['Head'], -0.62 * w, 0.26 * w, 0.18 * w);
      } else if (this.hitZone === 'belly') {
        if (this.state === 'idle' || this.state === 'patrol' || this.state === 'hit') {
          this.dropHipsWithLegIK(0.11 * w, -0.07 * w);
        }
        this.pushRot(this.bones['Spine'], 0.28 * w, 0, 0);
        this.pushRot(this.bones['Spine1'], 0.24 * w, 0, 0);
        this.pushRot(this.bones['Head'], 0.16 * w, 0, 0);
      } else if (this.hitZone === 'leg') {
        if (this.state === 'idle' || this.state === 'patrol' || this.state === 'hit') {
          this.dropHipsWithLegIK(0.22 * w, -0.04 * w);
        }
        this.pushRot(this.bones['Spine'], 0.16 * w, 0, 0.12 * w);
        this.pushRot(this.bones['Head'], 0.08 * w, 0, -0.14 * w);
      } else if (this.hitZone === 'arm') {
        this.pushRot(this.bones['Spine'], 0.05 * w, -0.22 * w, 0);
        this.pushRot(this.bones['Spine2'], 0.04 * w, -0.22 * w, -0.06 * w);
        this.pushRot(this.bones['Head'], 0.05 * w, -0.18 * w, 0);
      } else {
        // chest impact snap back
        this.pushRot(this.bones['Spine'], -0.16 * w, 0.06 * w, 0);
        this.pushRot(this.bones['Spine2'], -0.26 * w, 0.08 * w, 0);
        this.pushRot(this.bones['Head'], 0.18 * w, 0, 0);
      }
    }

    this.applySmoothBones(dt);
    if (!isDead) {
      this.preventArmClipping();
    }
  }

  private snapToGroundImmediate() {
    this.model.updateMatrixWorld(true);
    let minY = Infinity;
    for (const n of GROUND_FOOT_BONES) {
      const b = this.bones[n];
      if (!b) continue;
      b.getWorldPosition(_vA);
      if (_vA.y < minY) minY = _vA.y;
    }
    if (Number.isFinite(minY)) {
      this.groundYOffset = -minY + 0.025;
      this.model.position.y = this.groundYOffset;
      this.groundedReady = true;
    }
  }

  /** Dynamically ground feet while alive or lowest torso bone while collapsed (reuses matrix world!). */
  private clampToGround(dt: number) {
    this.model.updateMatrixWorld(true);
    const list = this.state === 'dead' || this.state === 'rising' ? GROUND_BODY_BONES : GROUND_FOOT_BONES;
    let minY = Infinity;
    for (const n of list) {
      const b = this.bones[n];
      if (!b) continue;
      b.getWorldPosition(_vA);
      if (_vA.y < minY) minY = _vA.y;
    }
    if (!Number.isFinite(minY)) return;

    const clearance = this.state === 'dead' ? 0.055 : 0.022;
    const error = minY - clearance;
    const targetOffset = this.groundYOffset - error;
    const prevY = this.groundYOffset;
    if (!this.groundedReady) {
      this.groundYOffset = targetOffset;
      this.groundedReady = true;
    } else {
      this.groundYOffset = THREE.MathUtils.damp(this.groundYOffset, targetOffset, 16, dt);
    }
    this.model.position.y = this.groundYOffset;
    if (Math.abs(this.groundYOffset - prevY) > 0.002) {
      this.model.updateMatrixWorld(true);
    }

    // Anchor soft contact shadow directly underneath animated Hips world X/Z
    if (this.hips) {
      this.hips.getWorldPosition(_vA);
      this.shadowMesh.position.x = _vA.x - this.root.position.x;
      this.shadowMesh.position.z = _vA.z - this.root.position.z;
      const spread = this.state === 'dead' ? 1.55 : this.state === 'rising' ? 1.3 : 1.0;
      const curScale = this.shadowMesh.scale.x;
      const nextScale = THREE.MathUtils.damp(curScale, spread, 5, dt);
      this.shadowMesh.scale.set(nextScale, nextScale * (this.state === 'dead' ? 1.25 : 1.0), 1);
    }
  }

  private updateHitSpheres() {
    for (let i = 0; i < HIT_ZONE_DEFS.length; i++) {
      const def = HIT_ZONE_DEFS[i];
      const ba = this.bones[def.boneA];
      const slot = this.hitSpheres[i];
      if (!ba) {
        slot.radius = 0;
        continue;
      }
      ba.getWorldPosition(_vA);
      if (def.boneB && this.bones[def.boneB]) {
        this.bones[def.boneB].getWorldPosition(_vB);
        slot.center.copy(_vA).add(_vB).multiplyScalar(0.5);
      } else {
        slot.center.copy(_vA);
      }
      slot.radius = def.radius;
      slot.zone = def.zone;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    obstacles: ReadonlyArray<ObstacleBox>,
    others: ReadonlyArray<ZombieActor>,
    mapHalfSize: number,
    onPlayerBump: (pushX: number, pushZ: number) => void,
    onBloodDrip?: (x: number, z: number, scale: number) => void,
    listenerYaw = 0
  ) {
    this.animTime += dt;
    this.stateTimer += dt;
    this.groanCooldown -= dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.lastListenerYaw = listenerYaw;
    this.lastPlayerX = playerPos.x;
    this.lastPlayerZ = playerPos.z;

    // Subtle crisp hit flash on mesh materials
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      const emissiveAmt = Math.max(0, this.hitFlashTimer / 0.08) * 0.35;
      for (const m of this.materials) {
        m.emissive.setRGB(emissiveAmt, emissiveAmt * 0.12, emissiveAmt * 0.12);
      }
    }

    // Delayed lethal collapse for snappy head/body whip feel
    if (this.pendingDeath && this.state !== 'dead') {
      this.pendingDeathDelay -= dt;
      if (this.pendingDeathDelay <= 0) {
        this.pendingDeath = false;
        this.transitionTo('dead', 0.14);
      }
    }

    const toPx = playerPos.x - this.pos.x;
    const toPz = playerPos.z - this.pos.z;
    const distToPlayer = Math.hypot(toPx, toPz);
    const dirX = distToPlayer > 0.001 ? toPx / distToPlayer : 0;
    const dirZ = distToPlayer > 0.001 ? toPz / distToPlayer : 1;

    // Chain-alert nearby horde zombies naturally when this zombie screams
    if (this.screamNotified.active) {
      this.screamNotified.active = false;
      for (let i = 0; i < others.length; i++) {
        const other = others[i];
        if (other === this || !other.isAlive) continue;
        const d = Math.hypot(other.pos.x - this.pos.x, other.pos.z - this.pos.z);
        if (d < 13.5) {
          other.queueDelayedAlert(0.28 + Math.random() * 0.48);
        }
      }
    }
    if (this.pendingAlertDelay >= 0) {
      this.pendingAlertDelay -= dt;
      if (this.pendingAlertDelay <= 0) {
        this.pendingAlertDelay = -1;
        if (this.state === 'idle' || this.state === 'patrol') {
          this.transitionTo('alert', 0.24);
          this.playVocal('alert', distToPlayer);
        }
      }
    }

    // Smooth active head-look gaze toward player when within 16m
    let goalHeadYaw = 0;
    let goalHeadPitch = 0;
    if (this.state !== 'dead' && this.state !== 'rising' && distToPlayer < 16.5) {
      const playerBearing = Math.atan2(dirX, dirZ);
      goalHeadYaw = THREE.MathUtils.clamp(wrapAngleDiff(playerBearing, this.yaw), -0.66, 0.66);
      goalHeadPitch = THREE.MathUtils.clamp((1.45 - 1.55) / Math.max(2.0, distToPlayer), -0.18, 0.14);
    }
    this.headLookYaw = THREE.MathUtils.damp(this.headLookYaw, goalHeadYaw, 5.5, dt);
    this.headLookPitch = THREE.MathUtils.damp(this.headLookPitch, goalHeadPitch, 5.0, dt);

    // Subtle blood drip trail left behind wounded zombies as they stalk you
    if (onBloodDrip && this.state !== 'dead' && this.hp < 55) {
      this.bloodDripCooldown -= dt;
      if (this.bloodDripCooldown <= 0) {
        const speed = Math.hypot(this.vel.x, this.vel.z);
        this.bloodDripCooldown = speed > 0.4 ? 0.58 + Math.random() * 0.45 : 1.15 + Math.random() * 0.55;
        onBloodDrip(
          this.pos.x + (Math.random() - 0.5) * 0.18,
          this.pos.z + (Math.random() - 0.5) * 0.18,
          0.42 + Math.random() * 0.26
        );
      }
    }

    // 1. Restore clean skeleton quaternions BEFORE AnimationMixer updates
    this.restoreUndo();

    // 2. Drive high-level zombie AI state machine
    let moveSpeedTarget = 0;
    let moveGoalX = 0;
    let moveGoalZ = 0;
    let targetYaw = this.yaw;

    if (this.state === 'dead') {
      if (this.killedByHeadshot) {
        // Headshot kills stay down longer, then dissolve smoothly and respawn cleanly
        if (this.stateTimer > 9.0) {
          this.fadeOpacity = Math.max(0, 1 - (this.stateTimer - 9.0) / 1.8);
          this.setOpacity(this.fadeOpacity);
          if (this.stateTimer >= 11.2) {
            this.resetFresh();
          }
        }
      } else if (this.stateTimer > 7.5 && distToPlayer > 3.2) {
        // Non-headshot downed zombie eerily drags itself back up!
        this.startRising();
      }
    } else if (this.state === 'rising') {
      this.riseTimer += dt;
      const dur = Math.max(2.6, this.activeDeathDuration * 1.15);
      const x = THREE.MathUtils.clamp((this.riseTimer - 0.85) / dur, 0, 1);
      const eased = x * x * (3 - 2 * x) * 0.65 + (x - Math.sin(4 * Math.PI * x) / (4 * Math.PI * 1.6)) * 0.35;
      if (this.activeDeathAction) {
        this.activeDeathAction.time = this.activeDeathDuration * (1 - eased);
      }
      targetYaw = Math.atan2(dirX, dirZ);
      if (x >= 1) {
        this.riseTimer = -1;
        this.transitionTo('idle', 0.55);
      }
    } else if (this.state === 'hit') {
      const hitDur = this.hitZone === 'head' ? 0.36 : 0.44;
      targetYaw = Math.atan2(dirX, dirZ);
      if (this.stateTimer >= hitDur) {
        if (distToPlayer < 2.15) this.transitionTo('attack', 0.22);
        else this.transitionTo('chase', 0.28);
      }
    } else if (this.state === 'alert') {
      targetYaw = Math.atan2(dirX, dirZ);
      const screamDur = Math.min(1.5, this.actions.scream.getClip().duration * 0.6);
      if (this.stateTimer >= screamDur) {
        this.transitionTo('chase', 0.3, true);
      }
    } else if (this.state === 'attack') {
      targetYaw = Math.atan2(dirX, dirZ);
      this.attackLungeTimer += dt;
      const lungePulse = Math.sin(this.attackLungeTimer * 4.4);
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 1.55 + Math.random() * 0.45;
        this.playVocal('attack', distToPlayer, true);
      }
      if (distToPlayer > 2.55) {
        this.transitionTo('chase', 0.3, true);
      } else if (distToPlayer > 1.34) {
        // Fan out slightly to left/right flank slots + rhythmic lunge surge during attack reach!
        const ang = Math.atan2(this.pos.x - playerPos.x, this.pos.z - playerPos.z);
        const slotX = playerPos.x + Math.sin(ang + this.flankAngle * 0.35) * 1.24;
        const slotZ = playerPos.z + Math.cos(ang + this.flankAngle * 0.35) * 1.24;
        const sdx = slotX - this.pos.x;
        const sdz = slotZ - this.pos.z;
        const sd = Math.hypot(sdx, sdz);
        if (sd > 0.08) {
          const baseAtkSpd = this.crippled ? 0.52 : 0.92;
          moveSpeedTarget = baseAtkSpd * (lungePulse > 0.25 ? 1.42 : 0.68);
          moveGoalX = sdx / sd;
          moveGoalZ = sdz / sd;
        }
      }
    } else if (this.state === 'chase') {
      targetYaw = Math.atan2(dirX, dirZ);
      if (distToPlayer < 1.95) {
        this.attackLungeTimer = 0;
        this.attackCooldown = Math.min(this.attackCooldown, 0.08);
        this.transitionTo('attack', 0.2, true);
      } else if (distToPlayer > 28) {
        this.transitionTo('patrol', 0.45, true);
        this.pickNextPatrolPoint();
      } else {
        // Approach subtle flank slot when closing within 5.5m so the horde surrounds instead of queuing single-file
        if (distToPlayer < 5.5 && Math.abs(this.flankAngle) > 0.01) {
          const slotDist = 1.45;
          const baseAng = Math.atan2(-dirX, -dirZ) + this.flankAngle;
          const sx = playerPos.x + Math.sin(baseAng) * slotDist - this.pos.x;
          const sz = playerPos.z + Math.cos(baseAng) * slotDist - this.pos.z;
          const sl = Math.hypot(sx, sz);
          if (sl > 0.1) {
            moveGoalX = sx / sl;
            moveGoalZ = sz / sl;
          } else {
            moveGoalX = dirX;
            moveGoalZ = dirZ;
          }
        } else {
          moveGoalX = dirX;
          moveGoalZ = dirZ;
        }
        const woundSlow = this.hp < 55 ? 0.86 : 1.0;
        if (this.crippled || this.archetype === 'limper') {
          moveSpeedTarget = 1.15 * woundSlow;
          this.currentAction.timeScale = (0.85 + Math.sin(this.animTime * 3.4) * 0.22) * woundSlow;
        } else if (this.archetype === 'twitcher') {
          moveSpeedTarget = 2.65 * woundSlow;
          this.currentAction.timeScale = 1.24 * woundSlow;
        } else {
          moveSpeedTarget = 2.2 * woundSlow;
          this.currentAction.timeScale = 1.0 * woundSlow;
        }
        if (this.groanCooldown <= 0) {
          this.groanCooldown = 3.8 + Math.random() * 4.5;
          this.playVocal('chase', distToPlayer);
        }
      }
    } else if (this.state === 'patrol') {
      if (distToPlayer < 14.5) {
        this.transitionTo('alert', 0.24);
        this.screamNotified.active = true;
        this.playVocal('alert', distToPlayer);
      } else {
        const pdx = this.patrolTarget.x - this.pos.x;
        const pdz = this.patrolTarget.z - this.pos.z;
        const pdist = Math.hypot(pdx, pdz);
        if (pdist < 0.7 || this.stateTimer > 12) {
          this.transitionTo('idle', 0.45);
        } else {
          moveGoalX = pdx / pdist;
          moveGoalZ = pdz / pdist;
          moveSpeedTarget = this.crippled || this.archetype === 'limper' ? 0.65 : 0.78;
          this.currentAction.timeScale = 0.88;
          targetYaw = Math.atan2(moveGoalX, moveGoalZ);
          if (this.groanCooldown <= 0) {
            this.groanCooldown = 5.5 + Math.random() * 6.0;
            this.playVocal('patrol', distToPlayer);
          }
        }
      }
    } else if (this.state === 'idle') {
      if (distToPlayer < 14.0) {
        this.transitionTo('alert', 0.24);
        this.playVocal('alert', distToPlayer);
      } else if (this.stateTimer > 3.2 + (this.id % 3) * 0.9) {
        this.pickNextPatrolPoint();
        this.transitionTo('patrol', 0.42);
      } else if (this.groanCooldown <= 0) {
        this.groanCooldown = 5.2 + Math.random() * 5.5;
        this.playVocal('idle', distToPlayer);
      }
    }

    // 3. Smooth steering around obstacles + zombie-to-zombie separation (no stacking/clipping!)
    if (moveSpeedTarget > 0.01) {
      let steerX = moveGoalX;
      let steerZ = moveGoalZ;

      // Repulsion from shooting boards so zombies walk naturally around them
      for (const b of obstacles) {
        const closestX = THREE.MathUtils.clamp(this.pos.x, b.centerX - b.halfW, b.centerX + b.halfW);
        const closestZ = THREE.MathUtils.clamp(this.pos.z, b.centerZ - b.halfD, b.centerZ + b.halfD);
        const dx = this.pos.x - closestX;
        const dz = this.pos.z - closestZ;
        const d = Math.hypot(dx, dz);
        if (d < 1.35 && d > 0.001) {
          const push = (1.35 - d) * 1.4;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
          // Tangential slide so zombies never stall dead-center behind a board
          const sideSign = this.pos.x >= b.centerX ? 1 : -1;
          steerX += sideSign * 0.65 * (1 - d / 1.35);
        }
      }

      // Soft separation from other zombies
      for (const other of others) {
        if (other === this || other.state === 'dead') continue;
        const dx = this.pos.x - other.pos.x;
        const dz = this.pos.z - other.pos.z;
        const d = Math.hypot(dx, dz);
        const minSep = 0.88;
        if (d < minSep && d > 0.001) {
          const f = (minSep - d) * 2.1;
          steerX += (dx / d) * f;
          steerZ += (dz / d) * f;
        }
      }

      const sl = Math.hypot(steerX, steerZ);
      if (sl > 0.001) {
        steerX /= sl;
        steerZ /= sl;
      }
      targetYaw = Math.atan2(steerX, steerZ);

      this.vel.x = THREE.MathUtils.damp(this.vel.x, steerX * moveSpeedTarget, 5.2, dt);
      this.vel.z = THREE.MathUtils.damp(this.vel.z, steerZ * moveSpeedTarget, 5.2, dt);
    } else {
      this.vel.x = THREE.MathUtils.damp(this.vel.x, 0, 7.5, dt);
      this.vel.z = THREE.MathUtils.damp(this.vel.z, 0, 7.5, dt);
    }

    // Match walk clip tempo cleanly to actual ground speed (plus uneven limp cadence) to eliminate foot sliding
    if (this.currentAction === this.actions.walk && this.baseWalkSpeed > 0.1) {
      const actualSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (actualSpeed > 0.05) {
        const speedRatio = THREE.MathUtils.clamp(actualSpeed / this.baseWalkSpeed, 0.52, 1.38);
        const limpMod =
          this.crippled || this.archetype === 'limper'
            ? 0.85 + Math.sin(this.animTime * 3.4) * 0.22
            : 1.0;
        this.currentAction.timeScale = speedRatio * limpMod;
      }
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // Hard collision resolve vs shooting boards (zero clipping guaranteed)
    const bodyR = 0.42;
    for (const b of obstacles) {
      const limX = b.halfW + bodyR;
      const limZ = b.halfD + bodyR;
      const dx = this.pos.x - b.centerX;
      const dz = this.pos.z - b.centerZ;
      if (Math.abs(dx) < limX && Math.abs(dz) < limZ) {
        if (limX - Math.abs(dx) > limZ - Math.abs(dz)) {
          this.pos.z = b.centerZ + (dz >= 0 ? limZ : -limZ);
        } else {
          this.pos.x = b.centerX + (dx >= 0 ? limX : -limX);
        }
      }
    }

    // Personal space collision vs player
    if (this.state !== 'dead') {
      const pdx = this.pos.x - playerPos.x;
      const pdz = this.pos.z - playerPos.z;
      const pd = Math.hypot(pdx, pdz);
      const minP = 1.02;
      if (pd < minP && pd > 0.001) {
        const nx = pdx / pd;
        const nz = pdz / pd;
        const overlap = minP - pd;
        this.pos.x += nx * overlap * 0.72;
        this.pos.z += nz * overlap * 0.72;
        onPlayerBump(-nx * overlap * 0.28, -nz * overlap * 0.28);
      }
    }

    // Clamp cleanly to arena bounds
    const maxPos = mapHalfSize + 1.0;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -maxPos, maxPos);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -maxPos, maxPos);

    // Smooth yaw turning (zero snapping!)
    const yawDiff = wrapAngleDiff(targetYaw, this.yaw);
    const turnRate = this.state === 'chase' || this.state === 'attack' ? 7.2 : 3.4;
    this.yaw += yawDiff * (1 - Math.exp(-turnRate * dt));

    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.yaw;
  }

  /** Re-apply hard obstacle/player bounds after pairwise zombie-vs-zombie separation solver runs. */
  public resolveConstraintsPostSep(
    playerPos: THREE.Vector3,
    obstacles: ReadonlyArray<ObstacleBox>,
    mapHalfSize: number
  ) {
    const bodyR = 0.44;
    for (const b of obstacles) {
      const limX = b.halfW + bodyR;
      const limZ = b.halfD + bodyR;
      const dx = this.pos.x - b.centerX;
      const dz = this.pos.z - b.centerZ;
      if (Math.abs(dx) < limX && Math.abs(dz) < limZ) {
        if (limX - Math.abs(dx) > limZ - Math.abs(dz)) {
          this.pos.z = b.centerZ + (dz >= 0 ? limZ : -limZ);
        } else {
          this.pos.x = b.centerX + (dx >= 0 ? limX : -limX);
        }
      }
    }
    const pdx = this.pos.x - playerPos.x;
    const pdz = this.pos.z - playerPos.z;
    const pd = Math.hypot(pdx, pdz);
    const minP = 1.02;
    if (pd < minP) {
      const nx = pd > 0.001 ? pdx / pd : Math.sin(this.flankAngle);
      const nz = pd > 0.001 ? pdz / pd : Math.cos(this.flankAngle);
      this.pos.x = playerPos.x + nx * minP;
      this.pos.z = playerPos.z + nz * minP;
    }
    const maxPos = mapHalfSize + 1.0;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -maxPos, maxPos);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -maxPos, maxPos);
    this.root.position.set(this.pos.x, 0, this.pos.z);
  }

  private applyShadowCasting(enabled: boolean) {
    for (let i = 0; i < this.bodyMeshes.length; i++) {
      if (this.bodyMeshes[i].castShadow !== enabled) {
        this.bodyMeshes[i].castShadow = enabled;
      }
    }
  }

  /**
   * AAA 3-tier skeletal animation LOD with staggered zombie scheduling:
   * - LOD 0 (60Hz): close in view (< 10.5m) or active reaction/collapse
   * - LOD 1 (30Hz): mid-range (10.5–19m) or close off-screen behind player
   * - LOD 2 (15Hz): far (> 19m) or behind camera (> 11m)
   * Motionless settled corpses sleep completely (0% CPU + shadow pass culled).
   */
  public updateSkeleton(
    dt: number,
    playerX = 0,
    playerZ = 0,
    camFwdX = 0,
    camFwdZ = -1
  ) {
    // 1. Sleep settled motionless corpses & drop shadow pass once faded or flat on dirt
    if (this.state === 'dead') {
      if (this.fadeOpacity < 0.25 || this.stateTimer >= 3.2) {
        this.applyShadowCasting(false);
      }
      if (this.stateTimer >= 3.5) {
        if (!this.corpseSleeping) {
          this.corpseSleeping = true;
          this.mixer.update(0);
          this.updateHitSpheres();
        }
        return;
      }
    } else {
      if (this.corpseSleeping) {
        this.corpseSleeping = false;
      }
      this.applyShadowCasting(this.shadowEnabledDesired);
    }

    // 2. Always run full 60Hz LOD 0 for active reactions & combat responsiveness
    const isUrgent =
      this.state === 'hit' ||
      this.state === 'attack' ||
      this.state === 'alert' ||
      this.state === 'rising' ||
      this.pendingDeath ||
      this.state === 'dead';

    this.lodTick = (this.lodTick + 1) & 3;
    this.lodAccumDt += dt;

    if (!isUrgent) {
      const dx = this.pos.x - playerX;
      const dz = this.pos.z - playerZ;
      const distSq = dx * dx + dz * dz;
      const dist = Math.sqrt(distSq);
      const dot = dist > 0.1 ? (dx * camFwdX + dz * camFwdZ) / dist : 1.0;
      const behind = dot < -0.18;

      if (distSq > 361 || (behind && distSq > 121)) {
        // LOD 2: 15Hz staggered across 4 frames (exact accumulated dt preserves speed!)
        if (this.lodTick !== 0) return;
      } else if (distSq > 110.25 || (behind && distSq > 36)) {
        // LOD 1: 30Hz staggered across 2 frames
        if ((this.lodTick & 1) !== 0) return;
      }
    }

    const stepDt = this.lodAccumDt;
    this.lodAccumDt = 0;

    if (this.state !== 'rising') {
      this.mixer.update(stepDt);
    } else {
      this.mixer.update(0);
    }
    this.applyProceduralLayers(stepDt);
    this.clampToGround(stepDt);
    this.updateHitSpheres();
  }

  public get isStandingSolid(): boolean {
    return this.state !== 'dead';
  }

  /** Realistic toned-down moist sheen: wounds stay damp & vivid while dark denim pants stay crisp and textured. */
  public setWetness(wetLevel: number) {
    if (Math.abs(wetLevel - this.appliedWetness) < 0.015) return;
    this.appliedWetness = wetLevel;
    for (let i = 0; i < this.materials.length; i++) {
      const m = this.materials[i];
      const isPants = Boolean(m.userData.isPants);
      if (isPants) {
        m.roughness = THREE.MathUtils.lerp(0.74, 0.50, wetLevel);
        m.metalness = THREE.MathUtils.lerp(0.01, 0.04, wetLevel);
        m.envMapIntensity = THREE.MathUtils.lerp(0.16, 0.32, wetLevel);
        m.color.copy(this.baseColors[i]).multiplyScalar(THREE.MathUtils.lerp(1.0, 0.88, wetLevel));
      } else {
        m.roughness = THREE.MathUtils.lerp(0.50, 0.28, wetLevel);
        m.metalness = THREE.MathUtils.lerp(0.02, 0.07, wetLevel);
        m.envMapIntensity = THREE.MathUtils.lerp(0.28, 0.56, wetLevel);
        m.color.copy(this.baseColors[i]).multiplyScalar(THREE.MathUtils.lerp(1.0, 0.90, wetLevel));
      }
    }
  }

  public setCastShadow(enabled: boolean) {
    this.shadowEnabledDesired = enabled;
    if (this.state === 'dead' && (this.fadeOpacity < 0.25 || this.stateTimer >= 3.2)) {
      this.applyShadowCasting(false);
    } else {
      this.applyShadowCasting(enabled);
    }
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.clearWounds();
    this.woundEntryMat.dispose();
    this.woundExitMat.dispose();
    this.shadowMat.dispose();
    for (const m of this.materials) {
      m.dispose();
    }
  }
}

export class ZombieHordeSystem {
  private readonly scene: THREE.Scene;
  private readonly shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly woundGeo: THREE.PlaneGeometry;
  private readonly woundEntryTex: THREE.CanvasTexture;
  private readonly woundExitTex: THREE.CanvasTexture;
  private readonly actors: ZombieActor[] = [];
  private disposed = false;
  private loaded = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.shadowTex = makeContactShadowTexture();
    this.woundGeo = createCurvedWoundGeometry();
    this.woundEntryTex = createZombieWoundDecalTexture(false);
    this.woundExitTex = createZombieWoundDecalTexture(true);
  }

  public async load(maxAniso: number, castShadow: boolean): Promise<void> {
    if (this.loaded || this.disposed) return;

    const fbxLoader = new FBXLoader();
    const loadObj = async (file: string) => {
      const buf = await fetchFbxBuffer(file);
      return fbxLoader.parse(buf, '');
    };

    try {
      // Load Ch10 base model + native clips in parallel first
      const [baseModel, walkRaw, screamRaw, d1, d2, d3, d4, d5, d6, d7] = await Promise.all([
        loadObj('ch10.bin'),
        loadObj('walk.bin'),
        loadObj('scream.bin'),
        loadObj('death1.bin'),
        loadObj('death2.bin'),
        loadObj('death3.bin'),
        loadObj('death4.bin'),
        loadObj('death5.bin'),
        loadObj('death6.bin'),
        loadObj('death7.bin'),
      ]);

      if (this.disposed) return;

      // Normalize height to realistic adult human (~1.82m)
      const box = new THREE.Box3().setFromObject(baseModel);
      const rawH = Math.max(0.01, box.max.y - box.min.y);
      const baseScale = 1.82 / rawH;
      baseModel.scale.setScalar(baseScale);
      baseModel.position.y = -box.min.y * baseScale;
      baseModel.updateMatrixWorld(true);

      // Upgrade materials to crisp PBR
      baseModel.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const mesh = o as THREE.Mesh;
          mesh.frustumCulled = false;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => upgradeZombieMaterial(m, maxAniso));
          } else if (mesh.material) {
            mesh.material = upgradeZombieMaterial(mesh.material, maxAniso);
          }
        }
      });

      // Gather bone metadata for native filtering & external world-space retargeting
      const boneNameMap: Record<string, string> = {};
      const targetBones: Array<{
        bone: THREE.Object3D;
        cleanName: string;
        worldQ: THREE.Quaternion;
        localQ: THREE.Quaternion;
      }> = [];
      let hips: THREE.Object3D | null = null;
      baseModel.traverse((o) => {
        if ((o as THREE.Bone).isBone) {
          const clean = o.name.replace(STRIP_PREFIX, '');
          boneNameMap[clean] = o.name;
          targetBones.push({
            bone: o,
            cleanName: clean,
            worldQ: o.getWorldQuaternion(new THREE.Quaternion()),
            localQ: o.quaternion.clone(),
          });
          if (clean === 'Hips') hips = o;
        }
      });

      const hipsLocalOffset = hips
        ? (hips as THREE.Object3D).getWorldPosition(new THREE.Vector3()).sub(baseModel.position)
        : new THREE.Vector3(0, 0.95, 0);

      // Compute exact base walk speed before stripping horizontal root motion
      let baseWalkSpeed = 1.15;
      const walkSrcClip = walkRaw.animations[0];
      if (walkSrcClip) {
        const posTrack = walkSrcClip.tracks.find((t) => t.name.endsWith('.position'));
        if (posTrack && posTrack.times.length >= 2) {
          const n = posTrack.times.length;
          const dz = Math.abs(posTrack.values[(n - 1) * 3 + 2] - posTrack.values[2]);
          const dur = Math.max(0.05, posTrack.times[n - 1] - posTrack.times[0]);
          baseWalkSpeed = Math.max(0.65, Math.min(2.2, (dz * baseScale) / dur));
        }
      }

      const nativeWalk = filterNativeClip(walkRaw.animations[0], boneNameMap, true, 'walk');
      const nativeScream = filterNativeClip(screamRaw.animations[0], boneNameMap, true, 'scream');
      const nativeDeaths = [d1, d2, d3, d4, d5, d6, d7].map((d, i) =>
        filterNativeClip(d.animations[0], boneNameMap, false, `death_${i + 1}`)
      );

      // Load & retarget only CLEAN forward-facing zombie clips (dropped broken run_fast.bin & hit_body.bin!)
      const [walkSlowObj, runStdObj, attackWalkObj, idleAgitatedObj] = await Promise.all([
        loadObj('walk_slow.bin').catch(() => null),
        loadObj('run_std.bin').catch(() => null),
        loadObj('attack_walk.bin').catch(() => null),
        loadObj('idle_agitated.bin').catch(() => null),
      ]);

      if (this.disposed) return;

      const retarget = (
        obj: THREE.Group | null,
        inPlace: boolean,
        name: string,
        tStart = 0,
        tEnd = -1,
        yawOffsetDeg = 0,
        fps = 22
      ) =>
        obj && hips
          ? retargetExternalClip(
              obj,
              targetBones,
              hips,
              hipsLocalOffset,
              baseModel.position,
              inPlace,
              name,
              tStart,
              tEnd,
              yawOffsetDeg,
              fps
            )
          : null;

      // Exact verified clean forward-facing mocap sub-windows (cuts startup parse & RAM by ~80%!):
      // - walk_slow.bin: t=18.0..25.0s, yaw offset +23° aligns diagonal mocap walk straight onto +Z
      // - run_std.bin: full 0.73s crisp forward sprint loop
      // - attack_walk.bin: t=10.5..16.5s (pure forward lunge/bite without spinning/wandering)
      // - idle_agitated.bin: t=0.0..6.2s (clean agitated idle breathing without turning away)
      const bundle: ZombieClipBundle = {
        model: baseModel,
        baseScale,
        baseWalkSpeed,
        clips: {
          scream: nativeScream,
          walk: nativeWalk,
          walkSlow: retarget(walkSlowObj, true, 'walk_slow', 18.0, 25.0, 23, 20),
          runStd: retarget(runStdObj, true, 'run_std', 0, -1, 0, 26),
          attackWalk: retarget(attackWalkObj, true, 'attack_walk', 10.5, 16.5, -4, 22),
          idleAgitated: retarget(idleAgitatedObj, true, 'idle_agitated', 0.0, 6.2, -5, 18),
          deaths: nativeDeaths,
        },
      };

      // Spawn 3 distinct zombies cleanly beyond the shooting boards (never overlapping boards/player)
      const spawns: Array<{ x: number; z: number; archetype: ZombieArchetype }> = [
        { x: -4.2, z: -13.5, archetype: 'limper' },
        { x: 0.4, z: -16.0, archetype: 'stalker' },
        { x: 4.5, z: -12.8, archetype: 'twitcher' },
      ];

      spawns.forEach((sp, i) => {
        const actor = new ZombieActor(
          i + 1,
          sp.archetype,
          bundle,
          sp.x,
          sp.z,
          this.shadowGeo,
          this.shadowTex,
          this.woundGeo,
          this.woundEntryTex,
          this.woundExitTex,
          castShadow
        );
        this.actors.push(actor);
        this.scene.add(actor.root);
      });

      this.loaded = true;
    } catch (err) {
      // Keep the rest of the 3D range playable even if a network request drops
      console.warn('Zombie horde failed to load:', err);
    }
  }

  public alertAllByGunshot(playerPos: THREE.Vector3) {
    for (const z of this.actors) {
      z.alertByGunshot(playerPos);
    }
  }

  private readonly _rayCenter = new THREE.Vector3();
  private readonly _rayPoint = new THREE.Vector3();
  private readonly _rayNormal = new THREE.Vector3();

  /** Fast zero-GC ray-vs-bone-tracked-spheres check with bulletproof point-blank (inside-sphere) hit detection. */
  public raycast(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    minDist = 0
  ): {
    actor: ZombieActor;
    zone: ZombieHitZone;
    boneIdx: number;
    t: number;
    point: THREE.Vector3;
    normal: THREE.Vector3;
  } | null {
    let bestT = maxDist;
    let bestActor: ZombieActor | null = null;
    let bestZone: ZombieHitZone = 'chest';
    let bestBoneIdx = 2;

    for (const actor of this.actors) {
      if (!actor.isTargetable) continue;
      // Broad-phase quick cull around actor root (generous margin for lunging/leaning close zombies)
      const bx = actor.pos.x - origin.x;
      const bz = actor.pos.z - origin.z;
      const proj = bx * dir.x + bz * dir.z;
      if (proj < -1.6 || proj > bestT + 1.6) continue;

      for (let si = 0; si < actor.hitSpheres.length; si++) {
        const s = actor.hitSpheres[si];
        if (s.radius <= 0) continue;
        const ox = origin.x - s.center.x;
        const oy = origin.y - s.center.y;
        const oz = origin.z - s.center.z;
        const b = ox * dir.x + oy * dir.y + oz * dir.z;
        const c = ox * ox + oy * oy + oz * oz - s.radius * s.radius;
        const disc = b * b - c;
        if (disc < 0) continue;
        const sqrtD = Math.sqrt(disc);
        const t1 = -b - sqrtD;
        const t2 = -b + sqrtD;

        let tHit = -1;
        if (t1 >= minDist && t1 < bestT) {
          tHit = t1;
        } else if (t1 < minDist && t2 >= 0) {
          // Ray starts INSIDE or pressing right against the zombie's sphere -> instant point-blank hit!
          tHit = Math.max(0.01, t1);
        }

        if (tHit >= 0 && tHit < bestT) {
          bestT = tHit;
          bestActor = actor;
          bestZone = s.zone;
          bestBoneIdx = si;
          this._rayCenter.copy(s.center);
        }
      }
    }

    if (!bestActor) return null;
    this._rayPoint.copy(origin).addScaledVector(dir, bestT);
    this._rayNormal.copy(this._rayPoint).sub(this._rayCenter);
    if (this._rayNormal.lengthSq() < 1e-6) {
      this._rayNormal.copy(dir).negate();
    } else {
      this._rayNormal.normalize();
    }
    return {
      actor: bestActor,
      zone: bestZone,
      boneIdx: bestBoneIdx,
      t: bestT,
      point: this._rayPoint,
      normal: this._rayNormal,
    };
  }

  public applyHit(
    hit: {
      actor: ZombieActor;
      zone: ZombieHitZone;
      boneIdx: number;
      t: number;
      point: THREE.Vector3;
      normal: THREE.Vector3;
    },
    playerPos: THREE.Vector3,
    bulletDir?: THREE.Vector3
  ): ZombieHitResult {
    const damage =
      hit.zone === 'head'
        ? 100
        : hit.zone === 'chest'
          ? 34
          : hit.zone === 'belly'
            ? 28
            : hit.zone === 'leg'
              ? 24
              : 22;
    const dist = hit.actor.pos.distanceTo(playerPos);
    const res = hit.actor.applyHit(
      hit.zone,
      damage,
      dist,
      bulletDir ? bulletDir.x : 0,
      bulletDir ? bulletDir.z : 0
    );

    // Attach crisp curved entry flesh crater right onto the struck bone (zero floating!)
    hit.actor.attachBulletWound(hit.zone, hit.boneIdx, hit.normal, false);
    // High-velocity pass-through exit crater on headshots, lethal hits, or torso rounds
    if (bulletDir && (res.isHeadshot || res.killed || hit.zone === 'chest' || hit.zone === 'belly')) {
      hit.actor.attachBulletWound(hit.zone, hit.boneIdx, bulletDir, true);
    }

    return {
      zombieId: hit.actor.id,
      zone: hit.zone,
      boneIdx: hit.boneIdx,
      t: hit.t,
      point: hit.point,
      normal: hit.normal,
      damage,
      killed: res.killed,
      isHeadshot: res.isHeadshot,
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    obstacles: ReadonlyArray<ObstacleBox>,
    mapHalfSize: number,
    onPlayerBump: (pushX: number, pushZ: number) => void,
    onBloodDrip?: (x: number, z: number, scale: number) => void,
    listenerYaw = 0
  ) {
    // 1. Advance AI, steering, velocity & yaw + accumulate horde ambience intensity
    let aliveCount = 0;
    let nearestDist = 999;
    let activeThreatBonus = 0;
    for (let i = 0; i < this.actors.length; i++) {
      const actor = this.actors[i];
      actor.update(
        dt,
        playerPos,
        obstacles,
        this.actors,
        mapHalfSize,
        onPlayerBump,
        onBloodDrip,
        listenerYaw
      );
      if (actor.isAlive) {
        aliveCount++;
        const d = Math.hypot(actor.pos.x - playerPos.x, actor.pos.z - playerPos.z);
        if (d < nearestDist) nearestDist = d;
        if (actor.isAggro) {
          activeThreatBonus += 0.14;
        }
      }
    }

    if (aliveCount > 0) {
      const prox = Math.max(0, Math.min(1, 1 - (nearestDist - 3.5) / 26));
      const countScale = Math.min(1, aliveCount / 4);
      soundEngine.setZombieAmbience(
        Math.min(1, prox * (0.28 + 0.52 * countScale) + Math.min(0.32, activeThreatBonus))
      );
    } else {
      soundEngine.setZombieAmbience(0);
    }

    // 2. Hard 2-iteration pairwise zombie-vs-zombie circle separation (ZERO stacking/clipping even while attacking!)
    const minSep = 1.02;
    const minSepSq = minSep * minSep;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < this.actors.length; i++) {
        const a = this.actors[i];
        if (!a.isStandingSolid) continue;
        for (let j = i + 1; j < this.actors.length; j++) {
          const b = this.actors[j];
          if (!b.isStandingSolid) continue;
          const dx = b.pos.x - a.pos.x;
          const dz = b.pos.z - a.pos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < minSepSq) {
            const d = Math.sqrt(distSq);
            const nx = d > 0.001 ? dx / d : (i % 2 === 0 ? 1 : -1);
            const nz = d > 0.001 ? dz / d : 0;
            const push = (minSep - d) * 0.52;
            a.pos.x -= nx * push;
            a.pos.z -= nz * push;
            b.pos.x += nx * push;
            b.pos.z += nz * push;
          }
        }
      }
      for (let i = 0; i < this.actors.length; i++) {
        if (this.actors[i].isStandingSolid) {
          this.actors[i].resolveConstraintsPostSep(playerPos, obstacles, mapHalfSize);
        }
      }
    }

    // 3. Evaluate skeleton mixer, procedural layers, ground IK & hit spheres with AAA 3-tier LOD
    const camFwdX = -Math.sin(listenerYaw);
    const camFwdZ = -Math.cos(listenerYaw);
    for (let i = 0; i < this.actors.length; i++) {
      this.actors[i].updateSkeleton(dt, playerPos.x, playerPos.z, camFwdX, camFwdZ);
    }
  }

  public setWetness(wet: number) {
    for (let i = 0; i < this.actors.length; i++) {
      this.actors[i].setWetness(wet);
    }
  }

  public setWoundShade(shade: number) {
    for (let i = 0; i < this.actors.length; i++) {
      this.actors[i].setWoundShade(shade);
    }
  }

  public setCastShadow(enabled: boolean) {
    for (let i = 0; i < this.actors.length; i++) {
      this.actors[i].setCastShadow(enabled);
    }
  }

  public dispose() {
    this.disposed = true;
    soundEngine.setZombieAmbience(0);
    for (const actor of this.actors) {
      actor.dispose();
      this.scene.remove(actor.root);
    }
    this.actors.length = 0;
    this.shadowGeo.dispose();
    this.shadowTex.dispose();
    this.woundGeo.dispose();
    this.woundEntryTex.dispose();
    this.woundExitTex.dispose();
  }
}
