import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { soundEngine } from '../lib/audio';
import {
  applyAAAMetalShaderGrade,
  applyCrispShaderGrade,
  applyFPSSkinGloveShaderGrade,
  applyTacticalFabricShaderGrade,
  applyWeaponRealismShaderGrade,
  createLightweightEnvTexture,
  createSharpGroundShaderMaterial,
  createSharpSkyShaderMaterial,
  createVolumetricShaftMaterial,
  GroundShaderUniforms,
} from './lightShaders';
import {
  createBloodDropletTexture,
  createBloodMistTexture,
  createBloodPoolTexture,
  createBloodStreakTexture,
  createBulletHoleDecalTexture,
  createFlashlightHaloTexture,
  createFleshChunkTexture,
  createGlowSparkTexture,
  createLaserDotTexture,
  createMoonHaloTexture,
  createMoonTexture,
  createMorningSkyTexture,
  createMuzzleFlashTexture,
  createNightSkyTexture,
  createNoonSkyTexture,
  createSmokeTexture,
  makeSeamlessSkyTexture,
} from './fxTextures';
import {
  createMetalBoardTextures,
  createMetalDentDecalTexture,
  createWoodBoardTextures,
  createWoodHoleDecalTexture,
} from './targetTextures';
import {
  AmmoState,
  consumeRound,
  createAmmoState,
  finishReload,
  startReload,
} from './ammoState';
import {
  AK74M_PROFILE,
  DEFAULT_UNARMED_ANCHORS,
  UNIVERSAL_ATTACHMENTS,
  WeaponProfile,
} from './weaponConfig';
import { AAAEnvironment, detectQualityTier, QualityTier } from './aaaEnvironment';
import { ObstacleBox, ZombieHordeSystem } from './zombieSystem';

const GROUND_TEXTURE_URL = '/src/assets/images/realistic_ground_grass_soil_1798194832634.jpg';
const SKY_TEXTURE_URL = '/src/assets/images/bright_sunset_sky_clouds_1798195453930.jpg';

export type TimeOfDay = 'morning' | 'noon' | 'sunset' | 'night';
export type GraphicsQualityMode = 'auto' | QualityTier;

export interface LowPolyInput {
  moveX: number;
  moveY: number;
  run: boolean;
  crouch: boolean;
  shootHeld: boolean;
  adsHeld: boolean;
}

export interface LoadoutState {
  scopeAttached: boolean;
  senterAttached: boolean;
  laserAttached: boolean;
  laserOn: boolean;
  senterOn: boolean;
  bagOpen: boolean;
}

export interface EngineCallbacks {
  onAssetsLoaded?: () => void;
  onAssetError?: (message: string) => void;
  onScopeOverlay?: (opacity: number) => void;
  onScopeMotion?: (
    swayX: number,
    swayY: number,
    recoilScale: number,
    shadowX: number,
    shadowY: number
  ) => void;
  onCrouchChange?: (crouching: boolean) => void;
  onAmmoChange?: (ammo: number, maxAmmo: number, reloading: boolean) => void;
}

interface Bullet3D {
  active: boolean;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface ShellCasing {
  active: boolean;
  group: THREE.Group;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  bounces: number;
}

interface BulletDecal {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
}

interface SmoothSpriteParticle {
  active: boolean;
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
  rotSpeed: number;
  aspectX: number;
  drag: number;
  floorBounce: boolean;
}

interface DebrisParticle {
  active: boolean;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

type TargetMaterialKind = 'wood' | 'metal';

interface TargetBoard {
  kind: TargetMaterialKind;
  pivot: THREE.Group;
  centerX: number;
  centerY: number;
  centerZ: number;
  halfW: number;
  halfH: number;
  halfD: number;
  shakeAngle: number;
  shakeVel: number;
  decalCounter: number;
}

interface BoardDecal {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
}

// Pre-allocated scratch math helpers (zero GC in render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _targetPoint = new THREE.Vector3();
const _targetNormal = new THREE.Vector3(0, 1, 0);
const _segDir = new THREE.Vector3();
const _segOrigin = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _laserWorld = new THREE.Vector3();
const _barrelAheadWorld = new THREE.Vector3();
const _barrelDir = new THREE.Vector3();
const _ejectWorld = new THREE.Vector3();
const _senterWorld = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _quatTmp = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _posZ = new THREE.Vector3(0, 0, 1);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function isMobileGpu(): boolean {
  return (
    typeof window !== 'undefined' &&
    ((window.devicePixelRatio || 1) >= 1.5 ||
      window.matchMedia?.('(pointer: coarse)').matches === true)
  );
}

export class LowPolySurvivalEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private callbacks: EngineCallbacks;
  private activeWeapon: WeaponProfile | null = AK74M_PROFILE;
  private ammoState: AmmoState = createAmmoState(AK74M_PROFILE.magSize ?? 30);
  private zombies: ZombieHordeSystem | null = null;

  // Player & small flat world constants (realistic human locomotion speeds!)
  private readonly mapHalfSize = 24;
  private readonly gravity = 20.5;
  private readonly walkSpeed = 3.35;
  private readonly runSpeed = 4.65;
  private readonly crouchSpeed = 1.95;
  private readonly crouchAdsSpeed = 1.45;
  private readonly standingEyeHeight = 1.66;
  private readonly crouchEyeHeight = 1.04;
  private readonly jumpSpeed = 6.35;

  private playerPos = new THREE.Vector3(0, 0, 6);
  private playerVel = new THREE.Vector3(0, 0, 0);
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private yaw = 0;
  private pitch = -0.025;
  private sensitivityMultiplier = 1.0;

  // Adaptive FPS stabilizer & hardware quality tier (runs silky-smooth on old & flagship phones)
  private qualityMode: GraphicsQualityMode = 'auto';
  private qualityTier: QualityTier = 'medium';
  private detectedTier: QualityTier = 'medium';
  private targetPixelRatio = 1;
  private minPixelRatio = 0.65;
  private activePixelRatio = 1;
  private frameTimeEma = 16.6;
  private perfEvalTimer = 0;
  private perfRecoverTimer = 0;
  private slowEvalCount = 0;
  private shadowFrameCounter = 0;
  private lastViewportW = 1280;
  private lastViewportH = 720;

  // Camera & weapon spring animation state
  private bobTime = 0;
  private stepTimer = 0;
  private shootCooldown = 0;
  private muzzleTimer = 0;
  private fireSuppressSprintTimer = 0;
  private currentFov = 70;
  private adsBlend = 0;
  private bagBlend = 0;
  private sprintBlend = 0;
  private crouchBlend = 0;
  private eyeHeight = 1.66;
  private isSprintPose = false;
  private lastReportedScopeOpacity = -1;

  // Second-order recoil spring
  private recoilZ = 0;
  private recoilVelZ = 0;
  private recoilPitch = 0;
  private recoilVelPitch = 0;
  private recoilRoll = 0;
  private recoilVelRoll = 0;
  private camKickPitch = 0;
  private camKickYaw = 0;

  // First-person weapon hierarchy attached directly to the camera
  private weaponPivot = new THREE.Group();
  private weaponOrient = new THREE.Group();
  private muzzleAnchor = new THREE.Object3D();
  private laserAnchor = new THREE.Object3D();
  private barrelDirRef = new THREE.Object3D();
  private ejectAnchor = new THREE.Object3D();
  private senterLampAnchor = new THREE.Object3D();

  // Loaded GLB models & rigged weapon animation state
  private weaponModel: THREE.Group | null = null;
  private weaponMixer: THREE.AnimationMixer | null = null;
  private weaponActions: Record<string, THREE.AnimationAction> = {};
  private activeWeaponAction: THREE.AnimationAction | null = null;
  private gunBone: THREE.Object3D | null = null;
  private scopeModel: THREE.Group | null = null;
  private senterModel: THREE.Group | null = null;
  private laserLensMaterials: THREE.MeshStandardMaterial[] = [];
  private senterLensMaterials: THREE.MeshStandardMaterial[] = [];
  private weaponActionBusy: '' | 'draw' | 'shot' | 'reload' = '';
  private reloadFallbackTimer = 0;

  // Smooth procedural FX textures
  private fxTextures: THREE.Texture[] = [];
  private muzzleTex: THREE.CanvasTexture;
  private smokeTex: THREE.CanvasTexture;
  private sparkTex: THREE.CanvasTexture;
  private laserDotTex: THREE.CanvasTexture;
  private senterHaloTex: THREE.CanvasTexture;
  private bulletDecalTex: THREE.CanvasTexture;
  private bloodMistTex: THREE.CanvasTexture;
  private bloodDropTex: THREE.CanvasTexture;
  private bloodPoolTex: THREE.CanvasTexture;
  private bloodStreakTex: THREE.CanvasTexture;
  private fleshChunkTex: THREE.CanvasTexture;

  // Smooth sprite-based muzzle flash + warm flash light (world-space group synced to muzzleAnchor)
  private muzzleFlashGroup = new THREE.Group();
  private muzzleSpriteMain: THREE.Sprite;
  private muzzleSpriteGlow: THREE.Sprite;
  private muzzleLight: THREE.PointLight;
  private weaponRimLight: THREE.PointLight;

  // Permanent laser beam (feathered soft glow, zero harsh lines) + radial dot sprite
  private laserBeamCore: THREE.Mesh;
  private laserBeamGlow: THREE.Mesh;
  private laserDotSprite: THREE.Sprite;

  // Realistic line-free tactical weapon flashlight (single crisp SpotLight + ground shader cone + volumetric shaft!)
  private senterSpot: THREE.SpotLight;
  private senterTarget = new THREE.Object3D();
  private senterLensGlow: THREE.Sprite;
  private senterShaftMesh: THREE.Mesh;
  private senterShaftMat: THREE.ShaderMaterial;
  private senterShaftBaseOpacity = 0.14;

  // Pre-allocated ZERO-GC Object Pools
  private bulletPool: Bullet3D[] = [];
  private shellPool: ShellCasing[] = [];
  private spritePool: SmoothSpriteParticle[] = [];
  private debrisPool: DebrisParticle[] = [];
  private decalPool: BulletDecal[] = [];
  private bloodDecalPool: BulletDecal[] = [];
  private boardDecalPool: BoardDecal[] = [];
  private targetBoards: TargetBoard[] = [];

  private bulletGeo: THREE.BoxGeometry;
  private bulletMat: THREE.MeshBasicMaterial;
  private shellGeo: THREE.LatheGeometry;
  private shellMat: THREE.MeshStandardMaterial;
  private shellBoreGeo: THREE.CircleGeometry;
  private shellBoreMat: THREE.MeshBasicMaterial;
  private debrisGeo: THREE.DodecahedronGeometry;
  private debrisMat: THREE.MeshStandardMaterial;
  private woodChipMat: THREE.MeshStandardMaterial;
  private decalGeo: THREE.PlaneGeometry;
  private boardDecalGeo: THREE.PlaneGeometry;
  private woodHoleTex!: THREE.CanvasTexture;
  private metalDentTex!: THREE.CanvasTexture;

  // Environment textures/materials/lights for smooth Morning <-> Sunset <-> Night switching
  private envTextures: THREE.Texture[] = [];
  private envMapByTod: Partial<Record<TimeOfDay, THREE.Texture>> = {};
  private groundMat!: THREE.ShaderMaterial;
  private groundTexLoaded = false;
  private shadowReceiver!: THREE.Mesh;
  private shadowReceiverMat!: THREE.ShadowMaterial;
  private baseShadowOpacity = 0.34;
  private skyMat!: THREE.ShaderMaterial;
  private skyDome!: THREE.Mesh;
  private morningSkyTex!: THREE.CanvasTexture;
  private noonSkyTex!: THREE.CanvasTexture;
  private sunsetSkyTex: THREE.CanvasTexture | null = null;
  private nightSkyTex!: THREE.CanvasTexture;
  private moonGroup!: THREE.Group;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private fog!: THREE.Fog;
  private timeOfDay: TimeOfDay = 'sunset';

  // Clean AAA tactical range backdrop + permanent crisp wet-ground atmosphere (zero falling rain!)
  private aaaEnv!: AAAEnvironment;
  private allObstacles: ObstacleBox[] = [];
  private wetApplied = false;
  private woodPanelMat: THREE.MeshStandardMaterial | null = null;
  private metalPlateMat: THREE.MeshStandardMaterial | null = null;
  private boardShadowCasters: THREE.Mesh[] = [];
  private readonly _keyLightOffset = new THREE.Vector3(36, 18, -42);

  private input: LowPolyInput = {
    moveX: 0,
    moveY: 0,
    run: false,
    crouch: false,
    shootHeld: false,
    adsHeld: false,
  };

  private loadout: LoadoutState = {
    scopeAttached: false,
    senterAttached: false,
    laserAttached: false,
    laserOn: false,
    senterOn: false,
    bagOpen: false,
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    if (!this.disposed) {
      this.clock.getDelta();
      this.scheduleNextFrame();
    }
  };

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const mobileFast = isMobileGpu();
    this.detectedTier = detectQualityTier(this.isSoftwareGl);
    this.qualityTier = this.detectedTier;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !mobileFast && this.qualityTier !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Rich balanced dusk exposure — sharp, deep, zero harsh glare
    this.renderer.toneMappingExposure = 0.82;
    const maxDpr =
      this.qualityTier === 'low' ? 1.0 : this.qualityTier === 'medium' ? 1.4 : 1.85;
    this.minPixelRatio =
      this.qualityTier === 'low' ? 0.65 : this.qualityTier === 'medium' ? 0.8 : 1.05;
    this.targetPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr);
    this.activePixelRatio = this.targetPixelRatio;
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.qualityTier !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = this.qualityTier === 'high';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.container.appendChild(this.renderer.domElement);

    // Calm golden-dusk atmosphere (lower brightness, richer contrast, lighter GPU fill)
    this.scene = new THREE.Scene();
    const horizonHex = 0x8f6b53;
    this.scene.background = new THREE.Color(horizonHex);
    this.fog = new THREE.Fog(horizonHex, 22, 96);
    this.scene.fog = this.fog;

    // HDR-inspired procedural PMREM environment reflection for gleaming gun steel, optics & metal props
    const envTex = createLightweightEnvTexture(this.renderer, 'sunset');
    this.envMapByTod.sunset = envTex;
    this.scene.environment = envTex;
    this.envTextures.push(envTex);
    this.scene.environmentIntensity = 0.56;

    // Create silky-smooth procedural FX textures once
    this.muzzleTex = createMuzzleFlashTexture();
    this.smokeTex = createSmokeTexture();
    this.sparkTex = createGlowSparkTexture();
    this.laserDotTex = createLaserDotTexture();
    this.senterHaloTex = createFlashlightHaloTexture();
    this.bulletDecalTex = createBulletHoleDecalTexture();
    this.bulletDecalTex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.bloodMistTex = createBloodMistTexture();
    this.bloodDropTex = createBloodDropletTexture();
    this.bloodPoolTex = createBloodPoolTexture();
    this.bloodPoolTex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.bloodStreakTex = createBloodStreakTexture();
    this.fleshChunkTex = createFleshChunkTexture();
    this.woodHoleTex = createWoodHoleDecalTexture();
    this.metalDentTex = createMetalDentDecalTexture();
    this.fxTextures.push(
      this.muzzleTex,
      this.smokeTex,
      this.sparkTex,
      this.laserDotTex,
      this.senterHaloTex,
      this.bulletDecalTex,
      this.bloodMistTex,
      this.bloodDropTex,
      this.bloodPoolTex,
      this.bloodStreakTex,
      this.fleshChunkTex,
      this.woodHoleTex,
      this.metalDentTex
    );

