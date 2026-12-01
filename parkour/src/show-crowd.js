// تماشاچی‌های خط پایان (آزمایشگاه: crowd): دو جایگاه کنار سکوی پایان با جمعیتی سادهٔ نمونه‌سازی‌شده.
// - هزینه: ۲ فراخوان رسم (جایگاه‌ها + جمعیت InstancedMesh). انیمیشن بالا پریدن، دست تکان دادن و تشویق کاملاً
//   در شیدر رأس است (بدون کار CPU در هر فریم جز دو uniform)؛ فلاش دوربین‌ها با ذرات همین بازی.
// - تعداد با کیفیت گرافیک؛ در کیفیت «کم» ساخته نمی‌شود.
// - هیجان: با نزدیک شدن بازیکن به پایان بالا می‌رود، با رسیدن رقبا کمی و با رسیدن خود بازیکن به اوج می‌رسد.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, smoothstep, mulberry32 } from './util.js';
import { linColor, paint } from './show-util.js';

const V3 = THREE.Vector3;
// ردیف‌ها و نفرات هر ردیف در هر جایگاه
const SIZES = { medium: [3, 12], high: [4, 15], ultra: [5, 18] };
const ROW_D = 0.85, ROW_H = 0.42, GAP = 0.9, BOTTOM = -1.1;
const SHIRTS = ['#ff5c5c', '#ffb13d', '#ffe14d', '#4dd68c', '#3dc6ff', '#6b7bff', '#c45cff', '#ff5ca8', '#f4f4f4', '#2b2b3d', '#ff7a3d', '#2fd0a0'];

