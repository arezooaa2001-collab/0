// شخصیت انسانی رویه‌ای با اسکلت (SkinnedMesh) و انیمیشن رویه‌ای: دویدن، پرش، پشتک، سُر، دیواردوی، بالا رفتن، سقوط، جشن
// + لباس بافت‌دار (اطلس مشترک)، حالت چهره (لبخند، تعجب، ناراحتی، پلک زدن)، نگاه به مسیر و جای درست پا روی لبهٔ سکو
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, TAU, smoothstep } from './util.js';
import { TILE, tileUV, fabricMaps } from './cosmetics-fabric.js';

const V3 = THREE.Vector3;
// شاخص مفاصل ژست
const J = { pivot: 0, pelvis: 1, spine: 2, chest: 3, neck: 4, head: 5, armL: 6, elbowL: 7, handL: 8, armR: 9, elbowR: 10, handR: 11, legL: 12, kneeL: 13, footL: 14, legR: 15, kneeR: 16, footR: 17 };
const NJ = 18;
const PY = NJ * 3; // جابجایی عمودی بدن
const PZ = NJ * 3 + 1; // جابجایی جلو
const PLEN = NJ * 3 + 2;

const BONE_DEFS = [
  // name, parent, position
  ['root', -1, [0, 0, 0]],
  ['pivot', 0, [0, 0.95, 0]],
  ['pelvis', 1, [0, 0, 0]],
  ['spine', 2, [0, 0.1, 0]],
  ['chest', 3, [0, 0.2, 0]],
  ['neck', 4, [0, 0.2, 0]],
  ['head', 5, [0, 0.08, 0]],
  ['armL', 4, [0.185, 0.15, 0]],
  ['elbowL', 7, [0, -0.27, 0]],
  ['handL', 8, [0, -0.25, 0]],
  ['armR', 4, [-0.185, 0.15, 0]],
  ['elbowR', 10, [0, -0.27, 0]],
  ['handR', 11, [0, -0.25, 0]],
  ['legL', 2, [0.1, -0.05, 0]],
  ['kneeL', 13, [0, -0.43, 0]],
  ['footL', 14, [0, -0.42, 0]],
  ['legR', 2, [-0.1, -0.05, 0]],
  ['kneeR', 16, [0, -0.43, 0]],
  ['footR', 17, [0, -0.42, 0]],
  // چهره: چشم، ابرو و چهار شکل دهان (با مقیاس استخوان جابه‌جا می‌شوند)
  ['eyeL', 6, [0.042, 0.115, 0.102]],
  ['eyeR', 6, [-0.042, 0.115, 0.102]],
  ['browL', 6, [0.043, 0.146, 0.106]],
  ['browR', 6, [-0.043, 0.146, 0.106]],
  ['mouth', 6, [0, 0.052, 0.116]],
  ['mFlat', 23, [0, 0, 0]],
  ['mSmile', 23, [0, 0, 0]],
  ['mSad', 23, [0, 0, 0]],
  ['mOpen', 23, [0, -0.003, 0]],
  // کولهٔ پیش‌فرض (وقتی وسیلهٔ پشتی دیگری هست جمع می‌شود)
  ['pack', 4, [0, 0.07, -0.135]],
];
const BI = Object.fromEntries(BONE_DEFS.map((b, i) => [b[0], i]));
const STATES = ['idle', 'run', 'air', 'slide', 'wall', 'mantle', 'knock', 'cele', 'hang', 'swing', 'zip', 'grind', 'grap', 'vault', 'roll', 'jet', 'emote'];
const FAST = { mantle: 30, slide: 20, wall: 18, knock: 25, hang: 22, swing: 25, zip: 20, grind: 22, grap: 20, vault: 35, roll: 35, jet: 14, emote: 10, air: 14 };
// حالت‌های چهره: [لبخند، اخم، صاف، دهان باز، بالا رفتن ابرو، بالا رفتن سر داخلی ابرو، اندازهٔ چشم، باز بودن پلک]
const EXPR = {
  neutral: [0, 0, 1, 0, 0, 0, 1, 1],
  smile: [1, 0, 0, 0, 0.004, -0.12, 1, 0.62],
  surprise: [0, 0, 0, 1, 0.013, -0.2, 1.25, 1.12],
  sad: [0, 1, 0, 0, 0.003, 0.45, 0.95, 0.74],
};
const TINY = 1e-3;
// چهرهٔ هر ژست
const EMOTE_FACE = { cry: 'sad', salute: 'neutral', taunt: 'smile' };

