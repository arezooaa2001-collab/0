// شب و نئون (۵.۰): نسخهٔ شبانهٔ هر محیط، تنظیم «زمان روز» (خودکار با ساعت واقعی، همیشه روز، همیشه شب، چرخه)،
// نوار نورانی لبه‌های زیرین سکوها و چراغ‌های دیواری (یک مش ادغام‌شده + یک ابر نقطه) و چرخهٔ روز ← غروب ← شب
// وسط مسابقه که روی تغییر هوای world.dyn سوار می‌شود (پایهٔ هوا را عوض می‌کند، خود هوا سر جایش می‌ماند).
import * as THREE from 'three';
import { nightVariant } from './social-logic.js';
import { clamp, smoothstep } from './util.js';

// ---------- زمان روز ----------
export const TOD_MODES = ['auto', 'day', 'night', 'cycle'];
export const TOD_LABELS = { auto: 'خودکار (ساعت واقعی)', day: 'همیشه روز', night: 'همیشه شب', cycle: 'چرخه (روز ← غروب ← شب)' };
// تنظیم ذخیره‌شده (save.s.timeOfDay)؛ مقدار ناشناخته = خودکار
export const todSetting = (save) => {
  const v = save && save.s && save.s.timeOfDay;
  return TOD_MODES.includes(v) ? v : 'auto';
};
// شب واقعی: از ساعت ۱۹ تا ۶ صبح
export const isNightHour = (date = new Date()) => {
  const h = date.getHours();
  return h >= 19 || h < 6;
};
// حالت مؤثر برای یک محیط: 'day' | 'night' | 'cycle' (محیط ذاتاً شب، چرخه ندارد و از اول شب است)
export function resolveTod(mode, theme, date) {
  if (mode === 'night' || (mode === 'auto' && isNightHour(date))) return 'night';
  if (mode === 'cycle') return theme && theme.night >= 0.6 ? 'night' : 'cycle';
  return 'day';
}

// ---------- نسخهٔ شبانهٔ محیط ----------
const mixHex = (a, b, k) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
};
const nightCache = new WeakMap();
// روی nightVariant بخش اجتماعی: آسمان آبی‌تر، ماه به‌جای خورشید، ستاره و درخشش بیشتر.
// محیط‌های ذاتاً شب (نئون، سینث، فضا…) آسمانشان را نگه می‌دارند و فقط نئون و درخشش می‌گیرند.
export function nightTheme(t) {
  let n = nightCache.get(t);
  if (n) return n;
  if (t.night >= 0.6) n = { ...t };
  else {
    n = nightVariant(t);
    n.sky = { top: mixHex(n.sky.top, '#0b1033', 0.5), horizon: mixHex(n.sky.horizon, '#1d2552', 0.5), bottom: mixHex(n.sky.bottom, '#080a1a', 0.4) };
    n.sun = { ...t.sun, color: '#c9d6ff', intensity: t.sun.intensity * 0.32, elev: Math.max(32, t.sun.elev), size: 0.55 };
    n.hemi = { sky: mixHex(t.hemi.sky, '#4a5ad0', 0.55), ground: mixHex(t.hemi.ground, '#1a1430', 0.6), intensity: t.hemi.intensity * 0.55 };
    n.fog = t.fog * 0.85;
    n.clouds = t.clouds * 0.5;
    n.exposure = t.exposure * 1.1;
    // زمین (ابر، برف، شن، آب…) هم زیر نور ماه تیره‌تر
    if (t.groundColor) n.groundColor = t.groundColor.map((c) => mixHex(c, '#141a36', 0.55));
    n.bloom = [t.bloom[0] * 1.2 + 0.1, t.bloom[1], Math.max(0.62, t.bloom[2] - 0.08)];
  }
  n.night = 1;
  n.stars = Math.max(n.stars || 0, 1);
  nightCache.set(t, n);
  return n;
}

// ---------- نئون روی مسیر ----------
const GLOW_VERT = /* glsl */ `
  attribute vec3 aColor; attribute float aSize;
  uniform float uK, uFogDensity, uTime, uViewH;
  varying vec3 vCol;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(1.0, -mv.z);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 0.85);
    vCol = aColor * uK * (1.0 - fog) * (0.9 + 0.1 * sin(uTime * 5.0 + position.x * 1.7 + position.z));
    gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uViewH * 0.5 / d, 0.0, 256.0);
  }`;
const GLOW_FRAG = /* glsl */ `
  varying vec3 vCol;
  void main(){
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vCol, exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r)));
  }`;

