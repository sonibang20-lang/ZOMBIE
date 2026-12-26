import * as THREE from 'three';

/** Crisp procedural glossy water raindrop streak (tapered tail -> bright refracted bead tip). */
function createRainStreakTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft slender outer streak glow
  const outer = ctx.createLinearGradient(0, 0, 0, h);
  outer.addColorStop(0.0, 'rgba(220, 238, 255, 0.0)');
  outer.addColorStop(0.28, 'rgba(210, 232, 255, 0.14)');
  outer.addColorStop(0.76, 'rgba(235, 246, 255, 0.52)');
  outer.addColorStop(0.91, 'rgba(255, 255, 255, 0.88)');
  outer.addColorStop(1.0, 'rgba(230, 244, 255, 0.0)');
  const xg = ctx.createLinearGradient(w * 0.18, 0, w * 0.82, 0);
  xg.addColorStop(0.0, 'rgba(255,255,255,0)');
  xg.addColorStop(0.5, 'rgba(255,255,255,1)');
  xg.addColorStop(1.0, 'rgba(255,255,255,0)');

  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.moveTo(w * 0.48, 2);
  ctx.quadraticCurveTo(w * 0.64, h * 0.68, w * 0.59, h * 0.92);
  ctx.quadraticCurveTo(w * 0.5, h * 0.99, w * 0.41, h * 0.92);
  ctx.quadraticCurveTo(w * 0.36, h * 0.68, w * 0.52, 2);
  ctx.closePath();
  ctx.fill();

  // Sharp razor water core highlight
  const core = ctx.createLinearGradient(0, h * 0.18, 0, h * 0.95);
  core.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  core.addColorStop(0.65, 'rgba(245,250,255,0.68)');
  core.addColorStop(0.9, 'rgba(255,255,255,0.98)');
  core.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(w * 0.44, h * 0.18, w * 0.12, h * 0.77);

  // Subtle glossy bead near tip
  const bead = ctx.createRadialGradient(w * 0.5, h * 0.88, 0.5, w * 0.5, h * 0.88, 5.5);
  bead.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  bead.addColorStop(0.55, 'rgba(215,236,255,0.45)');
  bead.addColorStop(1.0, 'rgba(215,236,255,0.0)');
  ctx.fillStyle = bead;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.88, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Prevent unused lint on xg
  void xg;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp water impact splash crown & micro-droplets bursting upward from wet ground/puddles. */
function createSplashCrownTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const baseY = size * 0.78;

  // Delicate translucent impact ring/dome base
  const ring = ctx.createRadialGradient(cx, baseY, 2, cx, baseY, size * 0.34);
  ring.addColorStop(0.0, 'rgba(240, 248, 255, 0.85)');
  ring.addColorStop(0.42, 'rgba(215, 236, 255, 0.45)');
  ring.addColorStop(0.85, 'rgba(195, 224, 250, 0.14)');
  ring.addColorStop(1.0, 'rgba(195, 224, 250, 0.0)');
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(1.0, 0.34);
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp upward fanning water droplet spikes (classic real rain splash crown)
  const spikes = [
    [-16, -24, 2.2],
    [-10, -34, 2.4],
    [-3, -26, 2.0],
    [4, -36, 2.5],
    [11, -28, 2.2],
    [17, -21, 1.9],
  ];
  for (const [dx, dy, r] of spikes) {
    const sg = ctx.createLinearGradient(cx + dx * 0.25, baseY, cx + dx, baseY + dy);
    sg.addColorStop(0.0, 'rgba(220, 238, 255, 0.55)');
    sg.addColorStop(0.65, 'rgba(245, 252, 255, 0.75)');
    sg.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.strokeStyle = sg;
    ctx.lineWidth = r * 0.72;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + dx * 0.22, baseY);
    ctx.quadraticCurveTo(cx + dx * 0.65, baseY + dy * 0.45, cx + dx, baseY + dy);
    ctx.stroke();

    // Bright detached droplet bead at peak of crown spike
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(cx + dx * 1.05, baseY + dy * 1.08, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Seeded deterministic pseudo-random helper for consistent rain distribution. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRainLayerGeometry(
  count: number,
  boxW: number,
  boxH: number,
  widthMin: number,
  widthMax: number,
  lenMin: number,
  lenMax: number,
  speedMin: number,
  speedMax: number,
  seed: number
): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const vertCount = count * 4;
  const idxCount = count * 6;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const offsets = new Float32Array(vertCount * 3);
  const params = new Float32Array(vertCount * 4); // speed, width, length, alphaMul
  const corners = new Float32Array(vertCount * 2); // -0.5..0.5 x, -0.5..0.5 y
  const indices = new Uint16Array(idxCount);

  for (let i = 0; i < count; i++) {
    const ox = (rand() - 0.5) * boxW;
    const oy = rand() * boxH;
    const oz = (rand() - 0.5) * boxW;
    const speed = speedMin + rand() * (speedMax - speedMin);
    const width = widthMin + rand() * (widthMax - widthMin);
    const len = lenMin + rand() * (lenMax - lenMin);
    const alphaMul = 0.58 + rand() * 0.42;

    const vBase = i * 4;
    const cornerData = [
      [-0.5, 0.0, 0, 1], // bottom-left (drop head)
      [0.5, 0.0, 1, 1],  // bottom-right
      [0.5, 1.0, 1, 0],  // top-right (tail)
      [-0.5, 1.0, 0, 0], // top-left
    ];
    for (let c = 0; c < 4; c++) {
      const vi = vBase + c;
      positions[vi * 3] = 0;
      positions[vi * 3 + 1] = 0;
      positions[vi * 3 + 2] = 0;

      uvs[vi * 2] = cornerData[c][2];
      uvs[vi * 2 + 1] = cornerData[c][3];

      offsets[vi * 3] = ox;
      offsets[vi * 3 + 1] = oy;
      offsets[vi * 3 + 2] = oz;

      params[vi * 4] = speed;
      params[vi * 4 + 1] = width;
      params[vi * 4 + 2] = len;
      params[vi * 4 + 3] = alphaMul;

      corners[vi * 2] = cornerData[c][0];
      corners[vi * 2 + 1] = cornerData[c][1];
    }

    const iBase = i * 6;
    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  // Disable frustum culling safely because vertex shader wraps around playerPos
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
  return geo;
}

function buildSplashGeometry(count: number, boxW: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const vertCount = count * 4;
  const idxCount = count * 6;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const offsets = new Float32Array(vertCount * 3); // x, z, phase
  const params = new Float32Array(vertCount * 2); // size, speed
  const corners = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(idxCount);

  for (let i = 0; i < count; i++) {
    const ox = (rand() - 0.5) * boxW;
    const oz = (rand() - 0.5) * boxW;
    const phase = rand() * 10.0;
    const size = 0.14 + rand() * 0.16;
    const speed = 2.6 + rand() * 1.9;

    const vBase = i * 4;
    const cornerData = [
      [-0.5, 0.0, 0, 1],
      [0.5, 0.0, 1, 1],
      [0.5, 1.0, 1, 0],
      [-0.5, 1.0, 0, 0],
    ];
    for (let c = 0; c < 4; c++) {
      const vi = vBase + c;
      positions[vi * 3] = 0;
      positions[vi * 3 + 1] = 0;
      positions[vi * 3 + 2] = 0;
      uvs[vi * 2] = cornerData[c][2];
      uvs[vi * 2 + 1] = cornerData[c][3];
      offsets[vi * 3] = ox;
      offsets[vi * 3 + 1] = oz;
      offsets[vi * 3 + 2] = phase;
      params[vi * 2] = size;
      params[vi * 2 + 1] = speed;
      corners[vi * 2] = cornerData[c][0];
      corners[vi * 2 + 1] = cornerData[c][1];
    }

    const iBase = i * 6;
    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute('aParams', new THREE.BufferAttribute(params, 2));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
  return geo;
}

/**
 * Ultra-lightweight GPU-driven rain weather system:
 * - 3 total draw calls (near sharp streaks, far soft curtain, ground splash crowns)
 * - ZERO per-frame JS vertex loops or allocations
 * - Dynamic flashlight shimmer inside night beam & smooth intensity fade
 */
export class RainWeatherSystem {
  public readonly group = new THREE.Group();
  private readonly streakTex: THREE.CanvasTexture;
  private readonly splashTex: THREE.CanvasTexture;
  private readonly nearGeo: THREE.BufferGeometry;
  private readonly farGeo: THREE.BufferGeometry;
  private readonly splashGeo: THREE.BufferGeometry;
  private readonly nearMat: THREE.ShaderMaterial;
  private readonly farMat: THREE.ShaderMaterial;
  private readonly splashMat: THREE.ShaderMaterial;
  private readonly windVec = new THREE.Vector2(1.45, -0.65);

  constructor(scene: THREE.Scene) {
    this.streakTex = createRainStreakTexture();
    this.splashTex = createSplashCrownTexture();

    const makeStreakMat = (boxW: number, boxH: number, baseOpacity: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: this.streakTex },
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uPlayerPos: { value: new THREE.Vector3() },
          uBox: { value: new THREE.Vector2(boxW, boxH) },
          uWind: { value: this.windVec },
          uColor: { value: new THREE.Color(0xc8dcf0) },
          uBaseOpacity: { value: baseOpacity },
          uFlashOn: { value: 0 },
          uFlashPos: { value: new THREE.Vector3() },
          uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
        },
        vertexShader: /* glsl */ `
          attribute vec3 aOffset;
          attribute vec4 aParams;
          attribute vec2 aCorner;

          uniform float uTime;
          uniform vec3 uPlayerPos;
          uniform vec2 uBox;
          uniform vec2 uWind;
          uniform float uFlashOn;
          uniform vec3 uFlashPos;
          uniform vec3 uFlashDir;

          varying vec2 vUv;
          varying float vAlpha;
          varying float vFlashGlint;

          void main() {
            vUv = uv;
            float speed = aParams.x;
            float width = aParams.y;
            float len = aParams.z;
            float alphaMul = aParams.w;

            vec3 p;
            // Wrap infinitely around player camera with steady slanted wind fall
            float halfW = uBox.x * 0.5;
            p.x = mod(aOffset.x + uWind.x * uTime - uPlayerPos.x + halfW, uBox.x) - halfW + uPlayerPos.x;
            p.z = mod(aOffset.z + uWind.y * uTime - uPlayerPos.z + halfW, uBox.x) - halfW + uPlayerPos.z;
            p.y = mod(aOffset.y - speed * uTime, uBox.y) - 0.15;

            // Cylindrical billboard oriented along the tilted falling axis (NaN-safe)
            vec3 axis = normalize(vec3(-uWind.x * 0.14, 1.0, -uWind.y * 0.14));
            vec3 toCam = cameraPosition - p;
            float dist = length(toCam);
            vec3 rawR = cross(axis, toCam);
            vec3 right = length(rawR) > 0.001 ? normalize(rawR) : vec3(1.0, 0.0, 0.0);

            vec3 worldPos = p + right * (aCorner.x * width) + axis * (aCorner.y * len);

            // Fade smoothly near camera lens (avoid huge flat blobs) and at far box edge
            float nearFade = smoothstep(0.65, 2.1, dist);
            float farFade = 1.0 - smoothstep(halfW * 0.58, halfW * 0.98, length(p.xz - uPlayerPos.xz));
            float groundFade = smoothstep(-0.1, 0.35, p.y);
            vAlpha = alphaMul * nearFade * farFade * groundFade;

            // Crisp glistening glint when raindrops fall through the tactical flashlight cone!
            float glint = 0.0;
            if (uFlashOn > 0.5) {
              vec3 fp = p - uFlashPos;
              float fd = length(fp);
              if (fd < 34.0) {
                float cosA = dot(fp / max(fd, 0.001), uFlashDir);
                float cone = smoothstep(0.75, 0.96, cosA);
                float att = 1.0 - fd / 34.0;
                glint = cone * att * att * 1.45;
              }
            }
            vFlashGlint = glint;

            gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          uniform vec3 uColor;
          uniform float uBaseOpacity;
          uniform float uIntensity;

          varying vec2 vUv;
          varying float vAlpha;
          varying float vFlashGlint;

          void main() {
            vec4 tex = texture2D(uMap, vUv);
            float a = tex.a * vAlpha * uBaseOpacity * uIntensity;
            if (a < 0.015) discard;
            vec3 col = uColor * (0.95 + vFlashGlint * 0.72) + vec3(1.0, 0.96, 0.88) * (vFlashGlint * 0.42);
            gl_FragColor = vec4(col, min(a * (1.0 + vFlashGlint * 0.55), 0.92));
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

    this.nearGeo = buildRainLayerGeometry(260, 14.0, 9.5, 0.018, 0.032, 0.65, 1.15, 13.5, 18.0, 1731);
    this.farGeo = buildRainLayerGeometry(180, 28.0, 13.5, 0.032, 0.056, 1.05, 1.85, 14.0, 19.0, 9127);
    this.nearMat = makeStreakMat(14.0, 9.5, 0.62);
    this.farMat = makeStreakMat(28.0, 13.5, 0.34);

    const nearMesh = new THREE.Mesh(this.nearGeo, this.nearMat);
    nearMesh.frustumCulled = false;
    nearMesh.renderOrder = 4;

    const farMesh = new THREE.Mesh(this.farGeo, this.farMat);
    farMesh.frustumCulled = false;
    farMesh.renderOrder = 3;

    // Ground water splash crown layer (single draw call, zero JS loops!)
    this.splashGeo = buildSplashGeometry(140, 17.0, 5583);
    this.splashMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.splashTex },
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
        uBoxW: { value: 17.0 },
        uColor: { value: new THREE.Color(0xd2e4f5) },
        uFlashOn: { value: 0 },
        uFlashPos: { value: new THREE.Vector3() },
        uFlashDir: { value: new THREE.Vector3(0, 0, -1) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec2 aParams;
        attribute vec2 aCorner;

        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform float uBoxW;
        uniform float uFlashOn;
        uniform vec3 uFlashPos;
        uniform vec3 uFlashDir;

        varying vec2 vUv;
        varying float vAlpha;
        varying float vGlint;

        void main() {
          vUv = uv;
          float phase = aOffset.z;
          float baseSize = aParams.x;
          float rate = aParams.y;
          float life = fract(uTime * rate * 0.45 + phase);

          // Reposition every cycle so splashes never repeat in the same exact pixel
          float cycle = floor(uTime * rate * 0.45 + phase);
          float jx = fract(sin(cycle * 12.9898 + phase * 78.233) * 43758.5453) - 0.5;
          float jz = fract(sin(cycle * 41.312 + phase * 19.171) * 29483.231) - 0.5;

          float halfW = uBoxW * 0.5;
          vec3 p;
          p.x = mod(aOffset.x + jx * 2.2 - uPlayerPos.x + halfW, uBoxW) - halfW + uPlayerPos.x;
          p.z = mod(aOffset.y + jz * 2.2 - uPlayerPos.z + halfW, uBoxW) - halfW + uPlayerPos.z;
          p.y = 0.015;

          float grow = mix(0.35, 1.45, life);
          float popY = sin(life * 3.14159) * 0.04;
          vec2 hc = cameraPosition.xz - p.xz;
          float hLen = length(hc);
          vec2 dir2 = hLen > 0.001 ? hc / hLen : vec2(0.0, 1.0);
          vec3 right = vec3(dir2.y, 0.0, -dir2.x);
          vec3 up = vec3(0.0, 1.0, 0.0);

          vec3 worldPos = p + right * (aCorner.x * baseSize * grow) + up * (aCorner.y * baseSize * grow * 0.92 + popY);

          float edgeFade = 1.0 - smoothstep(halfW * 0.62, halfW * 0.98, length(p.xz - uPlayerPos.xz));
          vAlpha = sin(life * 3.14159) * (1.0 - life * 0.35) * edgeFade;

          float glint = 0.0;
          if (uFlashOn > 0.5) {
            vec3 fp = p - uFlashPos;
            float fd = length(fp);
            if (fd < 30.0) {
              float cone = smoothstep(0.75, 0.96, dot(fp / max(fd, 0.001), uFlashDir));
              float att = 1.0 - fd / 30.0;
              glint = cone * att * att * 1.25;
            }
          }
          vGlint = glint;

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uIntensity;

        varying vec2 vUv;
        varying float vAlpha;
        varying float vGlint;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha * 0.72 * uIntensity;
          if (a < 0.02) discard;
          vec3 col = uColor * (0.95 + vGlint * 0.6) + vec3(1.0, 0.96, 0.88) * (vGlint * 0.35);
          gl_FragColor = vec4(col, min(a * (1.0 + vGlint * 0.45), 0.9));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const splashMesh = new THREE.Mesh(this.splashGeo, this.splashMat);
    splashMesh.frustumCulled = false;
    splashMesh.renderOrder = 2;

    this.group.add(farMesh, nearMesh, splashMesh);
    this.group.visible = false;
    scene.add(this.group);
  }

  public update(
    time: number,
    intensity: number,
    playerPos: THREE.Vector3,
    rainColor: THREE.Color,
    flashOn: boolean,
    flashPos: THREE.Vector3,
    flashDir: THREE.Vector3
  ) {
    if (intensity <= 0.005) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const fOn = flashOn ? 1 : 0;

    for (const mat of [this.nearMat, this.farMat, this.splashMat]) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uIntensity.value = intensity;
      mat.uniforms.uPlayerPos.value.copy(playerPos);
      mat.uniforms.uColor.value.copy(rainColor);
      mat.uniforms.uFlashOn.value = fOn;
      mat.uniforms.uFlashPos.value.copy(flashPos);
      mat.uniforms.uFlashDir.value.copy(flashDir);
    }
  }

  public dispose() {
    this.nearGeo.dispose();
    this.farGeo.dispose();
    this.splashGeo.dispose();
    this.nearMat.dispose();
    this.farMat.dispose();
    this.splashMat.dispose();
    this.streakTex.dispose();
    this.splashTex.dispose();
    this.group.parent?.remove(this.group);
  }
}