// یک آدمک ساده: تنه، سر، دو دست (aPart: ۰ تنه، ۱ سر، ۲ دست چپ، ۳ دست راست)
function figureGeometry() {
  const parts = [];
  const add = (geo, id) => {
    geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(id), 1));
    parts.push(geo);
  };
  const body = new THREE.CylinderGeometry(0.19, 0.25, 0.62, 7);
  body.translate(0, 0.36, 0);
  add(body, 0);
  const head = new THREE.SphereGeometry(0.16, 9, 7);
  head.translate(0, 0.86, 0);
  add(head, 1);
  for (const k of [1, -1]) {
    const arm = new THREE.BoxGeometry(0.08, 0.44, 0.08);
    arm.translate(k * 0.25, 0.42, 0);
    add(arm, k > 0 ? 2 : 3);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

export class Crowd {
  constructor(game) {
    this.g = game;
    this.group = null;
    this.uTime = { value: 0 };
    this.uExcite = { value: 0.3 };
    this.ex = 0.3;
    this.boost = 0;
    this.boostT = 0;
    this.finished = 0;
    this.chk = 0;
    this.flashT = 0;
    this.prog = 0;
    this.v = new V3();
    game.on('levelLoaded', () => this.rebuild());
    game.on('finish', (ctx) => { if (!ctx.lose) this.cheer(1, 6); });
    game.on('frame', (dt, realDt, st) => this.frame(dt, realDt, st));
  }
  get count() {
    return this.mesh ? this.mesh.count : 0;
  }
  want() {
    const g = this.g;
    return g.save.lab('crowd') && g.qualityKey !== 'low' && !!SIZES[g.qualityKey] && !!(g.L && g.L.finish);
  }
  // هیجان موقت (۰…۱) برای چند ثانیه
  cheer(level, sec) {
    if (level >= this.boost || this.boostT <= 0) { this.boost = level; this.boostT = sec; }
  }

  // برای هر مرحله و کیفیت یک بار ساخته می‌شود (و با خاموش/روشن کردن آزمایشگاه)
  rebuild() {
    const g = this.g, want = this.want();
    this.dispose();
    this.builtL = g.L;
    this.builtKey = want ? g.qualityKey : 'off';
    this.finished = 0;
    this.boost = 0;
    this.boostT = 0;
    if (want) this.build();
  }
  build() {
    const g = this.g, L = g.L, P = L.platforms[L.finish.plat];
    if (!P) return;
    const th = L.theme || {}, [rows, per] = SIZES[g.qualityKey];
    const sx = P.sx || P.r * 2 || 10, sz = P.sz || P.r * 2 || 10;
    const len = clamp(sz - 1.5, 5, 13);
    const rng = mulberry32((L.seed || 1) ^ 0xc40d);
    const group = new THREE.Group();
    group.position.set(P.x, P.top, P.z);
    group.rotation.y = P.yaw;
    group.updateMatrixWorld(true);
    // جایگاهی که در برج یا سکوی دیگری فرو برود ساخته نمی‌شود
    const depth = rows * ROW_D + 0.3;
    const sides = [-1, 1].filter((k) => {
      const c = group.localToWorld(this.v.set(k * (sx / 2 + GAP + depth / 2), 0, 0));
      const rad = Math.hypot(len / 2, depth / 2);
      if (L.tower && Math.hypot(c.x - (L.tower.x || 0), c.z - (L.tower.z || 0)) < L.tower.r + rad + 1) return false;
      for (const p of L.platforms) {
        if (p === P || Math.abs(p.top - P.top) > 10) continue;
        const b = p.shape === 'cyl' ? p.r : Math.hypot(p.sx, p.sz) / 2;
        if (Math.hypot(p.x - c.x, p.z - c.z) < b + rad * 0.8) return false;
      }
      return true;
    });
    if (!sides.length) return;
    const pal = th.palette || ['#c9c4d6'];
    const seat = [linColor(pal[0]).lerp(linColor('#23203a'), 0.45), linColor(pal[1] || pal[0]).lerp(linColor('#23203a'), 0.55)];
    const wall = linColor(pal[2] || pal[0]).lerp(linColor('#120f22'), 0.7);
    const trim = linColor(th.trim || '#ffc94a');
    const parts = [];
    const box = (w, h, d, x, y, z, col) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      geo.translate(x, y, z);
      parts.push(paint(geo, col));
    };
    const pillar = P.column && th.column !== 'none' && g.world && g.world.groundY !== undefined;
    const seats = [];
    for (const k of sides) {
      const inner = sx / 2 + GAP;
      for (let r = 0; r < rows; r++) {
        const top = 0.25 + r * ROW_H, xc = k * (inner + (r + 0.5) * ROW_D);
        box(ROW_D, top - BOTTOM, len, xc, (top + BOTTOM) / 2, 0, seat[r % 2]);
        for (let i = 0; i < per; i++) {
          if (rng() < 0.08) continue; // چند صندلی خالی
          seats.push([xc + (rng() - 0.5) * 0.22, top, -len / 2 + ((i + 0.5) * len) / per + (rng() - 0.5) * 0.25, k]);
        }
      }
      const outer = inner + rows * ROW_D;
      const roofY = 0.25 + (rows - 1) * ROW_H + 2.7;
      box(0.06, 0.08, len, k * (inner - 0.03), 0.62, 0, trim); // نردهٔ جلو
      for (const z of [-len / 2, len / 2]) box(0.06, 0.62 - BOTTOM, 0.06, k * (inner - 0.03), (0.62 + BOTTOM) / 2, z, trim);
      box(0.26, roofY - BOTTOM, len + 0.3, k * (outer + 0.13), (roofY + BOTTOM) / 2, 0, wall); // دیوار پشت
      const roofW = outer - inner + 0.6;
      const roof = new THREE.BoxGeometry(roofW, 0.16, len + 0.6);
      roof.rotateZ(k * 0.14);
      roof.translate(k * (outer + 0.26 - roofW / 2), roofY, 0);
      parts.push(paint(roof, wall));
      box(0.1, 0.1, len + 0.6, k * (inner - 0.25), roofY - k * Math.sin(0.14) * roofW * 0.5 - 0.1, 0, trim); // لبهٔ سقف
      for (const z of [-len / 2 - 0.15, len / 2 + 0.15]) box(outer - inner + 0.3, roofY - BOTTOM, 0.18, k * (inner + (outer - inner) / 2), (roofY + BOTTOM) / 2, z, wall); // دیوارهای کناری
      // زیر جایگاه: ستون تا زمین یا تکهٔ معلق
      const w = outer - inner + 0.2;
      if (pillar) {
        const h = P.top + BOTTOM - g.world.groundY;
        if (h > 1) box(w * 0.55, h, len * 0.55, k * (inner + w / 2), BOTTOM - h / 2, 0, wall);
      } else {
        const un = new THREE.CylinderGeometry(0.71, 0.18, 2.4, 4, 1);
        un.rotateY(Math.PI / 4);
        un.scale(w, 1, len);
        un.translate(k * (inner + w / 2), BOTTOM - 1.2, 0);
        parts.push(paint(un, wall));
      }
    }
    const standGeo = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const standMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.08 });
    const stands = new THREE.Mesh(standGeo, standMat);
    stands.receiveShadow = true;
    stands.castShadow = g.qualityKey !== 'medium';
    group.add(stands);
    // جمعیت
    const n = seats.length;
    const geo = figureGeometry();
    const data = new Float32Array(n * 4);
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (sh) => this.patchShader(sh);
    mat.customProgramCacheKey = () => 'show-crowd';
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3(), pos = new V3(), col = new THREE.Color();
    const yAxis = new V3(0, 1, 0);
    this.heads = new Float32Array(n * 3);
    const shirts = [...SHIRTS, ...pal, th.trim || '#ffc94a'];
    for (let i = 0; i < n; i++) {
      const [x, y, z, k] = seats[i];
      const s = 1.25 + rng() * 0.25;
      pos.set(x, y, z);
      q.setFromAxisAngle(yAxis, -k * Math.PI / 2 + (rng() - 0.5) * 0.5 - z * 0.02 * k);
      sc.setScalar(s);
      mesh.setMatrixAt(i, m.compose(pos, q, sc));
      mesh.setColorAt(i, col.set(shirts[Math.floor(rng() * shirts.length)]));
      data[i * 4] = rng();
      data[i * 4 + 1] = Math.pow(rng(), 1.4);
      data[i * 4 + 2] = rng();
      data[i * 4 + 3] = rng();
      group.localToWorld(pos.set(x, y + 0.9 * s, z));
      this.heads[i * 3] = pos.x; this.heads[i * 3 + 1] = pos.y; this.heads[i * 3 + 2] = pos.z;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 1.2;
    group.add(mesh);
    g.scene.add(group);
    this.group = group;
    this.mesh = mesh;
    this.center = group.position.clone();
  }
  // انیمیشن تشویق در شیدر رأس (ماده Lambert با چند خط افزوده)
  patchShader(sh) {
    sh.uniforms.uTime = this.uTime;
    sh.uniforms.uExcite = this.uExcite;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart;
attribute vec4 aData;
uniform float uTime;
uniform float uExcite;
float sAng;
float sHop;
float sSide;
vec3 sRot(vec3 p, vec2 c, float a) { vec2 d = p.xy - c; float cs = cos(a), sn = sin(a); return vec3(c + vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y), p.z); }`)
      .replace('#include <beginnormal_vertex>', `