// جعبهٔ کوچک (۸ رأس) در مختصات سکو → آرایه‌ها
function pushBox(B, p, lx, ly, lz, hx, hy, hz, col) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), base = B.pos.length / 3;
  for (let i = 0; i < 8; i++) {
    const x = lx + (i & 1 ? hx : -hx), y = ly + (i & 2 ? hy : -hy), z = lz + (i & 4 ? hz : -hz);
    B.pos.push(p.x + x * c + z * s, p.y + y, p.z - x * s + z * c);
    B.col.push(col.r, col.g, col.b);
  }
  for (const f of [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]) B.idx.push(base + f);
}
const STATIC_KINDS = new Set(['static', 'checkpoint', 'ice', 'conveyor', 'bounce', 'start', 'finish']);

// از Course.build: در حالت شب یا چرخه، یا همیشه برای محیط‌های strips (نئون، سینث، سیاره‌ها)؛
// کیفیت کم: فقط لبه‌های روشن‌تر، بدون نوار و چراغ
export function addNeon(course) {
  const ctx = course.ctx, w = ctx.world, q = ctx.quality, L = course.L;
  if (!w || !q || !q.post || !(L.theme.strips || w.tod === 'night' || w.tod === 'cycle')) return null;
  const trim = course.trimColor();
  const hsl = {};
  trim.getHSL(hsl);
  // نوار زیرین همان رنگ لبه با کمی جابه‌جایی فام؛ چراغ‌ها گرم (در محیط‌های نئونی هم‌رنگ لبه)
  const strip = L.theme.stripColor ? new THREE.Color(L.theme.stripColor) : new THREE.Color().setHSL((hsl.h + 0.06) % 1, Math.max(0.75, hsl.s), 0.55);
  const warm = L.theme.night >= 0.6 ? trim.clone() : new THREE.Color('#ffd49a');
  const S = { pos: [], col: [], idx: [] }, G = { pos: [], col: [], size: [] };
  const t = 0.035, out = 0.02;
  let lamps = 0;
  for (const p of L.platforms) {
    if (!STATIC_KINDS.has(p.kind) || p.hidden) continue;
    const y0 = -p.sy / 2 + 0.07;
    if (p.shape === 'cyl') {
      const n = Math.max(16, Math.round(p.r * 7));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, r = p.r + out;
        pushBox(S, { ...p, yaw: p.yaw + a }, 0, y0, r, (Math.PI * r) / n + 0.01, t, t, strip);
      }
      continue;
    }
    const hx = p.sx / 2 + out, hz = p.sz / 2 + out;
    pushBox(S, p, 0, y0, hz, hx, t, t, strip);
    pushBox(S, p, 0, y0, -hz, hx, t, t, strip);
    pushBox(S, p, hx, y0, 0, t, t, hz, strip);
    pushBox(S, p, -hx, y0, 0, t, t, hz, strip);
    // خط‌های عمودی گوشه‌ها: قاب نورانی کامل دور تختهٔ سکو
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) pushBox(S, p, sx * hx, 0, sz * hz, t, p.sy / 2 - 0.05, t, strip);
    // چراغ دیواری وسط دو ضلع بلند (زیر لبهٔ بالا، بیرون از سطح دویدن)
    if (p.sz >= 6 && lamps < 48) {
      const side = p.sx / 2 + 0.07, ly = p.sy / 2 - 0.42;
      for (const k of [-1, 1]) {
        pushBox(S, p, k * side, ly, 0, 0.06, 0.12, 0.09, warm);
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw), lx = k * (side + 0.3);
        G.pos.push(p.x + lx * c, p.y + ly, p.z - lx * s);
        G.col.push(warm.r * 1.6, warm.g * 1.6, warm.b * 1.6);
        G.size.push(2.6);
        lamps++;
      }
    }
  }
  if (!S.idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(S.col, 3));
  geo.setIndex(S.idx);
  geo.computeBoundingSphere();
  const stripMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1, 1, 1), side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, stripMat);
  mesh.name = 'neon-strips';
  course.group.add(mesh);
  let pts = null;
  if (G.pos.length) {
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
    g2.setAttribute('aColor', new THREE.Float32BufferAttribute(G.col, 3));
    g2.setAttribute('aSize', new THREE.Float32BufferAttribute(G.size, 1));
    const sh = w.shared;
    const gm = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 1 }, uFogDensity: sh.uFogDensity, uTime: sh.uTime, uViewH: { value: Math.max(1, (w.renderer && w.renderer.domElement.height) || 800) } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    pts = new THREE.Points(g2, gm);
    pts.frustumCulled = false;
    pts.name = 'neon-lamps';
    course.group.add(pts);
  }
  const info = { mesh, pts, stripMat, k: -1, boost: course.palette.trimBoost || 1.4, trim, night0: L.theme.night, col0: course.colMat ? course.colMat.emissiveIntensity : 0 };
  course.neon = info;
  setNeon(course, L.theme.strips ? 1 : w.neon || 0);
  return info;
}

