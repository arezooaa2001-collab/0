import { THREE, G, PI, clamp, angDiff, faNum, fa1 } from './core.js';
import { M } from './materials.js';
import { box, colBox } from './build.js';
import { Pallet } from './logistics.js';
import { PlayerForklift, PlayerCar, boxHit } from './drive.js';
import { Marker } from './missions.js';
import { signBoard } from './zonekit.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';

const _v = new THREE.Vector3();
const say = (t, kind = '', tag = null, d = 3200) => G.ui && G.ui.toast(t, kind, tag, d);
const pay = (n, at) => { if (!G.ui) return; G.ui.addMoney(n, at); Audio.play('coin'); emit.coin(at.x, 1.0, at.z); };

// markers live in the scene, so the zone takes them down with it
function zoneMarker(K, color, scale) {
  const m = new Marker(color, scale); m.g.visible = false;
  (K.disposers || (K.disposers = [])).push(() => m.dispose());
  return m;
}

// ---------------------------------------------------------------------------------------------
// Pallet yard: a forklift for the player, loaded pallets in the store and marked bays to fill.
// Each pallet set down squarely in a bay pays; a full row pays a bonus and new pallets arrive.
// ---------------------------------------------------------------------------------------------
export function forkYard(K, o) {
  const B = K.B;
  const F = new PlayerForklift(K, o.fork[0], o.fork[1], o.fork[2]);
  K.jobPallets = [];
  const srcs = o.sources.map(([x, z, ry]) => ({ x, z, ry }));
  for (const s of srcs) {
    const p = new Pallet(K.group, s.kind || 'crate', s.x, s.z, s.ry, 8); K.jobPallets.push(p);
    // painted bay in the store
    floorFrame(B, s.x, s.z, s.ry, 0xf2b705);
  }
  // delivery bays: a coloured frame on the floor that turns green when filled
  const bays = o.bays.map(([x, z, ry]) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x38e1ff, transparent: true, opacity: 0.85, depthWrite: false });
    mat.userData.own = true;
    const geo = new THREE.RingGeometry(0.62, 0.74, 4, 1); geo.rotateZ(PI / 4); geo.rotateX(-PI / 2); geo.scale(1.15, 1, 1.35);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, 0.035, z); m.rotation.y = ry; m.renderOrder = 3; K.add(m);
    return { x, z, ry, pal: null, mat };
  });
  signBoard(K, ['انبار پالت', 'با لیفتراک پالت‌ها را به جایگاه‌های آبی ببر'], o.sign[0], o.sign[1], o.sign[2], 5.2, 1.7, { bg: '#0d3b66', y: 1.2 });
  const mk = zoneMarker(K, 0x38e1ff, 0.9);
  let resetT = -1, firstRide = true;
  const target = () => {
    if (!F.player) return null;
    if (F.F.load) { const b = bays.filter((b) => !b.pal).sort((a, b) => dist(a) - dist(b))[0]; return b ? { x: b.x, z: b.z, y: 0 } : null; }
    const free = K.jobPallets.filter((p) => !p.onForks && !bays.some((b) => b.pal === p));
    free.sort((a, b) => dist(a.group.position) - dist(b.group.position));
    const p = free[0]; return p ? { x: p.group.position.x, z: p.group.position.z, y: p.height } : null;
  };
  const dist = (q) => Math.hypot(q.x - F.g.position.x, q.z - F.g.position.z);
  F.target = () => { const t = target(); if (!t) return null; return { x: t.x, y: 1.2, z: t.z, d: dist(t) }; };
  F.onEnter = () => {
    G.ui && G.ui.driveHud(true, 'fork');
    if (firstRide) { firstRide = false; say('چنگال را پایین بیاور، زیر پالت ببر و با دکمه «بالا» برش دار. در جایگاه آبی، چنگال را تا زمین پایین بیاور.', 'radio', 'لیفتراک', 8000); }
  };
  F.onExit = () => { G.ui && G.ui.driveHud(false); mk.g.visible = false; };
  F.onPick = (pal) => { for (const b of bays) if (b.pal === pal) { b.pal = null; b.mat.color.setHex(0x38e1ff); } };
  F.onDrop = (pal) => {
    const P = pal.group.position;
    for (const b of bays) {
      if (b.pal) continue;
      const err = Math.abs(angDiff(pal.group.rotation.y, b.ry));
      if (Math.hypot(P.x - b.x, P.z - b.z) < 0.8 && Math.min(err, PI - err) < 0.5) {
        b.pal = pal; b.mat.color.setHex(0x3ddc84);
        if (!pal.paid) { pal.paid = true; pay(90, P); say('پالت سر جایش نشست! +۹۰ سکه', 'good', 'لیفتراک', 2600); }
        if (bays.every((q) => q.pal)) {
          setTimeout(() => { if (!G.ui) return; G.ui.addMoney(220, F.g.position); Audio.play('big'); G.ui.big('انبار مرتب شد!', 'پاداش راننده لیفتراک: +۲۲۰ سکه'); emit.confetti(F.g.position.x, 3, F.g.position.z); }, 900);
          resetT = 35;
        }
        return;
      }
    }
    say('پالت گذاشته شد؛ ولی جایگاهش آن یکی است (کادر آبی).', '', null, 2600);
  };
  // new stock: pallets go back to the store once the bays are full
  const restock = () => {
    for (let i = 0; i < K.jobPallets.length; i++) {
      const p = K.jobPallets[i], s = srcs[i];
      if (p.onForks) return false;
      if (boxHit(s.x, s.z, s.ry, 0.5, 0.6, 0, 1.5, null, (c) => c === p.col)) return false;
    }
    K.jobPallets.forEach((p, i) => {
      const s = srcs[i];
      p.ground(false); p.group.position.set(s.x, 0, s.z); p.group.rotation.set(0, s.ry, 0); p.ground(true);
      p.paid = false;
      while (p.n < 8) p.add();
    });
    for (const b of bays) { b.pal = null; b.mat.color.setHex(0x38e1ff); }
    if (F.player || dist(G.player.pos) < 40) say('پالت‌های تازه به انبار رسید. دوباره جابه‌جا کن!', 'radio', 'لیفتراک', 4200);
    return true;
  };
  K.anim.push((dt) => {
    if (resetT > 0) { resetT -= dt; if (resetT <= 0 && !restock()) resetT = 5; }
    const t = F.player ? target() : null;
    mk.g.visible = !!t;
    if (t) { mk.at(t.x, 0, t.z, F.F.load ? 1.4 : t.y + 1.0); mk.update(dt, false); }
  });
  return F;
}
function floorFrame(B, x, z, ry, color) {
  const c = Math.cos(ry), s = Math.sin(ry), mat = M.lineYellow;
  for (const [lx, lz, w, d] of [[0.62, 0, 0.06, 1.42], [-0.62, 0, 0.06, 1.42], [0, 0.71, 1.3, 0.06], [0, -0.71, 1.3, 0.06]]) box(B, mat, w, 0.01, d, x + lx * c + lz * s, 0.025, z - lx * s + lz * c, ry, { cast: false });
}

