// Procedural textures and shared materials (no external assets)
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { mulberry, vnoise2, fbm2 } from '../core/util.js';

export function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  if (o.nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; }
  t.anisotropy = Math.min(8, G.renderer?.capabilities.getMaxAnisotropy() || 1);
  if (o.shared) t.userData.shared = true;
  return t;
}
function speckle(x, w, h, n, a, b, alpha = 0.15) { const r = mulberry(n); for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${a},${a},${a},${alpha * r()})`; x.fillRect(r() * w, r() * h, b, b); } }

const cache = {};
export const TEX = {
  city() {
    return cache.city ||= canvasTex(1024, 1024, (x, w) => {
      const s = w / 100; // px per meter
      x.fillStyle = '#3b3d42'; x.fillRect(0, 0, w, w); speckle(x, w, w, 9000, 255, 2, 0.12); speckle(x, w, w, 6000, 0, 2, 0.2);
      // sidewalks ring 8..12 and lot 12..88
      x.fillStyle = '#9a9690'; x.fillRect(8 * s, 8 * s, 84 * s, 84 * s);
      x.strokeStyle = 'rgba(60,60,60,.5)'; x.lineWidth = 1; for (let i = 8; i <= 92; i += 2) { x.beginPath(); x.moveTo(i * s, 8 * s); x.lineTo(i * s, 12 * s); x.moveTo(i * s, 88 * s); x.lineTo(i * s, 92 * s); x.moveTo(8 * s, i * s); x.lineTo(12 * s, i * s); x.moveTo(88 * s, i * s); x.lineTo(92 * s, i * s); x.stroke(); }
      x.fillStyle = '#c9c4ba'; x.fillRect(8 * s, 8 * s, 84 * s, 0.4 * s); x.fillRect(8 * s, 91.6 * s, 84 * s, 0.4 * s); x.fillRect(8 * s, 8 * s, 0.4 * s, 84 * s); x.fillRect(91.6 * s, 8 * s, 0.4 * s, 84 * s);
      x.fillStyle = '#b7b2a8'; x.fillRect(12 * s, 12 * s, 76 * s, 76 * s); speckle(x, w, w, 3000, 90, 2, 0.08);
      // center (yellow) lines at tile edges, lane dashes at 4m
      x.fillStyle = '#e8c33a'; x.fillRect(0, 0, w, 0.25 * s); x.fillRect(0, w - 0.25 * s, w, 0.25 * s); x.fillRect(0, 0, 0.25 * s, w); x.fillRect(w - 0.25 * s, 0, 0.25 * s, w);
      x.fillStyle = '#eeeeee';
      for (let i = 14; i < 86; i += 6) { x.fillRect(i * s, 4 * s, 3 * s, 0.18 * s); x.fillRect(i * s, 96 * s, 3 * s, 0.18 * s); x.fillRect(4 * s, i * s, 0.18 * s, 3 * s); x.fillRect(96 * s, i * s, 0.18 * s, 3 * s); }
      // crosswalks
      for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) {
        const o = k ? 88 : 8; const a = (i * 2 - 8 + 0.4);
        x.fillRect((o + a + 4) * s, 12.5 * s, 1 * s, 3 * s); x.fillRect((o + a + 4) * s, 84.5 * s, 1 * s, 3 * s);
        x.fillRect(12.5 * s, (o + a + 4) * s, 3 * s, 1 * s); x.fillRect(84.5 * s, (o + a + 4) * s, 3 * s, 1 * s);
      }
      x.clearRect; // keep
    }, { repeat: [1, 1], shared: true });
  },
  detail() {
    return cache.detail ||= canvasTex(256, 256, (x, w) => {
      const img = x.createImageData(w, w);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const n = fbm2(i / 16, j / 16, 4, 3) * 0.5 + 0.5; const v = 190 + n * 65 * (0.6 + 0.4 * Math.random()); const k = (j * w + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.min(255, v); img.data[k + 3] = 255; }
      x.putImageData(img, 0, 0);
    }, { repeat: [1, 1], shared: true });
  },
  glow() {
    return cache.glow ||= canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }, { shared: true });
  },
  rune() {
    return cache.rune ||= canvasTex(512, 512, (x, w) => {
      x.translate(256, 256); x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 12;
      for (const [r, lw] of [[240, 6], [205, 3], [120, 4], [80, 2]]) { x.lineWidth = lw; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
      x.lineWidth = 3; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; x.beginPath(); x.moveTo(Math.cos(a) * 205, Math.sin(a) * 205); x.lineTo(Math.cos(a + 2.094) * 205, Math.sin(a + 2.094) * 205); x.stroke(); }
      x.font = 'bold 30px serif'; x.fillStyle = '#fff'; x.textAlign = 'center'; const glyphs = 'قابلمهجادوینورامنطق✦✧☾☼';
      for (let i = 0; i < 20; i++) { x.save(); x.rotate(i / 20 * Math.PI * 2); x.fillText(glyphs[i % glyphs.length], 0, -214); x.restore(); }
    }, { shared: true });
  },
  waterNormals() {
    return cache.wn ||= (() => {
      const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); const img = x.createImageData(N, N);
      const hgt = (i, j) => { let h = 0; for (let k = 1; k <= 4; k++) h += Math.sin((i * k * 2 + j * (5 - k)) * Math.PI * 2 / N + k) / k + vnoise2(i / 16 * k, j / 16 * k, 9) * 0.4 / k; return h; };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const dx = hgt((i + 1) % N, j) - hgt((i + N - 1) % N, j), dy = hgt(i, (j + 1) % N) - hgt(i, (j + N - 1) % N); const l = Math.hypot(dx, dy, 1); const k = (j * N + i) * 4; img.data[k] = (-dx / l * 0.5 + 0.5) * 255; img.data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[k + 3] = 255; }
      x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.userData.shared = true; return t;
    })();
  },
  plate() { return cache.plate ||= textTex(['قابلمه ۹۰۰۰'], { w: 256, h: 64, bg: '#f4f4f4', fg: '#111', font: 34, border: '#1a3a8a', shared: true }); },
};

export function textTex(lines, o = {}) {
  const w = o.w || 512, h = o.h || 256;
  return canvasTex(w, h, (x) => {
    if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, w, h); }
    if (o.grad) { const g = x.createLinearGradient(0, 0, w, h); o.grad.forEach((c, i) => g.addColorStop(i / (o.grad.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    if (o.border) { x.strokeStyle = o.border; x.lineWidth = Math.max(4, w / 64); x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, w - x.lineWidth, h - x.lineWidth); }
    x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const fs = o.font || Math.floor(h / (lines.length + 1) * 0.8);
    x.font = `bold ${fs}px Vazirmatn, Tahoma, 'Noto Sans Arabic', sans-serif`;
    if (o.glow) { x.shadowColor = o.glow; x.shadowBlur = fs * 0.4; }
    x.fillStyle = o.fg || '#fff';
    lines.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * fs * 1.25));
  }, { shared: o.shared });
}

const MC = {};
export function mat(name) {
  if (MC[name]) return MC[name];
  const S = THREE.MeshStandardMaterial, L = THREE.MeshLambertMaterial;
  const defs = {
    white: () => new S({ color: 0xffffff, roughness: 0.6 }),
    black: () => new S({ color: 0x111111, roughness: 0.5 }),
    dark: () => new S({ color: 0x2a2a30, roughness: 0.7 }),
    concrete: () => new S({ color: 0xb8b4ac, roughness: 0.9 }),
    asphalt: () => new S({ color: 0x3a3c40, roughness: 0.95 }),
    glass: () => new S({ color: 0x223344, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.75 }),
    tire: () => new S({ color: 0x151515, roughness: 0.9 }),
    chrome: () => new S({ color: 0xdddddd, roughness: 0.12, metalness: 1 }),
    gold: () => new S({ color: 0xffc23a, roughness: 0.22, metalness: 1 }),
    goldMatte: () => new S({ color: 0xd9a520, roughness: 0.4, metalness: 0.85 }),
    steel: () => new S({ color: 0xc7ccd4, roughness: 0.25, metalness: 0.95 }),
    headlight: () => new S({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.5 }),
    taillight: () => new S({ color: 0x660000, emissive: 0xff1010, emissiveIntensity: 0.8 }),
    lamp: () => new S({ color: 0xffffff, emissive: 0xffd890, emissiveIntensity: 0 }),
    wood: () => new S({ color: 0x8a5a2b, roughness: 0.85 }),
    leaf: () => new L({ color: 0x3f8f3a }),
    trunk: () => new L({ color: 0x6b4a2b }),
    neonPink: () => new S({ color: 0xff3ea5, emissive: 0xff3ea5, emissiveIntensity: 1.6 }),
    neonCyan: () => new S({ color: 0x35f0ff, emissive: 0x35f0ff, emissiveIntensity: 1.6 }),
    neonGold: () => new S({ color: 0xffd34a, emissive: 0xffb300, emissiveIntensity: 1.3 }),
    skin: () => new S({ color: 0xf1c27d, roughness: 0.7 }),
    eyeW: () => new S({ color: 0xffffff, roughness: 0.3 }),
    eyeB: () => new S({ color: 0x111111, roughness: 0.2 }),
    red: () => new S({ color: 0xd62828, roughness: 0.5 }),
    water: () => new S({ color: 0x2a7fd0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.8 }),
    cloud: () => new L({ color: 0xffffff }),
  };
  const m = (defs[name] || defs.white)(); m.userData.shared = true; MC[name] = m; return m;
}
export function stdMat(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1, transparent: !!o.t, opacity: o.o ?? 1, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat }); }
const GC = {};
export function geo(name, make) { if (!GC[name]) { GC[name] = make(); GC[name].userData.shared = true; } return GC[name]; }
export const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
export const BOXB = () => geo('boxb', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
export const SPH = () => geo('sph', () => new THREE.SphereGeometry(1, 16, 12));
export const CYL = () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 16));
