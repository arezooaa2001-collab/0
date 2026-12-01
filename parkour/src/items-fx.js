// جلوه‌های «مسابقهٔ آیتمی»: جعبه‌های «؟» (یک InstancedMesh)، فشفشه، چالهٔ عسل، حلقهٔ موج، حباب، آذرخش، پاشش مرکب
// و صداهای سنتزی. همه از استخر (pool) ساخته می‌شوند تا وسط مسابقه چیزی ساخته یا دور ریخته نشود.
import * as THREE from 'three';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const _v = new V3(), _w = new V3(), _q = new THREE.Quaternion(), _s = new V3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// بافت جعبه: شیشهٔ رنگین‌کمانی با «؟» سفید درخشان و قاب روشن
function boxTexture() {
  return canvasTex(128, (g, S) => {
    const gr = g.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, '#ff5fd2'); gr.addColorStop(0.35, '#8a6bff'); gr.addColorStop(0.65, '#3de1ff'); gr.addColorStop(1, '#7dffb0');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 0.62, 0); g.lineTo(0, S * 0.62); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.strokeRect(6, 6, S - 12, S - 12);
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.strokeRect(16, 16, S - 32, S - 32);
    g.font = '900 84px Vazirmatn, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(40,0,80,0.8)'; g.shadowBlur = 10;
    g.fillStyle = '#ffffff';
    g.fillText('؟', S / 2, S / 2 + 6);
  });
}
// بافت عسل: لکهٔ کهربایی با لبهٔ موج‌دار و برق
function honeyTexture() {
  return canvasTex(128, (g, S) => {
    const c = S / 2;
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2, r = c * (0.78 + 0.13 * Math.sin(a * 5) + 0.06 * Math.sin(a * 11 + 1));
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    const gr = g.createRadialGradient(c * 0.8, c * 0.75, 4, c, c, c);
    gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.45, '#ffb21e'); gr.addColorStop(1, '#b45f00');
    g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.ellipse(c * 0.72, c * 0.66, 14, 7, -0.6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(c * 1.3, c * 1.2, 5, 0, Math.PI * 2); g.fill();
  });
}

