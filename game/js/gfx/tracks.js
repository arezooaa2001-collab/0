// Footprints, hoof and paw prints, tyre, chain and ski tracks. Each one is a small piece of ground that
// follows the land and only changes what is already drawn there: dark in the hollow, bright on the rim
// that faces the sun. Old ones fade, new ones take the place of the oldest.
import * as THREE from '../vendor/three.js';
import { glslHead, shared, Q } from './globals.js';

// shapes of the prints (tiles of one picture) and of the tracks (columns of another one)
export const PRINT = { shoe: 0, boot: 1, bare: 2, paw: 3, hoof: 4, cloven: 5, claw: 6, pad: 7, dot: 8, plate: 9, web: 10, dino: 11, hand: 12, blot: 13 };
export const TRACK = { tyre: 0, chain: 1, slide: 2, lug: 3 };

// ── drawing them: distances to simple shapes, then a height with a rim, then its slopes ──
const { min, max, abs, hypot, exp, sin, cos, floor, sqrt } = Math, sat = v => v < 0 ? 0 : v > 1 ? 1 : v, sm = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const ell = (x, y, cx, cy, rx, ry, a = 0) => { let X = x - cx, Y = y - cy; if (a) { const c = cos(a), s = sin(a); [X, Y] = [X * c + Y * s, -X * s + Y * c]; } return (hypot(X / rx, Y / ry) - 1) * min(rx, ry); };
const cap = (x, y, ax, ay, bx, by, r0, r1 = r0) => { const X = bx - ax, Y = by - ay, t = sat(((x - ax) * X + (y - ay) * Y) / (X * X + Y * Y)); return hypot(x - ax - X * t, y - ay - Y * t) - (r0 + (r1 - r0) * t); };
const box = (x, y, cx, cy, hx, hy, r) => { const X = abs(x - cx) - hx + r, Y = abs(y - cy) - hy + r; return hypot(max(X, 0), max(Y, 0)) + min(max(X, Y), 0) - r; };
const mix = (a, b, k) => { const h = sat(.5 + .5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h); };
const H = (x, y) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };
const noise = (x, y) => { const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b; };
// every shape: [distance, pattern on the bottom 0..1]; x to the outer side of the foot, y to the toes
const SHAPES = [
  (x, y) => [mix(ell(x, y, .02 - .06 * sat(y), .30, .40, .46), ell(x, y, .0, -.50, .31, .31), .34), y > -.16 ? .5 + .5 * sin(y * 34 + 5 * abs(x + .02)) : .5 + .5 * sin(y * 40)],
  (x, y) => [mix(box(x, y, 0, .26, .42, .54, .34), box(x, y, 0, -.52, .36, .30, .22), .12), y > -.18 && y < -.10 ? 1 : .5 + .5 * sin(y * 30)],
  (x, y) => { let d = mix(ell(x, y, .0, -.54, .24, .25), cap(x, y, .10, -.34, .14, .12, .13, .20), .18); d = mix(d, ell(x, y, -.02, .26, .36, .23, -.18), .14); for (const [a, b, r] of [[-.27, .66, .135], [-.05, .72, .10], [.12, .68, .088], [.26, .60, .08], [.37, .49, .07]]) d = min(d, ell(x, y, a, b, r, r * 1.2)); return [d, .25]; },
  (x, y) => { let d = mix(ell(x, y, 0, -.24, .40, .32), ell(x, y, 0, -.02, .22, .22), .2); d = mix(d, min(ell(x, y, -.25, -.40, .18, .18), ell(x, y, .25, -.40, .18, .18)), .1); for (const [a, b, q] of [[-.54, .14, .5], [-.21, .46, .16], [.21, .46, -.16], [.54, .14, -.5]]) { d = min(d, ell(x, y, a, b, .165, .23, q)); d = min(d, cap(x, y, a * 1.1, b + .29, a * 1.14, b + .35, .035, .015)); } return [d, .2]; },
  (x, y) => { const o = ell(x, y, 0, .02, .62, .72), i = ell(x, y, 0, -.16, .38, .56); return [min(max(o, -i), cap(x, y, 0, -.62, 0, -.10, .16, .05)), .2]; },
  (x, y) => { const X = abs(x) - .30, d = max(ell(X, y, -.02, .02, .27, .74, .16), -(X + .24)); return [min(d, min(ell(x, y, -.26, -.86, .09, .08), ell(x, y, .26, -.86, .09, .08))), .2]; },
  (x, y) => { let d = cap(x, y, 0, -.30, 0, .72, .10, .045); d = min(d, cap(x, y, 0, -.30, -.52, .36, .09, .04)); d = min(d, cap(x, y, 0, -.30, .52, .36, .09, .04)); return [min(d, cap(x, y, 0, -.30, .04, -.74, .08, .035)), .1]; },
  (x, y) => { let d = ell(x, y, 0, -.02, .74, .78); for (const a of [-.62, -.2, .2, .62]) d = min(d, ell(x, y, sin(a) * .74, cos(a) * .78, .15, .11, -a)); return [d, .3 + .5 * noise(x * 7 + 3, y * 7)]; },
  (x, y) => [ell(x, y, 0, 0, .40, .46), 0],
  (x, y) => [min(box(x, y, 0, .10, .74, .62, .10), min(box(x, y, -.42, -.72, .24, .14, .06), box(x, y, .42, -.72, .24, .14, .06))), abs(y * 4.2 - floor(y * 4.2) - .5) < .2 ? .85 : .1],
  (x, y) => { let d = cap(x, y, 0, -.46, 0, .66, .06, .05); for (const s of [-1, 1]) d = min(d, cap(x, y, 0, -.46, s * .54, .46, .06, .05)); const w = max(max(abs(x) * 1.0 - (y + .50) * .62, y - .52 + .12 * abs(sin(x * 6))), -.6 - y); return w < 0 && d > -.02 ? [min(d, -.012), .75] : [d, .1]; },
  (x, y) => { let d = mix(ell(x, y, 0, -.42, .30, .32), cap(x, y, 0, -.32, 0, .60, .23, .12), .16); for (const s of [-1, 1]) d = mix(d, cap(x, y, s * .06, -.34, s * .56, .34, .20, .11), .10); for (const [a, b, s] of [[0, .84, 0], [-.66, .50, -.6], [.66, .50, .6]]) d = min(d, cap(x, y, a, b - .12, a + s * .10, b + .06, .07, .02)); return [d, .25 * noise(x * 6, y * 6)]; },
  (x, y) => { let d = ell(x, y, .02, -.36, .36, .34); for (const [a, b] of [[-.30, .52], [-.09, .70], [.13, .68], [.33, .50]]) d = mix(d, cap(x, y, a * .8, -.12, a * 1.05, b, .10, .08), .06); return [mix(d, cap(x, y, -.24, -.38, -.64, .06, .11, .08), .06), .2]; },
  (x, y) => [hypot(x, y) - .56 - .16 * sin(Math.atan2(y, x) * 3 + 1) * noise(x * 2 + 9, y * 2) - .10 * noise(x * 5, y * 5), .5]
];
// across −1..1, along 0..1 (repeats): [distance to the edge of the track, pattern]
const LINES = [
  (x, y) => { const a = abs(x), z = y * 6 + (x > 0 ? .5 : 0) + a * 1.3, f = z - floor(z), c = a < .10 || a > .50 && a < .56; return [a - .74, c || f < .26 ? .95 : .12]; },
  (x, y) => { const f = y * 5 - floor(y * 5), a = abs(x); return [a - .80, f < .30 || a < .08 && f < .6 ? 0 : 1]; },
  (x, y) => [abs(x) - .70, .35 + .35 * noise(x * 13, 3) + .12 * sin(y * TAU2)],
  (x, y) => { const z = y * 4 + abs(x) * 1.5 + (x > 0 ? .5 : 0), f = z - floor(z); return [abs(x) - .82, f < .42 ? 0 : 1]; }
];
const TAU2 = Math.PI * 2;
function relief(h, w, hgt, wrap) { // heights → slopes, depth and cover
  const d = new Uint8Array(w * h * 4), at = (i, j) => hgt[(wrap ? (j + h) % h : min(h - 1, max(0, j))) * w + min(w - 1, max(0, i))];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4, v = at(i, j), sx = (at(i + 1, j) - at(i - 1, j)) * 1.5, sy = (at(i, j + 1) - at(i, j - 1)) * 1.5; d[k] = 127.5 + 127 * max(-1, min(1, sx)); d[k + 1] = 127.5 + 127 * max(-1, min(1, sy)); d[k + 2] = 255 * sat(-v); d[k + 3] = 255 * sat(abs(v) * 6 + abs(sx) * 4 + abs(sy) * 4); }
  return d;
}
const texOf = (d, w, h, wrap) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (wrap) t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
let maps = null; // drawn once for the whole page
function pictures() {
  if (maps) return maps; const n = 128, W = n * 4, A = new Float32Array(W * W);
  SHAPES.forEach((f, s) => { const X = s % 4 * n, Y = floor(s / 4) * n; for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) { const x = (i + .5) / n * 2 - 1, y = (j + .5) / n * 2 - 1, r = noise(x * 8 + s * 7, y * 8), [d0, p] = f(x, y), d = d0 + (r - .5) * .045, e = sm(1, .9, max(abs(x), abs(y))); A[(Y + j) * W + X + i] = (d < 0 ? -sm(.02, -.09, d) * (1 - .34 * p) : 0) + (d > -.03 ? .42 * exp(-(((d - .055) / .06) ** 2)) * (.45 + 1.1 * noise(x * 6 + 31, y * 6 + s)) * e : 0) + (noise(x * 26, y * 26) - .5) * .07 * sm(.18, .04, d) * e; } });
  const c = 64, w = c * 4, h = 256, B = new Float32Array(w * h); LINES.forEach((f, s) => { for (let j = 0; j < h; j++) for (let i = 1; i < c - 1; i++) { const x = (i + .5) / c * 2 - 1, y = (j + .5) / h, q = y * TAU2, r = noise(4 + 3 * cos(q) + x * 3, 9 + 3 * sin(q) + s), [d0, p] = f(x, y), d = d0 + (r - .5) * .10, e = sm(1, .93, abs(x)); B[j * w + s * c + i] = (d < 0 ? -sm(.02, -.10, d) * (1 - .66 * p) : 0) + (d > -.04 ? .40 * exp(-(((d - .06) / .07) ** 2)) * (.4 + 1.2 * r) * e : 0); } });
  return maps = [texOf(relief(W, W, A), W, W), texOf(relief(h, w, B, true), w, h, true)];
}

