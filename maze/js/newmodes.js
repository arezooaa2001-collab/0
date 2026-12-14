// newmodes.js — v7: the reverse mode (you are one of the creatures and cartoon hunters look for you)
// and five new modes, each with creatures of its own that never show up in the normal levels.
// Nobody gets hurt for real: a hunter who runs out of energy sits down dizzy, seeing stars.
'use strict';

const MODES2 = [
  { id: 'reverse', name: 'حالت برعکس', col: '#ff9a5a', n: 12, types: ['slime', 'chub', 'bee', 'mushroom', 'ghosty'],
    desc: 'این بار تو یکی از موجوداتی! آدم‌های شکارچی با تفنگ نوری دنبالت می‌گردند. دزدکی نزدیک شو، بپر رویشان و همه را گیج کن.' },
  { id: 'dark', name: 'شب بی‌ستاره', col: '#8a9aff', n: 6, types: ['lantern', 'owl', 'fluff'],
    desc: 'همهٔ مشعل‌ها خاموش است و فقط چراغ‌قوه‌ات روشن است. فانوس‌ماهی‌ها، جغدها و پشمک‌های سایه‌ای را در تاریکی پیدا کن.' },
  { id: 'crystal', name: 'شکار کریستال', col: '#7ae8ff', n: 6, types: ['mole', 'bat'],
    desc: 'کریستال‌های درخشان در هزارتو پخش شده‌اند. پیش از تمام شدن وقت همه را جمع کن؛ موش‌کورها و خفاش‌ها نگهبانشان هستند.' },
  { id: 'giants', name: 'نبرد غول‌ها', col: '#ffd34a', n: 5, types: ['dragon', 'turtle', 'penguin', 'spider', 'owl'],
    desc: 'هر مرحله یک غول تازه: اژدهای کوچولو، لاک‌پشت زره‌پوش و دوستانشان، این بار غول‌پیکر!' },
  { id: 'rescue', name: 'نجات جوجه‌ها', col: '#ffe066', n: 6, types: ['spider', 'snake'],
    desc: 'جوجه‌های کوچولو در قفس‌های چوبی گیر افتاده‌اند و عنکبوت‌ها و مارهای فنری نگهبانشان هستند. پیدایشان کن و درِ قفس را باز کن.' },
  { id: 'escape', name: 'فرار از گلوله‌برفی', col: '#bfe8ff', n: 6, types: ['penguin', 'bunny'],
    desc: 'یک گلولهٔ برفی غول‌پیکر و خندان دنبالت می‌غلتد! پیش از اینکه بهت برسد خودت را به دروازهٔ آن سر هزارتو برسان.' }
];
const MODE_IDS = MODES2.map(m => m.id);
const modeDef = id => MODES2.find(m => m.id === id);
const GIANT_ORDER = ['dragon', 'turtle', 'penguin', 'spider', 'owl'];
const GIANT_NAMES = { dragon: 'اژدهای غول‌پیکر', turtle: 'لاک‌پشت غول‌پیکر', penguin: 'پنگوئن غول‌پیکر', spider: 'عنکبوت غول‌پیکر', owl: 'جغد غول‌پیکر' };
const GIANT_HELP = { dragon: ['lantern', 'bat'], turtle: ['snake', 'mole'], penguin: ['bunny', 'penguin'], spider: ['spider', 'bat'], owl: ['owl', 'fluff'] };

// the creatures you can be in the reverse mode
const REV_FORMS = [
  { id: 'slime', name: 'ژله‌ای', hp: 150, speed: 1.0, bite: 24, reach: 1.9, hop: true, desc: 'متعادل. روی سر شکارچی‌ها بپر تا ضربه‌ات دوبرابر شود.' },
  { id: 'chub', name: 'خرس تپل', hp: 240, speed: 0.84, bite: 36, reach: 2.2, wide: true, slam: true, desc: 'پرزور و سنگین. غرشش زمین را می‌لرزاند و همه را گیج می‌کند.' },
  { id: 'bee', name: 'زنبور تپل', hp: 100, speed: 1.22, bite: 17, reach: 2.4, fly: 1.15, desc: 'تند و پرنده. از بالای سر شکارچی‌ها نیش می‌زند.' },
  { id: 'mushroom', name: 'قارچ کوچولو', hp: 120, speed: 0.95, bite: 15, reach: 1.7, spit: true, desc: 'از دور هاگ‌های گیج‌کننده پرتاب می‌کند.' },
  { id: 'ghosty', name: 'آفتاب‌پرست نامرئی', hp: 110, speed: 1.08, bite: 22, reach: 1.9, stealth: true, desc: 'تقریباً نامرئی؛ شکارچی‌ها خیلی دیرتر می‌بینندش.' }
];
const revForm = id => REV_FORMS.find(f => f.id === id) || REV_FORMS[0];

