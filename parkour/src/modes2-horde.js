// «🧟 فرار از زامبی‌ها»: گروهی از موجودات لنگان (طرح خودمان: کم‌چندضلعی، چشم‌های نورانی، لباس پاره، بدون خون)
// روی مسیر دنبال بازیکن می‌آیند تا بالگرد نجات روی سکوی پایان.
// - حرکت گروه: HordeChase در modes2-logic.js (خط زمانی همان اعتبارسنجی مسیر + کشسانی). گرفتار شدن = باخت، با
//   چرخش دوربین به سمت گروه و دست‌هایی که جلوی دوربین می‌آیند.
// - رندر: همهٔ موجودات یک InstancedMesh (۱ فراخوان رسم + سایه)؛ راه رفتن لنگان، دست‌های رو به جلو و تاب بدن
//   در شیدر رأس است و CPU فقط ماتریس جای هر موجود را می‌نویسد (بدون ساخت شیء در فریم). تعداد با کیفیت.
// - صدا: ناله با سنتز همین بازی (audio.js)، ضربان قلب وقتی نزدیک‌اند و لبهٔ قرمز صفحه؛ فاصله در HUD.
// - رقیب‌ها هم می‌دوند؛ هر کدام عقب‌تر از گروه بماند گیر می‌افتد و از مسابقه بیرون می‌رود.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoutePath, HordeChase, HORDE, HORDE_SEGS } from './modes2-logic.js';
import { THEMES, PHYS } from './config.js';
import { fa, faNum, formatTime, clamp, damp, mulberry32 } from './util.js';

const V3 = THREE.Vector3;
const COUNT = { low: 8, medium: 12, high: 18, ultra: 24 };
const CLOTH = ['#5b4a3a', '#3f4a5a', '#6a3b3b', '#4a5a3a', '#7a6a4a', '#3a3a4a', '#5a5a5a', '#6b5040', '#4b3f5c', '#6e5a3e', '#2f4f4f', '#704030'];
const UP = new V3(0, 1, 0);
const newSalt = () => (Math.random() * 0x7fffffff) >>> 0;

