import { THREE, G, seeded } from './core.js';

// Procedural canvas textures: everything is generated at load time, no image files.
export const T = {};

function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function valueNoise(size, period, octaves, seed = 1, pers = 0.5) {
  const out = new Float32Array(size * size);
  const rnd = seeded(seed * 9973 + 17);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const p = period << o;
    const grid = new Float32Array(p * p);
    for (let i = 0; i < p * p; i++) grid[i] = rnd();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * p, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % p;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * p, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % p;
        const a = grid[y0 * p + x0], b = grid[y0 * p + x1], c = grid[y1 * p + x0], d = grid[y1 * p + x1];
        const top = a + (b - a) * sx, bot = c + (d - c) * sx;
        out[y * size + x] += amp * (top + (bot - top) * sy);
      }
    }
    total += amp; amp *= pers;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function normalFromHeight(H, size, str) {
  const c = cv(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
    const u = H[((y - 1 + size) % size) * size + x], dn = H[((y + 1) % size) * size + x];
    const nx = (l - r) * str, ny = (dn - u) * str, len = Math.hypot(nx, ny, 1);
    const i = (y * size + x) * 4;
    d[i] = (nx / len * 0.5 + 0.5) * 255; d[i + 1] = (ny / len * 0.5 + 0.5) * 255; d[i + 2] = (1 / len * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// fn(x, y, i, col) writes rgb into col and returns a height value
function paint(size, fn, nStr = 0) {
  const c = cv(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  const H = nStr ? new Float32Array(size * size) : null, col = [0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, h = fn(x, y, i, col);
    d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
    if (H) H[i] = h || 0;
  }
  ctx.putImageData(img, 0, 0);
  return { c, n: H ? normalFromHeight(H, size, nStr) : null };
}

export function tex(canvas, srgb = true, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = G.maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function makeTextures() {
  const S = 256;
  const N1 = valueNoise(S, 4, 5, 1, 0.55);
  const N2 = valueNoise(S, 16, 3, 2, 0.5);
  const N3 = valueNoise(S, 8, 4, 3, 0.6);
  const rnd = seeded(42);
  const R = new Float32Array(S * S); for (let i = 0; i < R.length; i++) R[i] = rnd();

  // four noises in one texture, for the shaders: broad patches, finer mottling, other patches, grain
  {
    const N4 = valueNoise(S, 5, 5, 11, 0.5), d = new Uint8Array(S * S * 4), span = (A) => { let a = 9, b = -9; for (const v of A) { if (v < a) a = v; if (v > b) b = v; } return (v) => Math.max(0, Math.min(255, ((v - a) / (b - a) * 1.24 - 0.12) * 255)); };
    const f1 = span(N1), f2 = span(N2), f4 = span(N4);
    for (let i = 0; i < S * S; i++) { d[i * 4] = f1(N1[i]); d[i * 4 + 1] = f2(N2[i]); d[i * 4 + 2] = f4(N4[i]); d[i * 4 + 3] = R[i] * 255; }
    T.noise = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); T.noise.wrapS = T.noise.wrapT = THREE.RepeatWrapping;
    T.noise.magFilter = THREE.LinearFilter; T.noise.minFilter = THREE.LinearMipmapLinearFilter; T.noise.generateMipmaps = true; T.noise.needsUpdate = true;
  }

  // the ground, twice as fine as the rest: it is what you look at most
  const Q = 512, A1 = valueNoise(Q, 4, 6, 21, 0.55), A2 = valueNoise(Q, 32, 3, 22, 0.5), A3 = valueNoise(Q, 8, 5, 23, 0.55);
  const QR = new Float32Array(Q * Q); for (let i = 0; i < QR.length; i++) QR[i] = rnd();
  // little stones: each pixel belongs to the nearest seed of a grid
  const stones = (cells, seed) => {
    const g = seeded(seed), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), pv = new Float32Array(cells * cells), out = new Float32Array(Q * Q), val = new Float32Array(Q * Q), cs = Q / cells;
    for (let i = 0; i < px.length; i++) { px[i] = g(); py[i] = g(); pv[i] = g(); }
    for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
      const cx = Math.floor(x / cs), cy = Math.floor(y / cs); let d1 = 9, d2 = 9, v = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells), dx = cx + i + px[k] - x / cs, dy = cy + j + py[k] - y / cs, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; v = pv[k]; } else if (d < d2) d2 = d; }
      const i = y * Q + x; out[i] = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 1.7); val[i] = v;
    }
    return [out, val];
  };
  const [ST, SV] = stones(104, 31);
  // wandering cracks drawn on a canvas that wraps round
  const cracks = (n, seed, w) => {
    const c = cv(Q), x = c.getContext('2d'), g = seeded(seed); x.fillStyle = '#000'; x.fillRect(0, 0, Q, Q); x.strokeStyle = '#fff'; x.lineCap = 'round';
    const walk = (px, py, a, len, lw) => { const P = [[px, py]]; for (let i = 0; i < len; i++) { a += (g() - 0.5) * 1.1; px += Math.cos(a) * 9; py += Math.sin(a) * 9; P.push([px, py]); if (len > 8 && g() < 0.09) walk(px, py, a + (g() < 0.5 ? 1 : -1), len * 0.4, lw * 0.6); } for (const ox of [-Q, 0, Q]) for (const oy of [-Q, 0, Q]) { x.lineWidth = lw; x.beginPath(); P.forEach(([u, v], i) => (i ? x.lineTo(u + ox, v + oy) : x.moveTo(u + ox, v + oy))); x.stroke(); } };
    for (let i = 0; i < n; i++) walk(g() * Q, g() * Q, g() * 6.28, 18 + g() * 26, w * (0.6 + g() * 0.6));
    const d = x.getImageData(0, 0, Q, Q).data, o = new Float32Array(Q * Q); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] / 255; return o;
  };
  // asphalt: dark binder, stones of many greys worn bare, a few fine cracks
  const CA = cracks(4, 51, 1.6);
  let r = paint(Q, (x, y, i, c) => {
    const e = ST[i], bare = Math.max(0, Math.min(1, (SV[i] * 0.9 + (A1[i] - 0.5) * 0.8 - 0.4) * 5)), st = bare * Math.min(1, e * 2.2), k = CA[i];
    let v = 48 + (A1[i] - 0.5) * 26 + (QR[i] - 0.5) * 12 + st * (8 + SV[i] * 24);
    v *= 1 - 0.72 * k;
    c[0] = cl(v + 1 + st * 4); c[1] = cl(v + 1); c[2] = cl(v + 3 - st * 3);
    return st * 0.55 * Math.min(1, e * 1.6) + QR[i] * 0.12 - k * 1.2;
  }, 1.9);
  T.asphalt = tex(r.c); T.asphaltN = tex(r.n, false);

  // concrete: brushed slabs with joints, pores, water stains and hairline cracks
  const CC = cracks(3, 77, 1.2);
  r = paint(Q, (x, y, i, c) => {
    const jx = Math.min(x % 256, 256 - (x % 256)), jy = Math.min(y % 256, 256 - (y % 256)), jd = Math.min(jx, jy), joint = jd < 2.2 ? 1 : 0, rim = Math.max(0, 1 - jd / 16);
    const slab = ((x >> 8) + (y >> 8)) % 2 ? 5 : -4, pore = A2[i] > 0.66 && QR[i] > 0.75 ? 1 : 0, stain = A3[i] > 0.58 ? (A3[i] - 0.58) * 130 : 0;
    let v = 158 + slab + (A1[i] - 0.5) * 62 + (A2[i] - 0.5) * 20 + (QR[i] - 0.5) * 15 - stain - rim * 13 * (0.4 + A2[i]) - pore * 26 - CC[i] * 52;
    if (joint) v = 74 + QR[i] * 18;
    c[0] = cl(v + 5 - stain * 0.1); c[1] = cl(v + 2); c[2] = cl(v - 5 - stain * 0.16);
    return (joint ? -1.6 : 0) - pore * 0.5 - CC[i] * 0.9 + A2[i] * 0.4 + QR[i] * 0.16 - (jd < 5 ? (5 - jd) * 0.08 : 0);
  }, 2.2);
  T.concrete = tex(r.c); T.concreteN = tex(r.n, false);

  // corrugated sheet metal (greyscale, tinted by material colour)
  r = paint(S, (x, y, i, c) => {
    const w = Math.sin((x / S) * Math.PI * 2 * 16);
    let v = 200 + w * 26 + (N2[i] - 0.5) * 30 - (N3[(i + 37) % (S * S)] > 0.7 ? 40 * (N3[(i + 37) % (S * S)] - 0.7) / 0.3 : 0);
    c[0] = cl(v); c[1] = cl(v); c[2] = cl(v);
    return w * 0.9;
  }, 4);
  T.sheet = tex(r.c); T.sheetN = tex(r.n, false);

  // grime for painted metals: light with streaks
  r = paint(S, (x, y, i, c) => {
    const streak = N2[(x * 7) % S] * 0.6 + N1[i] * 0.4;
    let v = 236 - (streak > 0.6 ? (streak - 0.6) * 140 : 0) - (R[i] > 0.985 ? 30 : 0);
    c[0] = cl(v); c[1] = cl(v - 2); c[2] = cl(v - 6);
    return N2[i] * 0.3;
  }, 1.2);
  T.grime = tex(r.c); T.grimeN = tex(r.n, false);

  // grass: thousands of blades painted one over the other, light tips on dark roots
  {
    const c = cv(Q), x = c.getContext('2d'), h = cv(Q), hx = h.getContext('2d'), g = seeded(91);
    x.fillStyle = '#26351a'; x.fillRect(0, 0, Q, Q); hx.fillStyle = '#000'; hx.fillRect(0, 0, Q, Q);
    const N = 15000; x.lineCap = hx.lineCap = 'round';
    for (let i = 0; i < N; i++) {
      const t = i / N, px = g() * Q, py = g() * Q, a = g() * 6.28, l = 6 + g() * 13, k = A1[(py | 0) * Q + (px | 0)], dry = A3[(py | 0) * Q + (px | 0)] > 0.6 && g() < 0.55, b = 0.45 + t * 0.62 + (g() - 0.5) * 0.3 + (k - 0.5) * 0.5;
      const col = dry ? [132 * b, 120 * b, 62 * b] : [(70 + g() * 26) * b, (102 + g() * 18) * b, (36 + g() * 12) * b], bx = px + Math.cos(a) * l * 0.5 + (g() - 0.5) * 4, by = py + Math.sin(a) * l * 0.5 + (g() - 0.5) * 4, ex = px + Math.cos(a) * l, ey = py + Math.sin(a) * l, hv = Math.round(60 + t * 150 + g() * 40), w = 0.8 + g() * 1.1;
      x.strokeStyle = `rgb(${col.map((v) => Math.round(cl(v))).join()})`; x.lineWidth = w; hx.strokeStyle = `rgb(${hv},${hv},${hv})`; hx.lineWidth = w;
      for (const ox of ex < 20 || px < 20 ? [0, Q] : ex > Q - 20 || px > Q - 20 ? [0, -Q] : [0]) for (const oy of ey < 20 || py < 20 ? [0, Q] : ey > Q - 20 || py > Q - 20 ? [0, -Q] : [0]) for (const e of [x, hx]) { e.beginPath(); e.moveTo(px + ox, py + oy); e.quadraticCurveTo(bx + ox, by + oy, ex + ox, ey + oy); e.stroke(); }
    }
    const d = hx.getImageData(0, 0, Q, Q).data, H = new Float32Array(Q * Q); for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255;
    T.grass = tex(c); T.grassN = tex(normalFromHeight(H, Q, 2.6), false);
  }

  // gravel: pebbles of all shades with dust between them
  const [PB, PV] = stones(40, 61), [PS, PW] = stones(100, 62);
  r = paint(Q, (x, y, i, c) => {
    const big = PV[i] > 0.42 ? Math.min(1, PB[i] * 1.8) : 0, sm = Math.min(1, PS[i] * 1.6), h = big > 0.12 ? 0.35 + big * 0.65 : sm * 0.34;
    const v = big > 0.12 ? 92 + PV[i] * 78 + big * 24 : 96 + PW[i] * 44 + sm * 14 + (A1[i] - 0.5) * 34, w = big > 0.12 ? (PV[i] * 7) % 1 : 0.5;
    const e = v + (QR[i] - 0.5) * 16 - (big > 0.04 && big <= 0.2 ? 34 : 0);
    c[0] = cl(e + 9 + w * 8); c[1] = cl(e + 3); c[2] = cl(e - 14 + (1 - w) * 12);
    return h + QR[i] * 0.06;
  }, 3.2);
  T.gravel = tex(r.c); T.gravelN = tex(r.n, false);

  // bark: long plates with deep furrows
  {
    const B1 = valueNoise(S, 8, 4, 41, 0.6);
    r = paint(S, (x, y, i, c) => {
      const w = x + (B1[i] - 0.5) * 46 + Math.sin((y / S) * Math.PI * 4) * 5, f = Math.abs((((w / 32) % 1) + 1) % 1 - 0.5) * 2, br = N2[((y * 3) % S) * S + (x >> 1)] > 0.66 ? 0.3 : 0, h = Math.min(1, f * 1.5) - br;
      const v = 62 + h * 40 + (N2[i] - 0.5) * 44 + (R[i] - 0.5) * 16; c[0] = cl(v + 13); c[1] = cl(v); c[2] = cl(v - 13); return h * 1.2 + N2[i] * 0.4;
    }, 2.6);
    T.bark = tex(r.c); T.barkN = tex(r.n, false);
  }
  // leaves on see-through sheets
  {
    const sheet = (w, h, bg, draw) => {
      const c = cv(w, h), x = c.getContext('2d'); draw(x, seeded(w + bg[1])); const im = x.getImageData(0, 0, w, h), d = im.data, o = new Uint8Array(w * h * 4);
      // (what is see-through still gets the colour of a leaf, so no dark rim shows)
      for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const i = (y * w + q) * 4, j = ((h - 1 - y) * w + q) * 4, a = d[i + 3] / 255; for (let k = 0; k < 3; k++) o[j + k] = a > 0.05 ? d[i + k] * a + bg[k] * (1 - a) : bg[k]; o[j + 3] = d[i + 3]; }
      const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
    };
    const leaf = (x, px, py, a, l, w, col, dark) => {
      x.save(); x.translate(px, py); x.rotate(a); const g = x.createLinearGradient(0, -w, 0, w); g.addColorStop(0, col); g.addColorStop(0.48, col); g.addColorStop(0.52, dark); g.addColorStop(1, dark); x.fillStyle = g;
      x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(l * 0.25, -w * 1.25, l * 0.75, -w, l, 0); x.bezierCurveTo(l * 0.75, w, l * 0.25, w * 1.25, 0, 0); x.fill();
      x.strokeStyle = 'rgba(210,225,150,0.5)'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(0, 0); x.lineTo(l * 0.92, 0); x.stroke(); x.restore();
    };
    T.leaf = sheet(256, 256, [74, 104, 40], (x, g) => {
      x.strokeStyle = '#4a3a26'; x.lineWidth = 3; x.lineCap = 'round';
      const tw = [[128, 250, 128, 60], [128, 190, 50, 120], [128, 170, 210, 100], [128, 120, 70, 50], [128, 110, 190, 42]];
      for (const [a, b, c, d] of tw) { x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo((a + c) / 2 + 6, (b + d) / 2, c, d); x.stroke(); }
      const L = []; for (const [a, b, c, d] of tw) for (let i = 0; i < 13; i++) { const t = 0.12 + (i / 12) * 0.92; L.push([a + (c - a) * t, b + (d - b) * t, Math.atan2(d - b, c - a) + (i % 2 ? 1 : -1) * (0.55 + g() * 0.7)]); }
      for (const [a, b, r2] of L.sort(() => g() - 0.5)) { const k = 0.72 + g() * 0.5, w = g(); leaf(x, a, b, r2, 34 + g() * 16, 9 + g() * 3.5, `rgb(${Math.round((82 + w * 26) * k)},${Math.round(122 * k)},${Math.round(42 * k)})`, `rgb(${Math.round((62 + w * 20) * k)},${Math.round(98 * k)},${Math.round(34 * k)})`); }
    });
    T.needle = sheet(128, 256, [38, 66, 36], (x, g) => {
      x.lineCap = 'round'; x.strokeStyle = '#4a3826'; x.lineWidth = 3; x.beginPath(); x.moveTo(64, 256); x.lineTo(64, 14); x.stroke();
      for (let k = 0; k < 16; k++) for (const e of [-1, 1]) {
        const y = 250 - k * 15, L = 58 * (1 - Math.pow(k / 17, 2.2)) + 4; x.strokeStyle = '#46402a'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(64, y); x.lineTo(64 + e * L, y - L * 0.42); x.stroke();
        for (let i = 0; i < 26; i++) { const t = i / 25, px = 64 + e * L * t, py = y - L * 0.42 * t, s = g(), a = (e > 0 ? -0.4 : Math.PI + 0.4) + (i % 2 ? 0.75 : -0.75) + (g() - 0.5) * 0.4, l = 9 + g() * 6; x.strokeStyle = `rgb(${Math.round(30 + s * 34)},${Math.round(62 + s * 46)},${Math.round(34 + s * 22)})`; x.lineWidth = 1.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
      }
    });
    T.frond = sheet(128, 256, [70, 108, 40], (x, g) => {
      x.lineCap = 'round';
      for (let k = 0; k < 46; k++) for (const e of [-1, 1]) { const y = 252 - k * 5.2, L = 60, s = 0.75 + g() * 0.45; leaf(x, 64, y, e > 0 ? -0.55 - k * 0.006 : Math.PI + 0.55 + k * 0.006, L * (0.9 + g() * 0.2), 3.4, `rgb(${Math.round(92 * s)},${Math.round(134 * s)},${Math.round(48 * s)})`, `rgb(${Math.round(66 * s)},${Math.round(104 * s)},${Math.round(36 * s)})`); }
      x.strokeStyle = '#9a9a55'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, 256); x.lineTo(64, 6); x.stroke();
    });
  }

  // brick
  r = paint(S, (x, y, i, c) => {
    const row = Math.floor(y / 16), off = row % 2 ? 16 : 0;
    const mort = (y % 16 < 2) || ((x + off) % 32 < 2);
    const bid = Math.floor((x + off) / 32) * 31 + row * 7;
    const tone = ((bid * 2654435761) >>> 24) / 255;
    if (mort) { c[0] = 170; c[1] = 165; c[2] = 155; return 0; }
    c[0] = cl(140 + tone * 50 + N2[i] * 20); c[1] = cl(66 + tone * 20 + N2[i] * 10); c[2] = cl(48 + tone * 12);
    return 1 + N2[i] * 0.3;
  }, 2.5);
  T.brick = tex(r.c); T.brickN = tex(r.n, false);

  // rubber floor (bus) and checker plate
  r = paint(S, (x, y, i, c) => {
    const ridge = ((x + y) % 24 < 5) ? 1 : 0;
    const v = 58 + ridge * 14 + N2[i] * 12;
    c[0] = cl(v); c[1] = cl(v + 2); c[2] = cl(v + 6);
    return ridge;
  }, 2);
  T.rubber = tex(r.c); T.rubberN = tex(r.n, false);
  r = paint(S, (x, y, i, c) => {
    const cx = x % 32, cy = y % 32;
    const a = Math.abs((cx - 16) + (cy - 16) * ((Math.floor(x / 32) + Math.floor(y / 32)) % 2 ? 1 : -1)) < 3 && Math.abs(cx - 16) < 10 ? 1 : 0;
    const v = 150 + a * 40 + N2[i] * 30;
    c[0] = cl(v); c[1] = cl(v); c[2] = cl(v + 5);
    return a;
  }, 3);
  T.plate = tex(r.c); T.plateN = tex(r.n, false);

  // fabric (seats)
  r = paint(128, (x, y, i, c) => {
    const w = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1 : 0;
    const dots = ((x % 16 - 8) ** 2 + (y % 16 - 8) ** 2 < 6) ? 1 : 0;
    c[0] = cl(30 + w * 8 + dots * 120); c[1] = cl(60 + w * 10 + dots * 80); c[2] = cl(140 + w * 12 + dots * 20);
    return w * 0.5;
  }, 1);
  T.fabric = tex(r.c); T.fabricN = tex(r.n, false);

  // tarp canvas
  r = paint(128, (x, y, i, c) => {
    const w = ((x % 3 === 0) || (y % 3 === 0)) ? 1 : 0;
    const n = N1[(y * 2 % S) * S + (x * 2 % S)];
    c[0] = cl(88 + n * 30 - w * 10); c[1] = cl(96 + n * 28 - w * 10); c[2] = cl(60 + n * 18 - w * 8);
    return w * 0.6;
  }, 1.2);
  T.tarp = tex(r.c); T.tarpN = tex(r.n, false);

  // wood planks
  r = paint(S, (x, y, i, c) => {
    const plank = Math.floor(y / 32), g = N2[(plank * 13 * S + x * 3) % (S * S)];
    const seam = y % 32 < 2;
    const v = 130 + g * 50 + (plank % 3) * 10;
    c[0] = cl(v + 30 - seam * 60); c[1] = cl(v - 4 - seam * 50); c[2] = cl(v - 50 - seam * 30);
    return seam ? -1 : g * 0.4;
  }, 2);
  T.wood = tex(r.c); T.woodN = tex(r.n, false);

  // hazard stripes
  const hz = cv(128), hx = hz.getContext('2d');
  hx.fillStyle = '#ffc21a'; hx.fillRect(0, 0, 128, 128); hx.fillStyle = '#16161a';
  for (let k = -2; k < 4; k++) { hx.beginPath(); hx.moveTo(k * 64, 0); hx.lineTo(k * 64 + 32, 0); hx.lineTo(k * 64 + 160, 128); hx.lineTo(k * 64 + 128, 128); hx.fill(); }
  T.hazard = tex(hz);

  // chain link fence (alpha)
  const ch = cv(64), chx = ch.getContext('2d');
  chx.strokeStyle = '#fff'; chx.lineWidth = 3;
  chx.beginPath(); chx.moveTo(0, 0); chx.lineTo(64, 64); chx.moveTo(64, 0); chx.lineTo(0, 64);
  chx.moveTo(-32, 32); chx.lineTo(32, 96); chx.moveTo(32, -32); chx.lineTo(96, 32); chx.moveTo(32, 96); chx.lineTo(96, 32); chx.moveTo(-32, 32); chx.lineTo(32, -32); chx.stroke();
  T.chain = tex(ch, false);

  // solar panel
  const sp = cv(256), spx = sp.getContext('2d');
  spx.fillStyle = '#c8ccd2'; spx.fillRect(0, 0, 256, 256);
  for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) {
    const g = spx.createLinearGradient(0, b * 64, 0, b * 64 + 60);
    g.addColorStop(0, '#1d3f8f'); g.addColorStop(1, '#0d1f52');
    spx.fillStyle = g; spx.fillRect(a * 42.6 + 2, b * 64 + 2, 39, 60);
    spx.strokeStyle = 'rgba(180,200,255,.25)'; spx.lineWidth = 1;
    spx.beginPath(); spx.moveTo(a * 42.6 + 21, b * 64 + 2); spx.lineTo(a * 42.6 + 21, b * 64 + 62); spx.stroke();
  }
  T.solar = tex(sp);
  const sd = cv(256), sdx = sd.getContext('2d');
  sdx.drawImage(sp, 0, 0);
  for (let k = 0; k < 900; k++) { sdx.fillStyle = `rgba(${150 + rnd() * 50},${130 + rnd() * 40},${90 + rnd() * 30},${0.25 + rnd() * 0.4})`; sdx.beginPath(); sdx.arc(rnd() * 256, rnd() * 256, 2 + rnd() * 9, 0, 7); sdx.fill(); }
  T.solarDirty = tex(sd);

  // water normal
  const WN = valueNoise(S, 8, 4, 7, 0.55);
  T.waterN = tex(normalFromHeight(WN, S, 6), false);

  // cardboard
  r = paint(128, (x, y, i, c) => {
    const n = N2[(y * 2 % S) * S + (x * 2 % S)];
    const tape = Math.abs(x - 64) < 9 ? 1 : 0;
    c[0] = cl(176 + n * 30 + tape * 30); c[1] = cl(132 + n * 20 + tape * 26); c[2] = cl(84 + n * 14 + tape * 20);
    return tape * 0.4;
  }, 1);
  T.cardboard = tex(r.c);

  // sprites
  T.soft = tex(radial(64, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]), true);
  T.glow = tex(radial(128, [[0, 'rgba(255,255,255,1)'], [0.05, 'rgba(255,246,222,.72)'], [0.12, 'rgba(255,232,190,.34)'], [0.25, 'rgba(255,214,150,.13)'], [0.5, 'rgba(255,200,130,.04)'], [0.8, 'rgba(255,190,110,.008)'], [1, 'rgba(255,180,90,0)']]), true);
  const sm = cv(128), smx = sm.getContext('2d');
  for (let k = 0; k < 26; k++) {
    const x = 64 + (rnd() - 0.5) * 50, y = 64 + (rnd() - 0.5) * 50, rr = 18 + rnd() * 26;
    const g = smx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    smx.fillStyle = g; smx.beginPath(); smx.arc(x, y, rr, 0, 7); smx.fill();
  }
  const mask = smx.createRadialGradient(64, 64, 20, 64, 64, 64); mask.addColorStop(0, 'rgba(0,0,0,0)'); mask.addColorStop(1, 'rgba(0,0,0,1)');
  smx.globalCompositeOperation = 'destination-out'; smx.fillStyle = mask; smx.fillRect(0, 0, 128, 128);
  T.smoke = tex(sm, true);
  // beam gradient (vertical)
  const bm = cv(4, 128), bmx = bm.getContext('2d'); const bg = bmx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, 'rgba(255,255,255,0)'); bg.addColorStop(0.7, 'rgba(255,255,255,.5)'); bg.addColorStop(1, 'rgba(255,255,255,.9)');
  bmx.fillStyle = bg; bmx.fillRect(0, 0, 4, 128);
  T.beam = tex(bm, true); T.beam.wrapS = T.beam.wrapT = THREE.ClampToEdgeWrapping;
  // ring
  const rg = cv(128), rgx = rg.getContext('2d');
  rgx.strokeStyle = '#fff'; rgx.lineWidth = 7; rgx.beginPath(); rgx.arc(64, 64, 54, 0, 7); rgx.stroke();
  rgx.lineWidth = 3; rgx.setLineDash([10, 8]); rgx.beginPath(); rgx.arc(64, 64, 40, 0, 7); rgx.stroke();
  T.ring = tex(rg, true); T.ring.wrapS = T.ring.wrapT = THREE.ClampToEdgeWrapping;
  // arrow for scanner path
  const ar = cv(64), arx = ar.getContext('2d');
  arx.fillStyle = '#fff'; arx.beginPath(); arx.moveTo(32, 6); arx.lineTo(58, 40); arx.lineTo(42, 40); arx.lineTo(42, 58); arx.lineTo(22, 58); arx.lineTo(22, 40); arx.lineTo(6, 40); arx.closePath(); arx.fill();
  T.arrow = tex(ar, true); T.arrow.wrapS = T.arrow.wrapT = THREE.ClampToEdgeWrapping;
}