function capsule(r, len, radial = 10) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, radial);
  g.translate(0, -len / 2, 0);
  return g;
}
// جعبهٔ گوشه‌گرد اندیس‌دار (همان روش RoundedBoxGeometry ولی بدون تکثیر رأس‌ها)؛ قطعه‌های ریز با تقسیم کمتر
function rbox(w, h, d, r, seg = 2) {
  const ts = seg * 2 + 1, hs = 0.5 / ts;
  r = Math.max(0, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const g = new THREE.BoxGeometry(1, 1, 1, ts, ts, ts);
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  const bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r;
  for (let i = 0; i < p.length; i += 3) {
    const sx = Math.sign(p[i]), sy = Math.sign(p[i + 1]), sz = Math.sign(p[i + 2]);
    let nx = p[i] - sx * hs, ny = p[i + 1] - sy * hs, nz = p[i + 2] - sz * hs;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    p[i] = bx * sx + nx * r; p[i + 1] = by * sy + ny * r; p[i + 2] = bz * sz + nz * r;
    n[i] = nx; n[i + 1] = ny; n[i + 2] = nz;
  }
  return g;
}
// قوس دهان: پایین (لبخند) یا بالا (اخم)
function arcMouth(up, r, arc) {
  const g = new THREE.TorusGeometry(r, 0.0042, 4, 10, arc);
  g.rotateZ((up ? Math.PI / 2 : -Math.PI / 2) - arc / 2);
  g.translate(0, (up ? -1 : 1) * r * Math.cos(arc / 2), 0);
  return g;
}

// هندسهٔ ساخته‌شده برای هر ظاهر (رقبا در هر مرحله دوباره ساخته می‌شوند؛ هندسه فقط یک بار)
const GEO_CACHE = new Map();
// افزونهٔ ظاهر (powers-look.js): مو، کلاه و عینک تازه و درخشش کفش؛ key بخشی از کلید هندسه، build قطعه‌ها را می‌افزاید
export const LOOK_EXT = { key: null, build: null };
const lookKey = (l) => [l.skin, l.shirt, l.pants, l.shoes, l.hair, l.accent, l.hairStyle || 'short', l.hat || 'none', l.backpack !== false].join('|') + (LOOK_EXT.key ? LOOK_EXT.key(l) : '');
// هندسهٔ ظاهری که دیگر هیچ شخصیتی ندارد از حافظه پاک شود (رنگ‌های میانی سازندهٔ شخصیت)
export function forgetLook(look) {
  const k = lookKey(look), g = GEO_CACHE.get(k);
  if (g && g.refs <= 0) GEO_CACHE.delete(k);
}

function buildGeometry(look, world) {
  const C = (h) => new THREE.Color(h);
  const skin = C(look.skin), shirt = C(look.shirt), pants = C(look.pants), shoes = C(look.shoes), hair = C(look.hair), accent = C(look.accent);
  const dark = C('#15161c');
  const lips = skin.clone().lerp(C('#a0404a'), 0.3).multiplyScalar(0.7);
  const parts = [], glow = [];
  const add = (bone, geo, color, mtx, tile = TILE.plain, list = parts) => list.push({ bone: BI[bone], geo, color, mtx, tile });
  const G = (bone, geo, color, mtx) => add(bone, geo, color, mtx, 0, glow);
  const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));

  // لگن و شورت
  add('pelvis', rbox(0.31, 0.18, 0.2, 0.06), pants, T(0, -0.03, 0), TILE.denim);
  add('pelvis', rbox(0.3, 0.035, 0.2, 0.015, 1), dark, T(0, 0.05, 0), TILE.canvas); // کمربند
  // تنه
  add('spine', rbox(0.29, 0.23, 0.18, 0.07), shirt, T(0, 0.1, 0), TILE.knit);
  add('chest', rbox(0.37, 0.27, 0.21, 0.08), shirt, T(0, 0.1, 0.005), TILE.knit);
  add('chest', rbox(0.2, 0.08, 0.06, 0.02, 1), shirt.clone().multiplyScalar(0.8), T(0, 0.2, -0.1), TILE.rib); // یقه پشت (کلاه هودی)
  add('chest', new THREE.PlaneGeometry(0.075, 0.075), shirt, T(0, 0.115, 0.1115), TILE.logo); // آرم سینه
  G('chest', rbox(0.012, 0.24, 0.222, 0.005, 1), accent, T(0.1, 0.08, 0.005)); // نوار نورانی باریک (کمی بیرون‌تر از سطح سینه)
  G('chest', rbox(0.012, 0.24, 0.222, 0.005, 1), accent, T(-0.1, 0.08, 0.005));
  // بند هودی
  for (const s of [1, -1]) add('chest', capsule(0.006, 0.07, 5), C('#f2f2f2'), T(0.056 * s, 0.205, 0.108, -0.12, 0, 0), TILE.plain);
  if (look.backpack !== false) add('pack', rbox(0.22, 0.24, 0.09, 0.04), dark.clone().lerp(shirt, 0.3), T(0, 0, 0), TILE.canvas);
  // گردن و سر
  add('neck', new THREE.CylinderGeometry(0.048, 0.055, 0.12, 10), skin, T(0, 0.04, 0), TILE.skin);
  add('head', new THREE.SphereGeometry(0.118, 20, 16), skin, T(0, 0.105, 0.005, 0, 0, 0, 0.94, 1.08, 1), TILE.skin);
  add('head', new THREE.SphereGeometry(0.03, 8, 6), skin, T(0.112, 0.1, -0.005, 0, 0, 0, 0.5, 1, 0.8), TILE.skin); // گوش
  add('head', new THREE.SphereGeometry(0.03, 8, 6), skin, T(-0.112, 0.1, -0.005, 0, 0, 0, 0.5, 1, 0.8), TILE.skin);
  add('head', new THREE.SphereGeometry(0.018, 8, 6), skin.clone().multiplyScalar(0.95), T(0, 0.085, 0.118), TILE.skin); // بینی
  for (const s of ['L', 'R']) {
    add('eye' + s, new THREE.SphereGeometry(0.019, 10, 8), dark, T(0, 0, 0, 0, 0, 0, 1, 1.25, 0.6), TILE.eye); // چشم
    G('eye' + s, new THREE.SphereGeometry(0.0065, 6, 4), C('#ffffff'), T(0.005, 0.007, 0.01));
    add('brow' + s, rbox(0.035, 0.008, 0.01, 0.003, 1), hair, T(0, 0, 0, 0, 0, s === 'L' ? -0.12 : 0.12), TILE.hair); // ابرو
  }
  add('mFlat', rbox(0.04, 0.007, 0.01, 0.003, 1), lips, T(0, 0, 0)); // دهان
  add('mSmile', arcMouth(false, 0.024, 2.2), lips, T(0, 0, 0));
  add('mSad', arcMouth(true, 0.03, 1.5), lips, T(0, 0, 0));
  add('mOpen', new THREE.SphereGeometry(0.016, 10, 8), C('#3b1014'), T(0, 0, 0, 0, 0, 0, 0.78, 1, 0.45));
  // مو
  const hs = look.hairStyle || 'short';
  add('head', new THREE.SphereGeometry(0.126, 18, 12, 0, TAU, 0, Math.PI * 0.48), hair, T(0, 0.118, -0.006, -0.45, 0, 0, 0.98, 1.1, 1.05), TILE.hair);
  if (hs === 'spiky') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      add('head', new THREE.ConeGeometry(0.035, 0.09, 6), hair, T(Math.sin(a) * 0.06, 0.225, Math.cos(a) * 0.05 - 0.02, Math.cos(a) * 0.6 - 0.3, 0, -Math.sin(a) * 0.6), TILE.hair);
    }
  } else if (hs === 'ponytail') {
    add('head', capsule(0.035, 0.16), hair, T(0, 0.16, -0.12, 0.5, 0, 0), TILE.hair);
    G('head', new THREE.TorusGeometry(0.03, 0.01, 6, 12), accent, T(0, 0.17, -0.12, 1.2, 0, 0));
  } else if (hs === 'bun') {
    add('head', new THREE.SphereGeometry(0.06, 12, 10), hair, T(0, 0.24, -0.05), TILE.hair);
  } else if (hs === 'messy') {
    for (let i = 0; i < 6; i++) add('head', new THREE.SphereGeometry(0.045, 8, 6), hair, T((i % 3 - 1) * 0.06, 0.2 + (i % 2) * 0.02, -0.02 - Math.floor(i / 3) * 0.05), TILE.hair);
  }
  if (look.hat === 'cap') {
    add('head', new THREE.SphereGeometry(0.13, 16, 10, 0, TAU, 0, Math.PI * 0.5), accent.clone().lerp(shirt, 0.5), T(0, 0.13, 0, -0.22), TILE.canvas);
    add('head', rbox(0.2, 0.015, 0.11, 0.006, 1), accent.clone().lerp(shirt, 0.5), T(0, 0.163, 0.13, -0.2), TILE.canvas);
  } else if (look.hat === 'beanie') {
    add('head', new THREE.SphereGeometry(0.132, 16, 10, 0, TAU, 0, Math.PI * 0.52), accent.clone().multiplyScalar(0.6), T(0, 0.13, -0.005, -0.15, 0, 0, 1, 1.12, 1), TILE.rib);
    add('head', new THREE.TorusGeometry(0.12, 0.022, 8, 24), accent.clone().multiplyScalar(0.5), T(0, 0.135, -0.01, Math.PI / 2 - 0.15), TILE.rib);
    add('head', new THREE.SphereGeometry(0.035, 8, 6), accent, T(0, 0.275, -0.04), TILE.rib);
  } else if (look.hat === 'headphones') {
    add('head', new THREE.TorusGeometry(0.13, 0.014, 6, 24, Math.PI), dark, T(0, 0.12, 0), TILE.metal);
    add('head', new THREE.CylinderGeometry(0.045, 0.045, 0.035, 14), dark, T(0.122, 0.1, 0, 0, 0, Math.PI / 2), TILE.metal);
    add('head', new THREE.CylinderGeometry(0.045, 0.045, 0.035, 14), dark, T(-0.122, 0.1, 0, 0, 0, Math.PI / 2), TILE.metal);
    G('head', new THREE.TorusGeometry(0.035, 0.006, 6, 16), accent, T(0.142, 0.1, 0, 0, Math.PI / 2, 0));
    G('head', new THREE.TorusGeometry(0.035, 0.006, 6, 16), accent, T(-0.142, 0.1, 0, 0, Math.PI / 2, 0));
  }
  if (LOOK_EXT.build) LOOK_EXT.build(look, { add, G, T, capsule, rbox, skin, shirt, pants, shoes, hair, accent, dark });
  // دست‌ها
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    add('arm' + s, new THREE.SphereGeometry(0.062, 12, 8), shirt, T(0, -0.01, 0), TILE.knit); // شانه
    add('arm' + s, capsule(0.056, 0.21), shirt, T(0, -0.015, 0), TILE.sleeve);
    add('elbow' + s, capsule(0.047, 0.19), skin, T(0, -0.01, 0), TILE.skin);
    G('elbow' + s, new THREE.CylinderGeometry(0.052, 0.052, 0.045, 12), accent, T(0, -0.2, 0)); // مچ‌بند
    add('hand' + s, rbox(0.07, 0.085, 0.04, 0.018), skin, T(0, -0.045, 0.006), TILE.skin);
    add('hand' + s, capsule(0.014, 0.035, 6), skin, T(-0.03 * sg, -0.02, 0.025, 0.4, 0, -0.6 * sg), TILE.skin);
    // پاها
    add('leg' + s, capsule(0.079, 0.35), pants, T(0, -0.02, 0), TILE.denim);
    add('knee' + s, capsule(0.063, 0.33), pants, T(0, -0.01, 0), TILE.denim);
    add('knee' + s, new THREE.SphereGeometry(0.06, 10, 8), pants.clone().multiplyScalar(0.8), T(0, 0, 0.02), TILE.canvas); // زانوبند
    add('foot' + s, rbox(0.1, 0.085, 0.25, 0.035), shoes, T(0, -0.012, 0.05), TILE.shoe);
    G('foot' + s, rbox(0.105, 0.022, 0.255, 0.01, 1), accent, T(0, -0.055, 0.05)); // کفی نورانی
    add('foot' + s, rbox(0.102, 0.03, 0.08, 0.012, 1), dark, T(0, 0.012, -0.045), TILE.sole);
  }

  const uvt = [0, 0];
  const assemble = (list, withUV) => {
    const geos = [];
    for (const pt of list) {
      const g = pt.geo;
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(withUV && k === 'uv')) g.deleteAttribute(k);
      const n = g.attributes.position.count;
      if (withUV) {
        const uv = g.attributes.uv;
        for (let i = 0; i < n; i++) {
          tileUV(pt.tile, uv.getX(i), uv.getY(i), uvt);
          uv.setXY(i, uvt[0], uvt[1]);
        }
      }
      g.applyMatrix4(world[pt.bone].clone().multiply(pt.mtx));
      const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        col[i * 3] = pt.color.r; col[i * 3 + 1] = pt.color.g; col[i * 3 + 2] = pt.color.b;
        si[i * 4] = pt.bone;
        sw[i * 4] = 1;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      geos.push(g);
    }
    const m = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    return m;
  };
  return { body: assemble(parts, true), glow: assemble(glow, false), refs: 0 };
}