const VS = /* glsl */`
uniform highp sampler2D tH; uniform vec4 uR; uniform float uFar; attribute vec4 iA, iB, iC; attribute vec2 iD; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying vec4 vD;
// the same two triangles per cell as the drawn land, so that a print lies exactly on it
float land(vec2 p){ vec2 t = clamp((p / uR.y + .5) * (uR.z - 1.), vec2(0.), vec2(uR.z - 1.001)), i = floor(t), f = t - i; ivec2 c = ivec2(i); float b = texelFetch(tH, c + ivec2(1, 0), 0).r, d = texelFetch(tH, c + ivec2(0, 1), 0).r; if (f.x + f.y < 1.) { float a = texelFetch(tH, c, 0).r; return a + (b - a) * f.x + (d - a) * f.y; } float e = texelFetch(tH, c + ivec2(1, 1), 0).r; return e + (d - e) * (1. - f.x) + (b - e) * (1. - f.y); }
void main(){
  float k = iB.w * (1. - smoothstep(iD.x * .55, iD.x, uTime - iA.w)) * (1. - smoothstep(uFar * .55, uFar, distance(iA.xy, cameraPosition.xz)));
  if (k < .012) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float c = cos(iA.z), s = sin(iA.z), m = sign(iB.x); vec2 q = position.xy * vec2(abs(iB.x), iB.y), p = iA.xy + vec2(s, c) * q.y + vec2(-c, s) * q.x;
  vD = vec4(c, s, k, m); vC = iC;
  #ifdef STRIP
  vU = vec2((iB.z + .5 + position.x * .49) * .25, iD.y + (position.y + 1.) * iB.y);
  #else
  vU = (vec2(mod(iB.z, 4.), floor(iB.z * .25)) + .5 + vec2(position.x * m, position.y) * .492) * .25;
  #endif
  vW = vec3(p.x, land(p), p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW.x, vW.y + .012, vW.z, 1.);
}`;
// written as half of a factor: the blending doubles the product of the two colours
const FS = /* glsl */`
uniform sampler2D tT; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying vec4 vD;
void main(){
  vec4 t = texture2D(tT, vU); if (t.a < .01) discard; float k = vD.z * t.a;
  vec2 g = (t.xy * 2. - 1.) * vec2(vD.w, 1.); vec2 w = vec2(-vD.x, vD.y) * g.x + vec2(vD.y, vD.x) * g.y;
  vec4 ti = texture2D(tI, terrUV(vW.xz)); vec3 N = vec3(ti.x, sqrt(max(.03, 1. - ti.x * ti.x - ti.y * ti.y)), ti.y), n = normalize(N - vec3(w.x, 0., w.y) * vC.a * vD.z);
  // the wall on the side of the sun throws its shadow into the hollow
  vec2 sd = uSun.xz / max(length(uSun.xz), .001); vec2 su = vec2(dot(sd, vec2(-vD.x, vD.y)) * vD.w, dot(sd, vD.yx)); float ln = clamp(.022 / max(uSun.y, .1), .02, .085);
  #ifdef STRIP
  su *= .5;
  #endif
  float shd = clamp((t.b - texture2D(tT, vU + su * ln).b) * 1.3, 0., 1.) * min(1., vC.a * 1.6) * vD.z;
  float sun = dot(uG[2].rgb, vec3(.3, .6, .1)) * worldSun(vW), sky = dot(skyAt(vec3(0., 1., 0.)), vec3(.3, .6, .1)) * 1.9 + .06;
  float a = sky + sun * max(dot(N, uSun), 0.), b = sky * (1. - .35 * t.b * min(1., vC.a) * k) + sun * max(dot(n, uSun), 0.) * (1. - shd);
  vec3 m = vec3(clamp(b / a, .25, 1.7)) * mix(vec3(1.), vC.rgb, t.b * k);
  float f = uG[9].w > .5 || waterAt(vW.xz) < vW.y ? 1. - fogOf(vW, cameraPosition).a : 0.;
  gl_FragColor = vec4(mix(vec3(1.), m, f) * .5, 1.);
}`;

