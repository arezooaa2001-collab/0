'use strict';
/* ---------- the giant: huge, purple, clumsy, always hungry for cake ---------- */
const Giant = (() => {
  const pos = new THREE.Vector3(BASE.x + 60, 0, BASE.z - 40), g = { pos, yaw: 0, state: 'roam', meter: 0, speed: 0, act: null, u: 0, reveal: 0, seen: 99, t: 0, body: null, slow: 1, blind: 0 };
  let tgt = null, cool = 0, jump = 16, topple = 0, smash = 0, senseT = 0, vis = 0, last = new THREE.Vector3(), lureT = 0, roarT = 0, dust = 0, leap = 0, leapT = 6, lx = 0, lz = 0, foot = 1;
  const speedNow = () => (G.night > .6 ? 6.5 : 5.9) + Math.min(.6, G.day * .06) + (G.red || 0) * .55 + (G.shards ? G.shards.length * .04 : 0);
  /* ----- when he comes: the player picks any hour, only nights or only noons. In that time he is sure to come; outside it he sleeps, far away ----- */
  const WINDOW = { any: [0, 1], night: [.7, .97], noon: [.25, .45] }; // parts of the day: 20:00 to 5:00, and 11:00 to 15:00
  let came = false, visitAt = .4, planDay = 0;
  const open = () => { const [a, b] = WINDOW[G.when] || WINDOW.any; return G.time >= a && G.time <= b; };
  /** choose the hour of today's sure visit */
  function plan() { came = false; planDay = G.day; visitAt = G.when === 'any' ? lerp(Math.max(.12, Math.min(.85, G.time + .05)), .93, Math.random() * .8) : 0; }
  function sleep() { const P = G.player.pos; pos.set(P.x > 0 ? -1900 : 1900, 0, P.z > 0 ? -1900 : 1900); setState('away'); g.meter = 0; g.speed = 0; tgt = null; vis = 0; }
  function schedule() {
    if (planDay !== G.day) plan(); const now = open(), P = G.player.pos;
    if (!now) { if (g.state === 'away' || ['chase', 'grab', 'stun', 'slip', 'nap'].includes(g.state)) return; if (G.playT < 1 || dist2(pos, P) > World.radius * .8) { if (g.state === 'leave') UI.toast('غول رفت بخوابد. فعلاً خیالت راحت!', 'ok'); sleep(); } else if (g.state !== 'leave') setState('leave'); return; }
    if (g.state === 'away' || g.state === 'leave') { if (g.state === 'away') { const a = G.player.yaw + Math.PI + rnd(-.9, .9), r = 125; pos.set(clamp(P.x + Math.sin(a) * r, -1850, 1850), 0, clamp(P.z + Math.cos(a) * r, -1850, 1850)); } if (G.when !== 'any') came = false; setState('roam'); tgt = null; }
    if (dist2(pos, P) < 20) came = true; if (!came && g.state === 'roam' && G.time >= visitAt && G.playT > 38 && cool <= 0) { setState('come'); if (Math.random() < .4) stalkT = Math.min(stalkT, 12); if (dist2(pos, P) > 200) far(150), setState('come'); Snd.roar(pos); UI.toast({ any: 'غول بویت را حس کرد و دارد می‌آید!', night: 'شب شد؛ غول بیدار شد و دارد می‌آید!', noon: 'ظهر شد؛ غول بیدار شد و دارد می‌آید!' }[G.when], 'no'); }
  }
  function init() { if (g.body) Chars.free(g.body); g.body = Chars.monster(Chars.GIANT); scene.add(g.body.root); }
  function far(min = 230) { const P = G.player.pos, a = rnd(TAU); pos.set(clamp(P.x + Math.sin(a) * min, -1850, 1850), 0, clamp(P.z + Math.cos(a) * min, -1850, 1850)); g.state = 'roam'; g.quiet = false; g.meter = 0; tgt = null; g.act = null; g.seen = 99; }
  function look() {
    const P = G.player, d = dist2(pos, P.pos); let range = (G.night > .6 ? 46 : 52) * (P.crouch ? .6 : 1) * (G.gear.has('cloak') ? .7 : 1) * (G.lantern && G.night > .5 ? 1.3 : 1) * (P.speed > 5 ? 1.15 : 1);
    if (g.blind > G.t) range *= .3; if (P.pos.y - pos.y > 3 && P.hidden) return 0;
    if (d > range || (P.hidden && !(g.state === 'chase' && g.seen < .6 && d < 13))) return 0; const f = Math.abs(angDiff(g.yaw, Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z))); let v = f < 1.15 ? 1 : d < 13 ? .7 : 0; if (!v) return 0;
    if (Build.blocked(pos.x, pos.z, P.pos.x, P.pos.z, 1.3, P.pos.y)) v *= .12; v *= 1 - .35 * World.WX.mist - .15 * World.WX.rain; const ux = (P.pos.x - pos.x) / d, uz = (P.pos.z - pos.z) / d; let n = 0; World.eachTree((pos.x + P.pos.x) / 2, (pos.z + P.pos.z) / 2, d / 2, t => { if (t.cut) return; const s = Math.abs((t.x - pos.x) * uz - (t.z - pos.z) * ux); if (s < t.r + .35) n++; }); return v * Math.pow(.74, n) * (1 - d / range * .75);
  }
  let detT = -9, side = 1;
  const weak = s => !s.fix && s.d.cat !== 'money' && s.d.hp < 50; // what he is able to break
  function walk(x, z, sp, dt, near = 2) {
    const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz); if (d < near) { g.speed = damp(g.speed, 0, 5, dt); return true; } detT -= dt; g.yaw = dampAng(g.yaw, Math.atan2(dx, dz) + (detT > 0 ? side * 1.35 : 0), 2.6, dt); g.speed = damp(g.speed, sp * g.slow, g.slow < 1 ? 7 : 2.5, dt); pos.x += Math.sin(g.yaw) * g.speed * dt; pos.z += Math.cos(g.yaw) * g.speed * dt;
    // small trees bend away, big ones in the way get knocked over now and then
    World.eachTree(pos.x, pos.z, 2.6, t => { if (t.cut) return; const ex = t.x - pos.x, ez = t.z - pos.z, q = Math.hypot(ex, ez) || .1; if (topple <= 0 && dist2(pos, G.player.pos) < 110 && g.speed > 2 && Math.abs(angDiff(g.yaw, Math.atan2(ex, ez))) < .9) { topple = g.state === 'chase' ? 5 : 16; Fell.topple(t, { x: ex / q + Math.sin(g.yaw), z: ez / q + Math.cos(g.yaw) }, .5); return; } if (q < 1.5) { pos.x -= ex / q * (1.5 - q) * .6; pos.z -= ez / q * (1.5 - q) * .6; } });
    for (const [x, z, r] of Mine.solid || []) { const ex = pos.x - x, ez = pos.z - z, q = Math.hypot(ex, ez) || 1; if (q < r + 2) { pos.x += ex / q * (r + 2 - q); pos.z += ez / q * (r + 2 - q); } }
    const s = Build.collide(pos, 2, pos.y + 1); if (s && !(g.state === 'chase' && weak(s) && dist2(pos, G.player.pos) < 9)) { // walk around whatever is in the way
      if (detT <= -1.5) side = angDiff(Math.atan2(dx, dz), Math.atan2(s.x - pos.x, s.z - pos.z)) > 0 ? -1 : 1; detT = Math.max(detT, 1); }
    if (s && g.state === 'chase' && smash <= 0 && weak(s) && dist2(pos, G.player.pos) < 9) { smash = 1.35; g.smashU = .001; s.hp--; s.shake = .5; Snd.thud(s, .6); Fx.chips({ x: s.x, y: s.y + 1.4, z: s.z }, { x: -Math.sin(g.yaw), z: -Math.cos(g.yaw) }, 12); G.shake = .5; if (s.hp <= 0) { Build.remove(s, true); UI.toast(`غول ${s.d.name} را خراب کرد!`, 'no'); } } return false;
  }
  function roam(dt) {
    if (g.wait > 0) { g.wait -= dt; g.act = 'look'; g.speed = damp(g.speed, 0, 5, dt); return; } g.act = null;
    if (!tgt || walk(tgt.x, tgt.z, 3.3, dt, 3) || (g.t += dt) > 45) {
      g.t = 0; if (tgt) g.wait = rnd(1.5, 4); const P = G.player.pos, cage = Build.list.find(s => s.id === 'cage'); if (cage && dist2(cage, pos) < 170 && Math.random() < .55) { tgt = { x: cage.x, z: cage.z }; UI.toast('غول بوی کیک را شنید!', 'ok'); return; }
      const calm = G.playT < 75, a = rnd(TAU), r = calm ? rnd(190, 260) : G.night > .6 ? rnd(28, 85) : rnd(55, 140); tgt = { x: clamp(P.x + Math.sin(a) * r, -1880, 1880), z: clamp(P.z + Math.cos(a) * r, -1880, 1880) };
    }
  }
  /* ----- stalking: without a sound he stands among the trees and stares. He moves only while nobody looks at him ----- */
  let stalkT = 70, eyesOn = 0, nerve = 2.6, met = false, close = 0, called = 0, who = null, ember = 0; const SLY = ['stalk', 'slink', 'cross'];
  const inView = () => { const c = G.cam, dx = pos.x - c.position.x, dz = pos.z - c.position.z, d = Math.hypot(dx, dz) || 1; if (d > World.radius) return false; c.getWorldDirection(_v); return (dx * _v.x + dz * _v.z) / (d * (Math.hypot(_v.x, _v.z) || 1)) > Math.cos(Math.min(1.45, Math.atan(Math.tan(c.fov * .00873) * c.aspect) + .12)); };
  /** can the camera see him? 2: his head, high up. 1: only low down, under the branches. 0: trunks and leaves hide him, and there he creeps on */
  let clearT = 0, sight = 0; const inSight = dt => { if ((clearT -= dt) > 0) return sight; clearT = .12; const c = G.cam.position, dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; let hi = 0, lo = 0; World.eachTree((pos.x + c.x) / 2, (pos.z + c.z) / 2, d / 2, t => { if (t.cut) return; const a = (t.x - c.x) * ux + (t.z - c.z) * uz; if (a < 1.5 || a > d + 1) return; const q = Math.abs((t.x - c.x) * uz - (t.z - c.z) * ux); if (q < t.r + .25) lo += 2; else if (q < t.r + .8) lo++; if (a < d - 1 && q < (t.type === 'pine' ? 2.1 : t.type === 'oak' || t.type === 'maple' ? 2.2 : 1) * t.s) hi += 2; }); return sight = hi < 2 ? 2 : lo < 2 ? 1 : 0; };
  const put = (x, z) => { if (Math.max(Math.abs(x), Math.abs(z)) > 1850 || groundY(x, z) < .3 || Build.solid(x, z, 2.4, groundY(x, z))) return false; const ox = pos.x, oz = pos.z; pos.x = x; pos.z = z; if (inView()) { pos.x = ox; pos.z = oz; return false; } pos.y = groundY(x, z); return true; };
  /** a fast, silent way of moving that breaks nothing */
  function glide(x, z, sp, dt) {
    const dx = x - pos.x, dz = z - pos.z; g.yaw = dampAng(g.yaw, Math.atan2(dx, dz), 9, dt); g.speed = damp(g.speed, sp * g.slow, 5, dt); pos.x += Math.sin(g.yaw) * g.speed * dt; pos.z += Math.cos(g.yaw) * g.speed * dt;
    World.eachTree(pos.x, pos.z, 2.2, t => { if (t.cut) return; const ex = t.x - pos.x, ez = t.z - pos.z, q = Math.hypot(ex, ez) || .1, r = 1.2 + t.r; if (q < r) { pos.x -= ex / q * (r - q) * .7; pos.z -= ez / q * (r - q) * .7; } }); for (const [a, b, r] of Mine.solid || []) { const ex = pos.x - a, ez = pos.z - b, q = Math.hypot(ex, ez) || 1; if (q < r + 2) { pos.x += ex / q * (r + 2 - q); pos.z += ez / q * (r + 2 - q); } } Build.collide(pos, 2, pos.y + 1);
  }
  function sneak(dt) {
    if (cool > 0 || G.playT < 95 || G.menu || (stalkT -= dt * (G.night > .6 ? 1.5 : 1) * (1 + .7 * (G.red || 0))) > 0 || inView()) return false; const P = G.player, y = P.yaw, home = P.room || P.hidden; met = false; eyesOn = close = called = 0; nerve = rnd(2.1, 3.4); g.meter = 0; g.tilt = 0;
    if (!home && Math.random() < .36) { const s = Math.random() < .5 ? 1 : -1, f = rnd(27, 36), w = f * 1.75, fx = Math.sin(y), fz = Math.cos(y), rx = -fz, rz = fx; if (put(P.pos.x + fx * f + rx * s * w, P.pos.z + fz * f + rz * s * w)) { tgt = { x: P.pos.x + fx * f * 1.15 - rx * s * w * 1.3, z: P.pos.z + fz * f * 1.15 - rz * s * w * 1.3 }; g.yaw = Math.atan2(tgt.x - pos.x, tgt.z - pos.z); setState('cross'); return true; } }
    for (let i = 0; i < 9; i++) { const a = y + Math.PI + rnd(-1.15, 1.15), r = home ? rnd(24, 32) : rnd(31, 42); if (put(P.pos.x + Math.sin(a) * r, P.pos.z + Math.cos(a) * r)) { g.yaw = Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z); setState('stalk'); if (G.playT < 1e9 && Math.random() < .5) Snd.snap(pos); return true; } } stalkT = 4; return false;
  }
  /** a voice that sounds like somebody you know */
  function call() { const P = G.player, L = People.list.filter(n => n.form === 'human' && dist2(n.pos, P.pos) > 24); if (!L.length) return; who = pick(L); called = G.t; Snd.mimic(pos, 6); UI.whisper(`صدای «${who.name}» از لای درخت‌ها:`, pick(P.room || P.hidden ? ['در را باز کن... منم...', 'بیا بیرون... خطر رفته...', 'می‌دانم آن تویی...'] : ['کمک! پایم گیر کرده...', 'بیا این‌جا... یک چیزی پیدا کردم...', 'من گم شده‌ام... بیا پیشم...', 'نترس... بیا نزدیک‌تر...'])); }
  function flee(why) { setState('slink'); g.tilt = 0; if (why) UI.toast(why, 'ok'); }
  function rush(why) { setState('chase'); g.seen = 0; g.meter = 1; last.copy(G.player.pos); g.act = 'roar'; g.hold = .95; leapT = rnd(3, 6); leap = 0; Snd.scream(pos, .7); Snd.roar(pos, 1.1); Snd.alert(); UI.toast(why, 'no'); G.shake = Math.max(G.shake, .5); Nature.scatter(pos); }
  function stalk(dt, d, P) {
    g.t += dt; const home = P.room || P.hidden, seen = inView() && (inSight(dt) > 1 ? d < 42 : sight ? d < 20 : d < 11), to = Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z); g.meter = damp(g.meter, 0, 3, dt); if (d > 75 || g.t > 75) return setState('roam'); if (G.menu === 'chat') return flee('');
    if (seen) { // caught in the act: stock-still, only the head slowly falls to one side
      eyesOn += dt; g.speed = 0; g.act = sight === 1 ? 'peek' : 'stare'; g.yaw = dampAng(g.yaw, to, 3, dt); g.tilt = clamp(eyesOn / nerve); g.u = g.tilt;
      if (!met && d < 44 && eyesOn > .25) { met = true; Snd.sting(clamp(1.35 - d / 50, .5, 1)); G.stats.stalk = (G.stats.stalk || 0) + 1; if (G.stats.stalk < 4) UI.toast('آن‌جا ایستاده و نگاهت می‌کند! تا نگاهش کنی جلو نمی‌آید', 'no'); if (who && called && G.t - called < 25) UI.whisper('', `آن صدای ${who.name} نبود...`); }
      if (eyesOn > nerve) { if (!home && d < 19 && Math.random() < .5) rush('حمله کرد! بدو!'); else { flee(met ? 'زل زدی و عقب رفت!' : ''); if (met) G.xpAdd?.(3); } }
      return;
    }
    if (d > 60) { eyesOn = 0; } eyesOn = Math.max(0, eyesOn - dt * .25); g.tilt = 0; const stop = home ? 11 : 7;
    if (!called && g.t > 1.5 && d > 14 && d < 40 && (G.night > .4 || G.scary) && Math.random() < dt * .35) call();
    if (d > stop) { g.act = 'creep'; glide(P.pos.x, P.pos.z, d > 26 ? 7.5 : lerp(2.6, 6, clamp((d - 7) / 19)) + (P.speed > 4 ? 3.2 : 0), dt); if (Math.random() < dt * .22 && d < 24) pick([Snd.click, Snd.breath, Snd.snap])(pos, .8); return; }
    g.act = 'stare'; g.u = 1; g.speed = 0; g.yaw = dampAng(g.yaw, to, 6, dt); const o = close; close += dt; if (!o) { Snd.breath(pos, 1.1); if (!home) UI.whisper('', pick(['پشت سرت...', 'برنگرد...', 'نفسش را حس می‌کنی...'])); }
    if (home) { if (close > 6) flee('رفت... ولی می‌داند این‌جایی'); } else if (close > 2.6) rush('از پشت سرت حمله کرد! بدو!');
  }
  /** in a chase he sometimes crouches and leaps; jump aside and he falls flat on his face */
  function pounce(dt, d, P) {
    if (leap <= 0) { if ((leapT -= dt) > 0 || d < 7 || d > 18 || cool > 0 || g.seen > .5 || P.hidden || g.slow < 1) return false; leap = 1.55; leapT = rnd(8, 14); Snd.growl(pos, 1.3); UI.toast('غول خیز برداشت! بپر کنار!', 'no'); }
    const o = leap; leap -= dt; if (leap > .75) { g.act = 'roar'; g.speed = damp(g.speed, 0, 8, dt); g.yaw = dampAng(g.yaw, Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z), 7, dt); lx = Math.sin(g.yaw); lz = Math.cos(g.yaw); return true; }
    if (d < 7 && !g.slowed) { g.slowed = true; G.slowmo?.(.5); } if (o > .75) { g.slowed = false; Snd.whoosh(pos, .8); Snd.roar(pos, .8); const tx = P.pos.x + P.vel.x * .68 - pos.x, tz = P.pos.z + P.vel.z * .68 - pos.z, q = Math.hypot(tx, tz) || 1; lx = tx / q; lz = tz / q; jump = clamp(q / .68, 9, 28); g.yaw = Math.atan2(lx, lz); } g.act = 'chase'; g.speed = jump; const ox = pos.x, oz = pos.z; pos.x += lx * jump * dt; pos.z += lz * jump * dt; Fx.dust(pos, .8, 2, '#d8c79c', 1.2, 3); World.eachTree(pos.x, pos.z, 2.6, t => { if (!t.cut) Fell.topple(t, { x: lx, z: lz }, 1); }); if (Build.collide(pos, 2, pos.y + 1)) { pos.x = ox; pos.z = oz; leap = 0; G.shake = .7; Snd.thud(pos, 1); }
    if (dist2(pos, P.pos) < 2.6 && P.pos.y - pos.y < 2.2 && cool <= 0) { leap = 0; snatch(); return true; } if (leap <= 0) { const near = dist2(pos, P.pos) < 11; slip(2.6, near ? '' : 'جا خالی دادی! غول خورد زمین!'); if (near) { UI.title('جاخالی!', 'غول با صورت خورد زمین', 1.7, true); G.addCoins(6); G.stats.dodge = (G.stats.dodge || 0) + 1; } G.xpAdd?.(5); } return true;
  }
  /** the moment he closes his hand; iron armour saves you once a day */
  function snatch() {
    if (Quest.ward()) { cool = 5; return; }
    if (G.gear.has('armor') && G.armorDay !== G.day) { G.armorDay = G.day; Snd.metal(pos); Fx.stars(G.player.pos, 18, .2); cool = 5; const a = Math.atan2(G.player.pos.x - pos.x, G.player.pos.z - pos.z); G.knock?.({ x: Math.sin(a), z: Math.cos(a) }, 11); stun(4.5, 'زره آهنی نجاتت داد! تا فردا دیگر کار نمی‌کند، بدو!'); return; }
    setState('grab'); G.caught();
  }
  function slip(sec, why) { if (['stun', 'grab', 'caged', 'away', 'slip', 'nap'].includes(g.state)) return false; const v = Math.max(g.speed, 4); setState('slip'); g.stunT = sec; g.speed = v; Snd.slip(pos); setTimeout(() => { Snd.thud(pos, 1.2); G.shake = Math.max(G.shake, .7); }, 320); Fx.dust(pos, 3, 18, '#e8dcb8', 1.8, 5); if (why !== '') UI.toast(why || 'غول سُر خورد!', 'ok'); return true; }
  function nap(sec) { if (['stun', 'grab', 'caged', 'away', 'leave'].includes(g.state)) return false; setState('nap'); g.stunT = sec; g.meter = 0; return true; }
  function setState(s) { const old = g.state; g.state = s; g.t = 0; g.act = null; g.wait = 0; g.quiet = SLY.includes(s); if (SLY.includes(old) && !g.quiet) { stalkT = rnd(70, 130); g.tilt = 0; } }
  function stun(sec, why) { if (['stun', 'grab', 'caged', 'away'].includes(g.state)) return false; setState('stun'); g.stunT = sec; g.meter = 0; Snd.thud(pos, 1.1); Fx.dust(pos, 4, 24, '#e8dcb8', 2, 6); G.shake = .8; UI.toast(why, 'ok'); G.stats.fooled = (G.stats.fooled || 0) + 1; G.xpAdd?.(6); return true; }
  function update(dt) {
    const P = G.player; cool -= dt; topple -= dt; smash -= dt; roarT -= dt; g.reveal -= dt; lureT -= dt; g.u = 0;
    if (G.mode === 'play' && g.state !== 'caged') schedule();
    if (G.mode === 'play' && g.state === 'away') { g.speed = 0; g.meter = 0; U.giant.value.w = 0; draw(dt); return; }
    if (G.mode === 'play' && g.state !== 'caged') {
      const busy = G.menu === 'chat'; senseT -= dt; if (senseT < 0) { senseT = .16; vis = g.state === 'leave' || busy && g.state !== 'chase' ? 0 : look(); } const d = dist2(pos, P.pos);
      g.slow = 1; if (!['stun', 'grab', 'caged', 'away', 'slip', 'nap'].includes(g.state)) for (const s of Build.list) { if (!s.d.giant) continue; if (s.d.giant(s, Math.hypot(s.x - pos.x, s.z - pos.z), dt)) break; } for (const s of Build.list) if (s.id === 'beam' && Math.hypot(s.x - pos.x, s.z - pos.z) < 19) g.slow = Math.min(g.slow, .55);
      if (!['stun', 'grab', 'slip', 'nap', 'caged', ...SLY].includes(g.state)) { g.meter = clamp(g.meter + (vis > .03 && cool < 2 ? (vis * 1.15 + .1) * (d < 14 ? 2 : 1) : -.24) * dt); if (vis > .1) { g.seen = 0; last.copy(P.pos); } else g.seen += dt; if (g.meter >= 1 && g.state !== 'chase' && lureT <= 0) { setState('chase'); g.seen = 0; Snd.roar(pos); Snd.alert(); UI.toast('غول تو را دید! بدو قایم شو!', 'no'); g.act = 'roar'; g.hold = 1.1; leapT = rnd(3, 6); leap = 0; Nature.scatter(pos); } }
      switch (g.state) {
        case 'roam': if (!sneak(dt)) roam(dt); break;
        case 'stalk': stalk(dt, d, P); break;
        case 'slink': { const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z); g.act = 'creep'; g.meter = damp(g.meter, 0, 3, dt); glide(pos.x + Math.sin(a) * 40, pos.z + Math.cos(a) * 40, 13, dt); if ((g.t += dt) > 1.2 && (!inView() || d > World.radius) || g.t > 9) { setState('roam'); far(150); } break; }
        case 'cross': { g.act = 'chase'; if (!g.t) Snd.click(pos); if (!met && inView()) { met = true; Snd.whoosh(pos, 1.3); Snd.sting(.6); Nature.scatter(pos); G.stats.stalk = (G.stats.stalk || 0) + 1; } glide(tgt.x, tgt.z, 17, dt); if ((g.t += dt) > 7.5 || Math.hypot(tgt.x - pos.x, tgt.z - pos.z) < 5 || g.t > 2 && met && !inView()) { setState('roam'); if (!inView()) far(120); tgt = null; } break; }
        case 'come': g.act = null; if (walk(P.pos.x, P.pos.z, 5.4, dt, 15) || (g.t += dt) > 70) { came = true; setState('search'); last.set(P.pos.x + rnd(-6, 6), 0, P.pos.z + rnd(-6, 6)); } break;
        case 'leave': { g.act = null; const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z); walk(pos.x + Math.sin(a) * 40, pos.z + Math.cos(a) * 40, 6.4, dt); if ((g.t += dt) > 34) pos.set(P.pos.x + Math.sin(a) * World.radius, 0, P.pos.z + Math.cos(a) * World.radius); break; }
        case 'noise': g.act = null; if (walk(tgt.x, tgt.z, 4.4, dt, 2.2) || (g.t += dt) > 30) { setState('search'); last.set(pos.x, 0, pos.z); } break;
        case 'chase': if (g.hold > 0) { g.hold -= dt; g.speed = damp(g.speed, 0, 6, dt); g.yaw = dampAng(g.yaw, Math.atan2(last.x - pos.x, last.z - pos.z), 6, dt); break; } g.act = 'chase'; if (g.seen < 1.2 && !P.hidden) last.copy(P.pos); if (lureT > 0) { setState('noise'); break; } if (pounce(dt, d, P)) break; if (walk(last.x, last.z, speedNow() * (smash > .5 ? .25 : 1) * (1 + .36 * clamp((d - 15) / 9)), dt, 2.2) || g.seen > 7) { if (g.seen > .8) { setState('search'); g.meter = .45; } } if (roarT < 0 && Math.random() < dt * .3) { roarT = 8; Snd.roar(pos, .7); } if (d < 3.7 && !P.hidden && P.pos.y - pos.y < 3 && cool <= 0) snatch(); break;
        case 'slip': g.act = 'slip'; g.speed = damp(g.speed, 0, 2, dt); pos.x += Math.sin(g.yaw) * g.speed * dt; pos.z += Math.cos(g.yaw) * g.speed * dt; if ((g.t += dt) > g.stunT) { setState('search'); last.copy(P.pos); g.meter = Math.min(g.meter, .3); } break;
        case 'nap': g.act = 'sleep'; g.speed = 0; if (Math.random() < dt * 1.2) UI.float({ x: pos.x + 1, y: pos.y + 6, z: pos.z }, 'خُر', ''); if ((g.stunT -= dt) <= 0) { setState('roam'); tgt = null; UI.toast('غول بیدار شد!', 'no'); Snd.roar(pos, .5); } break;
        case 'search': g.t += dt; if (g.t < 1.6 || (g.t % 5) > 2.6) { g.act = 'look'; g.speed = damp(g.speed, 0, 5, dt); } else { g.act = null; if (!g.s || g.t % 5 < .05) g.s = { x: last.x + rnd(-13, 13), z: last.z + rnd(-13, 13) }; walk(g.s.x, g.s.z, 3, dt); } if (g.t > 14) { setState('roam'); tgt = null; if (dist2(g.pos, G.player.pos) < 130) UI.toast('غول گمت کرد!', 'ok'); G.stats.fooled = (G.stats.fooled || 0) + 1; G.xpAdd?.(8); } break;
        case 'stun': g.act = 'dizzy'; g.speed = 0; if (Math.random() < dt * 6) Fx.stars({ x: pos.x, y: pos.y + 9.6, z: pos.z }, 2, .4); if ((g.stunT -= dt) <= 0) { setState('roam'); Snd.roar(pos, .6); const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z); tgt = { x: pos.x + Math.sin(a) * 110, z: pos.z + Math.cos(a) * 110 }; } break;
        case 'grab': break;
      }
    } else if (G.mode === 'monster') { // he helps with the hunt
      const n = People.nearest(pos, 400); g.act = null; if (n) { const d = dist2(n.pos, pos); g.slow = 1; walk(n.pos.x, n.pos.z, 3.1, dt, 3.4); if (d < 3.8 && cool <= 0) { cool = 38; g.act = 'claw'; g.grabU = .001; Hunt.caught(n, true); } if (roarT < 0 && d < 40) { roarT = rnd(9, 16); Snd.roar(pos, .6); g.hold = 1.2; } } else g.act = 'dance'; if (g.hold > 0) { g.hold -= dt; g.act = 'roar'; }
    } else if (g.state === 'caged') g.speed = 0;
    if (g.smashU > 0) { g.smashU += dt / .8; if (g.smashU < 1) { g.act = 'claw'; g.u = g.smashU; } else g.smashU = 0; } if (g.grabU > 0) { g.grabU += dt / .8; if (g.grabU < 1) { g.act = 'claw'; g.u = g.grabU; } else g.grabU = 0; } if (g.state === 'grab') { g.act = g.lunge ? 'lunge' : g.biteU > 0 ? 'bite' : 'grab'; g.u = g.biteU || g.grab || 0; }
    if (G.mode !== 'intro') pos.y = damp(pos.y, groundY(pos.x, pos.z), 8, dt); draw(dt);
  }
  function draw(dt) {
    const b = g.body, P = G.player.pos, d = Math.hypot(pos.x - G.cam.position.x, pos.z - G.cam.position.z); b.root.position.copy(pos); b.root.rotation.y = g.yaw; b.root.visible = d < World.radius + 30; const toP = clamp(angDiff(g.yaw, Math.atan2(P.x - pos.x, P.z - pos.z)), -1, 1), sly = g.quiet, hunt = g.state === 'chase' || g.meter > .3 || sly; const back = sly && g.state !== 'stalk' ? clamp(angDiff(g.yaw, Math.atan2(P.x - pos.x, P.z - pos.z)), -2.5, 2.5) : 0;
    Chars.anim(b, dt, { speed: g.speed, act: g.act, u: g.u, owl: !!back, lookY: g.lookY ?? (back || (hunt ? toP : undefined)), lookX: g.lookX ?? (hunt && d < 30 ? clamp((14 - d) * .05, 0, .6) : undefined), eyeX: g.eyeX ?? (hunt ? toP : Math.sin(G.t * .6) * .5), eyeY: g.eyeY ?? (hunt ? .8 : 0) });
    if (b.stepped) { foot = -foot; const big = b.scale > 4 ? 1 : .3; if (d < 170 && G.mode !== 'title') Nature.print(pos.x + Math.cos(g.yaw) * foot * 1.25, pos.z - Math.sin(g.yaw) * foot * 1.25, g.yaw, 1.7 * big, 3 * big); }
    if (G.scary && d < 75 && b.eyes?.[0]?.e && g.state !== 'away') { // burning eyes leave a trail, and black flakes drift off him like ash
      if (g.speed > 4 && (ember -= dt) < 0) { ember = .022; for (const e of b.eyes) { e.e.getWorldPosition(_v); Fx.pools.ember.add({ x: _v.x, y: _v.y, z: _v.z, life: .34, s: .17, c: g.act === 'chase' || g.act === 'roar' ? '#ff5a22' : '#ffdf9a' }); } } if (d < 48 && Math.random() < dt * 16) { b.chest.getWorldPosition(_v); Fx.pools.puff.add({ x: _v.x + rnd(-1.6, 1.6), y: _v.y + rnd(-2, 1.5), z: _v.z + rnd(-1.6, 1.6), vx: rnd(-.8, .8), vz: rnd(-.8, .8), vy: rnd(.3, 1.3), life: rnd(1.6, 3), s: rnd(.06, .15), c: '#0b090d', g: -.5 }); } }
    if (b.stepped && d < 170 && !g.quiet) { Snd.giantStep(pos); G.shake = Math.max(G.shake, .32 * clamp(1 - d / 60)); if (d < 90) { const s = Math.sin(b.ph) > 0 ? 1 : -1; Fx.dust({ x: pos.x + Math.cos(g.yaw) * s * 1.3, y: pos.y, z: pos.z - Math.sin(g.yaw) * s * 1.3 }, 1, 6, '#d8c79c', 1.3, 3); } }
    U.giant.value.set(pos.x, pos.y, pos.z, g.speed > .3 ? .42 : .25);
  }
  Object.assign(g, { sneakNow(kind) { stalkT = 0; cool = 0; const r = Math.random; if (kind) Math.random = () => kind === 'cross' ? .1 : .9; const ok = sneak(0); Math.random = r; return ok; }, inView, init, update, draw, far, stun, slip, nap, setState, plan, swipe() { g.smashU = .001; Snd.claw(pos); }, lose(sec) { g.meter = 0; g.seen = 9; g.blind = G.t + sec; if (['chase', 'noise', 'come', 'search', ...SLY].includes(g.state)) { last.set(G.player.pos.x + rnd(-22, 22), 0, G.player.pos.z + rnd(-22, 22)); setState('search'); } }, noise(p, r) { if (G.mode !== 'play' || G.playT < 75 || !['roam', 'search'].includes(g.state)) return; const d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d < r * 1.25 && Math.random() < .8) { tgt = { x: p.x + rnd(-9, 9), z: p.z + rnd(-9, 9) }; setState('noise'); } }, lure(p, sec) { if (['stun', 'grab', 'caged', 'away', 'leave', 'slip', 'nap'].includes(g.state)) return; lureT = sec; tgt = { x: p.x, z: p.z }; g.meter = Math.min(g.meter, .5); if (g.state !== 'noise') setState('noise'); g.t = 0; } });
  g.rest = s => { cool = s; }; G.noise = g.noise; return g;
})();
