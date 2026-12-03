// Procedural canvas textures (no external assets)
import * as THREE from 'three';
import { mulberry32, noise2, fbm } from './noise.js';

const cache = new Map();
export const FONT = "'Vazirmatn', Tahoma, 'Segoe UI', sans-serif";

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = true, aniso = 8, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  t.generateMipmaps = mips;
  t.needsUpdate = true;
  return t;
}
function memo(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// tileable value noise via periodic simplex sampling on a torus
function tileNoise(ctx, w, h, scale, oct, fnColor) {
  const img = ctx.createImageData(w, h); const d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (x / w) * Math.PI * 2, b = (y / h) * Math.PI * 2;
    // 4D torus approximated by sum of two 2D samples (cheap, tile seamless)
    const nx = Math.cos(a) * scale, ny = Math.sin(a) * scale, nz = Math.cos(b) * scale, nw = Math.sin(b) * scale;
    let v = 0, amp = 1, tot = 0, f = 1;
    for (let o = 0; o < oct; o++) { v += amp * (noise2(nx * f + nz * f * 0.7 + o * 13, ny * f + nw * f * 0.7 - o * 7) * 0.5 + noise2(nz * f - o * 3, nw * f + nx * 0.3 * f + o * 5) * 0.5); tot += amp; amp *= 0.5; f *= 2; }
    v = v / tot * 0.5 + 0.5;
    const [r, g, bb, al] = fnColor(v, x, y);
    const i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = bb; d[i + 3] = al === undefined ? 255 : al;
  }
  ctx.putImageData(img, 0, 0);
}

export function noiseTex() {
  return memo('noise', () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    tileNoise(ctx, 256, 256, 1.6, 5, (v) => { const g = Math.max(0, Math.min(255, v * 255)); return [g, g, g]; });
    return tex(c, { srgb: false });
  });
}

export function asphaltTex() {
  return memo('asphalt', () => {
    const W = 512, H = 512; const c = canvas(W, H); const ctx = c.getContext('2d');
    tileNoise(ctx, W, H, 3, 4, (v, x, y) => { const g = 52 + v * 34 + (Math.random() - 0.5) * 14; return [g, g, g + 2]; });
    // cracks / patches
    const r = mulberry32(9);
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < 14; i++) { ctx.fillStyle = r() < 0.5 ? '#2a2a2c' : '#4b4b4e'; ctx.beginPath(); ctx.ellipse(r() * W, r() * H, 10 + r() * 40, 6 + r() * 20, r() * 3, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    // markings: u across road (14 m), v along (12 m). px per m: 512/14 across, 512/12 along
    const um = W / 14, vm = H / 12;
    const line = (u, col, dashed, wid = 0.15) => {
      ctx.fillStyle = col;
      const x = (u + 7) * um - wid * um / 2;
      if (!dashed) ctx.fillRect(x, 0, wid * um, H);
      else { ctx.fillRect(x, 0, wid * um, 3 * vm); ctx.fillRect(x, 6 * vm, wid * um, 3 * vm); }
    };
    line(-0.12, '#e8c13a', false); line(0.12, '#e8c13a', false);
    line(-3.5, '#ececec', true); line(3.5, '#ececec', true);
    line(-6.6, '#e6e6e6', false, 0.18); line(6.6, '#e6e6e6', false, 0.18);
    // worn look
    ctx.globalAlpha = 0.18; ctx.fillStyle = '#555';
    for (let i = 0; i < 1800; i++) ctx.fillRect(r() * W, r() * H, 2, 2);
    ctx.globalAlpha = 1;
    return tex(c);
  });
}

export function plainAsphaltTex() {
  return memo('asphalt2', () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    tileNoise(ctx, 256, 256, 3, 4, (v) => { const g = 54 + v * 30 + (Math.random() - 0.5) * 12; return [g, g, g + 2]; });
    return tex(c);
  });
}