// شدت نئون (۰ تا ۱) روی لبه‌ها، نوارها، چراغ‌ها و پنجره‌های ستون‌ها؛ چرخه هر بار که تغییر کند صدایش می‌زند
export function setNeon(course, k) {
  const n = course && course.neon;
  if (!n || Math.abs(n.k - k) < 0.01) return;
  n.k = k;
  // محیط‌های روزانه در شب کمی ملایم‌تر از محیط‌های ذاتاً نئونی (سکوهای روشن‌شان زیر درخشش نسوزد)
  const native = n.night0 >= 0.6, night = Math.max(n.night0, k * (native ? 1 : 0.72));
  course.mats.trim.color.copy(n.trim).multiplyScalar(n.boost * (0.8 + night * 0.9));
  n.mesh.visible = k > 0.02;
  n.stripMat.color.setScalar((native ? 1.9 : 1.45) * k);
  if (n.pts) {
    n.pts.visible = k > 0.02;
    n.pts.material.uniforms.uK.value = k;
  }
  const cm = course.colMat, th = course.L.theme;
  if (cm && th.column === 'building') cm.emissiveIntensity = (0.18 + night * 0.75) * (th.lit ?? 1);
}

// ---------- چرخهٔ روز ← غروب ← شب ----------
const col = () => new THREE.Color();
const state = () => ({ g1: col(), g2: col(), top: col(), hor: col(), bot: col(), sunDir: new THREE.Vector3(), sunCol: col(), sunI: 0, skySun: col(), hemiI: 0, hemiCol: col(), hemiGr: col(), fog: 0, fogCol: col(), clouds: 0, stars: 0, night: 0, env: 0, exposure: 1, b0: 0, b2: 0 });
const dirAt = (out, from, elevDeg) => {
  const hz = Math.hypot(from.x, from.z) || 1, e = THREE.MathUtils.degToRad(elevDeg);
  return out.set((from.x / hz) * Math.cos(e), Math.sin(e), (from.z / hz) * Math.cos(e)).normalize();
};
function lerpState(o, a, b, k) {
  for (const key of ['g1', 'g2', 'top', 'hor', 'bot', 'sunCol', 'skySun', 'hemiCol', 'hemiGr', 'fogCol']) o[key].copy(a[key]).lerp(b[key], k);
  o.sunDir.copy(a.sunDir).lerp(b.sunDir, k).normalize();
  for (const key of ['sunI', 'hemiI', 'fog', 'clouds', 'stars', 'night', 'env', 'exposure', 'b0', 'b2']) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
}

