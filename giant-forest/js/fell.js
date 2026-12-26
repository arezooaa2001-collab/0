'use strict';
/* ---------- particles ---------- */
const Fx = (() => {
  const pools = {};
  class Pool {
    constructor(geo, mat, n, o = {}) { this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.m.count = 0; this.m.castShadow = false; scene.add(this.m); this.n = n; this.o = { g: 9.8, drag: .2, bounce: .3, ...o }; this.a = []; }
    add(p) { if (this.a.length >= this.n) this.a.shift(); this.a.push({ life: 1, age: 0, s: 1, vx: 0, vy: 0, vz: 0, rx: rnd(TAU), ry: rnd(TAU), rz: 0, sx: rnd(-9, 9), sy: rnd(-9, 9), floor: groundY(p.x, p.z), ...p }); }
    update(dt) {
      const o = this.o, m = this.m; let k = 0;
      for (let i = 0; i < this.a.length; i++) {
        const p = this.a[i]; p.age += dt; if (p.age > p.life) { this.a.splice(i--, 1); continue; }
        p.vy -= (p.g ?? o.g) * dt; const d = Math.exp(-o.drag * dt); p.vx *= d; p.vz *= d; p.vy *= d;
        if (o.flutter) { p.vx += Math.sin(p.age * 5 + p.rx) * dt * 3; p.vz += Math.cos(p.age * 4 + p.ry) * dt * 3; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const fl = p.floor + .03;
        if (p.y < fl && !o.free) { p.y = fl; p.vy = Math.abs(p.vy) > 1 ? -p.vy * o.bounce : 0; p.vx *= .5; p.vz *= .5; p.sx *= .3; p.sy *= .3; }
        p.rx += p.sx * dt; p.ry += p.sy * dt; const t = p.age / p.life, s = p.s * (o.grow ? lerp(.35, 1.5, Math.sqrt(t)) * (1 - t * t * t) : t > .75 ? (1 - t) * 4 : 1);
        _m.compose(_v.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.rx, p.ry, p.rz)), _s.set(s * (p.w || 1), s, s)); m.setMatrixAt(k, _m); if (p.c) m.setColorAt(k, _c.set(p.c)); k++;
      }
      m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  const _s = new THREE.Vector3();
  function star() { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? .42 : 1; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: .3, bevelEnabled: false }); }
  function init() {
    const L = new THREE.MeshLambertMaterial({ color: '#fff' }), D = new THREE.MeshLambertMaterial({ color: '#fff', side: THREE.DoubleSide });
    pools.chip = new Pool(Box(.13, .035, .07), L, 260); pools.leaf = new Pool(new THREE.CircleGeometry(.13, 5).scale(1, .6, 1), D, 420, { g: 1.6, drag: 1.6, flutter: true, bounce: 0 });
    pools.puff = new Pool(weld(new THREE.IcosahedronGeometry(.5, 1)), new THREE.MeshLambertMaterial({ color: '#fff', transparent: true, opacity: .82, depthWrite: false }), 150, { g: -.5, drag: 2.4, grow: true, free: true });
    pools.star = new Pool(star(), new THREE.MeshBasicMaterial({ color: '#fff' }), 110, { g: 3, drag: 1 }); pools.coin = new Pool(Cyl(.2, .2, .06, 14), new THREE.MeshBasicMaterial({ color: '#ffc928' }), 60, { g: 7 });
    pools.ember = new Pool(Ball(.5, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.8, 1.8), fog: false, transparent: true, opacity: .75, depthWrite: false }), 120, { g: 0, drag: 0, free: true });
    pools.jelly = new Pool(Ball(.2, 8, 6), new THREE.MeshLambertMaterial({ color: '#fff', emissive: '#334', transparent: true, opacity: .9 }), 90, { g: 12, bounce: .1 });
  }
  const p3 = (p, r) => ({ x: p.x + rnd(-r, r), y: p.y + rnd(-r, r) * .6, z: p.z + rnd(-r, r) });
  return {
    init, pools, update(dt) { for (const k in pools) pools[k].update(dt); },
    chips(p, dir, n = 14) { for (let i = 0; i < n; i++) { const a = Math.atan2(dir.x, dir.z) + rnd(-1.1, 1.1), v = rnd(1.5, 5); pools.chip.add({ x: p.x, y: p.y, z: p.z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(1, 4.6), life: rnd(1.6, 4), s: rnd(.5, 1.6), c: pick(['#f2d09a', '#e0b070', '#c98f4e', '#7a4e2c']) }); } },
    leaves(p, r, n, cols, up = 0) { for (let i = 0; i < n; i++) pools.leaf.add({ ...p3(p, r), vx: rnd(-2, 2), vy: rnd(-1, 1) + up, vz: rnd(-2, 2), life: rnd(2, 5), s: rnd(.6, 1.7), c: pick(cols) }); },
    dust(p, r, n, c = '#d9c59a', s = 1, v = 3) { for (let i = 0; i < n; i++) { const a = rnd(TAU); pools.puff.add({ x: p.x + Math.cos(a) * rnd(r), y: p.y + rnd(.1, .5), z: p.z + Math.sin(a) * rnd(r), vx: Math.cos(a) * rnd(v), vz: Math.sin(a) * rnd(v), vy: rnd(.2, 1.4), life: rnd(.6, 1.6), s: rnd(.7, 1.8) * s, c }); } },
    poof(p, s = 1) { for (let i = 0; i < 26; i++) { const a = rnd(TAU), v = rnd(1, 5) * s; pools.puff.add({ ...p3(p, .5 * s), vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(-1, 3) * s, life: rnd(.6, 1.3), s: rnd(1, 2.4) * s, c: pick(['#ffffff', '#ffe9f6', '#e8f6ff']) }); } for (let i = 0; i < 24; i++) { const a = rnd(TAU), v = rnd(2, 7) * s; pools.star.add({ ...p3(p, .3), vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(1, 7) * s, life: rnd(.9, 1.9), s: rnd(.1, .26) * s, c: pick(['#ffd23f', '#ff7fb0', '#6fd3ff', '#9be15d', '#ffffff']) }); } },
    stars(p, n = 5, s = .16) { for (let i = 0; i < n; i++) { const a = rnd(TAU); pools.star.add({ ...p3(p, .5), vx: Math.cos(a) * 1.6, vz: Math.sin(a) * 1.6, vy: rnd(1, 3), life: rnd(.7, 1.3), s, c: '#ffd23f', floor: -99 }); } },
    coins(p, n = 5) { for (let i = 0; i < n; i++) pools.coin.add({ ...p3(p, .25), vx: rnd(-1.4, 1.4), vz: rnd(-1.4, 1.4), vy: rnd(3, 5), life: rnd(.7, 1.1), c: pick(['#ffc928', '#ffe27a']) }); },
    splat(p, c) { for (let i = 0; i < 12; i++) { const a = rnd(TAU), v = rnd(1, 4); pools.jelly.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(1, 4), life: rnd(.5, 1.1), s: rnd(.3, .9), c }); } }
  };
})();