float sEx = clamp(uExcite * (0.55 + aData.w * 0.7), 0.0, 1.0);
float sT = uTime * (2.6 + sEx * 4.5 + aData.w) + aData.x * 6.2831;
sSide = aPart < 2.5 ? 1.0 : -1.0;
float sLift = mix(0.12, 2.65, clamp(sEx * 1.35 - 0.15 + aData.z * 0.45, 0.0, 1.0));
sAng = step(1.5, aPart) * sSide * (sLift + sin(sT * 1.4 + sSide * 1.7) * (0.22 + 0.5 * sEx));
sHop = max(0.0, sin(sT)) * (0.025 + 0.2 * sEx * sEx);
vec3 objectNormal = sRot(vec3(normal), vec2(0.0), sAng);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = sRot(vec3(position), vec2(sSide * 0.25, 0.64), sAng);
transformed.y += sHop;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
float sHead = step(0.5, aPart) * step(aPart, 1.5);
vec3 sSkin = mix(vec3(0.87, 0.57, 0.38), vec3(0.25, 0.1, 0.045), aData.y);
vec3 sHair = mix(vec3(0.03, 0.02, 0.015), vec3(0.3, 0.12, 0.04), fract(aData.y * 7.0));
vColor.rgb = mix(vColor.rgb, mix(sSkin, sHair, step(0.95, position.y) * step(0.35, aData.z)), sHead);
#endif`);
  }

  frame(dt, realDt, st) {
    const g = this.g;
    if (this.builtL !== g.L || this.builtKey !== (this.want() ? g.qualityKey : 'off')) this.rebuild();
    if (!this.group) return;
    // هیجان پایه بر اساس وضعیت مسابقه (هر ۰٫۲۵ ثانیه)
    this.chk -= realDt;
    if (this.chk <= 0) {
      this.chk = 0.25;
      let fin = 0;
      for (const b of g.bots.bots) if (b.finished && !b.out) fin++;
      if (fin > this.finished && st !== 'results') this.cheer(0.8, 2.4);
      this.finished = fin;
      const pl = g.player, n = g.L.route.length || 1;
      this.prog = st === 'play' ? g.bots.playerProgress(pl.lastGround ? pl.lastGround.p : null) / n : 0;
    }
    this.tick(dt, realDt);
  }
  // زمان شیدر (زمان بازی؛ در صحنهٔ آهسته آهسته)، هیجان (زمان واقعی) و فلاش دوربین‌ها؛ در بازپخش هم از show.js
  tick(dt, realDt = dt) {
    if (!this.group) return;
    const g = this.g, st = g.state;
    this.boostT -= realDt;
    let target = st === 'results' ? 0.6 : st === 'play' ? 0.28 + 0.4 * smoothstep(0.7, 0.97, this.prog) : 0.32;
    if (this.boostT > 0) target = Math.max(target, this.boost);
    this.ex = damp(this.ex, target, this.boostT > 0 ? 6 : 1.5, realDt);
    this.uExcite.value = this.ex;
    this.uTime.value += dt;
    // فلاش دوربین تماشاچی‌ها (فقط وقتی دوربین نزدیک است)
    const n = this.mesh.count, cam = g.camera.position, c = this.center;
    if (!n || (cam.x - c.x) ** 2 + (cam.z - c.z) ** 2 > 95 * 95) return;
    this.flashT -= realDt * (0.5 + this.ex * this.ex * 9);
    while (this.flashT <= 0) {
      this.flashT += 1;
      const i = Math.floor(Math.random() * n) * 3, H = this.heads;
      g.particles.add.spawn(H[i], H[i + 1] + 0.12, H[i + 2], 0, 0, 0, 0.11, 0.55, 0.12, 3.2, 3.2, 3.5, 1, 0, 0);
    }
  }
  dispose() {
    if (!this.group) return;
    this.g.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    if (this.mesh.dispose) this.mesh.dispose();
    this.group = null;
    this.mesh = null;
    this.heads = null;
  }
}
