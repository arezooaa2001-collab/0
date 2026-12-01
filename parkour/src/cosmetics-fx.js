// افکت‌های ظاهری روی شخصیت: دنبالهٔ نورانی، هاله، افکت پرش و فرود، وسیلهٔ پشتی (کوله، گیتار، شمشیر، جت‌پک، بال، شنل، پرچم)
// همه از استخر ثابت استفاده می‌کنند (بدون ساختن شیء در هر فریم) و تعدادشان به کیفیت گرافیک بستگی دارد.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, smoothstep, TAU } from './util.js';

const V3 = THREE.Vector3;
// کیفیت: low=0 … ultra=3
export const QLEVEL = { low: 0, medium: 1, high: 2, ultra: 3 };
const QMUL = [0.4, 0.7, 1, 1.4];
const rgb = (hex) => new THREE.Color(hex);

// ---------- اطلس شکل ذره‌ها (۸×۲ خانهٔ ۶۴ پیکسلی) ----------
export const SHAPE = { soft: 0, pixel: 1, star: 2, spark: 3, flame: 4, petal: 5, snow: 6, coin: 7, feather: 8 };
let ATLAS = null;
function shapeAtlas() {
  if (ATLAS) return ATLAS;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  const cell = (i, fn) => { g.save(); g.translate((i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 32); fn(); g.restore(); };
  const radial = (r, stops) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, a]) => gr.addColorStop(o, `rgba(255,255,255,${a})`)); return gr; };
  cell(SHAPE.soft, () => { g.fillStyle = radial(32, [[0, 1], [0.3, 0.7], [0.65, 0.18], [1, 0]]); g.fillRect(-32, -32, 64, 64); });
  cell(SHAPE.pixel, () => { g.fillStyle = radial(32, [[0, 0.5], [1, 0]]); g.fillRect(-32, -32, 64, 64); g.fillStyle = '#fff'; g.fillRect(-17, -17, 34, 34); });
  cell(SHAPE.star, () => {
    g.fillStyle = radial(30, [[0, 0.9], [0.5, 0.25], [1, 0]]); g.fillRect(-32, -32, 64, 64);
    g.fillStyle = '#fff'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, r = i % 2 ? 9 : 24; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.fill();
  });
  cell(SHAPE.spark, () => {
    g.fillStyle = radial(14, [[0, 1], [1, 0]]); g.fillRect(-32, -32, 64, 64);
    g.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[60, 4], [4, 60]]) { g.fillStyle = radial(30, [[0, 0.9], [1, 0]]); g.fillRect(-w / 2, -h / 2, w, h); }
  });
  cell(SHAPE.flame, () => {
    const gr = g.createRadialGradient(0, 10, 2, 0, 6, 26);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -30); g.bezierCurveTo(18, -6, 22, 14, 0, 28); g.bezierCurveTo(-22, 14, -18, -6, 0, -30); g.fill();
  });
  cell(SHAPE.petal, () => {
    for (let i = 0; i < 5; i++) { g.save(); g.rotate((i / 5) * TAU); g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(0, -13, 8, 13, 0, 0, TAU); g.fill(); g.restore(); }
    g.fillStyle = 'rgba(255,240,150,1)'; g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill();
  });
  cell(SHAPE.snow, () => {
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) { g.save(); g.rotate((i / 6) * TAU); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26); g.moveTo(0, -15); g.lineTo(7, -22); g.moveTo(0, -15); g.lineTo(-7, -22); g.stroke(); g.restore(); }
  });
  cell(SHAPE.coin, () => {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 24, 26, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(120,80,0,0.6)'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 0, 18, 20, 0, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(-7, -8, 5, 8, 0.4, 0, TAU); g.fill();
  });
  cell(SHAPE.feather, () => {
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(0, 0, 10, 28, 0.35, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(160,170,190,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-9, 26); g.lineTo(9, -26); g.stroke();
  });
  ATLAS = new THREE.CanvasTexture(c);
  ATLAS.colorSpace = THREE.SRGBColorSpace;
  return ATLAS;
}

// ---------- استخر ذره با شکل‌های مختلف؛ هر ذره می‌تواند افزایشی (درخشان) یا معمولی (سکه، گلبرگ) باشد ----------
const VP = new THREE.Vector4();
export class FxPoints {
  constructor(count) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 4);
    this.sp = new Float32Array(count * 3); // اندازه، شکل، معمولی بودن
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.s0 = new Float32Array(count);
    this.s1 = new Float32Array(count);
    this.a0 = new Float32Array(count);
    this.grav = new Float32Array(count);
    this.drag = new Float32Array(count);
    this.next = 0;
    this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.posA = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colA = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.spA = new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posA);
    g.setAttribute('aColor', this.colA);
    g.setAttribute('aSP', this.spA);
    const u = { uMap: { value: shapeAtlas() }, uScale: { value: 400 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute vec3 aSP; uniform float uScale; varying vec4 vC; varying vec2 vSB;
        void main(){ vC = aColor; vSB = aSP.yz; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = aColor.a < 0.003 ? 0.0 : aSP.x * uScale * projectionMatrix[1][1] / max(0.3, -mv.z); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec4 vC; varying vec2 vSB;
        void main(){ float s = floor(vSB.x + 0.5); vec2 uv = vec2((gl_PointCoord.x + mod(s, 8.0)) * 0.125, 1.0 - (gl_PointCoord.y + floor(s / 8.0)) * 0.5);
          vec4 t = texture2D(uMap, uv); float a = vC.a * t.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * t.rgb * a, a * vSB.y); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    // اندازهٔ ذره بر حسب ارتفاع نمای فعلی
    this.points.onBeforeRender = (r) => { u.uScale.value = r.getCurrentViewport(VP).w * 0.5; };
  }
  // ذرهٔ تازه؛ blend: ۰ = درخشان افزایشی، ۱ = معمولی
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c, a, shape, blend = 0, grav = 0, drag = 0) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b;
    this.a0[i] = a;
    this.sp[i3 + 1] = shape; this.sp[i3 + 2] = blend;
    this.grav[i] = grav; this.drag[i] = drag;
    this.alive = this.n;
  }
  update(dt) {
    if (!this.alive) return;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.col[i * 4 + 3] !== 0) this.col[i * 4 + 3] = 0;
        continue;
      }
      alive++;
      this.life[i] -= dt;
      const k = 1 - Math.max(0, this.life[i]) / this.max[i];
      const i3 = i * 3, dr = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 2] *= dr;
      this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.sp[i3] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.col[i * 4 + 3] = this.a0[i] * (k < 0.12 ? k / 0.12 : 1 - Math.pow((k - 0.12) / 0.88, 1.6));
    }
    this.alive = alive;
    this.posA.needsUpdate = this.colA.needsUpdate = this.spA.needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------- حلقهٔ موج ضربه روی زمین ----------