// ---------------------------------------------------------------------------------------------
// Checkpoint race for the player's car: drive through the start gate, then every glowing gate in
// order. Pays by time; a new best time pays extra.
// ---------------------------------------------------------------------------------------------
let ringGeo = null;
export function raceCar(K, o) {
  const car = new PlayerCar(K, o.car[0], o.car[1], o.car[2], o.color || 0xd21f2b);
  (K.vehicles || (K.vehicles = [])).push({ g: car.g, len: 2.4, hw: 1.0 });
  const pts = o.gates, par = o.par, key = K.def.id;
  if (!ringGeo) { ringGeo = new THREE.TorusGeometry(3.0, 0.2, 8, 36); ringGeo.userData.shared = true; }
  const mkRing = (color, op) => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.material.userData.own = true; m.visible = false; m.renderOrder = 5; K.add(m); return m;
  };
  const cur = mkRing(0xffc21a, 0.95), nxt = mkRing(0x38e1ff, 0.4);
  const beam = zoneMarker(K, 0xffc21a, 1.4);
  const R = { on: false, i: 0, t: 0 };
  car.gates = pts; car.race = R;
  const place = (m, i) => {
    const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)];
    const dx = (q[0] - r[0]) || 0.001, dz = q[1] - r[1];
    m.position.set(p[0], 3.25, p[1]); m.rotation.set(0, Math.atan2(dx, dz), 0);
  };
  const dist = (p) => Math.hypot(p[0] - car.g.position.x, p[1] - car.g.position.z);
  const hud = () => G.ui && G.ui.race(R.on ? { t: R.t, i: R.i, n: pts.length - 1, best: (G.save.best || {})[key] } : null);
  const stop = (msg) => { R.on = false; hud(); if (msg) say(msg, '', null, 3000); };
  car.target = () => {
    if (!car.player) return null;
    const p = pts[R.on ? R.i : 0];
    return { x: p[0], y: 3, z: p[1], d: dist(p) };
  };
  car.onEnter = () => {
    G.ui && G.ui.driveHud(true, 'car');
    const best = (G.save.best || {})[key];
    say('از دروازهٔ زرد رد شو تا مسابقه شروع شود!' + (best ? ' رکورد تو: ' + fa1(best) + ' ثانیه' : ''), 'radio', 'مسابقه', 6000);
  };
  car.onExit = () => { G.ui && G.ui.driveHud(false); if (R.on) stop('مسابقه نیمه‌کاره ماند.'); cur.visible = nxt.visible = false; beam.g.visible = false; };
  K.anim.push((dt) => {
    const show = !!car.player;
    cur.visible = show; nxt.visible = show && R.on && R.i < pts.length - 1; beam.g.visible = show;
    if (!show) return;
    const i = R.on ? R.i : 0;
    place(cur, i); if (nxt.visible) place(nxt, i + 1);
    cur.scale.setScalar(1 + Math.sin(G.t * 5) * 0.04);
    beam.at(pts[i][0], 0, pts[i][1], 6.8); beam.update(dt, false);
    if (R.on) {
      R.t += dt; hud();
      if (R.t > par * 3) { stop('وقت مسابقه تمام شد. دوباره امتحان کن!'); Audio.play('deny'); return; }
    }
    if (dist(pts[i]) < 4.6) {
      if (!R.on) { R.on = true; R.i = 1; R.t = 0; Audio.play('radio'); say('برو برو برو! از دروازه‌ها به ترتیب رد شو.', 'good', 'مسابقه', 2600); hud(); return; }
      Audio.play('beep'); Audio.play('pickup');
      emit.sparks(pts[i][0], 3, pts[i][1], 10);
      if (R.i >= pts.length - 1) {
        const t = R.t; R.on = false; hud();
        const best = (G.save.best || (G.save.best = {}))[key];
        let money = Math.round(clamp((par * 1.7 - t) * 7, 60, 520) / 10) * 10;
        const record = !best || t < best;
        if (record) { G.save.best[key] = t; if (best) money += 150; }
        G.ui.addMoney(money, car.g.position); Audio.play('big'); emit.confetti(car.g.position.x, 3, car.g.position.z);
        G.ui.big(record ? 'رکورد جدید!' : 'مسابقه تمام شد!', 'زمان: ' + fa1(t) + ' ثانیه، جایزه: ' + faNum(money) + ' سکه');
        G.saveNow && G.saveNow();
      } else R.i++;
    }
  });
  return car;
}
