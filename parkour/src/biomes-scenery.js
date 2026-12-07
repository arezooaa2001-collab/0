// مناظر زیست‌بوم‌های ۵.۰ (همه رویه‌ای و تازه؛ هیچ بنا یا اثر واقعی کپی نشده):
//   ruins     شهر ویران: برج‌های بتنی شکسته با میلگرد بیرون‌زده، طبقه‌های فروریخته، زنگ‌زدگی، پیچک، ماشین سوخته
//             و آوار روی بام‌ها، چراغ‌های چشمک‌زن، پل بزرگراه شکسته و ستون دود دور
//   skycastle قلعه‌های معلق: جزیره‌های سنگی با قلعه و برج، آبشار به دریای ابر، پرچم، کریستال نورانی، سنگ‌های شناور
//   planets   سیاره‌های معلق: چند سیارک (یکی حلقه‌دار)، کمربند تخته‌سنگ، شناورهای علمی‌تخیلی و دروازه‌های حلقوی
// هر زیست‌بوم: یک مش ادغام‌شدهٔ مات (شیدر سبک: نور نیم‌کره + خورشید + مه + پنجره/درخشش/موج) + یک ابر نقطهٔ نورانی
// + یکی دو جزء ویژه (ستون دود، آبشارها، سیاره‌ها و حلقه) ← ۳ یا ۴ فراخوان رسم.
import * as THREE from 'three';
import { NOISE_GLSL } from './sky.js';
import { mulberry32 } from './util.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const C = (hex) => new THREE.Color(hex);

// ---------- پخت هندسه: همه‌چیز در یک بافر با رنگ رأس، نوع (aK) و مقدار اضافه (aE) ----------
// aK: ۰ معمولی، ۱ نما با پنجره، ۲ درخشان، ۳ چراغ شب، ۴ پرچم موج‌دار (aE = فاصله از میله)، ۵ سنگ شناور (aE = فاز)
const _v = new V3(), _n = new V3(), _nm = new THREE.Matrix3(), _c = new THREE.Color();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
const M = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
class Bake {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.k = []; this.e = []; this.idx = [];
  }
  // color و e می‌توانند تابع رأس محلی باشند: (x, y, z) => مقدار
  add(geo, m, color, kind = 0, e = 0) {
    const p = geo.attributes.position, n = geo.attributes.normal, base = this.pos.length / 3;
    _nm.getNormalMatrix(m);
    const cf = typeof color === 'function', ef = typeof e === 'function';
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      const c = cf ? color(_v.x, _v.y, _v.z) : color;
      const ev = ef ? e(_v.x, _v.y, _v.z) : e;
      _v.applyMatrix4(m);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(c.r, c.g, c.b);
      this.k.push(kind);
      this.e.push(ev);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
  // قطعه در مختصات محلی یک پایه (برج کج، قلعه روی جزیره)
  addL(geo, T, local, color, kind, e) {
    this.add(geo, _m2.multiplyMatrices(T, local), color, kind, e);
  }
  mesh(mat) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 1));
    g.setAttribute('aE', new THREE.Float32BufferAttribute(this.e, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    return mesh;
  }
}

// ---------- هندسه‌های واحد (یک بار ساخته می‌شوند) ----------
let UNIT = null;
// جابه‌جایی وابسته به مکان رأس (رأس‌های تکراری هندسهٔ غیرشاخص‌دار با هم جابه‌جا می‌شوند؛ ترک نمی‌خورد)
function perturb(geo, seed, amt) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.1) * 43758.5453;
    const k = 1 + (h - Math.floor(h) - 0.5) * amt;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}
function unit() {
  if (UNIT) return UNIT;
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0); // پایه روی y = ۰
  const boxC = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
  cyl.translate(0, 0.5, 0);
  const cone = new THREE.ConeGeometry(1, 1, 10, 1);
  cone.translate(0, 0.5, 0);
  const rocks = [0, 1, 2, 3].map((v) => perturb(new THREE.IcosahedronGeometry(1, 0), v + 1, 0.55));
  const rocksHi = [0, 1].map((v) => perturb(new THREE.IcosahedronGeometry(1, 1), v + 7, 0.35));
  // جزیرهٔ معلق: مخروط وارونه با لبه‌های ناهموار (بالا روی y = ۰)
  const isl = new THREE.ConeGeometry(1, 1.4, 11, 5);
  isl.rotateX(Math.PI);
  isl.translate(0, -0.7, 0);
  const ip = isl.attributes.position, vr = mulberry32(77);
  for (let i = 0; i < ip.count; i++) {
    const y = ip.getY(i);
    if (y < -0.03) { const k = 0.78 + vr() * 0.42; ip.setXYZ(i, ip.getX(i) * k, y * (0.9 + vr() * 0.2), ip.getZ(i) * k); }
  }
  const island = isl.toNonIndexed();
  island.computeVertexNormals();
  isl.dispose();
  const cap = new THREE.CylinderGeometry(1.02, 0.98, 0.16, 11);
  cap.translate(0, 0.02, 0);
  const octa = new THREE.OctahedronGeometry(1, 0);
  const sphere = new THREE.SphereGeometry(1, 40, 20);
  const torus = new THREE.TorusGeometry(1, 0.035, 6, 48);
  UNIT = { box, boxC, cyl, cone, rocks, rocksHi, island, cap, octa, sphere, torus };
  return UNIT;
}