function mode2Config(id, s) {
  const d = modeDef(id); s = clamp(s | 0, 1, d.n);
  const Leq = id === 'reverse' ? 4 + s * 4 : 6 + s * 7, base = levelConfig(Leq);
  const pick = { dark: ['crystal', 'deep', 'shroom', 'stone', 'mine', 'ruins'], crystal: ['crystal', 'mine', 'lab', 'clock', 'deep', 'cosmic'],
    giants: ['volcano', 'ruins', 'snowy', 'jungle', 'persian'], rescue: ['jungle', 'bamboo', 'toys', 'blossom', 'circus', 'cloudland'], escape: ['ice', 'snowy', 'ice', 'snowy', 'cloudland', 'ice'] }[id];
  const tb = pick ? THEMES.find(t => t.id === pick[(s - 1) % pick.length]) || THEMES[0] : THEMES[(s * 5 + 2) % THEMES.length];
  const theme = makeThemeFrom(tb, s % 3, s * 13 + id.length * 7);
  const c = Object.assign({}, base, { mode2: id, mstage: s, seed: 770001 + MODE_IDS.indexOf(id) * 10007 + s * 7919, theme, floors: 1, floor: 0, newest: [],
    boss: false, bossLevel: false, giant: false, bossType: null, horde: 0, strong: false, rest: false, name: d.name + ' • مرحلهٔ ' + fa(s) });
  if (id === 'reverse') Object.assign(c, { reverse: true, n: clamp(5 + Math.floor(s / 2), 5, 10), count: 0, types: ['slime'], rooms: 2 + (s % 3), loops: 0.18,
    hunters: Math.min(8, 2 + Math.floor(s * 0.55)), hunterHp: 60 + s * 12, hunterDmg: 4 + s * 0.7, hunterAim: Math.max(0.045, 0.11 - s * 0.005), hearts: 4 + Math.floor(s / 3) });
  else if (id === 'dark') { c.n = clamp(6 + Math.floor(s / 2), 6, 9); c.count = 7 + s * 2; c.types = s < 2 ? ['lantern', 'fluff'] : s < 4 ? ['lantern', 'owl', 'fluff'] : ['lantern', 'owl', 'fluff', 'firefly'];
    c.torchEvery = 99; c.dark = true; theme.amb *= 0.22; theme.fogD *= 1.5; c.hearts += 1; }
  else if (id === 'crystal') { c.n = clamp(6 + Math.floor(s / 2), 6, 9); c.count = 5 + s; c.types = s < 4 ? ['mole', 'bat'] : ['mole', 'bat', 'beetle']; c.crystals = 5 + s; c.timeLimit = 150 + s * 20; c.loops = 0.2; }
  else if (id === 'giants') { const g = GIANT_ORDER[s - 1]; Object.assign(c, { n: 5, rooms: 3, loops: 0.3, count: 2 + s, types: GIANT_HELP[g], boss: true, bossLevel: true, giant: true, bossType: g, hpMul: c.hpMul * 0.8, hearts: 4 + s, name: d.name + ' • ' + GIANT_NAMES[g] }); }
  else if (id === 'rescue') { c.n = clamp(6 + Math.floor(s / 2), 6, 9); c.count = 5 + Math.round(s * 1.5); c.types = s < 4 ? ['spider', 'snake'] : ['spider', 'snake', 'crab']; c.cages = 3 + Math.ceil(s / 2); }
  else if (id === 'escape') { c.n = clamp(6 + s, 7, 12); c.count = 3 + s; c.types = s < 3 ? ['bunny', 'penguin'] : ['bunny', 'penguin', 'snowman']; c.chase = 3.3 + s * 0.22; c.loops = 0.08; }
  return c;
}
// coins for a cleared stage, and stars from how much health was left
const mode2Reward = (id, s) => 40 + s * 15 + (id === 'giants' ? 40 : id === 'reverse' ? 10 : 0);