export function sidewalkTex() {
  return memo('walk', () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    tileNoise(ctx, 256, 256, 4, 3, (v) => { const g = 168 + v * 40 + (Math.random() - 0.5) * 10; return [g, g - 2, g - 6]; });
    ctx.strokeStyle = 'rgba(70,65,60,0.55)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 128); ctx.lineTo(256, i * 128); ctx.stroke(); }
    return tex(c); // 2 m tile
  });
}

export function tileFloorTex(c1 = '#e9e4da', c2 = '#cfc6b8') {
  return memo('floor' + c1 + c2, () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { ctx.fillStyle = (x + y) % 2 ? c1 : c2; ctx.fillRect(x * 64, y * 64, 64, 64); }
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(256, i * 64); ctx.stroke(); }
    return tex(c);
  });
}

export function woodTex() {
  return memo('wood', () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    const r = mulberry32(4);
    for (let p = 0; p < 8; p++) {
      const base = 120 + r() * 40;
      for (let x = 0; x < 256; x++) for (let y = p * 32; y < p * 32 + 32; y++) {
        const v = base + 25 * Math.sin(x * 0.05 + Math.sin(y * 0.3 + p) * 2 + p * 9) + (r() - 0.5) * 10;
        ctx.fillStyle = `rgb(${v | 0},${(v * 0.72) | 0},${(v * 0.45) | 0})`; ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = 'rgba(40,25,10,0.6)'; ctx.fillRect(0, p * 32, 256, 2);
    }
    return tex(c);
  });
}

export function barkTex() {
  return memo('bark', () => {
    const c = canvas(128, 256); const ctx = c.getContext('2d');
    tileNoise(ctx, 128, 256, 2.5, 4, (v, x, y) => {
      const s = Math.sin(x * 0.35 + noise2(x * 0.05, y * 0.02) * 4) * 0.5 + 0.5;
      const g = 70 + v * 60 * (0.6 + 0.4 * s);
      return [g, g * 0.78, g * 0.6];
    });
    return tex(c);
  });
}

