import * as THREE from 'three';

/**
 * Generates tiny, silky-smooth procedural sprite textures once at startup.
 * Zero blocky polygons, zero harsh lines, negligible GPU memory cost.
 */

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Organic feathered muzzle flame burst texture (additive blending). */
export function createMuzzleFlashTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft fiery outer halo
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
  halo.addColorStop(0, 'rgba(255, 250, 220, 1.0)');
  halo.addColorStop(0.22, 'rgba(255, 196, 86, 0.9)');
  halo.addColorStop(0.5, 'rgba(255, 118, 28, 0.45)');
  halo.addColorStop(0.8, 'rgba(220, 65, 10, 0.12)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Soft feathered radial flame tongues
  ctx.save();
  ctx.translate(cx, cy);
  const petals = 7;
  for (let i = 0; i < petals; i++) {
    const angle = (i / petals) * Math.PI * 2 + 0.18;
    const len = size * (i % 2 === 0 ? 0.44 : 0.34);
    ctx.save();
    ctx.rotate(angle);
    const grad = ctx.createRadialGradient(len * 0.35, 0, 1, len * 0.35, 0, len * 0.58);
    grad.addColorStop(0, 'rgba(255, 245, 195, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 155, 45, 0.42)');
    grad.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(len * 0.35, 0, len * 0.56, size * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Silky-smooth billowing smoke/dust sprite texture (zero boxy edges). */
export function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);

  const puffs: Array<[number, number, number, number]> = [
    [64, 64, 44, 0.55],
    [48, 56, 32, 0.42],
    [80, 58, 30, 0.38],
    [56, 78, 30, 0.34],
    [76, 76, 28, 0.32],
    [64, 46, 26, 0.3],
  ];

  for (const [x, y, r, alpha] of puffs) {
    const g = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.45, `rgba(235, 232, 228, ${alpha * 0.65})`);
    g.addColorStop(0.78, `rgba(210, 206, 202, ${alpha * 0.2})`);
    g.addColorStop(1, 'rgba(200, 200, 200, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft feathered red tactical laser pinpoint dot texture. */
export function createLaserDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 1, c, c, c);
  g.addColorStop(0, 'rgba(255, 235, 235, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 42, 42, 0.96)');
  g.addColorStop(0.46, 'rgba(255, 16, 16, 0.42)');
  g.addColorStop(0.78, 'rgba(220, 0, 0, 0.1)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft feathered volumetric flashlight beam cone texture (zero hard lines). */
export function createLightConeTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255, 238, 195, 0.42)');
  grad.addColorStop(0.18, 'rgba(255, 232, 185, 0.24)');
  grad.addColorStop(0.55, 'rgba(255, 224, 175, 0.09)');
  grad.addColorStop(1.0, 'rgba(255, 220, 170, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft feathered spark glow texture for bullet impacts. */
export function createGlowSparkTexture(): THREE.CanvasTexture {
  const size = 32;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0.5, c, c, c);
  g.addColorStop(0, 'rgba(255, 252, 225, 1)');
  g.addColorStop(0.35, 'rgba(255, 190, 75, 0.8)');
  g.addColorStop(1, 'rgba(255, 110, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build a 100% mathematically seamless 360° sunset sky texture with zero vertical seams.
 * Left half uses the scaled sky panorama; right half mirrors it cleanly so BOTH x=w/2
 * and the wrap edge x=0/w match pixel-for-pixel with zero brightness or cloud jump.
 */
export function makeSeamlessSkyTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const w = 1536;
  const h = 768;
  const halfW = w / 2;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Left half: original sunset panorama scaled cleanly
  ctx.drawImage(img, 0, 0, halfW, h);

  // Right half: exact horizontal mirror so both seam junctions are C0 continuous
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, halfW, h);
  ctx.restore();

  // Gently soften the exact mirror center line (only 2.5% band) with a tiny cross-blend
  // so no symmetrical V-crease draws the eye while preserving sharp cloud detail
  const seamW = Math.round(w * 0.02);
  const seamData = ctx.getImageData(halfW - seamW, 0, seamW * 2, h);
  const copy = new Uint8ClampedArray(seamData.data);
  const span = seamW * 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < span; x++) {
      const dist = Math.abs(x - seamW) / seamW; // 0 at center, 1 at band edge
      if (dist >= 1) continue;
      const weight = (1 - dist) * (1 - dist) * 0.25;
      const mirrorX = span - 1 - x;
      const idx = (y * span + x) * 4;
      const mIdx = (y * span + mirrorX) * 4;
      seamData.data[idx] = copy[idx] * (1 - weight) + copy[mIdx] * weight;
      seamData.data[idx + 1] = copy[idx + 1] * (1 - weight) + copy[mIdx + 1] * weight;
      seamData.data[idx + 2] = copy[idx + 2] * (1 - weight) + copy[mIdx + 2] * weight;
    }
  }
  ctx.putImageData(seamData, halfW - seamW, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic pseudo-random helper so crater textures stay sharp and organic. */
function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Photorealistic torn-earth bullet impact crater (256×256):
 * - Feathered dusty olive-khaki disturbance halo matching grass/soil ground
 * - Radial torn dirt ejecta streaks & upturned jagged soil berm
 * - Warm sunset highlight on one rim edge vs earthy shadow on the opposite for real 3D relief
 * - Exposed rich wet chocolate-brown subsoil cavity (NOT a flat black ink spot!)
 * - Scattered 3D-shaded soil clods, tiny pebbles, and torn root crumbs
 */
export function createBulletHoleDecalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const rand = seededRand(4729);
  ctx.clearRect(0, 0, size, size);

  // 1. Dusty kicked-up earth outer halo blending seamlessly into grass/soil
  const dustHalo = ctx.createRadialGradient(c, c, 24, c, c, 118);
  dustHalo.addColorStop(0, 'rgba(92, 68, 44, 0.72)');
  dustHalo.addColorStop(0.45, 'rgba(110, 86, 56, 0.42)');
  dustHalo.addColorStop(0.76, 'rgba(98, 78, 52, 0.16)');
  dustHalo.addColorStop(1, 'rgba(98, 78, 52, 0)');
  ctx.fillStyle = dustHalo;
  ctx.beginPath();
  ctx.arc(c, c, 118, 0, Math.PI * 2);
  ctx.fill();

  // 2. Radial torn-dirt ejecta rays shooting outward unevenly
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const len = 46 + rand() * 58;
    const spread = 0.05 + rand() * 0.11;
    const isLight = rand() > 0.48;
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const rg = ctx.createLinearGradient(18, 0, len, 0);
    if (isLight) {
      rg.addColorStop(0, 'rgba(128, 96, 62, 0.68)');
      rg.addColorStop(0.6, 'rgba(118, 90, 58, 0.28)');
      rg.addColorStop(1, 'rgba(118, 90, 58, 0)');
    } else {
      rg.addColorStop(0, 'rgba(72, 50, 31, 0.72)');
      rg.addColorStop(0.6, 'rgba(84, 60, 38, 0.3)');
      rg.addColorStop(1, 'rgba(84, 60, 38, 0)');
    }
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(16, -len * spread * 0.22);
    ctx.lineTo(len, -len * spread);
    ctx.lineTo(len * 1.06, 0);
    ctx.lineTo(len, len * spread);
    ctx.lineTo(16, len * spread * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 3. Soft directional ambient drop-shadow under upturned soil berm (gives 3D depth)
  ctx.fillStyle = 'rgba(28, 19, 12, 0.48)';
  ctx.beginPath();
  const bermPts: Array<[number, number]> = [];
  const segs = 26;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r =
      42 +
      Math.sin(a * 5 + 0.4) * 5.5 +
      Math.cos(a * 9 - 0.9) * 3.8 +
      (rand() - 0.5) * 6.5;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    bermPts.push([x, y]);
    if (i === 0) ctx.moveTo(x - 3, y + 4);
    else ctx.lineTo(x - 3, y + 4);
  }
  ctx.closePath();
  ctx.fill();

  // 4. Jagged upturned dry earth berm (directional sunset highlight vs cool shadow)
  const bermGrad = ctx.createLinearGradient(c + 44, c - 44, c - 44, c + 44);
  bermGrad.addColorStop(0.0, 'rgba(156, 121, 80, 0.96)'); // sunlit ochre topsoil rim
  bermGrad.addColorStop(0.45, 'rgba(116, 84, 53, 0.95)'); // warm mid earth
  bermGrad.addColorStop(0.78, 'rgba(78, 55, 34, 0.96)'); // rich damp soil
  bermGrad.addColorStop(1.0, 'rgba(58, 40, 24, 0.95)'); // shaded berm slope
  ctx.fillStyle = bermGrad;
  ctx.beginPath();
  bermPts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();

  // Fine granular soil speckle over berm for organic dirt roughness
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const dist = 24 + rand() * 34;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    const r = 1.0 + rand() * 2.6;
    const shade = rand();
    if (shade > 0.68) {
      ctx.fillStyle = `rgba(176, 142, 98, ${0.28 + rand() * 0.35})`;
    } else if (shade > 0.32) {
      ctx.fillStyle = `rgba(98, 70, 44, ${0.3 + rand() * 0.35})`;
    } else {
      ctx.fillStyle = `rgba(52, 35, 21, ${0.32 + rand() * 0.35})`;
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Broken inner crater walls (stepped moist chocolate-brown subsoil gouge)
  const innerPts: Array<[number, number]> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = 24 + Math.sin(a * 4 + 1.1) * 3.8 + (rand() - 0.5) * 4.5;
    innerPts.push([c + Math.cos(a) * r, c + Math.sin(a) * r]);
  }
  // Opposite light gradient inside the bowl (light hits far bottom-left wall!)
  const bowlGrad = ctx.createLinearGradient(c - 22, c + 22, c + 22, c - 22);
  bowlGrad.addColorStop(0.0, 'rgba(98, 68, 42, 0.98)'); // sunlit inner subsoil wall
  bowlGrad.addColorStop(0.45, 'rgba(60, 40, 24, 0.98)'); // damp umber mid-wall
  bowlGrad.addColorStop(0.85, 'rgba(34, 22, 13, 0.98)'); // deep shaded pit edge
  bowlGrad.addColorStop(1.0, 'rgba(28, 18, 11, 0.98)');
  ctx.fillStyle = bowlGrad;
  ctx.beginPath();
  innerPts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();

  // Deepest recessed earth pocket (rich espresso brown, never pure black ink!)
  const core = ctx.createRadialGradient(c + 3, c - 3, 1, c, c, 15);
  core.addColorStop(0, 'rgba(26, 17, 10, 0.96)');
  core.addColorStop(0.6, 'rgba(46, 30, 18, 0.85)');
  core.addColorStop(1, 'rgba(72, 48, 28, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c, c, 15, 0, Math.PI * 2);
  ctx.fill();

  // 6. Short radial fracture cracks breaking outward from the rim
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    let px = c + Math.cos(a) * 20;
    let py = c + Math.sin(a) * 20;
    ctx.strokeStyle = `rgba(38, 25, 14, ${0.55 + rand() * 0.28})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let step = 0; step < 3; step++) {
      const segLen = 8 + rand() * 9;
      const jitter = (rand() - 0.5) * 0.55;
      px += Math.cos(a + jitter) * segLen;
      py += Math.sin(a + jitter) * segLen;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 7. Tiny scattered 3D-shaded dirt clods, pale pebbles, and torn grass bits
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2;
    const dist = 36 + rand() * 68;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    const rx = 1.8 + rand() * 4.2;
    const ry = 1.5 + rand() * 3.4;
    const rot = rand() * Math.PI;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    // Ground contact shadow
    ctx.fillStyle = 'rgba(24, 16, 10, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-1.2, 1.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clump body (mix of soil clods, light clay pebbles, tiny torn grass tufts)
    const kind = rand();
    if (kind > 0.82) {
      // Tiny pale pebble
      ctx.fillStyle = 'rgba(164, 146, 118, 0.9)';
    } else if (kind > 0.68) {
      // Torn dry olive grass speck
      ctx.fillStyle = 'rgba(104, 102, 58, 0.85)';
    } else if (kind > 0.35) {
      // Warm upturned dirt clod
      ctx.fillStyle = 'rgba(132, 96, 62, 0.92)';
    } else {
      // Rich dark damp soil clod
      ctx.fillStyle = 'rgba(66, 45, 28, 0.92)';
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Top-right warm highlight dot for tactile clod volume
    ctx.fillStyle = 'rgba(210, 178, 130, 0.28)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.25, -ry * 0.25, rx * 0.4, ry * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Smooth pure radial LED bulb halo for flashlight lens (zero rays, zero lines, zero streaks). */
export function createFlashlightHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255, 253, 244, 0.96)');
  g.addColorStop(0.22, 'rgba(255, 246, 224, 0.58)');
  g.addColorStop(0.55, 'rgba(235, 242, 255, 0.16)');
  g.addColorStop(1.0, 'rgba(220, 234, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mathematically seamless 360° moonlit night sky texture with crisp faint starfield,
 * delicate Milky Way haze, and misty dark-blue horizon clouds (zero seams).
 */
export function createNightSkyTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(90127);

  // 1. Deep natural night sky vertical gradient (zenith obsidian indigo -> misty horizon blue)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#040812');
  skyGrad.addColorStop(0.24, '#070f20');
  skyGrad.addColorStop(0.42, '#0d1a30');
  skyGrad.addColorStop(0.505, '#162742');
  skyGrad.addColorStop(0.56, '#0d182b');
  skyGrad.addColorStop(1.0, '#060c16');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Subtle seamless Milky Way dust band across the upper dome (drawn wrapped across x=0/w)
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const t = i / 42;
    const x = t * w;
    const y = h * (0.2 + Math.sin(t * Math.PI * 2) * 0.085 + (rand() - 0.5) * 0.03);
    const r = 70 + rand() * 85;
    for (const ox of [-w, 0, w]) {
      const gx = x + ox;
      if (gx < -r || gx > w + r) continue;
      const g = ctx.createRadialGradient(gx, y, 2, gx, y, r);
      g.addColorStop(0, 'rgba(130, 158, 210, 0.035)');
      g.addColorStop(0.55, 'rgba(92, 122, 172, 0.015)');
      g.addColorStop(1, 'rgba(20, 34, 58, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 3. Soft wispy dark-blue horizon clouds (tile-wrapped cleanly so zero seam at x=0/w)
  for (let i = 0; i < 56; i++) {
    const x = rand() * w;
    const y = h * (0.31 + rand() * 0.21);
    const rx = 65 + rand() * 165;
    const ry = 10 + rand() * 24;
    const bright = rand() > 0.58;
    const alpha = bright ? 0.055 + rand() * 0.05 : 0.07 + rand() * 0.08;
    for (const ox of [-w, 0, w]) {
      const cx = x + ox;
      if (cx < -rx || cx > w + rx) continue;
      const g = ctx.createRadialGradient(cx, y, ry * 0.2, cx, y, rx);
      if (bright) {
        g.addColorStop(0, `rgba(116, 145, 192, ${alpha})`);
        g.addColorStop(0.6, `rgba(68, 92, 134, ${alpha * 0.45})`);
        g.addColorStop(1, 'rgba(22, 36, 62, 0)');
      } else {
        g.addColorStop(0, `rgba(6, 12, 24, ${alpha})`);
        g.addColorStop(0.65, `rgba(8, 16, 30, ${alpha * 0.5})`);
        g.addColorStop(1, 'rgba(12, 22, 40, 0)');
      }
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Crisp realistic starfield (upper hemisphere only, faded cleanly into horizon mist)
  const starCount = 1150;
  for (let i = 0; i < starCount; i++) {
    const x = rand() * w;
    // Bias slightly above horizon
    const ny = Math.pow(rand(), 0.78) * 0.49;
    const y = ny * h;
    const horizonFade = Math.min(1, Math.max(0, (0.49 - ny) / 0.14));
    const magnitude = Math.pow(rand(), 3.2); // mostly faint stars, few crisp bright ones
    const r = 0.45 + magnitude * 1.45;
    const alpha = (0.28 + magnitude * 0.72) * horizonFade;
    const tint = rand();
    let rgb = '232, 240, 255';
    if (tint > 0.86) rgb = '255, 232, 198'; // faint warm giant
    else if (tint < 0.18) rgb = '186, 214, 255'; // cool blue-white star

    ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Soft halo only on rare brightest stars
    if (magnitude > 0.72 && horizonFade > 0.45) {
      const sg = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 4.2);
      sg.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
      sg.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(x, y, r * 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic 512×512 full moon texture with authentic lunar maria, subtle craters, and limb darkening. */
export function createMoonTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const radius = size * 0.485;
  const rand = seededRand(314159);
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, radius, 0, Math.PI * 2);
  ctx.clip();

  // Base pearly silver-white lunar highland gradient with subtle spherical limb darkening
  const baseGrad = ctx.createRadialGradient(c - 22, c - 26, radius * 0.12, c, c, radius);
  baseGrad.addColorStop(0.0, '#f4f7fc');
  baseGrad.addColorStop(0.58, '#e0e7f0');
  baseGrad.addColorStop(0.84, '#bbc6d6');
  baseGrad.addColorStop(0.97, '#8c99ad');
  baseGrad.addColorStop(1.0, 'rgba(130, 145, 168, 0.35)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Iconic dark basalt lunar maria patches (inspired by near-side real moon map)
  const maria: Array<[number, number, number, number, number, number]> = [
    [-0.36, -0.18, 0.24, 0.34, -0.22, 0.32], // Oceanus Procellarum
    [-0.14, -0.34, 0.22, 0.19, 0.15, 0.34], // Mare Imbrium
    [0.14, -0.24, 0.14, 0.13, -0.1, 0.3], // Mare Serenitatis
    [0.24, -0.02, 0.16, 0.15, 0.25, 0.31], // Mare Tranquillitatis
    [0.36, 0.14, 0.11, 0.12, -0.15, 0.26], // Mare Fecunditatis
    [0.44, -0.16, 0.08, 0.07, 0.1, 0.28], // Mare Crisium
    [-0.22, 0.24, 0.15, 0.12, 0.35, 0.22], // Mare Humorum / Nubium
    [-0.02, 0.18, 0.13, 0.1, -0.18, 0.2], // Mare Nubium edge
  ];
  for (const [mx, my, rx, ry, rot, alpha] of maria) {
    const px = c + mx * radius;
    const py = c + my * radius;
    const rMax = Math.max(rx, ry) * radius * 1.15;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    const mg = ctx.createRadialGradient(0, 0, rMax * 0.12, 0, 0, rMax);
    mg.addColorStop(0, `rgba(104, 114, 132, ${alpha})`);
    mg.addColorStop(0.62, `rgba(116, 127, 145, ${alpha * 0.65})`);
    mg.addColorStop(1, 'rgba(130, 142, 160, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rMax, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Organic fine regolith mottling
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * radius * 0.96;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    const r = 2.5 + rand() * 14;
    const dark = rand() > 0.44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(
      0,
      dark
        ? `rgba(100, 112, 130, ${(0.04 + rand() * 0.08).toFixed(3)})`
        : `rgba(248, 251, 255, ${(0.05 + rand() * 0.09).toFixed(3)})`
    );
    g.addColorStop(1, 'rgba(200, 210, 224, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle realistic craters (bright rim highlight + soft shaded interior bowl)
  for (let i = 0; i < 72; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * radius * 0.88;
    const x = c + Math.cos(a) * dist;
    const y = c + Math.sin(a) * dist;
    const r = 2.2 + Math.pow(rand(), 2.2) * 18;
    ctx.fillStyle = `rgba(92, 104, 124, ${(0.06 + rand() * 0.1).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(248, 252, 255, ${(0.09 + rand() * 0.14).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.arc(x - r * 0.08, y - r * 0.08, r * 0.96, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Faint bright Tycho-like highland crater ray glow in lower-middle disc
  const tx = c - radius * 0.08;
  const ty = c + radius * 0.56;
  const tycho = ctx.createRadialGradient(tx, ty, 1, tx, ty, radius * 0.42);
  tycho.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  tycho.addColorStop(0.28, 'rgba(235, 242, 252, 0.1)');
  tycho.addColorStop(1, 'rgba(235, 242, 252, 0)');
  ctx.fillStyle = tycho;
  ctx.beginPath();
  ctx.arc(tx, ty, radius * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Ultra-soft outer anti-aliased edge feather so disc blends naturally into atmospheric glow
  const edgeMask = ctx.createRadialGradient(c, c, radius * 0.95, c, c, radius * 1.02);
  edgeMask.addColorStop(0, 'rgba(0,0,0,0)');
  edgeMask.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = edgeMask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Silky-smooth wide atmospheric moonlight corona halo (zero rings, zero lines). */
export function createMoonHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, c * 0.08, c, c, c);
  g.addColorStop(0.0, 'rgba(225, 236, 255, 0.72)');
  g.addColorStop(0.2, 'rgba(182, 206, 245, 0.34)');
  g.addColorStop(0.46, 'rgba(116, 152, 214, 0.12)');
  g.addColorStop(0.75, 'rgba(64, 96, 156, 0.03)');
  g.addColorStop(1.0, 'rgba(20, 38, 74, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Multi-lobed rich crimson arterial/venous blood mist burst texture for gunshot impacts. */
export function createBloodMistTexture(): THREE.CanvasTexture {
  const size = 192;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(8123);
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Silky multi-layer arterial aerosol cloud (soft edges, natural translucent density — never blobby!)
  const blobs: Array<[number, number, number, string, string]> = [
    [c, c, 64, 'rgba(138, 12, 18, 0.62)', 'rgba(88, 6, 12, 0.24)'],
    [c - 20, c - 14, 48, 'rgba(176, 20, 24, 0.52)', 'rgba(98, 8, 14, 0.16)'],
    [c + 22, c - 10, 44, 'rgba(116, 8, 14, 0.50)', 'rgba(68, 4, 8, 0.15)'],
    [c - 8, c + 22, 42, 'rgba(104, 6, 12, 0.46)', 'rgba(58, 3, 7, 0.14)'],
    [c + 18, c + 18, 38, 'rgba(162, 16, 22, 0.44)', 'rgba(78, 5, 10, 0.12)'],
    [c, c - 26, 36, 'rgba(196, 30, 34, 0.34)', 'rgba(112, 10, 16, 0.08)'],
  ];
  for (const [x, y, r, inner, mid] of blobs) {
    const g = ctx.createRadialGradient(x, y, r * 0.04, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, mid);
    g.addColorStop(1, 'rgba(42, 2, 4, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-fine atomized liquid vapor speckles (varied micro radii for photographic mist!)
  for (let i = 0; i < 96; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.pow(rand(), 0.72) * 76;
    const r = 0.8 + rand() * 3.1;
    const alpha = (0.34 + rand() * 0.52) * (1 - d / 92);
    ctx.fillStyle =
      rand() > 0.32
        ? `rgba(154, 14, 18, ${alpha.toFixed(2)})`
        : `rgba(74, 5, 9, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, r, r * (0.55 + rand() * 0.65), a, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp elongated liquid blood droplet/spray cluster with glossy wet specular highlights. */
export function createBloodDropletTexture(): THREE.CanvasTexture {
  const size = 96;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(5519);
  ctx.clearRect(0, 0, size, size);

  // Primary glossy liquid droplets with subtle satellite micro-beads
  const drops: Array<[number, number, number, number]> = [
    [48, 48, 17, 10],
    [26, 38, 8.2, 5.4],
    [68, 54, 8.8, 5.8],
    [44, 68, 6.2, 4.8],
    [59, 28, 6.0, 4.4],
    [32, 62, 4.2, 3.2],
    [72, 36, 3.8, 2.8],
    [22, 52, 3.4, 2.5],
  ];
  for (const [x, y, rx, ry] of drops) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 0.7);
    const g = ctx.createRadialGradient(-rx * 0.28, -ry * 0.28, 0.5, 0, 0, rx);
    g.addColorStop(0, 'rgba(222, 28, 32, 0.98)');
    g.addColorStop(0.52, 'rgba(136, 8, 13, 0.96)');
    g.addColorStop(0.86, 'rgba(66, 3, 6, 0.88)');
    g.addColorStop(1, 'rgba(42, 2, 4, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pinpoint wet rim glint on larger beads
    if (rx >= 6) {
      ctx.fillStyle = 'rgba(255, 168, 158, 0.52)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.30, -ry * 0.28, rx * 0.24, ry * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Organic dark-crimson ground blood splatter & pool decal texture (zero hard square edges). */
export function createBloodPoolTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const rand = seededRand(7741);
  ctx.clearRect(0, 0, size, size);

  // Outer soaked soil crimson halo
  const halo = ctx.createRadialGradient(c, c, 12, c, c, 108);
  halo.addColorStop(0, 'rgba(92, 6, 10, 0.88)');
  halo.addColorStop(0.5, 'rgba(72, 6, 8, 0.52)');
  halo.addColorStop(0.85, 'rgba(54, 4, 6, 0.14)');
  halo.addColorStop(1, 'rgba(40, 2, 4, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, 108, 0, Math.PI * 2);
  ctx.fill();

  // Organic irregular main glossy pool
  const pts = 24;
  ctx.beginPath();
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r =
      46 +
      Math.sin(a * 4 + 0.5) * 10 +
      Math.cos(a * 7 - 0.8) * 7 +
      (rand() - 0.5) * 12;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const poolGrad = ctx.createRadialGradient(c - 8, c - 8, 4, c, c, 64);
  poolGrad.addColorStop(0, 'rgba(130, 10, 14, 0.96)');
  poolGrad.addColorStop(0.58, 'rgba(84, 6, 10, 0.94)');
  poolGrad.addColorStop(1, 'rgba(46, 3, 5, 0.82)');
  ctx.fillStyle = poolGrad;
  ctx.fill();

  // Wet arterial streaks & satellite droplets flung outward
  for (let i = 0; i < 36; i++) {
    const a = rand() * Math.PI * 2;
    const dist = 42 + rand() * 72;
    const rx = 2.5 + rand() * 9.5;
    const ry = 2.0 + rand() * 5.2;
    ctx.save();
    ctx.translate(c + Math.cos(a) * dist, c + Math.sin(a) * dist);
    ctx.rotate(a);
    ctx.fillStyle =
      rand() > 0.35
        ? `rgba(116, 10, 14, ${(0.62 + rand() * 0.32).toFixed(2)})`
        : `rgba(64, 5, 7, ${(0.68 + rand() * 0.28).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle wet sheen highlight on the pool edge
  const sheen = ctx.createRadialGradient(c - 18, c - 16, 2, c - 18, c - 16, 24);
  sheen.addColorStop(0, 'rgba(215, 78, 72, 0.24)');
  sheen.addColorStop(1, 'rgba(215, 78, 72, 0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(c - 18, c - 16, 24, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** High-velocity directional arterial spray jet / stringy crimson streak for realistic exit bursts. */
export function createBloodStreakTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(9241);
  ctx.clearRect(0, 0, w, h);

  // Main tapered glossy arterial jet shooting left -> right
  const jetGrad = ctx.createLinearGradient(6, h / 2, w - 4, h / 2);
  jetGrad.addColorStop(0.0, 'rgba(68, 4, 8, 0.0)');
  jetGrad.addColorStop(0.14, 'rgba(138, 10, 14, 0.94)');
  jetGrad.addColorStop(0.45, 'rgba(176, 16, 20, 0.96)');
  jetGrad.addColorStop(0.76, 'rgba(110, 8, 12, 0.72)');
  jetGrad.addColorStop(1.0, 'rgba(60, 2, 6, 0.0)');
  ctx.fillStyle = jetGrad;
  ctx.beginPath();
  ctx.moveTo(8, h * 0.5);
  ctx.quadraticCurveTo(w * 0.36, h * 0.24, w - 6, h * 0.44);
  ctx.quadraticCurveTo(w * 0.42, h * 0.76, 8, h * 0.5);
  ctx.closePath();
  ctx.fill();

  // Sharp fine satellite blood strands & beads flung forward
  for (let i = 0; i < 20; i++) {
    const x = 18 + rand() * (w - 28);
    const spread = 5 + (x / w) * 21;
    const y = h * 0.5 + (rand() - 0.5) * spread * 2;
    const rx = 2.5 + rand() * 8.5;
    const ry = 1.0 + rand() * 2.8;
    ctx.fillStyle =
      rand() > 0.35
        ? `rgba(154, 12, 16, ${(0.62 + rand() * 0.32).toFixed(2)})`
        : `rgba(74, 4, 8, ${(0.7 + rand() * 0.26).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thin wet sheen highlight streak along the core jet
  const sheen = ctx.createLinearGradient(22, h * 0.44, w * 0.75, h * 0.44);
  sheen.addColorStop(0, 'rgba(255, 110, 96, 0)');
  sheen.addColorStop(0.45, 'rgba(255, 122, 108, 0.35)');
  sheen.addColorStop(1, 'rgba(255, 110, 96, 0)');
  ctx.strokeStyle = sheen;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(22, h * 0.46);
  ctx.quadraticCurveTo(w * 0.45, h * 0.36, w * 0.78, h * 0.46);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Mathematically seamless 360° crisp morning sky texture (clear azure zenith, warm golden horizon mist, soft clouds). */
export function createMorningSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(40519);

  // 1. Clean fresh bright morning vertical sky gradient (crisp azure -> airy blue -> luminous soft horizon)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#367fd0');
  skyGrad.addColorStop(0.2, '#5ca4e6');
  skyGrad.addColorStop(0.36, '#96caf2');
  skyGrad.addColorStop(0.465, '#d5ecfa');
  skyGrad.addColorStop(0.505, '#fbf0da');
  skyGrad.addColorStop(0.56, '#d2dfe8');
  skyGrad.addColorStop(1.0, '#9eb0bc');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Soft low morning sun glow baked cleanly on the eastern arc (zero extra draw calls / glare)
  const sunX = w * 0.72;
  const sunY = h * 0.37;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
  sunGlow.addColorStop(0.0, 'rgba(255, 250, 232, 0.92)');
  sunGlow.addColorStop(0.14, 'rgba(255, 236, 194, 0.52)');
  sunGlow.addColorStop(0.45, 'rgba(255, 224, 178, 0.16)');
  sunGlow.addColorStop(1.0, 'rgba(255, 224, 178, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
  ctx.fill();

  // 3. Soft wispy bright morning clouds wrapped seamlessly across x=0/w
  for (let i = 0; i < 64; i++) {
    const x = rand() * w;
    const y = h * (0.2 + rand() * 0.27);
    const rx = 55 + rand() * 145;
    const ry = 10 + rand() * 24;
    const alpha = 0.16 + rand() * 0.22;
    const warmEdge = Math.abs(x - sunX) < 230;
    for (const ox of [-w, 0, w]) {
      const cx = x + ox;
      if (cx < -rx || cx > w + rx) continue;
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, -ry * 0.12, rx * 0.08, 0, 0, rx);
      if (warmEdge) {
        g.addColorStop(0, `rgba(255, 249, 236, ${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(242, 236, 228, ${(alpha * 0.55).toFixed(3)})`);
        g.addColorStop(1, 'rgba(210, 226, 244, 0)');
      } else {
        g.addColorStop(0, `rgba(250, 252, 255, ${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(214, 230, 246, ${(alpha * 0.52).toFixed(3)})`);
        g.addColorStop(1, 'rgba(180, 210, 240, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Subtle crisp morning haze band along the horizon line to blend ground fog smoothly
  const haze = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.54);
  haze.addColorStop(0.0, 'rgba(199, 222, 238, 0)');
  haze.addColorStop(0.55, 'rgba(222, 232, 238, 0.34)');
  haze.addColorStop(1.0, 'rgba(191, 212, 230, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, h * 0.45, w, h * 0.09);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp ultra-lightweight midday ("Siang") sky dome texture.
 * Cerulean cobalt zenith fading into bright airy sky blue and clean ivory-blue horizon,
 * with a high overhead solar corona and crisp sunlit cumulus clouds wrapped seamlessly.
 */
export function createNoonSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // 1. Clean high-altitude midday sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#185cb8');
  grad.addColorStop(0.18, '#2d7cd6');
  grad.addColorStop(0.36, '#68b1ed');
  grad.addColorStop(0.47, '#c2e2f7');
  grad.addColorStop(0.51, '#e8f1f4');
  grad.addColorStop(0.56, '#c7d8e0');
  grad.addColorStop(0.75, '#7e939f');
  grad.addColorStop(1.0, '#4a5a63');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. High overhead sun corona matching keyLight direction
  const sunX = w * 0.58;
  const sunY = h * 0.21;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 210);
  sunGlow.addColorStop(0.0, 'rgba(255, 255, 248, 0.96)');
  sunGlow.addColorStop(0.09, 'rgba(255, 250, 232, 0.72)');
  sunGlow.addColorStop(0.28, 'rgba(255, 244, 214, 0.24)');
  sunGlow.addColorStop(0.62, 'rgba(218, 238, 255, 0.08)');
  sunGlow.addColorStop(1.0, 'rgba(218, 238, 255, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h * 0.62);

  // Crisp bright solar disk
  const disk = ctx.createRadialGradient(sunX, sunY, 1, sunX, sunY, 18);
  disk.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  disk.addColorStop(0.5, 'rgba(255, 252, 238, 0.92)');
  disk.addColorStop(1.0, 'rgba(255, 245, 210, 0)');
  ctx.fillStyle = disk;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 18, 0, Math.PI * 2);
  ctx.fill();

  // 3. Fluffy sunlit cumulus clouds wrapped horizontally for zero seam
  const rng = seededRand(91204);
  for (let i = 0; i < 34; i++) {
    const cx = rng() * w;
    const cy = h * (0.20 + Math.pow(rng(), 1.25) * 0.25);
    const rx = 28 + rng() * 68;
    const ry = rx * (0.22 + rng() * 0.16);
    const alpha = 0.26 + rng() * 0.32;

    for (const offset of [-w, 0, w]) {
      const px = cx + offset;
      if (px < -rx * 2 || px > w + rx * 2) continue;

      // Subtle cool cloud underside
      ctx.save();
      ctx.translate(px, cy + ry * 0.22);
      ctx.scale(1, ry / rx);
      const under = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx * 0.95);
      under.addColorStop(0.0, `rgba(176, 200, 224, ${alpha * 0.72})`);
      under.addColorStop(0.6, `rgba(196, 216, 234, ${alpha * 0.34})`);
      under.addColorStop(1.0, 'rgba(196, 216, 234, 0)');
      ctx.fillStyle = under;
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Bright sunlit top puff
      ctx.save();
      ctx.translate(px, cy);
      ctx.scale(1, ry / rx);
      const top = ctx.createRadialGradient(0, -rx * 0.12, rx * 0.08, 0, 0, rx);
      top.addColorStop(0.0, `rgba(255, 255, 255, ${alpha})`);
      top.addColorStop(0.55, `rgba(244, 249, 254, ${alpha * 0.62})`);
      top.addColorStop(1.0, 'rgba(244, 249, 254, 0)');
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Clean horizon haze band to blend distance fog seamlessly
  const haze = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.55);
  haze.addColorStop(0.0, 'rgba(210, 232, 248, 0)');
  haze.addColorStop(0.52, 'rgba(232, 242, 247, 0.38)');
  haze.addColorStop(1.0, 'rgba(198, 218, 232, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, h * 0.45, w, h * 0.10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * HD procedural zombie bullet wound / torn-flesh crater decal attached directly to moving bones.
 * - `exit = false`: tight deep gaping entry hole with bruised skin edge, torn muscle fibers & downward wet drips
 * - `exit = true`: wider blown-out jagged flesh crater with shredded tissue rays & heavier arterial gore
 */
export function createZombieWoundDecalTexture(exit = false): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const rand = seededRand(exit ? 6417 : 3191);
  ctx.clearRect(0, 0, size, size);

  // 1. Soft bruised hematoma & soaked blood stain halo blending seamlessly onto skin/cloth
  const bruiseR = exit ? 112 : 96;
  const bruise = ctx.createRadialGradient(c, c, exit ? 22 : 14, c, c, bruiseR);
  bruise.addColorStop(0.0, 'rgba(54, 4, 8, 0.96)');
  bruise.addColorStop(0.38, 'rgba(82, 8, 14, 0.72)');
  bruise.addColorStop(0.68, 'rgba(64, 10, 16, 0.28)');
  bruise.addColorStop(1.0, 'rgba(42, 4, 8, 0)');
  ctx.fillStyle = bruise;
  ctx.beginPath();
  ctx.arc(c, c, bruiseR, 0, Math.PI * 2);
  ctx.fill();

  // 2. Wet gravity-driven arterial blood trickles running softly DOWN the wound (+Y on Canvas)
  const dripCount = exit ? 7 : 5;
  for (let i = 0; i < dripCount; i++) {
    const startX = c + (rand() - 0.5) * (exit ? 64 : 44);
    const startY = c + (exit ? 10 : 8) + rand() * 14;
    const len = (exit ? 46 : 38) + rand() * 62;
    const endY = Math.min(size - 8, startY + len);
    const width = 2.6 + rand() * (exit ? 6.2 : 4.2);

    const dGrad = ctx.createLinearGradient(startX, startY, startX, endY);
    dGrad.addColorStop(0.0, 'rgba(138, 10, 14, 0.92)');
    dGrad.addColorStop(0.62, 'rgba(104, 6, 10, 0.78)');
    dGrad.addColorStop(1.0, 'rgba(68, 3, 6, 0.0)');
    ctx.strokeStyle = dGrad;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      startX + (rand() - 0.5) * 14,
      (startY + endY) * 0.5,
      startX + (rand() - 0.5) * 9,
      endY
    );
    ctx.stroke();

    if (rand() > 0.35 && endY < size - 14) {
      ctx.fillStyle = 'rgba(116, 8, 12, 0.72)';
      ctx.beginPath();
      ctx.ellipse(startX, endY - 4, width * 0.72, width * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Ragged torn skin flaps & exposed shredded crimson muscle rim
  const pts = exit ? 28 : 22;
  const outerBase = exit ? 58 : 42;
  ctx.beginPath();
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const jag =
      (rand() - 0.5) * (exit ? 24 : 14) +
      Math.sin(a * (exit ? 7 : 5) + 0.7) * (exit ? 9 : 6);
    const r = outerBase + jag;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const fleshGrad = ctx.createRadialGradient(c, c, 8, c, c, outerBase + 16);
  fleshGrad.addColorStop(0.0, 'rgba(168, 22, 26, 0.98)');
  fleshGrad.addColorStop(0.55, 'rgba(122, 12, 16, 0.96)');
  fleshGrad.addColorStop(0.88, 'rgba(66, 8, 12, 0.92)');
  fleshGrad.addColorStop(1.0, 'rgba(42, 4, 8, 0.0)');
  ctx.fillStyle = fleshGrad;
  ctx.fill();

  // Radial torn flesh striations & wet pink-red muscle fiber shreds
  const fiberCount = exit ? 26 : 16;
  for (let i = 0; i < fiberCount; i++) {
    const a = rand() * Math.PI * 2;
    const r0 = (exit ? 18 : 12) + rand() * 14;
    const r1 = r0 + (exit ? 24 : 16) + rand() * 28;
    ctx.strokeStyle =
      i % 3 === 0
        ? `rgba(214, 58, 56, ${(0.45 + rand() * 0.35).toFixed(2)})`
        : `rgba(88, 6, 10, ${(0.58 + rand() * 0.34).toFixed(2)})`;
    ctx.lineWidth = 1.4 + rand() * 2.8;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(
      c + Math.cos(a + (rand() - 0.5) * 0.25) * r1,
      c + Math.sin(a + (rand() - 0.5) * 0.25) * r1
    );
    ctx.stroke();
  }

  // 4. Subtle bone/cartilage pale splinter flecks on violent blown-out exit craters
  if (exit) {
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2;
      const dist = 20 + rand() * 28;
      ctx.save();
      ctx.translate(c + Math.cos(a) * dist, c + Math.sin(a) * dist);
      ctx.rotate(a + (rand() - 0.5) * 0.7);
      ctx.fillStyle = `rgba(222, 206, 186, ${(0.48 + rand() * 0.32).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2 + rand() * 4.5, 1.4 + rand() * 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 5. Deep gaping dark cavity core (strong 3D bullet-hole depth illusion!)
  const holePts = exit ? 18 : 14;
  const holeBase = exit ? 30 : 21;
  ctx.beginPath();
  for (let i = 0; i < holePts; i++) {
    const a = (i / holePts) * Math.PI * 2;
    const r = holeBase + (rand() - 0.5) * (exit ? 13 : 8);
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const holeGrad = ctx.createRadialGradient(c - 3, c - 3, 2, c, c, holeBase + 10);
  holeGrad.addColorStop(0.0, 'rgba(6, 1, 2, 0.99)');
  holeGrad.addColorStop(0.58, 'rgba(20, 2, 4, 0.98)');
  holeGrad.addColorStop(0.92, 'rgba(68, 4, 8, 0.92)');
  holeGrad.addColorStop(1.0, 'rgba(98, 8, 12, 0.0)');
  ctx.fillStyle = holeGrad;
  ctx.fill();

  // 6. Delicate wet specular sheen highlights along upper-left torn flesh lip
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.95 + rand() * Math.PI * 0.85;
    const dist = holeBase + 4 + rand() * 18;
    ctx.fillStyle = `rgba(255, 160, 152, ${(0.24 + rand() * 0.24).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * dist, c + Math.sin(a) * dist, 3.8 + rand() * 4.5, 1.4 + rand() * 1.4, a + Math.PI * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Tiny dark spatter specks framing the torn flesh
  for (let i = 0; i < 28; i++) {
    const a = rand() * Math.PI * 2;
    const d = outerBase + 8 + rand() * 42;
    const r = 1.0 + rand() * 3.0;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(118, 10, 14, 0.78)' : 'rgba(54, 4, 6, 0.74)';
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, r, r * (0.5 + rand() * 0.6), a, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp irregular shredded meat / torn gore chunk sprite with wet venous fibers & sheen. */
export function createFleshChunkTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const rand = seededRand(4823);
  ctx.clearRect(0, 0, size, size);

  const pts = 16;
  ctx.beginPath();
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = 24 + (rand() - 0.5) * 20 + Math.cos(a * 3) * 7;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r * 0.76;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(c - 8, c - 8, 3, c, c, 38);
  grad.addColorStop(0.0, 'rgba(196, 36, 38, 0.98)');
  grad.addColorStop(0.45, 'rgba(122, 12, 16, 0.98)');
  grad.addColorStop(0.84, 'rgba(54, 4, 8, 0.96)');
  grad.addColorStop(1.0, 'rgba(30, 2, 4, 0)');
  ctx.fillStyle = grad;
  ctx.fill();

  for (let i = 0; i < 12; i++) {
    const y = c - 20 + rand() * 40;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(232, 92, 86, 0.42)' : 'rgba(38, 2, 4, 0.65)';
    ctx.lineWidth = 1.6 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(c - 22 + rand() * 10, y);
    ctx.quadraticCurveTo(c, y + (rand() - 0.5) * 10, c + 16 + rand() * 12, y + (rand() - 0.5) * 8);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 174, 164, 0.48)';
  ctx.beginPath();
  ctx.ellipse(c - 9, c - 10, 8, 3.6, -0.45, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const d = 28 + rand() * 24;
    ctx.fillStyle = rand() > 0.4 ? 'rgba(136, 12, 16, 0.85)' : 'rgba(64, 4, 8, 0.8)';
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d * 0.8, 3 + rand() * 5, 1.5 + rand() * 2.2, a, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