class Layer {
  constructor(w, max, nx, ny, map, far, strip) {
    this.max = max; this.i = 0; this.far = far; this.own = [];  const g = this.g = new THREE.InstancedBufferGeometry(), P = [], X = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push(i / nx * 2 - 1, j / ny * 2 - 1, 0); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; X.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(X); const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.A = [at(4, 'iA'), at(4, 'iB'), at(4, 'iC'), at(2, 'iD')]; g.instanceCount = 0; const u = w.t.uni;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ defines: strip ? { STRIP: 1 } : {}, uniforms: { ...shared, tT: { value: map }, tH: u.tH, uR: u.uR, uFar: { value: far } }, vertexShader: glslHead(true) + VS, fragmentShader: glslHead() + FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); this.m.frustumCulled = false; this.m.renderOrder = 1; this.m.layers.set(1); this.m.visible = false;
  }
  put(t, x, z, yaw, hw, hl, tile, k, c, rel, ttl, v0) { const i = this.i; this.i = (i + 1) % this.max; this.own[i] = null; const [A, B, C, D] = this.A, a = A.array, b = B.array, e = C.array, d = D.array, o = i * 4; a[o] = x; a[o + 1] = z; a[o + 2] = yaw; a[o + 3] = t; b[o] = hw; b[o + 1] = hl; b[o + 2] = tile; b[o + 3] = k; e[o] = c[0]; e[o + 1] = c[1]; e[o + 2] = c[2]; e[o + 3] = rel; d[i * 2] = ttl; d[i * 2 + 1] = v0; for (const q of this.A) { q.addUpdateRange(i * q.itemSize, q.itemSize); q.needsUpdate = true; } this.g.instanceCount = max(this.g.instanceCount, i + 1); this.m.visible = true; return i; }
  // the last piece of a track grows with the wheel
  grow(i, x, z, yaw, hl) { const A = this.A[0], B = this.A[1], o = i * 4; A.array[o] = x; A.array[o + 1] = z; A.array[o + 2] = yaw; B.array[o + 1] = hl; for (const q of [A, B]) { q.addUpdateRange(o, 4); q.needsUpdate = true; } }
  each(fn) { const a = this.A[0].array, B = this.A[1]; for (let i = 0; i < this.g.instanceCount; i++) if (B.array[i * 4 + 3] > 0 && fn(a[i * 4], a[i * 4 + 1])) { B.array[i * 4 + 3] = 0; B.addUpdateRange(i * 4, 4); B.needsUpdate = true; } }
  dispose() { this.g.dispose(); this.m.material.dispose(); }
}