// mip chain whose alpha is rescaled so alpha-tested foliage keeps the same coverage far away (no "thinning" into dots)
function coverageMips(c, cut = 0.45) {
  const cov = (d, k) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > cut * 255) n++; return n / (d.length / 4); };
  const base = cov(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, 1);
  const mips = [c]; let prev = c;
  while (prev.width > 1) {
    const w = Math.max(1, prev.width >> 1), h = Math.max(1, prev.height >> 1); const m = canvas(w, h); const x = m.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(prev, 0, 0, w, h);
    const img = x.getImageData(0, 0, w, h); const d = img.data;
    let lo = 1, hi = 6; for (let it = 0; it < 12; it++) { const mid = (lo + hi) / 2; if (cov(d, mid) < base) lo = mid; else hi = mid; }
    const k = (lo + hi) / 2; for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, d[i] * k);
    x.putImageData(img, 0, 0); mips.push(m); prev = m;
  }
  return mips;
}
export function leafTex(kind = 0) {
  return memo('leaf' + kind, () => {
    const S = 256; const c = canvas(S, S); const ctx = c.getContext('2d');
    const r = mulberry32(31 + kind);
    ctx.clearRect(0, 0, S, S);
    if (kind === 1 || kind === 2) {
      const snowy = kind === 2;
      // conifer spray: twigs with dense needles on both sides
      const twig = (x0, y0, ang, len, lw) => {
        const ex = x0 + Math.sin(ang) * len, ey = y0 - Math.cos(ang) * len;
        ctx.strokeStyle = 'rgb(90,70,45)'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ex, ey); ctx.stroke();
        for (let t = 0.04; t < 1; t += 0.022) {
          const px = x0 + (ex - x0) * t, py = y0 + (ey - y0) * t; const nl = (1 - t * 0.55) * (30 + r() * 10);
          for (const sd of [-1, 1]) {
            const na = ang + sd * (0.9 + r() * 0.35) - 0.25 * sd * t; const sh = 0.72 + r() * 0.42;
            if (snowy && r() < 0.62) { const w = 205 + r() * 50; ctx.strokeStyle = `rgb(${w | 0},${(w + 4) | 0},${Math.min(255, w + 12) | 0})`; }
            else ctx.strokeStyle = `rgb(${(120 * sh) | 0},${(185 * sh) | 0},${(105 * sh) | 0})`;
            ctx.lineWidth = snowy ? 3.8 : 3.2;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.sin(na) * nl, py - Math.cos(na) * nl); ctx.stroke();
          }
        }
      };
      ctx.lineCap = 'round';
      twig(S / 2, S * 0.98, 0, S * 0.9, 4);
      for (let k = 0; k < 6; k++) { const sd = k % 2 ? 1 : -1; twig(S / 2, S * (0.85 - k * 0.12), sd * (0.75 + r() * 0.3), S * (0.36 - k * 0.03), 2.5); }
    } else {
      const n = 60;
      for (let i = 0; i < n; i++) {
        const x = S * 0.5 + (r() - 0.5) * S * 0.82, y = S * 0.5 + (r() - 0.5) * S * 0.82;
        if (Math.hypot(x - S / 2, y - S / 2) > S * 0.46) continue;
        const a = r() * Math.PI * 2, L = 28 + r() * 16, Wd = L * 0.47;
        const sh = 0.75 + r() * 0.35;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        const gr = ctx.createLinearGradient(-L / 2, 0, L / 2, 0);
        gr.addColorStop(0, `rgb(${(150 * sh) | 0},${(200 * sh) | 0},${(110 * sh) | 0})`);
        gr.addColorStop(1, `rgb(${(205 * sh) | 0},${(235 * sh) | 0},${(160 * sh) | 0})`);
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.moveTo(-L / 2, 0); ctx.quadraticCurveTo(0, -Wd, L / 2, 0); ctx.quadraticCurveTo(0, Wd, -L / 2, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(80,110,50,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-L / 2, 0); ctx.lineTo(L / 2, 0); ctx.stroke();
        ctx.restore();
      }
    }
    const t = tex(c, { repeat: false, mips: false });
    t.mipmaps = coverageMips(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    return t;
  });
}

export function sandTex() {
  return memo('sand', () => {
    const c = canvas(256, 256); const ctx = c.getContext('2d');
    tileNoise(ctx, 256, 256, 5, 4, (v) => { const g = 200 + v * 40 + (Math.random() - 0.5) * 26; return [g, g * 0.86, g * 0.62]; });
    return tex(c);
  });
}

export function tireTex() {
  return memo('tire', () => {
    const c = canvas(64, 256); const ctx = c.getContext('2d');
    ctx.fillStyle = '#1b1b1d'; ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = '#0d0d0e';
    for (let i = 0; i < 32; i++) { ctx.save(); ctx.translate(32, i * 8 + 4); ctx.rotate(0.5); ctx.fillRect(-26, -1.5, 18, 3); ctx.rotate(-1); ctx.fillRect(8, -1.5, 18, 3); ctx.restore(); }
    ctx.fillRect(30, 0, 4, 256);
    return tex(c);
  });
}

