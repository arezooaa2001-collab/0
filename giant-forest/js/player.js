'use strict';
/* ---------- the player: a person with an axe, or later a small monster with claws and a jelly gun ---------- */
const In = { x: 0, y: 0, run: false, jump: false, crouch: false, fire: false, dx: 0, dy: 0 };
const Player = (() => {
  const P = { pos: new THREE.Vector3(START.x, 0, START.z), vel: new THREE.Vector3(), yaw: 2.4, face: 2.4, pitch: -.04, speed: 0, stam: 1, tired: false, air: false, vy: 0, crouch: false, hidden: false, cover: 0, swing: 0, first: false, dist: 4.2, form: 'human', weapon: 'claw', cd: 0, target: null, near: null };
  const vm = new THREE.Group(); let vmTool, vmKind, holdKind, stepT = 0, hideT = 0;
  G.player = P;
  function dress() { if (P.mon) { Chars.hold(P.mon, null); Chars.free(P.mon); } P.mon = Chars.monster({ ...Chars.CUTE[0], h: 1.7, det: 1.2 }); P.mon.root.visible = P.form === 'monster'; scene.add(P.mon.root); holdKind = ''; }
  function init() {
    P.body = Chars.human({ style: 'short', hair: '#5a321a', skin: '#f2c39b', shirt: '#2f9ad8', shirt2: '#1f78b0', pants: '#4a5a78', scarf: '#ffcf4a', shoes: '#7a4a26' }); scene.add(P.body.root);
    P.dress();
    const arm = mesh([paint(Caps(.055, .34, 10), '#2f9ad8', { r: [Math.PI / 2, 0, 0], p: [0, 0, .24] }), paint(Ball(.07, 12, 9), '#f2c39b', { p: [0, 0, 0] })], toonMat, false); vm.add(arm); vm.visible = false; G.cam.add(vm); scene.add(G.cam);
  }
  const tool = k => k === 'axe' ? Tools.axe(G.axe) : k === 'hammer' ? Tools.hammer() : k === 'lantern' ? Tools.lantern() : k === 'gun' ? Tools.blaster() : null;
  function equip() {
    const k = P.form === 'monster' ? (P.weapon === 'gun' ? 'gun' : '') : G.slot + (G.slot === 'axe' ? G.axe : ''); if (k === holdKind) return; holdKind = k; const n = k.replace(/\d/, ''); if (P.form === 'monster') { const t = tool(n); Chars.hold(P.mon, t); if (t) { t.scale.setScalar(.62); t.rotation.set(Math.PI / 2, 0, 0); t.position.set(0, -.2, .03); } } else Chars.hold(P.body, tool(n));
    if (vmTool) vm.remove(vmTool); vmTool = P.form === 'human' ? tool(n) : null; if (vmTool) { vmTool.traverse(m => { m.castShadow = m.receiveShadow = false; }); vmTool.rotation.set(n === 'lantern' ? 0 : -.25, 0, 0); if (n !== 'lantern') vmTool.rotation.y = Math.PI; vm.add(vmTool); }
  }
  /** trunks and walls push back */
  function bump(p, r) { World.eachTree(p.x, p.z, 3, t => { if (t.live && t.live.phase !== 'stand') return; const R = (t.cut ? t.r * .9 : t.r) + r; if (t.cut && p.y > t.y + .7) return; const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || .01; if (d < R) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); } }); Build.collide(p, r, p.y); }
  function find() {
    P.target = null; P.near = null; if (G.mode !== 'play') return; P.near = People.nearest(P.pos, 3.6); if (G.slot !== 'axe') return; let best = 9; World.eachTree(P.pos.x, P.pos.z, 3.8, t => { if (t.cut) return; const d = Math.hypot(t.x - P.pos.x, t.z - P.pos.z) - t.r, a = Math.abs(angDiff(P.yaw, Math.atan2(t.x - P.pos.x, t.z - P.pos.z))); if (d < 1.95 && (a < 1.05 || d < .7)) { const s = d + a; if (s < best) { best = s; P.target = t; } } });
  }
  function act(dt) {
    P.cd -= dt; if (P.swing > 0) {
      const o = P.swing, mon = P.form === 'monster'; P.swing += dt / (mon ? .5 : [.68, .6, .52][G.axe]); if (o < .53 && P.swing >= .53) {
        if (mon) Hunt.claw(); else if (G.slot === 'axe') { if (P.target) { Fell.hit(P.target, P.pos, [1, 1.7, 2.8][G.axe], 'player'); G.shake = Math.max(G.shake, .13); G.stats.hits++; } else Snd.claw(P.pos); }
        else if (G.slot === 'hammer') { let s = null, bd = 9; for (const q of Build.list) { const d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z) - q.d.r; if (d < 1.4 && d < bd && Math.abs(angDiff(P.yaw, Math.atan2(q.x - P.pos.x, q.z - P.pos.z))) < 1.2) { bd = d; s = q; } } if (s) { s.knock = (s.knock || 0) + 1; s.shake = .4; Snd.hammer(s); if (s.knock >= 3) { const w = Math.floor(s.d.w * .6), c = Math.floor(s.d.c * .6); Build.remove(s); G.addWood(w); if (c) G.addCoins(c); UI.toast(`${s.d.name} را برداشتی و ${fa(w)} چوب پس گرفتی`, 'wood'); } else UI.toast(`${fa(3 - s.knock)} ضربه‌ی دیگر تا برداشتنِ ${s.d.name}`); } }
      } if (P.swing >= 1) P.swing = 0;
    } else if (In.fire && P.cd <= 0) {
      if (P.form === 'monster') { if (P.weapon === 'gun') { P.cd = .34; Hunt.shoot(); } else { P.swing = .001; Snd.claw(P.pos); } }
      else if (Build.ghost) { if (!In.held) { Build.place(); P.cd = .3; } }
      else if (G.slot === 'axe' || G.slot === 'hammer') { if (P.target) P.face = Math.atan2(P.target.x - P.pos.x, P.target.z - P.pos.z); P.swing = .001; }
      else if (G.slot === 'lantern' && !In.held) { G.lantern = !G.lantern; Snd.ui(); P.cd = .3; } In.held = true;
    } if (!In.fire) In.held = false;
  }
  function update(dt) {
    const mon = P.form === 'monster', s = 2.3; P.yaw -= In.dx * s; P.pitch = clamp(P.pitch - In.dy * s, -1.15, 1.2); In.dx = In.dy = 0; equip();
    if (G.menu === 'chat') { In.x = In.y = 0; In.fire = false; }
    let mx = In.x, my = In.y, l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; l = 1; } P.crouch = In.crouch && !mon && !P.air; const boots = G.gear.has('boots');
    const wantRun = (In.run || (G.touch && l > .93)) && l > .1 && !P.crouch, run = wantRun && !P.tired; if (run && !mon) { P.stam -= dt / (boots ? 13 : 8); if (P.stam <= 0) { P.stam = 0; P.tired = true; } } else { P.stam = Math.min(1, P.stam + dt / 5); if (P.stam > .3) P.tired = false; }
    const wet = P.pos.y < -.15, top = (mon ? (run ? 7.6 : 5.2) : P.crouch ? 2 : run ? (boots ? 8.3 : 7.3) : 4.3) * (wet ? .55 : 1) * (P.swing && !mon ? .35 : 1) * l; const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), vx = (sy * my - cy * mx) / (l || 1) * top, vz = (cy * my + sy * mx) / (l || 1) * top;
    P.vel.x = damp(P.vel.x, vx, P.air ? 3 : 12, dt); P.vel.z = damp(P.vel.z, vz, P.air ? 3 : 12, dt); const ox = P.pos.x, oz = P.pos.z; P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; bump(P.pos, .34); const lim = HALF - 62; P.pos.x = clamp(P.pos.x, -lim, lim); P.pos.z = clamp(P.pos.z, -lim, lim); if (groundY(P.pos.x, P.pos.z) < -1.05) { P.pos.x = ox; P.pos.z = oz; } P.speed = Math.hypot(P.pos.x - ox, P.pos.z - oz) / (dt || 1);
    const gy = Math.max(groundY(P.pos.x, P.pos.z), -.95); if (In.jump && !P.air) { P.vy = mon ? 7.4 : 6.2; P.air = true; Snd.step(P.pos); } In.jump = false; if (P.air) { P.vy -= 17 * dt; P.pos.y += P.vy * dt; if (P.pos.y <= gy) { P.pos.y = gy; P.air = false; Snd.step(P.pos); if (P.vy < -7) Fx.dust(P.pos, .4, 5); } } else P.pos.y = P.pos.y - gy > .7 ? (P.air = true, P.vy = 0, P.pos.y) : damp(P.pos.y, gy, 22, dt);
    if (P.speed > .5 && !P.air && (stepT += P.speed * dt) > (P.crouch ? 1.3 : 2.1)) { stepT = 0; if (!P.crouch) Snd.step(P.pos, wet); if (run) Fx.dust(P.pos, .2, 1, '#d8c79c', .4, 1); }
    find(); act(dt); const aim = mon && P.weapon === 'gun'; if (P.swing || aim || P.first || Build.ghost) P.face = dampAng(P.face, P.target && P.swing ? Math.atan2(P.target.x - P.pos.x, P.target.z - P.pos.z) : P.yaw, 14, dt); else if (l > .1) P.face = dampAng(P.face, Math.atan2(vx, vz), 11, dt);
    if ((hideT -= dt) < 0) { hideT = .15; const c = P.cover = mon ? 0 : Build.cover(P.pos), bush = Build.camo(P.pos) || (P.crouch && World.bushes.some(b => Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < b.r * .8)); P.hidden = !mon && (bush || c >= .8 || (c >= .66 && P.crouch)) && P.speed < 5; } if (Build.ghost) Build.aim(P.pos, P.yaw);
    show(dt, run, aim);
  }
  function show(dt, run, aim) {
    const mon = P.form === 'monster', c = mon ? P.mon : P.body, close = P.first && !mon || P.camD < .95; P.body.root.visible = !mon && !close; P.mon.root.visible = mon && !close; c.root.position.copy(P.pos); c.root.rotation.y = P.face;
    Chars.anim(c, dt, { speed: P.speed, run, crouch: P.crouch, air: P.air, act: P.swing ? (mon ? 'claw' : 'chop') : aim ? 'aim' : P.act, u: P.swing, pitch: P.pitch, lookX: P.swing ? 0 : -P.pitch * .5, lookY: P.act ? undefined : clamp(angDiff(P.face, P.yaw), -.8, .8) });
  }
  const eye = new THREE.Vector3(), dir = new THREE.Vector3();
  function camera(dt) {
    const c = G.cam, mon = P.form === 'monster', H = mon ? 1.75 : P.crouch ? 1.05 : 1.58; P.h = damp(P.h ?? H, H, 9, dt); const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), cp = Math.cos(P.pitch), sp = Math.sin(P.pitch); dir.set(sy * cp, sp, cy * cp); const fov = 62 + (P.speed > 5.5 ? 6 : 0) + (G.touch && innerWidth < innerHeight ? 8 : 0); if (Math.abs(c.fov - fov) > .1) { c.fov = damp(c.fov, fov, 5, dt); c.updateProjectionMatrix(); }
    const ch = G.chatWith; vm.visible = false; const eyes = P.first && !mon && !(ch && G.menu === 'chat'); U.fade.value = eyes ? 0 : 3.4; U.duck.value = eyes ? 0 : 1;
    if (ch && G.menu === 'chat' && dist2(ch.pos, P.pos) < 7) { // over-the-shoulder view of a conversation
      const a = Math.atan2(ch.pos.x - P.pos.x, ch.pos.z - P.pos.z), h = ch.body.tall || 1.7, wide = innerWidth > 820; eye.set(ch.pos.x - Math.sin(a + .42) * 2.35, ch.pos.y + h * .92, ch.pos.z - Math.cos(a + .42) * 2.35); c.position.lerp(eye, 1 - Math.exp(-6 * dt)); _m.lookAt(c.position, _v.set(ch.pos.x, ch.pos.y + h * (wide ? .8 : .28), ch.pos.z), UP); _q.setFromRotationMatrix(_m); c.quaternion.slerp(_q, 1 - Math.exp(-8 * dt)); P.camD = 3; P.blend = 1; return;
    }
    if (P.first && !mon) { P.camD = 0; c.position.set(P.pos.x, P.pos.y + P.h + .06 + Math.sin(P.body.ph * 2) * .03 * clamp(P.speed / 4), P.pos.z).addScaledVector(_v.set(sy, 0, cy), .08); c.lookAt(eye.copy(c.position).add(dir)); vm.visible = !Build.ghost; const u = P.swing, k = u ? Chars.swingK(u) : -.0, w = Math.sin(P.body.ph) * clamp(P.speed / 5); vm.position.set(.34 - (u ? (k + 1) * .3 - .1 : 0) + w * .015, -.36 + (u ? .1 - Math.abs(k) * .02 : 0) - Math.abs(w) * .02, -.62); vm.rotation.set(u ? -.35 : .1, u ? -.15 + k * .75 : -.12, u ? .5 + k * .85 : .12); }
    else {
      const off = mon ? .75 : .62, D = (mon ? 4.7 : P.crouch ? 3.5 : 4.3) * (Build.ghost ? 1.35 : 1); eye.set(P.pos.x - cy * off, P.pos.y + P.h + .12, P.pos.z + sy * off); let d = D; for (let s = .3; s <= D; s += .22) { const x = eye.x - dir.x * s, y = eye.y - dir.y * s, z = eye.z - dir.z * s; let hit = y < groundY(x, z) + .22; if (!hit) World.eachTree(x, z, 2, t => { if (!t.cut && Math.hypot(t.x - x, t.z - z) < t.r + .16) hit = true; }); if (!hit) for (const b of Build.list) if (Math.abs(b.x - x) < b.d.r + 1 && Math.abs(b.z - z) < b.d.r + 1) { _v.set(x, y, z); if (Build.collide(_v, .14, y)) { hit = true; break; } } if (hit) { d = Math.max(.35, s - .3); break; } }
      P.camD = P.camD === undefined ? d : d < P.camD ? damp(P.camD, d, 26, dt) : damp(P.camD, d, 5, dt); c.position.copy(eye).addScaledVector(dir, -P.camD); c.lookAt(eye.add(dir));
    }
    if (G.shake > .003 && !calmMotion) { const k = G.shake * .22; c.position.x += rnd(-k, k); c.position.y += rnd(-k, k); c.rotation.z += rnd(-k, k) * .08; } G.shake = damp(G.shake, 0, 5, dt);
  }
  Object.assign(P, { init, dress, update, camera, show, equip, look: (yaw, pitch) => { P.yaw = P.face = yaw; P.pitch = pitch; }, refresh: () => { holdKind = ''; } }); return P;
})();

