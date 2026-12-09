// cams.js — two computer desks in the starting hall of every floor.
// Desk one: live pictures from hidden security cameras around the maze plus a live map of the whole maze.
// Desk two: an invisible flying camera you steer by dragging on the screen (up, down, left, right, forward, back, turn).
'use strict';

const DESK_Z = T / 2 + 0.5;   // desks back onto the north wall of the starting hall
const DESKS = [
  { id: 'cctv', x: 2 * T + 3.5, z: DESK_Z, label: 'دوربین‌های مخفی', use: 'استفاده از کامپیوتر • دوربین‌ها' },
  { id: 'free', x: 2 * T + 5.7, z: DESK_Z, label: 'دوربین پرنده', use: 'استفاده از کامپیوتر • دوربین پرنده' }
];

class CamSystem {
  constructor(renderer, scene, hooks) {
    this.r = renderer; this.scene = scene; this.hooks = hooks;
    this.feeds = []; this.pool = []; this.mode = null; this.view = 'grid'; this.sel = 0; this.rr = 0; this.cyc = 0; this.cycleT = 0; this.skip = false;
    this.time = { value: 0 }; this.desks = []; this.screens = []; this.near = false; this.hi = true; this.clockT = 0;
    // fill light used only while drawing camera pictures; it always stays in the scene so shaders never recompile
    this.light = new THREE.HemisphereLight('#d8e6ff', '#4a4030', 0); scene.add(this.light);
    this.map = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400); this.map.up.set(0, 0, 1);
    const fc = new THREE.PerspectiveCamera(66, 16 / 9, 0.08, 600);
    this.free = { cam: fc, pos: new V3(), yaw: 0, pitch: 0, look: false, keys: {}, hold: {} };
    this.freeFeed = { kind: 'free', name: 'دوربین پرنده', cam: fc, rt: null };
    this.ui = new THREE.Scene(); this.ui.background = new THREE.Color('#030806'); this.uiCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.tiles = []; this.cellsKey = '';
    this.mats = this.makeMats();
    this.monA = [0, 1, 2, 3].map(() => this.screenMat(null, 70)); this.monB = this.screenMat(null, 120);
    this.buildMarkers();
    this.v2 = new THREE.Vector2(); this.keepL = [];
    this.bindUI();
  }

  // ------------------------------------------------------------ pictures
  screenMat(tex, lines) {
    return new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, time: this.time, lines: { value: lines || 90 }, on: { value: 1 } }, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float time; uniform float lines; uniform float on; varying vec2 vUv;
        void main(){ vec3 c = texture2D(map, vUv).rgb; float l = dot(c, vec3(0.3,0.59,0.11));
          c = mix(c, vec3(l)*vec3(0.86,1.06,0.95), 0.28) * 1.12;
          c *= 0.9 + 0.1*sin(vUv.y*lines*6.2832 - time*5.0);
          c *= mix(0.5, 1.0, smoothstep(0.85, 0.3, length(vUv-0.5)));
          c += (fract(sin(dot(floor(vUv*vec2(300.0,170.0)) + floor(time*20.0)*7.31, vec2(12.9898,78.233)))*43758.5453)-0.5)*0.045;
          gl_FragColor = vec4(max(c, 0.0)*on, 1.0);
          #include <encodings_fragment>
        }` });
  }
  rt(k) {
    const w = this.hi ? 512 : 320, h = Math.round(w * 9 / 16); let t = this.pool[k];
    if (!t || t.width !== w) {
      if (t) t.dispose();
      t = this.pool[k] = new THREE.WebGLRenderTarget(w, h, { samples: this.hi ? 4 : 0 });
      t.texture.encoding = this.r.capabilities.isWebGL2 ? THREE.sRGBEncoding : THREE.LinearEncoding; t.texture.generateMipmaps = false; t.texture.minFilter = THREE.LinearFilter;
    }
    return t;
  }
  buildMarkers() {
    const disc = new THREE.CircleGeometry(1, 18); disc.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, depthWrite: false, fog: false, transparent: true, side: THREE.DoubleSide });
    this.mk = new THREE.InstancedMesh(disc, mat, 96); this.mk.frustumCulled = false; this.mk.renderOrder = 30;
    const white = new THREE.Color('#ffffff'); for (let k = 0; k < 96; k++) this.mk.setColorAt(k, white);
    const sh = new THREE.Shape([new THREE.Vector2(0, 1.1), new THREE.Vector2(-0.8, -0.75), new THREE.Vector2(0, -0.35), new THREE.Vector2(0.8, -0.75)]);
    const ag = new THREE.ShapeGeometry(sh); ag.rotateX(Math.PI / 2);
    this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: '#4ff0e0', toneMapped: false, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.arrow.renderOrder = 31; this.arrow.frustumCulled = false;
    this.mkG = new THREE.Group(); this.mkG.add(this.mk, this.arrow); this.mkG.visible = false; this.scene.add(this.mkG);
    const C = h => new THREE.Color(h).convertSRGBToLinear();   // markers should show their true, saturated colours
    this.cols = { foe: C('#ff4a3a'), boss: C('#ffc81a'), chest: C('#ffcf3a'), exit: C('#a070ff'), open: C('#ffe9a8'), pad: new THREE.Color() };
    this.arrow.material.color.convertSRGBToLinear();
  }
  placeMarkers(viewH) {
    const s = viewH / 75, m4 = new THREE.Matrix4(), y = WALL_H + 1; let n = 0;
    const put = (x, z, r, col) => { if (n >= 96) return; m4.makeScale(r, 1, r); m4.setPosition(x, y, z); this.mk.setMatrixAt(n, m4); this.mk.setColorAt(n, col); n++; };
    const ex = World.exit; if (ex) put(ex.pos.x, ex.pos.z, s * 1.7, this.hooks.exitOpen() ? this.cols.open : this.cols.exit);
    for (const p of World.pads) { this.cols.pad.set(p.col).convertSRGBToLinear(); put(p.a.x, p.a.z, s * 1.2, this.cols.pad); put(p.b.x, p.b.z, s * 1.2, this.cols.pad); }
    for (const ch of this.hooks.chests) if (!ch.open) put(ch.x, ch.z, s, this.cols.chest);
    for (const c of Herd.list) if (c.hp > 0) put(c.pos.x, c.pos.z, s * (c.boss ? 1.7 : 1), c.boss ? this.cols.boss : this.cols.foe);
    this.mk.count = n; this.mk.instanceMatrix.needsUpdate = true; if (this.mk.instanceColor) this.mk.instanceColor.needsUpdate = true;
    const h = this.hooks.hero; this.arrow.position.set(h.pos.x, y + 0.2, h.pos.z); this.arrow.rotation.set(0, h.yaw, 0); this.arrow.scale.setScalar(s * 1.9);
  }
  aim(f, aspect, hpx) {
    const c = f.cam;
    if (f.kind === 'map') {
      const S = World.W * T * 1.04, cx = (World.W - 1) * T / 2; let hh = S / 2, hw = hh * aspect; if (aspect < 1) { hw = S / 2; hh = hw / aspect; }
      c.left = -hw; c.right = hw; c.top = hh; c.bottom = -hh; c.position.set(cx, 130, cx); c.lookAt(cx, 0, cx); c.updateProjectionMatrix();
      return { scale: hpx / (2 * hh) * 127, viewH: 2 * hh };
    }
    if (f.kind === 'free') this.poseFree();
    c.aspect = aspect; c.updateProjectionMatrix();
    return { scale: hpx / (2 * Math.tan(c.fov * Math.PI / 360)) };
  }
  // draw one camera's picture, into its render target or straight onto the screen
  renderFeed(f, target, aspect, hpx) {
    const sc = this.scene, W = World, fog = sc.fog, fd = fog ? fog.density : 0, map = f.kind === 'map';
    const above = f.kind === 'free' && f.cam.position.y > WALL_H - 0.08, info = this.aim(f, aspect, hpx);
    const L = W.lights, keep = this.keepL;
    L.forEach((l, k) => { if (!keep[k]) keep[k] = [new V3(), 0]; keep[k][0].copy(l.position); keep[k][1] = l.intensity; });
    if (map) L.forEach(l => { l.intensity = 0; });
    else {
      const tor = f.kind === 'free' ? W.nearTorches(f.cam.position.x, f.cam.position.z, L.length) : f.torches;
      L.forEach((l, k) => { const t = W.torches[tor[k]]; if (!t) { l.intensity = 0; return; } l.position.set(t.f.x - t.dx * 0.35, t.f.y + 0.15, t.f.z - t.dz * 0.35); l.intensity = 2.5; });
    }
    const fu = [W.flamePts && W.flamePts.uni.fogD, W.tableFlames && W.tableFlames.uni.fogD].filter(Boolean), fv = fu.map(u => u.value), k = map ? 0.03 : above ? 0.3 : 0.6;
    if (fog) fog.density = fd * k; fu.forEach(u => { u.value *= k; });
    this.light.intensity = map ? 1.15 : above ? 1.1 : 0.55;
    const ceil = W.ceil, cv = ceil ? ceil.visible : false; if (ceil && (map || above)) ceil.visible = false;
    for (const s of this.screens) s.visible = false;
    this.mkG.visible = map; if (map) this.placeMarkers(info.viewH);
    this.hooks.scale(info.scale);
    this.r.setRenderTarget(target || null); this.r.render(sc, f.cam); this.r.setRenderTarget(null);
    this.hooks.scale(this.hooks.baseScale());
    for (const s of this.screens) s.visible = true;
    this.mkG.visible = false; if (ceil) ceil.visible = cv;
    this.light.intensity = 0; if (fog) fog.density = fd; fu.forEach((u, i) => { u.value = fv[i]; });
    L.forEach((l, k) => { l.position.copy(keep[k][0]); l.intensity = keep[k][1]; });
  }
  toTarget(f) { this.renderFeed(f, f.rt, 16 / 9, f.rt.height); }
  toScreen(f) { const s = this.r.getDrawingBufferSize(this.v2); this.renderFeed(f, null, s.x / s.y, s.y); }

  // ------------------------------------------------------------ per floor
  build(quality) {
    const W = World, G = W.group, keep = o => { W.disposables.push(o); return o; };
    this.hi = quality === 'high'; this.screens = [];
    this.desks = DESKS.map(d => Object.assign({}, d));
    this.desks.forEach((d, k) => this.buildDesk(G, keep, d, k));
    this.feeds = [{ kind: 'map', name: 'نقشهٔ زندهٔ کل هزارتو', cam: this.map, rt: this.rt(0) }];
    this.placeCams().forEach((s, k) => {
      const c = new THREE.PerspectiveCamera(74, 16 / 9, 0.1, 170); c.position.copy(s.pos); c.lookAt(s.look);
      this.feeds.push({ kind: 'cctv', name: 'دوربین ' + fa(k + 1) + ' • ' + s.name, cam: c, rt: this.rt(k + 1), torches: W.nearTorches(s.pos.x, s.pos.z, W.lights.length) });
    });
    this.freeFeed.rt = this.rt(9);
    this.homeFree(); this.cyc = 0; this.cycleT = 0; this.rr = 0; this.assignMonA(); this.monB.uniforms.map.value = this.freeFeed.rt.texture;
    this.cellsKey = '';
  }
  assignMonA() {
    const n = this.feeds.length - 1;
    this.monAIdx = [0, 1, 2, 3].map(k => k === 0 ? 0 : 1 + (this.cyc * 3 + k - 1) % Math.max(1, n));
    this.monAIdx.forEach((fi, k) => { const f = this.feeds[fi]; this.monA[k].uniforms.map.value = f ? f.rt.texture : null; });
  }
  makeMats() {
    const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6 }, o || {}));
    return { top: M('#cfd6dc', { roughness: 0.45 }), edge: M('#59636c'), leg: M('#2f3338', { metalness: 0.6, roughness: 0.35 }), drawer: M('#8a6a4a', { roughness: 0.75 }),
      frame: M('#1b1e22', { roughness: 0.35, metalness: 0.3 }), key: M('#2a2d31'), keyTop: M('#454a50'), mug: M('#e9e2d2'), tower: M('#24272b', { roughness: 0.4, metalness: 0.4 }),
      ledG: new THREE.MeshBasicMaterial({ color: '#4dff8a', toneMapped: false }), ledB: new THREE.MeshBasicMaterial({ color: '#5ad8ff', toneMapped: false }), black: new THREE.MeshBasicMaterial({ color: '#020403' }) };
  }
  label(text) {
    const a = canv(512, 64), c = a.getContext('2d'); c.fillStyle = '#1b1e22'; c.fillRect(0, 0, 512, 64);
    c.font = '700 34px Vazirmatn, sans-serif'; c.fillStyle = '#9fe8c4'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.fillText(text, 256, 34);
    const t = new THREE.CanvasTexture(a); t.encoding = THREE.sRGBEncoding; return t;
  }
  buildDesk(G, keep, d, k) {
    const m = this.mats, B = (w, h, dd) => keep(new THREE.BoxGeometry(w, h, dd));
    const g = new THREE.Group(); g.position.set(d.x, 0, d.z); G.add(g);
    const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o; };
    add(B(1.6, 0.05, 0.78), m.top, 0, 0.755, 0); add(B(1.6, 0.03, 0.02), m.edge, 0, 0.755, 0.39);
    for (const [x, z] of [[-0.75, -0.34], [0.75, -0.34], [-0.75, 0.34], [0.75, 0.34]]) add(B(0.05, 0.73, 0.05), m.leg, x, 0.365, z);
    add(B(0.42, 0.56, 0.66), m.drawer, 0.5, 0.42, -0.02); for (const y of [0.3, 0.55]) add(B(0.18, 0.025, 0.02), m.leg, 0.5, y, 0.315);
    add(B(0.22, 0.5, 0.52), m.tower, -0.55, 0.25, -0.05); add(B(0.012, 0.3, 0.012), m.ledB, -0.55, 0.3, 0.205);
    // monitor
    add(B(0.34, 0.02, 0.22), m.frame, 0, 0.79, -0.14); add(B(0.06, 0.34, 0.04), m.frame, 0, 0.96, -0.2);
    const mon = new THREE.Group(); mon.position.set(0, 1.3, -0.15); mon.rotation.x = -0.07; g.add(mon);
    const fr = new THREE.Mesh(B(1.0, 0.62, 0.05), m.frame); mon.add(fr);
    const sw = 0.92, sh = 0.5175, sz = 0.027;
    if (d.id === 'cctv') {
      const bg = new THREE.Mesh(keep(new THREE.PlaneGeometry(sw, sh)), m.black); bg.position.z = sz - 0.001; mon.add(bg);
      const tw = (sw - 0.012) / 2, th = (sh - 0.012) / 2, tg = keep(new THREE.PlaneGeometry(tw, th));
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([cx, cy], i) => { const s = new THREE.Mesh(tg, this.monA[i]); s.position.set((cx ? -1 : 1) * (tw / 2 + 0.003), (cy ? -1 : 1) * (th / 2 + 0.003), sz); mon.add(s); this.screens.push(s); });
    } else { const s = new THREE.Mesh(keep(new THREE.PlaneGeometry(sw, sh)), this.monB); s.position.z = sz; mon.add(s); this.screens.push(s); }
    const lt = keep(this.label(d.label)), lab = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.5, 0.0625)), keep(new THREE.MeshBasicMaterial({ map: lt, toneMapped: false })));
    lab.position.set(0, -0.285, sz); mon.add(lab);
    const led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.008, 8, 6)), m.ledG); led.position.set(0.44, -0.285, sz); mon.add(led);
    // keyboard, mouse and a little extra per desk
    add(B(0.52, 0.022, 0.17), m.key, 0, 0.79, 0.17); add(B(0.48, 0.008, 0.13), m.keyTop, 0, 0.803, 0.17);
    const mouse = add(keep(new THREE.SphereGeometry(0.04, 12, 8)), m.key, 0.4, 0.79, 0.19); mouse.scale.set(0.8, 0.45, 1.25);
    if (d.id === 'cctv') { add(keep(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 14)), m.mug, -0.6, 0.83, 0.12); }
    else { // a small flight controller for the flying camera
      add(B(0.26, 0.04, 0.15), m.key, -0.5, 0.8, 0.14);
      for (const x of [-0.57, -0.43]) { add(keep(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6)), m.leg, x, 0.85, 0.14); add(keep(new THREE.SphereGeometry(0.018, 8, 6)), m.ledB, x, 0.885, 0.14); }
    }
    World.colliders.push({ box: true, x: d.x, z: d.z, hw: 0.84, hd: 0.42 });
  }
  placeCams() {
    const W = World, Wd = W.W, H = W.cfg.theme.sky ? 4.4 : WALL_H - 0.45, want = clamp(2 + Math.floor(Wd / 5), 4, 8), out = [], mid = (Wd - 1) * T / 2;
    out.push({ name: 'تالار شروع', pos: new V3(3 * T + 2.1, H, 3 * T + 2.1), look: new V3(2 * T + 1.5, 0.9, T + 0.4) });
    if (W.exitView) out.push({ name: W.lastFloor ? 'دروازهٔ خروج' : 'پله‌های طبقهٔ بعد', pos: W.exitView.pos.clone(), look: W.exitView.look.clone() });
    const runs = [];
    for (let j = 1; j < Wd - 1; j++) for (let i = 1; i < Wd - 1; i++) {
      if (W.isWall(i, j) || (i <= 3 && j <= 4)) continue;
      for (const [a, b] of DIRS) { if (!W.isWall(i - a, j - b)) continue; let r = 0; while (r < 12 && !W.isWall(i + a * (r + 1), j + b * (r + 1))) r++; if (r >= 2) runs.push({ i, j, a, b, r }); }
    }
    runs.sort((p, q) => q.r - p.r || (p.i * 7 + p.j * 3) % 11 - (q.i * 7 + q.j * 3) % 11);
    for (const gap of [Math.max(4, Wd / 3), 2.5, 1.2]) for (const u of runs) {
      if (out.length >= want) break;
      const x = u.i * T, z = u.j * T; if (out.some(o => Math.abs(o.pos.x - x) + Math.abs(o.pos.z - z) < T * gap)) continue;
      const s = (u.i + u.j) % 4 < 2 ? 1 : -1, px = -u.b * s * 1.45, pz = u.a * s * 1.45, reach = T * Math.min(u.r, 4) * 0.55;
      const ns = z > mid ? 'شمال' : 'جنوب', ew = x > mid ? 'غرب' : 'شرق';
      out.push({ name: 'راهروی ' + ns + '‌' + ew + 'ی', pos: new V3(x - u.a * (T / 2 - 0.4) + px, H, z - u.b * (T / 2 - 0.4) + pz), look: new V3(x + u.a * reach, 0.7, z + u.b * reach) });
    }
    return out;
  }

  // ------------------------------------------------------------ flying camera
  homeFree() {
    const F = this.free, mid = (World.W - 1) * T / 2;
    F.pos.set(2 * T - 3, WALL_H + 7.5, 2 * T - 3); F.yaw = Math.atan2(mid - F.pos.x, mid - F.pos.z); F.pitch = -0.62;
    this.poseFree();
  }
  poseFree() { const F = this.free, c = F.cam, cp = Math.cos(F.pitch); c.position.copy(F.pos); c.lookAt(F.pos.x + Math.sin(F.yaw) * cp, F.pos.y + Math.sin(F.pitch), F.pos.z + Math.cos(F.yaw) * cp); }
  speedK() { return 1 + Math.max(0, this.free.pos.y - 3) / 7; }
  moveFree(dx, dy, dz) { // dx: right, dy: up, dz: forward along the view
    const F = this.free, p = F.pos, cy = F.yaw, cp = Math.cos(F.pitch), fw = new V3(Math.sin(cy) * cp, Math.sin(F.pitch), Math.cos(cy) * cp), rt = new V3(-Math.cos(cy), 0, Math.sin(cy));
    const n = p.clone().addScaledVector(rt, dx).addScaledVector(fw, dz); n.y += dy;
    const S = World.W * T; n.x = clamp(n.x, -T / 2 + 0.3, S - T / 2 - 0.3); n.z = clamp(n.z, -T / 2 + 0.3, S - T / 2 - 0.3); n.y = clamp(n.y, 0.4, Math.max(45, S * 0.9));
    const inWall = q => q.y < WALL_H - 0.05 && World.wallAt(q.x, q.z);
    if (inWall(n)) { const a = new V3(n.x, n.y, p.z), b = new V3(p.x, n.y, n.z), c = new V3(p.x, n.y, p.z); n.copy(!inWall(a) ? a : !inWall(b) ? b : !inWall(c) ? c : p); }
    if (n.y < WALL_H - 0.05) World.collide(n, 0.25);
    p.copy(n);
  }
  stepFree(dt) {
    const F = this.free, k = F.keys, h = F.hold, sp = 6 * this.speedK() * dt;
    const fwd = (k.KeyW || k.ArrowUp || h.fwd ? 1 : 0) - (k.KeyS || k.ArrowDown || h.back ? 1 : 0);
    const str = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), upv = (k.Space || k.KeyE || h.up ? 1 : 0) - (k.ShiftLeft || k.ShiftRight || k.KeyQ || h.down ? 1 : 0);
    const turn = (k.ArrowLeft ? 1 : 0) - (k.ArrowRight ? 1 : 0);
    F.yaw += turn * 1.7 * dt;
    if (str || upv) this.moveFree(str * sp, upv * sp, 0);
    if (fwd) { const p = F.pitch; F.pitch = 0; this.moveFree(0, 0, fwd * sp); F.pitch = p; }   // forward and back stay level; up and down have their own controls
  }
  drag(dx, dy, look) {
    const F = this.free;
    if (look) { F.yaw -= dx * 0.0055; F.pitch = clamp(F.pitch - dy * 0.0055, -1.5, 1.3); }
    else { const k = 0.014 * this.speedK(); this.moveFree(dx * k, -dy * k, 0); }
  }

  // ------------------------------------------------------------ desk monitors while walking around
  monitors(dt, near) {
    this.time.value += dt; this.near = near;
    if (!near || !this.feeds.length) return;
    this.cycleT += dt; if (this.cycleT > 4.5 && this.feeds.length > 2) { this.cycleT = 0; this.cyc++; this.assignMonA(); }
    this.skip = !this.skip; if (!this.hi && this.skip) return;
    const list = this.monAIdx.map(i => this.feeds[i]).filter(Boolean).concat([this.freeFeed]);
    this.toTarget(list[this.rr++ % list.length]);
  }

  // ------------------------------------------------------------ using a computer
  $(id) { return document.getElementById(id); }
  enter(kind) {
    this.mode = kind; this.view = kind === 'cctv' ? 'grid' : 'single'; this.sel = 0; this.drags = new Map(); this.free.keys = {}; this.free.hold = {};
    const el = this.$('camView'); el.className = kind === 'cctv' ? 'cctv' : 'free'; this.clockT = 0; this.cellsKey = '';
    this.$('cctvBar').classList.toggle('hidden', kind !== 'cctv'); this.$('freeBar').classList.toggle('hidden', kind !== 'free');
    this.setLook(false); this.refresh();
  }
  exit() { if (!this.mode) return; this.mode = null; this.free.keys = {}; this.free.hold = {}; if (this.onExit) this.onExit(); }
  setLook(v) { this.free.look = v; this.$('fMove').setAttribute('aria-pressed', !v); this.$('fLook').setAttribute('aria-pressed', v); this.refresh(); }
  pick(i) { const n = this.feeds.length; this.sel = ((i % n) + n) % n; this.view = 'single'; Sound.camSw(); this.refresh(); }
  refresh() {
    if (!this.mode) return;
    const el = this.$('camView'), grid = this.mode === 'cctv' && this.view === 'grid', f = this.mode === 'free' ? this.freeFeed : this.feeds[this.sel];
    el.classList.toggle('grid', grid); el.classList.toggle('map', !grid && f.kind === 'map');
    this.$('camName').textContent = grid ? 'همهٔ دوربین‌ها • ' + fa(this.feeds.length - 1) + ' دوربین مخفی' : this.mode === 'free' ? 'دوربین پرندهٔ نامرئی' : f.name + '  (' + fa(this.sel + 1) + ' از ' + fa(this.feeds.length) + ')';
    this.$('camGrid').setAttribute('aria-pressed', grid);
    const touch = document.body.classList.contains('touch'), hint = this.$('camHint');
    hint.textContent = this.mode === 'free'
      ? (this.free.look ? 'بکش تا دوربین بچرخد و به اطراف نگاه کند.' : 'بکش تا دوربین بالا، پایین، چپ و راست برود.') + (touch ? ' دو انگشت: چرخش و جلو و عقب.' : ' کیبورد: W A S D و Q E • چرخ موس: جلو و عقب')
      : grid ? 'روی هر تصویر بزن تا بزرگ شود.' : (touch ? 'انگشتت را به چپ یا راست بکش تا دوربین عوض شود.' : 'با کلیدهای جهت چپ و راست دوربین را عوض کن.');
    hint.classList.remove('fade'); clearTimeout(this.hintT); this.hintT = setTimeout(() => hint.classList.add('fade'), 6000);
    this.$('camCells').classList.toggle('hidden', !grid);
    if (grid) this.layout();
  }
  layout() {
    const w = innerWidth, h = innerHeight, n = this.feeds.length, top = w <= 520 ? 92 : 60, bot = 118, pad = 12, gap = 8;
    let best = null;
    for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), cw = (w - pad * 2 - gap * (cols - 1)) / cols, ch = (h - top - bot - gap * (rows - 1)) / rows, tw = Math.min(cw, ch * 16 / 9); if (!best || tw > best.tw) best = { cols, rows, tw }; }
    const { cols, rows, tw } = best, th = tw * 9 / 16, gw = cols * tw + gap * (cols - 1), gh = rows * th + gap * (rows - 1), x0 = (w - gw) / 2, y0 = top + Math.max(0, (h - top - bot - gh) / 2);
    this.rects = this.feeds.map((f, k) => ({ x: x0 + (cols - 1 - k % cols) * (tw + gap), y: y0 + Math.floor(k / cols) * (th + gap), w: tw, h: th }));
    const key = w + 'x' + h + ':' + n;
    if (key !== this.cellsKey) {
      this.cellsKey = key;
      this.$('camCells').innerHTML = this.rects.map((r, k) => `<button data-f="${k}" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px" aria-label="${this.feeds[k].name}"><span>${k ? fa(k) + ' • ' + this.feeds[k].name.split(' • ')[1] : this.feeds[k].name}</span></button>`).join('');
      this.uiCam.right = w; this.uiCam.top = h; this.uiCam.updateProjectionMatrix();
      while (this.tiles.length < n) { const t = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.screenMat(null, 90)); this.tiles.push(t); this.ui.add(t); }
      this.tiles.forEach((t, k) => { const r = this.rects[k]; t.visible = !!r; if (!r) return; t.scale.set(r.w, r.h, 1); t.position.set(r.x + r.w / 2, h - r.y - r.h / 2, 0); t.material.uniforms.lines.value = r.h / 3; });
    }
    this.tiles.forEach((t, k) => { if (this.feeds[k]) t.material.uniforms.map.value = this.feeds[k].rt.texture; });
  }
  render(dt) {
    this.time.value += dt; this.clockT -= dt;
    if (this.clockT <= 0) { this.clockT = 0.5; const d = new Date(), p = n => String(n).padStart(2, '0'); this.$('camClock').textContent = fa(p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())); }
    if (this.mode === 'free') { this.stepFree(dt); this.toScreen(this.freeFeed); return; }
    if (this.view === 'single') { this.toScreen(this.feeds[this.sel]); return; }
    if (innerWidth + 'x' + innerHeight + ':' + this.feeds.length !== this.cellsKey) this.layout();
    for (let k = 0; k < 2; k++) this.toTarget(this.feeds[this.rr++ % this.feeds.length]);
    this.r.render(this.ui, this.uiCam);
  }
  key(e, down) {
    if (!this.mode) return;
    if (down && e.code === 'Escape') { this.exit(); return; }
    if (this.mode === 'free') { this.free.keys[e.code] = down; if (down && e.code === 'Space') e.preventDefault(); return; }
    if (!down) return;
    if (e.code === 'ArrowLeft') this.pick(this.view === 'grid' ? 1 : this.sel + 1);
    else if (e.code === 'ArrowRight') this.pick(this.view === 'grid' ? this.feeds.length - 1 : this.sel - 1);
    else if (['KeyG', 'Enter', 'Space', 'Tab'].includes(e.code)) { e.preventDefault(); this.view = this.view === 'grid' ? 'single' : 'grid'; Sound.camSw(); this.refresh(); }
    else { const m = /^(Digit|Numpad)(\d)$/.exec(e.code); if (m && +m[2] < this.feeds.length) this.pick(+m[2]); }
  }
  wheel(e) { if (this.mode === 'free') this.moveFree(0, 0, -Math.sign(e.deltaY) * 1.2 * this.speedK()); }
  bindUI() {
    const el = this.$('camView'); if (!el) return;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if (!this.mode || e.target.closest('button')) return; e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (er) { }
      this.drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, b: e.button });
      if (this.drags.size === 2) this.pinch = this.span();
    });
    el.addEventListener('pointermove', e => {
      const d = this.drags && this.drags.get(e.pointerId); if (!d || !this.mode) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
      if (this.mode !== 'free') return;
      if (this.drags.size >= 2) { // two fingers: turn with the middle point, pinch to fly forward or back
        this.drag(dx / 2, dy / 2, true); const s = this.span(); if (this.pinch) this.moveFree(0, 0, (s - this.pinch) * 0.03 * this.speedK()); this.pinch = s;
      } else this.drag(dx, dy, this.free.look || d.b === 2);
    });
    const end = e => {
      const d = this.drags && this.drags.get(e.pointerId); if (!d) return; this.drags.delete(e.pointerId); this.pinch = this.drags.size >= 2 ? this.span() : 0;
      if (this.mode === 'cctv' && this.view === 'single' && Math.abs(e.clientX - d.sx) > 70) this.pick(this.sel + (e.clientX < d.sx ? 1 : -1));
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    this.$('camCells').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) this.pick(+b.dataset.f); });
    this.$('camPrev').onclick = () => this.pick(this.view === 'grid' ? this.feeds.length - 1 : this.sel - 1);
    this.$('camNext').onclick = () => this.pick(this.view === 'grid' ? 1 : this.sel + 1);
    this.$('camGrid').onclick = () => { this.view = this.view === 'grid' ? 'single' : 'grid'; Sound.camSw(); this.refresh(); };
    this.$('camExit').onclick = () => this.exit();
    this.$('fMove').onclick = () => this.setLook(false); this.$('fLook').onclick = () => this.setLook(true);
    this.$('fHome').onclick = () => { this.homeFree(); Sound.camSw(); };
    for (const b of this.$('freeBar').querySelectorAll('[data-h]')) {
      const on = e => { e.preventDefault(); this.free.hold[b.dataset.h] = true; b.classList.add('on'); }, off = () => { this.free.hold[b.dataset.h] = false; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
    }
  }
  span() { const p = [...this.drags.values()]; return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
}