export class DayCycle {
  // world: محیط اعمال‌شده (روز)؛ delay و dur به ثانیهٔ زمان بازی
  constructor(world, { delay = 3, dur = 60 } = {}) {
    this.w = world;
    this.t = 0;
    this.delay = delay;
    this.dur = dur;
    this.k = -1;
    this.neon = 0;
    if (world.dyn && world.dyn.kind === 'dusk') world.stopDynamic(); // غروب خود چرخه جای غروب تصادفی را می‌گیرد
    const u = world.sky.material.uniforms;
    const D = (this.D = state()), M = (this.M = state()), N = (this.N = state());
    D.top.copy(u.uTop.value); D.hor.copy(u.uHorizon.value); D.bot.copy(u.uBottom.value);
    D.sunDir.copy(world.sunDir); D.sunCol.copy(world.sun.color); D.sunI = world.sun.intensity; D.skySun.copy(u.uSunColor.value);
    D.hemiI = world.hemi.intensity; D.hemiCol.copy(world.hemi.color); D.hemiGr.copy(world.hemi.groundColor);
    D.fog = world.scene.fog.density; D.fogCol.copy(world.scene.fog.color); D.clouds = u.uClouds.value; D.stars = u.uStars.value;
    const gu = (this.gu = world.ground && world.ground.material && world.ground.material.uniforms && world.ground.material.uniforms.uC1 ? world.ground.material.uniforms : null);
    if (gu) { D.g1.copy(gu.uC1.value); D.g2.copy(gu.uC2.value); }
    D.night = world.night || 0; D.env = world.scene.environmentIntensity; D.exposure = world.exposure; D.b0 = world.bloom[0]; D.b2 = world.bloom[2];
    // غروب (نیمهٔ راه): مثل تغییر «غروب» world.js
    lerpState(M, D, D, 0);
    dirAt(M.sunDir, D.sunDir, 5);
    M.sunCol.lerp(col().set('#ff7a3a'), 0.75);
    M.hor.lerp(col().set('#ff8a4a'), 0.6);
    M.top.lerp(col().set('#3a2a66'), 0.45);
    M.skySun.lerp(col().set('#ff6a2a'), 0.6);
    M.fogCol.lerp(col().set('#c46a4a'), 0.45);
    M.g1.multiplyScalar(0.85); M.g2.multiplyScalar(0.85);
    M.sunI *= 0.65;
    M.hemiI *= 0.7;
    M.exposure *= 0.95;
    M.b0 = D.b0 * 1.15;
    // شب: نسخهٔ شبانهٔ همین محیط (ماه از همان سمت خورشید)
    const nt = nightTheme(world.theme);
    N.top.set(nt.sky.top); N.hor.set(nt.sky.horizon); N.bot.set(nt.sky.bottom);
    if (gu) { N.g1.copy(D.g1); N.g2.copy(D.g2); if (nt.groundColor) { N.g1.set(nt.groundColor[0]); N.g2.set(nt.groundColor[1]); } }
    dirAt(N.sunDir, D.sunDir, nt.sun.elev);
    N.sunCol.set(nt.sun.color); N.sunI = nt.sun.intensity;
    N.skySun.copy(N.sunCol).multiplyScalar(Math.min(1.4, 0.35 + N.sunI * 0.22));
    N.hemiCol.set(nt.hemi.sky).lerp(N.top, 0.25); N.hemiGr.set(nt.hemi.ground); N.hemiI = nt.hemi.intensity;
    N.fog = nt.fog; N.fogCol.copy(N.hor).lerp(N.bot, 0.15); N.clouds = nt.clouds; N.stars = 1; N.night = 1;
    N.env = 0.5; N.exposure = nt.exposure; N.b0 = nt.bloom[0]; N.b2 = nt.bloom[2];
    this.S = state();
    // اگر هوایی در کار نباشد، نوشتن از راه applyDynamic با یک «هوای خالی»
    this.pseudo = { kind: 'cycle', k: 0, base: { sunDir: new THREE.Vector3(), sunI: 0, sunCol: col(), fog: 0, fogCol: col(), top: col(), hor: col(), hemi: 0, skySun: col(), clouds: 0 } };
  }
  update(dt) {
    this.t += dt;
    const x = clamp((this.t - this.delay) / this.dur, 0, 1);
    if (this.k >= 0 && Math.abs(x - this.k) < 0.002) return false;
    this.k = x;
    const S = x < 0.5 ? lerpState(this.S, this.D, this.M, smoothstep(0, 1, x * 2)) : lerpState(this.S, this.M, this.N, smoothstep(0, 1, x * 2 - 1));
    this.neon = smoothstep(0.55, 0.9, x);
    this.write(S);
    return true;
  }
  write(S) {
    const w = this.w, u = w.sky.material.uniforms, sh = w.shared;
    const d = w.dyn && w.dyn.kind !== 'dusk' ? w.dyn : null;
    const B = d ? d.base : this.pseudo.base;
    B.sunDir.copy(S.sunDir); B.sunI = S.sunI; B.sunCol.copy(S.sunCol); B.fog = S.fog; B.fogCol.copy(S.fogCol);
    B.top.copy(S.top); B.hor.copy(S.hor); B.hemi = S.hemiI; B.skySun.copy(S.skySun); B.clouds = S.clouds;
    w.applyDynamic(d || this.pseudo, d ? Math.max(0, d.k) : 0);
    u.uBottom.value.copy(S.bot);
    if (this.gu) { this.gu.uC1.value.copy(S.g1); this.gu.uC2.value.copy(S.g2); }
    u.uStars.value = S.stars;
    if (w.skyColors) { w.skyColors.top.copy(u.uTop.value); w.skyColors.hor.copy(u.uHorizon.value); }
    w.hemi.color.copy(S.hemiCol);
    w.hemi.groundColor.copy(S.hemiGr);
    sh.uHemiSky.value.copy(S.hemiCol).multiplyScalar(w.hemi.intensity * 0.55);
    sh.uHemiGround.value.copy(S.hemiGr).multiplyScalar(w.hemi.intensity * 0.4);
    sh.uNight.value = w.night = S.night;
    w.fill.intensity = 0.25 + S.night * 0.25;
    w.scene.environmentIntensity = S.env;
    w.exposure = S.exposure;
    w.bloom[0] = S.b0;
    w.bloom[2] = S.b2;
    w.neon = this.neon;
  }
}
