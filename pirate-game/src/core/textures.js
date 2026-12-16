// Procedural canvas textures: everything is generated at runtime so the game stays a single offline file.
import * as THREE from 'three';
import { rng, clamp } from './util.js';

const cache = new Map();
let maxAniso = 4;
export function setAnisotropy(a) { maxAniso = a; }

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { canvas: c, ctx: c.getContext('2d', { willReadFrequently: false }) };
}
function toTex(canvas, { repeat = true, srgb = true, mips = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  t.needsUpdate = true;
  return t;
}
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// Periodic value noise (tileable) -> Float32Array in 0..1
export function tileNoise(size, freq, oct = 4, seed = 1) {
  const r = rng(seed); const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < oct; o++) {
    const f = freq << o; const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * f; const y0 = Math.floor(fy); const ty = fy - y0; const sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % f) * f, yb = ((y0 + 1) % f) * f;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * f; const x0 = Math.floor(fx); const tx = fx - x0; const sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % f, xb = (x0 + 1) % f;
        const a = g[ya + xa] + (g[ya + xb] - g[ya + xa]) * sx;
        const b = g[yb + xa] + (g[yb + xb] - g[yb + xa]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
const hex = (c) => '#' + new THREE.Color(c).getHexString();
function rgbStr(c, k = 1, a = 1) { const cc = new THREE.Color(c); return `rgba(${clamp(cc.r * 255 * k, 0, 255) | 0},${clamp(cc.g * 255 * k, 0, 255) | 0},${clamp(cc.b * 255 * k, 0, 255) | 0},${a})`; }

// ---------------- Wood ----------------
// Planks running horizontally (u = along plank). base: color, seams + nails + grain.
export function woodPlanks({ base = 0x8a5a33, planks = 8, size = 512, nails = true, seed = 3, painted = null, trim = null } = {}) {
  const key = `planks:${base}:${planks}:${size}:${nails}:${seed}:${painted}:${trim}`;
  return cached(key, () => {
    const { canvas, ctx } = makeCanvas(size); const r = rng(seed);
    const n = tileNoise(size, 4, 4, seed + 7);
    const ph = size / planks;
    const img = ctx.createImageData(size, size); const d = img.data;
    const baseC = new THREE.Color(base); const paintC = painted != null ? new THREE.Color(painted) : null;
    const plankTone = []; for (let i = 0; i < planks; i++) plankTone.push(0.82 + r() * 0.3);
    const plankOff = []; for (let i = 0; i < planks; i++) plankOff.push(r() * 100);
    for (let y = 0; y < size; y++) {
      const pi = Math.floor(y / ph); const py = (y % ph) / ph;
      for (let x = 0; x < size; x++) {
        const nn = n[y * size + x];
        // grain: stretched sine pattern along the plank
        const g = Math.sin((x * 0.045 + plankOff[pi]) + Math.sin(y * 0.35 + plankOff[pi]) * 1.8 + nn * 9) * 0.5 + 0.5;
        let k = plankTone[pi] * (0.78 + 0.22 * g) * (0.85 + nn * 0.3);
        // knots
        let c = baseC;
        let rr = c.r * k, gg = c.g * k, bb = c.b * k;
        if (paintC) {
          const wear = clamp((nn - 0.62) * 6, 0, 1); // chipped paint shows wood
          const pk = 0.88 + g * 0.08 + nn * 0.1;
          rr = rr * wear + paintC.r * pk * (1 - wear); gg = gg * wear + paintC.g * pk * (1 - wear); bb = bb * wear + paintC.b * pk * (1 - wear);
        }
        // plank seams (dark line) + slight bevel highlight
        if (py < 0.045) { rr *= 0.35; gg *= 0.33; bb *= 0.3; }
        else if (py < 0.1) { rr *= 1.12; gg *= 1.1; bb *= 1.08; }
        else if (py > 0.93) { rr *= 0.8; gg *= 0.78; bb *= 0.76; }
        const o = (y * size + x) * 4;
        d[o] = clamp(rr * 255, 0, 255); d[o + 1] = clamp(gg * 255, 0, 255); d[o + 2] = clamp(bb * 255, 0, 255); d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // butt joints (vertical seams staggered)
    ctx.strokeStyle = 'rgba(30,15,5,0.75)'; ctx.lineWidth = 2;
    for (let i = 0; i < planks; i++) {
      const cnt = 1 + Math.floor(r() * 2);
      for (let j = 0; j < cnt; j++) {
        const x = ((r() * 0.8 + 0.1 + j * 0.5) % 1) * size;
        ctx.beginPath(); ctx.moveTo(x, i * ph + 1); ctx.lineTo(x, (i + 1) * ph - 1); ctx.stroke();
        if (nails) {
          for (const s of [-5, 5]) for (const yy of [0.3, 0.7]) {
            const nx = x + s, ny = i * ph + ph * yy;
            ctx.fillStyle = 'rgba(40,40,45,0.9)'; ctx.beginPath(); ctx.arc(nx, ny, 2.2, 0, 7); ctx.fill();
            ctx.fillStyle = 'rgba(210,210,220,0.55)'; ctx.beginPath(); ctx.arc(nx - 0.6, ny - 0.6, 0.9, 0, 7); ctx.fill();
          }
        }
      }
      // knots
      if (r() < 0.6) {
        const kx = r() * size, ky = i * ph + ph * (0.3 + r() * 0.4);
        const kr = 3 + r() * 6;
        const gr = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr * 2);
        gr.addColorStop(0, 'rgba(50,25,10,0.8)'); gr.addColorStop(0.4, 'rgba(70,35,15,0.4)'); gr.addColorStop(1, 'rgba(70,35,15,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(kx, ky, kr * 2.4, kr, 0, 0, 7); ctx.fill();
      }
    }
    if (trim != null) { // gold/colored trim stripe near top
      ctx.fillStyle = hex(trim); ctx.fillRect(0, 0, size, ph * 0.5);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, ph * 0.08, size, ph * 0.06);
    }
    return toTex(canvas);
  });
}

export function woodGrain({ base = 0x7b4a28, size = 256, seed = 5, rings = false } = {}) {
  return cached(`grain:${base}:${size}:${seed}:${rings}`, () => {
    const { canvas, ctx } = makeCanvas(size); const n = tileNoise(size, 4, 4, seed);
    const img = ctx.createImageData(size, size); const d = img.data; const c = new THREE.Color(base);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nn = n[y * size + x];
      let g = Math.sin(x * 0.18 + nn * 14) * 0.5 + 0.5;
      if (rings) g = Math.sin(y * 0.5 + nn * 6) * 0.5 + 0.5;
      const k = 0.72 + g * 0.28 + (nn - 0.5) * 0.3;
      const o = (y * size + x) * 4;
      d[o] = clamp(c.r * k * 255, 0, 255); d[o + 1] = clamp(c.g * k * 255, 0, 255); d[o + 2] = clamp(c.b * k * 255, 0, 255); d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTex(canvas);
  });
}

// ---------------- Sail cloth ----------------
export function sailCloth({ base = 0xf3e6c8, size = 512, seed = 11, patches = 3, emblem = null, stripes = null } = {}) {
  return cached(`sail:${base}:${seed}:${patches}:${emblem}:${stripes}`, () => {
    const { canvas, ctx } = makeCanvas(size); const r = rng(seed);
    const c = new THREE.Color(base);
    const n = tileNoise(size, 3, 4, seed);
    const img = ctx.createImageData(size, size); const d = img.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const weave = ((x & 1) ^ (y & 1)) ? 0.97 : 1.02;
      const nn = n[y * size + x];
      const dirt = clamp((y / size - 0.7) * 1.6, 0, 0.35) * (0.6 + nn * 0.8); // dirtier bottom
      const k = weave * (0.9 + nn * 0.16) * (1 - dirt * 0.4);
      const o = (y * size + x) * 4;
      d[o] = clamp(c.r * k * 255, 0, 255); d[o + 1] = clamp(c.g * k * 255 * (1 - dirt * 0.05), 0, 255); d[o + 2] = clamp(c.b * k * 255 * (1 - dirt * 0.12), 0, 255); d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (stripes != null) {
      ctx.fillStyle = rgbStr(stripes, 1, 0.85);
      for (let i = 0; i < 6; i += 2) ctx.fillRect((i / 6) * size, 0, size / 6, size);
    }
    // vertical cloth panels seams (double stitching)
    const panels = 6;
    for (let i = 1; i < panels; i++) {
      const x = (i / panels) * size;
      ctx.strokeStyle = rgbStr(c, 0.7, 0.55); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
      ctx.strokeStyle = rgbStr(c, 0.6, 0.6); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 4, 0); ctx.lineTo(x + 4, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 4, 0); ctx.lineTo(x - 4, size); ctx.stroke(); ctx.setLineDash([]);
    }
    // reef bands with reef points (little ties)
    for (const yy of [0.18, 0.36]) {
      const y = yy * size;
      ctx.fillStyle = rgbStr(c, 0.82, 0.9); ctx.fillRect(0, y - 5, size, 10);
      ctx.strokeStyle = rgbStr(c, 0.55, 0.7); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(0, y - 4); ctx.lineTo(size, y - 4); ctx.moveTo(0, y + 4); ctx.lineTo(size, y + 4); ctx.stroke(); ctx.setLineDash([]);
      for (let x = 12; x < size; x += 26) { ctx.strokeStyle = 'rgba(120,95,60,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 2, y + 12); ctx.stroke(); }
    }
    // patches
    for (let i = 0; i < patches; i++) {
      const w = 40 + r() * 70, h = 35 + r() * 60, x = r() * (size - w), y = size * 0.25 + r() * (size * 0.65 - h);
      const tone = r() < 0.5 ? 0.85 : 1.06; const hue = r();
      ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate((r() - 0.5) * 0.25);
      ctx.fillStyle = hue < 0.33 ? rgbStr(new THREE.Color(base).lerp(new THREE.Color(0xc9a876), 0.5), tone) : hue < 0.66 ? rgbStr(c, tone * 0.93) : rgbStr(new THREE.Color(base).lerp(new THREE.Color(0x9fb4c8), 0.35), tone);
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = 'rgba(80,55,30,0.75)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
      ctx.strokeRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 2; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // bolt rope at edges
    ctx.strokeStyle = rgbStr(0xb89a6a, 0.8, 1); ctx.lineWidth = 7; ctx.strokeRect(0, 0, size, size);
    if (emblem) drawEmblem(ctx, emblem, size / 2, size * 0.58, size * 0.24);
    return toTex(canvas, { repeat: false });
  });
}

// ---------------- Emblems / flag designs ----------------
export function drawEmblem(ctx, kind, cx, cy, s, color = '#ffffff', dark = '#1a1a1a') {
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (kind === 'skull') {
    // crossbones
    ctx.lineWidth = s * 0.16;
    for (const a of [0.7, -0.7]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-s * 0.95, s * 0.35); ctx.lineTo(s * 0.95, s * 0.35); ctx.stroke();
      for (const e of [-1, 1]) { ctx.beginPath(); ctx.arc(e * s * 0.98, s * 0.28, s * 0.1, 0, 7); ctx.arc(e * s * 0.98, s * 0.44, s * 0.1, 0, 7); ctx.fill(); } ctx.restore(); }
    // friendly round skull
    ctx.beginPath(); ctx.ellipse(0, -s * 0.12, s * 0.55, s * 0.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-s * 0.3, s * 0.15, s * 0.6, s * 0.32, s * 0.1); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.ellipse(-s * 0.2, -s * 0.15, s * 0.14, s * 0.16, 0, 0, 7); ctx.ellipse(s * 0.2, -s * 0.15, s * 0.14, s * 0.16, 0, 0, 7); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(-s * 0.16, -s * 0.2, s * 0.045, 0, 7); ctx.arc(s * 0.24, -s * 0.2, s * 0.045, 0, 7); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(0, s * 0.02); ctx.lineTo(-s * 0.07, s * 0.12); ctx.lineTo(s * 0.07, s * 0.12); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = s * 0.035; ctx.beginPath(); ctx.arc(0, s * 0.2, s * 0.2, 0.2, Math.PI - 0.2); ctx.stroke();
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * s * 0.08, s * 0.32); ctx.lineTo(i * s * 0.08, s * 0.44); ctx.stroke(); }
    // eye patch strap (fun)
    ctx.strokeStyle = dark; ctx.lineWidth = s * 0.04; ctx.beginPath(); ctx.moveTo(-s * 0.5, -s * 0.42); ctx.lineTo(s * 0.48, s * 0.0); ctx.stroke();
  } else if (kind === 'swords') {
    ctx.lineWidth = s * 0.09;
    for (const a of [0.75, -0.75]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.18, -s * 0.2, 0, s * 0.6); ctx.stroke();
      ctx.lineWidth = s * 0.13; ctx.beginPath(); ctx.moveTo(-s * 0.22, s * 0.6); ctx.lineTo(s * 0.22, s * 0.6); ctx.stroke(); ctx.lineWidth = s * 0.09;
      ctx.beginPath(); ctx.moveTo(0, s * 0.62); ctx.lineTo(0, s * 0.85); ctx.stroke(); ctx.beginPath(); ctx.arc(0, s * 0.92, s * 0.07, 0, 7); ctx.fill(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(0, -s * 0.55, s * 0.22, 0, 7); ctx.fill();
  } else if (kind === 'anchor') {
    ctx.lineWidth = s * 0.13;
    ctx.beginPath(); ctx.arc(0, -s * 0.72, s * 0.16, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -s * 0.56); ctx.lineTo(0, s * 0.7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.3); ctx.lineTo(s * 0.4, -s * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, s * 0.1, s * 0.6, 0.35, Math.PI - 0.35); ctx.stroke();
    for (const e of [-1, 1]) { ctx.beginPath(); ctx.moveTo(e * s * 0.56, s * 0.32); ctx.lineTo(e * s * 0.74, s * 0.16); ctx.lineTo(e * s * 0.62, s * 0.46); ctx.fill(); }
  } else if (kind === 'parrot') {
    ctx.fillStyle = '#e8343a'; ctx.beginPath(); ctx.ellipse(0, s * 0.1, s * 0.38, s * 0.55, 0.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#2f8de0'; ctx.beginPath(); ctx.ellipse(s * 0.15, s * 0.2, s * 0.2, s * 0.45, 0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd43b'; ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.55); ctx.lineTo(s * 0.05, s); ctx.lineTo(s * 0.18, s * 0.55); ctx.fill();
    ctx.fillStyle = '#e8343a'; ctx.beginPath(); ctx.arc(-s * 0.05, -s * 0.45, s * 0.28, 0, 7); ctx.fill();
    ctx.fillStyle = '#f5d37a'; ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.5); ctx.quadraticCurveTo(-s * 0.62, -s * 0.42, -s * 0.38, -s * 0.18); ctx.lineTo(-s * 0.26, -s * 0.36); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -s * 0.52, s * 0.09, 0, 7); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-s * 0.02, -s * 0.52, s * 0.045, 0, 7); ctx.fill();
  } else if (kind === 'star') {
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? s * 0.38 : s * 0.9; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.fill();
  } else if (kind === 'heart') {
    ctx.beginPath(); ctx.moveTo(0, s * 0.7); ctx.bezierCurveTo(-s, 0, -s * 0.6, -s * 0.8, 0, -s * 0.3); ctx.bezierCurveTo(s * 0.6, -s * 0.8, s, 0, 0, s * 0.7); ctx.fill();
  } else if (kind === 'wave') {
    ctx.lineWidth = s * 0.14;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); for (let x = -s; x <= s; x += 4) ctx.lineTo(x, k * s * 0.4 - s * 0.4 + Math.sin(x / s * 6) * s * 0.1); ctx.stroke(); }
  } else if (kind === 'sun') {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, 7); ctx.fill(); ctx.lineWidth = s * 0.1;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.58, Math.sin(a) * s * 0.58); ctx.lineTo(Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.9); ctx.stroke(); }
  } else if (kind === 'ghost') {
    ctx.beginPath(); ctx.moveTo(-s * 0.5, s * 0.6); ctx.lineTo(-s * 0.5, -s * 0.1); ctx.arc(0, -s * 0.1, s * 0.5, Math.PI, 0); ctx.lineTo(s * 0.5, s * 0.6);
    for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(s * 0.5 - (i + 0.5) * s * 0.25, s * 0.35, s * 0.5 - (i + 1) * s * 0.25, s * 0.6); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(-s * 0.18, -s * 0.12, s * 0.08, s * 0.12, 0, 0, 7); ctx.ellipse(s * 0.18, -s * 0.12, s * 0.08, s * 0.12, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, s * 0.15, s * 0.12, s * 0.09, 0, 0, 7); ctx.fill();
  } else if (kind === 'redbeard') {
    ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#d6361f'; ctx.beginPath(); ctx.moveTo(-s * 0.42, -s * 0.15); ctx.quadraticCurveTo(0, s * 1.1, s * 0.42, -s * 0.15); ctx.quadraticCurveTo(0, s * 0.15, -s * 0.42, -s * 0.15); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.moveTo(-s * 0.7, -s * 0.45); ctx.quadraticCurveTo(0, -s * 1.15, s * 0.7, -s * 0.45); ctx.quadraticCurveTo(0, -s * 0.6, -s * 0.7, -s * 0.45); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-s * 0.14, -s * 0.25, s * 0.06, 0, 7); ctx.arc(s * 0.14, -s * 0.25, s * 0.06, 0, 7); ctx.fill();
  }
  ctx.restore();
}