// ------------------------------------------------------------------ the hunters of the reverse mode
let _markTex = null;
function markTex() { // the "!" and "?" that pop up above a hunter's head
  if (_markTex) return _markTex;
  _markTex = ['!', '?'].map((ch, k) => { const a = canv(64), c = a.getContext('2d'); c.fillStyle = k ? '#ffffff' : '#ffd34a'; c.strokeStyle = 'rgba(20,10,6,.85)'; c.lineWidth = 7;
    c.font = '900 54px Vazirmatn, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeText(ch, 32, 34); c.fillText(ch, 32, 34); const t = new THREE.CanvasTexture(a); t.encoding = THREE.sRGBEncoding; return t; });
  return _markTex;
}
const _hv = new V3(), _hd = new V3();
const Hunt = {
  list: [], shots: [], scene: null, cfg: null, rng: Math.random, sGeo: null, sMat: {},
  spawn(scene, cfg) {
    this.clear(); this.scene = scene; this.cfg = cfg; this.rng = mulberry32(cfg.seed + 5);
    const W = World.W, dist = World.spawnDist, tiles = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = dist[j * W + i]; if (k >= 4 && !World.isWall(i, j)) tiles.push([i, j]); }
    const chosen = [];
    for (let k = 0; k < cfg.hunters && tiles.length; k++) { // spread them out: each one as far as possible from the others
      let best = null, bd = -1; for (let n = 0; n < 40; n++) { const t = tiles[(this.rng() * tiles.length) | 0]; let md = 99; for (const o of chosen) md = Math.min(md, Math.abs(o[0] - t[0]) + Math.abs(o[1] - t[1])); if (md > bd) { bd = md; best = t; } }
      chosen.push(best);
      const spec = Object.assign({}, HUNTERS[k % HUNTERS.length], { name: 'شکارچی ' + fa(k + 1), hp: cfg.hunterHp });
      const m = new Human(scene, spec, 'hunter', 0); m.maxHp = m.hp = cfg.hunterHp; m.redrawTag && (m.shownF = 0, m.redrawTag());
      m.place(new V3(best[0] * T + (this.rng() - 0.5), 0, best[1] * T + (this.rng() - 0.5)), this.rng() * 6.28);
      m.idx = k; m.state = 'patrol'; m.seenK = 0; m.stun = 0; m.goal = null; m.goalFlow = null; m.waitT = this.rng() * 2; m.lookT = 0; m.lost = 0; m.last = null; m.searchT = 0; m.strafeT = 1;
      const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex()[0], transparent: true, depthWrite: false })); mk.scale.setScalar(0.55); mk.visible = false; mk.renderOrder = 7; scene.add(mk); m.mark = mk;
      this.list.push(m);
    }
  },
  clear() {
    for (const m of this.list) { m.dispose(); if (m.mark) { this.scene.remove(m.mark); m.mark.material.dispose(); } }
    for (const s of this.shots) this.scene && this.scene.remove(s.m);
    this.list = []; this.shots = [];
  },
  standing() { let n = 0; for (const m of this.list) if (m.dizzy <= 0) n++; return n; },
  // a hunter heads off to look at a spot (a noise, or where a friend saw you)
  goTo(m, p, search) { m.goal = p.clone(); const [i, j] = World.tileOf(p.x, p.z); m.goalFlow = World.isWall(i, j) ? null : World.bfs(i, j); if (search) { m.state = 'search'; m.searchT = 7 + this.rng() * 3; } },
  noise(p, R) { for (const m of this.list) if (m.dizzy <= 0 && m.state !== 'hunt' && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < R) this.goTo(m, p, true); },
  // the player's creature lands a blow: everyone in reach and in front (arc in radians either side)
  strike(p, yaw, reach, arc, dmg, env) {
    const out = [];
    for (const m of this.list) {
      if (m.dizzy > 0) continue; const dx = m.pos.x - p.x, dz = m.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > reach + 0.35 || Math.abs(angDiff(yaw, Math.atan2(dx, dz))) > arc) continue;
      const sneak = m.state !== 'hunt' || Math.abs(angDiff(m.h.yaw, Math.atan2(-dx, -dz))) > 2.0;   // from behind, or before it noticed you
      const k = sneak ? 2 : 1; m.hit(dmg * k, p, env); m.stun = Math.max(m.stun, sneak ? 0.9 : 0.35);
      if (m.dizzy <= 0) { m.state = 'hunt'; m.seenK = 1; m.last = p.clone(); m.lost = 0; }
      out.push({ m, sneak });
    }
    return out;
  },
  roar(p, R, dmg, stun, env) { let n = 0; for (const m of this.list) { if (m.dizzy > 0) continue; const d = Math.hypot(m.pos.x - p.x, m.pos.z - p.z); if (d > R) continue; n++; m.stun = Math.max(m.stun, stun * (1 - d / R * 0.4)); if (dmg) m.hit(dmg, p, env); } return n; },
  shoot(from, dir, speed, dmg, col, mine, size) {
    if (!this.sGeo) this.sGeo = new THREE.SphereGeometry(1, 12, 8);
    const mt = this.sMat[col] || (this.sMat[col] = new THREE.MeshBasicMaterial({ color: col }));
    const m = new THREE.Mesh(this.sGeo, mt); m.scale.setScalar(size || 0.09); m.position.copy(from); this.scene.add(m);
    this.shots.push({ m, p: from.clone(), v: dir.clone().multiplyScalar(speed), dmg, col, mine: !!mine, life: 1.8 });
  },
  fireAt(m, p, spread, env) {
    if (m.reloadT > 0 || m.cd > 0) return;
    if (m.mag <= 0) { m.reloadT = m.w.reload * 1.5; return; }
    const w = m.w, from = m.gun.localToWorld(m.gun.userData.muzzle.clone()), dir = _hd.set(p.x, p.y, p.z).sub(from).normalize(), n = w.pellets > 1 ? 3 : 1;
    for (let k = 0; k < n; k++) { const d = dir.clone().add(_hv.set(this.rng() * 2 - 1, (this.rng() * 2 - 1) * 0.4, this.rng() * 2 - 1).multiplyScalar(spread + (n > 1 ? 0.06 : 0))).normalize(); this.shoot(from, d, 17, this.cfg.hunterDmg * (n > 1 ? 0.55 : 1), w.glow); }
    m.mag--; m.cd = (w.cd < 0.2 ? 0.55 : Math.max(0.7, w.cd * 1.8)) * (0.85 + this.rng() * 0.5); m.h.recoil = w.recoil; if (m.mag <= 0) m.reloadT = w.reload * 1.5;
    env.shotSound && env.shotSound(from, w);
  },
  update(dt, time, env) {
    const P = env.player, rng = this.rng;
    for (const m of this.list) {
      const h = m.h, pos = h.pos; m.cd -= dt; m.hurtT -= dt; if (m.reloadT > 0) { m.reloadT -= dt; if (m.reloadT <= 0) m.mag = m.magMax; }
      if (m.dizzy > 0) { if (Math.random() < dt * 9) { const a = time * 5 + Math.random() * 6; env.sparkles.emit(pos.x + Math.cos(a) * 0.32, 1.45, pos.z + Math.sin(a) * 0.32, -Math.sin(a) * 0.6, 0.1, Math.cos(a) * 0.6, '#ffe68a', 0.15, 0.5, 0); }
        m.mark.visible = false; m.pose(dt, time); continue; }
      if (m.stun > 0) { m.stun -= dt; h.vel.set(0, 0, 0); h.aiming = damp(h.aiming, 0, 8, dt); m.pose(dt, time); h.root.rotation.z = Math.sin(time * 14) * 0.07;
        if (Math.random() < dt * 6) env.sparkles.emit(pos.x, 2.0, pos.z, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), '#bfe8ff', 0.12, 0.4, 0); this.markPos(m, time); continue; }
      // can it see you? a cone in front, a short "hear you" circle all around; sneaky forms and camouflage shrink both
      const dx = P.x - pos.x, dz = P.z - pos.z, d = Math.hypot(dx, dz), ang = Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))), vis = env.vis;
      const sees = env.alive && d < 18 * vis && (ang < 1.05 || d < 3.2 * vis + 0.6) && World.los(pos, P);
      if (sees) m.seenK = Math.min(1, m.seenK + dt * (d < 6 ? 2.4 : 1.1) * (0.4 + 0.6 * vis)); else m.seenK = Math.max(0, m.seenK - dt * 0.35);
      if (sees && m.seenK >= 1) {
        if (m.state !== 'hunt') { m.state = 'hunt'; m.cd = Math.max(m.cd, 0.45); env.spotted && env.spotted(m); for (const o of this.list) if (o !== m && o.dizzy <= 0 && o.state !== 'hunt' && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < 14) this.goTo(o, P, true); }
        m.last = new V3(P.x, 0, P.z); m.lost = 0;
      } else if (m.state === 'hunt') { m.lost += dt; if (m.lost > 1.4) { this.goTo(m, m.last || P, true); } }
      let gx = 0, gz = 0, sp = 2.2, faceP = false;
      if (m.state === 'hunt') {
        faceP = sees; sp = 3.7;
        if (!sees) { const f = m.flowDir(env.flow); if (f) { gx = f[0]; gz = f[1]; } }
        else if (d > 9) { const f = m.flowDir(env.flow); if (f) { gx = f[0]; gz = f[1]; } else { gx = dx / d; gz = dz / d; } }
        else if (d < 4.6) { gx = -dx / d; gz = -dz / d; sp = 3.2; }
        else { m.strafeT -= dt; if (m.strafeT <= 0) { m.strafe *= -1; m.strafeT = 1.2 + rng() * 1.6; } gx = -dz / d * m.strafe; gz = dx / d * m.strafe; sp = 2.4; }
        if (sees) { const tp = _hv.set(P.x, P.y + 0.45, P.z); m.aimAt(tp, dt); if (Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) < 0.3 && m.seenK >= 1) this.fireAt(m, tp, env.aim, env); }
      } else if (m.state === 'search') {
        sp = 3.0; const gd = m.goal ? Math.hypot(m.goal.x - pos.x, m.goal.z - pos.z) : 0;
        if (m.goal && gd > 1.4 && m.goalFlow) { const f = m.flowDir(m.goalFlow); if (f) { gx = f[0]; gz = f[1]; } else { gx = (m.goal.x - pos.x) / gd; gz = (m.goal.z - pos.z) / gd; } }
        else { m.searchT -= dt; h.yaw += dt * 1.6 * (m.strafe || 1); if (m.searchT <= 0) { m.state = 'patrol'; m.goal = null; m.goalFlow = null; } }
      } else { // patrol: stroll from one spot to another, stopping now and then to look around
        if (m.waitT > 0) { m.waitT -= dt; h.yaw += Math.sin(time * 0.9 + m.idx) * dt * 1.2; }
        else {
          if (!m.goal || Math.hypot(m.goal.x - pos.x, m.goal.z - pos.z) < 1.3 || !m.goalFlow) {
            const W = World.W; let g = null; for (let n = 0; n < 30 && !g; n++) { const i = 1 + ((rng() * (W - 2)) | 0), j = 1 + ((rng() * (W - 2)) | 0); if (!World.isWall(i, j) && Math.abs(i * T - pos.x) + Math.abs(j * T - pos.z) > 3 * T) g = new V3(i * T, 0, j * T); }
            if (g) this.goTo(m, g, false); m.waitT = m.goal ? 0.6 + rng() * 1.8 : 1;
          } else { const f = m.flowDir(m.goalFlow); if (f) { gx = f[0]; gz = f[1]; } }
        }
      }
      // keep apart from each other and from you
      for (const o of this.list) if (o !== m && o.dizzy <= 0) { const ox = pos.x - o.pos.x, oz = pos.z - o.pos.z, od = Math.hypot(ox, oz); if (od < 1.1 && od > 0.01) { gx += ox / od * 0.7; gz += oz / od * 0.7; } }
      if (d < 1.0 && d > 0.01) { gx -= dx / d * 1.2; gz -= dz / d * 1.2; }
      const L = Math.hypot(gx, gz); if (L > 1) { gx /= L; gz /= L; }
      m.move(gx, gz, sp, dt);
      m.stepT -= dt * Math.hypot(h.vel.x, h.vel.z); if (m.stepT <= 0) { m.stepT = 1.5; env.step && env.step(pos); }   // you can hear them coming
      if (!faceP) { h.aiming = damp(h.aiming, m.state === 'hunt' ? 0.6 : 0, 5, dt); h.aimPitch = damp(h.aimPitch, 0, 5, dt); if (Math.hypot(h.vel.x, h.vel.z) > 0.4) h.yaw = dampAngle(h.yaw, Math.atan2(h.vel.x, h.vel.z), 7, dt); }
      m.pose(dt, time); this.markPos(m, time);
    }
    // their light shots, and your spores
    let k = 0;
    for (const s of this.shots) {
      s.life -= dt; s.p.addScaledVector(s.v, dt); s.m.position.copy(s.p); let gone = s.life <= 0 || s.p.y < 0.02 || World.wallAt(s.p.x, s.p.z);
      if (!gone && s.mine) { for (const m of this.list) { if (m.dizzy > 0) continue; if (Math.hypot(m.pos.x - s.p.x, m.pos.z - s.p.z) < 0.5 && s.p.y < 1.9) { const sneak = m.state !== 'hunt'; m.hit(s.dmg * (sneak ? 1.6 : 1), s.p, env); m.stun = Math.max(m.stun, 0.5); if (m.dizzy <= 0) { m.state = 'hunt'; m.seenK = 1; m.last = new V3(P.x, 0, P.z); } env.landed && env.landed(m, s.p, sneak); gone = true; break; } } }
      else if (!gone && env.alive && Math.hypot(P.x - s.p.x, P.z - s.p.z) < env.r && Math.abs(s.p.y - (P.y + 0.45)) < 0.75) { env.hurt(s.dmg, s.p); gone = true; }
      if (gone) { this.scene.remove(s.m); env.sparkles.burst(s.p, s.col, 5, 2, 0.12, 0.25); continue; }
      if (Math.random() < dt * 30) env.sparkles.emit(s.p.x, s.p.y, s.p.z, 0, 0, 0, s.col, s.mine ? 0.16 : 0.12, 0.18, 0);
      this.shots[k++] = s;
    }
    this.shots.length = k;
  },
  markPos(m, time) {
    const show = m.state === 'hunt' || m.state === 'search'; m.mark.visible = show;
    if (show) { m.mark.material.map = markTex()[m.state === 'hunt' ? 0 : 1]; m.mark.position.set(m.pos.x, 2.65 + Math.sin(time * 5) * 0.05, m.pos.z); }
  }
};