const RING_VS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
function ringMaterial(fs, uniforms) {
  return new THREE.ShaderMaterial({ uniforms, vertexShader: RING_VS, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
}
const WAVE_FS = /* glsl */ `uniform vec3 uColor; uniform float uA; uniform float uW; varying vec2 vUv;
  void main(){ float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0 - uW, 1.0 - uW * 0.4, r) * (1.0 - smoothstep(0.92, 1.0, r)); gl_FragColor = vec4(uColor * 1.6, a * uA); }`;
let PLANE = null;
const plane = () => PLANE || (PLANE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));

// منابع مشترک یک صحنه: استخر ذره و حلقه‌های موج
export class FxContext {
  constructor(scene, qkey) {
    this.scene = scene;
    this.q = QLEVEL[qkey] ?? 1;
    this.mul = QMUL[this.q];
    this.points = new FxPoints([180, 320, 520, 720][this.q]);
    scene.add(this.points.points);
    this.rings = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(plane(), ringMaterial(WAVE_FS, { uColor: { value: new THREE.Color() }, uA: { value: 0 }, uW: { value: 0.3 } }));
      m.visible = false;
      m.renderOrder = 2;
      m.userData = { t: 0, dur: 1, r: 1 };
      scene.add(m);
      this.rings.push(m);
    }
    this.nextRing = 0;
    this.c = new THREE.Color();
  }
  ring(x, y, z, color, radius, dur = 0.45, width = 0.3) {
    const m = this.rings[this.nextRing];
    this.nextRing = (this.nextRing + 1) % this.rings.length;
    m.position.set(x, y + 0.05, z);
    m.material.uniforms.uColor.value.copy(color);
    m.material.uniforms.uW.value = width;
    m.userData.t = 0; m.userData.dur = dur; m.userData.r = radius;
    m.visible = true;
  }
  // تعداد ذره بر اساس کیفیت
  n(c) {
    return Math.max(1, Math.round(c * this.mul));
  }
  update(dt) {
    this.points.update(dt);
    for (const m of this.rings) {
      if (!m.visible) continue;
      const u = m.userData;
      u.t += dt / u.dur;
      if (u.t >= 1) { m.visible = false; continue; }
      const e = 1 - Math.pow(1 - u.t, 3);
      m.scale.setScalar(0.15 + e * u.r);
      m.material.uniforms.uA.value = 1 - u.t;
    }
  }
  dispose() {
    this.scene.remove(this.points.points);
    this.points.dispose();
    for (const m of this.rings) { this.scene.remove(m); m.material.dispose(); }
  }
}

// ---------- افکت پرش و فرود ----------
const TMPC = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
// style: شکل افکت، c: رنگ، k: شدت (۰٫۵..۱٫۵)
export function burst(ctx, style, p, c, k = 1) {
  const P = ctx.points, R = Math.random, n = (x) => ctx.n(x * k);
  const x = p.x, y = p.y, z = p.z;
  switch (style) {
    case 'sparks':
      for (let i = 0, m = n(16); i < m; i++) {
        const a = R() * TAU, s = 2.5 + R() * 4 * k;
        P.spawn(x, y + 0.08, z, Math.cos(a) * s, 1.5 + R() * 4, Math.sin(a) * s, 0.35 + R() * 0.3, 0.16, 0.02, TMPC.copy(c).lerp(WHITE, R() * 0.5), 1, SHAPE.spark, 0, 9, 1.5);
      }
      break;
    case 'shockwave':
      ctx.ring(x, y, z, c, 1.2 + 0.9 * k, 0.5, 0.25);
      ctx.ring(x, y, z, TMPC.copy(c).lerp(WHITE, 0.5), 0.9 + 0.6 * k, 0.32, 0.4);
      for (let i = 0, m = n(8); i < m; i++) { const a = (i / m) * TAU; P.spawn(x, y + 0.1, z, Math.cos(a) * 6, 0.6, Math.sin(a) * 6, 0.3, 0.14, 0.02, c, 1, SHAPE.spark, 0, 0, 3); }
      break;
    case 'coins':
      for (let i = 0, m = n(9); i < m; i++) {
        const a = R() * TAU, s = 1 + R() * 2;
        P.spawn(x, y + 0.2, z, Math.cos(a) * s, 4 + R() * 3, Math.sin(a) * s, 0.8 + R() * 0.3, 0.2, 0.16, c, 1, SHAPE.coin, 1, 13, 0.5);
      }
      P.spawn(x, y + 0.3, z, 0, 0, 0, 0.3, 0.4, 1.4, c, 0.7, SHAPE.soft, 0);
      break;
    case 'flowers':
      for (let i = 0, m = n(14); i < m; i++) {
        const a = R() * TAU, s = 1.2 + R() * 2.2;
        P.spawn(x, y + 0.15, z, Math.cos(a) * s, 1.8 + R() * 2, Math.sin(a) * s, 1.1 + R() * 0.6, 0.18, 0.12, TMPC.copy(c).lerp(WHITE, R() * 0.6), 1, SHAPE.petal, 1, 1.5, 2.2);
      }
      break;
    case 'snow':
      for (let i = 0, m = n(16); i < m; i++) {
        const a = R() * TAU, s = 1.5 + R() * 2.5;
        P.spawn(x, y + 0.12, z, Math.cos(a) * s, 1 + R() * 2, Math.sin(a) * s, 0.9 + R() * 0.6, 0.15, 0.1, TMPC.copy(c).lerp(WHITE, R()), 0.9, SHAPE.snow, 0, 1, 2.5);
      }
      break;
    case 'ring':
      ctx.ring(x, y, z, c, 1.1 + 0.4 * k, 0.35, 0.35);
      for (let i = 0, m = n(8); i < m; i++) { const a = (i / m) * TAU; P.spawn(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * 0.6, 3 + R() * 2, Math.sin(a) * 0.6, 0.4, 0.12, 0.02, c, 1, SHAPE.spark, 0, 2, 1); }
      break;
    case 'feathers':
      for (let i = 0, m = n(9); i < m; i++) {
        const a = R() * TAU, s = 0.6 + R() * 1.4;
        P.spawn(x, y + 0.3, z, Math.cos(a) * s, 0.8 + R() * 1.5, Math.sin(a) * s, 1.3 + R() * 0.7, 0.22, 0.18, TMPC.copy(c).lerp(WHITE, 0.4 + R() * 0.6), 1, SHAPE.feather, 1, 0.7, 2.6);
      }
      break;
    case 'bolt':
      ctx.ring(x, y, z, c, 1.3, 0.25, 0.2);
      for (let i = 0, m = n(14); i < m; i++) {
        const a = R() * TAU, s = 7 + R() * 6;
        P.spawn(x, y + 0.15 + R() * 0.5, z, Math.cos(a) * s, R() * 3, Math.sin(a) * s, 0.16 + R() * 0.12, 0.2, 0.04, TMPC.copy(c).lerp(WHITE, 0.4), 1, SHAPE.spark, 0, 0, 4);
      }
      break;
    case 'rocket':
      for (let i = 0, m = n(7); i < m; i++) {
        const a = R() * TAU, s = 0.8 + R() * 1.2;
        P.spawn(x, y + 0.1, z, Math.cos(a) * s, 0.3 + R() * 0.6, Math.sin(a) * s, 0.6 + R() * 0.4, 0.3, 0.9, TMPC.setRGB(0.55, 0.55, 0.6), 0.45, SHAPE.soft, 1, -0.6, 2.5);
        P.spawn(x, y + 0.25, z, Math.cos(a) * s * 0.4, -1.5 - R(), Math.sin(a) * s * 0.4, 0.25 + R() * 0.15, 0.3, 0.08, TMPC.copy(c).lerp(WHITE, 0.3), 1, SHAPE.flame, 0, 0, 1);
      }
      break;
    case 'stars':
      for (let i = 0, m = n(11); i < m; i++) {
        const a = R() * TAU, s = 1.5 + R() * 2.5;
        P.spawn(x, y + 0.2, z, Math.cos(a) * s, 2.5 + R() * 3, Math.sin(a) * s, 0.6 + R() * 0.4, 0.22, 0.05, TMPC.copy(c).lerp(WHITE, R() * 0.4), 1, SHAPE.star, 0, 5, 1.5);
      }
      break;
    default: break; // 'dust': همان گردوخاک خود بازی
  }
}