    // First-person camera
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.04, 240);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Subtle cool rim catchlight for crisp metallic gun & armor highlights
    this.weaponRimLight = new THREE.PointLight(0xd9e8ff, 0.32, 3.4, 2);
    this.weaponRimLight.position.set(-0.26, 0.24, -0.78);
    this.camera.add(this.weaponRimLight);

    // First-person weapon/accessory mount hierarchy attached directly to camera
    this.camera.add(this.weaponPivot);
    this.weaponPivot.add(this.weaponOrient);

    // Default accessory emitter offsets (replaced automatically when a WeaponProfile is equipped)
    this.laserAnchor.position.set(...DEFAULT_UNARMED_ANCHORS.laserCameraLocal);
    this.barrelDirRef.position.set(
      DEFAULT_UNARMED_ANCHORS.laserCameraLocal[0],
      DEFAULT_UNARMED_ANCHORS.laserCameraLocal[1],
      DEFAULT_UNARMED_ANCHORS.laserCameraLocal[2] - 1.0
    );
    this.senterLampAnchor.position.set(...DEFAULT_UNARMED_ANCHORS.senterCameraLocal);
    this.ejectAnchor.position.set(0.24, -0.16, -0.35);
    this.muzzleAnchor.position.set(0.2, -0.18, -0.8);

    this.weaponOrient.add(this.muzzleAnchor);
    this.weaponOrient.add(this.laserAnchor);
    this.weaponOrient.add(this.barrelDirRef);
    this.weaponOrient.add(this.ejectAnchor);
    this.weaponOrient.add(this.senterLampAnchor);

    // Smooth sprite-based muzzle flash (world-space so bone scale never shrinks/inflates it)
    this.scene.add(this.muzzleFlashGroup);

    this.muzzleSpriteMain = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.muzzleTex,
        color: 0xfff5dc,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );
    this.muzzleSpriteMain.scale.set(0.42, 0.42, 1);
    this.muzzleSpriteMain.visible = false;
    this.muzzleFlashGroup.add(this.muzzleSpriteMain);

    this.muzzleSpriteGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.muzzleTex,
        color: 0xff8c2b,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    this.muzzleSpriteGlow.scale.set(0.72, 0.72, 1);
    this.muzzleSpriteGlow.visible = false;
    this.muzzleFlashGroup.add(this.muzzleSpriteGlow);

    this.muzzleLight = new THREE.PointLight(0xffa638, 0, 14, 2);
    this.muzzleLight.visible = false;
    this.muzzleFlashGroup.add(this.muzzleLight);

    // Shared pooled geometries & materials
    this.bulletGeo = new THREE.BoxGeometry(0.024, 0.024, 0.95);
    this.bulletMat = new THREE.MeshBasicMaterial({
      color: 0xfff2bd,
      transparent: true,
      opacity: 0.92,
    });

    // Hollow bottleneck 5.56 brass casing (open lip + inner neck cavity)
    const shellProfile = [
      new THREE.Vector2(0.0, -0.03),
      new THREE.Vector2(0.0094, -0.03),
      new THREE.Vector2(0.0096, -0.0275),
      new THREE.Vector2(0.0078, -0.0255),
      new THREE.Vector2(0.0095, -0.0235),
      new THREE.Vector2(0.0086, 0.008),
      new THREE.Vector2(0.006, 0.0175),
      new THREE.Vector2(0.006, 0.03),
      // Rounded hollow mouth lip turning inward to form visible cavity wall
      new THREE.Vector2(0.005, 0.0308),
      new THREE.Vector2(0.0046, 0.0295),
      new THREE.Vector2(0.0045, 0.012),
    ];
    this.shellGeo = new THREE.LatheGeometry(shellProfile, 12);
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xd9a845,
      metalness: 0.95,
      roughness: 0.22,
      envMapIntensity: 2.0,
      side: THREE.DoubleSide,
    });
    // Dark recessed carbon-soot bore cap inside the open neck so hollowness reads clearly
    this.shellBoreGeo = new THREE.CircleGeometry(0.0046, 10);
    this.shellBoreGeo.rotateX(-Math.PI / 2);
    this.shellBoreMat = new THREE.MeshBasicMaterial({
      color: 0x0b0806,
      side: THREE.DoubleSide,
    });

    this.debrisGeo = new THREE.DodecahedronGeometry(0.025, 0);
    this.debrisMat = new THREE.MeshStandardMaterial({
      color: 0x5c422a,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    });
    this.woodChipMat = new THREE.MeshStandardMaterial({
      color: 0xc89a64,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    });

    this.decalGeo = new THREE.PlaneGeometry(0.44, 0.44);
    this.decalGeo.rotateX(-Math.PI / 2);

    this.boardDecalGeo = new THREE.PlaneGeometry(1, 1);

    this.initObjectPools();

    // Smooth feathered laser beam (ultra-thin core + soft additive sheath, zero stripes)
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    beamGeo.rotateX(Math.PI / 2);

    this.laserBeamCore = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff3b3b,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.laserBeamGlow = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff0d0d,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.laserBeamCore.frustumCulled = false;
    this.laserBeamGlow.frustumCulled = false;
    this.scene.add(this.laserBeamCore);
    this.scene.add(this.laserBeamGlow);

    // Smooth radial glowing red pinpoint dot sprite
    this.laserDotSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.laserDotTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.laserDotSprite.scale.set(0.28, 0.28, 1);
    this.laserDotSprite.visible = false;
    this.scene.add(this.laserDotSprite);

    // Realistic weapon flashlight: single crisp SpotLight for actors/boards + analytical cone in ground shader
    this.senterSpot = new THREE.SpotLight(0xfff5e4, 68, 58, 0.28, 0.9, 1.3);
    this.senterSpot.castShadow = false;
    this.senterSpot.visible = false;
    this.scene.add(this.senterSpot);

    this.scene.add(this.senterTarget);
    this.senterSpot.target = this.senterTarget;

    // Tiny soft radial bulb halo placed in world space at senterLampAnchor (scale independent)
    this.senterLensGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.senterHaloTex,
        color: 0xfff8eb,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.senterLensGlow.scale.set(0.18, 0.18, 1);
    this.senterLensGlow.visible = false;
    this.scene.add(this.senterLensGlow);

    // Ultra-lightweight volumetric Fresnel-faded flashlight air beam shaft (zero hard edges/lines!)
    const shaftGeo = new THREE.CylinderGeometry(0.06, 2.35, 16, 16, 1, true);
    shaftGeo.translate(0, -8, 0);
    shaftGeo.rotateX(-Math.PI / 2);
    this.senterShaftMat = createVolumetricShaftMaterial();
    this.senterShaftMesh = new THREE.Mesh(shaftGeo, this.senterShaftMat);
    this.senterShaftMesh.frustumCulled = false;
    this.senterShaftMesh.renderOrder = 3;
    this.senterShaftMesh.visible = false;
    this.scene.add(this.senterShaftMesh);

    this.setupLighting();
    this.buildSkyAndMoon();
    this.buildGround();
    this.buildShootingBoards();
    this.aaaEnv = new AAAEnvironment(
      this.scene,
      this.qualityTier,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.allObstacles = [...this.targetBoards, ...this.aaaEnv.obstacles];
    this.applyTimeOfDay();
    this.applyGraphicsQualityTier(this.qualityTier);
    this.loadWeaponAssets();

    // Load realistic Mixamo Ch10 zombie horde with multi-clip smooth animation blending
    this.zombies = new ZombieHordeSystem(this.scene);
    const zombieAniso =
      this.qualityTier === 'low'
        ? Math.min(2, this.renderer.capabilities.getMaxAnisotropy())
        : Math.min(6, this.renderer.capabilities.getMaxAnisotropy());
    this.zombies.load(zombieAniso, !this.isSoftwareGl && this.qualityTier !== 'low');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.syncCameraAndWeapon(0);
  }

  private initObjectPools() {
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bulletPool.push({
        active: false,
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
      });
    }

    for (let i = 0; i < 18; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.shellGeo, this.shellMat);
      const bore = new THREE.Mesh(this.shellBoreGeo, this.shellBoreMat);
      bore.position.y = 0.013;
      group.add(body);
      group.add(bore);
      group.visible = false;
      this.scene.add(group);
      this.shellPool.push({
        active: false,
        group,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        bounces: 0,
      });
    }

    for (let i = 0; i < 88; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        color: 0xd8d2c8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.spritePool.push({
        active: false,
        sprite,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        gravity: 0,
        startScale: 0.2,
        endScale: 1.0,
        peakOpacity: 0.4,
        rotSpeed: 0,
        aspectX: 1,
        drag: 0,
        floorBounce: false,
      });
    }

    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(this.debrisGeo, this.debrisMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.debrisPool.push({
        active: false,
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
      });
    }

    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.bulletDecalTex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.decalGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.decalPool.push({
        active: false,
        mesh,
        mat,
        life: 0,
      });
    }

    for (let i = 0; i < 54; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.woodHoleTex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.boardDecalGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.boardDecalPool.push({
        active: false,
        mesh,
        mat,
        life: 0,
      });
    }

    // Pooled realistic ground blood splatter/pool decals (zero per-hit allocation)
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.bloodPoolTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const mesh = new THREE.Mesh(this.decalGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bloodDecalPool.push({
        active: false,
        mesh,
        mat,
        life: 0,
      });
    }
  }

  private getFreeBloodDecal(): BulletDecal {
    let oldest = this.bloodDecalPool[0];
    for (const d of this.bloodDecalPool) {
      if (!d.active) return d;
      if (d.life < oldest.life) oldest = d;
    }
    return oldest;
  }

  private getFreeBullet(): Bullet3D {
    let oldest = this.bulletPool[0];
    for (const b of this.bulletPool) {
      if (!b.active) return b;
      if (b.life < oldest.life) oldest = b;
    }
    return oldest;
  }

  private getFreeShell(): ShellCasing {
    let oldest = this.shellPool[0];
    for (const s of this.shellPool) {
      if (!s.active) return s;
      if (s.life < oldest.life) oldest = s;
    }
    return oldest;
  }

  private getFreeSprite(): SmoothSpriteParticle {
    let oldest = this.spritePool[0];
    for (const p of this.spritePool) {
      if (!p.active) {
        p.aspectX = 1;
        p.drag = 0;
        p.floorBounce = false;
        p.mat.rotation = 0;
        return p;
      }
      if (p.life < oldest.life) oldest = p;
    }
    oldest.aspectX = 1;
    oldest.drag = 0;
    oldest.floorBounce = false;
    oldest.mat.rotation = 0;
    return oldest;
  }

  private getFreeDebris(): DebrisParticle {
    let oldest = this.debrisPool[0];
    for (const d of this.debrisPool) {
      if (!d.active) return d;
      if (d.life < oldest.life) oldest = d;
    }
    return oldest;
  }

  private getFreeDecal(): BulletDecal {
    let oldest = this.decalPool[0];
    for (const dec of this.decalPool) {
      if (!dec.active) return dec;
      if (dec.life < oldest.life) oldest = dec;
    }
    return oldest;
  }

  private getFreeBoardDecal(): BoardDecal {
    let oldest = this.boardDecalPool[0];
    for (const dec of this.boardDecalPool) {
      if (!dec.active) return dec;
      if (dec.life < oldest.life) oldest = dec;
    }
    return oldest;
  }

  private enhanceMaterial(mat: THREE.Material): THREE.Material {
    if (!(mat instanceof THREE.MeshStandardMaterial)) {
      return mat;
    }

    const name = (mat.name || '').toLowerCase();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    for (const tex of [mat.map, mat.metalnessMap, mat.roughnessMap, mat.normalMap]) {
      if (tex) {
        tex.anisotropy = maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (tex === mat.map) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.needsUpdate = true;
      }
    }

    if (name === 'besi') {
      mat.color.setHex(0x21262e);
      mat.metalness = 0.96;
      mat.roughness = 0.19;
      mat.envMapIntensity = 2.25;
      mat.flatShading = false;
    } else if (name === 'hitam') {
      mat.color.setHex(0x15181e);
      mat.metalness = 0.86;
      mat.roughness = 0.29;
      mat.envMapIntensity = 1.65;
      mat.flatShading = false;
    } else if (name === 'laser') {
      mat.color.setHex(0x3a0505);
      mat.emissive.setHex(0xff1414);
      mat.emissiveIntensity = this.loadout.laserOn ? 3.8 : 0.08;
      mat.roughness = 0.2;
      mat.metalness = 0.2;
      this.laserLensMaterials.push(mat);
    } else if (name === 'lensa') {
      mat.color.setHex(0x12363c);
      mat.metalness = 0.92;
      mat.roughness = 0.05;
      mat.envMapIntensity = 2.45;
      mat.emissive.setHex(0x09353b);
      mat.emissiveIntensity = 0.2;
    } else if (name === 'lampu') {
      mat.color.setHex(0xdce6f2);
      mat.metalness = 0.65;
      mat.roughness = 0.14;
      mat.emissive.setHex(0xfff1c4);
      mat.emissiveIntensity = this.loadout.senterOn ? 4.4 : 0.0;
      this.senterLensMaterials.push(mat);
    }

    mat.needsUpdate = true;
    return mat;
  }

  private enhanceWeaponMaterial(mat: THREE.Material): THREE.Material {
    if (!(mat instanceof THREE.MeshStandardMaterial)) {
      return mat;
    }

    const name = (mat.name || '').toLowerCase();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    for (const tex of [mat.map, mat.metalnessMap, mat.roughnessMap, mat.normalMap, mat.aoMap]) {
      if (tex) {
        tex.anisotropy = maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (tex === mat.map) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.needsUpdate = true;
      }
    }

    if (name === 'material_0') {
      // Hero AK-74M receiver, barrel, dust cover & polymer furniture: razor-sharp brushed steel + rich AO
      mat.normalScale.set(1.32, 1.32);
      mat.aoMapIntensity = 1.15;
      mat.envMapIntensity = 1.95;
      applyWeaponRealismShaderGrade(mat, 1.13, 1.14);
    } else if (name.includes('sleeve')) {
      // Rolled-up military shirt sleeve: matte woven cotton/ripstop cross-weave + soft microfiber rim
      mat.normalScale.set(1.55, 1.55);
      mat.roughness = 0.86;
      mat.metalness = 0.0;
      mat.envMapIntensity = 0.26;
      applyTacticalFabricShaderGrade(mat);
    } else if (name.includes('arm') || name.includes('organic')) {
      // First-person bare skin, perforated leather gloves & stainless wristwatch (atlas-separated in ALU!)
      mat.normalScale.set(1.35, 1.35);
      mat.envMapIntensity = 0.72;
      applyFPSSkinGloveShaderGrade(mat);
    } else {
      mat.envMapIntensity = 0.24;
      applyCrispShaderGrade(mat, 1.1, 1.14);
    }
    return mat;
  }

  private emitAmmo() {
    this.callbacks.onAmmoChange?.(
      this.ammoState.ammo,
      this.ammoState.maxAmmo,
      this.ammoState.reloading
    );
  }

  private playWeaponAction(name: string, once: boolean, fade = 0.12) {
    const action = this.weaponActions[name];
    if (!action) return;
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(1);
    action.play();
    if (this.activeWeaponAction && this.activeWeaponAction !== action) {
      this.activeWeaponAction.crossFadeTo(action, fade, false);
    }
    this.activeWeaponAction = action;
  }

  private returnWeaponToIdle(fade = 0.18) {
    this.weaponActionBusy = '';
    this.reloadFallbackTimer = 0;
    this.playWeaponAction('Idle', false, fade);
  }

  private async loadWeaponAssets() {
    const loader = new GLTFLoader();
    const loadGltf = (url: string) =>
      new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
        loader.load(
          url,
          (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
          undefined,
          reject
        );
      });

    try {
      const profile = this.activeWeapon;
      const [weaponGltf, scopeGltf, senterGltf] = await Promise.all([
        profile ? loadGltf(profile.modelUrl) : Promise.resolve(null),
        loadGltf(UNIVERSAL_ATTACHMENTS.scope.modelUrl),
        loadGltf(UNIVERSAL_ATTACHMENTS.senter.modelUrl),
      ]);

      if (this.disposed) {
        return;
      }

      const processAttachment = (group: THREE.Group) => {
        group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => this.enhanceMaterial(m));
            } else if (mesh.material) {
              mesh.material = this.enhanceMaterial(mesh.material);
            }
          }
        });
      };

      const scope = scopeGltf.scene;
      const senter = senterGltf.scene;
      processAttachment(scope);
      processAttachment(senter);
      scope.visible = false;
      senter.visible = false;
      this.scopeModel = scope;
      this.senterModel = senter;

      if (profile && weaponGltf) {
        const weapon = weaponGltf.scene;
        weapon.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => this.enhanceWeaponMaterial(m));
            } else if (mesh.material) {
              mesh.material = this.enhanceWeaponMaterial(mesh.material);
            }
          }
        });

        weapon.scale.setScalar(profile.scale);
        weapon.rotation.y = profile.baseRotationY;
        const offset = profile.modelOffset ?? [0, 0, 0];
        weapon.position.set(
          offset[0] * profile.scale,
          offset[1] * profile.scale,
          offset[2] * profile.scale
        );
        this.weaponModel = weapon;
        this.weaponOrient.add(weapon);

        // Bind native skeletal animations (Idle, Shot, Draw, Reload_Fast, Reload_Complete)
        if (weaponGltf.animations.length > 0) {
          this.weaponMixer = new THREE.AnimationMixer(weapon);
          for (const clip of weaponGltf.animations) {
            this.weaponActions[clip.name] = this.weaponMixer.clipAction(clip);
          }
          this.weaponMixer.addEventListener('finished', (e) => {
            if (e.action !== this.activeWeaponAction) return;
            const clipName = e.action.getClip().name;
            if (clipName.startsWith('Reload')) {
              this.ammoState = finishReload(this.ammoState);
              this.emitAmmo();
              this.returnWeaponToIdle(0.18);
            } else if (clipName === 'Draw' || clipName === 'Shot') {
              if (this.weaponActionBusy !== 'reload') {
                this.returnWeaponToIdle(0.12);
              }
            }
          });
          this.playWeaponAction('Idle', false, 0.01);
          this.weaponMixer.update(0);
        }

        weapon.updateMatrixWorld(true);

        // Mount attachments & emitter anchors directly on Gun_56 so they stay locked in every animation
        const bone = profile.mountBoneName ? weapon.getObjectByName(profile.mountBoneName) : null;
        this.gunBone = bone ?? null;
        const mountParent: THREE.Object3D = bone ?? weapon;

        // Refine exact muzzle tip from skinned gun vertices just like pratinjau-ak74m.html
        let muzzlePos = new THREE.Vector3(...profile.muzzleLocal);
        if (bone) {
          const tmpPt = new THREE.Vector3();
          const farthestWorld = new THREE.Vector3();
          let bestDist = -Infinity;
          const forwardWorld = new THREE.Vector3(0, 0, 1);
          bone.getWorldDirection(forwardWorld);
          const boneOrigin = new THREE.Vector3();
          bone.getWorldPosition(boneOrigin);

          weapon.traverse((obj) => {
            const skinned = obj as THREE.SkinnedMesh;
            if (!skinned.isSkinnedMesh) return;
            const mat = skinned.material as THREE.MeshStandardMaterial;
            if ((mat?.name || '').toLowerCase() !== 'material_0') return;
            skinned.skeleton.update();
            const posAttr = skinned.geometry.attributes.position;
            if (!posAttr) return;
            for (let i = 0; i < posAttr.count; i++) {
              tmpPt.fromBufferAttribute(posAttr, i);
              skinned.applyBoneTransform(i, tmpPt);
              tmpPt.applyMatrix4(skinned.matrixWorld);
              const proj = tmpPt.clone().sub(boneOrigin).dot(forwardWorld);
              if (proj > bestDist) {
                bestDist = proj;
                farthestWorld.copy(tmpPt);
              }
            }
          });
          if (bestDist > 0) {
            muzzlePos = bone.worldToLocal(farthestWorld);
            // Tiny slight forward nudge past muzzle brake rim
            const axis = profile.barrelAxis ?? [0, 0, 1];
            muzzlePos.x += axis[0] * 0.35;
            muzzlePos.y += axis[1] * 0.35;
            muzzlePos.z += axis[2] * 0.35;
          }
        }

        const axis = profile.barrelAxis ?? [0, 0, 1];
        mountParent.add(this.muzzleAnchor);
        mountParent.add(this.laserAnchor);
        mountParent.add(this.barrelDirRef);
        mountParent.add(this.ejectAnchor);
        mountParent.add(this.senterLampAnchor);

        this.muzzleAnchor.position.copy(muzzlePos);
        this.laserAnchor.position.set(...profile.laserLocal);
        this.barrelDirRef.position.set(
          profile.laserLocal[0] + axis[0] * 10,
          profile.laserLocal[1] + axis[1] * 10,
          profile.laserLocal[2] + axis[2] * 10
        );
        this.ejectAnchor.position.set(...profile.ejectLocal);
        this.senterLampAnchor.position.set(...profile.senterLampLocal);

        mountParent.add(scope);
        scope.position.set(...profile.sockets.scope.position);
        scope.rotation.set(...profile.sockets.scope.rotation);
        scope.scale.set(...profile.sockets.scope.scale);

        mountParent.add(senter);
        senter.position.set(...profile.sockets.senter.position);
        senter.rotation.set(...profile.sockets.senter.rotation);
        senter.scale.set(...profile.sockets.senter.scale);

        // Play tactile Draw animation once loaded
        if (this.weaponActions['Draw']) {
          this.weaponActionBusy = 'draw';
          this.playWeaponAction('Draw', true, 0.05);
        }
      } else {
        this.weaponOrient.add(scope);
        this.weaponOrient.add(senter);
      }

      this.syncAttachmentVisuals();
      this.emitAmmo();
      this.callbacks.onAssetsLoaded?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat aset senjata 3D';
      this.callbacks.onAssetError?.(msg);
    }
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xc28a66, 0x261d16, 0.34);
    this.hemiLight.position.set(0, 60, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xe89858, 1.28);
    this.keyLight.position.copy(this._keyLightOffset);
    this.keyLight.castShadow = !this.isSoftwareGl && this.qualityTier !== 'low';
    const smSize = this.qualityTier === 'high' ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(smSize, smSize);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 128;
    const d = 18;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.shadow.radius = 2.6;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x52729c, 0.44);
    this.rimLight.position.set(-28, 16, 32);
    this.scene.add(this.rimLight);
  }

  /** Lightweight custom-shader sky dome + realistic cratered full moon & soft corona halo. */
  private buildSkyAndMoon() {
    const skyGeo = new THREE.SphereGeometry(200, 28, 14);
    this.skyMat = createSharpSkyShaderMaterial(0x8f6b53);
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.rotation.y = Math.PI * 0.62;
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // Pre-generate seamless crisp morning, noon & starry night sky textures once
    this.morningSkyTex = createMorningSkyTexture();
    this.noonSkyTex = createNoonSkyTexture();
    this.nightSkyTex = createNightSkyTexture();
    this.envTextures.push(this.morningSkyTex, this.noonSkyTex, this.nightSkyTex);

    // Realistic full moon disc + soft atmospheric moonlight halo matching exact moonlight vector
    const moonTex = createMoonTexture();
    const moonHaloTex = createMoonHaloTexture();
    this.envTextures.push(moonTex, moonHaloTex);

    this.moonGroup = new THREE.Group();
    const moonDir = new THREE.Vector3(-38, 34, -52).normalize();
    this.moonGroup.position.copy(moonDir).multiplyScalar(172);
    this.moonGroup.visible = false;

    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonHaloTex,
        color: 0xd0e2ff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false,
      })
    );
    haloSprite.scale.set(66, 66, 1);
    haloSprite.renderOrder = -9;
    this.moonGroup.add(haloSprite);

    const discSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonTex,
        color: 0xf4f8ff,
        transparent: true,
        opacity: 0.98,
        fog: false,
        depthWrite: false,
      })
    );
    discSprite.scale.set(17.5, 17.5, 1);
    discSprite.renderOrder = -8;
    this.moonGroup.add(discSprite);

    this.scene.add(this.moonGroup);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const seamless = makeSeamlessSkyTexture(img);
      this.sunsetSkyTex = seamless;
      this.envTextures.push(seamless);
      if (this.timeOfDay === 'sunset') {
        this.skyMat.uniforms.uTint.value.setHex(0xc49c7e);
        this.skyMat.uniforms.uMap.value = seamless;
        this.skyMat.uniforms.uHasMap.value = 1;
      }
    };
    img.src = SKY_TEXTURE_URL;
  }

  /** Ultra-fast 2-triangle ground plane using our single-pass realistic GLSL terrain shader. */
  private buildGround() {
    const size = 240;
    const repeat = 34;
    const groundGeo = new THREE.PlaneGeometry(size, size, 1, 1);
    groundGeo.rotateX(-Math.PI / 2);

    this.groundMat = createSharpGroundShaderMaterial(0x3b3324, repeat);

    const ground = new THREE.Mesh(groundGeo, this.groundMat);
    ground.matrixAutoUpdate = false;
    ground.updateMatrix();
    this.scene.add(ground);

    // Whisper-thin invisible ShadowMaterial overlay so real soft PCFSoftShadowMap shadows land cleanly on our custom fake-RTX GLSL ground shader!
    const shadowGeo = new THREE.PlaneGeometry(56, 56, 1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowReceiverMat = new THREE.ShadowMaterial({
      color: 0x160f0b,
      opacity: this.baseShadowOpacity,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.shadowReceiver = new THREE.Mesh(shadowGeo, this.shadowReceiverMat);
    this.shadowReceiver.position.y = 0.004;
    this.shadowReceiver.matrixAutoUpdate = false;
    this.shadowReceiver.updateMatrix();
    this.shadowReceiver.receiveShadow = true;
    this.shadowReceiver.visible = !this.isSoftwareGl && this.qualityTier !== 'low';
    this.scene.add(this.shadowReceiver);

    const maxAniso =
      this.qualityTier === 'low'
        ? Math.min(2, this.renderer.capabilities.getMaxAnisotropy())
        : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      GROUND_TEXTURE_URL,
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.repeat.set(1, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        this.envTextures.push(tex);
        this.groundTexLoaded = true;
        const u = this.groundMat.uniforms as GroundShaderUniforms;
        u.uMap.value = tex;
        u.uHasMap.value = 1;
        u.uTint.value.setHex(
          this.timeOfDay === 'night'
            ? 0x99aecf
            : this.timeOfDay === 'noon'
              ? 0xffffff
              : this.timeOfDay === 'morning'
                ? 0xf7f5ed
                : 0xf4e8dc
        );
      },
      undefined,
      () => {
        // Keep earthy dusk fallback color
      }
    );
  }

  /**
   * Build 2 indestructible tactical shooting boards in front of player spawn:
   * Left = Wood (Kayu), Center = Steel (Besi).
   */
  private buildShootingBoards() {
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const boardW = 2.1;
    const boardH = 1.65;
    const boardCenterY = 1.54;
    const boardZ = -6.0;

    // 1. WOOD BOARD (Papan Kayu)
    const woodTex = createWoodBoardTextures(aniso);
    this.envTextures.push(woodTex.map, woodTex.bumpMap);
    const woodPivot = new THREE.Group();
    woodPivot.position.set(-3.6, 0, boardZ);

    const woodPostMat = new THREE.MeshStandardMaterial({
      color: 0x523922,
      roughness: 0.9,
      metalness: 0.0,
    });
    const woodLegGeo = new THREE.BoxGeometry(0.11, 2.38, 0.11);
    const woodFootGeo = new THREE.BoxGeometry(0.18, 0.08, 0.68);
    for (const sx of [-0.94, 0.94]) {
      const leg = new THREE.Mesh(woodLegGeo, woodPostMat);
      leg.position.set(sx, 1.19, -0.05);
      this.boardShadowCasters.push(leg);
      woodPivot.add(leg);
      const foot = new THREE.Mesh(woodFootGeo, woodPostMat);
      foot.position.set(sx, 0.04, -0.05);
      woodPivot.add(foot);
    }
    const woodBrace = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.09, 0.08), woodPostMat);
    woodBrace.position.set(0, 0.68, -0.05);
    woodPivot.add(woodBrace);

    const woodPanelMat = new THREE.MeshStandardMaterial({
      color: 0xeadac8,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.068,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.14,
    });
    applyCrispShaderGrade(woodPanelMat, 1.12, 1.16);
    this.woodPanelMat = woodPanelMat;
    const woodPanel = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.1), woodPanelMat);
    woodPanel.position.set(0, boardCenterY, 0);
    woodPanel.receiveShadow = true;
    this.boardShadowCasters.push(woodPanel);
    woodPivot.add(woodPanel);
    this.scene.add(woodPivot);

    this.targetBoards.push({
      kind: 'wood',
      pivot: woodPivot,
      centerX: -3.6,
      centerY: boardCenterY,
      centerZ: boardZ,
      halfW: boardW / 2,
      halfH: boardH / 2,
      halfD: 0.05,
      shakeAngle: 0,
      shakeVel: 0,
      decalCounter: 0,
    });

    // 2. METAL BOARD (Papan Besi)
    const metalTex = createMetalBoardTextures(aniso);
    this.envTextures.push(metalTex.map, metalTex.bumpMap);
    const metalPivot = new THREE.Group();
    metalPivot.position.set(0, 0, boardZ);

    const frameSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e232b,
      metalness: 0.9,
      roughness: 0.34,
      envMapIntensity: 1.35,
    });
    const metalLegGeo = new THREE.BoxGeometry(0.1, 2.4, 0.1);
    const metalFootGeo = new THREE.BoxGeometry(0.24, 0.06, 0.72);
    for (const sx of [-0.98, 0.98]) {
      const leg = new THREE.Mesh(metalLegGeo, frameSteelMat);
      leg.position.set(sx, 1.2, -0.04);
      this.boardShadowCasters.push(leg);
      metalPivot.add(leg);
      const foot = new THREE.Mesh(metalFootGeo, frameSteelMat);
      foot.position.set(sx, 0.03, -0.04);
      metalPivot.add(foot);
    }
    const metalBar = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.08, 0.09), frameSteelMat);
    metalBar.position.set(0, 0.69, -0.04);
    metalPivot.add(metalBar);

    const metalPlateMat = new THREE.MeshStandardMaterial({
      map: metalTex.map,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.045,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.45,
    });
    applyAAAMetalShaderGrade(metalPlateMat, 1.12, 1.12, 0.24);
    this.metalPlateMat = metalPlateMat;
    const metalPanel = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.06), metalPlateMat);
    metalPanel.position.set(0, boardCenterY, 0);
    metalPanel.receiveShadow = true;
    this.boardShadowCasters.push(metalPanel);
    metalPivot.add(metalPanel);
    this.scene.add(metalPivot);

    this.targetBoards.push({
      kind: 'metal',
      pivot: metalPivot,
      centerX: 0,
      centerY: boardCenterY,
      centerZ: boardZ,
      halfW: boardW / 2,
      halfH: boardH / 2,
      halfD: 0.03,
      shakeAngle: 0,
      shakeVel: 0,
      decalCounter: 0,
    });
  }

  public setSize(width: number, height: number) {
    const safeW = Math.max(320, Math.round(width));
    const safeH = Math.max(200, Math.round(height));
    this.lastViewportW = safeW;
    this.lastViewportH = safeH;
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, true);
  }

  public setSensitivity(multiplier: number) {
    this.sensitivityMultiplier = THREE.MathUtils.clamp(multiplier, 0.4, 2.0);
  }

  public setTimeOfDay(mode: TimeOfDay) {
    if (this.timeOfDay === mode) return;
    this.timeOfDay = mode;
    this.applyTimeOfDay();
  }

  public setGraphicsQuality(mode: GraphicsQualityMode) {
    this.qualityMode = mode;
    const nextTier = mode === 'auto' ? this.detectedTier : mode;
    this.applyGraphicsQualityTier(nextTier);
  }

  public getActiveQualityTier(): QualityTier {
    return this.qualityTier;
  }

  public getGraphicsQualityMode(): GraphicsQualityMode {
    return this.qualityMode;
  }

  private ensureEnvMap(mode: TimeOfDay): THREE.Texture {
    const existing = this.envMapByTod[mode];
    if (existing) return existing;
    const created = createLightweightEnvTexture(this.renderer, mode);
    this.envMapByTod[mode] = created;
    this.envTextures.push(created);
    return created;
  }

  private applyGraphicsQualityTier(tier: QualityTier) {
    this.qualityTier = tier;
    const maxDpr = tier === 'low' ? 1.0 : tier === 'medium' ? 1.4 : 1.85;
    this.minPixelRatio = tier === 'low' ? 0.65 : tier === 'medium' ? 0.8 : 1.05;
    this.targetPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr);
    this.activePixelRatio = this.targetPixelRatio;
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.setSize(this.lastViewportW, this.lastViewportH, false);

    const shadowsOn = !this.isSoftwareGl && tier !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.renderer.shadowMap.autoUpdate = shadowsOn && tier === 'high';
    if (this.keyLight) {
      this.keyLight.castShadow = shadowsOn;
      const desiredSize = tier === 'high' ? 2048 : 1024;
      if (this.keyLight.shadow.mapSize.x !== desiredSize) {
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
        this.keyLight.shadow.mapSize.set(desiredSize, desiredSize);
      }
      this.keyLight.shadow.radius = tier === 'high' ? 2.4 : 3.0;
    }
    if (this.shadowReceiver) {
      this.shadowReceiver.visible = shadowsOn;
    }
    for (const m of this.boardShadowCasters) {
      m.castShadow = shadowsOn;
    }
    this.aaaEnv?.setQualityTier(tier, shadowsOn);
    this.zombies?.setCastShadow(shadowsOn);
    if (this.groundMat) {
      const gu = this.groundMat.uniforms as GroundShaderUniforms;
      gu.uQuality.value = tier === 'low' ? 0 : tier === 'medium' ? 1 : 2;
    }
    if (shadowsOn) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private applyTimeOfDay() {
    const mode = this.timeOfDay;
    const gu = this.groundMat.uniforms as GroundShaderUniforms;
    this.scene.environment = this.ensureEnvMap(mode);
    if (mode === 'night') {
      this.renderer.toneMappingExposure = 0.82;
      this.scene.environmentIntensity = 0.34;
      const nightHorizon = 0x0d182b;
      (this.scene.background as THREE.Color).setHex(0x0b1424);
      this.fog.color.setHex(nightHorizon);
      this.fog.near = 20;
      this.fog.far = 112;

      this.skyMat.uniforms.uTint.value.setHex(0xffffff);
      this.skyMat.uniforms.uMap.value = this.nightSkyTex;
      this.skyMat.uniforms.uHasMap.value = 1;
      this.skyMat.uniforms.uContrast.value = 1.08;
      this.skyMat.uniforms.uSaturation.value = 1.12;
      this.skyMat.uniforms.uKeyDir.value.set(-38, 34, -52).normalize();
      this.skyMat.uniforms.uGlowColor.value.setHex(0x6e9de0);
      this.skyMat.uniforms.uGlowStrength.value = 0.24;
      this.skyDome.rotation.y = 0;
      this.moonGroup.visible = true;

      this.hemiLight.color.setHex(0x5a78a8);
      this.hemiLight.groundColor.setHex(0x10151c);
      this.hemiLight.intensity = 0.38;

      // Moonlight key aligned precisely to the visible moon disc in the sky
      this._keyLightOffset.set(-38, 34, -52);
      this.keyLight.color.setHex(0xb8d0f5);
      this.keyLight.intensity = 0.92;
      this.keyLight.position.copy(this._keyLightOffset);

      this.rimLight.color.setHex(0x2d4469);
      this.rimLight.intensity = 0.28;
      this.rimLight.position.set(28, 12, 32);

      this.weaponRimLight.color.setHex(0x8fb0e0);
      this.weaponRimLight.intensity = 0.22;

      this.senterSpot.color.setHex(0xfff4df);
      this.senterSpot.intensity = 82;
      this.senterSpot.distance = 92;
      this.senterSpot.angle = 0.56;
      this.senterSpot.penumbra = 0.92;
      this.senterSpot.decay = 1.48;
      this.senterShaftMat.uniforms.uColor.value.setHex(0xffe9c2);
      this.senterShaftBaseOpacity = 0.16;

      this.shadowReceiverMat.color.setHex(0x040812);
      this.baseShadowOpacity = 0.36;

      (this.laserBeamCore.material as THREE.MeshBasicMaterial).opacity = 0.95;
      (this.laserBeamGlow.material as THREE.MeshBasicMaterial).opacity = 0.28;
      this.senterLensGlow.scale.set(0.28, 0.28, 1);

      gu.uBaseColor.value.setHex(0x121b27);
      gu.uTint.value.setHex(this.groundTexLoaded ? 0xa3b8d9 : 0x121b27);
      gu.uKeyDir.value.set(-38, 34, -52).normalize();
      gu.uKeyColor.value.setHex(0xb8d0f5).multiplyScalar(0.96);
      gu.uHemiSky.value.setHex(0x5a78a8).multiplyScalar(0.42);
      gu.uHemiGround.value.setHex(0x10151c).multiplyScalar(0.28);
      gu.uFogColor.value.setHex(nightHorizon);
      gu.uFogNear.value = 20;
      gu.uFogFar.value = 112;
      gu.uExposure.value = 1.04;
      gu.uContrast.value = 1.12;
      gu.uSaturation.value = 1.16;
      gu.uFlashColor.value.setHex(0xfff4df).multiplyScalar(1.55);
      gu.uFlashRange.value = 82;
      gu.uSkyReflectColor.value.setHex(0x2d4a74);
      gu.uHorizonGlowColor.value.setHex(0x1f3658);
      for (const dec of this.bloodDecalPool) {
        dec.mat.color.setHex(0x6b282c);
      }
    } else if (mode === 'noon') {
      // Crisp, vibrant, ultra-realistic midday daylight with tight grounded shadows
      this.renderer.toneMappingExposure = 1.15;
      this.scene.environmentIntensity = 1.02;
      const horizonHex = 0xcfe4f4;
      (this.scene.background as THREE.Color).setHex(horizonHex);
      this.fog.color.setHex(horizonHex);
      this.fog.near = 42;
      this.fog.far = 175;

      this.skyMat.uniforms.uTint.value.setHex(0xffffff);
      this.skyMat.uniforms.uMap.value = this.noonSkyTex;
      this.skyMat.uniforms.uHasMap.value = 1;
      this.skyMat.uniforms.uContrast.value = 1.05;
      this.skyMat.uniforms.uSaturation.value = 1.14;
      this.skyMat.uniforms.uKeyDir.value.set(18, 66, -26).normalize();
      this.skyMat.uniforms.uGlowColor.value.setHex(0xfffcf2);
      this.skyMat.uniforms.uGlowStrength.value = 0.28;
      this.skyDome.rotation.y = Math.PI * 0.08;
      this.moonGroup.visible = false;

      this.hemiLight.color.setHex(0xcbe5ff);
      this.hemiLight.groundColor.setHex(0x7c765c);
      this.hemiLight.intensity = 1.08;

      this._keyLightOffset.set(18, 66, -26);
      this.keyLight.color.setHex(0xfffaf0);
      this.keyLight.intensity = 2.75;
      this.keyLight.position.copy(this._keyLightOffset);

      this.rimLight.color.setHex(0xa8cff2);
      this.rimLight.intensity = 0.72;
      this.rimLight.position.set(-28, 28, 28);

      this.weaponRimLight.color.setHex(0xf6f9ff);
      this.weaponRimLight.intensity = 0.62;

      this.senterSpot.color.setHex(0xfffaf0);
      this.senterSpot.intensity = 20;
      this.senterSpot.distance = 36;
      this.senterSpot.angle = 0.26;
      this.senterSpot.penumbra = 0.9;
      this.senterSpot.decay = 1.4;
      this.senterShaftMat.uniforms.uColor.value.setHex(0xfff9ea);
      this.senterShaftBaseOpacity = 0.015;

      this.shadowReceiverMat.color.setHex(0x162436);
      this.baseShadowOpacity = 0.36;

      (this.laserBeamCore.material as THREE.MeshBasicMaterial).opacity = 0.64;
      (this.laserBeamGlow.material as THREE.MeshBasicMaterial).opacity = 0.08;
      this.senterLensGlow.scale.set(0.1, 0.1, 1);

      gu.uBaseColor.value.setHex(0x6d7054);
      gu.uTint.value.setHex(this.groundTexLoaded ? 0xffffff : 0x6d7054);
      gu.uKeyDir.value.set(18, 66, -26).normalize();
      gu.uKeyColor.value.setHex(0xfffaf0).multiplyScalar(1.82);
      gu.uHemiSky.value.setHex(0xcbe5ff).multiplyScalar(0.96);
      gu.uHemiGround.value.setHex(0x7c765c).multiplyScalar(0.58);
      gu.uFogColor.value.setHex(horizonHex);
      gu.uFogNear.value = 42;
      gu.uFogFar.value = 175;
      gu.uExposure.value = 1.38;
      gu.uContrast.value = 1.1;
      gu.uSaturation.value = 1.2;
      gu.uFlashColor.value.setHex(0xfffaf0).multiplyScalar(0.24);
      gu.uFlashRange.value = 32;
      gu.uSkyReflectColor.value.setHex(0x4b8fd4);
      gu.uHorizonGlowColor.value.setHex(0xeaf4fc);
      for (const dec of this.bloodDecalPool) {
        dec.mat.color.setHex(0xffffff);
      }
    } else if (mode === 'morning') {
      this.renderer.toneMappingExposure = 1.18;
      this.scene.environmentIntensity = 0.98;
      const horizonHex = 0xdcecf7;
      (this.scene.background as THREE.Color).setHex(horizonHex);
      this.fog.color.setHex(horizonHex);
      this.fog.near = 38;
      this.fog.far = 160;

      this.skyMat.uniforms.uTint.value.setHex(0xffffff);
      this.skyMat.uniforms.uMap.value = this.morningSkyTex;
      this.skyMat.uniforms.uHasMap.value = 1;
      this.skyMat.uniforms.uContrast.value = 1.02;
      this.skyMat.uniforms.uSaturation.value = 1.13;
      this.skyMat.uniforms.uKeyDir.value.set(42, 34, -38).normalize();
      this.skyMat.uniforms.uGlowColor.value.setHex(0xfff3d4);
      this.skyMat.uniforms.uGlowStrength.value = 0.42;
      this.skyDome.rotation.y = Math.PI * 0.15;
      this.moonGroup.visible = false;

      this.hemiLight.color.setHex(0xd4e8fc);
      this.hemiLight.groundColor.setHex(0x888164);
      this.hemiLight.intensity = 1.12;

      this._keyLightOffset.set(42, 34, -38);
      this.keyLight.color.setHex(0xfff1cc);
      this.keyLight.intensity = 2.58;
      this.keyLight.position.copy(this._keyLightOffset);

      this.rimLight.color.setHex(0xacd0f4);
      this.rimLight.intensity = 0.8;
      this.rimLight.position.set(-32, 22, 30);

      this.weaponRimLight.color.setHex(0xf4f8ff);
      this.weaponRimLight.intensity = 0.66;

      this.senterSpot.color.setHex(0xfff8ed);
      this.senterSpot.intensity = 28;
      this.senterSpot.distance = 40;
      this.senterSpot.angle = 0.28;
      this.senterSpot.penumbra = 0.9;
      this.senterSpot.decay = 1.4;
      this.senterShaftMat.uniforms.uColor.value.setHex(0xfff5dc);
      this.senterShaftBaseOpacity = 0.035;

      this.shadowReceiverMat.color.setHex(0x1f2f40);
      this.baseShadowOpacity = 0.32;

      (this.laserBeamCore.material as THREE.MeshBasicMaterial).opacity = 0.72;
      (this.laserBeamGlow.material as THREE.MeshBasicMaterial).opacity = 0.1;
      this.senterLensGlow.scale.set(0.12, 0.12, 1);

      gu.uBaseColor.value.setHex(0x6c7055);
      gu.uTint.value.setHex(this.groundTexLoaded ? 0xffffff : 0x6c7055);
      gu.uKeyDir.value.set(42, 34, -38).normalize();
      gu.uKeyColor.value.setHex(0xfff1cc).multiplyScalar(1.74);
      gu.uHemiSky.value.setHex(0xd4e8fc).multiplyScalar(1.0);
      gu.uHemiGround.value.setHex(0x888164).multiplyScalar(0.62);
      gu.uFogColor.value.setHex(horizonHex);
      gu.uFogNear.value = 38;
      gu.uFogFar.value = 160;
      gu.uExposure.value = 1.44;
      gu.uContrast.value = 1.07;
      gu.uSaturation.value = 1.18;
      gu.uFlashColor.value.setHex(0xfff8ed).multiplyScalar(0.36);
      gu.uFlashRange.value = 36;
      gu.uSkyReflectColor.value.setHex(0x6f9fc9);
      gu.uHorizonGlowColor.value.setHex(0xf2e3c8);
      for (const dec of this.bloodDecalPool) {
        dec.mat.color.setHex(0xffffff);
      }
    } else {
      this.renderer.toneMappingExposure = 0.82;
      this.scene.environmentIntensity = 0.56;
      const horizonHex = 0x8f6b53;
      (this.scene.background as THREE.Color).setHex(horizonHex);
      this.fog.color.setHex(horizonHex);
      this.fog.near = 22;
      this.fog.far = 96;

      if (this.sunsetSkyTex) {
        this.skyMat.uniforms.uTint.value.setHex(0xc8a082);
        this.skyMat.uniforms.uMap.value = this.sunsetSkyTex;
        this.skyMat.uniforms.uHasMap.value = 1;
      } else {
        this.skyMat.uniforms.uTint.value.setHex(horizonHex);
        this.skyMat.uniforms.uMap.value = null;
        this.skyMat.uniforms.uHasMap.value = 0;
      }
      this.skyMat.uniforms.uContrast.value = 1.12;
      this.skyMat.uniforms.uSaturation.value = 1.18;
      this.skyMat.uniforms.uKeyDir.value.set(36, 18, -42).normalize();
      this.skyMat.uniforms.uGlowColor.value.setHex(0xffb574);
      this.skyMat.uniforms.uGlowStrength.value = 0.36;
      this.skyDome.rotation.y = Math.PI * 0.62;
      this.moonGroup.visible = false;

      this.hemiLight.color.setHex(0xc28a66);
      this.hemiLight.groundColor.setHex(0x261d16);
      this.hemiLight.intensity = 0.36;

      this._keyLightOffset.set(36, 18, -42);
      this.keyLight.color.setHex(0xee9c5a);
      this.keyLight.intensity = 1.32;
      this.keyLight.position.copy(this._keyLightOffset);

      this.rimLight.color.setHex(0x52729c);
      this.rimLight.intensity = 0.44;
      this.rimLight.position.set(-28, 16, 32);

      this.weaponRimLight.color.setHex(0xd9e8ff);
      this.weaponRimLight.intensity = 0.36;

      this.senterSpot.color.setHex(0xfff5e4);
      this.senterSpot.intensity = 72;
      this.senterSpot.distance = 68;
      this.senterSpot.angle = 0.44;
      this.senterSpot.penumbra = 0.9;
      this.senterSpot.decay = 1.42;
      this.senterShaftMat.uniforms.uColor.value.setHex(0xffdfad);
      this.senterShaftBaseOpacity = 0.11;

      this.shadowReceiverMat.color.setHex(0x1b110b);
      this.baseShadowOpacity = 0.34;

      (this.laserBeamCore.material as THREE.MeshBasicMaterial).opacity = 0.9;
      (this.laserBeamGlow.material as THREE.MeshBasicMaterial).opacity = 0.18;
      this.senterLensGlow.scale.set(0.18, 0.18, 1);

      gu.uBaseColor.value.setHex(0x3b3324);
      gu.uTint.value.setHex(this.groundTexLoaded ? 0xf4e8dc : 0x3b3324);
      gu.uKeyDir.value.set(36, 18, -42).normalize();
      gu.uKeyColor.value.setHex(0xee9c5a).multiplyScalar(1.22);
      gu.uHemiSky.value.setHex(0xc28a66).multiplyScalar(0.42);
      gu.uHemiGround.value.setHex(0x261d16).multiplyScalar(0.32);
      gu.uFogColor.value.setHex(horizonHex);
      gu.uFogNear.value = 22;
      gu.uFogFar.value = 96;
      gu.uExposure.value = 0.95;
      gu.uContrast.value = 1.15;
      gu.uSaturation.value = 1.18;
      gu.uFlashColor.value.setHex(0xfff5e4).multiplyScalar(1.05);
      gu.uFlashRange.value = 60;
      gu.uSkyReflectColor.value.setHex(0x645d6c);
      gu.uHorizonGlowColor.value.setHex(0xc98a5f);
      for (const dec of this.bloodDecalPool) {
        dec.mat.color.setHex(0xffffff);
      }
    }
    this.shadowReceiverMat.opacity = this.baseShadowOpacity * 0.9;
    this.zombies?.setWoundShade(mode === 'night' ? 0.56 : mode === 'sunset' ? 0.88 : 1.0);
    this.aaaEnv?.applyTimeOfDay(mode);
  }

  public setMove(x: number, y: number) {
    this.input.moveX = THREE.MathUtils.clamp(x, -1, 1);
    this.input.moveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setRun(active: boolean) {
    this.input.run = active;
    if (active && this.input.crouch) {
      this.input.crouch = false;
      this.callbacks.onCrouchChange?.(false);
    }
  }

  public setCrouch(active: boolean) {
    this.input.crouch = active;
    if (active && this.input.run) {
      this.input.run = false;
    }
  }

  public setAds(active: boolean) {
    this.input.adsHeld = active;
  }

  public setShootHeld(active: boolean) {
    if (active) {
      soundEngine.unlock();
    }
    this.input.shootHeld = active;
  }

  public setLoadout(next: LoadoutState) {
    this.loadout = { ...next };
    this.syncAttachmentVisuals();
  }

  private syncAttachmentVisuals() {
    const hasWeapon = Boolean(this.activeWeapon);
    if (this.scopeModel) {
      this.scopeModel.visible = hasWeapon && this.loadout.scopeAttached;
    }
    if (this.senterModel) {
      this.senterModel.visible = hasWeapon && this.loadout.senterAttached;
    }
    for (const mat of this.laserLensMaterials) {
      mat.emissiveIntensity = this.loadout.laserAttached && this.loadout.laserOn ? 3.8 : 0.08;
    }
    for (const mat of this.senterLensMaterials) {
      mat.emissiveIntensity = this.loadout.senterAttached && this.loadout.senterOn ? 4.4 : 0.0;
    }
  }

  public rotateLook(deltaX: number, deltaY: number) {
    const adsScale = THREE.MathUtils.lerp(1, this.loadout.scopeAttached ? 0.34 : 0.6, this.adsBlend);
    const sensitivity = 0.0052 * this.sensitivityMultiplier * adsScale;
    this.yaw -= deltaX * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaY * sensitivity, -1.18, 1.18);
  }

  public triggerReload() {
    if (!this.activeWeapon) return;
    if (this.loadout.bagOpen) return;
    const res = startReload(this.ammoState);
    if (!res.started || !res.kind) return;
    this.ammoState = res.state;
    this.weaponActionBusy = 'reload';
    this.reloadFallbackTimer = res.kind === 'fast' ? 1.9 : 3.0;
    this.fireSuppressSprintTimer = 0;
    soundEngine.unlock();
    soundEngine.playReload(res.kind);
    const clipName = res.kind === 'fast' ? 'Reload_Fast' : 'Reload_Complete';
    this.playWeaponAction(clipName, true, 0.1);
    this.emitAmmo();
  }

  public triggerJump() {
    soundEngine.unlock();
    if (this.input.crouch) {
      this.input.crouch = false;
      this.callbacks.onCrouchChange?.(false);
    }
    this.jumpBufferTimer = 0.14;
  }

  public start() {
    if (this.frameId !== 0) return;
    this.clock.getDelta();
    this.scheduleNextFrame();
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  /** Fast zero-GC ray vs AABB slab test against all 3 shooting boards. */
  private raycastBoards(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { board: TargetBoard; t: number; normalZ: number } | null {
    let bestT = maxDist;
    let bestBoard: TargetBoard | null = null;
    let bestNormalZ = 1;

    for (const b of this.targetBoards) {
      const minX = b.centerX - b.halfW;
      const maxX = b.centerX + b.halfW;
      const minY = b.centerY - b.halfH;
      const maxY = b.centerY + b.halfH;
      const minZ = b.centerZ - b.halfD;
      const maxZ = b.centerZ + b.halfD;

      let tmin = -Infinity;
      let tmax = Infinity;
      let hitNz = 1;

      if (Math.abs(dir.x) < 1e-6) {
        if (origin.x < minX || origin.x > maxX) continue;
      } else {
        const invX = 1 / dir.x;
        let t1 = (minX - origin.x) * invX;
        let t2 = (maxX - origin.x) * invX;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNz = 0;
        }
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dir.y) < 1e-6) {
        if (origin.y < minY || origin.y > maxY) continue;
      } else {
        const invY = 1 / dir.y;
        let t1 = (minY - origin.y) * invY;
        let t2 = (maxY - origin.y) * invY;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNz = 0;
        }
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dir.z) < 1e-6) {
        if (origin.z < minZ || origin.z > maxZ) continue;
      } else {
        const invZ = 1 / dir.z;
        let t1 = (minZ - origin.z) * invZ;
        let t2 = (maxZ - origin.z) * invZ;
        let nz = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nz = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          hitNz = nz;
        }
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (tmin >= 0 && tmin < bestT) {
        bestT = tmin;
        bestBoard = b;
        bestNormalZ = hitNz !== 0 ? hitNz : origin.z >= b.centerZ ? 1 : -1;
      }
    }

    if (!bestBoard) return null;
    return { board: bestBoard, t: bestT, normalZ: bestNormalZ };
  }

  private computeCrosshairTarget(out: THREE.Vector3): boolean {
    this.camera.getWorldPosition(_camPos);
    this.camera.getWorldDirection(_lookDir);
    _lookDir.normalize();

    const minT = 0.25;

    const maxDist = 95;
    let bestT = maxDist;
    let hasHit = false;
    _targetNormal.set(0, 1, 0);

    // 1. Check the 2 shooting boards first
    const boardHit = this.raycastBoards(_camPos, _lookDir, bestT);
    if (boardHit && boardHit.t > 0.08) {
      bestT = boardHit.t;
      hasHit = true;
      _targetNormal.set(0, 0, boardHit.normalZ);
    }

    // 1b. Check live bone-tracked zombie hit zones (minDist = 0 so point-blank zombies ALWAYS lock!)
    if (this.zombies) {
      const zHit = this.zombies.raycast(_camPos, _lookDir, bestT, 0.0);
      if (zHit && zHit.t >= 0 && zHit.t < bestT) {
        bestT = zHit.t;
        hasHit = true;
        _targetNormal.copy(zHit.normal);
      }
    }

    // 2. Check flat ground y = 0.015
    if (_lookDir.y < -0.001) {
      const tg = (0.015 - _camPos.y) / _lookDir.y;
      if (tg > minT && tg < bestT) {
        bestT = tg;
        hasHit = true;
        _targetNormal.set(0, 1, 0);
      }
    }

    out.copy(_camPos).addScaledVector(_lookDir, bestT);
    return hasHit;
  }

  private fireShot() {
    if (!this.activeWeapon) return;
    if (this.ammoState.reloading) return;

    const round = consumeRound(this.ammoState);
    if (round.empty) {
      this.shootCooldown = 0.28;
      soundEngine.playEmpty();
      this.triggerReload();
      return;
    }
    if (!round.fired) return;
    this.ammoState = round.state;
    this.emitAmmo();

    this.shootCooldown = this.activeWeapon.fireInterval ?? 0.105;
    this.muzzleTimer = 0.05;
    // Smoothly raise weapon straight when firing during sprint
    this.fireSuppressSprintTimer = 0.28;

    // Play native AK-74M recoil animation
    if (this.weaponActions['Shot']) {
      this.weaponActionBusy = 'shot';
      this.playWeaponAction('Shot', true, 0.02);
    }

    const adsDamp = this.adsBlend > 0.5 ? 0.52 : 1.0;
    const crouchDamp = THREE.MathUtils.lerp(1.0, 0.65, this.crouchBlend);
    const animDamp = this.activeWeapon.hasNativeAnimations ? 0.34 : 1.0;
    const totalDamp = adsDamp * crouchDamp * animDamp;
    this.recoilVelZ += 1.55 * totalDamp;
    this.recoilVelPitch += (2.4 + Math.random() * 0.5) * totalDamp;
    this.recoilVelRoll += (Math.random() - 0.5) * 1.45 * totalDamp;

    this.camKickPitch = Math.min(0.05, this.camKickPitch + 0.0115 * adsDamp * crouchDamp);
    this.camKickYaw += (Math.random() - 0.5) * 0.005 * adsDamp * crouchDamp;

    this.camera.updateMatrixWorld(true);
    const usingScopeOverlay = this.loadout.scopeAttached && this.adsBlend > 0.78;
    this.camera.getWorldPosition(_camPos);
    this.camera.getWorldDirection(_lookDir);
    _lookDir.normalize();

    if (usingScopeOverlay) {
      _muzzleWorld.copy(_camPos).addScaledVector(_lookDir, 0.8);
      _muzzleWorld.y -= 0.08;
    } else {
      this.muzzleAnchor.getWorldPosition(_muzzleWorld);
    }

    // Bulletproof AAA hybrid point-blank check:
    // Any zombie within 2.6m of the camera crosshair registers INSTANTLY on-trigger
    // (eliminates muzzle-past-zombie parallax, inside-sphere misses, and backwards bullets!)
    let instantZombieHit = false;
    if (this.zombies) {
      const nearBoard = this.raycastBoards(_camPos, _lookDir, 2.6);
      const pbMax = nearBoard ? nearBoard.t : 2.6;
      const pbHit = this.zombies.raycast(_camPos, _lookDir, pbMax, 0.0);
      if (pbHit) {
        const result = this.zombies.applyHit(pbHit, this.playerPos, _lookDir);
        this.spawnZombieHitFx(result.point, result.normal, result.isHeadshot, _lookDir, result.killed);
        instantZombieHit = true;
      }
    }

    if (instantZombieHit) {
      _barrelDir.copy(_lookDir);
    } else {
      this.computeCrosshairTarget(_targetPoint);
      _barrelDir.copy(_targetPoint).sub(_muzzleWorld);
      const lenSq = _barrelDir.lengthSq();
      if (lenSq < 0.01) {
        _barrelDir.copy(_lookDir);
      } else {
        _barrelDir.divideScalar(Math.sqrt(lenSq));
        // Never allow tracer direction to flip backwards past a very close object!
        if (_barrelDir.dot(_lookDir) < 0.25) {
          _barrelDir.copy(_lookDir);
        }
      }

      // Pooled tracer bullet aimed straight at crosshair target
      const bullet = this.getFreeBullet();
      bullet.active = true;
      bullet.life = 1.25;
      bullet.vel.copy(_barrelDir).multiplyScalar(92);
      bullet.mesh.position.copy(_muzzleWorld);
      bullet.mesh.lookAt(
        _muzzleWorld.x + _barrelDir.x * 10,
        _muzzleWorld.y + _barrelDir.y * 10,
        _muzzleWorld.z + _barrelDir.z * 10
      );
      bullet.mesh.visible = true;
    }

    // Position world-space muzzle flash right at muzzle tip & randomize rotation/size
    this.muzzleFlashGroup.position.copy(_muzzleWorld).addScaledVector(_barrelDir, 0.05);
    this.muzzleSpriteMain.material.rotation = Math.random() * Math.PI * 2;
    this.muzzleSpriteGlow.material.rotation = Math.random() * Math.PI * 2;
    const fScale = 0.86 + Math.random() * 0.36;
    this.muzzleSpriteMain.scale.set(0.42 * fScale, 0.42 * fScale, 1);
    this.muzzleSpriteGlow.scale.set(0.72 * fScale, 0.72 * fScale, 1);

    if (!usingScopeOverlay) {
      // Smooth billowing translucent muzzle smoke sprite
      const smoke = this.getFreeSprite();
      smoke.active = true;
      smoke.mat.map = this.smokeTex;
      smoke.mat.color.setHex(0xdfd6cc);
      smoke.mat.blending = THREE.NormalBlending;
      smoke.mat.rotation = Math.random() * Math.PI * 2;
      smoke.sprite.position.copy(_muzzleWorld).addScaledVector(_barrelDir, 0.14);
      smoke.vel.set(
        _barrelDir.x * 1.4 + (Math.random() - 0.5) * 0.35,
        _barrelDir.y * 1.4 + 0.85 + Math.random() * 0.45,
        _barrelDir.z * 1.4 + (Math.random() - 0.5) * 0.35
      );
      smoke.life = 0.48;
      smoke.maxLife = 0.48;
      smoke.gravity = -0.55;
      smoke.startScale = 0.18;
      smoke.endScale = 0.78;
      smoke.peakOpacity = 0.34;
      smoke.rotSpeed = (Math.random() - 0.5) * 1.6;
      smoke.sprite.scale.setScalar(smoke.startScale);
      smoke.mat.opacity = smoke.peakOpacity;
      smoke.sprite.visible = true;

      // Pooled spinning hollow brass 5.56 shell casing ejecting to the right
      this.ejectAnchor.getWorldPosition(_ejectWorld);
      this.camera.getWorldDirection(_lookDir);
      _right.crossVectors(_lookDir, _up).normalize();
      const shell = this.getFreeShell();
      shell.active = true;
      shell.bounces = 0;
      shell.life = 2.9;
      shell.group.position.copy(_ejectWorld);
      shell.group.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI / 2);
      shell.vel
        .copy(_right)
        .multiplyScalar(2.35 + Math.random() * 0.85)
        .addScaledVector(_up, 1.85 + Math.random() * 0.65)
        .addScaledVector(_lookDir, -0.45 + Math.random() * 0.3);
      shell.rotVel.set(
        (Math.random() - 0.5) * 28,
        (Math.random() - 0.5) * 24,
        (Math.random() - 0.5) * 26
      );
      shell.group.visible = true;
    }

    soundEngine.playShoot();
    this.zombies?.alertAllByGunshot(this.playerPos);
  }

  /** Lightweight wounded zombie blood drip reusing pooled ground blood decals. */
  private spawnBloodDrip(x: number, z: number, scale: number) {
    const decal = this.getFreeBloodDecal();
    decal.active = true;
    decal.life = 16;
    decal.mat.opacity = 0.72;
    decal.mesh.position.set(x, 0.0155, z);
    decal.mesh.rotation.y = Math.random() * Math.PI * 2;
    decal.mesh.scale.set(scale, 1, scale * (0.86 + Math.random() * 0.24));
    decal.mesh.visible = true;
  }

  /** Realistic multi-layer gunshot gore FX: backlit arterial flash, directional exit jets, silky aerosol mist, fine micro-droplets, tumbling torn-flesh chunks & trailing pools. */
  private spawnZombieHitFx(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    isHeadshot: boolean,
    bulletDir: THREE.Vector3,
    killed: boolean
  ) {
    const isNight = this.timeOfDay === 'night';
    const shade = isNight ? 0.58 : this.timeOfDay === 'sunset' ? 0.90 : 1.0;

    // 1. Subtle backlit wet arterial impact glint (soft organic sheen, never neon!)
    if (isHeadshot || killed) {
      const flash = this.getFreeSprite();
      flash.active = true;
      flash.mat.map = this.sparkTex;
      flash.mat.color.setHex(isHeadshot ? 0xb91c1c : 0x7f1d1d);
      flash.mat.blending = THREE.AdditiveBlending;
      flash.sprite.position.copy(point);
      flash.vel.set(0, 0.16, 0);
      flash.drag = 4.0;
      flash.life = 0.075;
      flash.maxLife = 0.075;
      flash.gravity = 0;
      flash.startScale = isHeadshot ? 0.19 : 0.14;
      flash.endScale = isHeadshot ? 0.44 : 0.30;
      flash.peakOpacity = isNight ? 0.42 : 0.46;
      flash.rotSpeed = 0;
      flash.sprite.scale.setScalar(flash.startScale);
      flash.mat.opacity = flash.peakOpacity;
      flash.sprite.visible = true;
    }

    // 2. High-velocity directional arterial spray jets aligned to exit trajectory with fast air drag
    const m = this.camera.matrixWorld.elements;
    const camRx = m[0], camRy = m[1], camRz = m[2];
    const camUx = m[4], camUy = m[5], camUz = m[6];
    const streakCount = isHeadshot ? 5 : killed ? 4 : 2;
    for (let i = 0; i < streakCount; i++) {
      const st = this.getFreeSprite();
      st.active = true;
      st.mat.map = this.bloodStreakTex;
      const baseColor = i === 0 ? 0xe8d0d0 : i % 2 === 0 ? 0xa91a1f : 0x6f0b10;
      st.mat.color.setHex(baseColor).multiplyScalar(shade);
      st.mat.blending = THREE.NormalBlending;

      const spread = isHeadshot ? 1.65 : 1.05;
      const vx = bulletDir.x * (3.2 + Math.random() * 2.8) + (Math.random() - 0.5) * spread;
      const vy = bulletDir.y * 0.85 + 0.38 + (Math.random() - 0.2) * spread * 0.9;
      const vz = bulletDir.z * (3.2 + Math.random() * 2.8) + (Math.random() - 0.5) * spread;

      const projX = vx * camRx + vy * camRy + vz * camRz;
      const projY = vx * camUx + vy * camUy + vz * camUz;
      st.mat.rotation =
        Math.abs(projX) + Math.abs(projY) > 0.05
          ? Math.atan2(projY, projX)
          : (Math.random() - 0.5) * 0.9;

      st.sprite.position.set(
        point.x + bulletDir.x * (0.06 + i * 0.045),
        point.y + (Math.random() - 0.5) * 0.06,
        point.z + bulletDir.z * (0.06 + i * 0.045)
      );
      st.vel.set(vx * 0.62, vy * 0.52, vz * 0.62);
      st.drag = 4.2;
      st.life = (isHeadshot ? 0.28 : 0.22) + Math.random() * 0.09;
      st.maxLife = st.life;
      st.gravity = 6.2;
      st.aspectX = 2.35 + Math.random() * 0.55;
      st.startScale = isHeadshot ? 0.19 : 0.14;
      st.endScale = isHeadshot ? 0.50 : killed ? 0.40 : 0.31;
      st.peakOpacity = isNight ? 0.82 : 0.90;
      st.rotSpeed = 0;
      st.sprite.scale.set(st.startScale * st.aspectX, st.startScale, 1);
      st.mat.opacity = st.peakOpacity;
      st.sprite.visible = true;
    }

    // 3. Silky fine atomized crimson aerosol mist (expands fast then hangs softly via fluid drag!)
    const mistCount = isHeadshot ? 6 : killed ? 5 : 4;
    for (let i = 0; i < mistCount; i++) {
      const isExit = i >= Math.ceil(mistCount / 2);
      const mist = this.getFreeSprite();
      mist.active = true;
      mist.mat.map = this.bloodMistTex;
      mist.mat.color
        .setHex(i === 0 ? 0xeac9c9 : isExit ? 0xa31b20 : 0x731015)
        .multiplyScalar(shade);
      mist.mat.blending = THREE.NormalBlending;
      mist.mat.rotation = Math.random() * Math.PI * 2;
      mist.sprite.position.copy(point);
      if (isExit) {
        mist.vel.set(
          bulletDir.x * (2.6 + Math.random() * 2.4) + (Math.random() - 0.5) * 1.3,
          bulletDir.y * 0.65 + 0.38 + Math.random() * 0.92,
          bulletDir.z * (2.6 + Math.random() * 2.4) + (Math.random() - 0.5) * 1.3
        );
      } else {
        mist.vel.set(
          normal.x * (1.2 + Math.random() * 1.35) + (Math.random() - 0.5) * 0.95,
          normal.y * 0.48 + 0.32 + Math.random() * 0.78,
          normal.z * (1.2 + Math.random() * 1.35) + (Math.random() - 0.5) * 0.95
        );
      }
      mist.drag = 4.6;
      mist.life = (isHeadshot ? 0.58 : 0.46) + Math.random() * 0.22;
      mist.maxLife = mist.life;
      mist.gravity = 2.6;
      mist.startScale = isHeadshot ? 0.16 : 0.12;
      mist.endScale = isHeadshot ? 0.92 : killed ? 0.76 : 0.58;
      mist.peakOpacity = isHeadshot ? 0.76 : 0.66;
      mist.rotSpeed = (Math.random() - 0.5) * 2.2;
      mist.sprite.scale.setScalar(mist.startScale);
      mist.mat.opacity = mist.peakOpacity;
      mist.sprite.visible = true;
    }

    // 4. Fine ballistic liquid blood droplets & pinpoint micro-spray beads (smooth natural arcs!)
    const dropCount = isHeadshot ? 16 : killed ? 12 : 9;
    for (let i = 0; i < dropCount; i++) {
      const isFine = i % 2 === 1;
      const drop = this.getFreeSprite();
      drop.active = true;
      drop.mat.map = this.bloodDropTex;
      drop.mat.color
        .setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xb92226 : 0x5c070c)
        .multiplyScalar(shade);
      drop.mat.blending = THREE.NormalBlending;
      drop.mat.rotation = Math.random() * Math.PI * 2;
      drop.sprite.position.copy(point);
      const outDirX = i % 4 === 0 ? normal.x : bulletDir.x;
      const outDirZ = i % 4 === 0 ? normal.z : bulletDir.z;
      const speed = (isFine ? 2.4 : 1.9) + Math.random() * (isHeadshot ? 4.4 : 3.1);
      drop.vel.set(
        outDirX * speed + (Math.random() - 0.5) * 2.4,
        0.65 + Math.random() * (isHeadshot ? 3.1 : 2.1),
        outDirZ * speed + (Math.random() - 0.5) * 2.4
      );
      drop.drag = isFine ? 2.2 : 1.1;
      drop.floorBounce = false;
      drop.life = (isFine ? 0.42 : 0.50) + Math.random() * 0.24;
      drop.maxLife = drop.life;
      drop.gravity = isFine ? 10.6 : 13.8;
      drop.startScale = isFine ? 0.045 + Math.random() * 0.042 : 0.085 + Math.random() * 0.065;
      drop.endScale = isFine ? 0.07 + Math.random() * 0.05 : 0.12 + Math.random() * 0.07;
      drop.peakOpacity = 0.94;
      drop.rotSpeed = (Math.random() - 0.5) * (isFine ? 9.5 : 6.2);
      drop.sprite.scale.setScalar(drop.startScale);
      drop.mat.opacity = drop.peakOpacity;
      drop.sprite.visible = true;
    }

    // 5. Realistic torn-flesh / shredded meat & gore chunks (tumble heavily & bounce cleanly on the dirt!)
    const chunkCount = isHeadshot ? 8 : killed ? 6 : 3;
    for (let i = 0; i < chunkCount; i++) {
      const ch = this.getFreeSprite();
      ch.active = true;
      ch.mat.map = this.fleshChunkTex;
      ch.mat.color
        .setHex(i % 3 === 0 ? 0xd8a8a8 : i % 3 === 1 ? 0x8f1216 : 0x4f070a)
        .multiplyScalar(shade);
      ch.mat.blending = THREE.NormalBlending;
      ch.mat.rotation = Math.random() * Math.PI * 2;
      ch.sprite.position.copy(point);
      const useExit = i >= 1;
      const dx = useExit ? bulletDir.x : normal.x;
      const dz = useExit ? bulletDir.z : normal.z;
      const spd = 1.65 + Math.random() * (isHeadshot ? 3.8 : 2.6);
      ch.vel.set(
        dx * spd + (Math.random() - 0.5) * 2.1,
        0.95 + Math.random() * (isHeadshot ? 2.8 : 1.9),
        dz * spd + (Math.random() - 0.5) * 2.1
      );
      ch.drag = 0.65;
      ch.floorBounce = true;
      ch.life = 0.72 + Math.random() * 0.42;
      ch.maxLife = ch.life;
      ch.gravity = 16.8;
      ch.aspectX = 0.85 + Math.random() * 0.45;
      ch.startScale = 0.055 + Math.random() * (isHeadshot ? 0.068 : 0.048);
      ch.endScale = ch.startScale * 0.92;
      ch.peakOpacity = 0.98;
      ch.rotSpeed = (Math.random() - 0.5) * 14.0;
      ch.sprite.scale.set(ch.startScale * ch.aspectX, ch.startScale, 1);
      ch.mat.opacity = ch.peakOpacity;
      ch.sprite.visible = true;
    }

    // 6. Primary persistent glossy ground blood splatter pool shifted forward along bulletDir
    const decal = this.getFreeBloodDecal();
    decal.active = true;
    decal.life = killed ? 55 : 34;
    decal.mat.opacity = killed ? 0.95 : 0.82;
    const spreadX = point.x + bulletDir.x * (0.34 + Math.random() * 0.48) + (Math.random() - 0.5) * 0.24;
    const spreadZ = point.z + bulletDir.z * (0.34 + Math.random() * 0.48) + (Math.random() - 0.5) * 0.24;
    decal.mesh.position.set(spreadX, 0.016, spreadZ);
    decal.mesh.rotation.y = Math.random() * Math.PI * 2;
    const baseScale = isHeadshot ? 2.55 : killed ? 2.15 : 1.05 + Math.random() * 0.5;
    decal.mesh.scale.set(baseScale, 1, baseScale * (0.85 + Math.random() * 0.3));
    decal.mesh.visible = true;

    // 7. Smaller trailing satellite splatter on headshots/kills for authentic directional exit trail
    if (isHeadshot || killed) {
      const sat = this.getFreeBloodDecal();
      sat.active = true;
      sat.life = killed ? 48 : 30;
      sat.mat.opacity = 0.84;
      const dist = 0.95 + Math.random() * 0.85;
      sat.mesh.position.set(
        point.x + bulletDir.x * dist + (Math.random() - 0.5) * 0.4,
        0.0158,
        point.z + bulletDir.z * dist + (Math.random() - 0.5) * 0.4
      );
      sat.mesh.rotation.y = Math.random() * Math.PI * 2;
      const satScale = isHeadshot ? 1.15 + Math.random() * 0.45 : 0.85 + Math.random() * 0.35;
      sat.mesh.scale.set(satScale, 1, satScale * (0.72 + Math.random() * 0.35));
      sat.mesh.visible = true;
    }
  }

  private spawnDirtHit(x: number, z: number) {
    // 1. Subtle brief sunlit grit glint (soft dirt doesn't throw harsh welding sparks)
    const sp = this.getFreeSprite();
    sp.active = true;
    sp.mat.map = this.sparkTex;
    sp.mat.color.setHex(0xffe6b8);
    sp.mat.blending = THREE.AdditiveBlending;
    sp.sprite.position.set(x, 0.08, z);
    sp.vel.set(0, 0.85, 0);
    sp.life = 0.09;
    sp.maxLife = 0.09;
    sp.gravity = 0;
    sp.startScale = 0.16;
    sp.endScale = 0.36;
    sp.peakOpacity = 0.42;
    sp.rotSpeed = 0;
    sp.sprite.scale.setScalar(sp.startScale);
    sp.mat.opacity = sp.peakOpacity;
    sp.sprite.visible = true;

    // 2. Sharp dark subsoil eruption jet bursting straight upward from the impact
    const jet = this.getFreeSprite();
    jet.active = true;
    jet.mat.map = this.smokeTex;
    jet.mat.color.setHex(0x634830);
    jet.mat.blending = THREE.NormalBlending;
    jet.mat.rotation = Math.random() * Math.PI * 2;
    jet.sprite.position.set(x, 0.12, z);
    jet.vel.set((Math.random() - 0.5) * 0.45, 2.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.45);
    jet.life = 0.38;
    jet.maxLife = 0.38;
    jet.gravity = 5.5;
    jet.startScale = 0.22;
    jet.endScale = 0.82;
    jet.peakOpacity = 0.72;
    jet.rotSpeed = (Math.random() - 0.5) * 2.2;
    jet.sprite.scale.setScalar(jet.startScale);
    jet.mat.opacity = jet.peakOpacity;
    jet.sprite.visible = true;

    // 3. Soft drifting dry khaki dust cloud sprites
    for (let i = 0; i < 2; i++) {
      const dust = this.getFreeSprite();
      dust.active = true;
      dust.mat.map = this.smokeTex;
      dust.mat.color.setHex(0xa88a68);
      dust.mat.blending = THREE.NormalBlending;
      dust.mat.rotation = Math.random() * Math.PI * 2;
      dust.sprite.position.set(x + (Math.random() - 0.5) * 0.16, 0.16, z + (Math.random() - 0.5) * 0.16);
      dust.vel.set((Math.random() - 0.5) * 0.9, 1.05 + Math.random() * 0.65, (Math.random() - 0.5) * 0.9);
      dust.life = 0.68 + Math.random() * 0.2;
      dust.maxLife = dust.life;
      dust.gravity = -0.3;
      dust.startScale = 0.36;
      dust.endScale = 1.38;
      dust.peakOpacity = 0.42;
      dust.rotSpeed = (Math.random() - 0.5) * 1.4;
      dust.sprite.scale.setScalar(dust.startScale);
      dust.mat.opacity = dust.peakOpacity;
      dust.sprite.visible = true;
    }

    // 4. Organic shattered dirt clods bursting outward and bouncing onto the grass
    for (let i = 0; i < 5; i++) {
      const d = this.getFreeDebris();
      d.active = true;
      d.life = 0.55 + Math.random() * 0.28;
      d.mesh.material = this.debrisMat;
      d.mesh.position.set(x + (Math.random() - 0.5) * 0.08, 0.04, z + (Math.random() - 0.5) * 0.08);
      d.mesh.scale.set(
        0.65 + Math.random() * 0.85,
        0.55 + Math.random() * 0.7,
        0.65 + Math.random() * 0.85
      );
      d.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      d.vel.set(
        (Math.random() - 0.5) * 4.8,
        3.0 + Math.random() * 3.8,
        (Math.random() - 0.5) * 4.8
      );
      d.mesh.visible = true;
    }

    // 5. Persistent realistic torn-earth bullet crater (lasts ~60s then fades smoothly)
    const decal = this.getFreeDecal();
    decal.active = true;
    decal.life = 60;
    decal.mat.opacity = 1;
    decal.mesh.position.set(x, 0.012, z);
    decal.mesh.rotation.y = Math.random() * Math.PI * 2;
    decal.mesh.scale.setScalar(0.88 + Math.random() * 0.44);
    decal.mesh.visible = true;
  }

  /** Realistic material-specific bullet impact on Wood, Steel, or Tempered Glass boards (never breaks!). */
  private spawnBoardHit(
    board: TargetBoard,
    x: number,
    y: number,
    z: number,
    normalZ: number
  ) {
    // Tactile recoil shake on the board stand
    board.shakeVel += (normalZ > 0 ? -1 : 1) * (board.kind === 'metal' ? 1.85 : 1.25);

    // 1. Impact decal attached to the shaking board pivot so it stays locked on the board
    const decal = this.getFreeBoardDecal();
    decal.active = true;
    decal.life = 60;
    decal.mat.opacity = 1;
    if (board.kind === 'wood') {
      decal.mat.map = this.woodHoleTex;
      decal.mesh.scale.setScalar(0.22 + Math.random() * 0.06);
      decal.mesh.renderOrder = 2;
    } else {
      decal.mat.map = this.metalDentTex;
      decal.mesh.scale.setScalar(0.21 + Math.random() * 0.05);
      decal.mesh.renderOrder = 2;
    }
    decal.mat.needsUpdate = true;

    if (decal.mesh.parent !== board.pivot) {
      board.pivot.add(decal.mesh);
    }
    const micro = (board.decalCounter++ % 12) * 0.0008;
    const localZ = (board.halfD + 0.008 + micro) * (normalZ >= 0 ? 1 : -1);
    decal.mesh.position.set(x - board.centerX, y, localZ);
    decal.mesh.rotation.set(0, normalZ >= 0 ? 0 : Math.PI, Math.random() * Math.PI * 2);
    decal.mesh.visible = true;

    // 2. Material-specific particles & sound
    if (board.kind === 'wood') {
      soundEngine.playImpactWood();

      // Warm tan sawdust puff
      const puff = this.getFreeSprite();
      puff.active = true;
      puff.mat.map = this.smokeTex;
      puff.mat.color.setHex(0xd6b07c);
      puff.mat.blending = THREE.NormalBlending;
      puff.mat.rotation = Math.random() * Math.PI * 2;
      puff.sprite.position.set(x, y, z + normalZ * 0.06);
      puff.vel.set((Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.35, normalZ * 1.1);
      puff.life = 0.42;
      puff.maxLife = 0.42;
      puff.gravity = 0.4;
      puff.startScale = 0.18;
      puff.endScale = 0.68;
      puff.peakOpacity = 0.5;
      puff.rotSpeed = (Math.random() - 0.5) * 1.8;
      puff.sprite.scale.setScalar(puff.startScale);
      puff.mat.opacity = puff.peakOpacity;
      puff.sprite.visible = true;

      // Flying wood splinter chips
      for (let i = 0; i < 4; i++) {
        const d = this.getFreeDebris();
        d.active = true;
        d.life = 0.5 + Math.random() * 0.25;
        d.mesh.material = this.woodChipMat;
        d.mesh.position.set(x, y, z + normalZ * 0.05);
        d.mesh.scale.set(0.45 + Math.random() * 0.5, 0.35 + Math.random() * 0.35, 1.4 + Math.random() * 0.8);
        d.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        d.vel.set(
          (Math.random() - 0.5) * 4.4,
          1.4 + Math.random() * 2.8,
          normalZ * (2.6 + Math.random() * 2.4)
        );
        d.mesh.visible = true;
      }
    } else if (board.kind === 'metal') {
      soundEngine.playImpactMetal();

      // Hot bright white-gold impact flash + spark shower
      for (let i = 0; i < 4; i++) {
        const sp = this.getFreeSprite();
        sp.active = true;
        sp.mat.map = this.sparkTex;
        sp.mat.color.setHex(i === 0 ? 0xffffff : 0xffb84a);
        sp.mat.blending = THREE.AdditiveBlending;
        sp.sprite.position.set(x, y, z + normalZ * 0.06);
        sp.vel.set(
          i === 0 ? 0 : (Math.random() - 0.5) * 5.2,
          i === 0 ? 0 : 1.0 + Math.random() * 3.4,
          i === 0 ? normalZ * 0.1 : normalZ * (2.8 + Math.random() * 3.2)
        );
        sp.life = i === 0 ? 0.1 : 0.24 + Math.random() * 0.14;
        sp.maxLife = sp.life;
        sp.gravity = i === 0 ? 0 : 12.0;
        sp.startScale = i === 0 ? 0.38 : 0.16;
        sp.endScale = i === 0 ? 0.12 : 0.05;
        sp.peakOpacity = i === 0 ? 1.0 : 0.92;
        sp.rotSpeed = 0;
        sp.sprite.scale.setScalar(sp.startScale);
        sp.mat.opacity = sp.peakOpacity;
        sp.sprite.visible = true;
      }

      // Tiny metallic puff of vaporized lead
      const puff = this.getFreeSprite();
      puff.active = true;
      puff.mat.map = this.smokeTex;
      puff.mat.color.setHex(0xd6dbe0);
      puff.mat.blending = THREE.NormalBlending;
      puff.mat.rotation = Math.random() * Math.PI * 2;
      puff.sprite.position.set(x, y, z + normalZ * 0.08);
      puff.vel.set((Math.random() - 0.5) * 0.5, 0.45, normalZ * 0.8);
      puff.life = 0.32;
      puff.maxLife = 0.32;
      puff.gravity = -0.2;
      puff.startScale = 0.16;
      puff.endScale = 0.56;
      puff.peakOpacity = 0.34;
      puff.rotSpeed = (Math.random() - 0.5) * 2.0;
      puff.sprite.scale.setScalar(puff.startScale);
      puff.mat.opacity = puff.peakOpacity;
      puff.sprite.visible = true;
    }
  }

  private tick() {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    // Smooth adaptive DPR stabilizer + auto tier fallback on real GPUs (silky smooth on HP kentang & flagship!)
    if (!this.isSoftwareGl && rawDt > 0.001 && rawDt < 0.25) {
      const frameMs = rawDt * 1000;
      this.frameTimeEma = this.frameTimeEma * 0.9 + frameMs * 0.1;
      this.perfEvalTimer += rawDt;
      if (this.frameTimeEma < 14.2 && this.activePixelRatio < this.targetPixelRatio) {
        this.perfRecoverTimer += rawDt;
      } else {
        this.perfRecoverTimer = 0;
      }
      if (this.perfEvalTimer >= 0.45) {
        this.perfEvalTimer = 0;
        let nextDpr = this.activePixelRatio;
        if (this.frameTimeEma > 20.5 && this.activePixelRatio > this.minPixelRatio) {
          // Proportional down-step stabilizes heavy combat bursts fast with zero stuttering
          const dropStep = this.frameTimeEma > 28.0 ? 0.16 : 0.09;
          nextDpr = Math.max(
            this.minPixelRatio,
            Math.round((this.activePixelRatio - dropStep) * 100) / 100
          );
          this.slowEvalCount = 0;
          this.perfRecoverTimer = 0;
        } else if (
          this.perfRecoverTimer >= 2.0 &&
          this.activePixelRatio < this.targetPixelRatio
        ) {
          // Smooth hysteresis prevents jarring resolution pumping while restoring full HD crispness
          nextDpr = Math.min(
            this.targetPixelRatio,
            Math.round((this.activePixelRatio + 0.06) * 100) / 100
          );
          this.perfRecoverTimer = 0;
          this.slowEvalCount = 0;
        } else if (
          this.qualityMode === 'auto' &&
          this.qualityTier !== 'low' &&
          this.frameTimeEma > 33.0
        ) {
          this.slowEvalCount++;
          if (this.slowEvalCount >= 4) {
            this.slowEvalCount = 0;
            this.perfRecoverTimer = 0;
            const downgraded: QualityTier = this.qualityTier === 'high' ? 'medium' : 'low';
            this.applyGraphicsQualityTier(downgraded);
            return this.scheduleNextFrame();
          }
        } else {
          this.slowEvalCount = 0;
        }
        if (nextDpr !== this.activePixelRatio) {
          this.activePixelRatio = nextDpr;
          this.renderer.setPixelRatio(this.activePixelRatio);
          // false avoids CSS layout thrash on older mobile browsers during gameplay
          this.renderer.setSize(this.lastViewportW, this.lastViewportH, false);
        }
      }
    }

    this.update(dt);

    // Texel-snapped key shadow camera following player (eliminates shadow swimming & throttles cost on medium tier)
    if (this.renderer.shadowMap.enabled) {
      const snapX = Math.round(this.playerPos.x * 2) * 0.5;
      const snapZ = Math.round(this.playerPos.z * 2) * 0.5;
      this.keyLight.target.position.set(snapX, 0, snapZ);
      this.keyLight.position.set(
        snapX + this._keyLightOffset.x,
        this._keyLightOffset.y,
        snapZ + this._keyLightOffset.z
      );
      if (this.qualityTier === 'medium') {
        this.shadowFrameCounter = (this.shadowFrameCounter + 1) & 1;
        if (this.shadowFrameCounter === 0) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private update(dt: number) {
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_forward, _up).normalize();

    const dead = 0.08;
    const inX = !this.loadout.bagOpen && Math.abs(this.input.moveX) > dead ? this.input.moveX : 0;
    const inY = !this.loadout.bagOpen && Math.abs(this.input.moveY) > dead ? this.input.moveY : 0;

    _moveDir.set(0, 0, 0);
    _moveDir.addScaledVector(_right, inX);
    _moveDir.addScaledVector(_forward, inY);
    const moveMag = Math.min(1, _moveDir.length());
    if (moveMag > 0.001) {
      _moveDir.normalize().multiplyScalar(moveMag);
    }

    this.fireSuppressSprintTimer = Math.max(0, this.fireSuppressSprintTimer - dt);
    const isReloading = this.ammoState.reloading;
    const isAds = this.input.adsHeld && !this.loadout.bagOpen && !isReloading;
    const isCrouching = this.input.crouch && !this.loadout.bagOpen;
    const isMovingFast = !isCrouching && this.input.run && moveMag > 0.2 && !this.loadout.bagOpen;
    // Allow shooting, jumping, ADS/Skop, and gadgets freely even while running!
    this.isSprintPose =
      isMovingFast &&
      !isAds &&
      !this.input.shootHeld &&
      !isReloading &&
      this.fireSuppressSprintTimer <= 0;

    // Realistic human directional speed scaling (strafing & walking backward are slightly slower)
    const dirFactor =
      moveMag > 0.01
        ? THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(1.0, 0.86, Math.abs(inX) / Math.max(0.01, Math.abs(inX) + Math.abs(inY))),
            0.76,
            Math.max(0, -inY) / Math.max(0.01, Math.abs(inX) + Math.abs(inY))
          )
        : 1.0;

    const baseSpeed = isCrouching
      ? isAds
        ? this.crouchAdsSpeed
        : this.crouchSpeed
      : isMovingFast
        ? isAds
          ? 3.35
          : this.runSpeed
        : isAds
          ? 2.15
          : this.walkSpeed;
    const speed = baseSpeed * dirFactor;

    // Weighty natural human acceleration & braking inertia (smooth start/stop, no robotic snap!)
    const targetVx = _moveDir.x * speed;
    const targetVz = _moveDir.z * speed;
    const isAccelerating = moveMag > 0.08;
    const dampLambda = this.grounded ? (isAccelerating ? 7.8 : 9.2) : 3.6;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, dampLambda, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, dampLambda, dt);

    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !this.loadout.bagOpen) {
      this.playerVel.y = this.jumpSpeed;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      soundEngine.playJump();
    }

    this.playerVel.y -= this.gravity * dt;
    this.playerPos.addScaledVector(this.playerVel, dt);

    if (this.playerPos.y <= 0) {
      const wasAir = !this.grounded;
      const impact = Math.abs(this.playerVel.y);
      this.playerPos.y = 0;
      this.playerVel.y = 0;
      this.grounded = true;
      if (wasAir && impact > 2.5) {
        this.recoilVelPitch -= 0.45;
        soundEngine.playLand();
      }
    }

    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -this.mapHalfSize, this.mapHalfSize);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -this.mapHalfSize, this.mapHalfSize);

    // Keep player from walking through shooting boards & tactical range props
    const padX = 0.48;
    const padZ = 0.48;
    const obsList = this.allObstacles.length > 0 ? this.allObstacles : this.targetBoards;
    for (const b of obsList) {
      const dx = this.playerPos.x - b.centerX;
      const dz = this.playerPos.z - b.centerZ;
      const limX = b.halfW + padX;
      const limZ = b.halfD + padZ;
      if (Math.abs(dx) < limX && Math.abs(dz) < limZ) {
        const pushX = limX - Math.abs(dx);
        const pushZ = limZ - Math.abs(dz);
        if (pushZ < pushX) {
          this.playerPos.z = b.centerZ + (dz >= 0 ? limZ : -limZ);
        } else {
          this.playerPos.x = b.centerX + (dx >= 0 ? limX : -limX);
        }
      }
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.25) {
      const speedRatio = THREE.MathUtils.clamp(horizSpeed / this.walkSpeed, 0.4, 1.9);
      this.bobTime +=
        dt * (isMovingFast ? 8.5 : isCrouching ? 4.2 : isAds ? 4.8 : 6.2 * Math.min(1.15, speedRatio));
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        // Footstep audio cadence matching crouch, walk, and run speed
        this.stepTimer = isMovingFast
          ? isAds
            ? 0.45
            : 0.37
          : isCrouching
            ? isAds
              ? 0.84
              : 0.72
            : isAds
              ? 0.66
              : THREE.MathUtils.clamp(0.5 / Math.max(0.55, speedRatio), 0.44, 0.78);
        soundEngine.playStep(isMovingFast);
      }
    } else {
      this.bobTime += dt * 1.15;
      this.stepTimer = 0.14;
    }

    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, isAds ? 1 : 0, 14, dt);
    this.bagBlend = THREE.MathUtils.damp(this.bagBlend, this.loadout.bagOpen ? 1 : 0, 9, dt);
    this.crouchBlend = THREE.MathUtils.damp(
      this.crouchBlend,
      this.input.crouch && this.grounded ? 1 : 0,
      10.5,
      dt
    );
    this.eyeHeight = THREE.MathUtils.lerp(
      this.standingEyeHeight,
      this.crouchEyeHeight,
      this.crouchBlend
    );
    // Snappy raise when firing or scoping mid-sprint; smooth lower when sprinting freely
    this.sprintBlend = THREE.MathUtils.damp(
      this.sprintBlend,
      this.isSprintPose ? 1 : 0,
      this.isSprintPose ? 7.5 : 16,
      dt
    );

    const adsFov = this.loadout.scopeAttached ? 28 : 48;
    const targetFov = isAds ? adsFov : isMovingFast ? 67.5 : 64;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7.5, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Second-order recoil spring
    this.recoilVelZ += (-195 * this.recoilZ - 22 * this.recoilVelZ) * dt;
    this.recoilZ += this.recoilVelZ * dt;

    this.recoilVelPitch += (-185 * this.recoilPitch - 20 * this.recoilVelPitch) * dt;
    this.recoilPitch += this.recoilVelPitch * dt;

    this.recoilVelRoll += (-165 * this.recoilRoll - 18 * this.recoilVelRoll) * dt;
    this.recoilRoll += this.recoilVelRoll * dt;

    this.camKickPitch = THREE.MathUtils.damp(this.camKickPitch, 0, 14, dt);
    this.camKickYaw = THREE.MathUtils.damp(this.camKickYaw, 0, 14, dt);

    this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    if (this.weaponMixer) {
      this.weaponMixer.update(dt);
    }
    if (this.ammoState.reloading) {
      this.reloadFallbackTimer -= dt;
      if (this.reloadFallbackTimer <= 0) {
        this.ammoState = finishReload(this.ammoState);
        this.emitAmmo();
        this.returnWeaponToIdle(0.16);
      }
    }

    if (this.input.shootHeld && !this.loadout.bagOpen && !this.ammoState.reloading && this.shootCooldown <= 0) {
      this.fireShot();
    }

    const flashOn = this.muzzleTimer > 0 && !(this.loadout.scopeAttached && this.adsBlend > 0.78);
    this.muzzleSpriteMain.visible = flashOn;
    this.muzzleSpriteGlow.visible = flashOn;
    this.muzzleLight.visible = flashOn;
    if (flashOn) {
      this.muzzleAnchor.getWorldPosition(_muzzleWorld);
      this.muzzleFlashGroup.position.copy(_muzzleWorld);
      this.muzzleLight.intensity =
        this.timeOfDay === 'night'
          ? 12.5
          : this.timeOfDay === 'noon'
            ? 2.2
            : this.timeOfDay === 'morning'
              ? 2.8
              : 5.6;
    }

    // Update pooled bullets (swept segment test vs 3 boards + ground so zero tunneling!)
    for (const b of this.bulletPool) {
      if (!b.active) continue;
      const prevX = b.mesh.position.x;
      const prevY = b.mesh.position.y;
      const prevZ = b.mesh.position.z;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;

      _segOrigin.set(prevX, prevY, prevZ);
      _segDir.set(
        b.mesh.position.x - prevX,
        b.mesh.position.y - prevY,
        b.mesh.position.z - prevZ
      );
      const segLen = _segDir.length();
      if (segLen > 1e-5) {
        _segDir.divideScalar(segLen);
        const boardHit = this.raycastBoards(_segOrigin, _segDir, segLen);
        const zHit = this.zombies ? this.zombies.raycast(_segOrigin, _segDir, segLen, 0.0) : null;

        if (zHit && (!boardHit || zHit.t < boardHit.t)) {
          const result = this.zombies!.applyHit(zHit, this.playerPos, _segDir);
          this.spawnZombieHitFx(result.point, result.normal, result.isHeadshot, _segDir, result.killed);
          b.active = false;
          b.mesh.visible = false;
          continue;
        }
        if (boardHit) {
          const hx = prevX + _segDir.x * boardHit.t;
          const hy = prevY + _segDir.y * boardHit.t;
          const hz = prevZ + _segDir.z * boardHit.t;
          this.spawnBoardHit(boardHit.board, hx, hy, hz, boardHit.normalZ);
          b.active = false;
          b.mesh.visible = false;
          continue;
        }
      }

      if (b.mesh.position.y <= 0.02) {
        const denom = prevY - b.mesh.position.y;
        const frac = denom > 0.0001 ? THREE.MathUtils.clamp((prevY - 0.015) / denom, 0, 1) : 1;
        const hitX = THREE.MathUtils.lerp(prevX, b.mesh.position.x, frac);
        const hitZ = THREE.MathUtils.lerp(prevZ, b.mesh.position.z, frac);
        this.spawnDirtHit(hitX, hitZ);
        b.active = false;
        b.mesh.visible = false;
      } else if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
      }
    }

    // Update subtle recoil wobble on shooting boards
    for (const board of this.targetBoards) {
      if (Math.abs(board.shakeAngle) > 0.0005 || Math.abs(board.shakeVel) > 0.001) {
        board.shakeVel += (-210 * board.shakeAngle - 16 * board.shakeVel) * dt;
        board.shakeAngle = THREE.MathUtils.clamp(board.shakeAngle + board.shakeVel * dt, -0.09, 0.09);
        board.pivot.rotation.x = board.shakeAngle;
      }
    }

    // Update realistic Ch10 zombie AI, smooth multi-clip animation blending, IK & collisions
    if (this.zombies) {
      this.zombies.update(
        dt,
        this.playerPos,
        this.allObstacles.length > 0 ? this.allObstacles : this.targetBoards,
        this.mapHalfSize,
        (px, pz) => {
          this.playerPos.x = THREE.MathUtils.clamp(
            this.playerPos.x + px,
            -this.mapHalfSize,
            this.mapHalfSize
          );
          this.playerPos.z = THREE.MathUtils.clamp(
            this.playerPos.z + pz,
            -this.mapHalfSize,
            this.mapHalfSize
          );
        },
        (bx, bz, bScale) => this.spawnBloodDrip(bx, bz, bScale),
        this.yaw
      );
    }

    // Update pooled hollow brass shell casings
    for (const s of this.shellPool) {
      if (!s.active) continue;
      s.vel.y -= 14.5 * dt;
      s.group.position.addScaledVector(s.vel, dt);
      s.group.rotation.x += s.rotVel.x * dt;
      s.group.rotation.y += s.rotVel.y * dt;
      s.group.rotation.z += s.rotVel.z * dt;
      if (s.group.position.y < 0.015) {
        s.group.position.y = 0.015;
        if (s.bounces < 3 && Math.abs(s.vel.y) > 0.45) {
          soundEngine.playShellPing(s.bounces);
          s.bounces++;
        }
        s.vel.y *= -0.4;
        s.vel.x *= 0.62;
        s.vel.z *= 0.62;
        s.rotVel.multiplyScalar(0.55);
      }
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.group.visible = false;
      }
    }

    // Update smooth sprite smoke / dust / blood mist / flesh chunk pool with fluid drag & floor bounce
    for (const p of this.spritePool) {
      if (!p.active) continue;
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vel.x *= damp;
        p.vel.z *= damp;
        if (p.gravity < 5) p.vel.y *= damp;
      }
      p.vel.y -= p.gravity * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      if (p.floorBounce && p.sprite.position.y < 0.03) {
        p.sprite.position.y = 0.03;
        p.vel.y = Math.abs(p.vel.y) > 0.35 ? -p.vel.y * 0.28 : 0;
        p.vel.x *= 0.52;
        p.vel.z *= 0.52;
        p.rotSpeed *= 0.45;
      }
      p.mat.rotation += p.rotSpeed * dt;
      p.life -= dt;
      const t = 1 - Math.max(0, p.life / p.maxLife);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.set(s * p.aspectX, s, 1);
      // Smooth fade-out curve (no abrupt pop)
      p.mat.opacity = p.peakOpacity * Math.pow(1 - t, p.floorBounce ? 1.15 : 1.45);
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
      }
    }

    // Update tiny dirt debris pebbles
    for (const d of this.debrisPool) {
      if (!d.active) continue;
      d.vel.y -= 16 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += 12 * dt;
      d.mesh.rotation.z += 9 * dt;
      if (d.mesh.position.y < 0.02) {
        d.mesh.position.y = 0.02;
        d.vel.y *= -0.25;
        d.vel.x *= 0.55;
        d.vel.z *= 0.55;
      }
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      }
    }

    // Update persistent bullet-hole ground decals (fade out over final 6 seconds)
    for (const dec of this.decalPool) {
      if (!dec.active) continue;
      dec.life -= dt;
      if (dec.life <= 0) {
        dec.active = false;
        dec.mesh.visible = false;
      } else if (dec.life < 6) {
        dec.mat.opacity = Math.max(0, dec.life / 6);
      }
    }

    // Update persistent board impact decals (fade out over final 6 seconds)
    for (const dec of this.boardDecalPool) {
      if (!dec.active) continue;
      dec.life -= dt;
      if (dec.life <= 0) {
        dec.active = false;
        dec.mesh.visible = false;
      } else if (dec.life < 6) {
        dec.mat.opacity = Math.max(0, dec.life / 6);
      }
    }

    // Update persistent ground blood splatter decals (fade gently over final 8 seconds)
    for (const dec of this.bloodDecalPool) {
      if (!dec.active) continue;
      dec.life -= dt;
      if (dec.life <= 0) {
        dec.active = false;
        dec.mesh.visible = false;
      } else if (dec.life < 8) {
        dec.mat.opacity = Math.min(dec.mat.opacity, Math.max(0, (dec.life / 8) * 0.9));
      }
    }

    this.syncCameraAndWeapon(horizSpeed);
    this.syncLaserAndSenter();

    // Permanent crisp wet ground puddles & subtle moist sheen in ALL weather (zero falling rain!)
    const gu = this.groundMat.uniforms as GroundShaderUniforms;
    const elapsed = this.clock.elapsedTime;
    gu.uTime.value = elapsed;
    gu.uRain.value = 1.0;
    this.zombies?.setWetness(0.42);
    this.zombies?.setWoundShade(this.timeOfDay === 'night' ? 0.56 : this.timeOfDay === 'sunset' ? 0.88 : 1.0);
    if (!this.wetApplied) {
      this.wetApplied = true;
      if (this.woodPanelMat) {
        this.woodPanelMat.roughness = 0.56;
        this.woodPanelMat.envMapIntensity = 0.24;
      }
      if (this.metalPlateMat) {
        this.metalPlateMat.roughness = 0.16;
      }
      if (this.shadowReceiverMat) {
        this.shadowReceiverMat.opacity = this.baseShadowOpacity * 0.9;
      }
    }
    this.aaaEnv?.update(elapsed, 1.0, this.timeOfDay);
  }

  private syncCameraAndWeapon(horizSpeed: number) {
    const movingFactor = THREE.MathUtils.clamp(horizSpeed / this.walkSpeed, 0, 1.25);
    const scopeActive = this.loadout.scopeAttached && this.adsBlend > 0.78;
    const bobScale = THREE.MathUtils.lerp(1, 0.2, this.adsBlend) * THREE.MathUtils.lerp(1, 0.6, this.crouchBlend);
    const bobY = this.grounded
      ? Math.sin(this.bobTime * 2) * 0.022 * movingFactor * bobScale
      : 0;
    const idleTime = this.clock.elapsedTime;

    const camPitch = THREE.MathUtils.clamp(this.pitch + this.camKickPitch, -1.05, 0.95);
    const camYaw = this.yaw + this.camKickYaw;

    // First-person eye camera (smoothly drops from 1.66m standing to 1.04m crouching)
    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + this.eyeHeight + bobY,
      this.playerPos.z
    );
    this.camera.rotation.set(camPitch, camYaw, 0, 'YXZ');

    // Subtle weapon sway & breathing (steadier when crouched/braced)
    const swayAmt =
      THREE.MathUtils.lerp(1, 0.14, this.adsBlend) *
      THREE.MathUtils.lerp(1, 0.62, this.crouchBlend) *
      (1 - this.bagBlend * 0.8);
    const swayX =
      (Math.cos(this.bobTime) * 0.0065 * movingFactor + Math.sin(idleTime * 1.4) * 0.0018) *
      swayAmt;
    const swayY =
      (Math.abs(Math.sin(this.bobTime)) * 0.0075 * movingFactor +
        Math.cos(idleTime * 2.1) * 0.0018) *
      swayAmt;

    if (this.activeWeapon) {
      // Base hipfire -> iron-sight ADS blend using equipped weaponConfig coordinates
      const hipP = this.activeWeapon.hipPosition;
      const hipR = this.activeWeapon.hipRotation;
      const adsP = this.activeWeapon.ironAdsPosition;
      const adsR = this.activeWeapon.ironAdsRotation;

      let posX = THREE.MathUtils.lerp(hipP[0], adsP[0], this.adsBlend);
      let posY = THREE.MathUtils.lerp(hipP[1], adsP[1], this.adsBlend);
      let posZ = THREE.MathUtils.lerp(hipP[2], adsP[2], this.adsBlend);
      let rotX = THREE.MathUtils.lerp(hipR[0], adsR[0], this.adsBlend);
      let rotY = THREE.MathUtils.lerp(hipR[1], adsR[1], this.adsBlend);
      let rotZ = THREE.MathUtils.lerp(hipR[2], adsR[2], this.adsBlend);

      // Subtle braced tactical cant while crouching in hipfire (stays dead-center in ADS)
      const crouchHipAmt = this.crouchBlend * (1 - this.adsBlend) * (1 - this.bagBlend);
      if (crouchHipAmt > 0.001) {
        posX -= 0.018 * crouchHipAmt;
        posY -= 0.012 * crouchHipAmt;
        posZ += 0.022 * crouchHipAmt;
        rotZ += 0.075 * crouchHipAmt;
      }

      // Sprint low-ready carry tilt (gentler for full rigged FPS arms so sleeves never clip)
      if (this.sprintBlend > 0.001) {
        const isRigged = Boolean(this.activeWeapon.hasNativeAnimations);
        posX = THREE.MathUtils.lerp(posX, isRigged ? 0.025 : 0.18, this.sprintBlend);
        posY = THREE.MathUtils.lerp(posY, isRigged ? -0.055 : -0.25, this.sprintBlend);
        posZ = THREE.MathUtils.lerp(posZ, isRigged ? 0.02 : -0.31, this.sprintBlend);
        rotX = THREE.MathUtils.lerp(rotX, isRigged ? -0.14 : -0.22, this.sprintBlend);
        rotY = THREE.MathUtils.lerp(rotY, isRigged ? 0.24 : 0.42, this.sprintBlend);
        rotZ = THREE.MathUtils.lerp(rotZ, isRigged ? -0.08 : -0.16, this.sprintBlend);
      }

      // Tas open inspection pose on the right side
      if (this.bagBlend > 0.001) {
        const isRigged = Boolean(this.activeWeapon.hasNativeAnimations);
        posX = THREE.MathUtils.lerp(posX, isRigged ? 0.06 : 0.18, this.bagBlend);
        posY = THREE.MathUtils.lerp(posY, isRigged ? -0.03 : -0.19, this.bagBlend);
        posZ = THREE.MathUtils.lerp(posZ, isRigged ? -0.02 : -0.39, this.bagBlend);
        rotX = THREE.MathUtils.lerp(rotX, 0.03, this.bagBlend);
        rotY = THREE.MathUtils.lerp(
          rotY,
          (isRigged ? 0.22 : 0.56) + Math.sin(idleTime * 0.85) * 0.04,
          this.bagBlend
        );
        rotZ = THREE.MathUtils.lerp(rotZ, -0.03, this.bagBlend);
      }

      const recoilBack = THREE.MathUtils.clamp(this.recoilZ * 0.036, -0.02, 0.06);
      this.weaponPivot.position.set(posX + swayX, posY - swayY, posZ + recoilBack);
      this.weaponPivot.rotation.set(
        rotX + this.recoilPitch * 0.042,
        rotY,
        rotZ + this.recoilRoll * 0.026,
        'YXZ'
      );
      this.weaponPivot.visible = !scopeActive;
    } else {
      // Unarmed: keep mount origin steady in camera space so handheld laser/senter beams aim naturally
      this.weaponPivot.position.set(swayX, -swayY, 0);
      this.weaponPivot.rotation.set(0, 0, 0, 'YXZ');
      this.weaponPivot.visible = false;
    }
    this.camera.updateMatrixWorld(true);

    const scopeOpacity = this.loadout.scopeAttached
      ? THREE.MathUtils.clamp((this.adsBlend - 0.58) / 0.28, 0, 1)
      : 0;

    const rounded = Math.round(scopeOpacity * 50) / 50;
    if (rounded !== this.lastReportedScopeOpacity) {
      this.lastReportedScopeOpacity = rounded;
      this.callbacks.onScopeOverlay?.(rounded);
    }

    if (scopeOpacity > 0.01 && this.callbacks.onScopeMotion) {
      const sScale = 1 + Math.max(0, this.recoilZ * 0.24) + Math.max(0, this.camKickPitch * 0.55);
      const sx = Math.sin(idleTime * 1.15) * 2.2 + Math.cos(this.bobTime) * 4.5 * movingFactor;
      const sy =
        Math.cos(idleTime * 1.55) * 1.8 +
        Math.abs(Math.sin(this.bobTime)) * 4.2 * movingFactor -
        this.recoilPitch * 18;
      const shX = THREE.MathUtils.clamp(sx * 1.2 + this.camKickYaw * 360, -14, 14);
      const shY = THREE.MathUtils.clamp(sy * 1.0 + this.camKickPitch * 240, -14, 14);
      this.callbacks.onScopeMotion(sx, sy, sScale, shX, shY);
    }
  }

  /** Converge laser & flashlight dead-straight on center crosshair when aiming/firing; follow tilted barrel while sprinting freely! */
  private syncLaserAndSenter() {
    this.camera.updateMatrixWorld(true);
    const scopeView = this.loadout.scopeAttached && this.adsBlend > 0.78;
    const alignToCrosshair =
      scopeView || (!this.isSprintPose && !this.ammoState.reloading && !this.loadout.bagOpen);

    // True barrel world forward axis directly from weapon transform
    this.laserAnchor.getWorldPosition(_laserWorld);
    this.barrelDirRef.getWorldPosition(_barrelAheadWorld);
    _barrelDir.subVectors(_barrelAheadWorld, _laserWorld).normalize();

    let crosshairHit = false;
    if (alignToCrosshair) {
      crosshairHit = this.computeCrosshairTarget(_targetPoint);
    }

    // 1. Modular universal red tactical laser (stored in Tas, ready for any weapon)
    const showLaser =
      this.loadout.laserAttached &&
      this.loadout.laserOn &&
      !this.loadout.bagOpen &&
      !this.ammoState.reloading;
    if (showLaser) {
      if (scopeView) {
        this.laserBeamCore.visible = false;
        this.laserBeamGlow.visible = false;
        this.laserDotSprite.visible = crosshairHit;
        if (crosshairHit) {
          this.laserDotSprite.position.set(
            _targetPoint.x + _targetNormal.x * 0.018,
            _targetPoint.y + _targetNormal.y * 0.018,
            _targetPoint.z + _targetNormal.z * 0.018
          );
          this.laserDotSprite.scale.set(0.13, 0.13, 1);
        }
      } else {
        let len = 62;
        let hasHit = false;
        if (alignToCrosshair) {
          // Converge beam straight from laser emitter to exact center crosshair target
          _lookDir.copy(_targetPoint).sub(_laserWorld);
          len = Math.max(0.2, _lookDir.length());
          _lookDir.divideScalar(len);
          hasHit = crosshairHit;
        } else {
          // Diagonal sprint carry pose: follow true tilted barrel direction
          _lookDir.copy(_barrelDir);
          _targetNormal.set(0, 1, 0);
          const bHit = this.raycastBoards(_laserWorld, _lookDir, len);
          if (bHit && bHit.t > 0.15) {
            len = bHit.t;
            hasHit = true;
            _targetNormal.set(0, 0, bHit.normalZ);
          }
          if (this.zombies) {
            const zHit = this.zombies.raycast(_laserWorld, _lookDir, len);
            if (zHit && zHit.t > 0.15 && zHit.t < len) {
              len = zHit.t;
              hasHit = true;
              _targetNormal.copy(zHit.normal);
            }
          }
          if (_lookDir.y < -0.001) {
            const t = (0.02 - _laserWorld.y) / _lookDir.y;
            if (t > 0.15 && t < len) {
              len = t;
              hasHit = true;
              _targetNormal.set(0, 1, 0);
            }
          }
          _targetPoint.copy(_laserWorld).addScaledVector(_lookDir, len);
        }

        _beamMid.addVectors(_laserWorld, _targetPoint).multiplyScalar(0.5);
        _quatTmp.setFromUnitVectors(_posZ, _lookDir);

        this.laserBeamCore.visible = true;
        this.laserBeamCore.position.copy(_beamMid);
        this.laserBeamCore.quaternion.copy(_quatTmp);
        this.laserBeamCore.scale.set(0.0022, 0.0022, len);

        this.laserBeamGlow.visible = true;
        this.laserBeamGlow.position.copy(_beamMid);
        this.laserBeamGlow.quaternion.copy(_quatTmp);
        this.laserBeamGlow.scale.set(0.009, 0.009, len);

        this.laserDotSprite.visible = hasHit;
        if (hasHit) {
          this.laserDotSprite.position.set(
            _targetPoint.x + _targetNormal.x * 0.018,
            _targetPoint.y + _targetNormal.y * 0.018,
            _targetPoint.z + _targetNormal.z * 0.018
          );
          const distScale = THREE.MathUtils.clamp(0.16 + len * 0.012, 0.18, 0.52);
          this.laserDotSprite.scale.set(distScale, distScale, 1);
        }
      }
    } else {
      this.laserBeamCore.visible = false;
      this.laserBeamGlow.visible = false;
      this.laserDotSprite.visible = false;
    }

    // 2. Realistic line-free tactical weapon flashlight (single SpotLight + ground shader analytical cone)
    const showSenter = this.loadout.senterAttached && this.loadout.senterOn;
    const gu = this.groundMat.uniforms as GroundShaderUniforms;
    if (showSenter) {
      if (scopeView) {
        this.camera.getWorldPosition(_senterWorld);
        this.camera.getWorldDirection(_lookDir).normalize();
      } else {
        this.senterLampAnchor.getWorldPosition(_senterWorld);
        if (alignToCrosshair) {
          _lookDir.copy(_targetPoint).sub(_senterWorld).normalize();
        } else {
          _lookDir.copy(_barrelDir);
        }
      }

      this.senterSpot.visible = true;
      this.senterSpot.position.copy(_senterWorld);
      this.senterTarget.position.copy(_senterWorld).addScaledVector(_lookDir, 15);
      this.senterTarget.updateMatrixWorld(true);

      gu.uFlashOn.value = 1;
      gu.uFlashPos.value.copy(_senterWorld);
      gu.uFlashDir.value.copy(_lookDir);

      this.senterLensGlow.position.copy(_senterWorld);
      this.senterLensGlow.visible =
        Boolean(this.activeWeapon) && !scopeView && !this.loadout.bagOpen;

      const showShaft =
        !scopeView && !this.loadout.bagOpen && this.qualityTier !== 'low' && this.senterShaftBaseOpacity > 0.02;
      this.senterShaftMesh.visible = showShaft;
      if (showShaft) {
        this.senterShaftMesh.position.copy(_senterWorld);
        _quatTmp.setFromUnitVectors(_posZ, _lookDir);
        this.senterShaftMesh.quaternion.copy(_quatTmp);
        this.senterShaftMat.uniforms.uOpacity.value = Math.min(
          0.22,
          this.senterShaftBaseOpacity * 1.15
        );
      }
    } else {
      this.senterSpot.visible = false;
      gu.uFlashOn.value = 0;
      this.senterLensGlow.visible = false;
      this.senterShaftMesh.visible = false;
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.weaponMixer?.stopAllAction();
    this.weaponMixer = null;
    this.weaponModel = null;
    this.gunBone = null;
    this.zombies?.dispose();
    this.zombies = null;
    soundEngine.setZombieAmbience(0);
    this.aaaEnv?.dispose();

    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.envTextures.forEach((t) => t.dispose());
    this.fxTextures.forEach((t) => t.dispose());

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
      if ((obj as THREE.Sprite).isSprite) {
        (obj as THREE.Sprite).material?.dispose();
      }
    });

    this.bulletGeo.dispose();
    this.bulletMat.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.shellBoreGeo.dispose();
    this.shellBoreMat.dispose();
    this.debrisGeo.dispose();
    this.debrisMat.dispose();
    this.woodChipMat.dispose();
    this.decalGeo.dispose();
    this.boardDecalGeo.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