// ---------- مواد ----------
const SCN_VERT = /* glsl */ `
  attribute vec3 aCol; attribute float aK; attribute float aE;
  uniform float uTime;
  varying vec3 vWorld; varying vec3 vN; varying vec3 vCol; varying float vK; varying float vE;
  void main(){
    vec3 p = position;
    if (aK > 3.5 && aK < 4.5) p += normal * sin(uTime * 6.0 - aE * 1.7 + p.x * 0.3 + p.z * 0.3) * aE * 0.16;
    else if (aK > 4.5) p.y += sin(uTime * 0.55 + aE) * 1.3;
    vWorld = p; vN = normal; vCol = aCol; vK = aK; vE = aE;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SCN_FRAG = /* glsl */ `
  uniform vec3 uFogColor, uSunDir, uSunColor, uHemiSky, uHemiGround;
  uniform float uFogDensity, uNight, uTime, uLit;
  varying vec3 vWorld; varying vec3 vN; varying vec3 vCol; varying float vK; varying float vE;
  ${NOISE_GLSL}
  void main(){
    vec3 N = normalize(vN);
    float diff = max(dot(N, uSunDir), 0.0);
    vec3 amb = mix(uHemiGround, uHemiSky, N.y * 0.5 + 0.5);
    vec3 base = vCol, emis = vec3(0.0);
    if (vK > 0.5 && vK < 1.5) {
      // نمای بتنی: سوراخ پنجره‌ها، لکهٔ زنگ و چند چراغ روشن/چشمک‌زن (شب بیشتر)
      if (abs(N.y) < 0.5) {
        float u = abs(N.x) > abs(N.z) ? vWorld.z : vWorld.x;
        vec2 cell = vec2(u / 3.4, vWorld.y / 3.8);
        vec2 f = fract(cell);
        float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.24, f.y) * step(f.y, 0.76);
        float r = hash12(floor(cell) + vE * 7.13);
        float rust = smoothstep(0.5, 0.85, vnoise(vec2(u * 0.12, vWorld.y * 0.035) + vE));
        base = mix(base, base * vec3(1.2, 0.72, 0.5), rust * 0.75);
        // دوده‌ی عمودی و نمای فروریخته (درون تاریک با لبهٔ دال‌های طبقه)
        base *= 1.0 - 0.45 * smoothstep(0.55, 0.9, vnoise(vec2(u * 0.45, vWorld.y * 0.02) + vE * 1.7));
        float hole = smoothstep(0.66, 0.7, vnoise(vec2(u * 0.07, vWorld.y * 0.05) + vE * 3.1));
        base *= 0.82 + 0.18 * smoothstep(0.0, 0.9, f.y);
        base = mix(base, vec3(0.025, 0.022, 0.02), win * 0.9);
        base = mix(base, mix(vec3(0.035, 0.03, 0.028), vCol * 0.55, step(0.86, fract(vWorld.y / 3.8))), hole);
        float on = step(1.0 - uLit * (0.35 + uNight * 1.3), r) * (1.0 - hole);
        float fl = r > 0.993 ? step(0.35, hash12(vec2(floor(uTime * 7.0), r * 91.0))) : 1.0;
        emis += mix(vec3(1.0, 0.6, 0.28), vec3(0.75, 0.85, 1.0), step(0.996, r)) * win * on * fl * (0.45 + uNight * 1.05);
      } else base *= 0.75;
    } else if (vK > 1.5 && vK < 2.5) {
      emis = vCol * vE * (0.85 + 0.15 * sin(uTime * 2.0 + vWorld.x * 0.2 + vWorld.y * 0.3));
      base *= 0.35;
    } else if (vK > 2.5 && vK < 3.5) {
      emis = vCol * vE * (0.12 + uNight * 1.4) * (0.8 + 0.2 * step(0.2, hash12(vec2(floor(uTime * 9.0), vWorld.x))));
    }
    vec3 col = base * (amb + uSunColor * diff) + emis;
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.85);
    col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function sceneryMaterial(world, lit) {
  return new THREE.ShaderMaterial({ uniforms: { ...world.shared, uLit: { value: lit } }, vertexShader: SCN_VERT, fragmentShader: SCN_FRAG });
}

// نقطه‌های نورانی: aKind ۰ ثابت، ۱ چشمک (سیم‌کشی خراب)، ۲ تپش (کریستال)، ۳ فقط شب، ۴ چراغ راهنما
const GLOW_VERT = /* glsl */ `
  attribute vec3 aColor; attribute float aSize; attribute float aKind;
  uniform float uNight, uTime, uFogDensity, uViewH;
  varying vec3 vCol;
  float h(float n){ return fract(sin(n) * 43758.5453); }
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(1.0, -mv.z), ph = position.x * 0.37 + position.z * 0.11;
    float k = 1.0;
    if (aKind > 0.5 && aKind < 1.5) k = 0.25 + 0.75 * step(0.3, h(floor(uTime * 8.0) + ph)) * (0.7 + 0.3 * sin(uTime * 23.0 + ph));
    else if (aKind > 1.5 && aKind < 2.5) k = 0.65 + 0.35 * sin(uTime * 1.6 + ph);
    else if (aKind > 2.5 && aKind < 3.5) k = 0.12 + uNight * 0.95;
    else if (aKind > 3.5) k = step(0.5, fract(uTime * 0.7 + h(ph)));
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 0.85);
    vCol = aColor * k * (1.0 - fog * 0.85);
    gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uViewH * 0.5 / d, 0.0, 256.0);
  }`;
const GLOW_FRAG = /* glsl */ `
  varying vec3 vCol;
  void main(){
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vCol, exp(-r * r * 5.0) * (1.0 - smoothstep(0.7, 1.0, r)));
  }`;
class Glow {
  constructor() { this.pos = []; this.col = []; this.size = []; this.kind = []; }
  add(x, y, z, color, size, kind = 0, mul = 1.6) {
    this.pos.push(x, y, z);
    this.col.push(color.r * mul, color.g * mul, color.b * mul);
    this.size.push(size);
    this.kind.push(kind);
  }
  points(world) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.size, 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    const sh = world.shared;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uNight: sh.uNight, uTime: sh.uTime, uFogDensity: sh.uFogDensity, uViewH: { value: viewH(world) } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }
}
const viewH = (world) => Math.max(1, (world.renderer && world.renderer.domElement && world.renderer.domElement.height) || 800);

