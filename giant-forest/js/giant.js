'use strict';
/* ---------- the giant: huge, purple, clumsy, always hungry for cake ---------- */
const Giant = (() => {
  const pos = new THREE.Vector3(BASE.x + 60, 0, BASE.z - 40), g = { pos, yaw: 0, state: 'roam', meter: 0, speed: 0, act: null, u: 0, reveal: 0, seen: 99, t: 0, body: null };
  let tgt = null, cool = 0, topple = 0, smash = 0, senseT = 0, vis = 0, last = new THREE.Vector3(), lureT = 0, roarT = 0, dust = 0;
  const speedNow = () => (G.night > .6 ? 6.5 : 5.9) + Math.min(.6, G.day * .06);
  /* ----- when he comes: the player picks any hour, only nights or only noons. In that time he is sure to come; outside it he sleeps, far away ----- */
  const WINDOW = { any: [0, 1], night: [.7, .97], noon: [.25, .45] }; // parts of the day: 20:00 to 5:00, and 11:00 to 15:00
  let came = false, visitAt = .4, planDay = 0;
  const open = () => { const [a, b] = WINDOW[G.when] || WINDOW.any; return G.time >= a && G.time <= b; };
  /** choose the hour of today's sure visit */
  function plan() { came = false; planDay = G.day; visitAt = G.when === 'any' ? lerp(Math.max(.12, Math.min(.85, G.time + .05)), .93, Math.random() * .8) : 0; }
  function sleep() { const P = G.player.pos; pos.set(P.x > 0 ? -1900 : 1900, 0, P.z > 0 ? -1900 : 1900); setState('away'); g.meter = 0; g.speed = 0; tgt = null; vis = 0; }
  function schedule() {
    if (planDay !== G.day) plan(); const now = open(), P = G.player.pos;
    if (!now) { if (g.state === 'away' || ['chase', 'grab', 'stun'].includes(g.state)) return; if (G.playT < 1 || dist2(pos, P) > World.radius * .8) { if (g.state === 'leave') UI.toast('غول رفت بخوابد. فعلاً خیالت راحت!', 'ok'); sleep(); } else if (g.state !== 'leave') setState('leave'); return; }
    if (g.state === 'away' || g.state === 'leave') { if (g.state === 'away') { const a = G.player.yaw + Math.PI + rnd(-.9, .9), r = 125; pos.set(clamp(P.x + Math.sin(a) * r, -1850, 1850), 0, clamp(P.z + Math.cos(a) * r, -1850, 1850)); } if (G.when !== 'any') came = false; setState('roam'); tgt = null; }
    if (dist2(pos, P) < 20) came = true; if (!came && g.state === 'roam' && G.time >= visitAt && G.playT > 38 && cool <= 0) { setState('come'); if (dist2(pos, P) > 200) far(150), setState('come'); Snd.roar(pos); UI.toast({ any: 'غول بویت را حس کرد و دارد می‌آید!', night: 'شب شد؛ غول بیدار شد و دارد می‌آید!', noon: 'ظهر شد؛ غول بیدار شد و دارد می‌آید!' }[G.when], 'no'); }
  }
  function init() { if (g.body) Chars.free(g.body); g.body = Chars.monster(Chars.GIANT); scene.add(g.body.root); }
  function far(min = 230) { const P = G.player.pos, a = rnd(TAU); pos.set(clamp(P.x + Math.sin(a) * min, -1850, 1850), 0, clamp(P.z + Math.cos(a) * min, -1850, 1850)); g.state = 'roam'; g.meter = 0; tgt = null; g.act = null; g.seen = 99; }
  function look() {
    const P = G.player, d = dist2(pos, P.pos); let range = (G.night > .6 ? 46 : 52) * (P.crouch ? .6 : 1) * (G.gear.has('cloak') ? .7 : 1) * (G.lantern && G.night > .5 ? 1.3 : 1) * (P.speed > 5 ? 1.15 : 1);
    if (d > range || (P.hidden && !(g.state === 'chase' && g.seen < .6 && d < 13))) return 0; const f = Math.abs(angDiff(g.yaw, Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z))); let v = f < 1.15 ? 1 : d < 13 ? .7 : 0; if (!v) return 0;
    if (Build.blocked(pos.x, pos.z, P.pos.x, P.pos.z)) v *= .12; const ux = (P.pos.x - pos.x) / d, uz = (P.pos.z - pos.z) / d; let n = 0; World.eachTree((pos.x + P.pos.x) / 2, (pos.z + P.pos.z) / 2, d / 2, t => { if (t.cut) return; const s = Math.abs((t.x - pos.x) * uz - (t.z - pos.z) * ux); if (s < t.r + .35) n++; }); return v * Math.pow(.74, n) * (1 - d / range * .75);
  }
  let detT = -9, side = 1;
  function walk(x, z, sp, dt, near = 2) {
    const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz); if (d < near) { g.speed = damp(g.speed, 0, 5, dt); return true; } detT -= dt; g.yaw = dampAng(g.yaw, Math.atan2(dx, dz) + (detT > 0 ? side * 1.35 : 0), 2.6, dt); g.speed = damp(g.speed, sp, 2.5, dt); pos.x += Math.sin(g.yaw) * g.speed * dt; pos.z += Math.cos(g.yaw) * g.speed * dt;
    // small trees bend away, big ones in the way get knocked over now and then
    World.eachTree(pos.x, pos.z, 2.6, t => { if (t.cut) return; const ex = t.x - pos.x, ez = t.z - pos.z, q = Math.hypot(ex, ez) || .1; if (topple <= 0 && dist2(pos, G.player.pos) < 110 && g.speed > 2 && Math.abs(angDiff(g.yaw, Math.atan2(ex, ez))) < .9) { topple = g.state === 'chase' ? 5 : 16; Fell.topple(t, { x: ex / q + Math.sin(g.yaw), z: ez / q + Math.cos(g.yaw) }, .5); return; } if (q < 1.5) { pos.x -= ex / q * (1.5 - q) * .6; pos.z -= ez / q * (1.5 - q) * .6; } });
    const s = Build.collide(pos, 2, pos.y + 1); if (s && !(g.state === 'chase' && s.d.cat === 'shelter' && dist2(pos, G.player.pos) < 9)) { // walk around whatever is in the way
      if (detT <= -1.5) side = angDiff(Math.atan2(dx, dz), Math.atan2(s.x - pos.x, s.z - pos.z)) > 0 ? -1 : 1; detT = Math.max(detT, 1); }
    if (s && g.state === 'chase' && smash <= 0 && s.d.cat === 'shelter' && dist2(pos, G.player.pos) < 9 && s.d.hp < 50) { smash = 1.35; g.smashU = .001; s.hp--; s.shake = .5; Snd.thud(s, .6); Fx.chips({ x: s.x, y: s.y + 1.4, z: s.z }, { x: -Math.sin(g.yaw), z: -Math.cos(g.yaw) }, 12); G.shake = .5; if (s.hp <= 0) { Build.remove(s, true); UI.toast(`غول ${s.d.name} را خراب کرد!`, 'no'); } } return false;
  }
  function roam(dt) {
    if (g.wait > 0) { g.wait -= dt; g.act = 'look'; g.speed = damp(g.speed, 0, 5, dt); return; } g.act = null;
    if (!tgt || walk(tgt.x, tgt.z, 3.3, dt, 3) || (g.t += dt) > 45) {
      g.t = 0; if (tgt) g.wait = rnd(1.5, 4); const P = G.player.pos, cage = Build.list.find(s => s.id === 'cage'); if (cage && dist2(cage, pos) < 170 && Math.random() < .55) { tgt = { x: cage.x, z: cage.z }; UI.toast('غول بوی کیک را شنید!', 'ok'); return; }
      const calm = G.playT < 75, a = rnd(TAU), r = calm ? rnd(190, 260) : G.night > .6 ? rnd(28, 85) : rnd(55, 140); tgt = { x: clamp(P.x + Math.sin(a) * r, -1880, 1880), z: clamp(P.z + Math.cos(a) * r, -1880, 1880) };
    }
  }
  const setState = s => { g.state = s; g.t = 0; g.act = null; g.wait = 0; };
  function stun(sec, why) { if (['stun', 'grab', 'caged', 'away'].includes(g.state)) return; setState('stun'); g.stun = sec; g.meter = 0; Snd.thud(pos, 1.1); Fx.dust(pos, 4, 24, '#e8dcb8', 2, 6); G.shake = .8; UI.toast(why, 'ok'); }
  function update(dt) {
    const P = G.player; cool -= dt; topple -= dt; smash -= dt; roarT -= dt; g.reveal -= dt; lureT -= dt; g.u = 0;
    if (G.mode === 'play' && g.state !== 'caged') schedule();
    if (G.mode === 'play' && g.state === 'away') { g.speed = 0; g.meter = 0; U.giant.value.w = 0; draw(dt); return; }
    if (G.mode === 'play' && g.state !== 'caged') {
      const busy = G.menu === 'chat'; senseT -= dt; if (senseT < 0) { senseT = .16; vis = g.state === 'leave' || busy && g.state !== 'chase' ? 0 : look(); } const d = dist2(pos, P.pos);
      if (g.state !== 'stun' && g.state !== 'grab') { g.meter = clamp(g.meter + (vis > .03 ? (vis * 1.15 + .1) * (d < 14 ? 2 : 1) : -.24) * dt); if (vis > .1) { g.seen = 0; last.copy(P.pos); } else g.seen += dt; if (g.meter >= 1 && g.state !== 'chase' && lureT <= 0) { setState('chase'); g.seen = 0; Snd.roar(pos); Snd.alert(); UI.toast('غول تو را دید! بدو قایم شو!', 'no'); g.act = 'roar'; g.hold = 1.1; } }
      switch (g.state) {
        case 'roam': roam(dt); break;
        case 'come': g.act = null; if (walk(P.pos.x, P.pos.z, 5.4, dt, 15) || (g.t += dt) > 70) { came = true; setState('search'); last.set(P.pos.x + rnd(-6, 6), 0, P.pos.z + rnd(-6, 6)); } break;
        case 'leave': { g.act = null; const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z); walk(pos.x + Math.sin(a) * 40, pos.z + Math.cos(a) * 40, 6.4, dt); if ((g.t += dt) > 34) pos.set(P.pos.x + Math.sin(a) * World.radius, 0, P.pos.z + Math.cos(a) * World.radius); break; }
        case 'noise': g.act = null; if (walk(tgt.x, tgt.z, 4.4, dt, 2.2) || (g.t += dt) > 30) { setState('search'); last.set(pos.x, 0, pos.z); } break;
        case 'chase': if (g.hold > 0) { g.hold -= dt; g.speed = damp(g.speed, 0, 6, dt); g.yaw = dampAng(g.yaw, Math.atan2(last.x - pos.x, last.z - pos.z), 6, dt); break; } g.act = 'chase'; if (g.seen < 1.2 && !P.hidden) last.copy(P.pos); if (lureT > 0) { setState('noise'); break; } if (walk(last.x, last.z, speedNow() * (smash > .5 ? .25 : 1), dt, 2.2) || g.seen > 7) { if (g.seen > .8) { setState('search'); g.meter = .45; } } if (roarT < 0 && Math.random() < dt * .3) { roarT = 8; Snd.roar(pos, .7); } if (d < 3.7 && !P.hidden && P.pos.y - pos.y < 3 && cool <= 0) { setState('grab'); G.caught(); } break;
        case 'search': g.t += dt; if (g.t < 1.6 || (g.t % 5) > 2.6) { g.act = 'look'; g.speed = damp(g.speed, 0, 5, dt); } else { g.act = null; if (!g.s || g.t % 5 < .05) g.s = { x: last.x + rnd(-13, 13), z: last.z + rnd(-13, 13) }; walk(g.s.x, g.s.z, 3, dt); } if (g.t > 14) { setState('roam'); tgt = null; UI.toast('غول گمت کرد!', 'ok'); } break;
        case 'stun': g.act = 'dizzy'; g.speed = 0; if (Math.random() < dt * 6) Fx.stars({ x: pos.x, y: pos.y + 9.6, z: pos.z }, 2, .4); if ((g.stun -= dt) <= 0) { setState('roam'); Snd.roar(pos, .6); const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z); tgt = { x: pos.x + Math.sin(a) * 110, z: pos.z + Math.cos(a) * 110 }; } break;
        case 'grab': break;
      }
      if (g.state !== 'stun' && g.state !== 'grab') for (const s of Build.list) { const q = Math.hypot(s.x - pos.x, s.z - pos.z); if (s.id === 'trap' && s.up >= 1 && q < 3.4) { Build.remove(s, true); stun(10, 'غول افتاد توی تله! ده ثانیه وقت داری!'); break; } if (s.id === 'cage' && s.up >= 1 && q < 4.8) { G.winCage(s); break; } }
    } else if (G.mode === 'monster') { // he helps with the hunt
      const n = People.nearest(pos, 400); g.act = null; if (n) { const d = dist2(n.pos, pos); walk(n.pos.x, n.pos.z, 3.1, dt, 3.4); if (d < 3.8 && cool <= 0) { cool = 38; g.act = 'claw'; g.grabU = .001; Hunt.caught(n, true); } if (roarT < 0 && d < 40) { roarT = rnd(9, 16); Snd.roar(pos, .6); g.hold = 1.2; } } else g.act = 'dance'; if (g.hold > 0) { g.hold -= dt; g.act = 'roar'; }
    } else if (g.state === 'caged') g.speed = 0;
    if (g.smashU > 0) { g.smashU += dt / .8; if (g.smashU < 1) { g.act = 'claw'; g.u = g.smashU; } else g.smashU = 0; } if (g.grabU > 0) { g.grabU += dt / .8; if (g.grabU < 1) { g.act = 'claw'; g.u = g.grabU; } else g.grabU = 0; } if (g.state === 'grab') { g.act = 'grab'; g.u = g.grab || 0; }
    if (G.mode !== 'intro') pos.y = damp(pos.y, groundY(pos.x, pos.z), 8, dt); draw(dt);
  }
  function draw(dt) {
    const b = g.body, P = G.player.pos, d = Math.hypot(pos.x - G.cam.position.x, pos.z - G.cam.position.z); b.root.position.copy(pos); b.root.rotation.y = g.yaw; b.root.visible = d < World.radius + 30; const toP = clamp(angDiff(g.yaw, Math.atan2(P.x - pos.x, P.z - pos.z)), -1, 1), hunt = g.state === 'chase' || g.meter > .3;
    Chars.anim(b, dt, { speed: g.speed, act: g.act, u: g.u, lookY: g.lookY ?? (hunt ? toP : undefined), lookX: g.lookX ?? (hunt && d < 30 ? clamp((14 - d) * .05, 0, .6) : undefined), eyeX: g.eyeX ?? (hunt ? toP : Math.sin(G.t * .6) * .5), eyeY: g.eyeY ?? (hunt ? .8 : 0) });
    if (b.stepped && d < 170) { Snd.giantStep(pos); G.shake = Math.max(G.shake, .32 * clamp(1 - d / 60)); if (d < 90) { const s = Math.sin(b.ph) > 0 ? 1 : -1; Fx.dust({ x: pos.x + Math.cos(g.yaw) * s * 1.3, y: pos.y, z: pos.z - Math.sin(g.yaw) * s * 1.3 }, 1, 6, '#d8c79c', 1.3, 3); } }
    U.giant.value.set(pos.x, pos.y, pos.z, g.speed > .3 ? .42 : .25);
  }
  Object.assign(g, { init, update, draw, far, stun, setState, plan, noise(p, r) { if (G.mode !== 'play' || G.playT < 75 || !['roam', 'search'].includes(g.state)) return; const d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d < r * 1.25 && Math.random() < .8) { tgt = { x: p.x + rnd(-9, 9), z: p.z + rnd(-9, 9) }; setState('noise'); } }, lure(p, sec) { if (['stun', 'grab', 'caged', 'away', 'leave'].includes(g.state)) return; lureT = sec; tgt = { x: p.x, z: p.z }; g.meter = Math.min(g.meter, .5); if (g.state !== 'noise') setState('noise'); g.t = 0; } });
  g.rest = s => { cool = s; }; G.noise = g.noise; return g;
})();
