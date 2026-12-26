import * as THREE from 'three';

/**
 * Crisp procedural PBR textures & realistic bullet-impact decal textures
 * for the three indestructible shooting range boards: Wood (Kayu), Steel (Besi), and Glass (Kaca).
 */

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Sharp weathered wooden plank texture + matching bump map. */
export function createWoodBoardTextures(aniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 384;
  const [cColor, ctx] = makeCanvas(w, h);
  const [cBump, bctx] = makeCanvas(w, h);
  const rand = seededRand(8123);

  const planks = 6;
  const plankH = h / planks;

  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 26;
    const baseR = Math.round(142 + toneShift);
    const baseG = Math.round(98 + toneShift * 0.72);
    const baseB = Math.round(58 + toneShift * 0.45);

    ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    ctx.fillRect(0, y0, w, plankH);

    bctx.fillStyle = `rgb(${128 + (p % 2) * 8},${128 + (p % 2) * 8},${128 + (p % 2) * 8})`;
    bctx.fillRect(0, y0, w, plankH);

    // Rich longitudinal wood grain fibers
    for (let i = 0; i < 42; i++) {
      const gy = y0 + rand() * plankH;
      const dark = rand() > 0.35;
      const alpha = 0.08 + rand() * 0.2;
      ctx.strokeStyle = dark
        ? `rgba(62, 38, 18, ${alpha})`
        : `rgba(186, 138, 86, ${alpha * 0.8})`;
      ctx.lineWidth = 0.8 + rand() * 2.2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const wave = (rand() - 0.5) * 6;
      ctx.bezierCurveTo(w * 0.33, gy + wave, w * 0.66, gy - wave, w, gy + (rand() - 0.5) * 4);
      ctx.stroke();

      bctx.strokeStyle = dark ? `rgba(75,75,75,${alpha})` : `rgba(185,185,185,${alpha})`;
      bctx.lineWidth = ctx.lineWidth;
      bctx.beginPath();
      bctx.moveTo(0, gy);
      bctx.bezierCurveTo(w * 0.33, gy + wave, w * 0.66, gy - wave, w, gy + (rand() - 0.5) * 4);
      bctx.stroke();
    }

    // Occasional organic wood knot
    if (rand() > 0.4) {
      const kx = 60 + rand() * (w - 120);
      const ky = y0 + 16 + rand() * (plankH - 32);
      const krx = 10 + rand() * 14;
      const kry = 4 + rand() * 5;
      const kg = ctx.createRadialGradient(kx, ky, 1, kx, ky, krx);
      kg.addColorStop(0, 'rgba(46, 26, 12, 0.85)');
      kg.addColorStop(0.55, 'rgba(84, 52, 26, 0.45)');
      kg.addColorStop(1, 'rgba(84, 52, 26, 0)');
      ctx.save();
      ctx.translate(kx, ky);
      ctx.scale(1, kry / krx);
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(0, 0, krx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Crisp horizontal plank bevel seam
    ctx.fillStyle = 'rgba(34, 20, 10, 0.88)';
    ctx.fillRect(0, y0, w, 2.5);
    ctx.fillStyle = 'rgba(204, 156, 102, 0.28)';
    ctx.fillRect(0, y0 + 2.5, w, 1.5);

    bctx.fillStyle = 'rgb(20,20,20)';
    bctx.fillRect(0, y0, w, 3);
  }

  // Subtle dark border stain around outer board edge
  const edge = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.62);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(38,22,10,0.34)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);

  // Subtle white stenciled shooting range ring in center (clean tactile contrast)
  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = 'rgba(244, 232, 210, 0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(210, 68, 48, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = aniso;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Sharp brushed heavy steel target plate texture + bump map. */