// Facade textures: 8 bays x 8 floors per tile. returns {map, emissive, orm}
export function facadeTex(style) {
  return memo('facade' + style, () => {
    const S = 512, bays = 8, floors = 8, bw = S / bays, fh = S / floors;
    const cm = canvas(S, S), ce = canvas(S, S), co = canvas(S, S);
    const m = cm.getContext('2d'), e = ce.getContext('2d'), o = co.getContext('2d');
    const r = mulberry32(100 + style);
    e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
    // ORM: G roughness, B metalness
    o.fillStyle = 'rgb(0,220,0)'; o.fillRect(0, 0, S, S);
    const wallCols = ['#d9d4cc', '#c9b9a0', '#b5bcc4', '#e3ddd2', '#a89f94'];
    if (style === 0) { // glass curtain tower
      m.fillStyle = '#5d6f80'; m.fillRect(0, 0, S, S);
      for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
        const x = b * bw, y = f * fh;
        const g = m.createLinearGradient(x, y, x + bw, y + fh);
        const t = r() * 0.25;
        g.addColorStop(0, `rgb(${(70 + t * 80) | 0},${(100 + t * 80) | 0},${(125 + t * 70) | 0})`);
        g.addColorStop(1, `rgb(${(40 + t * 60) | 0},${(60 + t * 60) | 0},${(82 + t * 60) | 0})`);
        m.fillStyle = g; m.fillRect(x + 2, y + 2, bw - 4, fh - 4);
        o.fillStyle = 'rgb(0,30,200)'; o.fillRect(x + 2, y + 2, bw - 4, fh - 4);
        if (r() < 0.42) { const l = 150 + r() * 105; e.fillStyle = `rgb(${l | 0},${(l * 0.9) | 0},${(l * 0.7) | 0})`; e.fillRect(x + 3, y + 3, bw - 6, fh - 6); }
      }
      m.fillStyle = '#9aa6b1';
      for (let f = 0; f <= floors; f++) m.fillRect(0, f * fh - 2, S, 5);
      for (let b = 0; b <= bays; b++) m.fillRect(b * bw - 1, 0, 3, S);
    } else {
      const wall = wallCols[style % wallCols.length];
      m.fillStyle = wall; m.fillRect(0, 0, S, S);
      // subtle plaster noise
      for (let i = 0; i < 4000; i++) { m.fillStyle = `rgba(0,0,0,${r() * 0.05})`; m.fillRect(r() * S, r() * S, 2, 2); }
      for (let f = 0; f < floors; f++) {
        m.fillStyle = 'rgba(0,0,0,0.12)'; m.fillRect(0, f * fh + fh - 4, S, 4); // floor line
        for (let b = 0; b < bays; b++) {
          const x = b * bw, y = f * fh;
          const ww = style === 2 ? bw * 0.7 : bw * 0.5, wh = style === 2 ? fh * 0.55 : fh * 0.5;
          const wx = x + (bw - ww) / 2, wy = y + fh * 0.22;
          // frame + sill
          m.fillStyle = style === 3 ? '#f4f1ea' : '#6b6258'; m.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
          m.fillStyle = '#8b8378'; m.fillRect(wx - 6, wy + wh + 2, ww + 12, 5);
          const g = m.createLinearGradient(wx, wy, wx + ww, wy + wh);
          g.addColorStop(0, '#8fb0c8'); g.addColorStop(1, '#3b5468');
          m.fillStyle = g; m.fillRect(wx, wy, ww, wh);
          m.fillStyle = 'rgba(255,255,255,0.5)'; m.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          // curtains
          if (r() < 0.4) { m.fillStyle = ['#d9c7a3', '#c98f8f', '#9fb59a', '#e8e0d0'][Math.floor(r() * 4)]; m.fillRect(wx, wy, ww * 0.22, wh); m.fillRect(wx + ww * 0.78, wy, ww * 0.22, wh); }
          o.fillStyle = 'rgb(0,40,160)'; o.fillRect(wx, wy, ww, wh);
          if (r() < 0.38) { const l = 160 + r() * 95; e.fillStyle = `rgb(${l | 0},${(l * 0.82) | 0},${(l * 0.55) | 0})`; e.fillRect(wx + 1, wy + 1, ww - 2, wh - 2); }
          if (style === 4 && r() < 0.3) { m.fillStyle = '#555'; m.fillRect(wx - 6, wy + wh + 6, ww + 12, 3); for (let k = 0; k < 6; k++) m.fillRect(wx - 4 + k * (ww + 8) / 5, wy + wh * 0.6, 2, wh * 0.4 + 6); }
        }
      }
    }
    return { map: tex(cm), emissive: tex(ce), orm: tex(co, { srgb: false }) };
  });
}