/* ---------- cutting a tree: a real wedge, a hinge, a fall, a bounce, then logs ---------- */
const Fell = (() => {
  const active = [], logs = [], CUT = .95, HH = .42;
  const wood = new THREE.Color('#ffdfa6'), wood2 = new THREE.Color('#e0a860');
  /** part of a trunk between two heights with the wedge cut out of it; a = wedge angle, depth = how deep. Wood is marked with uv.x < -5 */
  function piece(T, y0, y1, notch, capY, up) {
    const S = 38, M = 10, W = S + M + 2, na = ((notch.a % TAU) + TAU) % TAU, nx = Math.cos(na), nz = Math.sin(na), rc = World.trunkR(T, CUT), rad = (a, y) => World.trunkR(T, y) * World.lobes(T, a, y);
    const lim = y => rc - notch.depth * (1 - Math.abs(y - CUT) / HH), wedge = new Map();
    // where the wedge's plane enters and leaves the trunk at this height (angles from the middle of the cut), or null
    const cutAt = y => { if (notch.depth <= 0 || Math.abs(y - CUT) >= HH) return null; if (wedge.has(y)) return wedge.get(y); const l = lim(y), f = w => rad(na + w, y) * Math.cos(w) - l, d = Math.PI / 80; let a = 9, b = -9; for (let i = -80; i <= 80; i++) if (f(i * d) > 0) { a = Math.min(a, i * d); b = Math.max(b, i * d); } let r = null; if (b >= a) { const fine = (w, s) => { let p = w, q = w + s * d; for (let i = 0; i < 12; i++) { const m = (p + q) / 2; if (f(m) > 0) p = m; else q = m; } return p; }; r = [fine(a, -1), fine(b, 1)]; } wedge.set(y, r); return r; }, open = y => !!cutAt(y);
    const ys = new Set([y0, y1]), n = y1 - y0 > 3 ? 9 : 4; for (let i = 1; i < n; i++) ys.add(y0 + (y1 - y0) * i / n);
    if (open(CUT)) for (const s of [-1, 1]) { if (s < 0 ? !up : up) continue; let a = 0, b = HH; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (open(CUT + s * m)) a = m; else b = m; } for (let k = 1; k <= 12; k++) ys.add(CUT + s * a * Math.sin(k / 12 * Math.PI / 2)); ys.add(CUT + s * (a + .012)); }
    const Y = [...ys].filter(y => y >= y0 && y <= y1).sort((a, b) => a - b), V = [], lo = new THREE.Color(T.bark[0]), hi = new THREE.Color(T.bark[1]); let capRow = 0;
    Y.forEach((y, j) => {
      if (y === capY) capRow = j; const o = cutAt(y), w1 = o ? -o[0] : 0, w2 = o ? o[1] : 0;
      for (let i = 0; i <= S; i++) { const a = na + w2 + (TAU - w1 - w2) * i / S, r = rad(a, y); World.barkColor(T, a % TAU, y, _c, lo, hi); V.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, u: 2 + a / TAU, v: y, r: _c.r, g: _c.g, b: _c.b, nx: Math.cos(a), nz: Math.sin(a) }); }
      const p = V[V.length - 1], q = V[V.length - 1 - S]; for (let i = 0; i <= M; i++) { const x = lerp(p.x, q.x, i / M), z = lerp(p.z, q.z, i / M); V.push({ x, y, z, u: -20 - x * nz + z * nx, v: x * nx + z * nz }); }
    });
    const P = [], N = [], C = [], X = [], sl = notch.depth / HH, nl = Math.hypot(1, sl), wn = [nx / nl, (up ? 1 : -.3) * sl / nl, nz / nl]; // (the upper face looks a little less at the green ground, so it stays the colour of wood)
    const tri = (a, b, c, fresh) => { for (const v of [a, b, c]) { P.push(v.x, v.y, v.z); X.push(v.u, v.v); if (fresh) { N.push(...wn); C.push(wood.r, wood.g, wood.b); } else { N.push(v.nx, .1, v.nz); C.push(v.r, v.g, v.b); } } };
    for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < W - 1; i++) { if (i === S) continue; const k = j * W + i, f = i > S; if (f && !open(Y[j]) && !open(Y[j + 1])) continue; tri(V[k], V[k + W], V[k + 1], f); tri(V[k + 1], V[k + W], V[k + W + 1], f); }
    // the flat end: a rim of bark, then wood
    const ring = V.slice(capRow * W, capRow * W + W), cx = ring.reduce((q, v) => q + v.x, 0) / W, cz = ring.reduce((q, v) => q + v.z, 0) / W, sg = up ? 1 : -1, R = [1, .95, 0];
    for (let q = 0; q < 2; q++) { const c = q ? wood : lo; for (let i = 0; i < W - 1; i++) { const g = (v, f) => [cx + (v.x - cx) * f, capY, cz + (v.z - cz) * f], a = g(ring[i], R[q]), b = g(ring[i + 1], R[q]), d = g(ring[i], R[q + 1]), e = g(ring[i + 1], R[q + 1]); for (const t of up ? [a, d, b, b, d, e] : [a, b, d, b, e, d]) { P.push(...t); N.push(0, sg, 0); C.push(c.r, c.g, c.b); q ? X.push(-20 + t[0], t[2]) : X.push(-1, -1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(X, 2)); return g;
  }
  const splinter = merge(Array.from({ length: 9 }, (_, i) => paint(Cone(.035, .16 + .05 * (i % 4), 4), ['#d9a765', '#fbe6bd'], { p: [Math.cos(i * 2.4) * .11 * (i % 3 + .4), .08, Math.sin(i * 2.4) * .11 * (i % 3 + .4)], r: [.2 * Math.sin(i * 3), 0, .2 * Math.cos(i * 5)] })));
  const logGeo = (() => { const q = Cyl(1, 1, 1, 18, true), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 2 + u.getX(i) * .999, u.getY(i) * 2); const g = [paint(q, (c, x, y, z) => c.set(vnoise(x * 4 + 9, z * 4 + 9, 4) > .5 ? '#7a5030' : '#96663e'), { uv: 1 })]; for (const s of [-1, 1]) [1, .92].forEach((f, i) => { const c = new THREE.CircleGeometry(f, 24).rotateX(-s * Math.PI / 2), o = c.attributes.position, w = c.attributes.uv; if (i) for (let k = 0; k < w.count; k++) w.setXY(k, -20 + o.getX(k) * .38, o.getZ(k) * .38); g.push(paint(c, i ? '#ffdfa6' : '#7a5030', { p: [0, s * (.5 + i * .003), 0], uv: i })); }); return merge(g); })();

  class Cutting {
    constructor(t) {
      this.t = t; t.live = this; this.T = World.SPECIES[t.type]; this.phase = 'stand'; this.wob = 0; this.wt = 9; this.depth = 0; this.a = null; this.lag = new THREE.Vector3(); this.lv = new THREE.Vector3();
      const g = this.g = new THREE.Group(); g.position.set(t.x, t.y, t.z); g.rotation.y = t.rot; g.scale.setScalar(t.s); this.L = { value: this.lag };
      this.bark = leafMaterial(); this.bark.color.setScalar(t.tint); this.stump = new THREE.Mesh(undefined, this.bark); this.up = new THREE.Group(); this.inner = new THREE.Group(); this.log = new THREE.Mesh(undefined, this.bark);
      this.leafMat = leafMaterial({}, this.L); this.leafMat.color.setScalar(t.tint); this.leaves = new THREE.Mesh(this.T.canopy, this.leafMat); this.leaves.customDepthMaterial = leafDepth; this.hits = [];
      for (const m of [this.stump, this.log, this.leaves]) { m.castShadow = m.receiveShadow = true; } this.leaves.receiveShadow = false; this.inner.add(this.log, this.leaves); this.up.add(this.inner); g.add(this.stump, this.up); scene.add(g); this.shape({ a: 0, depth: 0 }); active.push(this); World.touch();
    }
    shape(n) { for (const [m, y0, y1, up] of [[this.stump, 0, CUT, true], [this.log, CUT, this.T.H, false]]) { m.geometry.dispose(); m.geometry = piece(this.T, y0, y1, n, CUT, up); } }
    hit(from, power, who) {
      if (this.phase !== 'stand') return; const t = this.t, dx = from.x - t.x, dz = from.z - t.z, w = Math.atan2(dz, dx); // world angle in the xz plane
      if (this.a === null) this.a = w + t.rot; else this.a += clamp(angDiff(this.a, w + t.rot), -.5, .5) * .15;
      t.hp -= power; this.who = who; const k = clamp(1 - t.hp / t.max), rc = World.trunkR(this.T, CUT); this.depth = rc * 1.55 * Math.pow(k, .85); this.shape({ a: this.a, depth: this.depth });
      this.dir = new THREE.Vector3(-dx, 0, -dz).normalize(); this.wob = .012 + .03 * k; this.wt = 0; { const c = Math.cos(t.rot), q = Math.sin(t.rot), d = this.dir; this.lv.add(_v.set(d.x * c - d.z * q, 0, d.x * q + d.z * c).multiplyScalar(2.2)); } const p = { x: t.x + Math.cos(w) * t.r, y: t.y + CUT * t.s, z: t.z + Math.sin(w) * t.r };
      Fx.chips(p, { x: dx, z: dz }, 10 + power * 4); Fx.leaves({ x: t.x, y: t.y + this.T.H * t.s * .9, z: t.z }, this.T.rad * t.s, 5, this.leafCols()); Snd.chop(p, k); if (Math.random() < .5) Snd.leaves(p);
      if (t.hp <= 0) { const a = Math.atan2(this.dir.x, this.dir.z) + rnd(-.4, .4); this.fall({ x: Math.sin(a), z: Math.cos(a) }); }
    }
    leafCols() { return this.T.cols || (this.t.type === 'pine' ? ['#2f7a42', '#7cc05a', '#174a30'] : this.t.type === 'birch' ? ['#a8cf45', '#f0e86a'] : ['#2f8a45', '#8bcf6a']); }
    fall(dir, push = 0) {
      if (this.phase !== 'stand') return; const t = this.t; this.phase = 'fall'; this.dir = new THREE.Vector3(dir.x, 0, dir.z).normalize(); this.th = .012; this.w = .02 + push; this.n = 0; this.ft = 0;
      if (this.a === null) { this.a = Math.atan2(-dir.z, -dir.x) + t.rot; this.depth = World.trunkR(this.T, CUT) * 1.4; this.shape({ a: this.a, depth: this.depth }); }
      // hinge on the far edge of the cut, in the tree's own space
      const r = World.trunkR(this.T, CUT) * .62, c = Math.cos(t.rot), s = Math.sin(t.rot), d = this.dir; this.ld = new THREE.Vector3(d.x * c - d.z * s, 0, d.x * s + d.z * c); this.hinge = new THREE.Vector3(this.ld.x * r, CUT, this.ld.z * r); this.up.position.copy(this.hinge); this.inner.position.copy(this.hinge).negate(); this.axis = new THREE.Vector3(this.ld.z, 0, -this.ld.x);
      const sp = new THREE.Mesh(splinter, solidMat); sp.position.copy(this.hinge); sp.position.y -= .02; this.g.add(sp); this.rest = this.angle(t.y + CUT * t.s); Snd.snap(t); Snd.creak(t, 1.7); G.onFall?.(t); this.swoosh = false; t.hp = 0; World.cut.add(t.key); t.cut = true;
      if (this.who === 'player') G.stats.trees++;
    }
    /** the lean at which the trunk (or its branches) meets the ground */
    angle(hy) { const t = this.t, L = this.T.H * t.s, d = this.dir; let best = 1.75; for (let s = 1.4; s <= L; s += .8) { const q = s / L, sup = this.T.r * t.s * (1 - .5 * q) + (q > .55 ? this.T.rad * t.s * .34 * smooth((q - .55) * 3) : 0), y = groundY(t.x + d.x * s, t.z + d.z * s) + sup; best = Math.min(best, Math.acos(clamp((y - hy) / s, -1, 1))); } return best; }
    at(s) { const t = this.t, u = Math.sin(this.th) * s, y = Math.cos(this.th) * s; return { x: t.x + this.dir.x * u, y: t.y + (this.up.position.y) * t.s + y, z: t.z + this.dir.z * u }; }
    update(dt) {
      const t = this.t, H = this.T.H * t.s; this.wt += dt;
      // canopy follows late, like real branches
      this.lv.addScaledVector(this.lag, -60 * dt); this.lv.multiplyScalar(Math.exp(-3.2 * dt)); this.lag.addScaledVector(this.lv, dt); this.lag.clampLength(0, 2.6);
      if (this.phase === 'stand') { const a = this.wob * Math.exp(-this.wt * 4.5) * Math.sin(this.wt * 24); if (this.dir) { const c = Math.cos(t.rot), s = Math.sin(t.rot), d = this.dir; this.up.position.set(0, CUT, 0); this.inner.position.set(0, -CUT, 0); this.up.quaternion.setFromAxisAngle(_v.set(d.x * s + d.z * c, 0, -(d.x * c - d.z * s)), a); } return true; }
      if (this.phase === 'fall') {
        this.domino();
        this.ft += dt; const g = 9.8 * 1.5 / H * 1.75; this.w += g * Math.sin(this.th) * dt; if (this.th < .16 && this.n === 0) this.w = Math.min(this.w, .07 + this.th * 2.6); this.w -= this.w * Math.abs(this.w) * .045 * H * .3 * dt; this.th += this.w * dt;
        const l = _v.copy(this.ld).multiplyScalar(-this.w * dt * 16); this.lv.add(l);
        if (!this.swoosh && this.th > .45) { this.swoosh = true; Snd.whoosh(t, .9); } if (Math.random() < dt * 14 * Math.min(1, this.w)) Fx.leaves(this.at(H * .85), this.T.rad * t.s, 2, this.leafCols());
        if (this.th >= this.rest) {
          this.th = this.rest; const v = this.w; this.n++; if (v > .22 && this.n < 5) { this.w = -v * .2; this.impact(v); } else { this.phase = 'rest'; this.ft = 0; }
        }
        if (this.n > 0) this.slip(dt);
      } else if (this.phase === 'rest') { this.slip(dt); if ((this.ft += dt) > 1.1) { this.phase = 'logs'; this.ft = 0; this.makeLogs(); } }
      else if (this.phase === 'logs') { this.ft += dt; const k = clamp(1 - this.ft / .7); this.inner.scale.setScalar(1); this.leaves.scale.setScalar(Math.max(.001, k)); this.leaves.position.y = this.T.H * .95 * (1 - k); if (this.ft < .6 && Math.random() < dt * 40) Fx.leaves(this.at(H * rnd(.5, 1)), this.T.rad * t.s * .8, 3, this.leafCols()); if (this.ft > .7) { this.up.visible = false; this.phase = 'done'; this.ft = 0; } }
      else if ((this.ft += dt) > 40 || dist2(t, G.focus) > 60) { this.dispose(); return false; }
      if (this.up.visible) this.up.quaternion.setFromAxisAngle(this.axis, this.th); return true;
    }
    /** the falling trunk meets its neighbours: some hold it back for a moment, some go down with it */
    domino() {
      if (this.th < .22 || this.n > 0 || G.mode === 'intro') return; const t = this.t, L = this.T.H * t.s, d = this.dir, tan = Math.tan(Math.min(this.th, 1.5));
      World.eachTree(t.x + d.x * L / 2, t.z + d.z * L / 2, L / 2 + 1, o => {
        if (o === t || o.cut || this.hits.includes(o)) return; const ex = o.x - t.x, ez = o.z - t.z, f = ex * d.x + ez * d.z, s = Math.abs(ex * d.z - ez * d.x), O = World.SPECIES[o.type], h = O.H * o.s; if (f < 1 || f > L || s > o.r + this.T.rad * t.s * .32 || f / tan > h * .92) return;
        this.hits.push(o); const k = this.T.H * this.T.r * t.s * t.s / (O.H * O.r * o.s * o.s), at = { x: o.x, y: o.y + Math.min(h * .8, f / tan), z: o.z }; Snd.snap(at); Snd.leaves(at); Fx.leaves(at, 1.6, 16, this.leafCols(), 1); this.lv.add(_v.copy(this.ld).multiplyScalar(-9));
        if ((this.chain || 0) < 3 && Math.random() < .5 * k) { const a = Math.atan2(d.x, d.z) + rnd(-.35, .35), c = o.live || new Cutting(o); if (c.phase === 'stand') { c.who = this.who; c.chain = (this.chain || 0) + 1; c.fall({ x: Math.sin(a), z: Math.cos(a) }, .32); if (c.chain === 1 && this.who === 'player') UI.toast('دومینو! درخت‌ها همدیگر را انداختند', 'ok'); } this.w *= .8; } else this.w *= .45;
      });
    }
    /** after the first crash the butt slides off the stump and drops */
    slip(dt) { if (this.off === undefined) { this.off = 0; this.offv = 0; this.by = this.t.r / this.t.s * .8; } const drop = CUT - this.by; if (this.off < 1) { this.offv += 9 * dt; this.off = Math.min(1, this.off + this.offv * dt); if (this.off === 1) { Snd.thud(this.t, .35); Fx.dust(this.t, .6, 5); } } const k = this.off; this.up.position.set(this.hinge.x + this.ld.x * .75 * k, CUT - drop * k * k, this.hinge.z + this.ld.z * .75 * k); this.rest = this.angle(this.t.y + this.up.position.y * this.t.s); if (this.phase === 'rest') this.th = damp(this.th, this.rest, 14, dt); }
    impact(v) {
      const t = this.t, H = this.T.H * t.s, first = this.n === 1, k = clamp(v / 1.6); this.lv.add(_v.copy(this.ld).multiplyScalar(26 * k)); Snd.thud(this.at(H * .6), .5 + k * .7);
      for (let i = 1; i < 7; i++) { const p = this.at(H * i / 6); p.y = groundY(p.x, p.z); Fx.dust(p, .9, first ? 4 : 1, '#d8c79c', .9 + k * .7, 4); }
      if (!first) return; const p = this.at(H * .85); p.y = groundY(p.x, p.z) + 1; Fx.leaves(p, this.T.rad * t.s, 60, this.leafCols(), 3); G.shake = Math.max(G.shake, .55 * k * clamp(1.4 - dist2(p, G.focus) / 40));
      const P = G.player.pos, f = (P.x - t.x) * this.dir.x + (P.z - t.z) * this.dir.z, q = (P.x - t.x) * this.dir.z - (P.z - t.z) * this.dir.x; if (f > .5 && f < H && Math.abs(q) < 1.1) G.knock?.({ x: this.dir.z * Math.sign(q || 1), z: -this.dir.x * Math.sign(q || 1) }, 7);
      G.noise?.(t, 85); G.onTreeDown?.(this);
    }
    makeLogs() { const t = this.t, H = this.T.H * t.s, n = clamp(Math.round(H / 2.1), 3, 7), len = H * .86 / n, total = Math.round(this.T.wood * t.s * (1 + G.axe * .25)); this.log.visible = false; Snd.snap(t);
      for (let i = 0; i < n; i++) { const p = this.at(len * (i + .5)), r = Math.max(.14, World.trunkR(this.T, len * (i + .5)) * t.s); addLog(p, this.dir, this.th, len * .93, r, Math.floor(total / n) + (i < total % n ? 1 : 0), this.who); } }
    dispose() { scene.remove(this.g); this.stump.geometry.dispose(); this.log.geometry.dispose(); this.leafMat.dispose(); this.bark.dispose(); this.t.live = null; World.touch(); }
  }
  function addLog(p, dir, th, len, r, n, who) {
    const m = new THREE.Mesh(logGeo, leafMat); m.castShadow = true; m.scale.set(r, len, r); m.position.set(p.x, p.y, p.z); const ax = new THREE.Vector3(dir.z, 0, -dir.x); m.quaternion.setFromAxisAngle(ax, th); scene.add(m);
    if (logs.length > 70) { const o = logs.shift(); scene.remove(o.m); if (typeof o.who !== 'object') G.addWood?.(o.n); }
    logs.push({ m, v: new THREE.Vector3(rnd(-.8, .8) + dir.z * rnd(-1, 1), rnd(1.6, 3.2), rnd(-.8, .8) - dir.x * rnd(-1, 1)), ax, sp: rnd(-1.5, 1.5), r, n, who, age: 0, fly: 0, q: new THREE.Quaternion().setFromAxisAngle(ax, Math.PI / 2) });
  }
  function updateLogs(dt) {
    for (let i = logs.length - 1; i >= 0; i--) {
      const l = logs[i], p = l.m.position; l.age += dt; const o = typeof l.who === 'object' ? l.who : null, tgt = o ? o.pos : G.player.pos, reach = o ? 30 : G.gear?.has('magnet') ? 13 : 3.1;
      if (l.fly) {
        l.fly += dt; const k = Math.min(1, l.fly / .42); p.lerpVectors(l.from, _v.set(tgt.x, tgt.y + 1.1, tgt.z), k * k); p.y += Math.sin(k * Math.PI) * 1.1; l.m.rotateX(dt * 9); l.m.scale.multiplyScalar(Math.exp(-3.2 * dt));
        if (k >= 1) { scene.remove(l.m); logs.splice(i, 1); if (o) o.gather?.(l.n); else { G.addWood(l.n); Snd.wood(); } } continue;
      }
      l.v.y -= 12 * dt; p.addScaledVector(l.v, dt); const f = groundY(p.x, p.z) + l.r; if (p.y < f) { p.y = f; if (l.v.y < -1.4) l.v.y *= -.32; else l.v.y = 0; const gx = groundY(p.x - .6, p.z) - groundY(p.x + .6, p.z), gz = groundY(p.x, p.z - .6) - groundY(p.x, p.z + .6), roll = Math.abs(l.ax.x * gz + l.ax.z * gx) > .02 ? 7 : 2; l.v.x += gx * roll * dt; l.v.z += gz * roll * dt; const fr = Math.exp(-(l.age < 2.5 ? 1.3 : 4) * dt); l.v.x *= fr; l.v.z *= fr; const sp = Math.hypot(l.v.x, l.v.z); if (sp > .2) { l.m.rotateY(sp * dt / l.r * .6); World.eachTree(p.x, p.z, 1.4, t => { const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || .1, R = t.r + l.r; if (d < R && !t.live) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); l.v.x += dx / d * sp * .8; l.v.z += dz / d * sp * .8; } }); } } l.m.quaternion.slerp(l.q, 1 - Math.exp(-9 * dt));
      if (l.age > 1.05 && (o || G.mode === 'play') && Math.hypot(p.x - tgt.x, p.z - tgt.z) < reach) { l.fly = .001; l.from = p.clone(); }
      else if (l.age > 240) { scene.remove(l.m); logs.splice(i, 1); }
    }
  }
  return {
    active, logs, CUT,
    hit(t, from, power, who) { if (t.cut) return; (t.live || new Cutting(t)).hit(from, power, who); },
    topple(t, dir, push = .5) { if (t.cut) return; const c = t.live || new Cutting(t); c.who = 'giant'; c.fall(dir, push); },
    update(dt) { for (let i = active.length - 1; i >= 0; i--) if (!active[i].update(dt)) active.splice(i, 1); updateLogs(dt); },
    clear() { for (const c of active) c.dispose(); active.length = 0; for (const l of logs) scene.remove(l.m); logs.length = 0; }
  };
})();
