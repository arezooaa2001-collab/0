// fx.js — v6 effects: the hero's flashlight (moving shadows, a soft visible beam and dust floating in it),
// low mist, water dripping from the ceiling, shell casings, confetti, defeat puffs, muzzle flashes and tracer beams
'use strict';

class Flashlight {
  constructor(scene) {
    const s = this.spot = new THREE.SpotLight('#fff0d8', 0, 20, 0.44, 0.55, 1.3);
    s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0009; s.shadow.normalBias = 0.03; s.shadow.camera.near = 0.25; s.shadow.camera.far = 30;
    scene.add(s, s.target); this.b = 0; this.flick = 1; this.flickT = 0;
    // the visible beam: an open cone, brightest at the lamp, fading out with distance and toward its rim
    const g = new THREE.ConeGeometry(1, 1, 32, 1, true); g.translate(0, -0.5, 0); g.rotateX(-Math.PI / 2);
    this.uni = { k: { value: 0 }, col: { value: new THREE.Color('#ffefd2') } };
    this.cone = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform float k; uniform vec3 col; varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(1.0 - clamp(vZ,0.0,1.0), 1.7); float edge = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(col * along * edge * k, 1.0); }' }));
    this.cone.frustumCulled = false; this.cone.renderOrder = 3; scene.add(this.cone);
    // dust motes that only shine where the beam passes through them
    const n = 260, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random(); pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random(); seed[i] = Math.random(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.du = { time: { value: 0 }, center: { value: new THREE.Vector3() }, box: { value: 13 }, lp: { value: new THREE.Vector3() }, ld: { value: new THREE.Vector3(0, 0, 1) }, cosO: { value: 0.9 }, range: { value: 14 }, k: { value: 0 }, scale: { value: 600 } };
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: this.du, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time; uniform float box; uniform float cosO; uniform float range; uniform float k; uniform float scale; uniform vec3 center; uniform vec3 lp; uniform vec3 ld; varying float vA;
        void main(){ vec3 p = fract(position + vec3(time*0.004 + sin(time*0.05+seed*6.0)*0.02, time*0.005*(seed-0.35), cos(time*0.04+seed*5.0)*0.02));
          vec3 w = center + (p - 0.5) * box; w.y = p.y * 4.6 + 0.15; vec3 L = w - lp; float d = max(length(L), 0.001); float c = dot(L / d, ld);
          float inB = smoothstep(cosO, mix(cosO, 1.0, 0.45), c) * (1.0 - smoothstep(range * 0.35, range, d)) * smoothstep(0.4, 1.2, d);
          vA = k * inB * (0.55 + 0.45 * sin(time * 1.7 + seed * 23.0)); vec4 mv = viewMatrix * vec4(w, 1.0); gl_PointSize = (0.022 + seed * 0.03) * scale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying float vA; void main(){ vec2 q = gl_PointCoord*2.0-1.0; float a = max(0.0, 1.0-dot(q,q)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0,0.94,0.82)*a, 1.0); }' }));
    this.dust.frustumCulled = false; scene.add(this.dust);
  }
  setShadows(on) { if (this.spot.castShadow !== on) this.spot.castShadow = on; }
  // from: where the lamp sits; dir: where it points; hit: how far until a wall; boost: the strong-flashlight power-up; lv: workshop level
  update(dt, time, from, dir, hit, o) {
    this.b = damp(this.b, o.boost ? 1 : 0, 3, dt);
    this.flickT -= dt; if (this.flickT <= 0) { this.flickT = 0.05 + Math.random() * 0.12; this.flick = 0.94 + Math.random() * 0.06; }
    const range = (15 + 2.5 * o.lv) * (1 + 0.55 * this.b), ang = (0.4 + 0.025 * o.lv) * (1 + 0.22 * this.b), s = this.spot;
    s.position.copy(from); s.target.position.copy(from).addScaledVector(dir, 6); s.distance = range; s.angle = ang; s.penumbra = 0.5;
    s.intensity = o.on ? (1.25 + 1.7 * this.b) * this.flick : 0; s.color.set(this.b > 0.5 ? '#fff7e0' : '#ffeccc');
    const L = clamp(Math.min(range * 0.75, hit), 0.5, 18), r = L * Math.tan(ang) * 0.85;
    this.cone.position.copy(from); this.cone.lookAt(from.x + dir.x, from.y + dir.y, from.z + dir.z); this.cone.scale.set(r, r, L);
    this.uni.k.value = o.on ? (0.045 + 0.06 * this.b) * this.flick * (o.beam === false ? 0 : 1) : 0; this.cone.visible = this.uni.k.value > 0.001;
    const u = this.du; u.time.value = time; u.lp.value.copy(from); u.ld.value.copy(dir); u.cosO.value = Math.cos(ang); u.range.value = L + 1;
    u.center.value.copy(from).addScaledVector(dir, 5); u.k.value = o.on ? 0.8 + 0.9 * this.b : 0; this.dust.visible = u.k.value > 0;
  }
  // is a point inside the lit cone (for revealing the shy invisible chameleons)
  lights(p) { const s = this.spot; if (s.intensity <= 0) return false; const dx = p.x - s.position.x, dy = p.y - s.position.y, dz = p.z - s.position.z, d = Math.hypot(dx, dy, dz) || 1;
    const tx = s.target.position.x - s.position.x, ty = s.target.position.y - s.position.y, tz = s.target.position.z - s.position.z, tl = Math.hypot(tx, ty, tz) || 1;
    return d < s.distance * 0.85 && (dx * tx + dy * ty + dz * tz) / (d * tl) > Math.cos(s.angle * 0.9); }
}

