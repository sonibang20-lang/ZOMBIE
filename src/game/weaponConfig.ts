/**
 * Universal modular attachment definitions & weapon socket contract.
 * Scope, Senter, and Laser stay ready in the bag (Tas) so any future weapon
 * can plug right in by providing a WeaponProfile with matching sockets.
 */

export interface AttachmentSocket {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface WeaponProfile {
  id: string;
  name: string;
  modelUrl: string;
  scale: number;
  /** Rotation that maps the weapon's barrel axis to Three.js forward (-Z). */
  baseRotationY: number;
  /** Translation applied to the raw GLB scene inside its rotated wrapper (e.g. centering Camera_49). */
  modelOffset?: [number, number, number];
  /** Optional bone name to attach muzzle/scope/senter/laser/eject anchors to. */
  mountBoneName?: string;
  /** Magazine capacity (rounds). */
  magSize?: number;
  /** Minimum delay between shots in seconds. */
  fireInterval?: number;
  /** First-person hipfire placement in camera local space. */
  hipPosition: [number, number, number];
  hipRotation: [number, number, number];
  /** First-person iron-sight ADS placement in camera local space. */
  ironAdsPosition: [number, number, number];
  ironAdsRotation: [number, number, number];
  /** Local-space muzzle tip for flash, tracer origin, and smoke. */
  muzzleLocal: [number, number, number];
  /** Local-space laser emitter lens. */
  laserLocal: [number, number, number];
  /** Local-space ejection port for brass shell casings. */
  ejectLocal: [number, number, number];
  /** Local-space mounting sockets shared by universal attachments. */
  sockets: {
    scope: AttachmentSocket;
    senter: AttachmentSocket;
  };
  /** Lamp lens offset relative to Senter.glb local origin (or mount bone). */
  senterLampLocal: [number, number, number];
  /** Forward unit direction along the mount bone's barrel axis (+Z for AK-74M Gun_56). */
  barrelAxis?: [number, number, number];
  /** Whether the model includes full first-person rigged animations (Draw/Idle/Shot/Reload). */
  hasNativeAnimations?: boolean;
}

/**
 * AK-74M rigged first-person rifle (extracted from pratinjau-ak74m.html).
 * Native orientation: Camera_49 at (0, 0, -4), barrel pointing +Z.
 * Rotating baseRotationY = Math.PI maps barrel to Three.js forward (-Z).
 * All sockets and muzzle/laser/eject anchors mount directly on bone `Gun_56`
 * so attachments stay locked through Shot, Draw, and Reload animations.
 */
export const AK74M_PROFILE: WeaponProfile = {
  id: 'ak74m',
  name: 'AK-74M',
  modelUrl: '/models/AK74M.glb',
  scale: 0.025,
  baseRotationY: Math.PI,
  modelOffset: [0, 0, -4],
  mountBoneName: 'Gun_56',
  magSize: 30,
  fireInterval: 0.1,
  // Native Camera_49 sits at local Z = -4; shifting pivot forward by +0.10 puts Camera_49 at exact eye origin.
  hipPosition: [0, 0, 0.0],
  hipRotation: [0, 0, 0],
  // Shift right-handed gun center (+4.865 * 0.025 = +0.1216m) onto center crosshair & lift rear iron sight.
  ironAdsPosition: [-0.122, 0.017, 0.02],
  ironAdsRotation: [0, 0, 0],
  // Fallback Gun_56-local coordinates (muzzle tip is also refined from skinned vertices at runtime)
  muzzleLocal: [0.03, -1.22, 20.5],
  laserLocal: [0.03, -1.9, 9.0],
  ejectLocal: [-1.26, -0.86, 0.89],
  barrelAxis: [0, 0, 1],
  sockets: {
    // Scope.glb native barrel faces -X; +PI/2 Y maps -X -> +Z along Gun_56 barrel.
    scope: {
      position: [-0.02, -3.12, -1.6],
      rotation: [0, Math.PI / 2, 0],
      scale: [17, 17, 17],
    },
    // Senter.glb mounted on right side (-X in Gun_56 local space) of the AK-74M handguard.
    senter: {
      position: [0.76, -2.95, 0.35],
      rotation: [0, Math.PI / 2, 0],
      scale: [18, 18, 18],
    },
  },
  // Front lamp lens position in Gun_56 local space matching Senter socket above
  senterLampLocal: [-0.9, -1.15, 9.95],
  hasNativeAnimations: true,
};

export const UNIVERSAL_ATTACHMENTS = {
  scope: {
    id: 'scope' as const,
    name: 'Skop Taktis',
    description: 'Optik bidik jarak jauh · siap dipasang ke senjata lain',
    modelUrl: '/models/Scope.glb',
    slotLabel: 'Rel Atas',
  },
  senter: {
    id: 'senter' as const,
    name: 'Senter Taktis',
    description: 'Lampu LED sorot terang · siap dipasang ke senjata lain',
    modelUrl: '/models/Senter.glb',
    slotLabel: 'Rel Samping',
  },
  laser: {
    id: 'laser' as const,
    name: 'Laser Taktis',
    description: 'Penunjuk laser merah presisi · siap dipasang ke senjata lain',
    slotLabel: 'Rel Bawah',
  },
};

/** Default handheld anchor offsets used when no weapon is currently equipped. */
export const DEFAULT_UNARMED_ANCHORS = {
  laserCameraLocal: [0.22, -0.24, -0.45] as [number, number, number],
  senterCameraLocal: [0.24, -0.2, -0.48] as [number, number, number],
};
