import * as THREE from 'three';
import { ObstacleBox } from './zombieSystem';

export type QualityTier = 'low' | 'medium' | 'high';
export type EnvTimeOfDay = 'morning' | 'noon' | 'sunset' | 'night';

export function detectQualityTier(isSoftwareGl: boolean): QualityTier {
  if (isSoftwareGl || typeof window === 'undefined') return 'low';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 6;
  const cores = navigator.hardwareConcurrency ?? 6;
  let gpuName = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    gpuName = '';
  }
  const weakGpu =
    /Mali-4|Mali-T|Mali-G3|Mali-G5[12]|Adreno \(TM\) [34]|Adreno \(TM\) 50|Adreno \(TM\) 61[0-5]|PowerVR|VideoCore|Intel\(R\) HD|Intel\(R\) UHD 600/i.test(
      gpuName
    );
  if (weakGpu || mem <= 3 || cores <= 4) return 'low';
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches === true;
  if (isCoarse && (mem <= 6 || cores <= 6)) return 'medium';
  if (mem <= 4 || cores <= 6) return 'medium';
  return 'high';
}

/** Soft dark radial contact ambient-occlusion shadow disc texture beneath shooting boards. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, size * 0.06, c, c, c);
  g.addColorStop(0.0, 'rgba(6, 7, 10, 0.78)');
  g.addColorStop(0.45, 'rgba(8, 10, 12, 0.46)');
  g.addColorStop(0.78, 'rgba(10, 12, 14, 0.14)');
  g.addColorStop(1.0, 'rgba(10, 12, 14, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean, ultra-lightweight range backdrop (only 3 draw calls total!):
 * - Distant double-layered misty horizon ridges so the world feels deep & alive
 * - Soft grounded contact AO shadows exclusively under the wooden & steel shooting boards
 * - Zero trees, zero extra arena props, zero floating dust particles
 */
export class AAAEnvironment {
  public readonly group = new THREE.Group();
  public readonly obstacles: ObstacleBox[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly nearRidgeMat: THREE.MeshBasicMaterial;
  private readonly farRidgeMat: THREE.MeshBasicMaterial;
  private readonly aoMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, _tier: QualityTier, _maxAniso: number) {
    // 1. Subtle atmospheric distant mountain horizon silhouettes (natural outdoor perimeter)
    const nearRidgeGeo = this.buildHorizonRidge(92, 136, 7.6, 4.5, 2.3, 0.8);
    const farRidgeGeo = this.buildHorizonRidge(122, 184, 15.2, 9.4, 4.8, 2.1);
    this.geometries.push(nearRidgeGeo, farRidgeGeo);

    this.nearRidgeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      color: 0xffffff,
      fog: true,
      depthWrite: true,
    });
    this.farRidgeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      color: 0xffffff,
      fog: true,
      depthWrite: true,
    });
    this.materials.push(this.nearRidgeMat, this.farRidgeMat);

    const nearRidge = new THREE.Mesh(nearRidgeGeo, this.nearRidgeMat);
    nearRidge.matrixAutoUpdate = false;
    nearRidge.updateMatrix();
    const farRidge = new THREE.Mesh(farRidgeGeo, this.farRidgeMat);
    farRidge.matrixAutoUpdate = false;
    farRidge.updateMatrix();
    this.group.add(farRidge, nearRidge);

    // 2. Soft grounded contact AO shadows ONLY under the wood & steel shooting boards (1 draw call)
    const aoTex = createContactShadowTexture();
    this.textures.push(aoTex);
    const aoGeo = new THREE.PlaneGeometry(1, 1);
    aoGeo.rotateX(-Math.PI / 2);
    this.geometries.push(aoGeo);
    this.aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.materials.push(this.aoMat);

    const boardAO: Array<[number, number, number, number]> = [
      [-3.6, -6.0, 2.95, 1.62],
      [0.0, -6.0, 2.95, 1.62],
    ];
    const aoInst = new THREE.InstancedMesh(aoGeo, this.aoMat, boardAO.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < boardAO.length; i++) {
      const [ax, az, sx, sz] = boardAO[i];
      dummy.position.set(ax, 0.008, az);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, 1, sz);
      dummy.updateMatrix();
      aoInst.setMatrixAt(i, dummy.matrix);
    }
    aoInst.instanceMatrix.needsUpdate = true;
    this.group.add(aoInst);

    scene.add(this.group);
  }

  private buildHorizonRidge(
    innerR: number,
    outerR: number,
    baseH: number,
    amp1: number,
    amp2: number,
    phase: number
  ): THREE.BufferGeometry {
    const segs = 72;
    const verts: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const h =
        baseH +
        Math.sin(a * 3.0 + phase) * amp1 +
        Math.cos(a * 7.0 + phase * 2.1) * amp2 +
        Math.sin(a * 13.0) * (amp2 * 0.48) +
        Math.max(0, Math.sin(a * 2.0 - 0.6)) * (amp1 * 0.9);

      verts.push(ca * innerR, -0.5, sa * innerR);
      colors.push(0.68, 0.66, 0.68);
      uvs.push(i / segs, 0);

      verts.push(ca * outerR, h, sa * outerR);
      colors.push(1.12, 1.08, 1.06);
      uvs.push(i / segs, 1);

      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  public setQualityTier(_tier: QualityTier, _shadowsActive?: boolean) {
    // Backdrop is already ultra-lightweight (3 static draw calls) across all devices.
  }

  public applyTimeOfDay(mode: EnvTimeOfDay) {
    if (mode === 'night') {
      this.nearRidgeMat.color.setHex(0x101c2e);
      this.farRidgeMat.color.setHex(0x16263e);
      this.aoMat.opacity = 0.64;
    } else if (mode === 'noon') {
      this.nearRidgeMat.color.setHex(0x6f98ba);
      this.farRidgeMat.color.setHex(0xa8cbe4);
      this.aoMat.opacity = 0.80;
    } else if (mode === 'morning') {
      this.nearRidgeMat.color.setHex(0x7ca2bf);
      this.farRidgeMat.color.setHex(0xb4d0e4);
      this.aoMat.opacity = 0.72;
    } else {
      this.nearRidgeMat.color.setHex(0x45362f);
      this.farRidgeMat.color.setHex(0x6e5447);
      this.aoMat.opacity = 0.78;
    }
  }

  public update(_elapsed: number, _rainBlend: number, _timeOfDay: EnvTimeOfDay) {
    // Zero per-frame CPU work!
  }

  public dispose() {
    for (const t of this.textures) t.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.group.parent?.remove(this.group);
  }
}