// low drifting mist near the floor
class Mist {
  constructor(scene) {
    const n = 46, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random(); pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random(); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.u = { time: { value: 0 }, center: { value: new THREE.Vector3() }, col: { value: new THREE.Color('#ffffff') }, k: { value: 0.07 }, scale: { value: 600 }, n: { value: n } };
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `attribute float seed; uniform float time; uniform vec3 center; uniform float scale; varying float vA;
        void main(){ vec3 p = fract(position + vec3(time*0.006*(0.5+seed), 0.0, time*0.004*(seed-0.5))); vec3 w = center + vec3((p.x-0.5)*30.0, 0.15 + p.y*0.7, (p.z-0.5)*30.0);
          vec4 mv = viewMatrix * vec4(w, 1.0); float z = -mv.z; vA = smoothstep(0.8, 3.0, z) * (1.0 - smoothstep(10.0, 15.0, length(w.xz - center.xz)));
          gl_PointSize = (2.6 + seed * 2.4) * scale / max(z, 0.5); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform vec3 col; uniform float k; varying float vA; void main(){ vec2 q = gl_PointCoord*2.0-1.0; float a = pow(max(0.0, 1.0-dot(q,q)), 2.0) * vA * k; if (a < 0.003) discard; gl_FragColor = vec4(col, a); }' }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 2; scene.add(this.pts);
  }
  set(col, k, count) { this.u.col.value.set(col); this.u.k.value = k; this.pts.geometry.setDrawRange(0, count); this.pts.visible = k > 0; }
  update(time, center) { this.u.time.value = time; this.u.center.value.copy(center); }
}

// water dripping from the ceiling here and there, with a tiny splash and a plink
class Drips {
  constructor(scene) {
    this.scene = scene; this.list = []; this.t = 1;
    this.geo = new THREE.SphereGeometry(0.035, 8, 6); this.geo.scale(1, 1.8, 1);
    this.mat = new THREE.MeshBasicMaterial({ color: '#cfeeff', transparent: true, opacity: 0.85 });
  }
  update(dt, rate, around, top, splash) {
    if (rate > 0) { this.t -= dt * rate; if (this.t <= 0 && this.list.length < 8) { this.t = 0.6 + Math.random() * 1.2;
      for (let k = 0; k < 6; k++) { const a = Math.random() * 6.283, r = 2 + Math.random() * 9, x = around.x + Math.cos(a) * r, z = around.z + Math.sin(a) * r;
        if (World.wallAt(x, z) || World.wallAt(x + 0.3, z) || World.wallAt(x - 0.3, z)) continue; const m = new THREE.Mesh(this.geo, this.mat); m.position.set(x, top - 0.1, z); this.scene.add(m); this.list.push({ m, vy: 0, hang: 0.35 + Math.random() * 0.5 }); break; } } }
    let k = 0;
    for (const d of this.list) {
      if (d.hang > 0) { d.hang -= dt; d.m.scale.setScalar(0.4 + (1 - Math.max(0, d.hang) / 0.85) * 0.6); this.list[k++] = d; continue; }
      d.vy -= 14 * dt; d.m.position.y += d.vy * dt;
      if (d.m.position.y <= 0.03) { this.scene.remove(d.m); splash(d.m.position); continue; }
      this.list[k++] = d;
    }
    this.list.length = k;
  }
  clear() { for (const d of this.list) this.scene.remove(d.m); this.list.length = 0; }
}

// little brass casings that hop out of the gun, bounce and fade
class Casings {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8); g.rotateZ(Math.PI / 2);
    this.pool = []; this.live = [];
    for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#e8c060', metalness: 0.75, roughness: 0.3 })); m.visible = false; scene.add(m); this.pool.push(m); }
    this.clink = 0;
  }
  eject(p, v, col) {
    const m = this.pool.find(x => !x.visible) || this.live.shift().m; m.visible = true; m.material.color.set(col || '#e8c060'); m.position.copy(p); m.scale.setScalar(1);
    this.live = this.live.filter(c => c.m !== m); this.live.push({ m, v: v.clone(), w: new V3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30), t: 2.2, b: 0 });
  }
  update(dt, onClink) {
    this.clink -= dt; let k = 0;
    for (const c of this.live) {
      c.t -= dt; if (c.t <= 0) { c.m.visible = false; continue; }
      c.v.y -= 11 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt;
      if (c.m.position.y < 0.015) { c.m.position.y = 0.015; if (c.v.y < -0.5) { c.v.y *= -0.35; c.v.x *= 0.55; c.v.z *= 0.55; c.w.multiplyScalar(0.5); c.b++; if (c.b === 1 && this.clink <= 0) { this.clink = 0.07; onClink && onClink(); } } else { c.v.set(0, 0, 0); c.w.set(0, 0, 0); } }
      if (World.wallAt(c.m.position.x, c.m.position.z)) { c.v.x *= -0.4; c.v.z *= -0.4; c.m.position.addScaledVector(c.v, dt * 2); }
      if (c.t < 0.4) c.m.scale.setScalar(c.t / 0.4);
      this.live[k++] = c;
    }
    this.live.length = k;
  }
  clear() { for (const c of this.live) c.m.visible = false; this.live.length = 0; }
}

// colourful paper confetti: fluttering little squares
const CONFETTI_COLS = ['#ff5a8a', '#ffd23d', '#5ad8ff', '#7aff6a', '#c58aff', '#ff9a3c', '#ffffff'];
class Confetti {
  constructor(scene, max) {
    this.max = max; const g = new THREE.PlaneGeometry(0.075, 0.045);
    this.im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), max); this.im.count = 0; this.im.frustumCulled = false;
    this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.im.setColorAt(0, new THREE.Color('#ffffff')); scene.add(this.im); this.p = []; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new V3(); this._c = new THREE.Color();
  }
  burst(pos, n, speed, cols) {
    cols = cols || CONFETTI_COLS;
    for (let i = 0; i < n; i++) {
      if (this.p.length >= this.max) this.p.shift();
      const a = Math.random() * 6.283, u = Math.random(), s = speed * (0.4 + Math.random() * 0.8);
      this.p.push({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * s * (1 - u * 0.5), vy: speed * (0.5 + u * 0.9), vz: Math.sin(a) * s * (1 - u * 0.5), rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wr: 6 + Math.random() * 10, col: R.pick(Math.random, cols), t: 1.6 + Math.random() * 1.2, ph: Math.random() * 6 });
    }
  }
  update(dt) {
    let k = 0; const P = this.p;
    for (let i = 0; i < P.length; i++) { const q = P[i]; q.t -= dt; if (q.t <= 0) continue; const drag = Math.exp(-(q.vy < 0 ? 3.2 : 1.2) * dt); q.vx *= drag; q.vz *= drag; q.vy = q.vy * drag - 7 * dt;
      q.ph += dt * 6; q.x += (q.vx + Math.sin(q.ph) * 0.35) * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.02) { q.y = 0.02; q.vx = q.vz = q.vy = 0; q.wr = 0; }
      q.rx += q.wr * dt; q.ry += q.wr * 0.7 * dt; P[k++] = q; }
    P.length = k;
    for (let i = 0; i < k; i++) { const q = P[i]; this._e.set(q.rx, q.ry, q.rz); this._q.setFromEuler(this._e); this._s.setScalar(q.t < 0.4 ? q.t / 0.4 : 1); this._m.compose(_cfPos.set(q.x, q.y, q.z), this._q, this._s); this.im.setMatrixAt(i, this._m); this._c.set(q.col); this.im.setColorAt(i, this._c); }
    this.im.count = k; this.im.instanceMatrix.needsUpdate = true; if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true;
  }
  clear() { this.p.length = 0; this.im.count = 0; }
}
const _cfPos = new V3();

// a soft cloud puff where a creature pops
class Puffs {
  constructor(scene) {
    // a soft, bumpy cartoon cloud drawn once on a canvas; each puff is a camera-facing sprite of it
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (const [x, y, r] of [[64, 70, 38], [40, 72, 26], [88, 72, 26], [52, 50, 26], [78, 50, 24], [64, 84, 28]]) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.65, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; this.pool = []; this.live = [];
    for (let i = 0; i < 40; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })); m.visible = false; scene.add(m); this.pool.push(m); }
  }
  puff(p, col, size) {
    const n = size > 1.5 ? 8 : 5;
    for (let i = 0; i < n; i++) { const m = this.pool.find(x => !x.visible); if (!m) return; m.visible = true; const a = Math.random() * 6.283, r = Math.random() * 0.35 * size;
      m.position.set(p.x + Math.cos(a) * r, p.y + (Math.random() - 0.3) * 0.3 * size, p.z + Math.sin(a) * r); m.material.color.set(col).lerp(_pfW, i % 3 ? 0.75 : 0.35); m.material.rotation = Math.random() * 6.28;
      this.live.push({ m, t: 0, dur: 0.5 + Math.random() * 0.3, s0: 0.3 * size, s1: (0.8 + Math.random() * 0.5) * size, vy: 0.5 + Math.random() * 0.7, vx: Math.cos(a) * 0.8, vz: Math.sin(a) * 0.8 }); }
  }
  update(dt) {
    let k = 0;
    for (const q of this.live) { q.t += dt; const f = q.t / q.dur; if (f >= 1) { q.m.visible = false; continue; } q.m.scale.setScalar(q.s0 + (q.s1 - q.s0) * (1 - Math.pow(1 - f, 3)));
      q.m.position.x += q.vx * dt; q.m.position.y += q.vy * dt; q.m.position.z += q.vz * dt; q.m.material.opacity = 0.9 * (1 - f * f); this.live[k++] = q; }
    this.live.length = k;
  }
  clear() { for (const q of this.live) q.m.visible = false; this.live.length = 0; }
}
const _pfW = new THREE.Color('#ffffff');

// a star-shaped flash at the muzzle for a frame or two
class MuzzleFlash {
  constructor(scene) {
    const a = canv(128), c = a.getContext('2d'); c.translate(64, 64);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 18 : 62, t = i / 16 * Math.PI * 2; i ? c.lineTo(Math.cos(t) * r, Math.sin(t) * r) : c.moveTo(Math.cos(t) * r, Math.sin(t) * r); } c.closePath(); c.fill();
    this.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(a), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); this.sp.visible = false; this.t = 0; scene.add(this.sp);
  }
  show(p, col, size) { this.sp.position.copy(p); this.sp.material.color.set(col); this.sp.material.rotation = Math.random() * 6.28; this.sp.scale.setScalar(size * (0.8 + Math.random() * 0.4)); this.sp.visible = true; this.t = 0.05; }
  update(dt) { if (this.t > 0) { this.t -= dt; if (this.t <= 0) this.sp.visible = false; } }
}

// straight glowing beams: the laser's steady ray and the scoped rifle's streak
class Tracers {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2); this.geo = g; this.scene = scene; this.live = [];
    const mk = op => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.beam = [mk(1), mk(0.35)]; for (const b of this.beam) { b.visible = false; b.frustumCulled = false; scene.add(b); } this.beamT = 0;
  }
  place(m, a, b, w) { const L = a.distanceTo(b); m.position.copy(a); m.lookAt(b); m.scale.set(w, w, L); }
  ray(a, b, col) { this.place(this.beam[0], a, b, 0.018); this.place(this.beam[1], a, b, 0.07); this.beam[0].material.color.set('#ffffff'); this.beam[1].material.color.set(col); for (const m of this.beam) m.visible = true; this.beamT = 0.08; }
  line(a, b, col, w, dur) {
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.frustumCulled = false; this.place(m, a, b, w); this.scene.add(m); this.live.push({ m, t: dur, dur, w });
  }
  update(dt) {
    if (this.beamT > 0) { this.beamT -= dt; const f = 0.85 + Math.random() * 0.3; this.beam[1].scale.x = this.beam[1].scale.y = 0.07 * f; if (this.beamT <= 0) for (const m of this.beam) m.visible = false; }
    let k = 0; for (const q of this.live) { q.t -= dt; if (q.t <= 0) { this.scene.remove(q.m); q.m.material.dispose(); continue; } const f = q.t / q.dur; q.m.material.opacity = f; q.m.scale.x = q.m.scale.y = q.w * (0.4 + 0.6 * f); this.live[k++] = q; }
    this.live.length = k;
  }
  clear() { for (const q of this.live) { this.scene.remove(q.m); q.m.material.dispose(); } this.live.length = 0; this.beamT = 0; for (const m of this.beam) m.visible = false; }
}