/* ---------- caught by the giant, and life as his little helper ---------- */
const Hunt = (() => {
  const shots = []; const H = { t: 0, left: 0, total: 0, got: 0, time: 0 }; let geo, mat;
  G.caught = () => {
    if (G.mode !== 'play') return; if (document.pointerLockElement) document.exitPointerLock(); UI.close(true); Build.cancel(); G.mode = 'caught'; H.t = 0; H.pop = false; Player.act = 'held'; Player.swing = 0; Snd.squeak(Player.pos); UI.title('هیولا گرفتت!', G.scary ? 'چنگالش از تاریکی بیرون آمد...' : 'نترس، فقط قلقلک می‌دهد...', 2.6, true); UI.hud(false); let bn = 99; H.a = .4; for (const a of [.4, -.4, .75, -.75, .1, 1.1, -1.1]) { let n = Math.abs(a) * .5; for (const r of [4, 7, 10, 12.5]) { const y = Giant.yaw + a; World.eachTree(Giant.pos.x + Math.sin(y) * r, Giant.pos.z + Math.cos(y) * r, 3.4, t => { if (!t.cut) n++; }); } if (n < bn) { bn = n; H.a = a; } }
  };
  const hand = new THREE.Vector3();
  function caughtStep(dt) {
    H.t += dt; const t = H.t, g = Giant, P = Player; g.grab = clamp(t / 1.5); g.body.R.hand.getWorldPosition(hand); const a = g.yaw + H.a, R = 12; const k = 1 - Math.exp(-4 * dt); G.cam.position.lerp(_v.set(g.pos.x + Math.sin(a) * R, g.pos.y + 5.4, g.pos.z + Math.cos(a) * R), k); G.cam.lookAt(g.pos.x + Math.sin(g.yaw) * 1.2, g.pos.y + lerp(4.4, 6.4, smooth(t / 1.6)), g.pos.z + Math.cos(g.yaw) * 1.2); U.fade.value = 3.4; U.cut.value = 11.5;
    const f = P.form === 'monster' ? P.mon : P.body; if (t < 3.6) { if (t > .45) P.pos.lerp(_v.set(hand.x, hand.y - 1.3, hand.z), 1 - Math.exp(-14 * dt)); } else { P.vy = (P.vy || 0) - 16 * dt; P.pos.y = Math.max(groundY(P.pos.x, P.pos.z), P.pos.y + P.vy * dt); P.act = P.pos.y > groundY(P.pos.x, P.pos.z) + .2 ? 'held' : 'cheer'; }
    if (t > 1.4 && t < 2.6 && Math.random() < dt * 9) Fx.stars(P.pos, 2, .14); if (t > 2.7 && !H.pop) { H.pop = true; Fx.poof({ x: P.pos.x, y: P.pos.y + 1, z: P.pos.z }, 1.4); Snd.poof(P.pos); P.form = 'monster'; P.vy = 0; P.act = 'held'; UI.title('تو هم هیولا شدی!', 'حالا هیولای کمکیِ غولی', 2.6, true); } if (t > 3.8 && g.state === 'grab') g.act = 'cheer';
    f.root.visible = false; const c = P.form === 'monster' ? P.mon : P.body; c.root.visible = true; c.root.position.copy(P.pos); P.face = Math.atan2(G.cam.position.x - P.pos.x, G.cam.position.z - P.pos.z); c.root.rotation.y = P.face; Chars.anim(c, dt, { act: P.act, speed: 0 }); if (t > 6) start();
  }
  function start() { G.mode = 'monster'; Player.act = null; Player.weapon = 'claw'; Player.refresh(); Player.yaw = Player.face; Player.pitch = -.08; Giant.setState('roam'); Giant.rest(28); Giant.lookX = Giant.lookY = undefined; People.startHunt(); H.total = People.list.length; H.left = H.total; H.got = 0; H.time = 300; UI.title('', ''); UI.hud(true); UI.panelMonster(); UI.toast('آدم‌ها را توی جنگل پیدا کن و بگیر!', 'ok'); }
  function caught(n, byGiant) { if (n.form !== 'human') return; n.transform(); H.left--; if (!byGiant) H.got++; G.shake = .3; UI.toast(byGiant ? `غول ${n.name} را گرفت!` : `${n.name} را گرفتی!`, 'ok'); if (H.left <= 0) setTimeout(() => finish(true), 2600); }
  function finish(all) { if (G.mode !== 'monster') return; G.mode = 'end'; if (document.pointerLockElement) document.exitPointerLock(); const prize = H.got * 6; G.addCoins(prize); Snd.win(); UI.end(all, H, prize); }
  function rebirth() { for (const s of shots) scene.remove(s.m); shots.length = 0; People.endHunt(); Player.form = 'human'; Player.refresh(); Player.pos.set(START.x, groundY(START.x, START.z), START.z); Player.vel.set(0, 0, 0); Player.vy = 0; Player.air = false; Player.look(Math.atan2(-START.x, -START.z), -.04); Player.stam = 1; G.playT = 20; Giant.far(260); Giant.setState('roam'); Giant.grab = 0; G.mode = 'play'; UI.close(true); UI.hud(true); UI.panelMonster(); UI.toast('طلسم شکست! دوباره آدم شدی.', 'ok'); G.save?.(); }
  return Object.assign(H, {
    step: caughtStep, caught, finish, rebirth, start,
    claw() { const P = Player, f = _v.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)), x = P.pos.x + f.x * 1.5, z = P.pos.z + f.z * 1.5; for (let i = 0; i < 9; i++) Fx.pools.star.add({ x: x + rnd(-.8, .8), y: P.pos.y + rnd(.6, 1.7), z: z + rnd(-.8, .8), vx: f.x * 3, vz: f.z * 3, vy: rnd(0, 1.5), life: .35, s: rnd(.06, .12), c: '#fff7c8', floor: -99 }); for (const n of People.list) if (n.form === 'human' && Math.hypot(n.pos.x - x, n.pos.z - z) < 1.9) { caught(n); return; } World.eachTree(x, z, 1.2, t => { if (!t.cut) { Fx.chips({ x, y: P.pos.y + 1.2, z }, { x: -f.x, z: -f.z }, 5); Snd.chop(P.pos, .5); } }); },
    shoot() { const P = Player; geo ||= Ball(.17, 10, 8); mat ||= new THREE.MeshLambertMaterial({ color: '#7dff6a', emissive: '#2f9a2a', transparent: true, opacity: .92 }); const m = new THREE.Mesh(geo, mat); G.cam.getWorldDirection(_v); let pal = null, pa = .13; for (const n of People.list) { if (n.form !== 'human') continue; const q = new THREE.Vector3(n.pos.x, n.pos.y + 1, n.pos.z).sub(G.cam.position), d = q.length(), a = q.angleTo(_v); if (d < 38 && a < pa) { pa = a; pal = n; } } m.position.set(P.pos.x + Math.sin(P.yaw) * .9 - Math.cos(P.yaw) * .35, P.pos.y + 1.25, P.pos.z + Math.cos(P.yaw) * .9 + Math.sin(P.yaw) * .35); // aim at the point under the crosshair
      const to = pal ? new THREE.Vector3(pal.pos.x + Math.sin(pal.yaw) * pal.speed * dist2(pal.pos, P.pos) / 34, pal.pos.y + 1, pal.pos.z + Math.cos(pal.yaw) * pal.speed * dist2(pal.pos, P.pos) / 34) : G.cam.position.clone().addScaledVector(_v, 22), far = to.distanceTo(m.position), aim = to.sub(m.position).normalize().multiplyScalar(34); aim.y += 3.5 * far / 34; scene.add(m); shots.push({ m, v: aim, t: 0 }); Snd.jelly(P.pos); },
    update(dt) {
      if (H.left > 0 && (H.time -= dt) <= 0) finish(false);
      for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i], p = s.m.position; s.t += dt; s.v.y -= 7 * dt; p.addScaledVector(s.v, dt); s.m.scale.set(1, 1 + Math.sin(s.t * 30) * .2, 1); let hit = s.t > 2.5 || p.y < groundY(p.x, p.z); for (const n of People.list) if (n.form === 'human' && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < .75 && p.y > n.pos.y && p.y < n.pos.y + 2) { hit = true; n.jelly = 3.2; n.hearts--; if (!n.bub) { n.bub = new THREE.Mesh(Ball(1.05, 18, 14), new THREE.MeshLambertMaterial({ color: '#8dff7a', emissive: '#1f7a2a', transparent: true, opacity: .42, depthWrite: false })); n.bub.position.y = .95; n.body.root.add(n.bub); } n.bub.visible = true; Snd.splat(p); if (n.hearts <= 0) caught(n); else UI.toast(`${n.name} توی ژله گیر کرد! بدو بگیرش`); break; } if (!hit) World.eachTree(p.x, p.z, 1.6, t => { if (!t.cut && Math.hypot(t.x - p.x, t.z - p.z) < t.r + .1) hit = true; }); if (hit) { Fx.splat(p, '#7dff6a'); if (s.t < 2.4) Snd.splat(p); scene.remove(s.m); shots.splice(i, 1); } }
    }
  });
})();
