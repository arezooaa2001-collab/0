// ظاهر سازوکارهای مسیر: ریل فلزی، پد سرعت (فلش‌های روان)، فن هوا (پره‌های چرخان + ستون باد) و دروازهٔ جادویی.
// قطعه‌های ثابت در همان مش‌های ادغام‌شدهٔ سکوها می‌روند (بدون فراخوان رسم اضافه)؛ بخش‌های متحرک هر کدام
// یک مش برای همهٔ نمونه‌ها: پدها ۱، ستون‌های باد ۱، پره‌ها ۱ (InstancedMesh)، حلقه‌ها ۱ و صفحه‌های دروازه ۱.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { platTransform } from './level.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
// رنگ جفت دروازه‌ها (به نوبت)
export const PORTAL_COLORS = ['#b45cff', '#2ee6c8', '#ff5cb4', '#ffb02e'];
const RAIL_COLOR = new THREE.Color('#c9d3e0');
const DARK = new THREE.Color('#2b313d');

const PAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// فلش‌های جناغی که رو به جلو می‌لغزند + قاب نورانی
const PAD_FS = `uniform float uTime; varying vec2 vUv;
  void main(){
    float x = abs(vUv.x - 0.5) * 2.0, v = 1.0 - vUv.y;
    float c = fract(v * 2.6 + x * 0.75 - uTime * 2.2);
    float arrow = smoothstep(0.0, 0.07, c) * (1.0 - smoothstep(0.34, 0.42, c)) * (1.0 - smoothstep(0.78, 0.86, x));
    float edge = max(step(0.9, x), step(0.93, abs(v - 0.5) * 2.0));
    vec3 base = vec3(0.08, 0.06, 0.03);
    vec3 col = mix(base, vec3(1.0, 0.78, 0.2) * 2.4, arrow);
    col = mix(col, vec3(1.0, 0.5, 0.12) * 2.2, edge);
    gl_FragColor = vec4(col, 1.0);
  }`;
const COL_VS = `varying vec2 vUv; varying float vY; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
// خط‌های باد که بالا می‌روند، با محو شدن در پایین و بالای ستون
const COL_FS = `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying float vY;
  void main(){
    float lane = floor(vUv.x * 30.0);
    float rnd = fract(sin(lane * 12.9898) * 43758.5453);
    float s = fract(vY * 0.32 - uTime * (1.3 + rnd * 0.9) + rnd);
    float streak = smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.12, 0.55, s));
    float w = 1.0 - abs(fract(vUv.x * 30.0) - 0.5) * 2.0;
    float a = streak * w * w * 1.1 + 0.1 + 0.08 * w;
    a *= smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
    gl_FragColor = vec4(uColor * 1.8, a);
  }`;
const DISC_VS = `attribute float aDir; varying vec2 vUv; varying vec3 vCol; varying float vDir;
  void main(){ vUv = uv; vCol = color; vDir = aDir; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// گرداب: بازوهای مارپیچ که در حلقهٔ ورود به داخل و در حلقهٔ خروج به بیرون می‌چرخند
const DISC_FS = `uniform float uTime; varying vec2 vUv; varying vec3 vCol; varying float vDir;
  void main(){
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float sw = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 * vDir - uTime * 4.0);
    float a = smoothstep(1.0, 0.8, r) * (0.18 + 0.5 * sw * smoothstep(0.05, 0.6, r)) + (1.0 - smoothstep(0.0, 0.45, r)) * 0.35;
    gl_FragColor = vec4(vCol * (1.2 + sw), a * 0.85);
  }`;

// geo: هندسهٔ آماده (prep شده) در مختصات جهان
function place(geo, x, y, z, yaw = 0) {
  return geo.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new V3(1, 1, 1)));
}

export class MechVisuals {
  // lists: { metal, trim } فهرست هندسه‌های ادغامی Course؛ H: { prep, colorize } از course.js
  constructor(course, lists, H) {
    this.course = course;
    this.blades = null;
    const L = course.L;
    this.shared = course.ctx.world && course.ctx.world.shared ? course.ctx.world.shared : { uTime: { value: 0 } };
    if ((L.rails || []).length) this.buildRails(L.rails, lists, H);
    if ((L.pads || []).length) this.buildPads(L.pads, lists, H);
    if ((L.fans || []).length) this.buildFans(L.fans, lists, H);
    if ((L.portals || []).length) this.buildPortals(L.portals, lists, H);
  }
  add(geos, mat, opts = {}) {
    if (!geos.length) return null;
    const g = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = opts.order || 0;
    this.course.group.add(m);
    return m;
  }
  col(geo, color, H, side = 0.8) {
    const g = H.prep(geo);
    H.colorize(g, color, side, 0.55);
    return g;
  }