export function shopfrontTex() {
  return memo('shop', () => {
    const S = 512, H = 256; const c = canvas(S, H); const ctx = c.getContext('2d');
    const ce = canvas(S, H); const e = ce.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, S, H);
    const r = mulberry32(7);
    ctx.fillStyle = '#3a3a3e'; ctx.fillRect(0, 0, S, H);
    for (let b = 0; b < 4; b++) {
      const x = b * 128;
      const g = ctx.createLinearGradient(x, 40, x + 128, H);
      g.addColorStop(0, '#9cc0d6'); g.addColorStop(1, '#2d4352');
      ctx.fillStyle = g; ctx.fillRect(x + 6, 60, 116, H - 66);
      ctx.fillStyle = ['#c0392b', '#2471a3', '#229954', '#d68910'][b]; ctx.fillRect(x + 2, 6, 124, 46);
      e.fillStyle = ['#ff8a70', '#7fc4ff', '#8dffa8', '#ffd27a'][b]; e.fillRect(x + 2, 6, 124, 46);
      e.fillStyle = 'rgba(255,220,170,0.55)'; e.fillRect(x + 8, 62, 112, H - 70);
      // goods silhouettes
      for (let k = 0; k < 6; k++) { ctx.fillStyle = `hsl(${r() * 360},50%,55%)`; ctx.fillRect(x + 12 + k * 18, H - 40 - r() * 40, 12, 40 + r() * 30); }
    }
    return { map: tex(c), emissive: tex(ce) };
  });
}

export function signTex(text, bg = '#1b4f72', fg = '#fff', w = 512, h = 128, glow = false) {
  return memo('sign' + text + bg + fg + w + h, () => {
    const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = fg; ctx.font = `bold ${Math.floor(h * 0.5)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    if (glow) { ctx.shadowColor = fg; ctx.shadowBlur = 18; }
    ctx.fillText(text, w / 2, h / 2 + 4);
    return tex(c, { repeat: false });
  });
}

export function plateTex(num) {
  return memo('plate' + num, () => {
    const c = canvas(256, 64); const ctx = c.getContext('2d');
    ctx.fillStyle = '#f4f4f0'; ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#1d4fa8'; ctx.fillRect(0, 0, 30, 64);
    ctx.fillStyle = '#fff'; ctx.font = `bold 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('I.R.', 15, 50);
    ctx.fillStyle = '#ffd400'; ctx.fillRect(6, 8, 18, 10); ctx.fillStyle = '#239f40'; ctx.fillRect(6, 8, 18, 3); ctx.fillStyle = '#da0000'; ctx.fillRect(6, 15, 18, 3);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, 253, 61);
    ctx.fillStyle = '#111'; ctx.font = `bold 34px ${FONT}`; ctx.textBaseline = 'middle'; ctx.fillText(num, 140, 34);
    ctx.fillRect(212, 0, 2, 64);
    return tex(c, { repeat: false });
  });
}