function radial(size, stops) {
  const c = cv(size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return c;
}

export const FONT = 'Vazirmatn, Tahoma, "Segoe UI", Arial, sans-serif';

// A sign board with Persian text.
export function signTexture(lines, opts = {}) {
  const w = opts.w || 512, h = opts.h || 256;
  const c = cv(w, h), x = c.getContext('2d');
  x.fillStyle = opts.bg || '#0f5132'; x.fillRect(0, 0, w, h);
  if (opts.border !== false) { x.strokeStyle = opts.borderColor || '#fff'; x.lineWidth = Math.max(6, h * 0.04); x.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1); }
  if (opts.stripe) { x.fillStyle = opts.stripe; x.fillRect(0, h - h * 0.12, w, h * 0.12); }
  x.fillStyle = opts.fg || '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  const n = lines.length;
  lines.forEach((ln, k) => {
    const size = k === 0 ? (opts.size || h * 0.34) : (opts.size2 || h * 0.18);
    x.font = `${k === 0 ? 800 : 600} ${size}px ${FONT}`;
    const yy = n === 1 ? h / 2 : h * (0.38 + (k * 0.62) / n) - (k === 0 ? h * 0.04 : 0);
    x.fillText(ln, w / 2, yy, w * 0.9);
  });
  return tex(c, true);
}