export class Character {
  constructor(look, opts = {}) {
    this.look = look;
    this.opts = opts;
    this.root = new THREE.Group();
    this.build(look);
    this.phase = Math.random() * TAU;
    this.t = Math.random() * 10;
    this.w = {};
    this.tgt = {};
    for (const k of STATES) { this.w[k] = 0; this.tgt[k] = 0; }
    this.w.idle = 1;
    this.trickT = -1;
    this.emoteT = -1;
    this.flipT = -1;
    this.landT = 0;
    this.landAmt = 0;
    this.lead = 1;
    this.prevGrounded = true;
    this.knockRot = new V3();
    this.waveT = -1;
    this.pose = new Float32Array(PLEN);
    this.cur = new Float32Array(PLEN);
    this.tmp = new Float32Array(PLEN);
    this.stepCb = null;
    // رویدادهای حرکتی برای افکت‌های ظاهری: (نوع، مقدار) با نوع 'jump' | 'land' | 'flip' | 'trick'
    this.actionCb = null;
    this.lastStepPhase = 0;
    this.S = null; // آخرین وضعیت داده‌شده به update
    // چهره
    this.expr = 'neutral';
    this.exprT = 0;
    this.face = EXPR.neutral.slice();
    this.blinkT = 1 + Math.random() * 3;
    // نگاه (نسبت به بدن) و جای پا روی لبه
    this.gaze = { yaw: 0, pitch: 0, ty: 0, tp: 0 };
    this.ground = null;
    this.foot = new Float32Array(6); // تصحیح هموار‌شده: جابجایی بدن (x,z)، پای چپ (x,z)، پای راست (x,z) در فضای محلی
    this.footT = new Float32Array(6);
    this.applyFace(1);
    if (opts.scarf) this.buildScarf(look.accent);
  }