// dashboard gauge face (speed or rpm)
export function gaugeTex(kind) {
  return memo('gauge' + kind, () => {
    const S = 256; const c = canvas(S, S); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#1d2230'); g.addColorStop(1, '#0a0c12');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8a95a8'; ctx.lineWidth = 4; ctx.stroke();
    const max = kind === 'rpm' ? 8 : 240, steps = kind === 'rpm' ? 8 : 12;
    ctx.translate(S / 2, S / 2);
    for (let i = 0; i <= steps * 5; i++) {
      const a = -Math.PI * 1.25 + (i / (steps * 5)) * Math.PI * 1.5;
      const major = i % 5 === 0; const r1 = S / 2 - 12, r0 = r1 - (major ? 18 : 9);
      ctx.strokeStyle = kind === 'rpm' && i / 5 >= 6.5 ? '#ff4040' : '#e8eef8'; ctx.lineWidth = major ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
      if (major) { ctx.fillStyle = '#e8eef8'; ctx.font = `bold 20px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(Math.round(i / 5 * max / steps)), Math.cos(a) * (r0 - 18), Math.sin(a) * (r0 - 18)); }
    }
    ctx.fillStyle = '#7fd3ff'; ctx.font = `14px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(kind === 'rpm' ? 'x1000 rpm' : 'km/h', 0, 50);
    return tex(c, { repeat: false });
  });
}

export function patternTex(kind) {
  return memo('pat' + kind, () => {
    const S = 256; const c = canvas(S, S); const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
    const r = mulberry32(55);
    if (kind === 'stripes' || kind === 'zebra') {
      ctx.fillStyle = kind === 'zebra' ? '#111' : '#1a1209';
      const n = kind === 'zebra' ? 14 : 11;
      for (let i = 0; i < n; i++) {
        const x = (i / n) * S;
        ctx.beginPath(); ctx.moveTo(x, 0);
        for (let y = 0; y <= S; y += 16) ctx.lineTo(x + Math.sin(y * 0.05 + i) * 8 + (kind === 'zebra' ? 7 : 4 + r() * 5), y);
        for (let y = S; y >= 0; y -= 16) ctx.lineTo(x + Math.sin(y * 0.05 + i) * 8 - 2, y);
        ctx.fill();
      }
    } else if (kind === 'spots') {
      ctx.fillStyle = '#f2d39a'; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#8a4b1c';
      for (let i = 0; i < 40; i++) { ctx.beginPath(); const x = r() * S, y = r() * S; ctx.moveTo(x, y); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; ctx.lineTo(x + Math.cos(a) * (10 + r() * 8), y + Math.sin(a) * (10 + r() * 8)); } ctx.fill(); }
    } else if (kind === 'cow') {
      ctx.fillStyle = '#151515';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(r() * S, r() * S, 20 + r() * 30, 14 + r() * 24, r() * 3, 0, 7); ctx.fill(); }
    } else if (kind === 'fur') {
      for (let i = 0; i < 6000; i++) { const v = 200 + r() * 55; ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; ctx.fillRect(r() * S, r() * S, 1, 3 + r() * 3); }
    }
    return tex(c);
  });
}

export function radialGlowTex() {
  return memo('glow', () => {
    const S = 128; const c = canvas(S, S); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return tex(c, { repeat: false });
  });
}

export function softDotTex() {
  return memo('dot', () => {
    const S = 64; const c = canvas(S, S); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return tex(c, { repeat: false, srgb: false });
  });
}

export function smokeTex() {
  return memo('smoke', () => {
    const S = 128; const c = canvas(S, S); const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S); const d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2); const r = Math.sqrt(dx * dx + dy * dy);
      const n = fbm(x * 0.05, y * 0.05, 4) * 0.5 + 0.5;
      const a = Math.max(0, 1 - r) ** 1.5 * (0.5 + n * 0.8);
      const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.min(255, a * 255);
    }
    ctx.putImageData(img, 0, 0);
    return tex(c, { repeat: false, srgb: false });
  });
}

export function fabricTex() {
  return memo('fabric', () => {
    const S = 128; const c = canvas(S, S); const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 2) { ctx.fillStyle = `rgba(0,0,0,${0.04 + (y % 4 ? 0.03 : 0)})`; ctx.fillRect(0, y, S, 1); }
    for (let x = 0; x < S; x += 2) { ctx.fillStyle = 'rgba(0,0,0,0.04)'; ctx.fillRect(x, 0, 1, S); }
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
    ctx.strokeRect(8, 8, S - 16, S - 16);
    return tex(c);
  });
}

export function makeCanvasTexture(w, h) { const c = canvas(w, h); const t = tex(c, { repeat: false }); return { canvas: c, ctx: c.getContext('2d'), tex: t }; }