// building facade with windows: colour, relief, and a sheet with where the glass is (red), how
// rough (green) and how metallic (blue) things are. The rooms behind the glass are drawn by the
// surface shader; the light level gets a map of lit windows instead.
export function facadeTextures(seed, wall = '#b9b3a8', glass = '#33475b', cols = 4, rows = 4, style = 0, colourOnly = false) {
  const rnd = seeded(seed), lq = G.quality === 'low', S = lq ? 256 : 512, q = S / 256;
  const mk = (bg) => { const c = cv(S, S), x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, S, S); return [c, x]; };
  const [c, x] = mk(wall), [hc, hx] = mk('#a0a0a0'), [oc, ox] = mk('rgb(0,205,0)'), [e, ex] = mk('#000');
  // render with fine grit, broad stains and streaks from the rain
  for (let k = 0; k < 900; k++) { x.fillStyle = rnd() < 0.6 ? `rgba(0,0,0,${rnd() * 0.05})` : `rgba(255,255,255,${rnd() * 0.05})`; const a = 1 + rnd() * 7 * q; x.fillRect(rnd() * S, rnd() * S, a, a * (0.4 + rnd())); const g = 140 + rnd() * 40; hx.fillStyle = `rgb(${g},${g},${g})`; hx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2); }
  for (let k = 0; k < 14; k++) { const X = rnd() * S, r = (20 + rnd() * 60) * q, Y = rnd() * S, g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `rgba(40,34,28,${0.03 + rnd() * 0.05})`); g.addColorStop(1, 'rgba(40,34,28,0)'); x.fillStyle = g; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }
  const cw = S / cols, rh = S / rows, R = (X, Y, w, h, col, hgt, rough, metal = 0) => { if (col) { x.fillStyle = col; x.fillRect(X, Y, w, h); } if (hgt !== undefined) { hx.fillStyle = `rgb(${hgt},${hgt},${hgt})`; hx.fillRect(X, Y, w, h); } if (rough !== undefined) { ox.fillStyle = `rgb(0,${rough},${metal})`; ox.fillRect(X, Y, w, h); } };
  // joints between the panels of the wall
  for (let i = 0; i < cols; i++) { R(i * cw, 0, 1.6 * q, S, 'rgba(0,0,0,0.28)', 90); if (style) R(i * cw + cw * 0.5, 0, 1 * q, S, 'rgba(0,0,0,0.12)', 120); }
  for (let j = 0; j < rows; j++) { R(0, j * rh, S, 1.6 * q, 'rgba(0,0,0,0.3)', 90); R(0, j * rh + 1.6 * q, S, 1.2 * q, 'rgba(255,255,255,0.14)'); if (!style) R(0, (j + 0.86) * rh, S, 3 * q, 'rgba(255,255,255,0.12)', 195); }
  const frame = style === 2 ? '#22262c' : style === 1 ? '#3b4148' : '#e4e2dc';
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const wx = i * cw + cw * 0.18, wy = j * rh + rh * (style ? 0.12 : 0.22), ww = cw * 0.64, wh = rh * (style ? 0.7 : 0.5), f = 3 * q;
    // reveal, frame, glass, bars, sill
    R(wx - f * 1.7, wy - f * 1.7, ww + f * 3.4, wh + f * 3.4, 'rgba(0,0,0,0.3)', 120); R(wx - f, wy - f, ww + f * 2, wh + f * 2, frame, 60, 90, style ? 160 : 0);
    const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh); g.addColorStop(0, glass); g.addColorStop(1, lq ? '#8fb0c9' : glass); x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    if (lq) { x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(wx, wy, ww * 0.35, wh); }
    hx.fillStyle = 'rgb(20,20,20)'; hx.fillRect(wx, wy, ww, wh); ox.fillStyle = 'rgb(255,18,0)'; ox.fillRect(wx, wy, ww, wh);
    const n = style ? 3 : 2; for (let k = 1; k < n; k++) R(wx + (ww * k) / n - 1.1 * q, wy, 2.2 * q, wh, frame, 70, 90, style ? 160 : 0);
    if (!style) R(wx, wy + wh * 0.3, ww, 2 * q, frame, 70, 90); else R(wx, wy + wh * 0.78, ww, 2 * q, frame, 70, 90, 160);
    if (!style) { R(wx - 5 * q, wy + wh + f, ww + 10 * q, 4 * q, '#d9d6ce', 235, 200); x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(wx - 5 * q, wy + wh + f + 4 * q, ww + 10 * q, 2 * q); }
    for (const s of [0.04, 0.95]) { const X = wx + ww * s, Y = wy + wh + f + 4 * q, l = rh * (0.1 + rnd() * 0.2), k = x.createLinearGradient(0, Y, 0, Y + l); k.addColorStop(0, 'rgba(46,38,30,0.26)'); k.addColorStop(1, 'rgba(46,38,30,0)'); x.fillStyle = k; x.fillRect(X - 2 * q, Y, (3 + rnd() * 3) * q, l); }
    if (lq && rnd() < 0.55) { const L = ex.createLinearGradient(0, wy, 0, wy + wh), k = rnd() < 0.7; L.addColorStop(0, k ? '#c9944c' : '#a9b4bc'); L.addColorStop(0.5, k ? '#94683a' : '#77838c'); L.addColorStop(1, k ? '#5e4024' : '#4a545c'); ex.fillStyle = L; ex.fillRect(wx, wy, ww, wh); ex.fillStyle = 'rgba(0,0,0,0.45)'; for (const s of [0, 0.84]) ex.fillRect(wx + ww * s, wy, ww * 0.16, wh); ex.fillStyle = '#000'; for (let k2 = 1; k2 < n; k2++) ex.fillRect(wx + (ww * k2) / n - 1.1 * q, wy, 2.2 * q, wh); }
  }
  if (colourOnly) return { map: tex(c) };
  if (lq) return { map: tex(c), emissive: tex(e) };
  const d = hx.getImageData(0, 0, S, S).data, H = new Float32Array(S * S); for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255;
  return { map: tex(c), normal: tex(normalFromHeight(H, S, 2.6), false), rough: tex(oc, false) };
}

