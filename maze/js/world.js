// world.js — maze generation, level geometry, torches, light pool, props, table, gun crate, exit portal, stairs between floors, teleport pads
'use strict';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function genMaze(cfg) {
  const rng = mulberry32(cfg.seed), n = cfg.n, W = 2 * n + 1;
  const g = new Uint8Array(W * W).fill(1);
  const set = (x, z, v) => { g[z * W + x] = v; }, at = (x, z) => g[z * W + x];
  const vis = new Uint8Array(n * n), st = [[0, 0]]; vis[0] = 1; set(1, 1, 0);
  while (st.length) {
    const [cx, cz] = st[st.length - 1], nb = [];
    for (const [dx, dz] of DIRS) { const nx = cx + dx, nz = cz + dz; if (nx >= 0 && nz >= 0 && nx < n && nz < n && !vis[nz * n + nx]) nb.push([nx, nz, dx, dz]); }
    if (!nb.length) { st.pop(); continue; }
    const [nx, nz, dx, dz] = R.pick(rng, nb); vis[nz * n + nx] = 1;
    set(2 * cx + 1 + dx, 2 * cz + 1 + dz, 0); set(2 * nx + 1, 2 * nz + 1, 0); st.push([nx, nz]);
  }
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    if (at(x, z) !== 1 || (x % 2 === 0) === (z % 2 === 0) || rng() > cfg.loops) continue;
    if (x % 2 === 0 && !at(x - 1, z) && !at(x + 1, z)) set(x, z, 0);
    else if (z % 2 === 0 && !at(x, z - 1) && !at(x, z + 1)) set(x, z, 0);
  }
  const rooms = [];
  for (let r = 0; r < cfg.rooms; r++) {
    const w = R.pick(rng, [3, 3, 5]), h = R.pick(rng, [3, 5]);
    if (w > W - 2 || h > W - 2) continue;
    const x0 = 1 + 2 * R.int(rng, 0, Math.floor((W - 2 - w) / 2)), z0 = 1 + 2 * R.int(rng, 0, Math.floor((W - 2 - h) / 2));
    if (x0 < 5 && z0 < 5) continue;
    for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) set(x, z, 0);
    const room = { x0, z0, w, h, pillar: false };
    if (w === 5 && h === 5 && rng() < 0.6) { set(x0 + 2, z0 + 2, 1); room.pillar = true; }
    rooms.push(room);
  }
  for (let z = 1; z <= 3; z++) for (let x = 1; x <= 3; x++) set(x, z, 0);   // spawn hall
  set(1, 4, 0); if (W > 5) set(3, 4, 0);
  return { g, W, rooms, rng };
}