// ---------- هندسهٔ موجود (aPart: ۰ تنه، ۱ سر، ۲/۳ دست چپ/راست، ۴/۵ پا، ۶ چشم؛ aCloth: آستین پاره) ----------
const hash = (x, z) => { const s = Math.sin(x * 91.7 + z * 37.3) * 43758.5453; return s - Math.floor(s); };
function prepPart(geo, part, clothOf) {
  geo.deleteAttribute('uv');
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const P = g.attributes.position, n = P.count;
  const cl = new Float32Array(n);
  for (let i = 0; i < n; i++) cl[i] = clothOf ? clothOf(P.getX(i), P.getY(i), P.getZ(i)) : 0;
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aCloth', new THREE.BufferAttribute(cl, 1));
  return g;
}
function zombieGeometry() {
  const parts = [];
  for (const k of [1, -1]) {
    const leg = new THREE.BoxGeometry(0.17, 0.82, 0.19);
    leg.translate(k * 0.11, 0.41, 0);
    parts.push(prepPart(leg, k > 0 ? 4 : 5));
  }
  // تنه با لبهٔ پایین پاره‌پاره (جابه‌جایی وابسته به جای رأس تا درزی باز نشود)
  const torso = new THREE.BoxGeometry(0.48, 0.62, 0.28, 4, 1, 1);
  const tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) if (tp.getY(i) < 0) tp.setY(i, tp.getY(i) - hash(tp.getX(i), tp.getZ(i)) * 0.13);
  torso.translate(0, 1.11, 0);
  torso.computeVertexNormals();
  parts.push(prepPart(torso, 0));
  const head = new THREE.IcosahedronGeometry(0.17, 0);
  head.scale(1, 1.18, 1.05);
  head.translate(0, 1.62, 0.02);
  parts.push(prepPart(head, 1));
  for (const k of [1, -1]) {
    const arm = new THREE.BoxGeometry(0.12, 0.64, 0.12, 1, 3, 1);
    arm.translate(k * 0.31, 1.04, 0);
    parts.push(prepPart(arm, k > 0 ? 2 : 3, (x, y) => (y > 1.2 + hash(x * 3, y) * 0.08 ? 1 : 0)));
    const hand = new THREE.BoxGeometry(0.1, 0.15, 0.07);
    hand.translate(k * 0.31, 0.65, 0);
    parts.push(prepPart(hand, k > 0 ? 2 : 3));
    const eye = new THREE.BoxGeometry(0.056, 0.036, 0.03);
    eye.translate(k * 0.062, 1.66, 0.19);
    parts.push(prepPart(eye, 6));
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// ---------- شیدر: راه رفتن لنگان در شیدر رأس ----------
const DECL = `
attribute float aPart;
attribute float aCloth;
attribute vec4 aData;
uniform float uTime;
uniform float uMove;
uniform float uReach;
varying float vGlow;
float zT, zLeg, zArmL, zArmR, zSway, zLean, zTilt;
vec3 zRX(vec3 p, vec3 c, float a) { vec3 d = p - c; float cs = cos(a), sn = sin(a); return c + vec3(d.x, cs * d.y - sn * d.z, sn * d.y + cs * d.z); }
vec3 zRZ(vec3 p, vec3 c, float a) { vec3 d = p - c; float cs = cos(a), sn = sin(a); return c + vec3(cs * d.x - sn * d.y, sn * d.x + cs * d.y, d.z); }
void zSetup() {
  zT = uTime * (4.0 + aData.y * 2.4) + aData.x * 6.2831;
  zLeg = sin(zT) * (0.1 + 0.5 * uMove);
  float arm = -1.3 - uReach * 0.32;
  zArmL = arm + sin(zT * 0.5 + 1.3) * 0.15 + (aData.z - 0.5) * 0.3;
  zArmR = arm + sin(zT * 0.5 + 4.1) * 0.15 - (aData.z - 0.5) * 0.3;
  zSway = sin(zT * 0.5) * (0.05 + 0.09 * uMove) + (aData.z - 0.5) * 0.2;
  zLean = 0.16 + 0.14 * uMove + 0.14 * uReach;
  zTilt = (aData.w - 0.5) * 0.7 + sin(zT * 0.25) * 0.1;
}
vec3 zAnim(vec3 p, float pv) {
  vec3 hip = vec3(0.0, 0.8, 0.0) * pv;
  if (aPart > 3.5 && aPart < 4.5) p = zRX(p, vec3(0.11, 0.8, 0.0) * pv, zLeg);
  else if (aPart > 4.5 && aPart < 5.5) p = zRX(p, vec3(-0.11, 0.8, 0.0) * pv, -zLeg);
  else {
    if (aPart > 1.5 && aPart < 2.5) p = zRX(p, vec3(0.31, 1.36, 0.0) * pv, zArmL);
    else if (aPart > 2.5 && aPart < 3.5) p = zRX(p, vec3(-0.31, 1.36, 0.0) * pv, zArmR);
    else if ((aPart > 0.5 && aPart < 1.5) || aPart > 5.5) p = zRZ(p, vec3(0.0, 1.46, 0.0) * pv, zTilt);
    p = zRX(p, hip, zLean);
    p = zRZ(p, hip, zSway);
  }
  return p;
}`;
const BEGIN = `zSetup();
vec3 transformed = zAnim(vec3(position), 1.0);
transformed.y += abs(sin(zT)) * 0.05 * uMove;
vGlow = step(5.5, aPart);`;

class Horde {
  constructor(game, n, seed) {
    this.g = game;
    this.n = n;
    this.U = { uTime: { value: 0 }, uMove: { value: 0.2 }, uReach: { value: 0 }, uGlow: { value: new THREE.Color('#c6ff3a').multiplyScalar(game.qualityKey === 'low' || game.qualityKey === 'medium' ? 1.6 : 3.2) } };
    const geo = zombieGeometry();
    const data = new Float32Array(n * 4);
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (sh) => this.patch(sh, true);
    mat.customProgramCacheKey = () => 'm2-horde';
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    mesh.castShadow = game.qualityKey !== 'low';
    if (mesh.castShadow) {
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      dm.onBeforeCompile = (sh) => this.patch(sh, false);
      dm.customProgramCacheKey = () => 'm2-horde-depth';
      mesh.customDepthMaterial = dm;
    }
    const rng = mulberry32(seed >>> 0 || 7);
    const col = new THREE.Color();
    // جای هر موجود نسبت به سر گروه: عقب‌تر، کنارتر، اندازه و فاز راه رفتن
    this.cre = [];
    for (let i = 0; i < n; i++) {
      mesh.setColorAt(i, col.set(CLOTH[Math.floor(rng() * CLOTH.length)]));
      data[i * 4] = rng();
      data[i * 4 + 1] = rng();
      data[i * 4 + 2] = rng();
      data[i * 4 + 3] = rng();
      const back = i === 0 ? 0 : 0.7 + (i / n) * 6.5 + rng() * 1.2;
      const lat = i === 0 ? 0 : (rng() - 0.5) * 2.2;
      this.cre.push({ back, lat, scale: 0.94 + rng() * 0.18, ph: rng() * 6.28, ring: rng() * 6.28, rr: 0.9 + rng() * 1.3 });
    }
    mesh.instanceColor.needsUpdate = true;
    this.mesh = mesh;
    this.pos = new Float32Array(n * 3);
    this.yaw = new Float32Array(n);
    this.placed = false;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new V3();
    this.sc = new V3();
    this.P = { x: 0, y: 0, z: 0, yaw: 0, air: 0 };
    game.scene.add(mesh);
  }
  patch(sh, color) {
    Object.assign(sh.uniforms, this.U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${DECL}`).replace('#include <begin_vertex>', BEGIN);
    if (!color) return;
    sh.vertexShader = sh.vertexShader
      .replace('#include <beginnormal_vertex>', `zSetup();
vec3 objectNormal = zAnim(vec3(normal), 0.0);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`)
      .replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
vec3 zSkin = mix(vec3(0.2, 0.27, 0.16), vec3(0.32, 0.31, 0.2), aData.w);
float zSt = fract(sin(dot(position.xy * 7.0 + position.zx * 3.0, vec2(12.9898, 78.233))) * 43758.5453);
vec3 zCl = vColor.rgb * (0.7 + 0.4 * zSt);
vec3 zC = zSkin;
if (aPart < 0.5) zC = zCl;
else if (aPart > 1.5 && aPart < 3.5) zC = mix(zSkin, zCl, aCloth);
else if (aPart > 3.5 && aPart < 5.5) zC = zCl * 0.45 + vec3(0.03, 0.03, 0.04);
else if (aPart > 5.5) zC = vec3(0.02);
vColor.rgb = zC;
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform vec3 uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * vGlow;');
  }
  // جای موجودها روی مسیر (s سر گروه) یا دور بازیکن (گرفتار شده)؛ edge = s لبهٔ پشتی سکوی شروع
  update(dt, path, s, edge, grab) {
    const n = this.n, c = this.cre, P = this.P, pos = this.pos;
    const k = this.placed ? 1 - Math.exp(-dt * (grab ? 5 : 30)) : 1;
    for (let i = 0; i < n; i++) {
      const cr = c[i];
      let x, y, z, yaw;
      if (grab) {
        // دور بازیکن جمع می‌شوند و رو به او می‌ایستند؛ اولی درست روبه‌رو
        const a = i === 0 ? grab.dir : grab.dir + (cr.ring - 3.14) * 0.55;
        const r = i === 0 ? 0.85 : cr.rr + 0.4;
        x = grab.x + Math.sin(a) * r;
        z = grab.z + Math.cos(a) * r;
        y = grab.y;
        yaw = Math.atan2(grab.x - x, grab.z - z);
      } else {
        const si = s - cr.back;
        path.at(si, P);
        const cs = Math.cos(P.yaw), sn = Math.sin(P.yaw);
        const lat = P.air > 0 ? cr.lat * 0.4 : cr.lat;
        x = P.x + cs * lat;
        z = P.z - sn * lat;
        y = P.y + P.air;
        if (si < edge) y -= Math.min(2.6, (edge - si) * 1.4); // از لبهٔ پشت سکوی شروع بالا می‌آیند
        yaw = P.yaw + Math.sin(this.U.uTime.value * 0.6 + cr.ph) * 0.18;
      }
      const j = i * 3;
      pos[j] += (x - pos[j]) * k;
      pos[j + 1] += (y - pos[j + 1]) * k;
      pos[j + 2] += (z - pos[j + 2]) * k;
      this.yaw[i] = yaw;
      this.mesh.setMatrixAt(i, this.m4.compose(this.v.set(pos[j], pos[j + 1], pos[j + 2]), this.q.setFromAxisAngle(UP, yaw), this.sc.setScalar(cr.scale)));
    }
    this.placed = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.g.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.mesh.customDepthMaterial) this.mesh.customDepthMaterial.dispose();
    this.mesh.dispose && this.mesh.dispose();
  }
}

// ---------- بالگرد نجات (طرح خودمان) روی سکوی پایان ----------
function colorize(geo, hex) {
  geo.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function box(w, h, d, x, y, z, hex) {
  const b = new THREE.BoxGeometry(w, h, d);
  b.translate(x, y, z);
  return colorize(b, hex);
}
class Craft {
  constructor(game, L) {
    this.g = game;
    const P = L.platforms[L.finish.plat];
    const grp = new THREE.Group();
    const parts = [];
    const hull = new THREE.SphereGeometry(1, 16, 10);
    hull.scale(1.25, 1.0, 2.1);
    parts.push(colorize(hull, '#ff7a1a'));
    const dome = new THREE.SphereGeometry(0.86, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.rotateX(Math.PI / 2);
    dome.scale(1.12, 0.92, 1);
    dome.translate(0, 0.18, 1.3);
    parts.push(colorize(dome, '#1b3a57'));
    const boom = new THREE.CylinderGeometry(0.17, 0.32, 3.4, 10);
    boom.rotateX(Math.PI / 2);
    boom.translate(0, 0.32, -3.3);
    parts.push(colorize(boom, '#f1f1ee'));
    parts.push(box(0.1, 1.15, 0.72, 0, 0.92, -4.85, '#ff7a1a'));
    parts.push(box(1.5, 0.07, 0.42, 0, 0.38, -4.45, '#f1f1ee'));
    for (const k of [-1, 1]) {
      parts.push(box(0.06, 0.62, 1.15, k * 1.22, 0.05, 0.1, '#f1f1ee')); // درِ سفید
      parts.push(box(0.11, 0.11, 3.3, k * 0.98, -1.45, 0.1, '#2b2f37')); // اسکی فرود
      for (const z of [-0.8, 0.9]) parts.push(box(0.08, 0.55, 0.08, k * 0.85, -1.15, z, '#2b2f37'));
      parts.push(box(0.05, 0.3, 0.3, k * 1.27, 0.05, 0.85, '#3dff8b')); // نشان سبز نجات
    }
    const mast = new THREE.CylinderGeometry(0.11, 0.16, 0.5, 8);
    mast.translate(0, 1.15, 0);
    parts.push(colorize(mast, '#2b2f37'));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 });
    const body = new THREE.Mesh(mergeGeometries(parts), mat);
    parts.forEach((p) => p.dispose());
    body.castShadow = game.qualityKey !== 'low';
    grp.add(body);
    const dark = new THREE.MeshStandardMaterial({ color: '#23262d', roughness: 0.6, metalness: 0.4 });
    const rotor = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.26, 0.05, 6.4), new THREE.BoxGeometry(6.4, 0.05, 0.26)]), dark);
    rotor.position.y = 1.42;
    grp.add(rotor);
    const tail = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.05, 1.3, 0.15), new THREE.BoxGeometry(0.05, 0.15, 1.3)]), dark);
    tail.position.set(0.14, 0.92, -4.95);
    grp.add(tail);
    this.mats = [mat, dark];
    const hover = 8;
    // نور پایین و حلقهٔ فرود (کیفیت کم: فقط حلقه)
    if (game.qualityKey !== 'low') {
      const H = hover - 1.4;
      const beam = new THREE.CylinderGeometry(0.55, 2.6, H, 24, 1, true);
      beam.translate(0, -1.4 - H / 2, 0);
      const bp = beam.attributes.position, bc = new Float32Array(bp.count * 3);
      for (let i = 0; i < bp.count; i++) { const k = clamp((bp.getY(i) + 1.4 + H) / H, 0, 1) * 0.8 + 0.2; bc[i * 3] = 0.55 * k; bc[i * 3 + 1] = 0.85 * k; bc[i * 3 + 2] = 0.65 * k; }
      beam.setAttribute('color', new THREE.BufferAttribute(bc, 3));
      const bm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.beam = new THREE.Mesh(beam, bm);
      this.beam.renderOrder = 2;
      grp.add(this.beam);
      this.mats.push(bm);
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6bff9a').multiplyScalar(1.8), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 40).rotateX(-Math.PI / 2), ringMat);
    ring.position.set(P.x, P.top + 0.06, P.z);
    this.ring = ring;
    this.ringMat = ringMat;
    this.mats.push(ringMat);
    grp.position.set(P.x, P.top + hover, P.z);
    grp.rotation.y = P.yaw + Math.PI / 2;
    this.baseY = P.top + hover;
    this.grp = grp;
    this.rotor = rotor;
    this.tail = tail;
    this.lift = 0;
    game.scene.add(grp, ring);
  }
  update(dt, t, won) {
    const G = this.grp;
    this.rotor.rotation.y += dt * 24;
    this.tail.rotation.x += dt * 32;
    if (won) this.lift += dt;
    const up = this.lift > 0.9 ? (this.lift - 0.9) * (this.lift - 0.9) * 1.6 : 0;
    G.position.y = this.baseY + Math.sin(t * 1.3) * 0.22 + up;
    G.rotation.z = Math.sin(t * 0.9) * 0.04;
    this.ringMat.opacity = 0.6 + Math.sin(t * 4) * 0.25;
    if (this.beam) this.beam.visible = up < 2;
  }
  dispose() {
    this.g.scene.remove(this.grp, this.ring);
    this.grp.traverse((o) => o.geometry && o.geometry.dispose());
    this.ring.geometry.dispose();
    this.mats.forEach((m) => m.dispose());
  }
}

// ---------- دست‌هایی که جلوی دوربین می‌آیند (فضای دوربین؛ فقط لحظهٔ گرفتار شدن) ----------
function limb(a, b, w, hex, parts) {
  const d = new V3().subVectors(b, a), len = d.length();
  const geo = new THREE.BoxGeometry(w, w, len);
  geo.translate(0, 0, len / 2);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), d.normalize()));
  geo.translate(a.x, a.y, a.z);
  parts.push(colorize(geo, hex));
}
function buildArms() {
  const parts = [];
  for (const k of [-1, 1]) {
    const A = new V3(k * 0.36, -0.62, -1.25), E = new V3(k * 0.27, -0.36, -0.85), B = new V3(k * 0.17, -0.14, -0.5);
    limb(A, E, 0.12, '#4a3a2e', parts); // آستین پاره
    limb(E, B, 0.1, '#6f8462', parts);
    for (let f = 0; f < 4; f++) {
      const fx = B.x + (f - 1.5) * 0.028 * -k;
      limb(new V3(fx, B.y + 0.01, B.z), new V3(fx * 0.92, B.y + 0.05 - Math.abs(f - 1.5) * 0.01, B.z + 0.13), 0.022, '#6f8462', parts);
    }
    limb(new V3(B.x, B.y - 0.02, B.z), new V3(B.x - k * 0.06, B.y + 0.02, B.z + 0.07), 0.026, '#6f8462', parts);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  parts.forEach((p) => p.dispose());
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;
  // ماتریس جهانی = ماتریس دوربین × جای محلی (بعد از به‌روز شدن دوربین در همان فریم)
  mesh.onBeforeRender = (r, s, cam) => { mesh.matrixWorld.multiplyMatrices(cam.matrixWorld, mesh.matrix); };
  return mesh;
}

// ---------- صدا (با ابزار سنتز audio.js) ----------
function moan(A, vol, pan) {
  if (!A || !A.ctx || !A._go || !A._go(2.4, true)) return;
  const t = A._t(), o = A._out(0.3, pan);
  const f0 = 82 + Math.random() * 46, dur = 1.1 + Math.random() * 0.9;
  const env = A._g(0), gn = env.gain;
  gn.setValueAtTime(0, t);
  gn.linearRampToValueAtTime(vol, t + 0.28);
  gn.setValueAtTime(vol, t + dur * 0.55);
  gn.exponentialRampToValueAtTime(1e-4, t + dur);
  const lp = A._f('l', 2000, 0.5);
  env.connect(lp).connect(o);
  const f1 = A._f('b', 360 + Math.random() * 140, 5), f2 = A._f('b', 900 + Math.random() * 260, 7), g2 = A._g(0.55);
  f1.connect(env);
  f2.connect(g2).connect(env);
  for (const det of [-11, 8]) {
    const x = A._o('w', f0);
    x.detune.value = det;
    x.frequency.setValueAtTime(f0 * 1.1, t);
    x.frequency.linearRampToValueAtTime(f0, t + 0.3);
    x.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + dur);
    x.connect(f1);
    x.connect(f2);
    A._lfo(t, dur, 4.5 + Math.random() * 2.5, f0 * 0.045, x.frequency);
    x.start(t);
    x.stop(t + dur + 0.05);
  }
  o.N(t, dur * 0.8, vol * 0.22, 'b', 1500, 700, 1.2, 0.2, A.nP);
}
function heartbeat(A, vol) {
  if (!A || !A.ctx || !A._go || !A._go(0.5, true)) return;
  const t = A._t(), o = A._out(0.02);
  o.O(t, 's', 66, 38, 0.15, vol, 0.004);
  o.O(t + 0.17, 's', 58, 34, 0.13, vol * 0.7, 0.004);
}

export function zombieMode(g, opts, modes) {
  const tmp = { x: 0, y: 0, z: 0, yaw: 0, air: 0 };
  const grab = { x: 0, y: 0, z: 0, dir: 0 };
  const head = new V3(), look = new V3();
  const M = {
    salt: opts.salt !== undefined ? opts.salt >>> 0 : newSalt(),
    launch() {
      const level = clamp(Math.round(modes.baseLevel() * 0.85), 5, 600);
      const theme = THEMES.find((t) => t.id === 'ruins') || THEMES.find((t) => t.id === 'volcano');
      return { level, extra: { mode: 'forward', lengthMul: 0.9, only: HORDE_SEGS, theme, salt: this.salt, noShortcuts: true } };
    },
    prepare(L) {
      this.cleanupScene();
      this.path = new RoutePath(L);
      this.chase = new HordeChase(L, this.path);
      const sp = L.platforms[L.start.plat];
      this.edge = -(sp.sz ? sp.sz / 2 - 3 : 5); // لبهٔ پشتی سکوی شروع (L.start در lz = ‎-3‎ است)
      const n = COUNT[g.qualityKey] || 12;
      this.horde = new Horde(g, n, L.seed ^ 0x2b1d);
      this.qk = g.qualityKey;
      this.horde.update(0, this.path, this.chase.s, this.edge, null);
      this.craft = new Craft(g, L);
      this.ps = 0;
      this.gap = -HORDE.start;
      this.minGap = 1e9;
      this.caught = false;
      this.won = false;
      this.botsCaught = 0;
      this.botT = 0;
      this.hudT = 0;
      this.beatT = 0;
      this.moanT = 1.5;
      this.pulse = 0;
      this.vigV = -1;
      if (!this.vig) {
        this.vig = document.createElement('div');
        this.vig.className = 'm2-vig';
        document.getElementById('ui').appendChild(this.vig);
      }
      this.vig.hidden = false;
      this.setVig(0);
      modes.setHud(`🧟 ${faNum(Math.round(this.gap))} متر`, false);
    },
    start() {
      g.ui.toast('🧟 زامبی‌ها پشت سرت هستند! تا بالگرد نجات روی سکوی آخر بدو!', 'gold');
      g.audio.alarm && g.audio.alarm();
      moan(g.audio, 0.5, 0);
    },
    // جای بازیکن روی مسیر (پنجره‌ای کوچک دور آخرین سکو تا میانبر یا سکوی بالای سر گیجش نکند)
    playerS() {
      const pl = g.player, lg = pl.lastGround && pl.lastGround.p;
      const s0 = lg ? this.path.platS.get(lg.id) : undefined;
      return this.path.project(pl.pos, s0 !== undefined ? s0 : this.ps);
    },
    frame(dt) {
      const pl = g.player;
      if (!g.respawning) this.ps = this.playerS();
      const boost = 1 + 0.5 * (pl.baseSpeed / PHYS.baseSpeed - 1);
      const hs = this.chase.step(dt, this.ps, boost);
      this.gap = this.ps - hs;
      if (this.chase.t > HORDE.delay + 0.5) this.minGap = Math.min(this.minGap, this.gap);
      if (!g.finished && !g.respawning && this.chase.hold <= 0) {
        this.path.at(hs, tmp);
        const d = Math.hypot(tmp.x - pl.pos.x, tmp.y - pl.pos.y, tmp.z - pl.pos.z);
        if ((this.gap < HORDE.catch && d < 3) || this.gap < -5) return this.catchMe();
      }
      // رقیب‌هایی که عقب‌تر از گروه بمانند
      this.botT -= dt;
      if (this.botT <= 0) {
        this.botT = 0.2;
        for (const b of g.bots.bots) {
          if (b.out || b.finished || b.progress < 0) continue;
          const bs = this.path.project(b.pos, this.path.sOfProgress(Math.max(0, b.progress - 1)));
          if (bs < hs - 0.5) this.catchBot(b);
        }
      }
      this.hudT -= dt;
      if (this.hudT <= 0 && !g.finished) {
        this.hudT = 0.1;
        modes.setHud(`🧟 ${faNum(Math.max(0, Math.round(this.gap)))} متر`, this.gap < 10);
      }
    },
    catchBot(b) {
      g.bots.setOut(b, true);
      g.particles.poof(b.pos, [0.65, 1, 0.45]);
      this.botsCaught++;
      g.ui.toast(`🧟 ${b.persona.name} گیر افتاد!`);
    },
    catchMe() {
      if (this.caught) return;
      this.caught = true;
      const pl = g.player;
      this.path.at(this.chase.s, tmp);
      grab.x = pl.pos.x; grab.y = pl.pos.y; grab.z = pl.pos.z;
      grab.dir = Math.atan2(tmp.x - pl.pos.x, tmp.z - pl.pos.z);
      this.grabT = 0;
      g.haptic([60, 40, 120]);
      g.ui.flash();
      g.rig.shake(0.3);
      moan(g.audio, 0.9, 0);
      g.audio.knock && g.audio.knock();
      this.startGrabCam();
      g.finishRace({ lose: true, title: '🧟 گرفتندت!' });
    },
    // دوربین برمی‌گردد سمت گروه (از چشم بازیکن) و دست‌ها جلو می‌آیند؛ با نمایش نتایج برمی‌گردد
    startGrabCam() {
      const rig = g.rig, cam = rig.cam, H = this.horde;
      if (!this.arms) { this.arms = buildArms(); g.scene.add(this.arms); }
      this.arms.visible = true;
      g.player.char.root.visible = false;
      rig.update = (dt) => {
        rig.t += dt;
        const p = g.player.pos;
        const i0 = 0;
        look.set(H.pos[i0], H.pos[i0 + 1] + 1.45, H.pos[i0 + 2]);
        // کمی عقب‌تر از سرِ بازیکن (در صفحهٔ عمودی بیشتر) تا چهرهٔ جلویی کل کادر را نپوشاند
        const dx = p.x - look.x, dz = p.z - look.z, dl = Math.hypot(dx, dz) || 1, back = cam.aspect < 1 ? 1.1 : 0.35;
        head.set(p.x + (dx / dl) * back, p.y + 1.55, p.z + (dz / dl) * back);
        const k = 1 - Math.exp(-dt * 6);
        cam.position.lerp(head, k);
        rig.look.lerp(look, k);
        if (rig.shakeAmt > 0) {
          cam.position.x += (Math.random() - 0.5) * rig.shakeAmt * 0.3;
          cam.position.y += (Math.random() - 0.5) * rig.shakeAmt * 0.3;
          rig.shakeAmt = Math.max(0, rig.shakeAmt - dt * 0.6);
        }
        cam.lookAt(rig.look);
        if (Math.abs(cam.fov - 72) > 0.05) { cam.fov = damp(cam.fov, 72, 4, dt); cam.updateProjectionMatrix(); }
      };
    },
    stopGrabCam() {
      const rig = g.rig;
      if (Object.prototype.hasOwnProperty.call(rig, 'update')) delete rig.update;
      if (this.arms) this.arms.visible = false;
      g.player.char.root.visible = true;
    },
    fall() {
      if (g.finished) return;
      const cp = this.path.platS.get(g.checkpoint.plat) ?? 0;
      this.chase.pushBack(cp - 16, 1.0);
      this.ps = cp;
    },
    setVig(v) {
      if (Math.abs(v - this.vigV) < 0.02 && v > 0) return;
      this.vigV = v;
      this.vig.style.opacity = v.toFixed(2);
    },
    visual(dt, realDt, st) {
      if (!this.horde) return;
      if (g.qualityKey !== this.qk) {
        // کیفیت عوض شد: گروه با تعداد تازه
        this.horde.dispose();
        this.horde = new Horde(g, COUNT[g.qualityKey] || 12, g.L.seed ^ 0x2b1d);
        this.qk = g.qualityKey;
      }
      const H = this.horde, U = H.U;
      const play = st === 'play' && !g.finished;
      U.uTime.value += dt;
      const moving = play && this.chase.speed > 0.3;
      U.uMove.value = damp(U.uMove.value, this.caught ? 0.35 : moving ? 1 : 0.25, 3, dt);
      if (this.caught) {
        this.grabT += dt;
        U.uReach.value = Math.min(1, this.grabT * 1.6);
        if (this.arms && this.arms.visible) {
          const e = Math.min(1, this.grabT / 0.75), k = 1 - (1 - e) * (1 - e);
          this.arms.position.set(Math.sin(this.grabT * 31) * 0.01, -0.42 * (1 - k) + Math.sin(this.grabT * 17) * 0.012, -0.3 * (1 - k));
          this.arms.rotation.set(0, 0, Math.sin(this.grabT * 9) * 0.04);
          // صفحهٔ باریک (گوشی عمودی): دست‌ها نزدیک‌تر به وسط تا در کادر بمانند
          this.arms.scale.x = clamp(g.camera.aspect * 1.25, 0.5, 1);
        }
      } else U.uReach.value = damp(U.uReach.value, play && this.gap < 4 ? 0.6 : 0, 4, dt);
      H.update(dt, this.path, this.chase.s, this.edge, this.caught ? grab : null);
      this.craft.update(dt, g.t, this.won);
      // ضربان قلب، لبهٔ قرمز و ناله
      let near = 0;
      if (play) {
        near = clamp(1 - (this.gap - 2) / 12, 0, 1);
        if (near > 0) {
          this.beatT -= dt;
          if (this.beatT <= 0) { this.beatT = 1.05 - 0.6 * near; heartbeat(g.audio, 0.18 + 0.4 * near); this.pulse = 1; }
        }
        this.moanT -= dt;
        if (this.moanT <= 0 && this.gap < 32) {
          this.moanT = 2.2 + Math.random() * 2.6;
          const cam = g.rig.cam, yaw = g.rig.yaw;
          const dx = H.pos[0] - cam.position.x, dz = H.pos[2] - cam.position.z, dl = Math.hypot(dx, dz) || 1;
          moan(g.audio, 0.18 + 0.4 * clamp(1 - this.gap / 32, 0, 1), clamp((dx * -Math.cos(yaw) + dz * Math.sin(yaw)) / dl, -0.8, 0.8));
        }
      }
      this.pulse = Math.max(0, this.pulse - dt * 3);
      this.setVig(this.caught && st !== 'results' ? 0.85 : near * (0.32 + 0.38 * this.pulse));
    },
    finishing(ctx) {
      const st2 = g.save.data.stats2 || (g.save.data.stats2 = {});
      const close = this.minGap < 1e8 ? Math.max(0, this.minGap) : 0;
      if (this.botsCaught) ctx.lines.push(`🧟 رقیب‌های گیرافتاده: ${fa(this.botsCaught)}`);
      if (ctx.lose) {
        ctx.flatReward = Math.round(10 + this.level * 0.3);
        if (!this.caught) return;
        ctx.lines.push('💡 روی سکوهای سخت معطل نکن؛ گروه کم‌کم تندتر می‌شود.');
        return;
      }
      this.won = true;
      ctx.win = true;
      ctx.title = '🚁 بالگرد نجات رسید — فرار کردی!';
      ctx.rewardMul = 1.4;
      ctx.lines.push(`😰 نزدیک‌ترین فاصلهٔ زامبی‌ها: ${faNum(Math.round(close * 10) / 10)} متر`);
      const prev = st2.zombieBest || 0;
      if (!prev || ctx.time < prev) { st2.zombieBest = ctx.time; if (prev) ctx.lines.push(`🏆 سریع‌ترین فرار: ${formatTime(ctx.time)}`); }
      modes.winStat('zombie');
    },
    results(ctx) {
      this.stopGrabCam();
      this.setVig(0);
      // باخت: مدال و ستارهٔ زمانی معنا ندارد (ثبت هم نمی‌شود)
      if (ctx.lose) document.getElementById('resMedal').innerHTML = '';
      g.ui.resultButton('🧟 فرار تازه', () => modes.begin('zombie', { salt: newSalt() }), 'primary');
    },
    cleanupScene() {
      this.stopGrabCam();
      if (this.horde) { this.horde.dispose(); this.horde = null; }
      if (this.craft) { this.craft.dispose(); this.craft = null; }
    },
    cleanup() {
      this.cleanupScene();
      if (this.arms) {
        g.scene.remove(this.arms);
        this.arms.geometry.dispose();
        this.arms.material.dispose();
        this.arms = null;
      }
      if (this.vig) { this.vig.remove(); this.vig = null; }
    },
  };
  return M;
}
