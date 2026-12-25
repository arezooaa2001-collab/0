'use strict';
/* ---------- caught: the giant bites, lets go, and over a day and a half the player slowly turns into a monster ---------- */
const Bite = (() => {
  const H = { t: 0, a: 0, kind: 'bite' }, hand = new THREE.Vector3(), at = new THREE.Vector3(), DAYS = 1.5; let told = 0, fitT = 20, fit = 0;
  const STAGE = [[.12, 'سرت گیج می‌رود... جای گاز غول قلقلک می‌دهد'], [.32, 'چشم‌هایت برق می‌زنند! حالا توی تاریکی بهتر می‌بینی'], [.52, 'ناخن‌هایت بلند شدند! قوی‌تر و تندتر شدی'], [.72, 'شاخ درآوردی! آدم‌ها دارند ازت می‌ترسند'], [.9, 'چیزی نمانده! اگر پادزهر داری، همین حالا بخور']];
  const open = (p, y, r) => { let bn = 99, best = .4; for (const a of [.4, -.4, .75, -.75, .1, 1.1, -1.1, 1.6, -1.6, 2.4, -2.4, 3.1]) { let n = Math.abs(a) * .5; for (const q of [r * .35, r * .6, r * .85, r * 1.05]) World.eachTree(p.x + Math.sin(y + a) * q, p.z + Math.cos(y + a) * q, 3.4, t => { if (!t.cut) n++; }); if (n < bn) { bn = n; best = a; } } return best; };
  const stage = () => { if (document.pointerLockElement) document.exitPointerLock(); UI.close(true); Build.cancel(); UI.hud(false); G.mode = 'caught'; H.t = 0; H.n = 0; Player.swing = 0; Player.vel.set(0, 0, 0); Player.vy = 0; Player.kx = Player.kz = 0; Player.air = Player.glide = Player.hang = false; Player.tumble = 0; In.fire = false; };

  G.caught = () => { if (G.mode !== 'play') return; stage(); H.kind = 'bite'; Player.act = 'held'; Snd.squeak(Player.pos); Snd.scream(Giant.pos, .7); UI.title('غول گرفتت!', G.scary ? 'چنگالش از تاریکی بیرون آمد...' : 'وای! دهانش دارد باز می‌شود...', 2.2, true); H.a = open(Giant.pos, Giant.yaw, 11.5); };

  function body(dt, extra = {}) { const P = Player, c = P.form === 'monster' ? P.mon : P.body; P.body.root.visible = P.form !== 'monster'; if (P.mon) P.mon.root.visible = P.form === 'monster'; c.root.position.copy(P.pos); c.root.rotation.y = P.face; if (P.form !== 'monster') P.morph(extra.k ?? (G.bite ? G.bite.p : 0)); Chars.anim(c, dt, { act: P.act, speed: 0, ...extra }); if (extra.s) c.root.scale.setScalar(c.scale * extra.s); }
  /** the giant lifts you to his face, bites once, puts you down and walks away */
  function bitten(dt) {
    const t = H.t += dt, g = Giant, P = Player, once = (k, at, f) => { if (t >= at && H.n < k) { H.n = k; f(); } }; U.fade.value = 3.4;
    if (t < 4.7) { g.state = 'grab'; g.grab = t < 4 ? clamp(t / 1.5) : clamp(1 - (t - 4) / .7); g.biteU = t > 1.7 && t < 4 ? clamp((t - 1.7) / 2.3) : 0; } else { g.state = 'roam'; g.act = null; g.biteU = 0; const away = Math.atan2(g.pos.x - P.pos.x, g.pos.z - P.pos.z); g.yaw = dampAng(g.yaw, away, 1.8, dt); g.speed = damp(g.speed, 4.4, 2, dt); g.pos.x += Math.sin(g.yaw) * g.speed * dt; g.pos.z += Math.cos(g.yaw) * g.speed * dt; }
    once(1, 1.7, () => { Snd.breath(g.pos, 1); }); once(2, 3, () => { Snd.bite(g.pos); Post.S.hit = 1; if (!calmMotion) U.flash.value = .35; G.shake = 1.1; Fx.stars(P.pos, 16, .2); for (let i = 0; i < 14; i++) Fx.pools.star.add({ x: P.pos.x, y: P.pos.y + 1, z: P.pos.z, vx: rnd(-4, 4), vy: rnd(-1, 4), vz: rnd(-4, 4), life: rnd(.5, 1.1), s: rnd(.08, .2), c: pick(['#b98aff', '#7a3fe0', '#e0c8ff']) }); UI.title('گازت گرفت!', '', 1.6, true); });
    once(3, 4.2, () => { Snd.growl(g.pos, .8); P.vy = 0; P.act = 'held'; }); once(4, 5.3, () => { P.act = 'sit'; UI.title('...و ولت کرد', 'ولی یک چیزی توی بدنت دارد عوض می‌شود', 3, true); Snd.heart(1); });
    if (t < 4.2) { g.body.R.hand.getWorldPosition(hand); if (t > .45) P.pos.lerp(at.set(hand.x + Math.sin(g.yaw) * .3, hand.y - 1.25, hand.z + Math.cos(g.yaw) * .3), 1 - Math.exp(-14 * dt)); } else { const f = Math.max(groundY(P.pos.x, P.pos.z), Build.floorAt(P.pos.x, P.pos.z, P.pos.y)); P.vy -= 15 * dt; P.pos.y += P.vy * dt; if (P.pos.y < f) { if (P.vy < -4) { Snd.thud(P.pos, .4); Fx.dust(P.pos, .7, 10); P.act = 'pain'; } P.pos.y = f; P.vy = 0; } }
    const c = G.cam, big = t < 4.6, a = g.yaw + H.a; if (big) { U.cut.value = 11; at.set(g.pos.x + Math.sin(a) * 11.5, g.pos.y + 5.2 + (t > 1.7 ? 1.2 : 0), g.pos.z + Math.cos(a) * 11.5); c.position.lerp(at, 1 - Math.exp(-4 * dt)); c.lookAt(g.pos.x + Math.sin(g.yaw) * 1.4, g.pos.y + lerp(4.4, 6.9, smooth(t / 1.7)), g.pos.z + Math.cos(g.yaw) * 1.4); H.look = undefined; }
    else { U.cut.value = 3; const q = Math.atan2(P.pos.x - g.pos.x, P.pos.z - g.pos.z) + .35; at.set(P.pos.x + Math.sin(q) * 4.2, P.pos.y + 1.9, P.pos.z + Math.cos(q) * 4.2); at.y = Math.max(at.y, groundY(at.x, at.z) + .5); c.position.lerp(at, 1 - Math.exp(-3.2 * dt)); H.look ??= new THREE.Vector3(g.pos.x, g.pos.y + 6.5, g.pos.z); H.look.lerp(_v.set(P.pos.x, P.pos.y + 1.1, P.pos.z), 1 - Math.exp(-4.5 * dt)); c.lookAt(H.look); }
    wobble(dt); P.face = t < 4.2 ? g.yaw + Math.PI : dampAng(P.face, Math.atan2(c.position.x - P.pos.x, c.position.z - P.pos.z), 5, dt); body(dt, { k: Math.max(G.bite?.p || 0, clamp((t - 3) / 3) * .1), mood: 'scared' });
    if (t > 8) { U.cut.value = 0; const n = (G.bite?.n || 0) + 1; G.bite = { p: Math.min(1, (G.bite?.p || 0) + (n > 1 ? .28 : .02)), n }; told = STAGE.filter(s => s[0] < G.bite.p).length; G.stats.bites = (G.stats.bites || 0) + 1; P.act = null; Player.camD = undefined; Player.look(P.face + Math.PI, -.05); G.mode = 'play'; Giant.setState('roam'); Giant.rest(45); Giant.meter = 0; Giant.leaveNow?.(); UI.hud(true); UI.toast(n > 1 ? 'دوباره گازت گرفت؛ حالا زودتر عوض می‌شوی!' : 'تا یکی دو روز دیگر هیولا می‌شوی! پادزهر جلویش را می‌گیرد', 'no'); G.save?.(); if (!G.touch) G.relock?.(); }
  }
  const wobble = dt => { const c = G.cam; if (G.shake > .003 && !calmMotion) { const k = G.shake * .25; c.position.x += rnd(-k, k); c.position.y += rnd(-k, k); } G.shake = damp(G.shake, 0, 4, dt); };

  /** the change itself: bent double, a burst of dust, and then something else stands up */
  function change() { if (G.mode !== 'play') return; stage(); H.kind = 'change'; G.bite = { p: 1, n: G.bite?.n || 1 }; const P = Player; P.act = 'pain'; P.first = false; const f = groundY(P.pos.x, P.pos.z); if (P.pos.y > f + 1 || P.room) { const m = P.room ? Build.spotOut(P.room, 0) : null; if (m) { P.pos.x = m.x; P.pos.z = m.z; } P.pos.y = groundY(P.pos.x, P.pos.z); } P.dress(true); P.mon.root.visible = false; H.a = open(P.pos, P.face, G.mineBig ? 15 : 6); H.a0 = P.face; UI.title('دارد شروع می‌شود...', '', 2.2, true); Snd.heart(1.2); Snd.breath(P.pos, 1.2); }
  function changing(dt) {
    const t = H.t += dt, P = Player, big = G.mineBig, c = G.cam, once = (k, a, f) => { if (t >= a && H.n < k) { H.n = k; f(); } }; U.fade.value = 3; U.cut.value = big ? 10 : 4;
    if (t < 3 && (H.beat = (H.beat || 0) - dt) < 0) { H.beat = lerp(.62, .22, t / 3); Snd.heart(1); G.shake = Math.max(G.shake, .12 + t * .1); Post.S.hit = .12 * t; Fx.dust(P.pos, .7, 2, G.mineScary ? '#3a3440' : '#c9bcea', .5, 2); }
    once(1, 1.5, () => { Snd.growl(P.pos, 1.2); P.act = 'held'; }); once(2, 2.3, () => { P.act = 'pain'; Snd.scream(P.pos, .8); });
    once(3, 3, () => { P.form = 'monster'; P.act = null; if (!calmMotion) U.flash.value = .7; Post.S.hit = 1; G.shake = 1.4; Snd.boom(P.pos); Fx.dust(P.pos, big ? 4 : 1.6, big ? 44 : 24, G.mineScary ? '#2b2730' : '#a79ad0', big ? 1.9 : 1, big ? 9 : 4); if (big) World.eachTree(P.pos.x, P.pos.z, 6.5, q => { if (!q.cut) Fell.topple(q, { x: q.x - P.pos.x, z: q.z - P.pos.z }, 1); }); Nature.scatter(P.pos); });
    once(4, 4.9, () => { P.act = 'roar'; Snd.roar(P.pos, 1.4); G.shake = 1.2; UI.title('تو هیولا شدی!', big ? 'به بزرگیِ خودِ غول' : 'هیولایی اندازه‌ی آدم', 3, true); });
    { const to = Math.atan2(c.position.x - P.pos.x, c.position.z - P.pos.z); if (t > 2.9 && t < 6.5) P.face = dampAng(P.face, to, t < 3.1 ? 40 : 5, dt); else if (t >= 6.5) P.face = dampAng(P.face, to + Math.PI, 5, dt); }
    const grow = t < 3 ? 1 + .12 * Math.abs(Math.sin(t * 9)) * t / 3 : 0, k = t < 3 ? 0 : clamp((t - 3) / 1.9), s = grow || .28 + .72 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * 24) * .035 * (1 - k); const R = big ? lerp(5, 15, smooth((t - 2.6) / 1.8)) : 5, h = big ? lerp(2, 5, smooth((t - 2.6) / 1.8)) : 1.9, a = H.a0 + H.a + Math.sin(t * .4) * .2;
    at.set(P.pos.x + Math.sin(a) * R, 0, P.pos.z + Math.cos(a) * R); at.y = Math.max(P.pos.y + h, groundY(at.x, at.z) + .6); c.position.lerp(at, 1 - Math.exp(-(t < .1 ? 60 : 3.4) * dt)); c.lookAt(P.pos.x, P.pos.y + (big ? lerp(1.1, 6.2, smooth((t - 3) / 1.6)) : 1.2), P.pos.z); wobble(dt); body(dt, { k: 1, s, hunch: 1, lookX: t > 4.9 ? undefined : .3 });
    if (t > 7.4) { P.mon.root.scale.setScalar(P.mon.scale); U.cut.value = 0; G.bite = null; P.face = P.yaw = Math.atan2(P.pos.x - c.position.x, P.pos.z - c.position.z); Hunt.start(); }
  }

  /** every moment while the poison works */
  function update(dt) {
    const b = G.bite; fit = Math.max(0, fit - dt); if (!b) { told = 0; return; } if (G.mode !== 'play') return; if (G.menu !== 'chat') b.p += dt / 430 / DAYS; if (told < STAGE.length && b.p >= STAGE[told][0]) { UI.title('', ''); UI.toast(STAGE[told][1], 'no'); Snd.heart(1); Snd.growl(Player.pos, .5 + told * .12); fit = 2.4; told++; G.save?.(); }
    if ((fitT -= dt) < 0 && b.p > .2) { fitT = rnd(26, 50) * (1.3 - b.p); fit = 1.8; Snd.heart(.8); if (b.p > .5) Snd.growl(Player.pos, .8); } if (b.p >= 1 && G.menu !== 'end') change();
  }
  return {
    update, change, STAGE, get big() { return H.kind === 'change' && H.t > 2.8 && G.mineBig; }, get pulse() { return fit > 0 ? Math.sin(clamp(fit / 2) * Math.PI) : 0; }, step(dt) { H.kind === 'bite' ? bitten(dt) : changing(dt); },
    /** sleeping makes the hours fly, for the poison too */
    pass(d) { if (G.bite) G.bite.p = Math.min(1, G.bite.p + d / DAYS); }, restore() { told = G.bite ? STAGE.filter(s => s[0] < G.bite.p).length : 0; },
    cure(free) { if (!G.bite) { UI.toast('حالت خوب است؛ پادزهر را نگه دار', 'ok'); return false; } if (!free) { if (G.cure < 1) { UI.toast('پادزهر نداری', 'no'); return false; } G.cure--; } G.bite = null; const p = Player.pos; Snd.fizz(p); Snd.win(); Fx.stars({ x: p.x, y: p.y + 1, z: p.z }, 30, .16); Fx.poof({ x: p.x, y: p.y + 1, z: p.z }, .8); UI.title('خوب شدی!', 'زهرِ گاز غول از بدنت رفت', 3, true); G.xpAdd?.(10); G.save?.(); return true; }
  };
})();
