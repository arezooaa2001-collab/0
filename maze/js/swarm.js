'use strict';
// ------------------------------------------------------------------ v7 the horde: hundreds of tiny round creatures
// For the crowded levels (×40 and ×200) the extra creatures are "minis": little round blobs drawn with a single
// instanced mesh, moved with the maze's flow field and a spatial hash, so a thousand of them stay cheap.
// They are cute and soft like everything else: when they run out of energy they pop into sparkles.
const Swarm = {
  n: 0, cap: 0, mesh: null, scene: null, born: 0,
  init(cap) {
    this.cap = cap;
    const F = Float32Array;
    this.x = new F(cap); this.z = new F(cap); this.vx = new F(cap); this.vz = new F(cap); this.hp = new F(cap); this.max = new F(cap);
    this.r = new F(cap); this.sp = new F(cap); this.ph = new F(cap); this.cool = new F(cap); this.hurt = new F(cap); this.yaw = new F(cap); this.awake = new Uint8Array(cap); this.col = new Uint32Array(cap);
  },
  faceTex: null,
  makeMesh(cap) {
    if (!this.faceTex) { // a smiling face painted on one side of the sphere (the rest stays transparent, so the body colour shows)
      const a = canv(256, 128), c = a.getContext('2d'), cx = 64, cy = 66;
      c.fillStyle = '#ffffff'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 13, cy - 8, 7, 9, 0, 0, 7); c.fill(); }
      c.fillStyle = '#1c1420'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 13, cy - 7, 4.4, 6, 0, 0, 7); c.fill(); }
      c.fillStyle = '#ffffff'; for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * 13 + 1.6, cy - 10, 1.8, 0, 7); c.fill(); }
      c.strokeStyle = '#1c1420'; c.lineWidth = 2.6; c.lineCap = 'round'; c.beginPath(); c.arc(cx, cy + 5, 6, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = 'rgba(255,120,150,0.55)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 22, cy + 4, 5, 3, 0, 0, 7); c.fill(); }
      this.faceTex = new THREE.CanvasTexture(a); this.faceTex.encoding = THREE.sRGBEncoding;
    }
    const geo = new THREE.SphereGeometry(1, 16, 12);
    const mat = new THREE.MeshStandardMaterial({ map: this.faceTex, roughness: 0.55 });
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 faceTex = texture2D( map, vUv );')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix( diffuseColor.rgb, faceTex.rgb, faceTex.a );');
    };
    const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    return m;
  },
  clear() {
    if (this.mesh && this.scene) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    this.mesh = null; this.n = 0; this.total = 0; this.cap = 0;
  },
  // fill the floor with n minis in the colours of this floor's creatures, away from where you start
  spawn(scene, cfg, n, flow) {
    this.clear(); if (n <= 0) return;
    this.scene = scene; this.init(n); this.mesh = this.makeMesh(n); scene.add(this.mesh);
    const W = World.W, tiles = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!World.isWall(i, j) && flow[j * W + i] > 3) tiles.push([i, j]);
    if (!tiles.length) return;
    const cols = []; for (const t of cfg.types) for (const c of (CREATURES[t] && CREATURES[t].cols) || ['#9ad8ff']) cols.push(c);
    const strong = !!cfg.strong, hp = (strong ? 7 : 9) * cfg.hpMul, col = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const [i, j] = tiles[(Math.random() * tiles.length) | 0], s = Math.random();
      this.x[k] = i * T + (Math.random() - 0.5) * 3.6; this.z[k] = j * T + (Math.random() - 0.5) * 3.6;
      this.vx[k] = this.vz[k] = 0; this.r[k] = s < 0.2 ? 0.24 : s < 0.85 ? 0.32 : 0.42;
      this.max[k] = this.hp[k] = hp * (this.r[k] / 0.32) * (0.85 + Math.random() * 0.3);
      this.sp[k] = (2.3 + Math.random() * 1.4) * (this.r[k] < 0.3 ? 1.25 : this.r[k] > 0.4 ? 0.8 : 1) * cfg.spdMul * (strong ? 1.1 : 1);
      this.ph[k] = Math.random() * 100; this.cool[k] = Math.random(); this.hurt[k] = 0; this.yaw[k] = Math.random() * 6.28; this.awake[k] = 0;
      col.set(cols[(Math.random() * cols.length) | 0]); this.col[k] = col.getHex(); this.mesh.setColorAt(k, col);
    }
    this.n = n; this.total = n; this.dmg = 3.2 * cfg.dmgMul * (strong ? 1.7 : 1); this.hitBudget = 0; this.mesh.instanceColor.needsUpdate = true;
  },
  alive() { return this.n; },
  // ---------- spatial hash, rebuilt every frame
  cell: 1.25, head: null, next: null, gw: 0,
  rehash() {
    const gw = this.gw = Math.ceil(World.W * T / this.cell) + 2, need = gw * gw;
    if (!this.head || this.head.length < need) this.head = new Int32Array(need);
    if (!this.next || this.next.length < this.cap) this.next = new Int32Array(Math.max(1, this.cap));
    this.head.fill(-1);
    for (let k = 0; k < this.n; k++) { const c = this.cellOf(this.x[k], this.z[k]); this.next[k] = this.head[c]; this.head[c] = k; }
  },
  cellOf(x, z) { const gw = this.gw, ci = Math.min(gw - 1, Math.max(0, Math.floor((x + T / 2) / this.cell) + 1)), cj = Math.min(gw - 1, Math.max(0, Math.floor((z + T / 2) / this.cell) + 1)); return cj * gw + ci; },
  // every mini whose centre is within R of (x, z): calls fn(k, d); stops early if fn returns true
  near(x, z, R, fn) {
    if (!this.n || !this.head) return; const gw = this.gw, c0 = Math.floor((x + T / 2) / this.cell) + 1, r0 = Math.floor((z + T / 2) / this.cell) + 1, s = Math.ceil(R / this.cell) + 1;
    for (let cj = Math.max(0, r0 - s); cj <= Math.min(gw - 1, r0 + s); cj++) for (let ci = Math.max(0, c0 - s); ci <= Math.min(gw - 1, c0 + s); ci++)
      for (let k = this.head[cj * gw + ci]; k >= 0; k = this.next[k]) { if (k >= this.n) continue; const d = Math.hypot(this.x[k] - x, this.z[k] - z); if (d < R + this.r[k] && fn(k, d)) return; }
  },
  // the first mini a moving shot passes through (from, unit dir, length): returns { k, t } or null
  segHit(from, dir, len, pad) {
    if (!this.n) return null; let best = null;
    const steps = Math.max(1, Math.ceil(len / 0.6));
    for (let s = 0; s <= steps && !best; s++) {
      const t0 = len * s / steps, px = from.x + dir.x * t0, pz = from.z + dir.z * t0;
      this.near(px, pz, 0.7 + (pad || 0), k => {
        const r = this.r[k] + (pad || 0), cy = r, ox = this.x[k] - from.x, oy = cy - from.y, oz = this.z[k] - from.z, t = clamp(ox * dir.x + oy * dir.y + oz * dir.z, 0, len);
        const dx = from.x + dir.x * t - this.x[k], dy = from.y + dir.y * t - cy, dz = from.z + dir.z * t - this.z[k];
        if (dx * dx + dy * dy + dz * dz < r * r * 1.1 && (!best || t < best.t)) best = { k, t };
      });
    }
    return best;
  },
  // instant rays (scoped rifle, laser beam): up to `pierce` minis along the line
  ray(o, dir, len, pierce) {
    const hits = [], seen = new Set();
    for (let t = 0; t <= len; t += 0.6) {
      const px = o.x + dir.x * t, pz = o.z + dir.z * t, py = o.y + dir.y * t; if (py > 1.4) continue;
      this.near(px, pz, 0.8, k => { if (seen.has(k)) return; const r = this.r[k], ox = this.x[k] - o.x, oy = r - o.y, oz = this.z[k] - o.z, tt = ox * dir.x + oy * dir.y + oz * dir.z; if (tt < 0 || tt > len) return;
        const dx = o.x + dir.x * tt - this.x[k], dy = o.y + dir.y * tt - r, dz = o.z + dir.z * tt - this.z[k]; if (dx * dx + dy * dy + dz * dz < r * r * 1.3) { seen.add(k); hits.push({ k, t: tt }); } });
      if (hits.length >= pierce * 2) break;
    }
    hits.sort((a, b) => a.t - b.t); return hits.slice(0, pierce);
  },
  // ---------- damage: returns true if the mini popped. Indices shift when minis pop, so callers collect first, then hit.
  hit(k, dmg, kx, kz, env) {
    if (k < 0 || k >= this.n) return false;
    this.hp[k] -= dmg; this.hurt[k] = 0.15; this.vx[k] += (kx || 0) * 3; this.vz[k] += (kz || 0) * 3; this.awake[k] = 1;
    if (this.hp[k] > 0) return false;
    env.popped(this.x[k], this.r[k], this.z[k], this.col[k]); this.remove(k); return true;
  },
  hitMany(list, dmgOf, env) { // list of {k, ...}: hit from the highest index down so removals don't shift the rest
    let pops = 0; list.sort((a, b) => b.k - a.k); for (const h of list) if (this.hit(h.k, dmgOf(h), h.kx, h.kz, env)) pops++; return pops;
  },
  blast(p, R0, dmg, knock, env) {
    const list = []; this.near(p.x, p.z, R0, (k, d) => { if (p.y > 2.2 && Math.abs(p.y - this.r[k]) > R0) return; const f = d > 0.01 ? 1 / d : 0; list.push({ k, d, kx: (this.x[k] - p.x) * f * (knock || 1), kz: (this.z[k] - p.z) * f * (knock || 1) }); });
    return { n: list.length, pops: this.hitMany(list, h => dmg * (1 - 0.6 * clamp(h.d / R0, 0, 1)), env) };
  },
  remove(k) { // swap with the last one
    const L = --this.n; if (k !== L) { for (const a of [this.x, this.z, this.vx, this.vz, this.hp, this.max, this.r, this.sp, this.ph, this.cool, this.hurt, this.yaw, this.awake, this.col]) a[k] = a[L]; }
    if (this.mesh) { const c = new THREE.Color(this.col[k]); if (k !== L) this.mesh.setColorAt(k, c); this.mesh.count = this.n; this.mesh.instanceColor.needsUpdate = true; }
  },
  nearest(x, z, R) { let best = -1, bd = R; this.near(x, z, R, (k, d) => { if (d < bd) { bd = d; best = k; } }); return best; },
  // ---------- per frame: chase you along the maze's flow field, keep a little apart, bump you softly
  update(dt, time, env) {
    if (!this.n || !this.mesh) return;
    const W = World.W, g = World.grid, flow = env.flow, P = env.player, n = this.n, frozen = env.frozen > 0;
    this.rehash(); this.hitBudget = Math.min(4, this.hitBudget + dt * 4);
    const isWall = (i, j) => i < 0 || j < 0 || i >= W || j >= W || g[j * W + i] === 1;
    for (let k = 0; k < n; k++) {
      let x = this.x[k], z = this.z[k]; const r = this.r[k];
      this.cool[k] -= dt; if (this.hurt[k] > 0) this.hurt[k] -= dt;
      if (frozen) { this.vx[k] *= 0.8; this.vz[k] *= 0.8; continue; }
      const i = Math.round(x / T), j = Math.round(z / T), fd = flow ? flow[j * W + i] : 99, dPx = P.x - x, dPz = P.z - z, dP = Math.hypot(dPx, dPz);
      if (!this.awake[k]) { if (fd <= 4 || dP < 14) this.awake[k] = 1; else { this.vx[k] *= 0.9; this.vz[k] *= 0.9; continue; } } // asleep far away: costs nothing
      let gx = 0, gz = 0, sp = this.sp[k];
      if (this.awake[k] && env.alive) {
        if (fd <= 1 || dP < 4) { gx = dPx / (dP || 1); gz = dPz / (dP || 1); }
        else if (flow) { // step toward the neighbouring tile that is one closer to you
          let bx = 0, bz = 0, bd = fd;
          for (const [dx, dz] of DIRS) { const ii = i + dx, jj = j + dz; if (isWall(ii, jj)) continue; const v = flow[jj * W + ii]; if (v >= 0 && v < bd) { bd = v; bx = ii * T - x; bz = jj * T - z; } }
          const L = Math.hypot(bx, bz) || 1; gx = bx / L; gz = bz / L;
        }
      } else { const a = this.ph[k] + time * 0.4; gx = Math.cos(a) * 0.25; gz = Math.sin(a * 1.3) * 0.25; sp *= 0.5; }
      // personal space
      let sx = 0, sz = 0, cnt = 0;
      const gw = this.gw, c0 = Math.floor((x + T / 2) / this.cell) + 1, r0 = Math.floor((z + T / 2) / this.cell) + 1;
      for (let cj = r0 - 1; cj <= r0 + 1; cj++) for (let ci = c0 - 1; ci <= c0 + 1; ci++) {
        if (ci < 0 || cj < 0 || ci >= gw || cj >= gw) continue;
        for (let o = this.head[cj * gw + ci]; o >= 0 && cnt < 8; o = this.next[o]) { if (o === k || o >= n) continue; const dx = x - this.x[o], dz = z - this.z[o], d2 = dx * dx + dz * dz, rr = r + this.r[o] + 0.04;
          if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), f = (rr - d) / d; sx += dx * f; sz += dz * f; cnt++; } }
      }
      const tvx = gx * sp, tvz = gz * sp, kk = Math.min(1, dt * 6);
      this.vx[k] += (tvx - this.vx[k]) * kk; this.vz[k] += (tvz - this.vz[k]) * kk;
      x += this.vx[k] * dt + sx * 0.5; z += this.vz[k] * dt + sz * 0.5;
      // the walls of the maze
      const ti = Math.round(x / T), tj = Math.round(z / T);
      for (let jj = tj - 1; jj <= tj + 1; jj++) for (let ii = ti - 1; ii <= ti + 1; ii++) {
        if (!isWall(ii, jj)) continue; const cx = clamp(x, ii * T - T / 2, ii * T + T / 2), cz = clamp(z, jj * T - T / 2, jj * T + T / 2), dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) { if (d2 > 1e-8) { const d = Math.sqrt(d2), f = (r - d) / d; x += dx * f; z += dz * f; } else { x = ti * T; z = tj * T; } }
      }
      this.x[k] = x; this.z[k] = z;
      // a soft bump when one reaches you
      if (env.alive && dP < r + 0.42 && this.cool[k] <= 0 && this.hitBudget >= 1) { this.cool[k] = 1.1; this.hitBudget -= 1; env.bump(x, z, this.dmg); }
    }
    // draw: hop, squash and look where they're going
    const m4 = this._m4 || (this._m4 = new THREE.Matrix4()), q = this._q || (this._q = new THREE.Quaternion()), s = this._s || (this._s = new V3()), p = this._p || (this._p = new V3()), up = this._up || (this._up = new V3(0, 1, 0));
    for (let k = 0; k < n; k++) {
      const r = this.r[k], v = Math.hypot(this.vx[k], this.vz[k]);
      if (v > 0.3) this.yaw[k] = dampAngle(this.yaw[k], Math.atan2(this.vx[k], this.vz[k]), 10, dt);
      const ph = time * (7 + v * 1.4) + this.ph[k], hop = frozen ? 0 : Math.abs(Math.sin(ph)) * Math.min(1, v / 2) * r * 0.5, sq = frozen ? 0 : Math.cos(ph * 2) * 0.08 * Math.min(1, v / 2);
      const hurt = this.hurt[k] > 0 ? 1.12 : 1;
      q.setFromAxisAngle(up, this.yaw[k]); s.set(r * (1 + sq) * hurt, r * (1 - sq) * hurt, r * (1 + sq) * hurt); p.set(this.x[k], r * (1 - sq) + hop, this.z[k]);
      m4.compose(p, q, s); this.mesh.setMatrixAt(k, m4);
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
};