export const FLAG_DESIGNS = ['skull', 'swords', 'anchor', 'parrot', 'star', 'heart', 'wave', 'sun'];
export function flagTexture(design = 'skull', bg = '#161616', fg = '#ffffff') {
  return cached(`flag:${design}:${bg}:${fg}`, () => {
    const { canvas, ctx } = makeCanvas(256, 160);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 160);
    const n = tileNoise(64, 4, 3, 9);
    for (let i = 0; i < 64 * 64; i++) { const x = (i % 64) * 4, y = Math.floor(i / 64) * 2.5; ctx.fillStyle = `rgba(255,255,255,${n[i] * 0.06})`; ctx.fillRect(x, y, 4, 2.5); }
    drawEmblem(ctx, design, 128, 82, 58, fg, bg);
    // frayed edge
    ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < 160; y += 8) { ctx.beginPath(); ctx.moveTo(256, y); ctx.lineTo(244 + Math.random() * 6, y + 4); ctx.lineTo(256, y + 8); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
    const t = toTex(canvas, { repeat: false }); return t;
  });
}

// ---------------- Rope ----------------
export function ropeTexture(base = 0xb08a55) {
  return cached(`rope:${base}`, () => {
    const { canvas, ctx } = makeCanvas(64, 64); const c = new THREE.Color(base);
    ctx.fillStyle = rgbStr(c, 0.9); ctx.fillRect(0, 0, 64, 64);
    for (let i = -64; i < 128; i += 10) {
      const g = ctx.createLinearGradient(i, 0, i + 10, 0);
      g.addColorStop(0, rgbStr(c, 0.55)); g.addColorStop(0.5, rgbStr(c, 1.15)); g.addColorStop(1, rgbStr(c, 0.55));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 10, 0); ctx.lineTo(i + 10 + 32, 64); ctx.lineTo(i + 32, 64); ctx.fill();
    }
    for (let k = 0; k < 120; k++) { ctx.fillStyle = `rgba(255,240,200,${Math.random() * 0.25})`; ctx.fillRect(Math.random() * 64, Math.random() * 64, 2, 1); }
    return toTex(canvas);
  });
}