// ---------- ورودی ----------
export function buildBiomeScenery(world, theme, bounds, rng, quality) {
  const build = BUILDERS[theme.scenery];
  if (!build || !bounds || !bounds.points || !bounds.points.length) return null;
  const U = unit();
  const path = bounds.points;
  // فاصلهٔ افقی (برج‌های از زمین) یا سه‌بعدی (چیزهای معلق) تا سکوهای مسیر
  const far = (x, z, clear) => {
    for (let i = 0; i < path.length; i += 2) {
      const dx = path[i].x - x, dz = path[i].z - z;
      if (dx * dx + dz * dz < clear * clear) return false;
    }
    return true;
  };
  const far3 = (x, y, z, clear) => {
    for (const p of path) {
      const dx = p.x - x, dy = (p.y - y) * 1.3, dz = p.z - z;
      if (dx * dx + dy * dy + dz * dz < clear * clear) return false;
    }
    return true;
  };
  const ctx = {
    world, theme, bounds, rng, U, far, far3, path,
    q: (quality && quality.scenery) || 0.7,
    cx: bounds.center.x, cz: bounds.center.z,
    span: Math.max(120, bounds.radius),
    g: world.groundY ?? bounds.minY - 48,
    B: new Bake(), G: new Glow(),
  };
  const group = new THREE.Group();
  group.name = `biome-${theme.scenery}`;
  const extra = build(ctx) || [];
  const mesh = ctx.B.mesh(sceneryMaterial(world, ctx.lit ?? 0.05));
  if (mesh) group.add(mesh);
  const pts = ctx.G.points(world);
  if (pts) group.add(pts);
  for (const o of extra) if (o) group.add(o);
  return group;
}

const rndColor = (list, rng, vary = 0.12) => _c.set(list[Math.floor(rng() * list.length)]).multiplyScalar(1 + (rng() - 0.5) * vary);