// ------------------------------------------------------------------ you, as a creature
const Rev = {
  me: null, form: null, scene: null, atkCd: 0, hopPh: 0, wasAir: false, hideT: 0, face: null, faceT: 0, calmT: 0,
  setup(scene, formId) {
    this.clear(); this.scene = scene; const f = this.form = revForm(formId);
    const me = this.me = new Creature(f.id, new V3(), { theme: { id: '' }, hpMul: 1, dmgMul: 1, spdMul: 1 }, mulberry32(f.id.length * 31 + 7), false, false);
    me.ctrl = true; me.bar.visible = false; me.scale = me.scale * 1.15; if (f.stealth) me.vis = 0.42; scene.add(me.root);
    this.atkCd = 0; this.hideT = 0; this.face = null; this.faceT = 0; this.calmT = 0; this.wasAir = false;
  },
  clear() { if (this.me && this.me.root.parent) this.me.root.parent.remove(this.me.root); this.me = null; },
  pivot() { return this.form && this.form.fly ? 1.85 : this.form && this.form.id === 'chub' ? 1.7 : 1.3; },
  chest(hero) { return new V3(hero.pos.x, hero.pos.y + (this.form.fly || 0), hero.pos.z); },
  update(dt, time, hero, env) {
    const me = this.me; if (!me) return; const f = this.form;
    this.atkCd -= dt; this.hideT -= dt; this.faceT -= dt; this.calmT += dt;
    const v = Math.hypot(hero.vel.x, hero.vel.z); me.t += dt; me.moveAmt = damp(me.moveAmt, clamp(v / 4, 0, 1), 8, dt);
    let y = hero.pos.y;
    if (me.def.move === 'hop') { if (v > 0.6 && hero.pos.y <= 0.02) { this.hopPh += dt * 7; const k = Math.abs(Math.sin(this.hopPh)); y += k * 0.3; me.squash = k < 0.2 ? 0.3 : damp(me.squash, 0, 12, dt); me.air = k > 0.3; } else { me.squash = damp(me.squash, 0, 8, dt); me.air = hero.pos.y > 0.05; } }
    else me.air = hero.pos.y > 0.05;
    if (f.fly) y += f.fly + Math.sin(time * 2.2) * 0.1;
    if (env.ko) { me.root.rotation.z = damp(me.root.rotation.z, 1.2, 3, dt); if (Math.random() < dt * 8) { const a = time * 5 + Math.random() * 6; env.sparkles.emit(hero.pos.x + Math.cos(a) * 0.4, 1.1, hero.pos.z + Math.sin(a) * 0.4, 0, 0.1, 0, '#ffe68a', 0.15, 0.5, 0); } }
    else me.root.rotation.z = damp(me.root.rotation.z, 0, 6, dt);
    const want = this.faceT > 0 && this.face != null ? this.face : hero.yaw; me.yaw = dampAngle(me.yaw, want, this.faceT > 0 ? 20 : 12, dt);
    me.attackAnim = damp(me.attackAnim, 0, 5, dt); me.pop = damp(me.pop, 0, 8, dt);
    me.root.position.set(hero.pos.x, y, hero.pos.z); me.root.rotation.y = me.yaw; if (me.shadow) { const sc = me.scale * (1 + me.pop) * (1 + me.attackAnim * 0.12); me.shadow.position.y = (0.02 - y) / sc; me.shadow.scale.setScalar(me.def.r * 1.15 * clamp(1 - y / 5, 0.45, 1)); } me.root.scale.setScalar(me.scale * (1 + me.pop) * (1 + me.attackAnim * 0.12));
    if (f.stealth) me.vis = damp(me.vis, this.hideT > 0 ? 0.16 : 0.42, 4, dt);
    me.anim(dt, me.t);
    if (this.hideT > 0 && Math.random() < dt * 14) env.sparkles.emit(hero.pos.x + (Math.random() - 0.5) * 0.8, y + Math.random() * me.h, hero.pos.z + (Math.random() - 0.5) * 0.8, 0, 0.4, 0, '#c8f0ff', 0.14, 0.5, 0);
    // landing on a hunter after a jump squashes the fight out of them
    const air = hero.pos.y > 0.35; if (this.wasAir && !air && !f.fly) { const hits = Hunt.strike(hero.pos, me.yaw, 1.25, Math.PI, f.bite * 1.6, env.hunt); if (hits.length) env.stomped(hits); }
    this.wasAir = air;
  },
  visibility() { return (this.hideT > 0 ? 0.2 : 1) * (this.form.stealth ? 0.5 : 1); },
  attack(yaw, aimPoint, hero, env) {
    if (this.atkCd > 0 || !this.me) return false; const f = this.form, me = this.me;
    this.atkCd = f.spit ? 0.42 : f.id === 'chub' ? 0.7 : 0.5; this.face = yaw; this.faceT = 0.35; me.attackAnim = 1; this.calmT = 0;
    if (f.spit) { const from = new V3(hero.pos.x, hero.pos.y + 0.95, hero.pos.z).addScaledVector(_hv.set(Math.sin(yaw), 0, Math.cos(yaw)), 0.4), dir = aimPoint.clone().sub(from).normalize(); Hunt.shoot(from, dir, 17, f.bite, '#a8ff7a', true, 0.14); env.spit(from); return true; }
    env.lunge(yaw, f.fly ? 11 : 9);
    setTimeout(() => { if (!this.me) return; const hits = Hunt.strike(hero.pos, yaw, f.reach, f.wide ? 1.25 : 0.85, f.bite, env.hunt); env.bit(hits); }, 90);
    return true;
  },
  roar(hero, env) {
    const f = this.form, R = f.slam ? 8 : 6, n = Hunt.roar(hero.pos, R, f.slam ? 16 : 6, f.slam ? 2.8 : 2.2, env.hunt); this.calmT = 0;
    Hunt.noise(hero.pos, 16); return { R, n };
  },
  hide() { this.hideT = 6; for (const m of Hunt.list) if (m.dizzy <= 0) { m.seenK = 0; if (m.state === 'hunt') { const g = m.last ? m.last.clone().add(new V3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6)) : m.pos.clone(); Hunt.goTo(m, g, true); } } }
};