  build(look) {
    const bones = BONE_DEFS.map(([name]) => {
      const b = new THREE.Bone();
      b.name = name;
      return b;
    });
    BONE_DEFS.forEach(([, parent, p], i) => {
      bones[i].position.set(...p);
      if (parent >= 0) bones[parent].add(bones[i]);
    });
    this.bones = bones;
    this.key = lookKey(look);
    let geo = GEO_CACHE.get(this.key);
    if (!geo) {
      // ماتریس جهانی هر استخوان در حالت ایستاده
      const world = [];
      BONE_DEFS.forEach(([, parent, p], i) => {
        const m = new THREE.Matrix4().makeTranslation(...p);
        world[i] = parent >= 0 ? world[parent].clone().multiply(m) : m;
      });
      geo = buildGeometry(look, world);
      GEO_CACHE.set(this.key, geo);
    }
    geo.refs++;
    this.geo = geo;
    const maps = (this.maps = fabricMaps());
    this.accentGlow = new THREE.Color(look.accent).multiplyScalar(1.3);
    this.mat = maps
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.02, map: maps.map, roughnessMap: maps.roughnessMap, emissiveMap: maps.emissiveMap, emissive: this.accentGlow })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04 });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) });
    this.body = new THREE.SkinnedMesh(geo.body, this.mat);
    this.body.add(bones[0]);
    this.skeleton = new THREE.Skeleton(bones);
    this.body.bind(this.skeleton);
    this.glow = new THREE.SkinnedMesh(geo.glow, this.glowMat);
    this.glow.bind(this.skeleton, this.body.matrixWorld);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    this.glow.frustumCulled = false;
    this.root.add(this.body, this.glow);
    this.jointBones = [
      bones[BI.pivot], bones[BI.pelvis], bones[BI.spine], bones[BI.chest], bones[BI.neck], bones[BI.head],
      bones[BI.armL], bones[BI.elbowL], bones[BI.handL], bones[BI.armR], bones[BI.elbowR], bones[BI.handR],
      bones[BI.legL], bones[BI.kneeL], bones[BI.footL], bones[BI.legR], bones[BI.kneeR], bones[BI.footR],
    ];
    this.faceBones = ['eyeL', 'eyeR', 'browL', 'browR', 'mFlat', 'mSmile', 'mSad', 'mOpen'].map((n) => bones[BI[n]]);
    this.browY = BONE_DEFS[BI.browL][2][1];
  }

  buildScarf(color) {
    const N = 10;
    this.scarfN = N;
    this.scarfPts = Array.from({ length: N }, () => new V3());
    this.scarfPrev = Array.from({ length: N }, () => new V3());
    this.scarfInit = false;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 2 * 3);
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const uv = new Float32Array(N * 2 * 2);
    for (let i = 0; i < N; i++) { uv[i * 4] = 0; uv[i * 4 + 1] = i / (N - 1); uv[i * 4 + 2] = 1; uv[i * 4 + 3] = i / (N - 1); }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.scarfMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), emissive: new THREE.Color(color), emissiveIntensity: 0.5, side: THREE.DoubleSide, roughness: 0.7 });
    this.scarf = new THREE.Mesh(geo, this.scarfMat);
    this.scarf.frustumCulled = false;
    this.scarf.castShadow = true;
  }

  // موقعیت جهانی سر (برای برچسب نام)
  headWorld(out) {
    return this.bones[BI.head].getWorldPosition(out);
  }
  boneWorld(name, out) {
    return this.bones[BI[name]].getWorldPosition(out);
  }
  bone(name) {
    return this.bones[BI[name]];
  }
  triggerFlip() {
    this.flipT = 0;
    if (this.actionCb) this.actionCb('flip', 0);
  }
  // حرکت نمایشی: front | back | spin | side
  trick(kind, dur = 0.5) {
    this.trickKind = kind;
    this.trickT = 0;
    this.trickDur = dur;
    if (this.actionCb) this.actionCb('trick', kind);
  }
  emote(anim, dur = 2.4) {
    this.emoteAnim = anim;
    this.emoteT = 0;
    this.emoteDur = dur;
    this.setExpression(EMOTE_FACE[anim] || 'smile', dur);
  }
  triggerLand(impact) {
    this.landT = 1;
    this.landAmt = clamp(impact, 0.15, 1);
    if (this.actionCb) this.actionCb('land', this.landAmt);
  }
  wave() {
    this.waveT = 0;
  }
  // حالت چهره برای چند ثانیه: neutral | smile | surprise | sad (ثانیه ≤ ۰ یعنی تا دستور بعدی)
  setExpression(name, seconds = 2.5) {
    this.expr = EXPR[name] ? name : 'neutral';
    this.exprT = seconds > 0 ? seconds : Infinity;
  }
  get expression() {
    return this.expr;
  }
  // جهت نگاه نسبت به بدن (رادیان): چرخش افقی و بالا/پایین؛ نرم و محدود اعمال می‌شود
  lookAt(yaw, pitch = 0) {
    this.gaze.ty = clamp(yaw || 0, -0.75, 0.75);
    this.gaze.tp = clamp(pitch || 0, -0.5, 0.35);
  }
  // سکوی زیر پا (برخورددهندهٔ بازی: جعبه با cx,cz,hx,hz,cos,sin یا استوانه با r) تا پا روی هوا نماند؛ null = خاموش
  setGround(col) {
    this.ground = col && col.solid ? col : null;
  }
  // کولهٔ پیش‌فرض پشت شخصیت
  setPack(visible) {
    this.bones[BI.pack].scale.setScalar(visible ? 1 : TINY);
  }

  // ---------- ژست‌ها ----------
  setJ(P, j, x, y = 0, z = 0) {
    P[j * 3] = x; P[j * 3 + 1] = y; P[j * 3 + 2] = z;
  }
  poseIdle(P) {
    const t = this.t;
    const br = Math.sin(t * 1.9);
    this.setJ(P, J.spine, 0.03 + br * 0.012);
    this.setJ(P, J.chest, 0.02 + br * 0.02, Math.sin(t * 0.5) * 0.05);
    this.setJ(P, J.pelvis, 0, 0, Math.sin(t * 0.6) * 0.035);
    this.setJ(P, J.head, -0.02 + Math.sin(t * 0.7) * 0.04, Math.sin(t * 0.33) * 0.35 * smoothstep(0.3, 1, Math.sin(t * 0.21)), 0);
    this.setJ(P, J.armL, 0.06 + br * 0.02, 0.1, 0.12 + br * 0.015);
    this.setJ(P, J.armR, 0.06 + br * 0.02, -0.1, -0.12 - br * 0.015);
    this.setJ(P, J.elbowL, -0.25);
    this.setJ(P, J.elbowR, -0.25);
    this.setJ(P, J.handL, 0, 0, 0.1);
    this.setJ(P, J.handR, 0, 0, -0.1);
    const sh = Math.sin(t * 0.6) * 0.03;
    this.setJ(P, J.legL, -0.04, 0.05, 0.04 + sh);
    this.setJ(P, J.legR, 0.02, -0.05, -0.04 + sh);
    this.setJ(P, J.kneeL, 0.08);
    this.setJ(P, J.kneeR, 0.04);
    this.setJ(P, J.footL, -0.04, 0, -0.04 - sh);
    this.setJ(P, J.footR, -0.02, 0, 0.04 - sh);
    P[PY] = -0.01 + br * 0.004;
  }
  poseRun(P, k, sn, phase, lean) {
    const s = Math.sin(phase), c = Math.cos(phase);
    const legs = [[J.legL, J.kneeL, J.footL, 1, s, c], [J.legR, J.kneeR, J.footR, -1, -s, -c]];
    for (const [leg, knee, foot, sg, ls, lc] of legs) {
      this.setJ(P, leg, -ls * 0.92 * k - 0.1 * k, 0, 0.035 * sg);
      const swing = Math.pow(Math.max(0, Math.cos(phase * (sg > 0 ? 1 : 1) + (sg > 0 ? 0.35 : Math.PI + 0.35))), 1.3);
      this.setJ(P, knee, k * (0.22 + 1.45 * swing + 0.22 * Math.max(0, -lc)));
      this.setJ(P, foot, k * (0.5 * Math.pow(Math.max(0, -ls), 2) - 0.32 * Math.max(0, lc)));
    }
    this.setJ(P, J.armL, s * 0.9 * k - 0.1, -0.08 * k, 0.12 + 0.05 * k);
    this.setJ(P, J.armR, -s * 0.9 * k - 0.1, 0.08 * k, -0.12 - 0.05 * k);
    this.setJ(P, J.elbowL, -(1.15 - 0.4 * s) * Math.min(1, 0.5 + k * 0.6));
    this.setJ(P, J.elbowR, -(1.15 + 0.4 * s) * Math.min(1, 0.5 + k * 0.6));
    this.setJ(P, J.handL, -0.2, 0, 0.15);
    this.setJ(P, J.handR, -0.2, 0, -0.15);
    this.setJ(P, J.pelvis, 0, -s * 0.2 * k, c * 0.04 * k);
    const spineLean = 0.06 + 0.24 * sn + lean;
    this.setJ(P, J.spine, spineLean, s * 0.08 * k);
    this.setJ(P, J.chest, 0.04 * sn, s * 0.22 * k);
    this.setJ(P, J.neck, -spineLean * 0.35);
    this.setJ(P, J.head, -spineLean * 0.3 + Math.abs(c) * 0.03 * k, -s * 0.12 * k);
    P[PY] = -0.035 * k - 0.065 * k * Math.abs(c) + 0.02 * k;
    P[PZ] = 0;
  }
  poseAir(P, vy) {
    const t = this.t;
    const rise = smoothstep(-6, 3, vy);
    const ld = this.lead;
    const [lead, leadK, trail, trailK] = ld > 0 ? [J.legL, J.kneeL, J.legR, J.kneeR] : [J.legR, J.kneeR, J.legL, J.kneeL];
    // بالا رفتن: حالت گام بلند
    const fallMix = 1 - rise;
    const bike = Math.sin(t * 9);
    this.setJ(P, lead, lerp(-0.4 - bike * 0.5, -1.0, rise), 0, 0.05 * ld);
    this.setJ(P, leadK, lerp(0.9 + bike * 0.4, 1.35, rise));
    this.setJ(P, trail, lerp(0.15 + bike * 0.5, 0.42, rise), 0, -0.05 * ld);
    this.setJ(P, trailK, lerp(0.9 - bike * 0.3, 0.75, rise));
    this.setJ(P, J.footL, 0.25);
    this.setJ(P, J.footR, 0.25);
    const flail = Math.sin(t * 13) * 0.35 * fallMix;
    const armFwd = ld > 0 ? J.armR : J.armL;
    const armBack = ld > 0 ? J.armL : J.armR;
    const fwdSide = armFwd === J.armL ? 1 : -1;
    this.setJ(P, armFwd, lerp(-0.5, -1.45, rise), 0, fwdSide * lerp(1.3 + flail, 0.2, rise));
    this.setJ(P, armBack, lerp(-0.4, 0.75, rise), 0, -fwdSide * lerp(1.3 - flail, 0.3, rise));
    this.setJ(P, J.elbowL, lerp(-0.4, -0.7, rise));
    this.setJ(P, J.elbowR, lerp(-0.4, -0.7, rise));
    this.setJ(P, J.spine, lerp(-0.12, 0.28, rise));
    this.setJ(P, J.chest, lerp(-0.05, 0.08, rise), (ld > 0 ? 1 : -1) * 0.18 * rise);
    this.setJ(P, J.head, lerp(0.25, -0.12, rise));
    P[PY] = lerp(0.05, 0.08, rise);
  }
  poseSlide(P) {
    this.setJ(P, J.pivot, -0.78, 0, 0.08);
    this.setJ(P, J.legL, -1.05, 0, 0.08);
    this.setJ(P, J.kneeL, 0.12);
    this.setJ(P, J.footL, -0.35);
    this.setJ(P, J.legR, -0.15, 0, -0.18);
    this.setJ(P, J.kneeR, 2.0);
    this.setJ(P, J.footR, 0.4);
    this.setJ(P, J.armR, 0.85, 0, -0.55);
    this.setJ(P, J.elbowR, -0.15);
    this.setJ(P, J.armL, -1.0, 0, 0.45);
    this.setJ(P, J.elbowL, -0.9);
    this.setJ(P, J.spine, 0.2);
    this.setJ(P, J.chest, 0.15, 0.15);
    this.setJ(P, J.head, 0.55, 0.1);
    P[PY] = -0.5;
    P[PZ] = -0.05;
  }
  poseWall(P, phase, side) {
    this.poseRun(P, 1.15, 1, phase, 0.05);
    this.setJ(P, J.pivot, 0, 0, side * 0.62);
    const arm = side > 0 ? J.armL : J.armR;
    this.setJ(P, arm, -0.5, 0, side * 1.25);
    this.setJ(P, side > 0 ? J.elbowL : J.elbowR, -0.25);
    this.setJ(P, J.head, -0.1, 0, -side * 0.35);
  }
  poseMantle(P, m) {
    const up = smoothstep(0, 0.6, m);
    this.setJ(P, J.armL, lerp(-2.9, -0.6, up), 0, 0.2);
    this.setJ(P, J.armR, lerp(-2.9, -0.6, up), 0, -0.2);
    this.setJ(P, J.elbowL, lerp(-0.2, -1.3, up));
    this.setJ(P, J.elbowR, lerp(-0.2, -1.3, up));
    this.setJ(P, J.legL, lerp(-0.3, -1.5, m), 0, 0.1);
    this.setJ(P, J.kneeL, lerp(0.6, 2.1, m));
    this.setJ(P, J.legR, lerp(0.2, -0.4, m), 0, -0.1);
    this.setJ(P, J.kneeR, lerp(0.4, 1.2, m));
    this.setJ(P, J.spine, lerp(0.1, 0.7, up));
    this.setJ(P, J.head, lerp(-0.4, 0.1, m));
    P[PY] = lerp(-0.1, -0.35, up);
    P[PZ] = lerp(-0.15, 0.05, m);
  }
  poseKnock(P) {
    const t = this.t;
    this.setJ(P, J.armL, -1.2 + Math.sin(t * 15) * 0.5, 0, 1.6);
    this.setJ(P, J.armR, -1.2 + Math.cos(t * 14) * 0.5, 0, -1.6);
    this.setJ(P, J.legL, -0.8 + Math.sin(t * 12) * 0.6, 0, 0.4);
    this.setJ(P, J.legR, -0.2 + Math.cos(t * 11) * 0.6, 0, -0.4);
    this.setJ(P, J.kneeL, 1.2);
    this.setJ(P, J.kneeR, 0.8);
    this.setJ(P, J.spine, -0.3);
    this.setJ(P, J.head, 0.4);
  }
  poseCele(P) {
    const t = this.t;
    const hop = Math.abs(Math.sin(t * 5.2));
    this.setJ(P, J.armL, -2.6 + Math.sin(t * 10.4) * 0.35, 0, 0.35);
    this.setJ(P, J.armR, -2.6 + Math.cos(t * 10.4) * 0.35, 0, -0.35);
    this.setJ(P, J.elbowL, -0.5 - Math.max(0, Math.sin(t * 10.4)) * 0.8);
    this.setJ(P, J.elbowR, -0.5 - Math.max(0, Math.cos(t * 10.4)) * 0.8);
    this.setJ(P, J.legL, -0.25 * (1 - hop), 0, 0.12);
    this.setJ(P, J.legR, -0.25 * (1 - hop), 0, -0.12);
    this.setJ(P, J.kneeL, 0.55 * (1 - hop));
    this.setJ(P, J.kneeR, 0.55 * (1 - hop));
    this.setJ(P, J.chest, -0.1, Math.sin(t * 2.6) * 0.3);
    this.setJ(P, J.head, -0.3, Math.sin(t * 2.6) * 0.25);
    P[PY] = hop * 0.22 - 0.06;
  }

  poseHang(P, shimmy) {
    const t = this.t;
    const sw = Math.sin(t * 6) * shimmy;
    this.setJ(P, J.armL, -2.95 + sw * 0.15, 0, 0.32 - sw * 0.1);
    this.setJ(P, J.armR, -2.95 - sw * 0.15, 0, -0.32 - sw * 0.1);
    this.setJ(P, J.elbowL, -0.25);
    this.setJ(P, J.elbowR, -0.25);
    this.setJ(P, J.spine, 0.12);
    this.setJ(P, J.head, -0.35);
    const dang = Math.sin(t * 1.7) * 0.08;
    this.setJ(P, J.legL, 0.1 + dang + sw * 0.2, 0, 0.06);
    this.setJ(P, J.legR, -0.05 - dang - sw * 0.2, 0, -0.06);
    this.setJ(P, J.kneeL, 0.35);
    this.setJ(P, J.kneeR, 0.5);
    this.setJ(P, J.footL, 0.4);
    this.setJ(P, J.footR, 0.4);
    P[PY] = 0;
  }
  poseSwing(P, theta) {
    this.setJ(P, J.pivot, -theta * 0.9, 0, 0);
    this.setJ(P, J.armL, -3.0, 0, 0.18);
    this.setJ(P, J.armR, -3.0, 0, -0.18);
    this.setJ(P, J.elbowL, -0.1);
    this.setJ(P, J.elbowR, -0.1);
    const k = Math.max(0, theta);
    this.setJ(P, J.legL, -0.4 - k * 0.8, 0, 0.05);
    this.setJ(P, J.legR, -0.3 - k * 0.8, 0, -0.05);
    this.setJ(P, J.kneeL, 0.3 + Math.max(0, -theta) * 1.2);
    this.setJ(P, J.kneeR, 0.4 + Math.max(0, -theta) * 1.2);
    this.setJ(P, J.spine, -0.1 + k * 0.3);
    this.setJ(P, J.head, -0.2);
  }
  poseZip(P) {
    const t = this.t;
    this.setJ(P, J.armR, -2.9, 0, -0.08);
    this.setJ(P, J.elbowR, -0.2);
    this.setJ(P, J.armL, -2.6, 0, 0.35);
    this.setJ(P, J.elbowL, -0.6);
    this.setJ(P, J.legL, -0.7 + Math.sin(t * 3) * 0.1, 0, 0.1);
    this.setJ(P, J.legR, -0.5, 0, -0.1);
    this.setJ(P, J.kneeL, 1.0);
    this.setJ(P, J.kneeR, 0.7);
    this.setJ(P, J.spine, 0.15);
    this.setJ(P, J.chest, 0, 0.25);
    this.setJ(P, J.head, -0.15, -0.2);
  }
  // سُر روی ریل: بدن نیم‌رخ، زانوها خم، دست‌ها باز برای تعادل، سر رو به جلو
  poseGrind(P) {
    const w = Math.sin(this.t * 3.3) * 0.07;
    this.setJ(P, J.pivot, 0.04, 1.2, w);
    this.setJ(P, J.spine, 0.22);
    this.setJ(P, J.chest, 0.06, -0.45);
    this.setJ(P, J.neck, 0, -0.35);
    this.setJ(P, J.head, -0.12, -0.4);
    this.setJ(P, J.legL, -0.8, 0, 0.32);
    this.setJ(P, J.kneeL, 1.45);
    this.setJ(P, J.footL, -0.62);
    this.setJ(P, J.legR, -0.8, 0, -0.32);
    this.setJ(P, J.kneeR, 1.45);
    this.setJ(P, J.footR, -0.62);
    this.setJ(P, J.armL, -0.25 + w, 0, 1.2);
    this.setJ(P, J.armR, -0.25 - w, 0, -1.2);
    this.setJ(P, J.elbowL, -0.35);
    this.setJ(P, J.elbowR, -0.35);
    P[PY] = -0.3;
  }
  poseGrapple(P) {
    const t = this.t;
    this.setJ(P, J.armR, -2.8, 0, -0.1);
    this.setJ(P, J.elbowR, -0.15);
    this.setJ(P, J.armL, -0.6 + Math.sin(t * 5) * 0.2, 0, 0.9);
    this.setJ(P, J.elbowL, -0.7);
    this.setJ(P, J.legL, -0.9, 0, 0.1);
    this.setJ(P, J.kneeL, 1.4);
    this.setJ(P, J.legR, 0.2, 0, -0.1);
    this.setJ(P, J.kneeR, 0.6);
    this.setJ(P, J.spine, 0.1);
    this.setJ(P, J.head, -0.3);
  }
  poseVault(P, k) {
    const a = Math.sin(k * Math.PI);
    this.setJ(P, J.armL, -1.2, 0, 0.3 + a * 0.4);
    this.setJ(P, J.elbowL, -0.1);
    this.setJ(P, J.armR, -0.6 - a * 0.6, 0, -0.5);
    this.setJ(P, J.elbowR, -0.6);
    this.setJ(P, J.legL, -1.4 * a - 0.2, 0, -0.6 * a);
    this.setJ(P, J.legR, -1.1 * a - 0.1, 0, -0.5 * a);
    this.setJ(P, J.kneeL, 0.5 + a * 1.2);
    this.setJ(P, J.kneeR, 0.6 + a * 1.4);
    this.setJ(P, J.pivot, 0, 0, 0.45 * a);
    this.setJ(P, J.spine, 0.35);
    P[PY] = -0.05;
  }
  poseRoll(P, k) {
    // پاها در شکم جمع، دست‌ها دور زانو
    this.setJ(P, J.legL, -1.9, 0, 0.1);
    this.setJ(P, J.legR, -1.8, 0, -0.1);
    this.setJ(P, J.kneeL, 2.3);
    this.setJ(P, J.kneeR, 2.3);
    this.setJ(P, J.armL, -1.1, 0, 0.2);
    this.setJ(P, J.armR, -1.1, 0, -0.2);
    this.setJ(P, J.elbowL, -1.6);
    this.setJ(P, J.elbowR, -1.6);
    this.setJ(P, J.spine, 0.8);
    this.setJ(P, J.head, 0.6);
    P[PY] = -0.5;
  }
  poseJet(P) {
    const t = this.t;
    this.setJ(P, J.armL, 0.3, 0, 0.5 + Math.sin(t * 8) * 0.05);
    this.setJ(P, J.armR, 0.3, 0, -0.5 - Math.sin(t * 8) * 0.05);
    this.setJ(P, J.elbowL, -0.3);
    this.setJ(P, J.elbowR, -0.3);
    this.setJ(P, J.legL, 0.15 + Math.sin(t * 4) * 0.1, 0, 0.05);
    this.setJ(P, J.legR, 0.05 - Math.sin(t * 4) * 0.1, 0, -0.05);
    this.setJ(P, J.kneeL, 0.5);
    this.setJ(P, J.kneeR, 0.4);
    this.setJ(P, J.footL, 0.5);
    this.setJ(P, J.footR, 0.5);
    this.setJ(P, J.spine, 0.25);
    this.setJ(P, J.head, -0.2);
  }
  poseEmote(P, anim, k) {
    const t = this.t;
    const s1 = Math.sin(t * 7), c1 = Math.cos(t * 7);
    this.poseIdle(P);
    const A = (j, x, y, z) => this.setJ(P, j, x, y, z);
    switch (anim) {
      case 'wave': A(J.armR, -0.3, 0, -2.6); A(J.elbowR, -0.3, 0, s1 * 0.6); break;
      case 'dance1': A(J.pivot, 0, s1 * 0.25, 0); A(J.armL, -1.5 + s1, 0, 0.6); A(J.armR, -1.5 - s1, 0, -0.6); A(J.legL, -0.3 * Math.max(0, s1), 0, 0.1); A(J.legR, -0.3 * Math.max(0, -s1), 0, -0.1); P[PY] = Math.abs(s1) * 0.08 - 0.04; break;
      case 'dance2': A(J.pelvis, 0, 0, s1 * 0.2); A(J.chest, 0, c1 * 0.4, 0); A(J.armL, -2.8, 0, 0.2 + s1 * 0.3); A(J.armR, -0.2, 0, -0.4); A(J.elbowR, -1.6); A(J.kneeL, 0.3 + s1 * 0.3); A(J.kneeR, 0.3 - s1 * 0.3); P[PY] = -0.06; break;
      case 'clap': A(J.armL, -1.3, 0.5 + Math.abs(s1) * 0.3, 0); A(J.armR, -1.3, -0.5 - Math.abs(s1) * 0.3, 0); A(J.elbowL, -1.0); A(J.elbowR, -1.0); break;
      case 'laugh': A(J.spine, 0.35 + Math.abs(s1) * 0.15); A(J.head, 0.3); A(J.armL, -0.4, 0, 0.2); A(J.armR, -0.9, 0, -0.1); A(J.elbowR, -1.6); break;
      case 'taunt': A(J.armR, -1.5, 0, 0); A(J.elbowR, -0.2 - Math.abs(s1) * 1.2); A(J.chest, -0.15, 0.3); A(J.head, -0.15, 0.3); break;
      case 'salute': A(J.armR, -1.2, 0, -1.4); A(J.elbowR, -2.2); A(J.head, -0.05); break;
      case 'flex': A(J.armL, -0.1, 0, 1.5); A(J.armR, -0.1, 0, -1.5); A(J.elbowL, -2.0 - s1 * 0.2); A(J.elbowR, -2.0 + s1 * 0.2); A(J.chest, -0.1); break;
      case 'heart': A(J.armL, -2.6, 0, 0.5); A(J.armR, -2.6, 0, -0.5); A(J.elbowL, -1.4); A(J.elbowR, -1.4); A(J.head, -0.2, 0, s1 * 0.1); break;
      case 'cry': A(J.spine, 0.3); A(J.head, 0.5, 0, s1 * 0.1); A(J.armL, -1.8, 0.3, 0); A(J.armR, -1.8, -0.3, 0); A(J.elbowL, -2.0); A(J.elbowR, -2.0); break;
      case 'spin': A(J.pivot, 0, k * TAU * 2, 0); A(J.armL, -0.2, 0, 1.4); A(J.armR, -0.2, 0, -1.4); break;
      case 'sit': A(J.legL, -1.6, 0, 0.15); A(J.legR, -1.6, 0, -0.15); A(J.kneeL, 1.6); A(J.kneeR, 1.6); A(J.armL, 0.4, 0, 0.3); A(J.armR, 0.4, 0, -0.3); P[PY] = -0.48; break;
      case 'bow': A(J.spine, 0.9 * Math.sin(Math.min(1, k * 1.5) * Math.PI)); A(J.armR, -0.9, 0, 0); A(J.elbowR, -1.4); break;
      case 'cheer': A(J.armL, -2.8 + s1 * 0.3, 0, 0.3); A(J.armR, -2.8 - s1 * 0.3, 0, -0.3); P[PY] = Math.abs(Math.sin(t * 5)) * 0.2 - 0.05; break;
      default: break;
    }
  }

  // یک ژست وزن‌دار را به P اضافه می‌کند (بدون ساختن تابع یا شیء در هر فریم)
  addPose(P, kind, wt, S, k, sn) {
    const T = this.tmp;
    T.fill(0);
    switch (kind) {
      case 'idle': this.poseIdle(T); break;
      case 'run': this.poseRun(T, k, sn, this.phase, S.lean || 0); break;
      case 'air': this.poseAir(T, S.vy || 0); break;
      case 'slide': this.poseSlide(T); break;
      case 'wall': this.poseWall(T, this.phase, S.wall || 1); break;
      case 'mantle': this.poseMantle(T, Math.max(0, S.mantle)); break;
      case 'knock': this.poseKnock(T); break;
      case 'cele': this.poseCele(T); break;
      case 'hang': this.poseHang(T, S.shimmy || 0); break;
      case 'swing': this.poseSwing(T, typeof S.swing === 'number' ? S.swing : 0); break;
      case 'zip': this.poseZip(T); break;
      case 'grind': this.poseGrind(T); break;
      case 'grap': this.poseGrapple(T); break;
      case 'vault': this.poseVault(T, Math.max(0, S.vault || 0)); break;
      case 'roll': this.poseRoll(T, Math.max(0, S.roll || 0)); break;
      case 'jet': this.poseJet(T); break;
      default: this.poseEmote(T, this.emoteAnim, Math.max(0, this.emoteT)); break;
    }
    for (let i = 0; i < PLEN; i++) P[i] += T[i] * wt;
  }

  /**
   * S: { speed, maxSpeed, grounded, vy, slide, wall (±1|0), mantle (-1|0..1), knock, cele, lean,
   *      hang, swing (theta|null), zip, grind, grapple, vault (-1|0..1), roll (-1|0..1), jet }
   */
  update(dt, S) {
    this.S = S;
    this.t += dt;
    const speed = S.speed || 0;
    const sn = clamp(speed / Math.max(1, S.maxSpeed || 7.4), 0, 1.3);
    const grounded = S.grounded;
    // پیشرفت چرخهٔ گام بر اساس مسافت
    const stride = 2.1 + speed * 0.11;
    if ((grounded && speed > 0.2) || S.wall) {
      const before = this.phase;
      this.phase += (TAU * Math.max(speed, S.wall ? 8 : 0)) / stride * dt * (S.wall ? 1.2 : 1);
      // صدای قدم در لحظهٔ تماس پا
      const stepA = Math.floor((before - Math.PI / 2) / Math.PI), stepB = Math.floor((this.phase - Math.PI / 2) / Math.PI);
      if (stepB !== stepA && this.stepCb && grounded) this.stepCb(sn);
    }
    if (!grounded && this.prevGrounded && S.vy > 0) {
      this.lead = -this.lead;
      if (this.actionCb) this.actionCb('jump', S.vy);
    }
    this.prevGrounded = grounded;
    // چهرهٔ خودکار: ضربه یا سقوط آزاد → تعجب
    if (this.expr === 'neutral' && (S.knock || (!grounded && S.vy < -13))) this.setExpression('surprise', 1);

    // وزن حالت‌ها
    const tgt = this.tgt, w = this.w;
    for (const k of STATES) tgt[k] = 0;
    if (this.emoteT >= 0 && (grounded || S.cele) && speed < 0.5 && !S.knock) {
      this.emoteT += dt / this.emoteDur;
      if (this.emoteT >= 1) this.emoteT = -1;
    } else if (this.emoteT >= 0 && speed >= 0.5) this.emoteT = -1;
    if (S.knock) tgt.knock = 1;
    else if (this.emoteT >= 0) tgt.emote = 1;
    else if (S.hang) tgt.hang = 1;
    else if (S.swing != null && S.swing !== false) tgt.swing = 1;
    else if (S.zip) tgt.zip = 1;
    else if (S.grind) tgt.grind = 1;
    else if (S.grapple) tgt.grap = 1;
    else if (S.vault >= 0 && S.vault !== undefined) tgt.vault = 1;
    else if (S.roll >= 0 && S.roll !== undefined) tgt.roll = 1;
    else if (S.jet) tgt.jet = 1;
    else if (S.cele) tgt.cele = 1;
    else if (S.mantle >= 0) tgt.mantle = 1;
    else if (S.wall) tgt.wall = 1;
    else if (S.slide) tgt.slide = 1;
    else if (!grounded) tgt.air = 1;
    else if (speed > 0.35) tgt.run = 1;
    else tgt.idle = 1;
    let sum = 0;
    for (const k of STATES) {
      w[k] = damp(w[k], tgt[k], FAST[k] || 12, dt);
      sum += w[k];
    }
    const P = this.pose;
    P.fill(0);
    const k = clamp(speed / 6.5, 0.22, 1.18);
    for (const st of STATES) if (w[st] >= 0.002) this.addPose(P, st, w[st] / sum, S, k, sn);

    // فرود: خم شدن زانو
    if (this.landT > 0) {
      this.landT = Math.max(0, this.landT - dt / 0.26);
      const a = Math.sin(this.landT * Math.PI * 0.5) * this.landAmt * (1 - w.slide);
      P[PY] -= 0.3 * a;
      P[J.legL * 3] -= 0.75 * a; P[J.legR * 3] -= 0.65 * a;
      P[J.kneeL * 3] += 1.45 * a; P[J.kneeR * 3] += 1.35 * a;
      P[J.footL * 3] -= 0.5 * a; P[J.footR * 3] -= 0.5 * a;
      P[J.spine * 3] += 0.5 * a;
      P[J.armL * 3] -= 0.6 * a; P[J.armR * 3] -= 0.6 * a;
      P[J.armL * 3 + 2] += 0.3 * a; P[J.armR * 3 + 2] -= 0.3 * a;
      P[J.head * 3] -= 0.25 * a;
    }
    // پشتک (پرش دوبل)
    let flipAngle = 0;
    if (this.flipT >= 0) {
      this.flipT += dt / 0.52;
      if (this.flipT >= 1) this.flipT = -1;
      else {
        const f = this.flipT;
        flipAngle = (1 - Math.pow(1 - f, 2.2)) * TAU;
        const tuck = Math.sin(f * Math.PI);
        P[J.legL * 3] = lerp(P[J.legL * 3], -1.9, tuck); P[J.legR * 3] = lerp(P[J.legR * 3], -1.8, tuck);
        P[J.kneeL * 3] = lerp(P[J.kneeL * 3], 2.3, tuck); P[J.kneeR * 3] = lerp(P[J.kneeR * 3], 2.3, tuck);
        P[J.armL * 3] = lerp(P[J.armL * 3], -1.3, tuck); P[J.armR * 3] = lerp(P[J.armR * 3], -1.3, tuck);
        P[J.elbowL * 3] = lerp(P[J.elbowL * 3], -1.7, tuck); P[J.elbowR * 3] = lerp(P[J.elbowR * 3], -1.7, tuck);
        P[J.spine * 3] = lerp(P[J.spine * 3], 0.6, tuck);
        P[J.head * 3] = lerp(P[J.head * 3], 0.5, tuck);
      }
    }
    // حرکت نمایشی
    let trickX = 0, trickY = 0, trickZ = 0;
    if (this.trickT >= 0) {
      this.trickT += dt / this.trickDur;
      if (this.trickT >= 1 || grounded) this.trickT = -1;
      else {
        const f = this.trickT;
        const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
        const tuck = Math.sin(f * Math.PI);
        if (this.trickKind === 'front') trickX = e * TAU;
        else if (this.trickKind === 'back') trickX = -e * TAU;
        else if (this.trickKind === 'spin') trickY = e * TAU;
        else trickZ = e * TAU * (this.lead > 0 ? 1 : -1);
        const tk = this.trickKind === 'spin' ? 0.4 : 1;
        P[J.legL * 3] = lerp(P[J.legL * 3], -1.8, tuck * tk); P[J.legR * 3] = lerp(P[J.legR * 3], -1.7, tuck * tk);
        P[J.kneeL * 3] = lerp(P[J.kneeL * 3], 2.2, tuck * tk); P[J.kneeR * 3] = lerp(P[J.kneeR * 3], 2.2, tuck * tk);
        if (this.trickKind === 'spin') { P[J.armL * 3 + 2] = lerp(P[J.armL * 3 + 2], 1.5, tuck); P[J.armR * 3 + 2] = lerp(P[J.armR * 3 + 2], -1.5, tuck); }
        else { P[J.armL * 3] = lerp(P[J.armL * 3], -1.3, tuck); P[J.armR * 3] = lerp(P[J.armR * 3], -1.3, tuck); P[J.spine * 3] = lerp(P[J.spine * 3], 0.55, tuck); }
      }
    }
    if (S.roll >= 0 && S.roll !== undefined) trickX += Math.min(1, S.roll) * TAU;
    // دست تکان دادن (چت)
    if (this.waveT >= 0) {
      this.waveT += dt / 1.6;
      if (this.waveT >= 1) this.waveT = -1;
      else {
        const wv = Math.sin(this.waveT * Math.PI) * (w.idle + w.run * 0.6);
        P[J.armR * 3] = lerp(P[J.armR * 3], -0.4, wv);
        P[J.armR * 3 + 2] = lerp(P[J.armR * 3 + 2], -2.5, wv);
        P[J.elbowR * 3] = lerp(P[J.elbowR * 3], -0.4, wv);
        P[J.elbowR * 3 + 2] = lerp(P[J.elbowR * 3 + 2], Math.sin(this.t * 14) * 0.5, wv);
      }
    }
    // چرخش پرتاب
    if (S.knock) {
      this.knockRot.x += dt * 9;
      this.knockRot.z += dt * 4;
    } else {
      this.knockRot.multiplyScalar(Math.exp(-dt * 12));
    }
    // نگاه به مسیر / سکوی بعدی (فقط در ایستادن، دویدن و هوا)
    const gz = this.gaze;
    gz.yaw = damp(gz.yaw, gz.ty, 5, dt);
    gz.pitch = damp(gz.pitch, gz.tp, 5, dt);
    const gw = (w.idle + w.run + w.air * 0.7 + w.cele * 0.4) / sum;
    if (gw > 0.01) {
      P[J.neck * 3 + 1] += gz.yaw * 0.4 * gw;
      P[J.head * 3 + 1] += gz.yaw * 0.6 * gw;
      P[J.head * 3] -= gz.pitch * gw;
    }
    const stand = this.footing(dt, P, w.idle / sum);

    // اعمال به استخوان‌ها با هموارسازی سبک
    const C = this.cur;
    const lam = 40;
    for (let i = 0; i < PLEN; i++) C[i] = damp(C[i], P[i], lam, dt);
    const jb = this.jointBones;
    for (let j = 0; j < NJ; j++) jb[j].rotation.set(C[j * 3], C[j * 3 + 1], C[j * 3 + 2]);
    const pv = jb[J.pivot];
    pv.rotation.x += flipAngle + this.knockRot.x + trickX;
    pv.rotation.y += trickY;
    pv.rotation.z += this.knockRot.z + (S.bank || 0) + trickZ;
    pv.position.y = 0.95 + C[PY];
    pv.position.z = C[PZ] + this.foot[1] * stand;
    pv.position.x = this.foot[0] * stand;
    if (flipAngle) pv.position.y += Math.sin((flipAngle / TAU) * Math.PI) * 0.15;
    if (trickX || trickZ) pv.position.y += 0.1;
    if (S.hang) pv.position.y = 0.95 + C[PY];
    this.updateFace(dt);
  }

  // ---------- پا روی لبه ----------
  // اگر پا بیرون از سکو افتاده، بدن کمی به داخل می‌رود و پای بیرونی جمع می‌شود (فقط در حالت ایستاده)
  footing(dt, P, stand) {
    const F = this.foot, Tg = this.footT;
    Tg.fill(0);
    const c = this.ground;
    if (c && stand > 0.05 && this.prevGrounded) this.supportTargets(c, Tg);
    let act = 0;
    for (let i = 0; i < 6; i++) { F[i] = damp(F[i], Tg[i], 8, dt); act += Math.abs(F[i]); }
    if (act < 1e-4) return stand;
    // چرخش ران برای جابجایی کف پا (طول پا ≈ ۰٫۸۶)، و چرخش مخالف مچ تا کف پا صاف بماند
    for (let f = 0; f < 2; f++) {
      const ax = (-F[3 + f * 2] / 0.86) * stand, az = (F[2 + f * 2] / 0.86) * stand;
      const leg = f ? J.legR : J.legL, ft = f ? J.footR : J.footL;
      P[leg * 3] += ax; P[leg * 3 + 2] += az;
      P[ft * 3] -= ax; P[ft * 3 + 2] -= az;
    }
    return stand;
  }
  supportTargets(c, out) {
    const r = this.root, sc = r.scale.x || 1;
    const cs = Math.cos(r.rotation.y), sn = Math.sin(r.rotation.y);
    const px = r.position.x, pz = r.position.z, m = 0.05;
    for (let f = 0; f < 2; f++) {
      const lx = (f ? -0.1 : 0.1) * sc, lz = 0.05 * sc;
      const x = px + cs * lx + sn * lz, z = pz - sn * lx + cs * lz;
      const dx = x - c.cx, dz = z - c.cz;
      let wx = 0, wz = 0;
      if (c.shape === 'cyl') {
        const d = Math.hypot(dx, dz), R = Math.max(0.05, c.r - m);
        if (d > R) { wx = (dx * (R - d)) / d; wz = (dz * (R - d)) / d; }
      } else {
        const llx = c.cos * dx - c.sin * dz, llz = c.sin * dx + c.cos * dz;
        const hx = Math.max(0.02, c.hx - m), hz = Math.max(0.02, c.hz - m);
        const ex = clamp(llx, -hx, hx) - llx, ez = clamp(llz, -hz, hz) - llz;
        wx = c.cos * ex + c.sin * ez;
        wz = -c.sin * ex + c.cos * ez;
      }
      if (wx * wx + wz * wz > 0.2) return; // خیلی دور: سکوی دیگری است؛ دست نزن
      out[2 + f * 2] = (cs * wx - sn * wz) / sc;
      out[3 + f * 2] = (sn * wx + cs * wz) / sc;
    }
    // بخش مشترک دو پا = جابجایی بدن، باقی‌مانده = جمع کردن هر پا
    for (let a = 0; a < 2; a++) {
      const s = clamp((out[2 + a] + out[4 + a]) / 2, -0.2, 0.2);
      out[a] = s;
      out[2 + a] = clamp(out[2 + a] - s, -0.12, 0.12);
      out[4 + a] = clamp(out[4 + a] - s, -0.12, 0.12);
    }
  }

  // ---------- چهره ----------
  updateFace(dt) {
    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.expr = 'neutral';
    }
    const E = EXPR[this.expr], F = this.face;
    for (let i = 0; i < 8; i++) F[i] = damp(F[i], E[i], 10, dt);
    this.blinkT -= dt;
    let blink = 1;
    if (this.blinkT < 0) {
      const b = -this.blinkT / 0.15;
      if (b >= 1) this.blinkT = 2 + Math.random() * 3.5;
      else blink = 1 - Math.sin(b * Math.PI) * 0.9;
    }
    // ابروی مصمم موقع دویدن
    this.applyFace(blink, this.expr === 'neutral' ? this.w.run : 0);
  }
  applyFace(blink, focus = 0) {
    const F = this.face, fb = this.faceBones;
    const e = F[6], ey = Math.max(0.05, e * F[7] * blink * (1 - 0.08 * focus));
    fb[0].scale.set(e, ey, e);
    fb[1].scale.set(e, ey, e);
    const by = this.browY + F[4] - 0.003 * focus, bi = F[5] - 0.2 * focus;
    fb[2].position.y = by; fb[3].position.y = by;
    fb[2].rotation.z = -bi; fb[3].rotation.z = bi;
    fb[4].scale.setScalar(Math.max(TINY, F[2]));
    fb[5].scale.setScalar(Math.max(TINY, F[0]));
    fb[6].scale.setScalar(Math.max(TINY, F[1]));
    fb[7].scale.setScalar(Math.max(TINY, F[3]));
  }

  updateScarf(dt, vel) {
    if (!this.scarf) return;
    const N = this.scarfN;
    const T = this._sc || (this._sc = { a: new V3(), b: new V3(), v: new V3(), d: new V3(), back: new V3(), right: new V3(), wind: new V3() });
    const anchor = T.a;
    this.bones[BI.chest].localToWorld(anchor.set(0, 0.22, -0.11));
    const back = T.back.set(0, 0, -1).applyQuaternion(this.root.quaternion);
    if (!this.scarfInit) {
      for (let i = 0; i < N; i++) {
        this.scarfPts[i].copy(anchor).addScaledVector(back, i * 0.07);
        this.scarfPrev[i].copy(this.scarfPts[i]);
      }
      this.scarfInit = true;
    }
    const seg = 0.075;
    const h = Math.min(dt, 1 / 30);
    const wind = T.wind.set(0, 0, 0);
    let vl = 0;
    if (vel) { wind.copy(vel).multiplyScalar(-0.9); vl = vel.length(); }
    wind.y += 0.5;
    const h2 = h * h;
    for (let i = 1; i < N; i++) {
      const p = this.scarfPts[i], pr = this.scarfPrev[i];
      const v = T.v.subVectors(p, pr).multiplyScalar(0.96);
      pr.copy(p);
      const flutter = Math.sin(this.t * 18 + i * 0.9) * 0.6 * Math.min(1, vl / 6);
      p.add(v);
      p.x += wind.x * h2 * 1.6;
      p.y += (-9.8 + wind.y * 1.6 + flutter * 4) * h2;
      p.z += wind.z * h2 * 1.6;
    }
    this.scarfPts[0].copy(anchor);
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < N; i++) {
        const a = this.scarfPts[i - 1], b = this.scarfPts[i];
        const d = T.d.subVectors(b, a);
        const l = d.length() || 1e-5;
        b.copy(a).addScaledVector(d, seg / l);
      }
    }
    const right = T.right.set(1, 0, 0).applyQuaternion(this.root.quaternion);
    const pos = this.scarf.geometry.attributes.position;
    for (let i = 0; i < N; i++) {
      const w = 0.07 * (1 - (i / N) * 0.4);
      const p = this.scarfPts[i];
      pos.setXYZ(i * 2, p.x - right.x * w, p.y - right.y * w, p.z - right.z * w);
      pos.setXYZ(i * 2 + 1, p.x + right.x * w, p.y + right.y * w, p.z + right.z * w);
    }
    pos.needsUpdate = true;
    this.scarf.geometry.computeVertexNormals();
  }

  setGhost(alpha) {
    const tr = alpha < 0.999;
    for (const m of [this.mat, this.glowMat]) {
      m.transparent = tr;
      m.opacity = alpha;
      m.depthWrite = !tr;
    }
    // روح: رنگ درخشش کل بدن را سازندهٔ روح می‌دهد، پس آرم درخشان کنار می‌رود
    if (this.maps) {
      const em = tr ? null : this.maps.emissiveMap;
      if (this.mat.emissiveMap !== em) {
        this.mat.emissiveMap = em;
        if (tr) this.mat.emissive.setRGB(0, 0, 0);
        else this.mat.emissive.copy(this.accentGlow);
        this.mat.needsUpdate = true;
      }
    }
    this.body.castShadow = alpha > 0.5;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    // هندسه در حافظهٔ مشترک می‌ماند؛ فقط وقتی هیچ شخصیتی از آن استفاده نمی‌کند بافر گرافیکی آزاد می‌شود
    if (--this.geo.refs <= 0) {
      this.geo.body.dispose();
      this.geo.glow.dispose();
    }
    this.mat.dispose();
    this.glowMat.dispose();
    this.skeleton.dispose();
    if (this.scarf) {
      this.scarf.geometry.dispose();
      this.scarfMat.dispose();
    }
  }
}