const World = {
  grid: null, W: 0, group: null, torches: [], lights: [], colliders: [], disposables: [],
  isWall(i, j) { return i < 0 || j < 0 || i >= this.W || j >= this.W || this.grid[j * this.W + i] === 1; },
  wallAt(x, z) { return this.isWall(Math.round(x / T), Math.round(z / T)); },
  tileOf(x, z) { return [Math.round(x / T), Math.round(z / T)]; },
  collide(p, r, pass) { // push a circle out of walls and colliders (pass: the hero, who may use the stairwell tile)
    const [ti, tj] = this.tileOf(p.x, p.z); let hit = false, sc = pass && this.stairCut;
    for (let j = tj - 1; j <= tj + 1; j++) for (let i = ti - 1; i <= ti + 1; i++) {
      if (!this.isWall(i, j) || (sc && i === sc[0] && j === sc[1])) continue;
      const minX = i * T - T / 2, maxX = i * T + T / 2, minZ = j * T - T / 2, maxZ = j * T + T / 2;
      const cx = clamp(p.x, minX, maxX), cz = clamp(p.z, minZ, maxZ); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) { hit = true; if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; } else { p.x += (p.x > i * T ? 1 : -1) * r; } }
    }
    return hit;
  },
  collideProps(p, r, hero) {
    for (const c of this.colliders) {
      if (hero && c.heroOff) continue;
      if (c.box) { const cx = clamp(p.x, c.x - c.hw, c.x + c.hw), cz = clamp(p.z, c.z - c.hd, c.z + c.hd); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 < r * r && d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        else if (d2 <= 1e-8 && c.solid) { const ex = [c.x + c.hw - p.x, p.x - (c.x - c.hw), c.z + c.hd - p.z, p.z - (c.z - c.hd)], m = Math.min(...ex), k = ex.indexOf(m); if (k === 0) p.x = c.x + c.hw + r; else if (k === 1) p.x = c.x - c.hw - r; else if (k === 2) p.z = c.z + c.hd + r; else p.z = c.z - c.hd - r; } }
      else { const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, rr = r + c.r; if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; } }
    }
  },
  los(a, b, pad) { // line of sight across the grid
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.3);
    for (let s = 1; s < n; s++) { const t = s / n; if (this.wallAt(a.x + dx * t, a.z + dz * t)) return false; }
    return true;
  },
  nearTorches(x, z, n) { return this.torches.map((t, i) => [(t.f.x - x) ** 2 + (t.f.z - z) ** 2, i]).sort((a, b) => a[0] - b[0]).slice(0, n || this.lights.length).map(a => a[1]); },
  bfs(si, sj) {
    const W = this.W, d = new Int16Array(W * W).fill(-1), q = new Int32Array(W * W); let h = 0, t = 0;
    if (this.isWall(si, sj)) return d;
    d[sj * W + si] = 0; q[t++] = sj * W + si;
    while (h < t) { const c = q[h++], ci = c % W, cj = (c / W) | 0;
      for (const [dx, dz] of DIRS) { const ni = ci + dx, nj = cj + dz; if (this.isWall(ni, nj)) continue; const k = nj * W + ni; if (d[k] < 0) { d[k] = d[c] + 1; q[t++] = k; } } }
    return d;
  },

  build(cfg, scene, quality) {
    this.dispose(scene);
    const th = cfg.theme, mz = genMaze(cfg), rng = mz.rng;
    this.grid = mz.g; this.W = mz.W; this.rooms = mz.rooms; this.cfg = cfg; this.torches = []; this.colliders = []; this.disposables = [];
    this.floor = cfg.floor | 0; this.lastFloor = this.floor >= (cfg.floors || 1) - 1;
    this.table = this.paper = this.tableFlames = this.ceil = null; this.pads = []; this.padUni = { time: { value: 0 } };
    // upper floors: you arrive up a stairwell cut into the floor where the table stands on floor one
    this.hole = this.floor > 0 ? { x0: 2 * T - 1, x1: 2 * T + 1, z0: T / 2, z1: T / 2 + 2.8 } : null;
    const W = this.W, G = this.group = new THREE.Group(); scene.add(G);
    const keep = o => { this.disposables.push(o); return o; };

    // ---------- materials from generated textures
    const pal = { wall: th.wall, mortar: th.mortar, floor: th.floor, sprinkle: th.sprinkle, glowCrack: th.glowCrack, stars: th.stars, stripe: th.stripe, flowers: th.flowers, wood: th.wood, leaves: th.leaves, neon: th.neon };
    const wt = makeTex(PATTERNS[th.wallKind], pal, cfg.seed, 512); bakeWallAO(wt.canvas); wt.map.needsUpdate = true;
    const ft = makeTex(FLOORS[th.floorK], pal, cfg.seed + 1, 256, W);
    const wallMat = keep(new THREE.MeshStandardMaterial({ map: wt.map, bumpMap: wt.bump, bumpScale: 0.06, roughness: th.id === 'ice' || th.id === 'factory' ? 0.45 : 0.85, metalness: th.id === 'factory' || th.id === 'gold' ? 0.25 : 0 }));
    if (th.glowCrack) { wallMat.emissive = new THREE.Color(th.glowCrack); wallMat.emissiveMap = wt.map; wallMat.emissiveIntensity = 0.06; }
    const floorMat = keep(new THREE.MeshStandardMaterial({ map: ft.map, bumpMap: ft.bump, bumpScale: 0.04, roughness: th.id === 'ice' ? 0.35 : 0.9 }));
    if (th.neon) { for (const [m, k] of [[wallMat, 0.85], [floorMat, 0.7]]) { m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = k; } wallMat.roughness = 0.4; wallMat.metalness = 0.3; }
    keep(wt.map); keep(wt.bump); keep(ft.map); keep(ft.bump);

    // ---------- spawn hall and exit first: the stairwell to the next floor cuts through the wall tile behind the stairs
    this.spawn = new V3(2 * T, 0, this.hole ? 6.5 : 5.7); this.spawnYaw = 0;
    const dist = this.bfs(2, 2); this.spawnDist = dist;
    let best = -1, ex = [2, 2];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const d = dist[j * W + i]; const dead = DIRS.filter(([a, b]) => !this.isWall(i + a, j + b)).length === 1; const score = d + (dead ? 3 : 0); if (d > 0 && score > best) { best = score; ex = [i, j]; } }
    this.exitTile = ex; this.stairCut = null; this.stairSide = null;
    if (!this.lastFloor) { const sd = this.exitSide(); this.stairSide = sd; this.stairCut = [ex[0] + sd[0], ex[1] + sd[1]]; }

    // ---------- walls (only those touching open tiles)
    const wallTiles = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      if (!this.isWall(i, j) || (this.stairCut && i === this.stairCut[0] && j === this.stairCut[1])) continue;
      if (DIRS.some(([dx, dz]) => { const a = i + dx, b = j + dz; return a >= 0 && b >= 0 && a < W && b < W && !this.isWall(a, b); })) wallTiles.push([i, j]);
    }
    const wg = keep(new THREE.BoxGeometry(T, WALL_H, T));
    const walls = new THREE.InstancedMesh(wg, wallMat, wallTiles.length); const m4 = new THREE.Matrix4(), col = new THREE.Color();
    wallTiles.forEach(([i, j], k) => { m4.makeTranslation(i * T, WALL_H / 2, j * T); walls.setMatrixAt(k, m4); col.setScalar(R.range(rng, 0.82, 1.08)); walls.setColorAt(k, col); });
    G.add(walls);

    // ---------- floor & ceiling
    const fg = keep(new THREE.PlaneGeometry(W * T, W * T)); fg.rotateX(-Math.PI / 2);
    if (this.hole) { const fm = new THREE.Mesh(keep(this.holedFloor(W, this.hole)), floorMat); fm.userData.noCast = true; G.add(fm); }
    else { const floor = new THREE.Mesh(fg, floorMat); floor.position.set((W - 1) * T / 2, 0, (W - 1) * T / 2); floor.userData.noCast = true; G.add(floor); }
    if (!th.sky) {
      const ct = makeTex(PATTERNS.cobble, { wall: [th.ceil, shadeHex(th.ceil, 0.15), shadeHex(th.ceil, -0.2)], mortar: shadeHex(th.ceil, -0.5) }, cfg.seed + 2, 256, W); keep(ct.map); keep(ct.bump);
      const cm = keep(new THREE.MeshStandardMaterial({ map: ct.map, roughness: 1, side: THREE.DoubleSide })); let ceil;
      if (this.stairCut) { const r0 = this.stairRect(); ceil = new THREE.Mesh(keep(this.holedFloor(W, r0)), cm); ceil.position.y = WALL_H; }
      else { ceil = new THREE.Mesh(fg, cm); ceil.position.set((W - 1) * T / 2, WALL_H, (W - 1) * T / 2); ceil.rotation.x = Math.PI; }
      G.add(ceil); this.ceil = ceil;
      scene.background = new THREE.Color(th.fog);
    } else this.buildSky(G, th, rng, keep, W);

    // ---------- soft shadow strips where walls meet floor
    const aoTex = keep((() => { const a = canv(4, 64), c = a.getContext('2d'); grad(c, 4, 0, 64, 'rgba(0,0,0,0.7)', 'rgba(0,0,0,0)'); return new THREE.CanvasTexture(a); })());
    const aoG = keep(new THREE.PlaneGeometry(T, 1.1)); aoG.rotateX(-Math.PI / 2); aoG.translate(0, 0.012, 0.55);
    const strips = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!this.isWall(i, j)) for (const [dx, dz] of DIRS) if (this.isWall(i + dx, j + dz)) strips.push([i, j, dx, dz]);
    const ao = new THREE.InstancedMesh(aoG, keep(new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false })), strips.length);
    const q = new THREE.Quaternion(), up = new V3(0, 1, 0), s1 = new V3(1, 1, 1);
    strips.forEach(([i, j, dx, dz], k) => { q.setFromAxisAngle(up, Math.atan2(-dx, -dz)); m4.compose(new V3(i * T + dx * T / 2, 0, j * T + dz * T / 2), q, s1); ao.setMatrixAt(k, m4); });
    G.add(ao);

    // ---------- torches, exit
    this.buildTorches(G, th, rng, keep, cfg);
    if (this.lastFloor) this.buildExit(G, th, keep); else this.buildStairs(G, th, keep, wallMat);
    if (this.hole) this.buildArrival(G, th, keep); else this.buildTable(G, keep);
    this.buildProps(G, th, rng, keep);
    if (this.floor > 0) this.buildPads(G, rng, keep, this.W >= 17 ? 2 : 1);
    if (th.beams) this.buildBeams(G, keep);

    // ---------- lights
    scene.fog = new THREE.FogExp2(th.fog, th.fogD);
    const hemi = new THREE.HemisphereLight(th.sky ? '#8aa0d8' : shadeHex(th.torch, 0.5), '#1a1410', th.amb * 0.26); G.add(hemi);
    const nl = quality === 'low' ? 4 : 8; this.lights = [];
    for (let i = 0; i < nl; i++) { const l = new THREE.PointLight(th.torch, 0, quality === 'low' ? 15 : 13, 2); l.userData = { torch: -1, w: 0 }; G.add(l); this.lights.push(l); }
    this.torchColor = new THREE.Color(th.torch);
    // the hero's flashlight casts moving shadows (on the high setting): walls and props block it, floors catch it
    if (this.ceil) this.ceil.userData.noCast = true;
    G.traverse(o => { if (!o.isMesh || (o.material && (o.material.transparent || o.material.isShaderMaterial || o.material.isMeshBasicMaterial))) return; o.receiveShadow = true; o.castShadow = !o.userData.noCast; });
    return this;
  },

  buildSky(G, th, rng, keep, W) {
    const a = canv(8, 256), c = a.getContext('2d'); grad(c, 8, 0, 256, '#0a1030', th.fog); const tex = keep(new THREE.CanvasTexture(a)); tex.encoding = THREE.sRGBEncoding;
    const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(300, 24, 12)), keep(new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })));
    sky.position.set(W * T / 2, 0, W * T / 2); G.add(sky); this.sky = sky;
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = rng() * 6.283, v = R.range(rng, 0.12, 1.45); pos[i * 3] = Math.cos(u) * Math.cos(v) * 280; pos[i * 3 + 1] = Math.sin(v) * 280; pos[i * 3 + 2] = Math.sin(u) * Math.cos(v) * 280; }
    const sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: '#dfe8ff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
    sky.add(stars);
    const moon = new THREE.Mesh(keep(new THREE.SphereGeometry(9, 24, 16)), keep(new THREE.MeshBasicMaterial({ color: '#fff6dc', fog: false })));
    moon.position.set(-150, 170, 120); sky.add(moon);
  },

  buildTorches(G, th, rng, keep, cfg) {
    const W = this.W, cand = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!this.isWall(i, j)) cand.push([i, j]);
    R.shuffle(rng, cand);
    const lit = [];
    const add = (i, j, dx, dz, off) => {
      const p = new V3(i * T + dx * (T / 2 - 0.16) + (off || 0) * Math.abs(dz), 2.7, j * T + dz * (T / 2 - 0.16) + (off || 0) * Math.abs(dx));
      this.torches.push({ p, dx, dz, f: p.clone().add(new V3(-dx * 0.25, 0.66, -dz * 0.25)), ph: rng() * 10 }); lit.push([i, j]);
    };
    add(2, 1, 0, -1, -1.7); add(2, 1, 0, -1, 1.7);          // the two torches that light the table
    add(1, 3, -1, 0); add(3, 3, 1, 0); add(3, 1, 0, -1, -0.3);   // the last one lights the computer desks
    for (const [i, j] of cand) {
      if (lit.some(([a, b]) => Math.abs(a - i) + Math.abs(b - j) < cfg.torchEvery)) continue;
      const sides = DIRS.filter(([dx, dz]) => this.isWall(i + dx, j + dz) && !(this.stairCut && i + dx === this.stairCut[0] && j + dz === this.stairCut[1])); if (!sides.length) continue;
      const [dx, dz] = R.pick(rng, sides); add(i, j, dx, dz);
    }
    // instanced torch bodies
    const n = this.torches.length, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new V3(1, 1, 1);
    const woodM = keep(new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.9 })), ironM = keep(new THREE.MeshStandardMaterial({ color: '#3a3836', roughness: 0.5, metalness: 0.6 }));
    const stick = keep(new THREE.CylinderGeometry(0.055, 0.04, 0.62, 8)); const cup = keep(new THREE.CylinderGeometry(0.13, 0.07, 0.16, 10)); const brk = keep(new THREE.BoxGeometry(0.1, 0.1, 0.34));
    const S = new THREE.InstancedMesh(stick, woodM, n), C = new THREE.InstancedMesh(cup, ironM, n), B = new THREE.InstancedMesh(brk, ironM, n);
    this.torches.forEach((t, k) => {
      const yaw = Math.atan2(t.dx, t.dz); e.set(-0.38, yaw, 0, 'YXZ'); q.setFromEuler(e);
      m4.compose(t.p.clone().add(new V3(-t.dx * 0.12, 0.2, -t.dz * 0.12)), q, s); S.setMatrixAt(k, m4);
      m4.compose(t.p.clone().add(new V3(-t.dx * 0.235, 0.5, -t.dz * 0.235)), q, s); C.setMatrixAt(k, m4);
      e.set(0, yaw, 0); q.setFromEuler(e); m4.compose(t.p.clone().add(new V3(0, 0.02, 0)), q, s); B.setMatrixAt(k, m4);
    });
    G.add(S, C, B);
    // flames + halos as one shader-driven point cloud each
    const flames = this.torches.map(t => ({ p: t.f, size: 0.8, ph: t.ph }));
    this.flamePts = this.makeFlames(flames, th.torch, keep); G.add(this.flamePts.flame, this.flamePts.glow);
  },
  makeFlames(list, color, keep) {
    const n = list.length, pos = new Float32Array(n * 3), ph = new Float32Array(n), sz = new Float32Array(n);
    list.forEach((f, i) => { pos.set([f.p.x, f.p.y, f.p.z], i * 3); ph[i] = f.ph; sz[i] = f.size; });
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('phase', new THREE.BufferAttribute(ph, 1)); g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    const uni = { time: { value: 0 }, scale: { value: 600 }, color: { value: new THREE.Color(color) }, fogD: { value: 0.04 } };
    const vs = `attribute float phase; attribute float size; uniform float time; uniform float scale; uniform float fogD; varying float vPh; varying float vFog;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); float f = 0.9+0.1*sin(time*11.0+phase*7.0)+0.06*sin(time*23.0+phase*3.0);
      vPh = phase; float z = -mv.z; vFog = exp(-fogD*fogD*z*z*0.6); gl_PointSize = SIZE*size*f*scale/max(z,0.1); gl_Position = projectionMatrix*mv; }`;
    const flame = new THREE.Points(g, keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: vs.replace('SIZE', '1.0'),
      fragmentShader: `uniform float time; uniform vec3 color; varying float vPh; varying float vFog;
        void main(){ vec2 p = gl_PointCoord*2.0-1.0; p.y = -p.y; float t = time*7.0+vPh*10.0;
          p.x += sin(p.y*4.0+t)*0.07*(p.y+1.0) + sin(t*1.7)*0.03;
          float w = mix(0.5,0.04,clamp((p.y+0.55)/1.45,0.0,1.0)); float d = abs(p.x)/w;
          float body = smoothstep(1.0,0.35,d)*smoothstep(-0.8,-0.45,p.y)*smoothstep(0.95,0.15,p.y);
          float core = smoothstep(0.7,0.0,d)*smoothstep(-0.72,-0.4,p.y)*smoothstep(0.35,-0.25,p.y);
          vec3 c = color*body*1.25 + vec3(1.0,0.96,0.85)*core;
          if(body<0.01) discard; gl_FragColor = vec4(c*vFog, 1.0); }` })));
    const glow = new THREE.Points(g, keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: vs.replace('SIZE', '3.2'),
      fragmentShader: `uniform vec3 color; varying float vFog; void main(){ float d = length(gl_PointCoord*2.0-1.0); float a = pow(max(0.0,1.0-d),2.2)*0.32; gl_FragColor = vec4(color*a*vFog,1.0); }` })));
    flame.frustumCulled = glow.frustumCulled = false;
    return { flame, glow, uni };
  },

  exitSide() {
    const [i, j] = this.exitTile; let side = DIRS.find(([dx, dz]) => this.isWall(i + dx, j + dz)) || [0, 1];
    const d = this.spawnDist, W = this.W; // prefer the wall facing away from where the path arrives
    const from = DIRS.find(([dx, dz]) => !this.isWall(i + dx, j + dz) && d[(j + dz) * W + i + dx] === d[j * W + i] - 1);
    if (from && this.isWall(i - from[0], j - from[1])) side = [-from[0], -from[1]];
    // where a hidden security camera looks at the gate or stairs from
    const ci = i * T - side[0] * (T / 2 - 0.45), cj = j * T - side[1] * (T / 2 - 0.45), ox = side[1] * 1.3, oz = side[0] * 1.3;
    this.exitView = { pos: new V3(ci + ox, this.cfg.theme.sky ? 4.4 : WALL_H - 0.5, cj + oz), look: new V3(i * T + side[0] * 1.2, 1.4, j * T + side[1] * 1.2) };
    return side;
  },
  buildExit(G, th, keep) {
    const [i, j] = this.exitTile, side = this.exitSide();
    const grp = new THREE.Group(); grp.position.set(i * T + side[0] * (T / 2 - 0.05), 0, j * T + side[1] * (T / 2 - 0.05)); grp.rotation.y = Math.atan2(-side[0], -side[1]);
    const stone = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], -0.15), roughness: 0.7 }));
    const gold = keep(new THREE.MeshStandardMaterial({ color: '#e8c25a', roughness: 0.3, metalness: 0.8 }));
    for (const x of [-1.35, 1.35]) { const p = new THREE.Mesh(keep(new THREE.BoxGeometry(0.5, 3.6, 0.5)), stone); p.position.set(x, 1.8, 0.25); grp.add(p); const cap = new THREE.Mesh(keep(new THREE.BoxGeometry(0.62, 0.16, 0.62)), gold); cap.position.set(x, 3.6, 0.25); grp.add(cap); }
    const top = new THREE.Mesh(keep(new THREE.BoxGeometry(3.4, 0.5, 0.56)), stone); top.position.set(0, 3.9, 0.25); grp.add(top);
    const gem = new THREE.Mesh(keep(new THREE.OctahedronGeometry(0.22)), keep(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#7ff', emissiveIntensity: 1.5 }))); gem.position.set(0, 3.9, 0.56); grp.add(gem);
    const uni = { time: { value: 0 }, open: { value: 0 } };
    const portal = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.3, 3.5)), keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float time; uniform float open; varying vec2 vUv;
        void main(){ vec2 p = (vUv-0.5)*vec2(1.0,1.5); float r = length(p); float a = atan(p.y,p.x);
          float sw = sin(a*5.0 + r*14.0 - time*3.0)*0.5+0.5; float edge = smoothstep(0.62,0.4,r);
          vec3 shut = mix(vec3(0.25,0.12,0.45), vec3(0.55,0.35,0.85), sw*0.6); shut += step(0.92, fract(vUv.x*6.0))*vec3(0.5,0.4,0.8)*0.6;
          vec3 opn = mix(vec3(1.0,0.75,0.3), vec3(1.0,1.0,0.85), sw); opn += vec3(1.0)*smoothstep(0.25,0.0,r);
          vec3 c = mix(shut, opn, open); float al = edge*mix(0.75,0.95,open);
          gl_FragColor = vec4(c, al); }` })));
    portal.position.set(0, 1.75, 0.3); grp.add(portal);
    const light = new THREE.PointLight('#b58cff', 1.2, 12, 1.5); light.position.set(0, 2, 1.4); grp.add(light);
    // a big friendly padlock for story mode, where the gate needs the stage's key
    const lock = new THREE.Group(); lock.position.set(0, 1.7, 0.46); lock.visible = false; grp.add(lock);
    const lb = new THREE.Mesh(keep(new THREE.BoxGeometry(0.62, 0.52, 0.16)), gold); lock.add(lb);
    const sh = new THREE.Mesh(keep(new THREE.TorusGeometry(0.2, 0.055, 8, 20, Math.PI)), gold); sh.position.y = 0.26; lock.add(sh);
    const kh = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12)), keep(new THREE.MeshBasicMaterial({ color: '#2a1406' }))); kh.rotation.x = Math.PI / 2; kh.position.set(0, 0.04, 0.085); lock.add(kh);
    const kt = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.14, 0.05)), kh.material); kt.position.set(0, -0.06, 0.085); lock.add(kt);
    G.add(grp);
    this.exit = { grp, uni, light, pos: new V3(i * T + side[0] * 1.4, 0, j * T + side[1] * 1.4), gem, lock };
  },

  // stair frame: local z runs from the exit tile up through the wall behind it, x across the flight
  stairLocal(z, x) { const [i, j] = this.exitTile, s = this.stairSide; return new V3(i * T + s[0] * z + s[1] * x, 0, j * T + s[1] * z - s[0] * x); },
  toStair(p) { const [i, j] = this.exitTile, s = this.stairSide, dx = p.x - i * T, dz = p.z - j * T; return { z: dx * s[0] + dz * s[1], x: dx * s[1] - dz * s[0] }; },
  stairRect() { const a = this.stairLocal(-1.45, -1.3), b = this.stairLocal(7.15, 1.3); return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; },
  // inside the open stairwell (the camera may rise above the ceiling there)
  inShaft(p, pad) { if (!this.stairCut) return false; const l = this.toStair(p), m = pad || 0; return l.z > -1.45 + m && l.z < 7.15 - m && Math.abs(l.x) < 1.3 - m; },
  // a wall for the camera: the stairwell's channel is open even though the grid still calls that tile a wall
  solidAt(x, z) { if (!this.wallAt(x, z)) return false; if (!this.stairCut) return true; const [i, j] = this.tileOf(x, z); if (i !== this.stairCut[0] || j !== this.stairCut[1]) return true; const l = this.toStair({ x, z }); return !(Math.abs(l.x) < 1.25 && l.z < 7.1); },

  // stairs to the next floor: a real flight you can walk up yourself. It climbs out of the exit tile, through the
  // wall behind it and up an open, lamp-lit stairwell past the ceiling toward a warm doorway, sealed by a
  // shimmering curtain until every creature on this floor is cleared
  buildStairs(G, th, keep, wallMat) {
    const [i, j] = this.exitTile, side = this.stairSide || this.exitSide(), n = 21, run = 0.36, rise = 0.32, z0 = -1.2, wide = 2.3, zEnd = 7.15, top = n * rise, CH = 1.3;
    const sky = !!th.sky, roofY = WALL_H + 4.4, hiY = sky ? top + 3.4 : roofY;
    const grp = new THREE.Group(); grp.position.set(i * T, 0, j * T); grp.rotation.y = Math.atan2(side[0], side[1]);
    const stone = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], -0.05), roughness: 0.8 }));
    const stone2 = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], -0.25), roughness: 0.85 }));
    const gold = keep(new THREE.MeshStandardMaterial({ color: '#e8c25a', roughness: 0.3, metalness: 0.8 }));
    const ub = keep(new THREE.BoxGeometry(1, 1, 1)), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion();
    const S1 = new THREE.InstancedMesh(ub, stone, Math.ceil(n / 2)), S2 = new THREE.InstancedMesh(ub, stone2, Math.floor(n / 2)), NO = new THREE.InstancedMesh(ub, gold, n);
    let a1 = 0, a2 = 0;
    for (let k = 0; k < n; k++) {
      const za = z0 + k * run, zb = k === n - 1 ? zEnd : za + run, h = (k + 1) * rise;
      m4.compose(new V3(0, h / 2, (za + zb) / 2), q0, new V3(wide, h, zb - za)); if (k % 2) S2.setMatrixAt(a2++, m4); else S1.setMatrixAt(a1++, m4);
      m4.compose(new V3(0, h - 0.012, za + 0.03), q0, new V3(wide + 0.02, 0.045, 0.06)); NO.setMatrixAt(k, m4);
    }
    grp.add(S1, S2, NO);
    // the stairwell's walls, textured like the maze so it reads as a passage cut through the wall
    const scaleUV = (g, w, h, d) => { const uv = g.attributes.uv, f = [[d / T, h / WALL_H], [d / T, h / WALL_H], [w / T, d / T], [w / T, d / T], [w / T, h / WALL_H], [w / T, h / WALL_H]]; for (let k = 0; k < uv.count; k++) { const [su, sv] = f[Math.floor(k / 4)]; uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv); } };
    const wbox = (x0, x1, y0, y1, za, zb, mat) => { const w = x1 - x0, h = y1 - y0, d = zb - za, g = keep(new THREE.BoxGeometry(w, h, d)); scaleUV(g, w, h, d); const m = new THREE.Mesh(g, mat || wallMat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (za + zb) / 2); grp.add(m); return m; };
    wbox(-T / 2, -CH, 0, hiY, T / 2, T * 1.5); wbox(CH, T / 2, 0, hiY, T / 2, T * 1.5); wbox(-CH, CH, 0, hiY, zEnd, T * 1.5);
    if (!sky) { // above the ceiling: the shaft over the exit tile and a roof
      wbox(-CH - 0.3, -CH, WALL_H - 0.02, roofY, -1.75, T / 2); wbox(CH, CH + 0.3, WALL_H - 0.02, roofY, -1.75, T / 2); wbox(-CH, CH, WALL_H - 0.02, roofY, -1.75, -1.45);
      wbox(-CH - 0.3, CH + 0.3, roofY, roofY + 0.3, -1.75, T * 1.5, stone2);
      // a stone lip around the opening in the ceiling
      const lip = (x0, x1, za, zb) => wbox(x0, x1, WALL_H - 0.22, WALL_H, za, zb, stone2);
      lip(-CH - 0.18, -CH, -1.6, T / 2); lip(CH, CH + 0.18, -1.6, T / 2); lip(-CH - 0.18, CH + 0.18, -1.63, -1.45);
    } else { // in the open air: the flight rises between two tall pillars toward an archway
      const cap = (x) => wbox(x - 0.75, x + 0.75, hiY, hiY + 0.35, T / 2 - 0.1, T * 1.5 + 0.1, stone2); cap(-1.9); cap(1.9);
      wbox(-CH, CH, top + 3.0, hiY, T / 2, T / 2 + 0.5);
    }
    // handrails all the way up, and small lanterns along the stairwell walls
    for (const x of [-1, 1]) {
      const rx = x * (wide / 2 + 0.06);
      for (let k = 0; k < n; k += 3) { const p = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8)), gold); p.position.set(rx, (k + 1) * rise + 0.47, z0 + k * run + run / 2); grp.add(p); }
      const a = new V3(rx, rise + 0.95, z0 + run / 2), b = new V3(rx, top + 0.95, z0 + (n - 1) * run + run / 2), L = a.distanceTo(b);
      const rail = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.045, 0.045, L, 8)), gold); rail.position.copy(a).add(b).multiplyScalar(0.5);
      rail.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); grp.add(rail);
    }
    const lampM = keep(new THREE.MeshBasicMaterial({ color: '#ffe2a0', toneMapped: false })), lampG = keep(new THREE.BoxGeometry(0.1, 0.32, 0.22));
    const glowT = keep((() => { const a = canv(64, 64), c = a.getContext('2d'), rg = c.createRadialGradient(32, 32, 1, 32, 32, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = rg; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(a); })());
    const halo = keep(new THREE.MeshBasicMaterial({ map: glowT, color: '#ffc870', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })), haloG = keep(new THREE.PlaneGeometry(1.1, 1.1));
    for (const z of [1.2, 4.0, 6.2]) for (const x of [-1, 1]) { const y = (z < z0 ? 0 : Math.min(n, (z - z0) / run) * rise) + 2.1, l = new THREE.Mesh(lampG, lampM); l.position.set(x * (CH - 0.05), y, z); grp.add(l); const hm = new THREE.Mesh(haloG, halo); hm.position.set(x * (CH - 0.07), y, z); hm.rotation.y = -x * Math.PI / 2; grp.add(hm); }
    const uni = { time: { value: 0 }, open: { value: 0 } };
    const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
    // the doorway at the top: light from the next floor
    const door = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.1, 2.7)), keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, vertexShader: vs,
      fragmentShader: `uniform float time; uniform float open; varying vec2 vUv;
        void main(){ vec2 p = vUv-0.5; float arch = step(length(vec2(p.x*1.0, max(0.0,p.y-0.18)*1.4)), 0.46)*step(-0.5,p.y);
          float sw = 0.8 + 0.2*sin(time*2.0+p.y*8.0);
          vec3 c = mix(vec3(0.45,0.3,0.85), vec3(1.0,0.9,0.66), open) * sw + vec3(1.0)*smoothstep(0.35,0.0,length(p))*open*0.6;
          gl_FragColor = vec4(c*mix(0.8,1.7,open), arch); }` })));
    door.position.set(0, top + 1.35, zEnd - 0.02); door.rotation.y = Math.PI; grp.add(door);
    const doorGlow = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.6, 3.6)), keep(new THREE.MeshBasicMaterial({ map: glowT, color: '#ffd890', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
    doorGlow.position.set(0, top + 1.35, zEnd - 0.12); doorGlow.rotation.y = Math.PI; grp.add(doorGlow);
    // the curtain at the foot of the stairs
    const curtain = new THREE.Mesh(keep(new THREE.PlaneGeometry(wide + 0.5, 2.7)), keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: vs,
      fragmentShader: `uniform float time; uniform float open; varying vec2 vUv;
        void main(){ float hex = abs(sin(vUv.x*26.0+sin(vUv.y*9.0+time)*1.2)*sin(vUv.y*30.0-time*2.0));
          float edge = smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.92,vUv.x)*smoothstep(1.0,0.7,vUv.y);
          float a = (0.18 + 0.5*pow(hex,6.0))*edge*(1.0-open); if(a<0.003) discard;
          gl_FragColor = vec4(mix(vec3(0.55,0.35,0.95), vec3(0.9,0.75,1.0), hex), a); }` })));
    curtain.position.set(0, 1.35, z0 - 0.12); grp.add(curtain);
    const gem = new THREE.Mesh(keep(new THREE.OctahedronGeometry(0.22)), keep(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#c9a6ff', emissiveIntensity: 1.5 }))); gem.position.set(0, 3.0, z0 - 0.3); grp.add(gem);
    const light = new THREE.PointLight('#b58cff', 1.2, 13, 1.5); light.position.set(0, sky ? top : WALL_H + 0.3, 2.6); grp.add(light);
    G.add(grp);
    // colliders: the closed curtain, the rails, and the stairwell walls (the hero walks through the grid's wall tile)
    const box = (x0, x1, za, zb) => { const a = this.stairLocal(za, x0), b = this.stairLocal(zb, x1), c = { box: true, solid: true, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hw: Math.abs(a.x - b.x) / 2, hd: Math.abs(a.z - b.z) / 2 }; this.colliders.push(c); return c; };
    const block = box(-wide / 2 - 0.1, wide / 2 + 0.1, z0 - 0.15, T / 2);
    box(-wide / 2 - 0.2, -wide / 2 - 0.06, z0 + 0.8, T / 2); box(wide / 2 + 0.06, wide / 2 + 0.2, z0 + 0.8, T / 2);
    box(-T / 2, -CH, T / 2, T * 1.5); box(CH, T / 2, T / 2, T * 1.5); box(-CH, CH, zEnd, T * 1.5);
    // a glowing sign so the stairs read clearly from down the corridor
    const sc = canv(512, 128), c2 = sc.getContext('2d'); c2.fillStyle = 'rgba(20,12,6,0.82)'; rrect(c2, 4, 4, 504, 120, 26); c2.fill();
    c2.strokeStyle = '#ffd36b'; c2.lineWidth = 6; rrect(c2, 4, 4, 504, 120, 26); c2.stroke();
    c2.font = '800 58px Vazirmatn, sans-serif'; c2.fillStyle = '#ffe9a8'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.direction = 'rtl';
    c2.fillText('▲ پله به طبقهٔ ' + fa(this.floor + 2), 256, 68);
    const st = keep(new THREE.CanvasTexture(sc)); st.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.3, 0.575)), keep(new THREE.MeshBasicMaterial({ map: st, transparent: true, toneMapped: false, side: THREE.DoubleSide })));
    sign.position.set(0, sky ? 4.2 : Math.min(4.35, WALL_H - 0.75), z0 - 0.25); sign.rotation.y = Math.PI; grp.add(sign);
    const climb = z => z < z0 ? 0 : Math.min(n, (z - z0) / run) * rise;            // a smooth ramp, for cameras and the auto climb
    const tread = z => z < z0 ? 0 : Math.min(n, Math.floor((z - z0) / run) + 1) * rise; // the step under your feet
    this.exit = { grp, uni, light, gem, stairs: true, side, curtain, sign, block, door, z0, zEnd, top, run, rise, n, roofY: sky ? 1e9 : roofY,
      pos: this.stairLocal(z0 - 0.6, 0), climb, tread, local: (z, x) => this.stairLocal(z, x || 0), toLocal: p => this.toStair(p),
      ground: p => { const l = this.toStair(p); return l.z < z0 - 0.05 || l.z > zEnd || Math.abs(l.x) > wide / 2 + 0.14 ? null : { y: tread(l.z + 0.12), l }; } };
  },

  // upper floors: floor mesh with the stairwell cut out
  holedFloor(W, h) {
    const S = W * T, x0 = -T / 2, z0 = -T / 2, P = (x, z) => new THREE.Vector2(x, -z);
    const sh = new THREE.Shape([P(x0, z0), P(x0, z0 + S), P(x0 + S, z0 + S), P(x0 + S, z0)]);
    sh.holes.push(new THREE.Path([P(h.x0, h.z0), P(h.x1, h.z0), P(h.x1, h.z1), P(h.x0, h.z1)]));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) - x0) / S, 1 - (p.getZ(k) - z0) / S);
    g.computeVertexNormals(); return g;
  },
  // the stairwell you climbed out of, with railings and warm light from the floor below
  buildArrival(G, th, keep) {
    const h = this.hole, n = 8, run = (h.z1 - h.z0) / n, rise = 0.36, deep = 4.2, cx = (h.x0 + h.x1) / 2, w = h.x1 - h.x0;
    const stone = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], -0.1), roughness: 0.85 })), stone2 = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], 0.12), roughness: 0.85 })), dark = keep(new THREE.MeshStandardMaterial({ color: shadeHex(th.wall[0], -0.55), roughness: 1, side: THREE.DoubleSide }));
    const gold = keep(new THREE.MeshStandardMaterial({ color: '#e8c25a', roughness: 0.3, metalness: 0.8 }));
    for (let k = 0; k < n; k++) {
      const zb = h.z1 - k * run, za = zb - run, y = -(k + 1) * rise, hh = deep - (k + 1) * rise;
      const st = new THREE.Mesh(keep(new THREE.BoxGeometry(w, hh, run)), k % 2 ? stone : stone2); st.position.set(cx, y - hh / 2, (za + zb) / 2); G.add(st);
      const nose = new THREE.Mesh(keep(new THREE.BoxGeometry(w, 0.04, 0.05)), gold); nose.position.set(cx, y - 0.01, zb - 0.025); G.add(nose);
    }
    const wall = (W, H, x, y, z, ry) => { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(W, H)), dark); m.position.set(x, y, z); m.rotation.y = ry; G.add(m); };
    wall(h.z1 - h.z0, deep, h.x0, -deep / 2, (h.z0 + h.z1) / 2, Math.PI / 2); wall(h.z1 - h.z0, deep, h.x1, -deep / 2, (h.z0 + h.z1) / 2, -Math.PI / 2);
    wall(w, deep, cx, -deep / 2, h.z0, 0);
    wall(w, rise, cx, -rise / 2, h.z1, Math.PI); // the riser under the floor's edge
    // warm light rising from the floor below, painted on the far wall of the stairwell
    const gc = canv(64, 64), g2 = gc.getContext('2d'), rg = g2.createRadialGradient(32, 40, 2, 32, 40, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 64, 64);
    const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(w * 1.2, 2.6)), keep(new THREE.MeshBasicMaterial({ map: keep(new THREE.CanvasTexture(gc)), color: th.torch, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    glow.position.set(cx, -2.3, h.z0 + 0.02); G.add(glow);
    for (const x of [h.x0 - 0.1, h.x1 + 0.1]) {
      for (const z of [h.z0 + 0.15, (h.z0 + h.z1) / 2, h.z1]) { const p = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.05, 1.0, 8)), gold); p.position.set(x, 0.5, z); G.add(p); }
      const r = new THREE.Mesh(keep(new THREE.BoxGeometry(0.07, 0.07, h.z1 - h.z0 - 0.1)), gold); r.position.set(x, 1.0, (h.z0 + h.z1) / 2 + 0.05); G.add(r);
    }
    const box = { box: true, x: cx, z: (h.z0 + h.z1) / 2, hw: w / 2 + 0.16, hd: (h.z1 - h.z0) / 2 }; this.colliders.push(box);
    this.arrival = { from: new V3(cx, -1.45, h.z1 - 3.5 * run), y: z => z >= h.z1 ? 0 : -clamp((h.z1 - z) / run, 0, n) * rise, box, h,
      tread: z => z >= h.z1 ? 0 : -Math.min(n, Math.floor((h.z1 - z) / run) + 1) * rise };
  },

  // teleport pads, only on upper floors: step on one and you pop out at its twin across the maze
  buildPads(G, rng, keep, pairs) {
    const W = this.W, d = this.spawnDist, [ei, ej] = this.exitTile, tiles = []; let maxD = 1;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const v = d[j * W + i]; if (v < 3 || (i === ei && j === ej) || (i <= 3 && j <= 4)) continue;
      if (this.colliders.some(c => Math.hypot(c.x - i * T, c.z - j * T) < (c.r || Math.max(c.hw, c.hd)) + 1.1)) continue;
      tiles.push([i, j, v]); maxD = Math.max(maxD, v);
    }
    const cols = ['#8fa8ff', '#ff9ad8', '#8fffc0'], used = [];
    const ring = keep(new THREE.RingGeometry(0.72, 0.92, 40)), disc = keep(new THREE.CircleGeometry(0.72, 40)); ring.rotateX(-Math.PI / 2); disc.rotateX(-Math.PI / 2);
    for (let k = 0; k < pairs; k++) {
      const free = tiles.filter(t => !used.some(u => Math.abs(u[0] - t[0]) + Math.abs(u[1] - t[1]) < 3));
      const mid = free.filter(t => t[2] > maxD * 0.2 && t[2] < maxD * 0.5), A = free.length ? R.pick(rng, mid.length ? mid : free) : null;
      if (!A) break;
      const far = free.filter(t => t !== A && Math.abs(t[0] - A[0]) + Math.abs(t[1] - A[1]) >= W / 2 && t[2] > maxD * 0.6);
      const B = far.length ? R.pick(rng, far) : null; if (!B) break; used.push(A, B);
      const col = new THREE.Color(cols[k % cols.length]), uni = { time: this.padUni.time, col: { value: col } };
      const mat = keep(new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform float time; uniform vec3 col; varying vec2 vP;
          void main(){ float r = length(vP)/0.72, a = atan(vP.y,vP.x); float sw = 0.5+0.5*sin(a*3.0 - r*9.0 + time*4.0);
            float v = (0.25 + 0.75*sw*smoothstep(1.0,0.2,r)) * smoothstep(1.0,0.85,r) + smoothstep(0.35,0.0,r)*0.8; gl_FragColor = vec4(col*v*0.9, 1.0); }` }));
      const rm = keep(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, toneMapped: false }));
      const ends = [A, B].map(([i, j]) => { const p = new V3(i * T, 0, j * T), g = new THREE.Group(); g.position.copy(p);
        const a = new THREE.Mesh(disc, mat); a.position.y = 0.025; const b = new THREE.Mesh(ring, rm); b.position.y = 0.03; g.add(a, b); G.add(g); return p; });
      this.pads.push({ a: ends[0], b: ends[1], col: cols[k % cols.length] });
    }
  },

  buildTable(G, keep) {
    const wood = keep(new THREE.MeshStandardMaterial({ color: '#6b4428', roughness: 0.75 })), dark = keep(new THREE.MeshStandardMaterial({ color: '#4a2d18', roughness: 0.8 }));
    const tbl = new THREE.Group(); tbl.position.set(2 * T, 0, 3.65);
    const top = new THREE.Mesh(keep(new THREE.BoxGeometry(1.5, 0.07, 0.8)), wood); top.position.y = 0.78; tbl.add(top);
    for (const [x, z] of [[-0.68, -0.33], [0.68, -0.33], [-0.68, 0.33], [0.68, 0.33]]) { const l = new THREE.Mesh(keep(new THREE.BoxGeometry(0.07, 0.76, 0.07)), dark); l.position.set(x, 0.38, z); tbl.add(l); }
    const rail = new THREE.Mesh(keep(new THREE.BoxGeometry(1.4, 0.08, 0.04)), dark); rail.position.set(0, 0.7, 0.36); tbl.add(rail);
    const candle = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 10)), keep(new THREE.MeshStandardMaterial({ color: '#f4ecd6', roughness: 0.6 }))); candle.position.set(-0.55, 0.895, -0.15); tbl.add(candle);
    const ink = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.045, 0.055, 0.08, 12)), keep(new THREE.MeshStandardMaterial({ color: '#1d2440', roughness: 0.2, metalness: 0.3 }))); ink.position.set(0.5, 0.855, -0.12); tbl.add(ink);
    const quill = new THREE.Mesh(keep(new THREE.ConeGeometry(0.025, 0.4, 6)), keep(new THREE.MeshStandardMaterial({ color: '#f5f2ea' }))); quill.position.set(0.53, 0.98, -0.1); quill.rotation.set(0.3, 0, -0.35); tbl.add(quill);
    G.add(tbl);
    this.table = tbl; this.colliders.push({ box: true, x: tbl.position.x, z: tbl.position.z, hw: 0.78, hd: 0.43 });
    this.tableFlames = this.makeFlames([{ p: new V3(tbl.position.x - 0.55, 1.03, tbl.position.z - 0.15), size: 0.22, ph: 1 }], '#ffb45a', keep); G.add(this.tableFlames.flame, this.tableFlames.glow);
    // the paper
    const a = canv(256, 352), c = a.getContext('2d'); c.fillStyle = '#efe0b9'; c.fillRect(0, 0, 256, 352);
    const g2 = c.createRadialGradient(128, 176, 60, 128, 176, 230); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(110,70,20,0.45)'); c.fillStyle = g2; c.fillRect(0, 0, 256, 352);
    c.strokeStyle = '#4a3520'; c.lineWidth = 2.2; c.globalAlpha = 0.75;
    for (let y = 46; y < 330; y += 20) { c.beginPath(); let x = 228; c.moveTo(x, y); while (x > 30) { x -= 6 + Math.random() * 14; c.lineTo(x, y + Math.sin(x) * 1.6); if (Math.random() < 0.12) { x -= 8; c.moveTo(x, y); } } c.stroke(); }
    c.globalAlpha = 1; c.font = 'bold 26px Vazirmatn, sans-serif'; c.fillStyle = '#3a2412'; c.textAlign = 'center'; c.fillText('راهنما', 128, 32);
    const ptex = keep(new THREE.CanvasTexture(a)); ptex.encoding = THREE.sRGBEncoding;
    const pg = keep(new THREE.PlaneGeometry(0.22, 0.3, 4, 4));
    const paper = new THREE.Mesh(pg, keep(new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.9 })));
    const back = new THREE.Mesh(pg, keep(new THREE.MeshStandardMaterial({ color: '#e6d3a6', roughness: 0.95 }))); back.rotation.y = Math.PI; back.position.z = -0.001; paper.add(back);
    this.paperHome = new V3(tbl.position.x + 0.05, 0.818, tbl.position.z + 0.24);
    this.paperHomeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.15));
    paper.position.copy(this.paperHome); paper.quaternion.copy(this.paperHomeQ);
    G.add(paper); this.paper = paper;
    this.readSpot = new V3(tbl.position.x, 0, tbl.position.z + 0.8); this.readYaw = Math.PI;
  },

  buildCrate(G, gunMesh) {
    const keep = o => { this.disposables.push(o); return o; };
    const t = makeTex(PATTERNS.planks, { wall: ['#8a6038', '#7a5230', '#94683e'], mortar: '#3a2412' }, 77, 128); keep(t.map); keep(t.bump);
    const crate = new THREE.Mesh(keep(new THREE.BoxGeometry(0.8, 0.6, 0.6)), keep(new THREE.MeshStandardMaterial({ map: t.map, roughness: 0.85 })));
    crate.position.set(2 * T + 1.2, 0.3, 9.4); crate.rotation.y = 0.25; this.group.add(crate);
    this.colliders.push({ x: crate.position.x, z: crate.position.z, r: 0.36 });
    const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.7, 0.85, 40)), keep(new THREE.MeshBasicMaterial({ color: '#7ff3ff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
    ring.rotation.x = -Math.PI / 2; ring.position.set(crate.position.x, 0.02, crate.position.z); this.group.add(ring);
    gunMesh.position.set(crate.position.x - 0.03, 0.66, crate.position.z - 0.12); gunMesh.rotation.set(0, 0.25 + Math.PI / 2, Math.PI / 2); this.group.add(gunMesh);
    this.crate = { crate, ring, gun: gunMesh, spot: new V3(crate.position.x - 0.03, 0, crate.position.z - 0.74) };
  },

  buildBeams(G, keep) {
    const m = keep(new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.9 })), W = this.W, list = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!this.isWall(i, j) && (i + j) % 2 === 0) list.push([i, j, !this.isWall(i + 1, j) || !this.isWall(i - 1, j)]);
    const g = keep(new THREE.BoxGeometry(T, 0.3, 0.32)), im = new THREE.InstancedMesh(g, m, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach(([i, j, alongX], k) => { q.setFromAxisAngle(new V3(0, 1, 0), alongX ? Math.PI / 2 : 0); m4.compose(new V3(i * T, WALL_H - 0.16, j * T), q, new V3(1, 1, 1)); im.setMatrixAt(k, m4); });
    G.add(im);
  },

  buildProps(G, th, rng, keep) {
    const W = this.W, spots = [];
    for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
      if (this.isWall(i, j) || (i <= 3 && j <= 4) || (i === this.exitTile[0] && j === this.exitTile[1])) continue;
      const open = DIRS.filter(([a, b]) => !this.isWall(i + a, j + b));
      if (open.length === 1 && rng() < 0.75) { const [a, b] = open[0]; spots.push([i * T - a * 1.5 + R.range(rng, -1, 1) * (b ? 1.3 : 0), j * T - b * 1.5 + R.range(rng, -1, 1) * (a ? 1.3 : 0)]); }
      else if (open.length === 4 && rng() < 0.3) { const cx = R.pick(rng, [-1, 1]), cz = R.pick(rng, [-1, 1]); spots.push([i * T + cx * 1.8, j * T + cz * 1.8]); }
    }
    R.shuffle(rng, spots); const mats = {};
    const M = (c, o) => mats[c + (o ? JSON.stringify(o) : '')] || (mats[c + (o ? JSON.stringify(o) : '')] = keep(new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.7 }, o || {}))));
    const geo = {}; const Gm = (k, f) => geo[k] || (geo[k] = keep(f()));
    const mk = (g, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (sx) o.scale.set(sx, sy || sx, sz || sx); return o; };
    const B = {
      barrel: g => { g.add(mk(Gm('bar', () => new THREE.CylinderGeometry(0.42, 0.42, 1.05, 14)), M('#7a5030'), 0, 0.52, 0)); for (const y of [0.18, 0.86]) { const h = mk(Gm('hoop', () => new THREE.TorusGeometry(0.425, 0.03, 6, 20)), M('#3c3a38', { metalness: 0.6 }), 0, y, 0); h.rotation.x = Math.PI / 2; g.add(h); } return 0.45; },
      crate: g => { const s = R.range(rng, 0.7, 1.0); g.add(mk(Gm('crate', () => new THREE.BoxGeometry(1, 1, 1)), M('#8a6038'), 0, s / 2, 0, s)); g.rotation.y = rng() * 3; if (rng() < 0.5) g.add(mk(Gm('crate', () => new THREE.BoxGeometry(1, 1, 1)), M('#7a5230'), 0.1, s + 0.3, 0, 0.6)); return 0.55; },
      pot: g => { const c = R.pick(rng, ['#b8643c', '#a8784a', '#8a5a3c', '#c9a45a']); g.add(mk(Gm('pot', () => new THREE.SphereGeometry(0.4, 14, 10)), M(c), 0, 0.42, 0, 1, 1.15, 1)); g.add(mk(Gm('neck', () => new THREE.CylinderGeometry(0.18, 0.24, 0.25, 12)), M(c), 0, 0.92, 0)); return 0.42; },
      rock: g => { g.add(mk(Gm('rock', () => new THREE.DodecahedronGeometry(0.6, 0)), M(shadeHex(th.wall[1], -0.1), { flatShading: true }), 0, 0.35, 0, 1, 0.7, 1.1)); g.rotation.y = rng() * 3; return 0.55; },
      ember: g => { B.rock(g); g.add(mk(Gm('emb', () => new THREE.IcosahedronGeometry(0.22, 0)), M('#ff7a3a', { emissive: '#ff5a1a', emissiveIntensity: 1.2 }), 0.3, 0.35, 0.2)); return 0.55; },
      crystal: g => { const c = th.id === 'ice' ? '#bff4ff' : '#e9a6ff'; for (let k = 0; k < 4; k++) { const o = mk(Gm('cry', () => new THREE.OctahedronGeometry(0.35, 0)), M(c, { emissive: c, emissiveIntensity: 0.35, roughness: 0.2, transparent: true, opacity: 0.88 }), R.range(rng, -0.3, 0.3), 0.4, R.range(rng, -0.3, 0.3), 0.6, R.range(rng, 1.4, 2.6), 0.6); o.rotation.set(R.range(rng, -0.4, 0.4), rng() * 3, R.range(rng, -0.4, 0.4)); g.add(o); } return 0.4; },
      snow: g => { g.add(mk(Gm('snow', () => new THREE.SphereGeometry(0.7, 14, 8, 0, 6.3, 0, 1.6)), M('#eef8ff'), 0, 0, 0, 1, 0.5, 1)); return 0.6; },
      plant: g => { const c = R.pick(rng, ['#3f8a3a', '#4f9a45', '#2f7a40']); for (let k = 0; k < 6; k++) { const o = mk(Gm('leaf', () => new THREE.ConeGeometry(0.12, 1.1, 5)), M(c), 0, 0.5, 0); o.rotation.set(Math.cos(k) * 0.6, 0, Math.sin(k * 1.7) * 0.6); g.add(o); } return 0.35; },
      shroom: g => { const c = R.pick(rng, ['#7affc8', '#ff9ad5', '#9ab8ff']); for (let k = 0; k < 3; k++) { const s = R.range(rng, 0.5, 1.2), x = R.range(rng, -0.4, 0.4), z = R.range(rng, -0.4, 0.4); g.add(mk(Gm('stem', () => new THREE.CylinderGeometry(0.07, 0.1, 0.6, 8)), M('#e8e2d0'), x, 0.3 * s, z, s)); g.add(mk(Gm('cap', () => new THREE.SphereGeometry(0.3, 14, 8, 0, 6.3, 0, 1.4)), M(c, { emissive: c, emissiveIntensity: 0.6 }), x, 0.6 * s, z, s)); } return 0.4; },
      coral: g => { const c = R.pick(rng, ['#ff7aa8', '#ffa45a', '#c88aff', '#ff6a6a']); for (let k = 0; k < 5; k++) { const o = mk(Gm('cor', () => new THREE.CylinderGeometry(0.05, 0.09, 0.9, 6)), M(c), R.range(rng, -0.25, 0.25), 0.4, R.range(rng, -0.25, 0.25)); o.rotation.set(R.range(rng, -0.6, 0.6), 0, R.range(rng, -0.6, 0.6)); g.add(o); g.add(mk(Gm('cort', () => new THREE.SphereGeometry(0.09, 8, 6)), M(c), o.position.x + Math.sin(o.rotation.z) * -0.45, 0.82, o.position.z + Math.sin(o.rotation.x) * 0.45)); } return 0.35; },
      shell: g => { g.add(mk(Gm('shell', () => new THREE.SphereGeometry(0.35, 12, 8, 0, 6.3, 0, 1.5)), M('#ffd9c2'), 0, 0, 0, 1, 0.5, 1.3)); g.rotation.y = rng() * 3; return 0.4; },
      pipe: g => { const o = mk(Gm('pipe', () => new THREE.CylinderGeometry(0.16, 0.16, WALL_H, 10)), M('#6f7a82', { metalness: 0.7, roughness: 0.35 }), 0, WALL_H / 2, 0); g.add(o); g.add(mk(Gm('valve', () => new THREE.TorusGeometry(0.2, 0.04, 6, 16)), M('#d0463a'), 0.2, 1.3, 0)); g.children[1].rotation.y = Math.PI / 2; return 0.25; },
      books: g => { for (let k = 0; k < 6; k++) { const o = mk(Gm('book', () => new THREE.BoxGeometry(0.5, 0.1, 0.36)), M(R.pick(rng, th.wall)), 0, 0.05 + k * 0.1, 0); o.rotation.y = R.range(rng, -0.4, 0.4); g.add(o); } return 0.35; },
      pumpkin: g => { g.add(mk(Gm('pump', () => new THREE.SphereGeometry(0.42, 16, 10)), M('#e8782a'), 0, 0.36, 0, 1, 0.8, 1)); g.add(mk(Gm('pst', () => new THREE.CylinderGeometry(0.04, 0.05, 0.16, 6)), M('#4a6a2a'), 0, 0.74, 0)); return 0.42; },
      leafpile: g => { for (let k = 0; k < 6; k++) g.add(mk(Gm('lp', () => new THREE.SphereGeometry(0.3, 8, 6)), M(R.pick(rng, th.leaves || th.wall)), R.range(rng, -0.4, 0.4), 0.08, R.range(rng, -0.4, 0.4), 1, 0.35, 1)); return 0; },
      flower: g => { for (let k = 0; k < 5; k++) { const x = R.range(rng, -0.4, 0.4), z = R.range(rng, -0.4, 0.4), h = R.range(rng, 0.3, 0.6); g.add(mk(Gm('fst', () => new THREE.CylinderGeometry(0.015, 0.015, 1, 4)), M('#3f7a35'), x, h / 2, z, 1, h, 1)); g.add(mk(Gm('fl', () => new THREE.SphereGeometry(0.08, 8, 6)), M(R.pick(rng, th.flowers || ['#ff8fb8'])), x, h, z)); } return 0; },
      lollipop: g => { g.add(mk(Gm('lst', () => new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6)), M('#ffffff'), 0, 0.7, 0)); const o = mk(Gm('ltop', () => new THREE.CylinderGeometry(0.4, 0.4, 0.1, 20)), M(R.pick(rng, ['#ff6ab0', '#6ad0ff', '#ffd36b'])), 0, 1.5, 0); o.rotation.x = Math.PI / 2; g.add(o); g.rotation.y = rng() * 3; return 0.2; },
      cane: g => { const o = mk(Gm('cane', () => new THREE.TorusGeometry(0.25, 0.06, 8, 16, Math.PI)), M('#ff4a6a'), 0, 1.3, 0); g.add(o); g.add(mk(Gm('cst', () => new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8)), M('#ffffff'), 0.25, 0.65, 0)); g.rotation.y = rng() * 3; return 0.2; },
      column: g => { g.add(mk(Gm('col', () => new THREE.CylinderGeometry(0.32, 0.36, WALL_H, 14)), M('#f2ead8'), 0, WALL_H / 2, 0)); g.add(mk(Gm('colb', () => new THREE.BoxGeometry(0.9, 0.25, 0.9)), M('#e3c46a', { metalness: 0.6, roughness: 0.3 }), 0, 0.12, 0)); return 0.45; },
      orb: g => { g.add(mk(Gm('orbp', () => new THREE.CylinderGeometry(0.15, 0.25, 0.8, 8)), M('#3a3f6a', { metalness: 0.5 }), 0, 0.4, 0)); g.add(mk(Gm('orb', () => new THREE.SphereGeometry(0.26, 16, 12)), M('#a8f0ff', { emissive: '#6ff0ff', emissiveIntensity: 1.2 }), 0, 1.0, 0)); return 0.3; }
    };
    const max = Math.min(spots.length, 14 + this.W);
    for (let k = 0; k < max; k++) {
      const g = new THREE.Group(); const kind = R.pick(rng, th.props); const r = B[kind](g);
      g.position.set(spots[k][0], 0, spots[k][1]); G.add(g); if (r) this.colliders.push({ x: g.position.x, z: g.position.z, r });
    }
    for (const rm of this.rooms) if (!rm.pillar && rm.w >= 3 && rm.h >= 3 && rng() < 0.5) {
      for (const [cx, cz] of [[rm.x0, rm.z0], [rm.x0 + rm.w - 1, rm.z0 + rm.h - 1]]) { const g = new THREE.Group(); B[R.pick(rng, th.props)](g); g.position.set(cx * T + R.range(rng, -1.4, 1.4), 0, cz * T + R.range(rng, -1.4, 1.4)); G.add(g); this.colliders.push({ x: g.position.x, z: g.position.z, r: 0.45 }); }
    }
  },

  updateLights(px, pz, dt, time) {
    const ts = this.torches, L = this.lights; if (!ts.length) return;
    if (!this._order || (this._t = (this._t || 0) + dt) > 0.2) {
      this._t = 0; const d = ts.map((t, i) => [(t.f.x - px) ** 2 + (t.f.z - pz) ** 2, i]).sort((a, b) => a[0] - b[0]);
      this._order = d; this._cut = d[L.length] ? Math.sqrt(d[L.length][0]) : 60;
      const chosen = new Set(d.slice(0, L.length).map(x => x[1]));
      const free = L.filter(l => !chosen.has(l.userData.torch)); const used = new Set(L.map(l => l.userData.torch));
      for (const idx of chosen) if (!used.has(idx)) { const l = free.shift(); if (l) { l.userData.torch = idx; l.userData.w = 0; } }
    }
    for (const l of L) {
      const t = ts[l.userData.torch]; if (!t) { l.intensity = 0; continue; }
      l.position.copy(t.f).add(new V3(-t.dx * 0.35, 0.15, -t.dz * 0.35));
      const dd = Math.hypot(t.f.x - px, t.f.z - pz); const target = clamp((this._cut - dd) / 4, 0, 1);
      l.userData.w = damp(l.userData.w, target, 6, dt);
      l.intensity = l.userData.w * (2.4 + 0.25 * Math.sin(time * 13 + t.ph * 7) + 0.15 * Math.sin(time * 29 + t.ph));
    }
  },

  dispose(scene) {
    if (this.group) { scene.remove(this.group); this.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
    for (const o of this.disposables) if (o.dispose) o.dispose();
    for (const t of texCache.splice(0)) t.dispose();
    this.disposables = []; this.group = null; this._order = null; this.sky = null; this.ceil = null;
  }
};
