'use strict';
/* ---------- stone, iron, gold and diamond: rocks to break with the pickaxe, chunks that bounce, the old mine and the diamond valley ---------- */
const ORE = {
  stone: { name: 'سنگ', hp: 3, n: 4, need: 0, c: ['#6b7480', '#aeb8c0'], o: ['#8a949e', '#c9d2d9'], lamp: '#cfd8e0' },
  iron: { name: 'آهن', hp: 4, n: 3, need: 0, c: ['#5f5a58', '#938a84'], o: ['#b06a3e', '#ffd2ae'], lamp: '#ffbf94' },
  gold: { name: 'طلا', hp: 5, n: 3, need: 1, c: ['#5d5648', '#948970'], o: ['#e08c08', '#ffe27a'], lamp: '#ffd23f' },
  gem: { name: 'الماس', hp: 6, n: 2, need: 1, c: ['#3f4658', '#75809a'], o: ['#22b4ea', '#dcfbff'], lamp: '#7ae6ff' }
};
const PICKS = ['کلنگ سنگی', 'کلنگ آهنی', 'کلنگ الماسی'], AXES = ['تبر سنگی', 'تبر آهنی', 'تبر طلایی', 'تبر الماسی'];
const Mine = (() => {
  const C = 25, near = new Map(), gone = new Map(), bits = [], extra = []; let geo = {}, bitM, bitG, scanT = 0, cart;
  const now = () => G.day + G.time, REGROW = 1.6;
  /** the rock of one cell of the forest, always the same one */
  const cells = new Map(); function at(i, j) {
    const k = i + ',' + j; if (cells.has(k)) return cells.get(k); let r = null; const x = (i + .15 + .7 * hash(i, j, 202)) * C, z = (j + .15 + .7 * hash(i, j, 203)) * C;
    if (hash(i, j, 201) < .5 && Math.max(Math.abs(x), Math.abs(z)) < HALF - 90 && !(Math.hypot(x - CAMP.x, z - CAMP.z) < 21 || Math.hypot(x - BASE.x, z - BASE.z) < 33 || Math.hypot(x - MINE.x, z - MINE.z) < 17 || Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 31 || Math.hypot(x - VALLEY.x, z - VALLEY.z) < 30 || Math.hypot(x - START.x, z - START.z) < 6 || SHARDS.some(s => Math.abs(x - s.x) < 7 && Math.abs(z - s.z) < 7)) && World.pathD(x, z) > 3 && groundY(x, z) > .8) {
      let clear = true; World.eachTree(x, z, 2, () => { clear = false; }); const d = Math.hypot(x, z), q = hash(i, j, 204); if (clear) r = rock(k, d < 70 ? (q < .55 ? 'stone' : 'iron') : d < 210 ? (q < .36 ? 'stone' : q < .82 ? 'iron' : 'gold') : q < .24 ? 'stone' : q < .58 ? 'iron' : q < .83 ? 'gold' : 'gem', x, z, .85 + .4 * hash(i, j, 205));
    } cells.set(k, r); if (cells.size > 6000) cells.clear(); return r;
  }
  const rock = (key, kind, x, z, s) => ({ key, kind, x, z, s, y: groundY(x, z), d: ORE[kind], hp: ORE[kind].hp, r: .78 * s, shake: 0 });
  const isGone = r => { const t = gone.get(r.key); if (t === undefined) return false; if (now() - t > REGROW) { gone.delete(r.key); r.hp = r.d.hp; return false; } return true; };
  /** fixed rocks: the ring of the old mine and the diamonds of the valley */
  function places() {
    const L = ['iron', 'stone', 'iron', 'gold', 'iron', 'stone', 'iron', 'stone']; L.forEach((k, i) => { const a = 1.2 + i / L.length * 4.6, r = 9.5 + (i % 3) * 1.3; extra.push(rock('m' + i, k, MINE.x + Math.sin(a) * r, MINE.z + Math.cos(a) * r, 1.05 + .2 * (i % 2))); });
    const V = ['gem', 'gold', 'gem', 'iron', 'gem', 'gold', 'gem', 'gem', 'gold', 'gem']; V.forEach((k, i) => { const a = i / V.length * TAU + .4, r = 11 + (i % 3) * 4.5; extra.push(rock('v' + i, k, VALLEY.x + Math.sin(a) * r, VALLEY.z + Math.cos(a) * r, 1.05 + .3 * (i % 2))); });
  }
  function models() {
    for (const k in ORE) { const O = ORE[k]; geo[k] = [0, 1].map(v => {
      const base = [], ore = [], S = v * 31 + k.length * 7; for (let i = 0; i < 4; i++) { const a = i * 2.2 + v, d = i ? .42 : 0, s = i ? .42 + .14 * hash(i, S, 1) : .74; base.push(paint(blob(s, 1, S + i, .34), O.c, { p: [Math.cos(a) * d, s * .5 - .1, Math.sin(a) * d], s: [1, .92, 1], uv: 0 })); }
      const n = k === 'stone' ? 5 : k === 'gem' ? 13 : 15; for (let i = 0; i < n; i++) { const a = i * 2.4 + v, h = .12 + .78 * hash(i, S, 2), r = .74 * Math.sqrt(Math.max(.05, 1 - ((h - .28) / .74) ** 2)) * .93, x = Math.cos(a) * r, z = Math.sin(a) * r, s = .085 + .09 * hash(i, S, 3);
        if (k === 'gem') { const g = Cyl(.45, 1, 1.9, 6); g.translate(0, .95, 0); const t = Cone(.45, .7, 6); t.translate(0, 2.25, 0); _q.setFromUnitVectors(UP, _v.set(x, h * .55 + .25, z).normalize()); _e.setFromQuaternion(_q); for (const q of [g, t]) ore.push(paint(q, O.o, { s: [s * .95, s * 1.5, s * .95], r: [_e.x, _e.y, _e.z], p: [x * .82, h * .82, z * .82] })); }
        else ore.push(paint(blob(s, 0, i + S, .5), O.o, { p: [x, h, z], s: [1.15, .8, 1.15] })); }
      return [merge(base), merge(ore)]; }); }
    bitG = new THREE.DodecahedronGeometry(.5, 0); bitM = new THREE.InstancedMesh(bitG, new THREE.MeshStandardMaterial({ color: '#fff', roughness: .55, metalness: .25, flatShading: true }), 170); bitM.count = 0; bitM.frustumCulled = false; bitM.castShadow = true; scene.add(bitM);
  }
  const matOf = k => k === 'gem' ? gemMat : k === 'stone' ? rockMat : metalMat;
  function show(r) { const v = hash(r.x, r.z, 7) > .5 ? 1 : 0, g = new THREE.Group(), [a, b] = geo[r.kind][v], m = new THREE.Mesh(a, rockMat), o = new THREE.Mesh(b, matOf(r.kind)); m.castShadow = m.receiveShadow = o.castShadow = true; g.add(m, o); g.position.set(r.x, r.y - .06, r.z); g.rotation.y = hash(r.x, r.z, 8) * TAU; g.scale.setScalar(r.s); scene.add(g); r.g = g; near.set(r.key, r); }
  function hide(r) { if (r.g) scene.remove(r.g); r.g = null; near.delete(r.key); }
  function scan() {
    const P = G.focus, R = G.quality ? 62 : 46, keep = new Set(), see = r => { if (r && Math.hypot(r.x - P.x, r.z - P.z) < R && !isGone(r)) { keep.add(r.key); if (!r.g) show(r); } };
    for (let i = Math.floor((P.x - R) / C); i <= Math.floor((P.x + R) / C); i++) for (let j = Math.floor((P.z - R) / C); j <= Math.floor((P.z + R) / C); j++) see(at(i, j)); extra.forEach(see); for (const r of [...near.values()]) if (!keep.has(r.key)) hide(r);
  }
  /** chunks flying around: plain debris, or a piece of ore that comes to whoever broke the rock */
  function burst(r, n, prize = 0, who) {
    const O = r.d; for (let i = 0; i < n + prize; i++) { if (bits.length > 168) bits.shift(); const a = rnd(TAU), v = rnd(1.5, 4.8), good = i >= n; bits.push({ x: r.x + Math.cos(a) * .4, y: r.y + rnd(.3, .9) * r.s, z: r.z + Math.sin(a) * .4, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(3, 6.6), rx: rnd(TAU), ry: rnd(TAU), w: rnd(-9, 9), s: good ? .27 : rnd(.07, .2), t: 0, life: good ? 40 : rnd(1.2, 2.8), kind: good ? r.kind : null, who, c: new THREE.Color(pick(good ? [O.o[1]] : O.c)) }); }
  }
  const api = {
    near, gone, places: extra, nearest(p, rad, kind, ok = () => true) { let b = null, bd = rad; const see = r => { if (!r || kind && r.kind !== kind || isGone(r) || !ok(r)) return; const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < bd) { bd = d; b = r; } }; const a = Math.ceil(rad / C), ci = Math.floor(p.x / C), cj = Math.floor(p.z / C); for (let i = ci - a; i <= ci + a; i++) for (let j = cj - a; j <= cj + a; j++) see(at(i, j)); extra.forEach(see); return b; },
    /** strike a rock; who = 'player' or a Person */
    hit(r, from, power, who = 'player') {
      if (isGone(r)) return false; const O = r.d; if (who === 'player' && G.pick < O.need) { Snd.clink(r, .5); r.shake = .2; UI.toast(`برای ${O.name} «${PICKS[O.need]}» لازم داری`, 'no'); return false; }
      r.hp -= power; r.shake = .32; const dx = from.x - r.x, dz = from.z - r.z, l = Math.hypot(dx, dz) || 1, p = { x: r.x + dx / l * r.r * .8, y: r.y + .75 * r.s, z: r.z + dz / l * r.r * .8 }; Snd.clink(r, r.kind === 'gem' ? 1.7 : r.kind === 'stone' ? .8 : 1.1); Snd.rock(r, .5); burst({ ...r, x: p.x, z: p.z }, 6); Fx.dust(p, .3, 3, '#c9c4ba', .5, 1.5);
      for (let i = 0; i < 9; i++) Fx.pools.star.add({ x: p.x, y: p.y, z: p.z, vx: dx / l * rnd(1, 5) + rnd(-3, 3), vz: dz / l * rnd(1, 5) + rnd(-3, 3), vy: rnd(0, 4.5), life: rnd(.2, .5), s: rnd(.025, .07), c: pick(['#fff6c8', '#ffd23f', O.lamp]), g: 9 }); G.noise?.(r, 40);
      if (r.hp > 0) return true; const boost = who === 'player' ? [1, 1.4, 2][G.pick] : 1, n = Math.round(O.n * r.s * boost); Snd.rock(r, 1.2); burst(r, 20, n, who); Fx.dust(r, 1.1, 12, '#c9c4ba', 1.1, 3.4); if (who === 'player') { G.shake = Math.max(G.shake, .3); G.stats.ores = (G.stats.ores || 0) + 1; if (O.need || r.kind === 'iron') Fx.stars({ x: r.x, y: r.y + 1, z: r.z }, 10, .14); } r.dead = true; gone.set(r.key, now()); hide(r); cells.delete(r.key); return true;
    },
    /** is a rock (or the mine's hill) in the way here? */
    block(x, z, r) { for (const k of near.values()) if (Math.hypot(x - k.x, z - k.z) < k.r + r) return true; for (const [a, b, q] of api.solid || []) if (Math.hypot(x - a, z - b) < q + r) return true; return false; },
    collide(p, r) { for (const k of near.values()) { const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz) || .01, R = k.r + r; if (d < R && p.y < k.y + 1) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); } } },
    /** a rock that did not grow here: a fallen star */
    drop(kind, x, z, s = 1.2) { const r = rock('s' + Math.round(x) + '_' + Math.round(z) + '_' + Math.floor(G.t), kind, x, z, s); extra.push(r); if (extra.length > 40) { const o = extra.splice(18, 1)[0]; hide(o); } scanT = 0; return r; },
    add(kind, n, p) { G.ore[kind] += n; if (p) UI.float({ x: p.x, y: p.y + 2.1, z: p.z }, `+${fa(n)}`, kind); },
    init() { models(); places(); town(); },
    update(dt) {
      if ((scanT -= dt) < 0) { scanT = .6; scan(); } for (const r of near.values()) if (r.shake > 0) { r.shake -= dt; const k = Math.max(0, r.shake); r.g.rotation.z = Math.sin(k * 70) * .16 * k; r.g.scale.setScalar(r.s * (.8 + .2 * clamp(r.hp / r.d.hp)) * (1 - Math.sin(k * 40) * .1 * k)); } gemMat.emissiveIntensity = .35 + .3 * (.5 + .5 * Math.sin(G.t * 2.3)) + G.night * .35;
      const P = G.player.pos; let k = 0; for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; }
        if (b.kind && b.t > .85) { const T = b.who && b.who.pos ? b.who.pos : P, dx = T.x - b.x, dz = T.z - b.z, dy = T.y + 1 - b.y, d = Math.hypot(dx, dy, dz); if (d < .7) { bits.splice(i, 1); if (b.who && b.who.pos) b.who.haul = (b.who.haul || 0) + 1; else { api.add(b.kind, 1, P); Snd.clink(P, 1.5); G.xpAdd?.(b.kind === 'gem' ? 4 : 1); } continue; } if (b.fly || d < (b.who?.pos ? 30 : G.gear.has('magnet') ? 13 : 3.4)) { b.fly = (b.fly || 3) + dt * 26; const s = Math.min(b.fly, 17) * dt / d; b.x += dx * s; b.y += dy * s; b.z += dz * s; b.rx += dt * 9; put(b, k++); continue; } }
        b.vy -= 15 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const f = groundY(b.x, b.z) + b.s * .4; if (b.y < f) { b.y = f; const nx = groundY(b.x - .4, b.z) - groundY(b.x + .4, b.z), nz = groundY(b.x, b.z - .4) - groundY(b.x, b.z + .4); if (Math.abs(b.vy) > 1.4) { b.vy *= -.38; b.w *= .7; } else b.vy = 0; b.vx = b.vx * .72 + nx * .9; b.vz = b.vz * .72 + nz * .9; } b.rx += b.w * dt * clamp(Math.hypot(b.vx, b.vz)); put(b, k++); }
      bitM.count = k; bitM.instanceMatrix.needsUpdate = true; if (bitM.instanceColor) bitM.instanceColor.needsUpdate = true;
    },
    save: () => [...gone].filter(([, t]) => now() - t < REGROW).map(([k, t]) => [k, +t.toFixed(2)]), load(a) { for (const [k, t] of a || []) gone.set(k, t); }, reset() { gone.clear(); bits.length = 0; for (const r of [...near.values()]) hide(r); cells.clear(); extra.length = 18; for (const r of extra) { r.hp = r.d.hp; r.dead = false; } scanT = 0; }
  };
  const sc = new THREE.Vector3(); function put(b, k) { const e = b.life - b.t; sc.setScalar(b.s * (e < .4 ? e / .4 : 1)); bitM.setMatrixAt(k, _m.compose(_v.set(b.x, b.y, b.z), _q.setFromEuler(_e.set(b.rx, b.ry, 0)), sc)); bitM.setColorAt(k, b.c); }
  /** the mouth of the old mine, with rails, a cart and lamps; and the stones that guard the valley */
  function town() {
    const { box, post, logH, crate } = Build, y = groundY(MINE.x, MINE.z), S = ['#5d6670', '#98a3ac'], W = ['#6b4325', '#a56c3d'], p = [], g = new THREE.Group(); g.position.set(MINE.x, y, MINE.z); g.rotation.y = -1.1;
    [[0, 1.2, -5.6, 4.2, 1.15], [-3.7, .9, -4.4, 2.7, 1], [3.8, .8, -4.5, 2.9, 1], [-5.6, .3, -2.4, 1.8, .9], [5.9, .2, -2.5, 1.9, .9], [0, 4, -6.6, 2.7, .9], [-2.3, 3.2, -5.4, 2, .9], [2.6, 3, -5.6, 2.1, .9]].forEach(([x, h, z, r, s], i) => p.push(paint(blob(r, 2, i + 40, .24), S, { p: [x, h, z], s: [1, s, 1] }))); const rk = new THREE.Mesh(merge(p), rockMat); rk.castShadow = rk.receiveShadow = true; g.add(rk);
    const q = [...[-1.35, 1.35].flatMap(x => [paint(Cyl(.17, .2, 3.1, 9), W, { p: [x, 1.5, -1.5], r: [0, 0, x * -.05] }), paint(Cyl(.17, .2, 3, 9), W, { p: [x * .95, 1.5, -2.6], r: [0, 0, x * -.05] })]), ...logH(3.4, .2, 3.05, 0, -1.5), ...logH(3.3, .19, 3, 0, -2.6), box(1.7, .5, .1, 0, 3.55, -1.45, ['#b98450', '#e3b67c'], [0, 0, -.04]), ...Array.from({ length: 11 }, (_, i) => box(1.5, .09, .22, 0, .05, -2.4 + i * .85, W)), ...[-.48, .48].map(x => box(.07, .1, 9.6, x, .14, 1.9, ['#7d8790', '#cfd8de'])), ...crate(-3.2, 1.6, .9), ...crate(-3.9, .8, .7), ...crate(-3.3, 1.5, .55, .9), post(3.1, .6, 2.4, .08), paint(new THREE.CircleGeometry(1.55, 20), '#07080b', { p: [0, 1.5, -1.62], s: [.92, 1.02, 1] })]; g.add(mesh(q));
    const c = mesh([box(1.15, .7, 1.5, 0, .75, 0, ['#4f5a64', '#8d99a4']), box(1.25, .1, 1.6, 0, 1.1, 0, ['#6d7780', '#c3ccd4']), ...[-.48, .48].flatMap(x => [-.5, .5].map(z => paint(Cyl(.2, .2, .1, 14), '#3a424a', { r: [0, 0, Math.PI / 2], p: [x, .34, z] }))), ...Array.from({ length: 9 }, (_, i) => paint(blob(.2, 1, i + 70, .4), i % 3 ? ['#5f5a58', '#938a84'] : ['#b06a3e', '#ffd2ae'], { p: [Math.cos(i * 2.4) * .34, 1.12 + (i % 2) * .08, Math.sin(i * 2.4) * .5] }))]); c.position.z = 2.6; g.add(c); cart = c; for (const [x, h, z] of [[3.1, 2.3, .6], [-1.35, 2.5, -1.25], [1.35, 2.5, -1.25]]) { const l = Tools.lantern(); l.position.set(x, h, z); l.scale.setScalar(1.7); g.add(l); } scene.add(g);
    const v = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, r = 29 + 3 * hash(i, 1, 77), x = VALLEY.x + Math.sin(a) * r, z = VALLEY.z + Math.cos(a) * r; if (Math.abs(angDiff(a, .5)) < .32) continue; v.push(paint(blob(1.5 + 1.5 * hash(i, 2, 77), 1, i, .4), ['#454f66', '#8a97b4'], { p: [x, groundY(x, z) + .3, z], s: [1, 1.35 + .7 * hash(i, 3, 77), 1] })); } const vm = new THREE.Mesh(merge(v), rockMat); vm.castShadow = vm.receiveShadow = true; scene.add(vm); api.valley = vm;
    const s = []; for (let i = 0; i < 9; i++) { const a = i * 2.4 + 1, r = 4 + 2.1 * Math.sqrt(i) * 1.6, h = 1 + 2.4 * hash(i, 5, 77), x = VALLEY.x + Math.sin(a) * r, z = VALLEY.z + Math.cos(a) * r, w = .22 + .2 * hash(i, 6, 77); for (let k = 0; k < 4; k++) { const t = k * 1.7, l = h * (k ? .5 : 1), gx = Cyl(w * .75, w, l, 6); s.push(paint(gx, ['#2a7fd0', '#a8efff'], { r: [k ? Math.cos(t) * .5 : .08, 0, k ? Math.sin(t) * .5 : .05], p: [x + Math.cos(t) * (k ? .3 : 0), groundY(x, z) + l / 2, z + Math.sin(t) * (k ? .3 : 0)] })); } } const sm = new THREE.Mesh(merge(s), gemMat); sm.castShadow = true; scene.add(sm);
    api.lamps = [{ x: MINE.x + Math.sin(-1.1) * 0 + 2, y: y + 2.4, z: MINE.z + 1, p: 30, c: '#ffb45a' }, { x: VALLEY.x, y: groundY(VALLEY.x, VALLEY.z) + 3, z: VALLEY.z, p: 60, c: '#5ad0ff' }]; api.solid = [[MINE.x - Math.sin(-1.1) * 5.6, MINE.z - Math.cos(-1.1) * 5.6, 4.6]];
  }
  return api;
})();