// label wrapped around a cylindrical tank
export function tankLabel(text, color, sub) {
  const c = cv(1024, 256), x = c.getContext('2d');
  x.fillStyle = '#f1f1ee'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = color; x.fillRect(0, 0, 1024, 40); x.fillRect(0, 216, 1024, 40);
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = `900 110px ${FONT}`; x.fillText(text, 256, 128); x.fillText(text, 768, 128);
  if (sub) { x.font = `600 30px ${FONT}`; x.fillStyle = '#333'; x.fillText(sub, 256, 196); x.fillText(sub, 768, 196); }
  const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

export function ledTexture(text) {
  const c = cv(512, 64), x = c.getContext('2d');
  x.fillStyle = '#080808'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#ffb000'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = `800 40px ${FONT}`; x.fillText(text, 256, 34, 490);
  x.fillStyle = 'rgba(0,0,0,.45)';
  for (let i = 0; i < 512; i += 4) x.fillRect(i, 0, 1, 64);
  for (let j = 0; j < 64; j += 4) x.fillRect(0, j, 512, 1);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

export function plateTexture(text) {
  const c = cv(256, 64), x = c.getContext('2d');
  x.fillStyle = '#fafafa'; x.fillRect(0, 0, 256, 64);
  x.fillStyle = '#1d4ea8'; x.fillRect(0, 0, 34, 64);
  x.strokeStyle = '#111'; x.lineWidth = 4; x.strokeRect(2, 2, 252, 60);
  x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = `800 34px ${FONT}`; x.fillText(text, 145, 34);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

// Label sprite texture for coworkers (name + task)
export function labelCanvas(name, task, color = '#ffc21a') {
  const c = cv(512, 128), x = c.getContext('2d');
  x.clearRect(0, 0, 512, 128);
  x.fillStyle = 'rgba(12,16,22,.78)';
  roundRect(x, 16, 14, 480, 100, 26); x.fill();
  x.fillStyle = color; roundRect(x, 16, 14, 14, 100, 7); x.fill();
  x.textAlign = 'center'; x.direction = 'rtl'; x.textBaseline = 'middle';
  x.fillStyle = '#fff'; x.font = `800 38px ${FONT}`; x.fillText(name, 262, 46, 440);
  x.fillStyle = color; x.font = `600 28px ${FONT}`; x.fillText(task, 262, 88, 440);
  return c;
}
export function bubbleCanvas(text) {
  const c = cv(512, 128), x = c.getContext('2d');
  x.fillStyle = '#fff'; roundRect(x, 10, 8, 492, 90, 40); x.fill();
  x.beginPath(); x.moveTo(236, 96); x.lineTo(256, 124); x.lineTo(276, 96); x.fill();
  x.fillStyle = '#1b1f26'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = `700 36px ${FONT}`; x.fillText(text, 256, 54, 460);
  return c;
}
export function roundRect(x, a, b, w, h, r) {
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