// ---------------- Metal ----------------
export function metalTexture(base = 0x3a3d44, rivets = true) {
  return cached(`metal:${base}:${rivets}`, () => {
    const size = 128; const { canvas, ctx } = makeCanvas(size); const n = tileNoise(size, 6, 4, 21); const c = new THREE.Color(base);
    const img = ctx.createImageData(size, size); const d = img.data;
    for (let i = 0; i < size * size; i++) { const k = 0.75 + n[i] * 0.5; d[i * 4] = c.r * k * 255; d[i * 4 + 1] = c.g * k * 255; d[i * 4 + 2] = c.b * k * 255; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    // rust spots
    for (let k = 0; k < 14; k++) { ctx.fillStyle = `rgba(150,70,30,${Math.random() * 0.25})`; ctx.beginPath(); ctx.arc(Math.random() * size, Math.random() * size, 2 + Math.random() * 7, 0, 7); ctx.fill(); }
    if (rivets) for (let y = 8; y < size; y += 32) for (let x = 8; x < size; x += 32) {
      ctx.fillStyle = 'rgba(20,20,22,1)'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(200,205,215,0.7)'; ctx.beginPath(); ctx.arc(x - 1, y - 1, 1.6, 0, 7); ctx.fill();
    }
    return toTex(canvas);
  });
}

// ---------------- Ground detail (grayscale, multiplied with vertex colors) ----------------
export function groundDetail() {
  return cached('groundDetail', () => {
    const size = 512; const { canvas, ctx } = makeCanvas(size);
    const n1 = tileNoise(size, 8, 5, 31), n2 = tileNoise(size, 32, 2, 32);
    const img = ctx.createImageData(size, size); const d = img.data; const r = rng(77);
    for (let i = 0; i < size * size; i++) {
      let v = 0.78 + n1[i] * 0.28 + (n2[i] - 0.5) * 0.18;
      const g = r(); if (g < 0.06) v *= 0.78; else if (g > 0.95) v *= 1.15; // grains
      const vv = clamp(v * 255, 0, 255); d[i * 4] = vv; d[i * 4 + 1] = vv; d[i * 4 + 2] = vv; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // pebbles & tiny shells
    for (let k = 0; k < 220; k++) {
      const x = r() * size, y = r() * size, s = 1 + r() * 3;
      ctx.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,30,20'},${0.12 + r() * 0.18})`;
      ctx.beginPath(); ctx.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); ctx.fill();
    }
    return toTex(canvas, { srgb: false });
  });
}

// ---------------- Rock with cracks ----------------
export function rockTexture(base = 0x8c8780, seed = 41) {
  return cached(`rock:${base}:${seed}`, () => {
    const size = 256; const { canvas, ctx } = makeCanvas(size); const n = tileNoise(size, 5, 5, seed); const c = new THREE.Color(base); const r = rng(seed);
    const img = ctx.createImageData(size, size); const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const k = 0.66 + n[i] * 0.55 + (r() - 0.5) * 0.08;
      d[i * 4] = clamp(c.r * k * 255, 0, 255); d[i * 4 + 1] = clamp(c.g * k * 255, 0, 255); d[i * 4 + 2] = clamp(c.b * k * 255, 0, 255); d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // strata lines
    ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2;
    for (let y = 10; y < size; y += 22 + r() * 10) { ctx.beginPath(); for (let x = 0; x <= size; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + y) * 4); ctx.stroke(); }
    // cracks (branching)
    const crack = (x, y, a, len, w) => {
      ctx.lineWidth = w; ctx.strokeStyle = 'rgba(30,25,22,0.75)';
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let i = 0; i < len; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 6; y += Math.sin(a) * 6; ctx.lineTo(x, y); if (r() < 0.12 && w > 0.8) crack(x, y, a + (r() - 0.5) * 2, len * 0.5, w * 0.6); }
      ctx.stroke();
      ctx.lineWidth = w * 0.6; ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.stroke();
    };
    for (let k = 0; k < 7; k++) crack(r() * size, r() * size, r() * 6.28, 10 + r() * 14, 1.5 + r() * 1.5);
    return toTex(canvas);
  });
}