// ---------- دنبالهٔ نورانی: نوار رو به دوربین از دو پا + ذره‌های سبک ----------
const TRAIL_VS = /* glsl */ `attribute vec4 aColor; attribute float aSide; varying vec4 vC; varying float vS;
  void main(){ vC = aColor; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TRAIL_FS = /* glsl */ `varying vec4 vC; varying float vS; void main(){ float e = 1.0 - vS * vS; gl_FragColor = vec4(vC.rgb, vC.a * e * e); }`;
const TS = { a: new V3(), t: new V3(), v: new V3(), s: new V3(), c: new THREE.Color(), c2: new THREE.Color() };
const hue = (h, out) => {
  h = h - Math.floor(h);
  return out.setRGB(clamp(Math.abs(h * 6 - 3) - 1, 0, 1), clamp(2 - Math.abs(h * 6 - 2), 0, 1), clamp(2 - Math.abs(h * 6 - 4), 0, 1));
};
const FEET = ['footL', 'footR'];
class Trail {
  constructor(ctx, item, char) {
    this.ctx = ctx;
    this.char = char;
    this.style = item.style || 'ribbon';
    this.c1 = rgb(item.color1 || '#ffffff');
    this.c2 = rgb(item.color2 || item.color1 || '#ffffff');
    const thin = this.style === 'sparks' || this.style === 'pixels' || this.style === 'stars';
    this.width = (item.width || 0.35) * (thin ? 0.4 : 1);
    this.n = [12, 18, 26, 34][ctx.q];
    this.life = 0.5;
    this.space = this.life / (this.n - 1);
    this.acc = 0;
    this.pts = new Float32Array(2 * this.n * 4); // x, y, z, شدت
    this.init = false;
    this.emit = 0;
    const nv = 2 * this.n * 2;
    const g = new THREE.BufferGeometry();
    this.posA = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colA = new THREE.BufferAttribute(new Float32Array(nv * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const side = new Float32Array(nv);
    for (let i = 0; i < nv; i++) side[i] = i % 2 ? 1 : -1;
    const idx = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i < this.n - 1; i++) {
      const a = (s * this.n + i) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setAttribute('position', this.posA);
    g.setAttribute('aColor', this.colA);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    ctx.scene.add(this.mesh);
  }
  update(st) {
    const P = this.pts, n = this.n, act = st.trail;
    const dt = st.dt;
    // نقطهٔ تازه در فاصله‌های زمانی ثابت؛ نقطهٔ ۰ همیشه همراه پاست
    this.acc += dt;
    const shift = this.acc >= this.space;
    if (shift) this.acc %= this.space;
    const ry = this.char.root.position.y;
    for (let s = 0; s < 2; s++) {
      const a = this.char.boneWorld(FEET[s], TS.a);
      // سر نوار کمی دنبال پا می‌آید تا رفت‌وبرگشت گام، نوار را زیگزاگ نکند
      const o = s * n * 4, sm = this.init && !st.jump ? 1 - Math.exp(-dt * 22) : 1;
      a.x = P[o] + (a.x - P[o]) * sm;
      a.y = P[o + 1] + (Math.max(ry + 0.06, a.y - 0.03) - P[o + 1]) * sm;
      a.z = P[o + 2] + (a.z - P[o + 2]) * sm;
      if (!this.init || st.jump) for (let i = 0; i < n; i++) { P[o + i * 4] = a.x; P[o + i * 4 + 1] = a.y; P[o + i * 4 + 2] = a.z; P[o + i * 4 + 3] = 0; }
      else if (shift) P.copyWithin(o + 4, o, o + (n - 1) * 4);
      P[o] = a.x; P[o + 1] = a.y; P[o + 2] = a.z; P[o + 3] = act;
      if (st.scroll) for (let i = 1; i < n; i++) { P[o + i * 4] -= st.scroll.x * dt; P[o + i * 4 + 2] -= st.scroll.z * dt; }
      // ذره‌ها
      if (act > 0.05 && this.style !== 'ribbon' && this.style !== 'rainbow') this.particles(a, act, dt, st);
    }
    this.init = true;
    if (!st.visible) { this.mesh.visible = false; return; }
    this.build(st);
  }
  particles(a, act, dt, st) {
    const ctx = this.ctx, P = ctx.points, R = Math.random;
    const rate = { sparks: 30, pixels: 18, stars: 14, fire: 26 }[this.style] || 0;
    this.emit += rate * ctx.mul * act * dt;
    const bx = st.scroll ? -st.scroll.x : 0, bz = st.scroll ? -st.scroll.z : 0;
    while (this.emit >= 1) {
      this.emit -= 1;
      const c = TS.c.copy(this.c1).lerp(this.c2, R());
      if (this.style === 'sparks') P.spawn(a.x, a.y + 0.05, a.z, bx + (R() - 0.5) * 2, 1 + R() * 2, bz + (R() - 0.5) * 2, 0.35 + R() * 0.25, 0.13, 0.02, c, 1, SHAPE.spark, 0, 7, 1);
      else if (this.style === 'pixels') {
        const q = 0.12; // پیکسل‌های روی شبکه برای حس رترو
        P.spawn(Math.round(a.x / q) * q, Math.round(a.y / q) * q + 0.05, Math.round(a.z / q) * q, bx, 0, bz, 0.55, 0.13, 0.1, R() < 0.5 ? this.c1 : this.c2, 1, SHAPE.pixel, 0, 0, 0);
      } else if (this.style === 'stars') P.spawn(a.x, a.y + 0.1, a.z, bx + (R() - 0.5) * 0.6, 0.3 + R() * 0.6, bz + (R() - 0.5) * 0.6, 0.7 + R() * 0.3, 0.2, 0.04, c, 1, SHAPE.star, 0, 0, 1);
      else P.spawn(a.x + (R() - 0.5) * 0.15, a.y + 0.05, a.z + (R() - 0.5) * 0.15, bx * 0.5, 1.2 + R(), bz * 0.5, 0.35 + R() * 0.2, 0.3, 0.06, c, 1, SHAPE.flame, 0, -1, 1);
    }
  }
  build(st) {
    const P = this.pts, n = this.n, pos = this.posA.array, col = this.colA.array, cam = st.cam;
    let any = false;
    for (let s = 0; s < 2; s++) {
      const o = s * n * 4;
      for (let i = 0; i < n; i++) {
        const j = o + i * 4;
        const age = i === 0 ? 0 : Math.min(1, ((i - 1) * this.space + this.acc) / this.life);
        const prev = o + Math.max(0, i - 1) * 4, nxt = o + Math.min(n - 1, i + 1) * 4;
        const t = TS.t.set(P[prev] - P[nxt], P[prev + 1] - P[nxt + 1], P[prev + 2] - P[nxt + 2]);
        const v = TS.v.set(P[j] - cam.x, P[j + 1] - cam.y, P[j + 2] - cam.z);
        const sd = TS.s.crossVectors(t, v);
        const l = sd.length();
        let w = this.width * 0.5 * Math.pow(1 - age, 0.6);
        if (this.style === 'fire') w *= 0.8 + 0.4 * Math.sin(st.t * 30 + i * 1.7);
        if (l > 1e-6) sd.multiplyScalar(w / l); else sd.set(0, w, 0);
        const a = P[j + 3] * Math.pow(1 - age, 1.3);
        if (a > 0.01) any = true;
        const c = TS.c;
        if (this.style === 'rainbow') hue(st.t * 0.35 + i * 0.05, c);
        else if (this.style === 'fire') c.copy(this.c2).lerp(this.c1, Math.min(1, age * 1.6));
        else c.copy(this.c1).lerp(this.c2, age);
        const vi = (s * n + i) * 2;
        pos[vi * 3] = P[j] - sd.x; pos[vi * 3 + 1] = P[j + 1] - sd.y; pos[vi * 3 + 2] = P[j + 2] - sd.z;
        pos[vi * 3 + 3] = P[j] + sd.x; pos[vi * 3 + 4] = P[j + 1] + sd.y; pos[vi * 3 + 5] = P[j + 2] + sd.z;
        for (let e = 0; e < 2; e++) {
          const ci = (vi + e) * 4;
          col[ci] = c.r; col[ci + 1] = c.g; col[ci + 2] = c.b; col[ci + 3] = a * 0.85;
        }
      }
    }
    this.mesh.visible = any;
    this.posA.needsUpdate = this.colA.needsUpdate = true;
  }
  dispose() {
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------- هاله ----------
const AURA_FS = /* glsl */ `uniform vec3 uColor; uniform float uT; uniform float uA; varying vec2 vUv;
  void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float ring = smoothstep(0.58, 0.7, r) * (1.0 - smoothstep(0.74, 0.92, r));
    float dash = 0.55 + 0.45 * step(0.5, fract(atan(p.y, p.x) * 1.9099 + uT * 0.4));
    float inner = (1.0 - smoothstep(0.0, 0.75, r)) * 0.22;
    gl_FragColor = vec4(uColor * 1.7, (ring * dash + inner) * uA * (0.82 + 0.18 * sin(uT * 3.0))); }`;
class Aura {
  constructor(ctx, item, char) {
    this.ctx = ctx;
    this.char = char;
    this.style = item.style || 'ring';
    this.c = rgb(item.color || '#3de1ff');
    this.objs = [];
    this.emit = 0;
    this.t = Math.random() * 10;
    const root = char.root;
    // حلقهٔ زیر پا (برای حلقه، شعله و صاعقه)
    if (this.style === 'ring' || this.style === 'flames' || this.style === 'electric') {
      this.u = { uColor: { value: this.c.clone() }, uT: { value: 0 }, uA: { value: this.style === 'ring' ? 1 : 0.45 } };
      const m = new THREE.Mesh(plane(), ringMaterial(AURA_FS, this.u));
      m.scale.setScalar(this.style === 'ring' ? 0.62 : 0.5);
      m.position.y = 0.04;
      m.renderOrder = 2;
      this.add(root, m);
    }
    if (this.style === 'halo') {
      const g = new THREE.TorusGeometry(0.15, 0.016, 8, 40);
      this.halo = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: this.c.clone().multiplyScalar(2.6) }));
      this.halo.rotation.x = Math.PI / 2 - 0.22;
      this.add(char.bone('head'), this.halo);
    }
    if (this.style === 'orbit') {
      this.orbs = new FxPoints(6);
      for (let i = 0; i < 6; i++) { this.orbs.spawn(0, 0, 0, 0, 0, 0, 1e9, 0.17, 0.17, TS.c.copy(this.c).lerp(WHITE, (i % 2) * 0.4).multiplyScalar(1.6), 1, i % 2 ? SHAPE.star : SHAPE.soft); }
      this.orbs.mat.depthWrite = false;
      this.add(ctx.scene, this.orbs.points);
    }
    if (this.style === 'electric') {
      const K = 3, M = 7;
      this.K = K; this.M = M;
      this.boltA = new THREE.BufferAttribute(new Float32Array(K * (M - 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', this.boltA);
      this.bolt = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: this.c.clone().multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.bolt.frustumCulled = false;
      this.boltT = 0;
      this.add(root, this.bolt);
    }
  }
  add(parent, o) {
    parent.add(o);
    this.objs.push([parent, o]);
  }
  update(st) {
    const dt = st.dt, ctx = this.ctx, R = Math.random;
    this.t += dt;
    if (this.u) this.u.uT.value = this.t;
    const r = this.char.root, p = r.position;
    if (this.halo) {
      this.halo.position.set(0, 0.3 + Math.sin(this.t * 2) * 0.012, 0);
      if (st.visible && R() < dt * 3 * ctx.mul) {
        const h = this.char.boneWorld('head', TS.a);
        const a = R() * TAU;
        ctx.points.spawn(h.x + Math.cos(a) * 0.15, h.y + 0.3, h.z + Math.sin(a) * 0.15, 0, -0.4, 0, 0.8, 0.09, 0.02, this.c, 1, SHAPE.spark, 0, 0, 0);
      }
    }
    if (this.orbs) {
      const O = this.orbs;
      for (let i = 0; i < 6; i++) {
        const a = this.t * 1.7 + (i / 6) * TAU;
        const y = 0.95 + Math.sin(a * 1.5 + i) * 0.35;
        O.pos[i * 3] = p.x + Math.cos(a) * 0.6; O.pos[i * 3 + 1] = p.y + y; O.pos[i * 3 + 2] = p.z + Math.sin(a) * 0.6;
        O.col[i * 4 + 3] = st.visible ? 0.85 + 0.15 * Math.sin(this.t * 6 + i) : 0;
        O.sp[i * 3] = 0.15 + 0.04 * Math.sin(this.t * 4 + i);
        if (st.visible && ctx.q >= 1 && R() < dt * 14) ctx.points.spawn(O.pos[i * 3], O.pos[i * 3 + 1], O.pos[i * 3 + 2], 0, 0, 0, 0.35, 0.08, 0.01, this.c, 0.8, SHAPE.soft, 0);
      }
      O.posA.needsUpdate = O.colA.needsUpdate = O.spA.needsUpdate = true;
    }
    if (!st.visible) return;
    if (this.style === 'flames') {
      this.emit += [16, 30, 50, 72][ctx.q] * dt;
      while (this.emit >= 1) {
        this.emit -= 1;
        const a = R() * TAU, rr = 0.25 + R() * 0.15;
        const c = TS.c.copy(this.c).lerp(TS.c2.setRGB(1, 0.85, 0.4), R() * 0.45);
        ctx.points.spawn(p.x + Math.cos(a) * rr, p.y + 0.05 + R() * 0.3, p.z + Math.sin(a) * rr, st.vx * 0.6, 1.4 + R() * 1.2, st.vz * 0.6, 0.4 + R() * 0.25, 0.32, 0.05, c, 0.9, SHAPE.flame, 0, -0.8, 1.5);
      }
    }
    if (this.bolt) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 0.05 + R() * 0.05;
        const arr = this.boltA.array, M = this.M;
        let k = 0;
        for (let b = 0; b < this.K; b++) {
          const a0 = R() * TAU, a1 = a0 + (R() < 0.5 ? -1 : 1) * (0.8 + R() * 0.9);
          const h0 = 0.15 + R() * 1.5, h1 = clamp(h0 + (R() - 0.5) * 1.1, 0.1, 1.8), r0 = 0.33 + R() * 0.12;
          let px = 0, py = 0, pz = 0;
          for (let i = 0; i < M; i++) {
            const f = i / (M - 1), a = lerp(a0, a1, f), j = i > 0 && i < M - 1 ? 0.07 : 0;
            const x = Math.cos(a) * r0 + (R() - 0.5) * j, y = lerp(h0, h1, f) + (R() - 0.5) * j * 1.6, z = Math.sin(a) * r0 + (R() - 0.5) * j;
            if (i > 0) { arr[k++] = px; arr[k++] = py; arr[k++] = pz; arr[k++] = x; arr[k++] = y; arr[k++] = z; }
            px = x; py = y; pz = z;
          }
        }
        this.boltA.needsUpdate = true;
        this.bolt.material.opacity = 0.6 + R() * 0.4;
        if (R() < 0.4) ctx.points.spawn(p.x + (R() - 0.5) * 0.6, p.y + 0.2 + R() * 1.4, p.z + (R() - 0.5) * 0.6, (R() - 0.5) * 3, R() * 2, (R() - 0.5) * 3, 0.25, 0.12, 0.02, this.c, 1, SHAPE.spark, 0, 4, 1);
      }
    }
  }
  dispose() {
    for (const [parent, o] of this.objs) {
      parent.remove(o);
      if (o === this.orbs?.points) this.orbs.dispose();
      else { if (o.geometry !== PLANE) o.geometry.dispose(); o.material.dispose(); }
    }
  }
}

// ---------- وسیلهٔ پشتی ----------
// قطعه‌ها در فضای استخوان سینه ساخته و یک بار در حافظه نگه داشته می‌شوند
const BACK_GEO = new Map();
let BACK_MAT = null, GLOW_MAT = null;
function backMats() {
  if (!BACK_MAT) {
    BACK_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 });
    GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) });
  }
  return [BACK_MAT, GLOW_MAT];
}
const EU = new THREE.Euler(), QU = new THREE.Quaternion(), SV = new V3(), PV = new V3();
export const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(PV.set(x, y, z), QU.setFromEuler(EU.set(rx, ry, rz)), SV.set(sx, sy, sz));
// geo + رنگ + ماتریس → هندسهٔ یک‌تکه با رنگ رأس
export function bake(list) {
  if (!list.length) return null;
  const geos = list.map(([g, color, m]) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(m);
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  return mergeGeometries(geos, false);
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r0, r1, h, s = 12) => new THREE.CylinderGeometry(r0, r1, h, s);
export const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
// قطعه‌های ثابت هر سبک (بال، شنل و پرچم جدا ساخته می‌شوند)
function staticParts(item) {
  const [c0, c1] = (item.colors || ['#ff6a3d', '#1d2338']).map(rgb);
  const P = [], G = [];
  const dark = rgb('#1a1c24');
  switch (item.style) {
    case 'backpack':
      P.push([box(0.27, 0.32, 0.12), c0, M4(0, 0.07, -0.16)]);
      P.push([ball(0.135, 14, 6), c0, M4(0, 0.225, -0.16, 0, 0, 0, 1, 0.35, 0.45)]);
      P.push([box(0.2, 0.13, 0.05), c1, M4(0, -0.01, -0.235)]);
      for (const s of [1, -1]) {
        P.push([box(0.035, 0.025, 0.23), c1, M4(0.085 * s, 0.24, -0.03)]);
        P.push([box(0.035, 0.2, 0.02), c1, M4(0.085 * s, 0.14, 0.115)]);
      }
      P.push([new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI), c1, M4(0, 0.27, -0.16)]);
      G.push([box(0.19, 0.008, 0.008), c0.clone().lerp(new THREE.Color(1, 1, 1), 0.5), M4(0, 0.058, -0.262)]);
      break;
    case 'guitar': {
      // در امتداد محور مورب d (گردن رو به بالای شانهٔ راست)
      const rz = 0.62, dx = -Math.sin(rz), dy = Math.cos(rz), at = (t, z) => [0.04 + dx * t, 0.02 + dy * t, z];
      const disc = (r, t, h, c) => P.push([cyl(r, r, h, 18), c, M4(...at(t, -0.17), Math.PI / 2)]);
      disc(0.16, -0.12, 0.07, c0);
      disc(0.12, 0.08, 0.07, c0);
      disc(0.045, -0.02, 0.074, dark);
      P.push([box(0.05, 0.42, 0.03), rgb('#3a2414'), M4(...at(0.36, -0.17), 0, 0, rz)]);
      P.push([box(0.075, 0.13, 0.03), c1, M4(...at(0.62, -0.17), 0, 0, rz)]);
      P.push([box(0.035, 0.75, 0.012), c1, M4(0.02, 0.1, 0.112, 0, 0, -0.75)]);
      G.push([box(0.012, 0.5, 0.004), rgb('#ffe9b0'), M4(...at(0.25, -0.209), 0, 0, rz)]);
      break;
    }
    case 'sword': {
      // دسته بالای شانهٔ راست
      const rz = 0.7, dx = -Math.sin(rz), dy = Math.cos(rz), at = (t, o = 0) => [0.02 + dx * t + dy * o, 0.02 + dy * t - dx * o, -0.15];
      P.push([box(0.075, 0.62, 0.035), c0, M4(...at(0), 0, 0, rz)]);
      P.push([box(0.17, 0.028, 0.045), c1, M4(...at(0.325), 0, 0, rz)]);
      P.push([cyl(0.018, 0.018, 0.17, 8), dark, M4(...at(0.42), 0, 0, rz)]);
      P.push([ball(0.03, 8, 6), c1, M4(...at(0.51))]);
      P.push([box(0.035, 0.7, 0.015), c1, M4(0, 0.08, 0.112, 0, 0, -0.75)]);
      G.push([box(0.012, 0.56, 0.04), c1, M4(...at(-0.01, 0.034), 0, 0, rz)]);
      break;
    }
    case 'jetpack':
      P.push([box(0.12, 0.26, 0.09), dark, M4(0, 0.07, -0.15)]);
      for (const s of [1, -1]) {
        P.push([new THREE.CapsuleGeometry(0.065, 0.2, 4, 12), c0, M4(0.09 * s, 0.08, -0.18)]);
        P.push([cyl(0.04, 0.055, 0.07, 10), dark, M4(0.09 * s, -0.12, -0.18)]);
        P.push([box(0.035, 0.025, 0.22), dark, M4(0.085 * s, 0.24, -0.04)]);
        G.push([new THREE.TorusGeometry(0.067, 0.008, 6, 16), c1, M4(0.09 * s, 0.12, -0.18, Math.PI / 2)]);
      }
      break;
    default: break;
  }
  return { geo: bake(P), glow: bake(G) };
}

class BackItem {
  constructor(item, char, opts) {
    this.item = item;
    this.char = char;
    this.style = item.style;
    this.t = 0;
    this.objs = [];
    const chest = char.bone('chest');
    const [mat, glow] = backMats();
    let g = BACK_GEO.get(item.id);
    if (!g) BACK_GEO.set(item.id, (g = staticParts(item)));
    this.main = g.geo ? this.add(chest, new THREE.Mesh(g.geo, mat), opts.shadow) : null;
    this.mainGlow = g.glow ? this.add(chest, new THREE.Mesh(g.glow, glow)) : null;
    this.bounce = 0; this.bv = 0;
    const [c0, c1] = (item.colors || ['#ffffff', '#cccccc']).map(rgb);
    if (this.style === 'jetpack') {
      // شعلهٔ نازل‌ها فقط در هوا
      const fg = new THREE.ConeGeometry(0.04, 0.22, 10).rotateX(Math.PI).translate(0, -0.11, 0);
      this.flameMat = new THREE.MeshBasicMaterial({ color: c1.clone().multiplyScalar(2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      this.flames = [1, -1].map((s) => { const m = new THREE.Mesh(fg, this.flameMat); m.position.set(0.09 * s, -0.16, -0.18); this.add(chest, m); return m; });
      this.flameGeo = fg;
    }
    if (this.style === 'wings') this.buildWings(chest, c0, c1, item.shape === 'membrane', opts.shadow);
    if (this.style === 'cape') this.buildCloth(chest, c0, c1, 7, 9, opts.shadow);
    if (this.style === 'flag') this.buildFlag(chest, c0, c1);
  }
  add(parent, o, shadow = false) {
    o.castShadow = shadow;
    o.frustumCulled = false;
    parent.add(o);
    this.objs.push([parent, o]);
    return o;
  }
  // ---- بال: پر یا پرده (اژدها)؛ روی زمین جمع، در هوا باز و بال‌زنان ----
  buildWings(chest, c0, c1, membrane, shadow) {
    const P = [];
    if (membrane) {
      const fingers = [[0.62, 0.15], [0.55, -0.35], [0.42, -0.85], [0.3, -1.25]];
      for (let i = 0; i < fingers.length; i++) {
        const [L, a] = fingers[i];
        P.push([new THREE.CapsuleGeometry(0.012, L, 2, 6), c0.clone().multiplyScalar(0.7), M4(Math.cos(a) * L / 2, Math.sin(a) * L / 2, 0, 0, 0, a - Math.PI / 2)]);
      }
      const pos = [0, 0, 0];
      for (const [L, a] of fingers) pos.push(Math.cos(a) * L, Math.sin(a) * L, 0);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
      g.computeVertexNormals();
      P.push([g, c1.clone().lerp(c0, 0.3), M4(0, 0, 0)]);
    } else {
      P.push([ball(0.1, 10, 8), c0, M4(0.09, -0.04, 0, 0, 0, -0.3, 1.3, 0.9, 0.25)]);
      for (let i = 0; i < 7; i++) {
        const f = i / 6, a = lerp(0.25, -1.3, f), L = lerp(0.62, 0.3, f);
        P.push([ball(0.5, 10, 6), c0.clone().lerp(c1, f * 0.8), M4(Math.cos(a) * L * 0.5, Math.sin(a) * L * 0.5, -0.004 * i, 0, 0, a - Math.PI / 2, 0.11, L, 0.025)]);
      }
    }
    const geo = bake(P);
    this.wingGeo = geo;
    const [mat] = backMats();
    this.wingMat = membrane ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }) : mat;
    this.wings = [1, -1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.05 * s, 0.17, -0.125);
      const m = new THREE.Mesh(geo, this.wingMat);
      m.scale.x = s;
      m.castShadow = shadow;
      m.frustumCulled = false;
      pivot.add(m);
      this.add(chest, pivot);
      return pivot;
    });
    this.spread = 0;
  }
  // ---- شنل یا پرچم: شبکهٔ کوچک با خم نرم فقط حول یک محور (هیچ‌وقت نمی‌پیچد و دور بدن نمی‌چرخد) ----
  buildCloth(chest, c0, c1, cols, rows, shadow) {
    this.cols = cols; this.rows = rows;
    const nv = cols * rows;
    const g = new THREE.BufferGeometry();
    this.clothPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(nv * 3), idx = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const edge = r === rows - 1 || c === 0 || c === cols - 1;
      const k = edge ? c1 : c0.clone().multiplyScalar(1 - (r / rows) * 0.25);
      col.set([k.r, k.g, k.b], (r * cols + c) * 3);
      if (r < rows - 1 && c < cols - 1) { const a = r * cols + c; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
    }
    g.setAttribute('position', this.clothPos);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.clothGeo = g;
    this.clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    this.cloth = this.add(chest, new THREE.Mesh(g, this.clothMat), shadow);
    this.swing = 0.15;
    this.shapeCape(0);
  }
  shapeCape(speed) {
    const { cols, rows } = this, p = this.clothPos.array;
    const len = 0.82, seg = len / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1) - 0.5;
      let y = 0.215, z = -0.138;
      for (let r = 0; r < rows; r++) {
        const f = r / (rows - 1);
        const w = lerp(0.36, 0.56, f);
        // پشت شانه گرد می‌شود، پایین شنل آزادانه (ولی محدود) عقب می‌رود
        const curve = (1 - Math.cos(u * Math.PI)) * 0.05 * (1 - f * 0.5);
        const ripple = Math.sin(this.t * 7 + f * 4 + u * 2) * 0.008 * Math.min(1, speed / 7) * f;
        const i = (r * cols + c) * 3;
        p[i] = u * w;
        p[i + 1] = y;
        p[i + 2] = z + curve + ripple;
        const a = 0.08 + this.swing * Math.pow(f, 0.7);
        y -= Math.cos(a) * seg;
        z -= Math.sin(a) * seg;
      }
    }
    this.clothPos.needsUpdate = true;
    this.clothGeo.computeVertexNormals();
  }
  buildFlag(chest, c0, c1) {
    const [mat] = backMats();
    const pole = bake([[cyl(0.012, 0.012, 1.25, 6), rgb('#c9ccd6'), M4(0, 0.62, 0)], [ball(0.025, 8, 6), c1, M4(0, 1.26, 0)]]);
    this.poleGeo = pole;
    this.flagRoot = new THREE.Group();
    this.flagRoot.position.set(0.1, -0.15, -0.17);
    this.flagRoot.rotation.z = -0.22;
    this.add(chest, this.flagRoot);
    const pm = new THREE.Mesh(pole, mat);
    this.flagRoot.add(pm);
    this.cols = 7; this.rows = 5;
    const nv = this.cols * this.rows;
    const g = new THREE.BufferGeometry();
    this.clothPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(nv * 3), idx = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const k = r === 2 ? c1 : c0;
      col.set([k.r, k.g, k.b], (r * this.cols + c) * 3);
      if (r < this.rows - 1 && c < this.cols - 1) { const a = r * this.cols + c; idx.push(a, a + this.cols, a + 1, a + 1, a + this.cols, a + this.cols + 1); }
    }
    g.setAttribute('position', this.clothPos);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.clothGeo = g;
    this.clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    const fm = new THREE.Mesh(g, this.clothMat);
    fm.frustumCulled = false;
    this.flagRoot.add(fm);
  }
  shapeFlag(speed) {
    const p = this.clothPos.array, { cols, rows } = this;
    const amp = 0.015 + Math.min(1, speed / 8) * 0.03;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1), i = (r * cols + c) * 3;
      // پرچم رو به عقب؛ موج فقط به پهلو (بدون پیچ)
      p[i] = Math.sin(this.t * 8 - u * 5) * amp * u;
      p[i + 1] = 1.22 - (r / (rows - 1)) * 0.27;
      p[i + 2] = -u * 0.42;
    }
    this.clothPos.needsUpdate = true;
    this.clothGeo.computeVertexNormals();
  }
  action(kind, v) {
    if (kind === 'land') this.bv -= 1.6 * v;
  }
  update(st) {
    const dt = st.dt;
    this.t += dt;
    // فنر کوچک کوله/وسیله بعد از فرود
    this.bv += (-this.bounce * 160 - this.bv * 14) * dt;
    this.bounce = clamp(this.bounce + this.bv * dt, -0.03, 0.03);
    if (this.main) this.main.position.y = this.bounce;
    if (this.mainGlow) this.mainGlow.position.y = this.bounce;
    if (this.flames) {
      const on = st.air * (0.6 + 0.4 * Math.sin(this.t * 40));
      for (const f of this.flames) { f.visible = on > 0.05; f.scale.set(1, 0.3 + on, 1); }
      this.flameMat.opacity = 0.5 + on * 0.5;
    }
    if (this.wings) {
      // هوا: باز و بال‌زدن؛ سقوط: سُر خوردن با بال باز؛ زمین: جمع پشت بدن
      this.spread = damp(this.spread, st.air, st.air > this.spread ? 7 : 4, dt);
      const flap = Math.sin(this.t * 10) * 0.45 * this.spread * (st.vy > -3 ? 1 : 0.25);
      for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1, w = this.wings[i];
        w.rotation.y = s * lerp(1.25, 0.15, this.spread);
        w.rotation.z = s * (lerp(-0.25, 0.1, this.spread) + flap);
        w.rotation.x = lerp(0.2, -0.05, this.spread);
      }
    }
    if (this.cloth) {
      // زاویهٔ شنل فقط با سرعت و سقوط، میرا و محدود
      const target = clamp(0.1 + st.speed * 0.065 + Math.max(0, -st.vy) * 0.035 + (st.vy > 2 ? -0.05 : 0), 0.08, 0.95);
      this.swing = damp(this.swing, target, 3.5, dt);
      this.shapeCape(st.speed);
    }
    if (this.flagRoot) this.shapeFlag(st.speed);
  }
  dispose() {
    for (const [parent, o] of this.objs) parent.remove(o);
    if (this.flameMat) { this.flameMat.dispose(); this.flameGeo.dispose(); }
    if (this.wingGeo) { this.wingGeo.dispose(); if (this.wingMat !== BACK_MAT) this.wingMat.dispose(); }
    if (this.clothGeo) { this.clothGeo.dispose(); this.clothMat.dispose(); }
    if (this.poleGeo) this.poleGeo.dispose();
  }
}

// ---------- مجموعهٔ ظاهری یک شخصیت ----------
// set: { trail, aura, landFx, jumpFx, back } (آیتم‌های COSMETICS یا null)
// opts: { shadow, events: false برای خاموش کردن افکت پرش/فرود }
export class Wearer {
  constructor(ctx, char, set, opts = {}) {
    this.ctx = ctx;
    this.char = char;
    this.set = set;
    this.opts = opts;
    this.parts = [];
    if (set.trail) this.parts.push(new Trail(ctx, set.trail, char));
    if (set.aura) this.parts.push(new Aura(ctx, set.aura, char));
    if (set.back) {
      this.back = new BackItem(set.back, char, opts);
      this.parts.push(this.back);
      char.setPack(false);
    }
    this.landC = rgb((set.landFx && set.landFx.color) || '#ffffff');
    this.jumpC = rgb((set.jumpFx && set.jumpFx.color) || '#ffffff');
    this.prev = new V3().copy(char.root.position);
    this.st = { dt: 0, t: 0, vx: 0, vy: 0, vz: 0, speed: 0, air: 0, trail: 0, visible: true, cam: null, scroll: null, jump: false };
    this.t = 0;
    this.wp = new V3();
    this.cb = (k, v) => this.action(k, v);
    char.actionCb = this.cb;
  }
  // افکت پرش و فرود از رویدادهای خود شخصیت (بازیکن، رقیب، بازپخش)
  action(kind, v) {
    if (this.opts.events === false || !this.char.root.visible) return;
    const p = this.char.root.position;
    if (kind === 'land') {
      if (this.set.landFx) burst(this.ctx, this.set.landFx.style, p, this.landC, 0.6 + v * 0.8);
      if (this.back) this.back.action('land', v);
    } else if ((kind === 'jump' || kind === 'flip') && this.set.jumpFx) {
      burst(this.ctx, this.set.jumpFx.style, p, this.jumpC, kind === 'flip' ? 1.3 : 0.9);
    }
  }
  // cam: موقعیت دوربین؛ override: { vx, vy, vz, speed, air, trail, scroll } برای پیش‌نمایش ثابت
  update(dt, cam, override = null) {
    const st = this.st, ch = this.char, p = ch.root.position;
    this.t += dt;
    st.dt = dt; st.t = this.t; st.cam = cam;
    st.visible = ch.root.visible;
    if (override) Object.assign(st, override);
    else if (dt > 0) {
      const k = 1 / dt;
      const vx = (p.x - this.prev.x) * k, vy = (p.y - this.prev.y) * k, vz = (p.z - this.prev.z) * k;
      // جهش (برگشت به نقطهٔ ذخیره) را حرکت حساب نکن
      st.jump = vx * vx + vy * vy + vz * vz > 900;
      if (!st.jump) { st.vx = damp(st.vx, vx, 12, dt); st.vy = damp(st.vy, vy, 12, dt); st.vz = damp(st.vz, vz, 12, dt); }
      st.speed = Math.hypot(st.vx, st.vz);
      const S = ch.S;
      st.air = S && !S.grounded && !S.hang && !S.zip && !(S.swing != null && S.swing !== false) ? 1 : 0;
      st.trail = Math.max(smoothstep(4.2, 6.8, st.speed), st.air * smoothstep(1, 3, st.speed + Math.abs(st.vy)));
    }
    this.prev.copy(p);
    for (const part of this.parts) part.update(st);
    st.jump = false;
  }
  dispose() {
    if (this.char.actionCb === this.cb) this.char.actionCb = null;
    for (const part of this.parts) part.dispose();
    if (this.back) this.char.setPack(true);
    this.parts.length = 0;
  }
}