export function createMetalBoardTextures(aniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 384;
  const [cColor, ctx] = makeCanvas(w, h);
  const [cBump, bctx] = makeCanvas(w, h);
  const rand = seededRand(9931);

  // Base gunmetal steel gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#727b86');
  grad.addColorStop(0.5, '#5b636e');
  grad.addColorStop(1, '#444b54');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Fine horizontal brushed mill finish
  for (let i = 0; i < 650; i++) {
    const y = rand() * h;
    const x = rand() * w;
    const len = 30 + rand() * 160;
    const bright = rand() > 0.45;
    ctx.strokeStyle = bright
      ? `rgba(215, 224, 236, ${0.04 + rand() * 0.09})`
      : `rgba(26, 30, 36, ${0.05 + rand() * 0.1})`;
    ctx.lineWidth = 0.7 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(Math.min(w, x + len), y + (rand() - 0.5) * 1.5);
    ctx.stroke();

    bctx.strokeStyle = bright ? 'rgba(170,170,170,0.12)' : 'rgba(80,80,80,0.14)';
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(Math.min(w, x + len), y);
    bctx.stroke();
  }

  // Welded bevel border & corner hex rivets
  ctx.strokeStyle = 'rgba(28, 32, 38, 0.78)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = 'rgba(210, 220, 232, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(11, 11, w - 22, h - 22);

  const bolts: Array<[number, number]> = [
    [28, 28],
    [w - 28, 28],
    [28, h - 28],
    [w - 28, h - 28],
    [w / 2, 28],
    [w / 2, h - 28],
  ];
  for (const [bx, by] of bolts) {
    ctx.fillStyle = 'rgba(20, 24, 28, 0.75)';
    ctx.beginPath();
    ctx.arc(bx - 1.5, by + 1.5, 8.5, 0, Math.PI * 2);
    ctx.fill();

    const bg = ctx.createRadialGradient(bx + 2, by - 2, 1, bx, by, 8);
    bg.addColorStop(0, '#c0cad6');
    bg.addColorStop(0.7, '#58606a');
    bg.addColorStop(1, '#262b30');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = '#e0e0e0';
    bctx.beginPath();
    bctx.arc(bx, by, 7.5, 0, Math.PI * 2);
    bctx.fill();
  }

  // Subtle painted range target bullseye (weathered steel contrast)
  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = 'rgba(235, 240, 246, 0.32)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(235, 168, 48, 0.45)';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = aniso;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Realistic splintered bullet hole decal on wooden planks. */
export function createWoodHoleDecalTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size / 2;
  const rand = seededRand(3107);
  ctx.clearRect(0, 0, size, size);

  // Horizontal splintered pale raw wood fibers around the entry hole
  for (let i = 0; i < 20; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const len = 18 + rand() * 34;
    const yOff = (rand() - 0.5) * 18;
    ctx.strokeStyle = rand() > 0.3 ? 'rgba(218, 178, 124, 0.88)' : 'rgba(176, 130, 78, 0.78)';
    ctx.lineWidth = 1.4 + rand() * 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c + side * 6, c + yOff * 0.5);
    ctx.lineTo(c + side * len, c + yOff + (rand() - 0.5) * 7);
    ctx.stroke();
  }

  // Torn raw-wood halo
  const halo = ctx.createRadialGradient(c, c, 6, c, c, 28);
  halo.addColorStop(0, 'rgba(198, 152, 96, 0.92)');
  halo.addColorStop(0.55, 'rgba(116, 76, 40, 0.55)');
  halo.addColorStop(1, 'rgba(116, 76, 40, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, 28, 0, Math.PI * 2);
  ctx.fill();

  // Deep ragged bullet entry hole
  ctx.fillStyle = 'rgba(24, 14, 7, 0.98)';
  ctx.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 10 + (Math.sin(i * 3.7) * 2.2 + (rand() - 0.5) * 2.5);
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r * 0.92;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic metallic bullet dent & shiny scratched lead-splash mark on steel plate. */
export function createMetalDentDecalTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size / 2;
  const rand = seededRand(5209);
  ctx.clearRect(0, 0, size, size);

  // Radial bright lead splash / bare scratched steel streaks
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const len = 24 + rand() * 34;
    ctx.strokeStyle = rand() > 0.4 ? 'rgba(226, 232, 240, 0.65)' : 'rgba(130, 140, 152, 0.55)';
    ctx.lineWidth = 1.0 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 10, c + Math.sin(a) * 10);
    ctx.lineTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
    ctx.stroke();
  }

  // Shiny abraded ring catching sunset light
  const ring = ctx.createRadialGradient(c, c, 8, c, c, 28);
  ring.addColorStop(0, 'rgba(235, 240, 246, 0.9)');
  ring.addColorStop(0.45, 'rgba(170, 178, 188, 0.58)');
  ring.addColorStop(0.75, 'rgba(42, 46, 52, 0.28)');
  ring.addColorStop(1, 'rgba(42, 46, 52, 0)');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(c, c, 28, 0, Math.PI * 2);
  ctx.fill();

  // Dimpled gunmetal impact crater (directional shading: light bottom-left, dark top-right)
  const dent = ctx.createLinearGradient(c + 12, c - 12, c - 12, c + 12);
  dent.addColorStop(0, 'rgba(18, 20, 24, 0.96)');
  dent.addColorStop(0.55, 'rgba(62, 68, 76, 0.94)');
  dent.addColorStop(1, 'rgba(195, 204, 214, 0.88)');
  ctx.fillStyle = dent;
  ctx.beginPath();
  ctx.arc(c, c, 12.5, 0, Math.PI * 2);
  ctx.fill();

  // Tiny dark center smudge
  ctx.fillStyle = 'rgba(14, 15, 18, 0.9)';
  ctx.beginPath();
  ctx.arc(c + 1.5, c - 1.5, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic tempered glass spiderweb bullet crack decal (bright frosted core + razor cracks). */
export function createGlassCrackDecalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size / 2;
  const rand = seededRand(6421);
  ctx.clearRect(0, 0, size, size);

  // Faint frosted circular halo
  const frost = ctx.createRadialGradient(c, c, 4, c, c, 48);
  frost.addColorStop(0, 'rgba(245, 252, 255, 0.92)');
  frost.addColorStop(0.28, 'rgba(218, 240, 246, 0.65)');
  frost.addColorStop(0.65, 'rgba(200, 230, 240, 0.16)');
  frost.addColorStop(1, 'rgba(200, 230, 240, 0)');
  ctx.fillStyle = frost;
  ctx.beginPath();
  ctx.arc(c, c, 48, 0, Math.PI * 2);
  ctx.fill();

  // Sharp radiating spiderweb fracture lines
  const rays = 15;
  const rayAngles: number[] = [];
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    rayAngles.push(a);
    const maxLen = 58 + rand() * 58;
    let px = c + Math.cos(a) * 6;
    let py = c + Math.sin(a) * 6;

    // Subtle dark refractive edge under white fracture line
    ctx.beginPath();
    ctx.moveTo(px, py);
    const pts: Array<[number, number]> = [[px, py]];
    const steps = 4;
    for (let s = 1; s <= steps; s++) {
      const dist = 6 + (maxLen * s) / steps;
      const jitter = (rand() - 0.5) * 0.16;
      px = c + Math.cos(a + jitter) * dist;
      py = c + Math.sin(a + jitter) * dist;
      pts.push([px, py]);
      ctx.lineTo(px, py);
    }

    ctx.strokeStyle = 'rgba(24, 52, 62, 0.45)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(245, 253, 255, 0.92)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Occasional tiny side branch fracture
    if (rand() > 0.45 && pts.length > 2) {
      const [bx, by] = pts[1];
      const ba = a + (rand() > 0.5 ? 0.55 : -0.55);
      ctx.strokeStyle = 'rgba(235, 249, 255, 0.72)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ba) * (18 + rand() * 22), by + Math.sin(ba) * (18 + rand() * 22));
      ctx.stroke();
    }
  }

  // Concentric spiderweb cross-cracks between adjacent rays
  for (const rad of [22, 40, 62]) {
    ctx.strokeStyle = 'rgba(240, 252, 255, 0.78)';
    ctx.lineWidth = rad === 22 ? 1.4 : 0.95;
    for (let i = 0; i < rayAngles.length; i++) {
      if (rad === 62 && rand() > 0.55) continue;
      const a0 = rayAngles[i];
      const a1 = rayAngles[(i + 1) % rayAngles.length];
      const r0 = rad + (rand() - 0.5) * 6;
      const r1 = rad + (rand() - 0.5) * 6;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a0) * r0, c + Math.sin(a0) * r0);
      ctx.lineTo(c + Math.cos(a1) * r1, c + Math.sin(a1) * r1);
      ctx.stroke();
    }
  }

  // Crushed milky bullet center cavity
  ctx.fillStyle = 'rgba(248, 253, 255, 0.96)';
  ctx.beginPath();
  ctx.arc(c, c, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(18, 36, 44, 0.85)';
  ctx.beginPath();
  ctx.arc(c, c, 4.8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