// ---------------- Foliage alpha textures ----------------
export function palmFrondTexture() {
  return cached('palmFrond', () => {
    const W = 128, H = 512; const { canvas, ctx } = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);
    // central rib
    const leaf = (side, y, len, col) => {
      ctx.fillStyle = col; ctx.beginPath();
      const x0 = W / 2; const a = side * 1.0;
      ctx.moveTo(x0, y); ctx.quadraticCurveTo(x0 + side * len * 0.5, y - 10, x0 + side * len, y + 14 + len * 0.15);
      ctx.quadraticCurveTo(x0 + side * len * 0.5, y + 10, x0, y + 9); ctx.fill();
      ctx.strokeStyle = 'rgba(30,70,20,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y + 4); ctx.lineTo(x0 + side * len * 0.95, y + 12 + len * 0.15); ctx.stroke();
      void a;
    };
    for (let y = 12; y < H - 16; y += 11) {
      const t = y / H; const len = Math.sin(t * Math.PI) * 58 + 6;
      const g1 = `hsl(${100 + Math.random() * 25},${55 + Math.random() * 15}%,${30 + Math.random() * 14 + t * 6}%)`;
      leaf(-1, y, len, g1); leaf(1, y + 4, len, `hsl(${100 + Math.random() * 25},${55 + Math.random() * 15}%,${34 + Math.random() * 12}%)`);
    }
    ctx.strokeStyle = '#6b7a2a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.strokeStyle = '#b5c055'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(W / 2 - 1, 0); ctx.lineTo(W / 2 - 1, H); ctx.stroke();
    return toTex(canvas, { repeat: false });
  });
}
export function leafClusterTexture(hue = 110) {
  return cached(`leafCluster:${hue}`, () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const r = rng(hue);
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * S * 0.42; const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
      const l = 24 + (1 - d / (S * 0.42)) * 22 + r() * 10;
      ctx.fillStyle = `hsl(${hue + r() * 30 - 10},${50 + r() * 25}%,${l}%)`;
      ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.28);
      ctx.beginPath(); ctx.ellipse(0, 0, 9 + r() * 7, 4 + r() * 3, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,40,0,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
      ctx.restore();
    }
    return toTex(canvas, { repeat: false });
  });
}
export function grassTexture() {
  return cached('grass', () => {
    const W = 128, H = 128; const { canvas, ctx } = makeCanvas(W, H); const r = rng(5);
    for (let i = 0; i < 46; i++) {
      const x = 8 + r() * (W - 16), h = 50 + r() * 74, lean = (r() - 0.5) * 30, w = 3 + r() * 4;
      const g = ctx.createLinearGradient(0, H, 0, H - h);
      const hue = 85 + r() * 30; g.addColorStop(0, `hsl(${hue},55%,22%)`); g.addColorStop(1, `hsl(${hue - 10},70%,${48 + r() * 15}%)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w, H); ctx.quadraticCurveTo(x + lean * 0.3, H - h * 0.6, x + lean, H - h); ctx.quadraticCurveTo(x + lean * 0.3 + 1, H - h * 0.6, x + w, H); ctx.fill();
    }
    return toTex(canvas, { repeat: false });
  });
}

// ---------------- Water / foam ----------------
export function foamTexture() {
  return cached('foam', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const n = tileNoise(S, 8, 4, 51), n2 = tileNoise(S, 16, 3, 52);
    const img = ctx.createImageData(S, S); const d = img.data;
    for (let i = 0; i < S * S; i++) {
      const v = n[i] * 0.7 + n2[i] * 0.5; const cell = clamp((v - 0.52) * 5, 0, 1); const rim = clamp(1 - Math.abs(v - 0.55) * 14, 0, 1);
      const a = clamp(cell * 0.7 + rim * 0.9, 0, 1);
      d[i * 4] = 255; d[i * 4 + 1] = 255; d[i * 4 + 2] = 255; d[i * 4 + 3] = a * 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTex(canvas, { srgb: false });
  });
}
export function waterNormalTexture() {
  return cached('waterNormal', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const h = tileNoise(S, 8, 5, 61); const h2 = tileNoise(S, 16, 3, 62);
    const H = (x, y) => { x = (x + S) % S; y = (y + S) % S; const i = y * S + x; return h[i] + h2[i] * 0.4; };
    const img = ctx.createImageData(S, S); const d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 6, dy = (H(x, y + 1) - H(x, y - 1)) * 6;
      const l = Math.hypot(dx, dy, 1); const o = (y * S + x) * 4;
      d[o] = (-dx / l * 0.5 + 0.5) * 255; d[o + 1] = (-dy / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTex(canvas, { srgb: false });
  });
}
export function causticsTexture() {
  return cached('caustics', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const n = tileNoise(S, 6, 3, 71), n2 = tileNoise(S, 6, 3, 72);
    const img = ctx.createImageData(S, S); const d = img.data;
    for (let i = 0; i < S * S; i++) {
      const v = Math.abs(n[i] - n2[i]); const c = clamp(1 - v * 9, 0, 1); const cc = c * c * 255;
      d[i * 4] = cc; d[i * 4 + 1] = cc; d[i * 4 + 2] = cc; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTex(canvas, { srgb: false });
  });
}

// ---------------- Cloud puff ----------------
export function cloudTexture() {
  return cached('cloud', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const r = rng(81);
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.28, d = r() * S * 0.22; const x = S / 2 + Math.cos(a) * d * 1.3, y = S / 2 + Math.sin(a) * d * 0.7;
      const rad = S * (0.12 + r() * 0.14);
      const g = ctx.createRadialGradient(x, y - rad * 0.2, rad * 0.1, x, y, rad);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.6, 'rgba(250,250,255,0.55)'); g.addColorStop(1, 'rgba(240,244,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
    return toTex(canvas, { repeat: false, srgb: false });
  });
}

// ---------------- Particles ----------------
export function particleAtlas() {
  // 4x4 atlas of 64px sprites: 0 soft, 1 smoke, 2 star, 3 spark, 4 confetti, 5 coin, 6 drop, 7 ring, 8 leaf, 9 bubble, 10 heart, 11 sparkle, 12 splash, 13 dust, 14 note, 15 snow
  return cached('particles', () => {
    const C = 64, S = C * 4; const { canvas, ctx } = makeCanvas(S); const r = rng(91);
    const cell = (i, fn) => { ctx.save(); ctx.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2); fn(); ctx.restore(); };
    const soft = (rad, a = 1) => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rad, 0, 7); ctx.fill(); };
    cell(0, () => soft(30));
    cell(1, () => { for (let i = 0; i < 9; i++) { ctx.save(); ctx.translate((r() - 0.5) * 22, (r() - 0.5) * 22); soft(12 + r() * 10, 0.55); ctx.restore(); } });
    cell(2, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? 11 : 27; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); });
    cell(3, () => { soft(10); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(-28, -1.5, 56, 3); ctx.fillRect(-1.5, -28, 3, 56); });
    cell(4, () => { ctx.fillStyle = '#fff'; ctx.fillRect(-14, -9, 28, 18); });
    cell(5, () => { ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.fill(); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(-7, -7, 7, 0, 7); ctx.fill(); ctx.strokeStyle = '#c99a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.stroke(); });
    cell(6, () => { const g = ctx.createLinearGradient(0, -28, 0, 28); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.9)'); ctx.fillStyle = g; ctx.fillRect(-2, -28, 4, 56); });
    cell(7, () => { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.stroke(); });
    cell(8, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 26, 11, 0.5, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-22, -12); ctx.lineTo(22, 12); ctx.stroke(); });
    cell(9, () => { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-7, -8, 5, 0, 7); ctx.fill(); });
    cell(10, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, 22); ctx.bezierCurveTo(-30, 0, -18, -26, 0, -9); ctx.bezierCurveTo(18, -26, 30, 0, 0, 22); ctx.fill(); });
    cell(11, () => { soft(14); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(3, -3, 30, 0); ctx.quadraticCurveTo(3, 3, 0, 30); ctx.quadraticCurveTo(-3, 3, -30, 0); ctx.quadraticCurveTo(-3, -3, 0, -30); ctx.fill(); });
    cell(12, () => { for (let i = 0; i < 7; i++) { ctx.save(); ctx.rotate(-1.2 + i * 0.4); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(0, -14, 4, 14, 0, 0, 7); ctx.fill(); ctx.restore(); } soft(14, 0.6); });
    cell(13, () => { for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate((r() - 0.5) * 26, (r() - 0.5) * 26); soft(9 + r() * 8, 0.45); ctx.restore(); } });
    cell(14, () => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-6, 14, 10, 7, -0.4, 0, 7); ctx.fill(); ctx.fillRect(2, -22, 4, 36); ctx.beginPath(); ctx.moveTo(6, -22); ctx.quadraticCurveTo(22, -14, 16, 0); ctx.quadraticCurveTo(18, -12, 6, -12); ctx.fill(); });
    cell(15, () => { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 22); ctx.stroke(); ctx.restore(); } soft(8); });
    return toTex(canvas, { repeat: false, srgb: false });
  });
}

// ---------------- Fabric patterns for clothes ----------------
export function fabricTexture(kind, c1, c2) {
  return cached(`fabric:${kind}:${c1}:${c2}`, () => {
    const S = 128; const { canvas, ctx } = makeCanvas(S); const a = hex(c1), b = hex(c2);
    ctx.fillStyle = a; ctx.fillRect(0, 0, S, S);
    if (kind === 'stripes') { ctx.fillStyle = b; for (let y = 0; y < S; y += 32) ctx.fillRect(0, y, S, 14); }
    else if (kind === 'check') { ctx.fillStyle = b; ctx.globalAlpha = 0.55; for (let i = 0; i < S; i += 32) { ctx.fillRect(i, 0, 14, S); ctx.fillRect(0, i, S, 14); } ctx.globalAlpha = 1; }
    else if (kind === 'dots') { ctx.fillStyle = b; for (let y = 8; y < S; y += 24) for (let x = (y / 24 % 2) * 12 + 8; x < S; x += 24) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); } }
    // weave noise
    const n = tileNoise(S, 16, 2, 99);
    for (let i = 0; i < S * S; i += 1) { if (n[i] > 0.62) { ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(i % S, (i / S) | 0, 1, 1); } }
    return toTex(canvas);
  });
}

// ---------------- Buildings ----------------
export function plasterTexture(base = 0xf0e2c4, seed = 7) {
  return cached(`plaster:${base}:${seed}`, () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const n = tileNoise(S, 6, 5, seed); const c = new THREE.Color(base); const r = rng(seed);
    const img = ctx.createImageData(S, S); const d = img.data;
    for (let i = 0; i < S * S; i++) { const k = 0.86 + n[i] * 0.2; d[i * 4] = clamp(c.r * k * 255, 0, 255); d[i * 4 + 1] = clamp(c.g * k * 255, 0, 255); d[i * 4 + 2] = clamp(c.b * k * 255, 0, 255); d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    // exposed bricks where plaster fell off
    for (let k = 0; k < 4; k++) {
      const x = r() * S, y = r() * S, w = 30 + r() * 40, h = 20 + r() * 26;
      ctx.save(); ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, 7); ctx.clip();
      for (let yy = y - h; yy < y + h; yy += 9) for (let xx = x - w + ((yy / 9) % 2) * 9; xx < x + w; xx += 18) { ctx.fillStyle = `hsl(${12 + r() * 10},${45 + r() * 15}%,${40 + r() * 10}%)`; ctx.fillRect(xx, yy, 16, 7); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, 7); ctx.stroke();
    }
    // grime at bottom
    const g = ctx.createLinearGradient(0, S * 0.75, 0, S); g.addColorStop(0, 'rgba(60,50,30,0)'); g.addColorStop(1, 'rgba(60,50,30,0.25)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return toTex(canvas);
  });
}
export function roofTilesTexture(base = 0xc4532d) {
  return cached(`roof:${base}`, () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const c = new THREE.Color(base); const r = rng(base & 0xffff);
    ctx.fillStyle = rgbStr(c, 0.6); ctx.fillRect(0, 0, S, S);
    const rows = 8, cols = 8, tw = S / cols, th = S / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
      const ox = x * tw + (y % 2) * tw / 2; const oy = y * th; const k = 0.8 + r() * 0.35;
      const g = ctx.createLinearGradient(ox, oy, ox + tw, oy);
      g.addColorStop(0, rgbStr(c, k * 0.75)); g.addColorStop(0.5, rgbStr(c, k * 1.1)); g.addColorStop(1, rgbStr(c, k * 0.7));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox + 1, oy); ctx.lineTo(ox + tw - 1, oy); ctx.lineTo(ox + tw - 1, oy + th * 0.8); ctx.quadraticCurveTo(ox + tw / 2, oy + th * 1.15, ox + 1, oy + th * 0.8); ctx.fill();
      if (r() < 0.12) { ctx.fillStyle = 'rgba(80,120,40,0.45)'; ctx.beginPath(); ctx.arc(ox + tw / 2, oy + th * 0.7, 6, 0, 7); ctx.fill(); }
    }
    return toTex(canvas);
  });
}
export function stoneBlocksTexture(base = 0x9a948a, seed = 3) {
  return cached(`stone:${base}:${seed}`, () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const c = new THREE.Color(base); const r = rng(seed);
    ctx.fillStyle = rgbStr(c, 0.45); ctx.fillRect(0, 0, S, S);
    const rows = 6; const h = S / rows;
    for (let y = 0; y < rows; y++) {
      let x = -(y % 2) * 22;
      while (x < S) {
        const w = 30 + r() * 36; const k = 0.78 + r() * 0.4;
        const g = ctx.createLinearGradient(0, y * h, 0, y * h + h);
        g.addColorStop(0, rgbStr(c, k * 1.12)); g.addColorStop(1, rgbStr(c, k * 0.85));
        ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 2, y * h + 2, w - 4, h - 4, 5); ctx.fill();
        if (r() < 0.25) { ctx.fillStyle = 'rgba(70,120,50,0.35)'; ctx.beginPath(); ctx.arc(x + r() * w, y * h + h - 4, 5 + r() * 6, 0, 7); ctx.fill(); }
        x += w;
      }
    }
    return toTex(canvas);
  });
}
// Round cobbled square (rings of stones in mortar; the stones thin out at the rim). Alpha = 0 outside the stones: use with alphaTest.
export function cobbleDisc(radius = 12, seed = 9) {
  return cached(`cobbleDisc:${radius}:${seed}`, () => {
    const S = 1024; const { canvas, ctx } = makeCanvas(S); const r = rng(seed); const px = S / 2 / radius;
    const tones = [0xe6d6b4, 0xdccaa4, 0xeadcc0, 0xd6cab4, 0xe2cca2, 0xd8d0c0];
    for (let R = 2.6; R < radius - 0.2; R += 0.29) {
      const n = Math.floor((Math.PI * 2 * R) / 0.36); const a0 = r() * 6.28; const drop = Math.max(0, (R - (radius - 3.2)) / 3.2);
      for (let i = 0; i < n; i++) {
        if (r() < drop * drop * 0.95 + 0.015) continue;
        const a = a0 + ((i + (r() - 0.5) * 0.15) / n) * Math.PI * 2; const rr = R + (r() - 0.5) * 0.06;
        const w = ((Math.PI * 2 * R) / n - 0.05) * px, h = (0.24 + r() * 0.03) * px;
        ctx.save(); ctx.translate(S / 2 + Math.cos(a) * rr * px, S / 2 + Math.sin(a) * rr * px); ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = rgbStr(0xb4a07c, 0.95 + r() * 0.1); ctx.beginPath(); ctx.roundRect(-w / 2 - 1.8, -h / 2 - 1.8, w + 3.6, h + 3.6, 5); ctx.fill();
        const t = tones[(r() * tones.length) | 0]; const k = 0.93 + r() * 0.12;
        ctx.fillStyle = rgbStr(t, k * 0.9); ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4); ctx.fill();
        ctx.fillStyle = rgbStr(t, k); ctx.beginPath(); ctx.roundRect(-w / 2 + 1, -h / 2 + 1, w - 3, h - 3.5, 4); ctx.fill();
        if (r() < 0.06) { ctx.fillStyle = 'rgba(90,140,60,0.45)'; ctx.beginPath(); ctx.arc((r() - 0.5) * w, h / 2, 2 + r() * 3, 0, 7); ctx.fill(); }
        ctx.restore();
      }
    }
    return toTex(canvas, { repeat: false });
  });
}
// Wooden sign with Persian text
export function signTexture(text, { bg = 0x6b4226, fg = '#ffe9b0', w = 512, h = 160, icon = '' } = {}) {
  const key = `sign:${text}:${bg}:${fg}:${icon}`;
  return cached(key, () => {
    const { canvas, ctx } = makeCanvas(w, h); const wood = new THREE.Color(bg);
    ctx.fillStyle = rgbStr(wood, 1); ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; ctx.fillRect(0, y, w, 2); }
    ctx.strokeStyle = rgbStr(wood, 0.5); ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.strokeStyle = '#d4a94a'; ctx.lineWidth = 3; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
    ctx.font = `900 ${Math.round(h * 0.42)}px Vazirmatn, sans-serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowOffsetY = 3; ctx.shadowBlur = 4;
    ctx.fillText((icon ? icon + ' ' : '') + text, w / 2, h / 2 + 4);
    return toTex(canvas, { repeat: false });
  });
}
export function windowTexture() {
  return cached('window', () => {
    const { canvas, ctx } = makeCanvas(64, 64);
    ctx.fillStyle = '#3b2a1a'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(6, 6, 24, 24); ctx.fillRect(34, 6, 24, 24); ctx.fillRect(6, 34, 24, 24); ctx.fillRect(34, 34, 24, 24);
    return toTex(canvas, { repeat: false });
  });
}
// Parchment texture for in-world notes / map
export function parchmentCanvas(w, h, seed = 5) {
  const { canvas, ctx } = makeCanvas(w, h); const r = rng(seed);
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7);
  g.addColorStop(0, '#f4e4bc'); g.addColorStop(0.7, '#e6cf9a'); g.addColorStop(1, '#b88f52');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 600; i++) { ctx.fillStyle = `rgba(120,80,30,${r() * 0.07})`; ctx.beginPath(); ctx.arc(r() * w, r() * h, r() * 10, 0, 7); ctx.fill(); }
  for (let i = 0; i < 18; i++) { ctx.strokeStyle = `rgba(110,70,30,${0.05 + r() * 0.06})`; ctx.lineWidth = 1; ctx.beginPath(); const y = r() * h; ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 40, w * 0.6, y + (r() - 0.5) * 40, w, y + (r() - 0.5) * 30); ctx.stroke(); }
  return { canvas, ctx };
}
export function lavaTexture() {
  return cached('lava', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); const n = tileNoise(S, 6, 4, 111); const img = ctx.createImageData(S, S); const d = img.data;
    for (let i = 0; i < S * S; i++) { const v = n[i]; const hot = clamp((v - 0.42) * 4, 0, 1); d[i * 4] = 80 + hot * 175; d[i * 4 + 1] = 20 + hot * hot * 170; d[i * 4 + 2] = 10 + hot * hot * hot * 60; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0); return toTex(canvas);
  });
}
export function snowTexture() {
  return cached('snow', () => {
    const S = 128; const { canvas, ctx } = makeCanvas(S); const n = tileNoise(S, 8, 3, 121); const img = ctx.createImageData(S, S); const d = img.data; const r = rng(4);
    for (let i = 0; i < S * S; i++) { let v = 0.9 + n[i] * 0.1; if (r() < 0.01) v = 1.2; d[i * 4] = clamp(v * 235, 0, 255); d[i * 4 + 1] = clamp(v * 244, 0, 255); d[i * 4 + 2] = 255; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0); return toTex(canvas);
  });
}

// ---------------- Sky cloud noise ----------------
// Tileable fbm in two channels (r: broad billows, g: finer detail), contrast-stretched to 0..1, mipmapped so shaders can
// blur it with a lod bias (the sky's cloud deck, its reflection in the environment map and on the sea).
export function skyNoiseTexture() {
  return cached('skyNoise', () => {
    const S = 256; const a = tileNoise(S, 4, 5, 201), b = tileNoise(S, 8, 4, 202);
    const stretch = (n) => { let lo = 1, hi = 0; for (let i = 0; i < n.length; i++) { if (n[i] < lo) lo = n[i]; if (n[i] > hi) hi = n[i]; } const k = 1 / Math.max(1e-3, hi - lo); for (let i = 0; i < n.length; i++) n[i] = (n[i] - lo) * k; };
    stretch(a); stretch(b);
    const d = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = (1 - Math.abs(a[i] * 2 - 1)) * 255; d[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.needsUpdate = true; return t;
  });
}