export class ItemFx {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    this.group.name = 'items';
    game.scene.add(this.group);
    this.hi = game.qualityKey === 'high' || game.qualityKey === 'ultra';
    this.disposables = [];
    const keep = (x) => (this.disposables.push(x), x);
    // جعبه‌ها و حلقه‌های دورشان
    this.boxTex = keep(boxTexture());
    this.boxMat = keep(new THREE.MeshStandardMaterial({ map: this.boxTex, emissiveMap: this.boxTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }));
    this.boxGeo = keep(new THREE.BoxGeometry(0.82, 0.82, 0.82));
    this.ringGeo = keep(new THREE.TorusGeometry(0.66, 0.035, 6, 36));
    this.ringMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.2), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.boxes = null;
    // فشفشه‌ها
    this.rocketMats = {
      body: keep(new THREE.MeshStandardMaterial({ color: '#ff3d5a', emissive: '#ff2040', emissiveIntensity: 0.6, roughness: 0.4 })),
      gold: keep(new THREE.MeshStandardMaterial({ color: '#ffd23d', emissive: '#ffb000', emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.4 })),
      glow: keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb24d').multiplyScalar(3), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })),
    };
    const rg = {
      body: keep(new THREE.CylinderGeometry(0.1, 0.12, 0.6, 10)),
      nose: keep(new THREE.ConeGeometry(0.11, 0.26, 10)),
      fin: keep(new THREE.BoxGeometry(0.02, 0.18, 0.16)),
      glow: keep(new THREE.SphereGeometry(0.16, 8, 6)),
    };
    this.rockets = [];
    for (let i = 0; i < 5; i++) {
      const R = new THREE.Group();
      R.add(new THREE.Mesh(rg.body, this.rocketMats.body));
      const nose = new THREE.Mesh(rg.nose, this.rocketMats.gold);
      nose.position.y = 0.43;
      R.add(nose);
      for (let k = 0; k < 3; k++) {
        const f = new THREE.Mesh(rg.fin, this.rocketMats.gold);
        const a = (k / 3) * Math.PI * 2;
        f.position.set(Math.cos(a) * 0.12, -0.22, Math.sin(a) * 0.12);
        f.rotation.y = -a;
        R.add(f);
      }
      const gl = new THREE.Mesh(rg.glow, this.rocketMats.glow);
      gl.position.y = -0.36;
      R.add(gl);
      R.scale.setScalar(1.7);
      R.visible = false;
      this.group.add(R);
      this.rockets.push(R);
    }
    // چاله‌های عسل
    this.honeyTex = keep(honeyTexture());
    this.honeyMat = keep(new THREE.MeshStandardMaterial({ map: this.honeyTex, transparent: true, roughness: 0.12, metalness: 0.05, emissive: '#ff9a1e', emissiveIntensity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.honeyGeo = keep(new THREE.CircleGeometry(1.25, 28));
    this.honeys = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.honeyGeo, this.honeyMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 2;
      this.group.add(m);
      this.honeys.push(m);
    }
    // حلقه‌های موج (یخ، طبل، دریچه)
    this.waveGeo = keep(new THREE.RingGeometry(0.9, 1, 56));
    this.waves = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(this.waveGeo, keep(new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      m.visible = false;
      this.group.add(m);
      this.waves.push({ m, t: 0, dur: 1, r0: 1, r1: 5, active: false });
    }
    // حباب‌ها
    this.bubbleGeo = keep(new THREE.SphereGeometry(1, 22, 16));
    this.bubbleMat = keep(this.hi
      ? new THREE.MeshPhysicalMaterial({ color: '#d8f3ff', transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0, iridescence: 1, iridescenceIOR: 1.3, emissive: '#3da8ff', emissiveIntensity: 0.18, depthWrite: false, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color: '#d8f3ff', transparent: true, opacity: 0.3, roughness: 0.1, emissive: '#3da8ff', emissiveIntensity: 0.3, depthWrite: false }));
    this.bubbles = new Map();
    // آذرخش: نوار زیگزاگ رو به دوربین
    this.bolts = [];
    for (let i = 0; i < 6; i++) {
      const geo = keep(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 2 * 3), 3));
      const idx = [];
      for (let k = 0; k < 13; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      geo.setIndex(idx);
      const mat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9ccff').multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
      this.bolts.push({ m, t: 0, active: false });
    }
    this.streams = []; // جریان سکه (دست‌بُرد)
  }

  // ---------- جعبه‌ها ----------
  buildBoxes(list) {
    this.clearBoxes();
    if (!list.length) return;
    this.boxes = new THREE.InstancedMesh(this.boxGeo, this.boxMat, list.length);
    this.boxRings = new THREE.InstancedMesh(this.ringGeo, this.ringMat, list.length);
    this.boxes.castShadow = this.hi;
    for (const m of [this.boxes, this.boxRings]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
  }
  clearBoxes() {
    for (const m of [this.boxes, this.boxRings]) if (m) { this.group.remove(m); m.dispose(); }
    this.boxes = this.boxRings = null;
  }
  // boxes: [{ x, y, z, taken, pop (۰..۱ انیمیشن ظاهر شدن) }]
  updateBoxes(list, t) {
    if (!this.boxes) return;
    this.boxMat.emissive.setHSL((t * 0.12) % 1, 0.7, 0.62);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const k = b.taken ? 0 : Math.min(1, b.pop);
      const sc = k * (1 + 0.25 * Math.sin(k * Math.PI)); // کمی بزرگ‌تر و بعد سر جا
      _e.set(Math.sin(t * 1.1 + i) * 0.5, t * 1.7 + i, 0.35);
      _q.setFromEuler(_e);
      _v.set(b.x, b.y + Math.sin(t * 2.2 + i * 1.3) * 0.13, b.z);
      _s.setScalar(Math.max(1e-4, sc));
      _m.compose(_v, _q, _s);
      this.boxes.setMatrixAt(i, _m);
      _e.set(Math.PI / 2 + Math.sin(t * 1.4 + i) * 0.6, 0, t * 2.4 + i);
      _q.setFromEuler(_e);
      _s.setScalar(Math.max(1e-4, sc * (1 + 0.06 * Math.sin(t * 5 + i))));
      _m.compose(_v, _q, _s);
      this.boxRings.setMatrixAt(i, _m);
    }
    this.boxes.instanceMatrix.needsUpdate = true;
    this.boxRings.instanceMatrix.needsUpdate = true;
  }
  boxBurst(b) {
    const P = this.g.particles;
    const cols = [[1, 0.4, 0.85], [0.55, 0.45, 1], [0.25, 0.9, 1], [0.5, 1, 0.7]];
    for (let i = 0; i < 4; i++) P.sparkle(b, cols[i], 6);
  }

  // ---------- فشفشه ----------
  rocketMesh() {
    const R = this.rockets.find((r) => !r.visible);
    if (R) R.visible = true;
    return R || null;
  }
  placeRocket(R, pos, vel) {
    R.position.copy(pos);
    _v.copy(vel).normalize();
    if (_v.lengthSq() > 0.5) R.quaternion.setFromUnitVectors(UP, _v);
    const P = this.g.particles;
    _w.copy(pos).addScaledVector(_v, -0.75);
    P.trail(_w, [3, 1.4, 0.4], 0.7);
    if (Math.random() < 0.6) P.add.spawn(_w.x, _w.y, _w.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.5, 0.18, 0.02, 2.5, 2, 0.6, 1, -1, 2);
  }

  // ---------- عسل ----------
  honeyMesh() {
    const m = this.honeys.find((x) => !x.visible) || this.honeys[0];
    m.visible = true;
    return m;
  }

  // ---------- حلقه‌ها ----------
  wave(pos, color, r1, dur = 0.6, vertical = false, yaw = 0) {
    const w = this.waves.find((x) => !x.active) || this.waves[0];
    w.active = true; w.t = 0; w.dur = dur; w.r0 = vertical ? r1 * 0.2 : 0.6; w.r1 = r1;
    w.m.visible = true;
    w.m.position.set(pos.x, pos.y + (vertical ? 1.1 : 0.2), pos.z);
    w.m.rotation.set(vertical ? 0 : -Math.PI / 2, vertical ? yaw : 0, 0);
    w.m.material.color.set(color).multiplyScalar(1.4);
    w.vertical = vertical;
  }

  // ---------- حباب ----------
  setBubble(id, on, pos) {
    let m = this.bubbles.get(id);
    if (!on) { if (m) m.visible = false; return; }
    if (!m) {
      m = new THREE.Mesh(this.bubbleGeo, this.bubbleMat);
      m.renderOrder = 3;
      this.group.add(m);
      this.bubbles.set(id, m);
    }
    m.visible = true;
    const k = 1 + Math.sin(this.g.t * 3 + id.length) * 0.03;
    m.position.set(pos.x, pos.y + 0.95, pos.z);
    m.scale.set(0.95 * k, 1.15 / k, 0.95 * k);
  }

  // ---------- آذرخش ----------
  bolt(to) {
    const B = this.bolts.find((x) => !x.active) || this.bolts[0];
    B.active = true; B.t = 0;
    const cam = this.g.camera;
    const right = _w.setFromMatrixColumn(cam.matrixWorld, 0);
    const pos = B.m.geometry.attributes.position;
    const top = to.y + 16;
    let x = to.x + (Math.random() - 0.5) * 3, z = to.z + (Math.random() - 0.5) * 3;
    for (let k = 0; k < 14; k++) {
      const f = k / 13;
      const y = top + (to.y + 1 - top) * f;
      const jx = k === 13 ? to.x : x + (to.x - x) * f + (Math.random() - 0.5) * 1.4 * (1 - f);
      const jz = k === 13 ? to.z : z + (to.z - z) * f + (Math.random() - 0.5) * 1.4 * (1 - f);
      const w = 0.16 * (1 - f * 0.6);
      pos.setXYZ(k * 2, jx - right.x * w, y - right.y * w, jz - right.z * w);
      pos.setXYZ(k * 2 + 1, jx + right.x * w, y + right.y * w, jz + right.z * w);
    }
    pos.needsUpdate = true;
    B.m.geometry.computeBoundingSphere();
    B.m.visible = true;
    B.m.material.opacity = 1;
    this.g.particles.zap({ x: to.x, y: to.y, z: to.z });
  }

  // ---------- مرکب و یخ ----------
  inkSplash(p) {
    const P = this.g.particles;
    for (let i = 0, n = P.n(26); i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.5;
      P.norm.spawn(p.x, p.y + 1.4, p.z, Math.cos(a) * s, Math.random() * 1.5, Math.sin(a) * s, 0.9 + Math.random() * 0.6, 0.5, 1.6, 0.12, 0.05, 0.2, 0.85, -0.3, 2.5);
    }
  }
  frost(p, n = 8) {
    const P = this.g.particles;
    for (let i = 0, c = P.n(n); i < c; i++) {
      const a = Math.random() * Math.PI * 2;
      P.add.spawn(p.x + Math.cos(a) * 0.4, p.y + Math.random() * 1.6, p.z + Math.sin(a) * 0.4, 0, 0.3 + Math.random() * 0.8, 0, 0.7, 0.14, 0.02, 1.2, 2.2, 2.8, 0.9, -0.5, 1);
    }
  }
  flames(p) {
    const P = this.g.particles;
    P.add.spawn(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.2 + Math.random() * 0.6, p.z + (Math.random() - 0.5) * 0.3, 0, 1.5, 0, 0.35, 0.3, 0.02, 3, 0.9, 0.2, 0.9, -2, 1);
  }
  dizzy(p, t) {
    // ستاره‌های گیجی دور سر
    const P = this.g.particles;
    const a = t * 7;
    P.add.spawn(p.x + Math.cos(a) * 0.45, p.y + 2.05, p.z + Math.sin(a) * 0.45, 0, 0, 0, 0.25, 0.16, 0.05, 2.6, 2.3, 0.6, 1, 0, 0);
  }
  // سکه‌ها از قربانی به دزد پرواز می‌کنند (from/to: تابع موقعیت)
  coinStream(from, to, n) {
    this.streams.push({ from, to, t: 0, n: Math.max(3, n) });
  }

  // ---------- هر فریم ----------
  update(dt) {
    for (const w of this.waves) {
      if (!w.active) continue;
      w.t += dt / w.dur;
      if (w.t >= 1) { w.active = false; w.m.visible = false; continue; }
      const r = w.r0 + (w.r1 - w.r0) * (1 - Math.pow(1 - w.t, 2));
      w.m.scale.setScalar(r);
      w.m.material.opacity = (1 - w.t) * (1 - w.t) * 0.7;
      if (w.vertical) w.m.rotation.z += dt * 6;
    }
    for (const B of this.bolts) {
      if (!B.active) continue;
      B.t += dt;
      B.m.material.opacity = Math.max(0, 1 - B.t / 0.35) * (Math.sin(B.t * 60) > -0.3 ? 1 : 0.3);
      if (B.t > 0.35) { B.active = false; B.m.visible = false; }
    }
    for (let i = this.streams.length - 1; i >= 0; i--) {
      const S = this.streams[i];
      S.t += dt / 0.7;
      const a = S.from(), b = S.to();
      if (!a || !b || S.t >= 1) { this.streams.splice(i, 1); continue; }
      for (let k = 0; k < 2; k++) {
        const f = Math.min(1, S.t + k * 0.05);
        _v.set(a.x + (b.x - a.x) * f, a.y + 1.2 + (b.y - a.y) * f + Math.sin(f * Math.PI) * 2, a.z + (b.z - a.z) * f);
        this.g.particles.add.spawn(_v.x, _v.y, _v.z, 0, 0, 0, 0.35, 0.26, 0.05, 2.6, 2, 0.4, 1, 0, 0);
      }
    }
  }
  hideTransient() {
    for (const R of this.rockets) R.visible = false;
    for (const m of this.honeys) m.visible = false;
    for (const w of this.waves) { w.active = false; w.m.visible = false; }
    for (const B of this.bolts) { B.active = false; B.m.visible = false; }
    for (const m of this.bubbles.values()) m.visible = false;
    this.streams.length = 0;
  }
  dispose() {
    this.clearBoxes();
    this.g.scene.remove(this.group);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}

// ---------- صداها (سنتز با همان موتور صدای بازی؛ اگر نبود، بی‌صدا) ----------
export function sfx(a, name) {
  if (!a || !a.ctx || !a._out || !a._go) return;
  try {
    if (name === 'tick') { if (a.wheelTick) a.wheelTick(); return; }
    if (!a._go(1.2)) return;
    const t = a._t(), o = a._out(0.18);
    switch (name) {
      case 'got': o.B(t, 1318.5, 0.3, 0.05); o.B(t + 0.07, 1760, 0.35, 0.05); o.O(t, 't', 660, 1320, 0.18, 0.06, 0.003); break;
      case 'rocket': o.W(t, 0.5, 600, 3200, 1400, 0.22, 1.2); o.G(t, 14, 0.5, 0.12, 2500, 7000, 2, 0.01); o.O(t, 'w', 180, 520, 0.4, 0.05, 0.01); break;
      case 'boom': o.O(t, 's', 120, 38, 0.35, 0.5, 0.002); o.N(t, 0.4, 0.4, 'l', 2400, 200, 0, 0.002, a.nP); o.G(t + 0.03, 18, 0.4, 0.15, 1800, 6000, 2, 0.015); break;
      case 'honey': o.O(t, 's', 320, 90, 0.28, 0.3, 0.004); o.O(t + 0.12, 's', 260, 70, 0.22, 0.22, 0.004); o.N(t, 0.25, 0.12, 'l', 700, 200, 1); break;
      case 'sticky': o.O(t, 's', 180, 60, 0.3, 0.28, 0.004); o.N(t, 0.2, 0.15, 'b', 500, 250, 2); break;
      case 'freeze': o.G(t, 26, 0.6, 0.12, 4000, 11000, 4, 0.012); o.B(t, 2093, 0.6, 0.05); o.B(t + 0.06, 2637, 0.5, 0.04); o.W(t, 0.6, 5000, 9000, 3000, 0.12, 2); break;
      case 'shock': o.O(t, 's', 95, 34, 0.5, 0.7, 0.002); o.O(t + 0.1, 's', 80, 30, 0.4, 0.45, 0.002); o.N(t, 0.3, 0.3, 'l', 900, 120, 0, 0.002, a.nP); break;
      case 'ink': o.N(t, 0.35, 0.35, 'l', 1400, 200, 1, 0.002, a.nP); o.O(t, 's', 400, 120, 0.25, 0.25, 0.003); o.G(t + 0.05, 10, 0.3, 0.12, 300, 900, 2, 0.02); break;
      case 'pepper': o.W(t, 0.7, 400, 2800, 5000, 0.2, 1); o.G(t, 20, 0.7, 0.08, 3000, 8000, 3, 0.01); o.O(t, 'w', 220, 880, 0.6, 0.05, 0.01); break;
      case 'bubble': o.O(t, 's', 500, 1400, 0.25, 0.1, 0.01); o.B(t + 0.05, 1975.5, 0.5, 0.04); o.N(t, 0.4, 0.05, 'h', 5000, 9000, 0, 0.1); break;
      case 'pop': o.N(t, 0.05, 0.4, 'h', 3000, 0, 0); o.O(t, 's', 1400, 300, 0.08, 0.15, 0.001); a.shieldBreak && a.shieldBreak(); break;
      case 'heist': for (let i = 0; i < 5; i++) o.O(t + i * 0.06, 't', 1568 * (1 + i * 0.12), 0, 0.12, 0.06, 0.002); break;
      case 'portal': o.W(t, 0.8, 300, 2400, 600, 0.2, 2); a._lfo(t, 0.8, 9, 300, o.O(t, 's', 400, 1600, 0.7, 0.12, 0.05).frequency); break;
      case 'thunder': a.thunder ? a.thunder() : o.N(t, 0.8, 0.4, 'l', 900, 80, 0, 0.002, a.nP); o.G(t, 20, 0.3, 0.3, 2000, 9000, 1.2, 0.012); break;
      case 'warn': o.O(t, 'q', 1240, 0, 0.07, 0.05, 0.002); o.O(t + 0.12, 'q', 1240, 0, 0.07, 0.05, 0.002); break;
      case 'fizzle': o.N(t, 0.3, 0.12, 'h', 2000, 600, 1); break;
      default: break;
    }
  } catch (e) { /* صدا اختیاری است */ }
}