// ================= شهر ویران =================
const SKEL = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
function buildRuins(c) {
  const { rng, U, B, G, far, cx, cz, span, g, bounds } = c;
  c.lit = 0.05;
  const concrete = ['#8b8681', '#7a746d', '#968e84', '#6f6b67', '#a3998d', '#857a70'];
  const rebar = C('#4b2c20'), char = C('#272220'), charRust = C('#5a3424'), glass = C('#1c2024');
  const vines = [C('#3d5a2a'), C('#4f6b33'), C('#2f4a26')];
  const warm = C('#ff9a4a'), cold = C('#cfe0ff'), fire = C('#ff6a1a');
  const T = new THREE.Matrix4(), L = new THREE.Matrix4();
  const local = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => L.copy(M(x, y, z, sx, sy, sz, ry, rx, rz));
  const car = (Tm, x, y, z, yaw) => {
    // ماشین سوخته: بدنه + اتاقک فرورفته + چرخ‌های سیاه
    const col = rng() < 0.5 ? char : charRust;
    B.addL(U.box, Tm, local(x, y + 0.35, z, 4.2, 0.85, 1.9, yaw), col);
    B.addL(U.box, Tm, local(x - Math.cos(yaw) * 0.3, y + 1.2, z + Math.sin(yaw) * 0.3, 2.1, 0.62, 1.7, yaw, 0, 0.08), glass);
  };
  const count = Math.floor(115 * c.q);
  let n = 0;
  for (let i = 0; i < count * 3 && n < count; i++) {
    const a = rng() * TAU, r = 34 + Math.pow(rng(), 0.75) * (span + 640);
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    const w = 10 + rng() * 18, d = 10 + rng() * 18;
    if (!far(x, z, 20 + Math.max(w, d) * 0.75)) continue;
    n++;
    const h = (22 + rng() * rng() * 150) * (r > span ? 1.3 : 1) + (bounds.maxY - g) * 0.45;
    const lean = rng() < 0.14 ? (rng() < 0.5 ? -1 : 1) * (0.04 + rng() * 0.08) : 0;
    T.compose(_p.set(x, g, z), _q.setFromEuler(_e.set(lean, rng() * 0.6, lean * 0.4, 'YXZ')), _s.set(1, 1, 1));
    const seed = rng() * 50;
    const col = rndColor(concrete, rng, 0.18).clone();
    const bodyH = h * (0.72 + rng() * 0.16);
    B.addL(U.box, T, local(0, 0, 0, w, bodyH, d), col, 1, seed);
    // تاج شکسته: یکی دو تکهٔ باقی‌مانده در یک گوشه، یا اسکلت بی‌دیوار طبقه‌های بالا
    const sx = rng() < 0.5 ? -1 : 1, sz = rng() < 0.5 ? -1 : 1;
    const skel = rng() < 0.42;
    if (skel) {
      const fl = 2 + Math.floor(rng() * 3), sw = w * (0.55 + rng() * 0.4), sd = d * (0.55 + rng() * 0.4);
      const ox = (sx * (w - sw)) / 2, oz = (sz * (d - sd)) / 2;
      for (const [px, pz] of SKEL) {
        if (rng() < 0.22) continue;
        const ph = fl * 3.8 * (0.4 + rng() * 0.6);
        B.addL(U.box, T, local(ox + px * (sw / 2 - 0.5), bodyH, oz + pz * (sd / 2 - 0.5), 0.9, ph, 0.9), col);
        if (rng() < 0.5) B.addL(U.box, T, local(ox + px * (sw / 2 - 0.5), bodyH + ph, oz + pz * (sd / 2 - 0.5), 0.16, 1 + rng() * 1.8, 0.16, 0, (rng() - 0.5) * 0.6, (rng() - 0.5) * 0.6), rebar);
      }
      for (let k = 1; k < fl; k++) {
        if (rng() < 0.3) continue;
        const tilt = rng() < 0.3 ? (rng() - 0.5) * 0.5 : 0;
        B.addL(U.box, T, local(ox + (rng() - 0.5) * sw * 0.2, bodyH + k * 3.8, oz, sw * (0.55 + rng() * 0.4), 0.35, sd * (0.55 + rng() * 0.4), 0, (rng() - 0.5) * 0.06, tilt), _c.copy(col).multiplyScalar(0.8));
      }
    }
    const chunks = skel ? 0 : 1 + Math.floor(rng() * 2.2);
    for (let k = 0; k < chunks; k++) {
      const cw = w * (0.28 + rng() * 0.35), cd = d * (0.28 + rng() * 0.35), ch = (h - bodyH) * (0.35 + rng() * 0.65) + 3;
      B.addL(U.box, T, local(sx * (w / 2 - cw / 2) * (k ? -0.2 : 1), bodyH, sz * (d / 2 - cd / 2) * (k ? 1 : 0.3), cw, ch, cd), col, 1, seed + k);
      // میلگردهای بیرون‌زده از لبهٔ تکه
      for (let j = 0; j < 3; j++) {
        const rl = 1.4 + rng() * 2.6;
        B.addL(U.box, T, local(sx * (w / 2 - cw * rng()), bodyH + ch - 0.2, sz * (d / 2 - cd * rng()), 0.2, rl, 0.2, 0, (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7), rebar);
      }
    }
    // طبقه‌های فروریخته: دال‌های بیرون‌زده و یکی آویزان
    const slabs = 1 + Math.floor(rng() * 2.5);
    for (let k = 0; k < slabs; k++) {
      const sy = bodyH - 3.8 * k - 0.2;
      const tilt = k === slabs - 1 && rng() < 0.6 ? (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.35) : 0;
      B.addL(U.box, T, local(-sx * w * 0.18, sy, 0, w * 0.75, 0.4, d * 0.7, 0, 0, tilt), _c.copy(col).multiplyScalar(0.78));
    }
    // میلگرد روی بام
    for (let j = 0; j < 4; j++) {
      B.addL(U.box, T, local((rng() - 0.5) * w * 0.9, bodyH, (rng() - 0.5) * d * 0.9, 0.18, 1 + rng() * 2.5, 0.18, 0, (rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9), rebar);
    }
    // آوار روی بام و گاهی ماشین سوخته (روی بام‌های کم‌ارتفاع)
    for (let j = 0; j < 3; j++) {
      const s = 0.7 + rng() * 1.6;
      B.addL(U.rocks[j & 3], T, local(-sx * (rng() * 0.4) * w, bodyH + s * 0.4, (rng() - 0.5) * d * 0.7, s * 1.3, s * 0.7, s, rng() * 6), _c.copy(col).multiplyScalar(0.7));
    }
    if (rng() < 0.16) car(T, -sx * w * 0.2, bodyH, -sz * d * 0.15, rng() * TAU);
    // پیچک آویزان روی یک نما
    if (rng() < 0.4) {
      const face = rng() < 0.5 ? 1 : -1, strips = 2 + Math.floor(rng() * 4);
      for (let j = 0; j < strips; j++) {
        const vh = bodyH * (0.15 + rng() * 0.4), vw = 1 + rng() * 2.5, vx = (rng() - 0.5) * (w - vw);
        B.addL(U.box, T, local(vx, bodyH - vh, face * (d / 2 + 0.12), vw, vh, 0.25), vines[j % 3]);
      }
    }
    // چراغ سوسوزن پشت یک پنجره، گاهی آتش روی بام
    if (rng() < 0.3) {
      const wy = Math.min(bodyH - 3, 6 + rng() * bodyH * 0.7);
      _v.set((rng() - 0.5) * w * 0.8, wy, d / 2 + 0.6).applyMatrix4(T);
      G.add(_v.x, _v.y, _v.z, rng() < 0.7 ? warm : cold, 3 + rng() * 3, 1);
    }
    if (rng() < 0.06) {
      _v.set(-sx * w * 0.2, bodyH + 1.2, 0).applyMatrix4(T);
      G.add(_v.x, _v.y, _v.z, fire, 9 + rng() * 6, 1, 2.2);
    }
  }
  // خیابان: ماشین‌های سوخته و تپه‌های آوار پای برج‌ها
  const I = new THREE.Matrix4();
  for (let i = 0, k = 0; i < 160 * c.q && k < 400; k++) {
    const a = rng() * TAU, r = 30 + rng() * (span + 360);
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    if (!far(x, z, 16)) continue;
    i++;
    if (rng() < 0.45) car(I, x, g, z, rng() * TAU);
    else {
      const s = 3 + rng() * 9;
      B.add(U.rocks[i & 3], M(x, g, z, s * 1.6, s * 0.55, s * 1.2, rng() * 6), rndColor(concrete, rng, 0.3).multiplyScalar(0.62));
      if (rng() < 0.12) G.add(x, g + 2, z, fire, 8 + rng() * 5, 1, 2);
    }
  }
  // پل بزرگراه شکسته: پایه‌ها، عرشه و یک دهانهٔ فروریخته که سرش به زمین خورده
  for (let t = 0; t < 30; t++) {
    const a = rng() * TAU, r = span * 0.6 + 80 + rng() * 260, yaw = rng() * Math.PI;
    const x0 = cx + Math.sin(a) * r, z0 = cz + Math.cos(a) * r;
    const len = 150 + rng() * 120, fx = Math.sin(yaw), fz = Math.cos(yaw);
    let ok = true;
    for (let s = -0.5; s <= 0.5 && ok; s += 0.1) ok = far(x0 + fx * len * s, z0 + fz * len * s, 30);
    if (!ok) continue;
    const H = Math.min(46, Math.max(18, (bounds.minY - g) * 0.7)), spans = 5, sl = len / spans, gap = 1 + Math.floor(rng() * 3);
    const deck = C('#8f877d');
    for (let s = 0; s <= spans; s++) {
      const px = x0 + fx * (s * sl - len / 2), pz = z0 + fz * (s * sl - len / 2);
      B.add(U.box, M(px, g, pz, 3.2, H, 3.2, yaw), C('#7a7269'));
      if (s === spans) break;
      const mx = px + fx * sl / 2, mz = pz + fz * sl / 2;
      if (s === gap) {
        // دهانهٔ شکسته: عرشه کج روی زمین
        const drop = Math.atan2(H, sl * 0.9);
        B.add(U.boxC, M(mx, g + H / 2 + 0.6, mz, 14, 1.4, Math.hypot(sl * 0.85, H), yaw, drop), deck);
        continue;
      }
      B.add(U.boxC, M(mx, g + H + 0.7, mz, 14, 1.4, sl, yaw), deck);
      B.add(U.boxC, M(mx + Math.cos(yaw) * 6.6, g + H + 2, mz - Math.sin(yaw) * 6.6, 0.5, 1.2, sl, yaw), deck);
      B.add(U.boxC, M(mx - Math.cos(yaw) * 6.6, g + H + 2, mz + Math.sin(yaw) * 6.6, 0.5, 1.2, sl, yaw), deck);
      if (rng() < 0.6) car(I, mx + Math.cos(yaw) * (rng() * 8 - 4), g + H + 1.4, mz - Math.sin(yaw) * (rng() * 8 - 4), yaw + (rng() - 0.5) * 0.8);
    }
    break;
  }
  // ستون دود دور (و آتش پایش)
  const smoke = [];
  for (let t = 0, made = 0; t < 40 && made < (c.q > 0.5 ? 2 : 1); t++) {
    const a = rng() * TAU, r = span + 260 + rng() * 380;
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    if (!far(x, z, 120)) continue;
    made++;
    smoke.push(x, g, z);
    G.add(x, g + 6, z, fire, 60, 1, 2.4);
  }
  return [smokeColumn(c.world, smoke, Math.floor(46 * Math.max(0.5, c.q)))];
}

// ستون دود: ذره‌های درشت که بالا می‌روند، پهن و کم‌رنگ می‌شوند و باد کمی کجشان می‌کند
const SMOKE_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime, uViewH, uFogDensity;
  varying float vA; varying float vT;
  void main(){
    float t = fract(uTime * 0.011 + aSeed);
    float s = aSeed * 97.0;
    vec3 p = position + vec3(sin(s) * (4.0 + t * 34.0) + t * t * 120.0, t * 300.0, cos(s * 1.3) * (4.0 + t * 28.0));
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(1.0, -mv.z);
    vT = t;
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 0.5);
    vA = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.55, 1.0, t)) * (1.0 - fog * 0.7);
    gl_PointSize = clamp((26.0 + t * 110.0) * projectionMatrix[1][1] * uViewH * 0.5 / d, 0.0, 400.0);
  }`;
const SMOKE_FRAG = /* glsl */ `
  uniform vec3 uFogColor;
  varying float vA; varying float vT;
  void main(){
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float a = exp(-r * r * 3.0) * (1.0 - smoothstep(0.8, 1.0, r));
    vec3 c = mix(vec3(0.9, 0.38, 0.12), mix(vec3(0.16, 0.14, 0.13), uFogColor * 0.55, vT), smoothstep(0.02, 0.14, vT));
    gl_FragColor = vec4(c, a * vA * 0.72);
  }`;
function smokeColumn(world, bases, per) {
  if (!bases.length) return null;
  const pos = [], seed = [];
  for (let b = 0; b < bases.length; b += 3) for (let i = 0; i < per; i++) { pos.push(bases[b], bases[b + 1], bases[b + 2]); seed.push(i / per + b * 0.13); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: sh.uTime, uFogDensity: sh.uFogDensity, uFogColor: sh.uFogColor, uViewH: { value: viewH(world) } },
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  return pts;
}

// ================= قلعه‌های معلق =================
function buildSkycastle(c) {
  const { rng, U, B, G, far3, cx, cz, span, g, bounds } = c;
  const rockTop = C('#8c7b6c'), rockBot = C('#4f4560'), grass = [C('#7fd07a'), C('#8fdc86'), C('#6cc48a')];
  const stone = ['#efe6d4', '#e2d6c0', '#d9cfe6'], roofs = ['#4a6fd8', '#d84a6a', '#7a5ad8', '#2fa9a0', '#e0a23a'];
  const gold = C('#ffd36a'), crystals = [C('#7af2ff'), C('#c58bff'), C('#ff8ad8')];
  const blossom = [C('#ffb3d1'), C('#c8a8ff'), C('#ffe0a8'), C('#7fd09a')];
  const falls = [];
  const T = new THREE.Matrix4(), L = new THREE.Matrix4();
  const local = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => L.copy(M(x, y, z, sx, sy, sz, ry, rx, rz));
  const islandColor = (lc) => (x, y) => lc.copy(rockTop).lerp(rockBot, Math.min(1, -y / 1.3));
  const castle = (s, big) => {
    // دژ مرکزی با کنگره، برج‌های گرد با بام مخروطی رنگی، پرچم موج‌دار روی بلندترین برج
    const st = rndColor(stone, rng, 0.08).clone();
    const kw = s * (big ? 0.3 : 0.36), kh = s * (big ? 0.55 : 0.42);
    B.addL(U.box, T, local(0, 0, 0, kw, kh, kw), st);
    for (let i = 0; i < 4; i++) for (let j = -1; j <= 1; j += 2) {
      const ax = i < 2 ? (i ? 1 : -1) * kw / 2 : j * kw / 3, az = i < 2 ? j * kw / 3 : (i === 2 ? 1 : -1) * kw / 2;
      B.addL(U.box, T, local(ax, kh, az, kw * 0.14, kw * 0.12, kw * 0.14), st);
    }
    const roof = rndColor(roofs, rng, 0.1).clone();
    const towers = big ? 6 : 2 + Math.floor(rng() * 3);
    let best = null;
    for (let i = 0; i < towers; i++) {
      const a = (i / towers) * TAU + rng() * 0.4, d = s * (big ? 0.42 : 0.33);
      const tr = s * (big ? 0.07 : 0.085) * (0.8 + rng() * 0.5), th = kh * (0.9 + rng() * (big ? 1.1 : 0.7));
      const tx = Math.sin(a) * d, tz = Math.cos(a) * d;
      B.addL(U.cyl, T, local(tx, 0, tz, tr, th, tr), st);
      B.addL(U.cone, T, local(tx, th, tz, tr * 1.35, tr * 2.6, tr * 1.35), roof);
      B.addL(U.cone, T, local(tx, th + tr * 2.6, tz, tr * 0.12, tr * 0.8, tr * 0.12), gold);
      if (!best || th > best.th) best = { tx, tz, th, tr };
      // دیوار بین برج و دژ
      if (big || rng() < 0.6) B.addL(U.box, T, local(tx / 2, 0, tz / 2, tr * 0.9, kh * 0.45, d, a), st);
    }
    // پرچم: میله + پارچهٔ موج‌دار (aE = فاصله از میله)
    const { tx, tz, th, tr } = best, top = th + tr * 3.3, fl = Math.max(1.6, tr * 2.2);
    B.addL(U.box, T, local(tx, top - 0.2, tz, 0.08, fl * 1.1, 0.08), gold);
    B.addL(U.boxC, T, local(tx + fl * 0.55, top + fl * 0.75, tz, fl, fl * 0.5, 0.06), rndColor(roofs, rng, 0).clone(), 4, (x) => (x + 0.5) * fl);
  };
  const count = Math.floor(42 * c.q);
  let n = 0, hero = false;
  const lc = new THREE.Color();
  for (let i = 0; i < count * 4 && n < count; i++) {
    const a = rng() * TAU;
    const big = !hero && n > 2;
    const r = big ? span + 140 + rng() * 120 : 45 + Math.pow(rng(), 0.8) * (span + 520);
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    const s = big ? 55 + rng() * 15 : 7 + rng() * rng() * 40;
    const y = bounds.minY - 22 + rng() * (bounds.maxY - bounds.minY + 64);
    if (!far3(x, y, z, s * 1.25 + 16)) continue;
    n++;
    if (big) hero = true;
    const hs = s * (0.85 + rng() * 0.5);
    T.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, rng() * TAU, 0)), _s.set(1, 1, 1));
    B.addL(U.island, T, local(0, 0, 0, s, hs, s), islandColor(lc));
    B.addL(U.cap, T, local(0, 0, 0, s, s * 0.5, s), grass[n % 3]);
    if (big || (s > 15 && rng() < 0.6)) castle(s, big);
    else {
      const trees = 1 + Math.floor(rng() * 4);
      for (let k = 0; k < trees; k++) {
        const ta = rng() * TAU, td = rng() * s * 0.6, ts = 1.2 + s * 0.08 * (0.6 + rng());
        const tx = Math.sin(ta) * td, tz = Math.cos(ta) * td;
        B.addL(U.cyl, T, local(tx, 0, tz, ts * 0.12, ts * 1.4, ts * 0.12), C('#6b4a36'));
        B.addL(U.rocksHi[k & 1], T, local(tx, ts * 1.9, tz, ts * 0.9, ts * 0.8, ts * 0.9), blossom[Math.floor(rng() * 4)]);
      }
    }
    // کریستال‌های نورانی
    if (rng() < 0.35) {
      const ca = rng() * TAU, cd = s * (0.3 + rng() * 0.4), cc = crystals[Math.floor(rng() * 3)];
      const ccx = Math.sin(ca) * cd, ccz = Math.cos(ca) * cd, cs = 0.8 + s * 0.05;
      for (let k = 0; k < 3; k++) B.addL(U.octa, T, local(ccx + (k - 1) * cs * 0.5, cs * 1.4, ccz, cs * 0.45, cs * (1.6 + k * 0.4), cs * 0.45, k, (k - 1) * 0.3, (k - 1) * 0.25), cc, 2, 1.8);
      _v.set(ccx, cs * 2, ccz).applyMatrix4(T);
      G.add(_v.x, _v.y, _v.z, cc, cs * 6, 2, 1.2);
    }
    // آبشار از لبهٔ جزیره به دریای ابر
    if (s > 9 && rng() < 0.5) {
      const fa = rng() * TAU, fw = Math.max(2, s * (0.12 + rng() * 0.14));
      falls.push({ x: x + Math.sin(fa) * s * 0.92, z: z + Math.cos(fa) * s * 0.92, y: y + 0.05, yaw: fa, w: fw, bottom: g + 2 });
      G.add(x + Math.sin(fa) * (s * 0.92 + 6), g + 6, z + Math.cos(fa) * (s * 0.92 + 6), C('#ffffff'), fw * 5, 0, 0.35);
    }
  }
  // سنگ‌های کوچک شناور نزدیک مسیر (بالا و پایین می‌روند)
  for (let i = 0, k = 0; i < 80 * c.q && k < 600; k++) {
    const p = c.path[Math.floor(rng() * c.path.length)];
    const a = rng() * TAU, d = 16 + Math.pow(rng(), 0.6) * 170, s = 0.6 + rng() * rng() * 3.5;
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, y = p.y + (rng() - 0.4) * 40;
    if (!far3(x, y, z, s + 8)) continue;
    i++;
    B.add(U.rocks[i & 3], M(x, y, z, s, s * 0.8, s, rng() * 6, rng(), rng()), lc.copy(rockTop).lerp(rockBot, rng() * 0.6), 5, rng() * TAU);
  }
  return [waterfalls(c.world, falls)];
}

// آبشار: نوار عمودی با رگه‌های روان و محو در پایین (یک مش برای همه)
const FALL_VERT = /* glsl */ `
  attribute vec3 aW;
  varying vec3 vW; varying vec3 vWorld;
  void main(){
    vW = aW; vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`;
const FALL_FRAG = /* glsl */ `
  uniform vec3 uFogColor, uSunColor, uHemiSky;
  uniform float uFogDensity, uTime;
  varying vec3 vW; varying vec3 vWorld;
  ${NOISE_GLSL}
  void main(){
    float x = vW.x, y = vW.y;
    float st = vnoise(vec2(x * 7.0 + vW.z * 13.0, y * 0.09 - uTime * 2.4));
    float st2 = vnoise(vec2(x * 19.0, y * 0.22 - uTime * 3.6));
    float edge = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
    float a = edge * (0.45 + 0.4 * st + 0.25 * st2) * smoothstep(0.0, 0.03, vW.z) * (1.0 - smoothstep(0.62, 1.0, vW.z) * 0.85);
    vec3 col = mix(vec3(0.62, 0.8, 1.0), vec3(1.0), st * 0.7 + st2 * 0.3) * (uHemiSky * 1.1 + uSunColor * 0.5 + 0.3);
    float dist = length(cameraPosition - vWorld);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.85);
    gl_FragColor = vec4(mix(col, uFogColor, clamp(fog, 0.0, 1.0)), a * (1.0 - fog * 0.5));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function waterfalls(world, list) {
  if (!list.length) return null;
  const pos = [], aw = [], idx = [];
  const rows = 8;
  for (const f of list) {
    const len = Math.max(10, f.y - f.bottom), ox = Math.sin(f.yaw), oz = Math.cos(f.yaw), rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
    const base = pos.length / 3, seed = (f.x * 0.013) % 1;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, drop = Math.pow(t, 1.6) * len, out = Math.min(1, t * 6) * 2.2 + t * 3;
      for (let i = 0; i <= 1; i++) {
        const lx = (i - 0.5) * f.w * (1 + t * 0.6);
        pos.push(f.x + ox * out + rx * lx, f.y - drop, f.z + oz * out + rz * lx);
        aw.push(i, drop, t + seed * 0.001);
      }
      if (j < rows) { const a = base + j * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 3));
  g.setIndex(idx);
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity, uTime: sh.uTime, uSunColor: sh.uSunColor, uHemiSky: sh.uHemiSky },
    vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ================= سیاره‌های معلق =================
// نوع سیاره (w در aP): ۰ گازی نواری، ۱ سنگی دهانه‌دار، ۲ یخی، ۳ گدازه‌ای، ۴ اقیانوسی
const PLANET_VERT = /* glsl */ `
  attribute vec4 aP; attribute vec3 aTint;
  varying vec3 vD; varying vec3 vWorld; varying float vT; varying vec3 vTint;
  void main(){
    vD = aP.xyz; vT = aP.w; vTint = aTint; vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`;
const PLANET_FRAG = /* glsl */ `
  uniform vec3 uSunDir; uniform float uTime;
  varying vec3 vD; varying vec3 vWorld; varying float vT; varying vec3 vTint;
  ${NOISE_GLSL}
  void main(){
    vec3 N = normalize(vD);
    vec3 V = normalize(cameraPosition - vWorld);
    vec2 q = N.xz * 2.2 + N.y * 1.7;
    vec3 col; vec3 atm = vTint; vec3 emis = vec3(0.0);
    if (vT < 0.5) {
      float b = fbm3(vec2(N.y * 7.0 + fbm3(q * 1.5 + uTime * 0.004) * 1.2, vT));
      col = mix(vTint, vec3(0.96, 0.88, 0.72), b);
      col = mix(col, vTint * 0.45, smoothstep(0.62, 0.8, fbm3(q * 3.0 + N.y * 5.0)));
    } else if (vT < 1.5) {
      float n = fbm3(q * 2.5);
      col = vTint * (0.65 + 0.6 * n);
      vec2 cq = q * 4.0; vec2 ci = floor(cq); vec2 cf = fract(cq) - 0.5;
      float cr = 0.18 + 0.2 * hash12(ci);
      float crater = smoothstep(cr, cr - 0.06, length(cf)) * step(0.55, hash12(ci + 3.0));
      col *= 1.0 - crater * 0.35;
      col += vec3(0.08) * smoothstep(cr - 0.02, cr, length(cf)) * smoothstep(cr + 0.05, cr, length(cf)) * step(0.55, hash12(ci + 3.0));
      atm = vec3(0.5);
    } else if (vT < 2.5) {
      float n = fbm3(q * 2.0 + 5.0);
      col = mix(vTint, vec3(0.95, 0.98, 1.0), smoothstep(0.45, 0.7, n) + smoothstep(0.75, 0.9, abs(N.y)));
    } else if (vT < 3.5) {
      float n = fbm3(q * 3.0 + uTime * 0.01);
      float crack = smoothstep(0.5, 0.56, n) * smoothstep(0.64, 0.56, n);
      col = vec3(0.12, 0.08, 0.07) * (0.7 + n * 0.6);
      emis = vec3(1.0, 0.42, 0.1) * crack * 2.2;
      atm = vec3(1.0, 0.35, 0.1);
    } else {
      float land = smoothstep(0.52, 0.56, fbm3(q * 1.8 + 11.0));
      col = mix(vTint, vec3(0.25, 0.55, 0.28), land);
      col = mix(col, vec3(1.0), smoothstep(0.6, 0.75, fbm3(q * 4.0 - uTime * 0.006)) * 0.7);
    }
    float ndl = dot(N, uSunDir);
    float lit = smoothstep(-0.12, 0.35, ndl);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 c = col * (0.025 + lit * 1.15) + atm * rim * (0.08 + lit * 0.9) + emis;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const RING_FRAG = /* glsl */ `
  uniform vec3 uSunDir; uniform vec3 uTint;
  varying vec2 vUv; varying vec3 vN;
  ${NOISE_GLSL}
  void main(){
    float r = vUv.x;
    float bands = 0.55 + 0.45 * sin(r * 70.0) * sin(r * 23.0 + 1.0);
    float n = vnoise(vec2(r * 140.0, 0.5));
    float gap = smoothstep(0.42, 0.44, r) * smoothstep(0.5, 0.48, r);
    float a = (0.3 + 0.5 * bands * n) * (1.0 - gap * 0.85) * smoothstep(0.0, 0.06, r) * smoothstep(1.0, 0.9, r);
    float lit = 0.35 + 0.65 * abs(dot(normalize(vN), uSunDir));
    gl_FragColor = vec4(uTint * (0.5 + 0.6 * bands) * lit, a * 0.85);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
function buildPlanets(c) {
  const { rng, U, B, G, far3, cx, cz, span, bounds } = c;
  const midY = (bounds.minY + bounds.maxY) / 2;
  // سیاره‌ها: پخش در دور مسیر با فاصله و ارتفاع گوناگون
  const kinds = [
    [0, '#d8894a'], [1, '#8d8478'], [2, '#7fb6e6'], [3, '#3a2620'], [4, '#1d5f9a'], [0, '#8a6ad8'], [1, '#b58e6a'],
  ];
  const nP = c.q >= 1 ? 7 : c.q > 0.5 ? 6 : 4, a0 = rng() * TAU;
  const pos = [], nor = [], aP = [], tint = [], idx = [];
  const sp = U.sphere.attributes.position, si = U.sphere.index;
  const sphere = (x, y, z, R, type, hex) => {
    const tc = C(hex), base = pos.length / 3;
    for (let k = 0; k < sp.count; k++) {
      const vx = sp.getX(k), vy = sp.getY(k), vz = sp.getZ(k);
      pos.push(x + vx * R, y + vy * R, z + vz * R);
      nor.push(vx, vy, vz);
      aP.push(vx, vy, vz, type);
      tint.push(tc.r, tc.g, tc.b);
    }
    for (let k = 0; k < si.count; k++) idx.push(base + si.getX(k));
  };
  let ringed = null;
  for (let i = 0; i < nP; i++) {
    const [type, hex] = kinds[i];
    const a = a0 + (i / nP) * TAU + (rng() - 0.5) * 0.5;
    const big = i === 0;
    const R = big ? 150 + rng() * 40 : 22 + rng() * rng() * 110;
    const d = big ? span + 700 + rng() * 300 : span + 160 + R * 2 + rng() * 600;
    const x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, y = midY + (big ? 120 + rng() * 120 : (rng() - 0.35) * 260);
    sphere(x, y, z, R, type, hex);
    if (big) ringed = { x, y, z, R };
    // ماه کوچک کنار سیاره‌های بزرگ
    if (big || (R > 70 && rng() < 0.6)) sphere(x + Math.cos(a) * R * 2.4, y + R * 0.5, z - Math.sin(a) * R * 2.4, R * 0.16, 1, '#a8a29a');
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  pg.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 4));
  pg.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  pg.setIndex(idx);
  const sh = c.world.shared;
  const planets = new THREE.Mesh(pg, new THREE.ShaderMaterial({ uniforms: { uSunDir: sh.uSunDir, uTime: sh.uTime }, vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG }));
  planets.frustumCulled = false;
  // حلقهٔ سیارهٔ بزرگ
  let ring = null;
  if (ringed) {
    const rg = new THREE.RingGeometry(1.35, 2.35, 96, 1);
    const ruv = rg.attributes.uv, rp = rg.attributes.position;
    for (let k = 0; k < ruv.count; k++) ruv.setX(k, (Math.hypot(rp.getX(k), rp.getY(k)) - 1.35) / 1.0);
    ring = new THREE.Mesh(rg, new THREE.ShaderMaterial({
      uniforms: { uSunDir: sh.uSunDir, uTint: { value: C('#e8c9a0') } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    ring.position.set(ringed.x, ringed.y, ringed.z);
    ring.scale.setScalar(ringed.R);
    ring.rotation.set(-1.25, 0.35, 0.2);
    ring.frustumCulled = false;
  }
  // کمربند تخته‌سنگ و شناورهای راهنما
  const rockCols = ['#6e665e', '#857a6e', '#5c5650', '#9a8f84', '#6a5e66'];
  const beacon = [C('#ff4a3d'), C('#3de1ff'), C('#ffa63d')], metal = C('#aab4c6'), panel = C('#2b3a5a');
  for (let i = 0, k = 0; i < 230 * c.q && k < 1600; k++) {
    const p = c.path[Math.floor(rng() * c.path.length)];
    const a = rng() * TAU, d = 22 + Math.pow(rng(), 0.7) * 420;
    const s = 0.6 + Math.pow(rng(), 3) * 13;
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, y = p.y + (rng() - 0.5) * (30 + d * 0.35);
    if (!far3(x, y, z, s * 1.4 + 9)) continue;
    i++;
    const rc = rndColor(rockCols, rng, 0.2);
    B.add(s > 5 ? U.rocksHi[i & 1] : U.rocks[i & 3], M(x, y, z, s, s * (0.6 + rng() * 0.5), s * (0.7 + rng() * 0.6), rng() * 6, rng() * 3, rng() * 3), rc, s < 3 ? 5 : 0, rng() * TAU);
    // شناور علمی: جعبهٔ فلزی با صفحهٔ خورشیدی و چراغ چشمک‌زن روی سنگ‌های بزرگ
    if (s > 6 && rng() < 0.35) {
      const by = y + s * 0.62;
      B.add(U.boxC, M(x, by, z, 1.4, 1.4, 1.4, a), metal);
      B.add(U.boxC, M(x, by + 0.2, z, 6, 0.08, 1.6, a), panel, 2, 0.25);
      B.add(U.cyl, M(x, by + 0.7, z, 0.06, 2.2, 0.06), metal);
      G.add(x, by + 3, z, beacon[i % 3], 3.2, 4, 2.2);
    }
  }
  // دروازه‌های حلقوی دور (حلقهٔ نورانی + بدنهٔ فلزی)
  for (let t = 0, made = 0; t < 30 && made < 2; t++) {
    const a = rng() * TAU, d = span * 0.5 + 140 + rng() * 260;
    const x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, y = midY + (rng() - 0.5) * 80, R = 22 + rng() * 20;
    if (!far3(x, y, z, R + 30)) continue;
    made++;
    const yaw = Math.atan2(cx - x, cz - z) + Math.PI / 2 + (rng() - 0.5) * 0.6;
    B.add(U.torus, M(x, y, z, R, R, R * 5, yaw), metal);
    B.add(U.torus, M(x, y, z, R * 0.94, R * 0.94, R * 2, yaw), C('#3de1ff'), 2, 2.4);
    for (let k = 0; k < 6; k++) {
      const ka = (k / 6) * TAU;
      G.add(x + Math.cos(yaw) * Math.cos(ka) * R, y + Math.sin(ka) * R, z - Math.sin(yaw) * Math.cos(ka) * R, C('#3de1ff'), 5, 2, 1.6);
    }
  }
  return [planets, ring];
}

const BUILDERS = { ruins: buildRuins, skycastle: buildSkycastle, planets: buildPlanets };