  // ---------- ریل ----------
  buildRails(rails, lists, H) {
    for (const r of rails) {
      const pts = r.pts.map((p) => new V3(p[0], p[1] - 0.095, p[2]));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const segs = Math.max(12, pts.length * 4);
      lists.metal.push(this.col(new THREE.TubeGeometry(curve, segs, 0.095, 10, false), RAIL_COLOR, H, 0.95));
      // نوار نورانی زیر ریل
      const low = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y - 0.2)), false, 'centripetal');
      lists.trim.push(H.prep(new THREE.TubeGeometry(low, segs, 0.045, 6, false)));
      // پایه‌ها (هر حدود ۴ متر) و سپر دو سر
      const len = curve.getLength();
      const n = Math.max(2, Math.round(len / 4.2));
      for (let i = 0; i <= n; i++) {
        const p = curve.getPointAt(i / n);
        const post = new THREE.BoxGeometry(0.1, 2.6, 0.1);
        post.translate(0, -1.3 - 0.1, 0);
        lists.metal.push(place(this.col(post, DARK, H), p.x, p.y, p.z));
        const foot = new THREE.SphereGeometry(0.09, 8, 6);
        lists.trim.push(place(H.prep(foot), p.x, p.y - 2.75, p.z));
        const clamp = new THREE.BoxGeometry(0.18, 0.24, 0.18);
        lists.metal.push(place(this.col(clamp, DARK, H), p.x, p.y - 0.12, p.z));
      }
      for (const u of [0, 1]) {
        const p = curve.getPointAt(u), t = curve.getTangentAt(u);
        const cap = new THREE.CylinderGeometry(0.13, 0.13, 0.2, 10);
        cap.rotateX(Math.PI / 2);
        cap.rotateY(Math.atan2(t.x, t.z));
        lists.trim.push(place(H.prep(cap), p.x, p.y, p.z));
      }
    }
  }

  // ---------- پد سرعت ----------
  buildPads(pads, lists, H) {
    const L = this.course.L, geos = [];
    const tr = { x: 0, y: 0, z: 0, yaw: 0 };
    for (const d of pads) {
      const p = L.platforms[d.p];
      if (!p) continue;
      platTransform(p, 0, tr);
      const c = Math.cos(tr.yaw), s = Math.sin(tr.yaw);
      const x = tr.x + c * d.lx + s * d.lz, z = tr.z - s * d.lx + c * d.lz, y = p.top;
      const yaw = tr.yaw + (d.ry || 0), w = d.w || 1.8, l = d.l || 1.6;
      const base = new THREE.BoxGeometry(w + 0.24, 0.08, l + 0.24);
      lists.metal.push(place(this.col(base, DARK, H), x, y + 0.04, z, yaw));
      const plane = new THREE.PlaneGeometry(w, l);
      plane.rotateX(-Math.PI / 2);
      geos.push(place(H.prep(plane), x, y + 0.085, z, yaw));
    }
    this.padMat = new THREE.ShaderMaterial({ uniforms: { uTime: this.shared.uTime }, vertexShader: PAD_VS, fragmentShader: PAD_FS, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = this.add(geos, this.padMat);
    if (m) m.receiveShadow = false;
  }

  // ---------- فن هوا ----------
  buildFans(fans, lists, H) {
    const cols = [];
    const accent = this.course.trimColor();
    for (const f of fans) {
      const r = f.r || 1.7, h = f.y1 - f.y0;
      // پوسته: حلقهٔ بیرونی، کف مشبک، دماغهٔ زیرین و سه بازو
      const rim = new THREE.TorusGeometry(r * 0.98, 0.14, 8, 40);
      rim.rotateX(Math.PI / 2);
      lists.metal.push(place(this.col(rim, DARK, H, 0.95), f.x, f.y0, f.z));
      const shell = new THREE.CylinderGeometry(r * 0.98, r * 0.86, 0.5, 32, 1, true);
      shell.translate(0, -0.25, 0);
      lists.metal.push(place(this.col(shell, DARK, H), f.x, f.y0, f.z));
      const nose = new THREE.ConeGeometry(r * 0.55, 1.3, 20, 1);
      nose.rotateX(Math.PI);
      nose.translate(0, -0.95, 0);
      lists.metal.push(place(this.col(nose, DARK, H), f.x, f.y0, f.z));
      for (let k = 0; k < 3; k++) {
        const arm = new THREE.BoxGeometry(0.08, 0.08, r * 0.9);
        arm.translate(0, 0.05, r * 0.45);
        arm.rotateY((k / 3) * Math.PI * 2);
        lists.metal.push(place(this.col(arm, DARK, H), f.x, f.y0, f.z));
      }
      const glow = new THREE.TorusGeometry(r * 0.98, 0.05, 6, 40);
      glow.rotateX(Math.PI / 2);
      lists.trim.push(place(H.prep(glow), f.x, f.y0 + 0.13, f.z));
      const ring2 = new THREE.TorusGeometry(r * 0.86, 0.04, 6, 40);
      ring2.rotateX(Math.PI / 2);
      lists.trim.push(place(H.prep(ring2), f.x, f.y0 - 0.52, f.z));
      // ستون باد
      const c = new THREE.CylinderGeometry(r, r * 0.92, h, 28, 1, true);
      c.translate(0, h / 2, 0);
      cols.push(place(H.prep(c), f.x, f.y0, f.z));
    }
    this.colMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime, uColor: { value: new THREE.Color('#bff4ff').lerp(accent, 0.25) } },
      vertexShader: COL_VS, fragmentShader: COL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.add(cols, this.colMat, { order: 2 });
    // پره‌ها: یک InstancedMesh برای همهٔ فن‌ها
    const parts = [];
    for (let k = 0; k < 5; k++) {
      const b = new THREE.BoxGeometry(0.34, 0.035, 0.86);
      b.rotateZ(0.42);
      b.translate(0, 0, 0.55);
      b.rotateY((k / 5) * Math.PI * 2);
      parts.push(H.prep(b));
    }
    parts.push(H.prep(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 16)));
    const bg = mergeGeometries(parts, false);
    parts.forEach((x) => x.dispose());
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#9aa6b8', metalness: 0.8, roughness: 0.35, emissive: accent.clone().multiplyScalar(0.12) });
    this.blades = new THREE.InstancedMesh(bg, bladeMat, fans.length);
    this.blades.frustumCulled = false;
    this.fanList = fans.map((f) => ({ x: f.x, y: f.y0 - 0.08, z: f.z, s: (f.r || 1.7) / 1.25 }));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new V3(); this._s = new V3();
    this.course.group.add(this.blades);
    this.updateBlades(0);
  }
  updateBlades(t) {
    const { _m: m, _q: q, _p: p, _s: s } = this;
    for (let i = 0; i < this.fanList.length; i++) {
      const f = this.fanList[i];
      q.setFromAxisAngle(UP, t * 9 + i * 1.3);
      p.set(f.x, f.y, f.z);
      s.set(f.s, 1, f.s);
      m.compose(p, q, s);
      this.blades.setMatrixAt(i, m);
    }
    this.blades.instanceMatrix.needsUpdate = true;
  }

  // ---------- دروازه ----------
  buildPortals(portals, lists, H) {
    const rings = [], discs = [];
    portals.forEach((q, i) => {
      const color = new THREE.Color(PORTAL_COLORS[i % PORTAL_COLORS.length]);
      const r = q.r || 1.25;
      for (const [e, dirSign] of [[q.a, 1], [q.b, -1]]) {
        const ring = new THREE.TorusGeometry(r, 0.13, 10, 56);
        const outer = new THREE.TorusGeometry(r + 0.24, 0.035, 6, 56);
        for (const g of [ring, outer]) {
          const pg = H.prep(g);
          const ca = pg.attributes.color;
          const k = g === ring ? 2.6 : 1.6;
          for (let v = 0; v < ca.count; v++) ca.setXYZ(v, color.r * k, color.g * k, color.b * k);
          rings.push(place(pg, e.x, e.y, e.z, e.yaw));
        }
        const disc = H.prep(new THREE.CircleGeometry(r - 0.06, 48));
        const ca = disc.attributes.color;
        for (let v = 0; v < ca.count; v++) ca.setXYZ(v, color.r, color.g, color.b);
        disc.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(ca.count).fill(dirSign), 1));
        discs.push(place(disc, e.x, e.y, e.z, e.yaw));
        // پایه‌های حلقه‌ای که روی سکو ایستاده
        const top = e.y - r - 0.05;
        const plat = this.course.L.platforms.find((p) => p.top > top - 0.3 && p.top < top + 0.15 && Math.hypot(p.x - e.x, p.z - e.z) < Math.max(p.sx || 0, p.sz || 0, (p.r || 0) * 2) / 2 + 0.5);
        if (plat) {
          const lx = r * 0.62, hh = e.y - Math.sqrt(r * r - lx * lx) - plat.top + 0.06;
          for (const s of [-1, 1]) {
            const foot = this.col(new THREE.BoxGeometry(0.3, hh, 0.46), DARK, H);
            foot.translate(s * lx, plat.top + hh / 2 - 0.01, 0);
            lists.metal.push(place(foot, e.x, 0, e.z, e.yaw));
          }
        }
      }
    });
    this.ringMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.add(rings, this.ringMat);
    this.discMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime }, vertexShader: DISC_VS, fragmentShader: DISC_FS, vertexColors: true,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.add(discs, this.discMat, { order: 3 });
  }

  update(t) {
    if (this.blades) this.updateBlades(t);
  }
}