export class Tracks {
  constructor(w) {
    this.w = w; const q = Q.level, [a, b] = pictures(), n = w.env.id === 'moon' ? 2 : 1; this.group = new THREE.Group(); w.group.add(this.group);
    this.feet = new Layer(w, [260, 480, 760, 1000][q] * n, 2, 2, a, [30, 40, 52, 64][q]); this.lines = new Layer(w, [180, 320, 560, 800][q] * n, 2, 5, b, [52, 80, 110, 130][q], true); this.group.add(this.lines.m, this.feet.m); this.wt = 0;
  }
  get now() { return this.w.e.time ?? 0; }
  // one print: half width and half length in metres, left = mirrored
  print(tile, x, z, yaw, hw, hl, k, c, rel = 1, ttl = 80, left = false) { return this.feet.put(this.now, x, z, yaw, left ? -hw : hw, hl, tile, k, c, rel, ttl, 0); }
  // a piece of track from (x0,z0) to (x1,z1); v0: where in its pattern it starts
  strip(tile, x0, z0, x1, z1, hw, k, c, rel = 1, ttl = 90, v0 = 0) { return this.lines.put(this.now, (x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), hw, hypot(x1 - x0, z1 - z0) / 2, tile, k, c, rel, ttl, v0); }
  // water washes them away
  update(dt) { if ((this.wt -= dt) > 0) return; this.wt = .4; const w = this.w; if (w.env.under || !(w.water.level > -500 || w.water.flood?.on)) return; const f = (x, z) => w.wl(x, z) > w.height(x, z) + .03; this.feet.each(f); this.lines.each(f); }
  clear() { for (const l of [this.feet, this.lines]) l.each(() => true); }
  dispose() { this.feet.dispose(); this.lines.dispose(); this.group.removeFromParent(); }
}
