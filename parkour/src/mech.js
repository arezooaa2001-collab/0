// اثرهای سازوکارهای مسیر برای بازیکن و رقبا: صدا، ذره، لرزش، ضربهٔ دید دوربین و راهنمای بار اول.
// فیزیک در player.js و mech-phys.js است؛ اینجا فقط رویدادها (onGrind، onSpeedPad، onFan، onPortal) و حلقهٔ فریم.
// رویدادهای تازه هم مثل بقیه با game.on('player', (name, ...args)) پخش می‌شوند.
import { PORTAL_COLORS } from './mech-course.js';

// راهنمای بار اولی که به هر سازوکار می‌رسی (و متن آموزش؛ کلیدها همان شناسهٔ سگمنت‌اند)
export const MECH_HINTS = {
  speedpad: 'از روی پد سرعتِ نارنجی بدو تا پرتاب شوی؛ با این سرعت خیلی دورتر می‌پری!',
  rail: 'روی ریل فلزی فرود بیا تا سُر بخوری؛ هر وقت خواستی بپر، و روی ریل هم حرکت نمایشی بزن!',
  updraft: 'به ستون باد بپر تا بالا بروی؛ نزدیک سقفش به سمت سکوی بعدی برو.',
  portal: 'از وسط حلقهٔ جادویی رد شو تا از حلقهٔ هم‌رنگش بیرون بیایی؛ سرعتت همان می‌ماند.',
};
const ENTRY_SEG = { rail: 'rail', fan: 'updraft', portal: 'portal' };
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const PCOL = PORTAL_COLORS.map(hex);
const SPARK = [1, 0.62, 0.2], PAD = [1, 0.72, 0.2], WIND = [0.8, 0.95, 1];

export function install(game) {
  const pl = game.player, ev = pl.events;
  const A = () => game.audio, P = () => game.particles;
  const calm = () => !!game.save.s.reduceMotion;
  const haptic = (name, fallback) => {
    const h = game.a11y && game.a11y.haptics;
    if (h && name) h.play(name);
    else game.haptic(fallback);
  };
  // رویداد تازهٔ بازیکن + پخش برای ماژول‌ها (مثل بقیهٔ رویدادها در game.js)
  const on = (k, f) => {
    const prev = ev[k];
    ev[k] = (...a) => { if (prev) prev(...a); f(...a); game.emit('player', k, ...a); };
  };
  const seen = () => (game.save.data.mechSeen = game.save.data.mechSeen || {});
  let fanT = 0, ambT = 0, hintRoute = -1;
  const tmp = { x: 0, y: 0, z: 0 };
  const at = (x, y, z) => { tmp.x = x; tmp.y = y; tmp.z = z; return tmp; };

  on('onGrind', (start, idx, how) => {
    const a = A(), p = pl.pos;
    if (start) {
      a.zipline && a.zipline(true);
      a.vault && a.vault();
      P().burst({ x: p.x, y: p.y + 0.05, z: p.z }, SPARK, 22, 5);
      haptic(null, [14, 30, 8]);
      game.save.stat('grinds', 1);
    } else {
      a.zipline && a.zipline(false);
      if (how === 'end') { P().ring(p, SPARK, 26, 6); game.rig.shake(0.05); haptic('dash', 18); }
    }
  });
  on('onSpeedPad', () => {
    const a = A(), p = pl.pos;
    a.dash && a.dash();
    a.tone && a.tone(520, 0.2, 's', 0.1, 2.2);
    P().ring(p, PAD, 30, 7);
    if (!calm()) { game.rig.fov += 9; game.rig.shake(0.04); }
    haptic('dash', 24);
    game.save.stat('speedPads', 1);
  });
  on('onFan', (inside) => {
    const a = A();
    if (inside) {
      a.noise && a.noise(0.7, 0.16, 'b', 380, 1500, 0, 0.8);
      haptic(null, [8, 30, 8]);
      game.save.stat('updrafts', 1);
      fanT = 0.35;
    } else a.noise && a.noise(0.3, 0.07, 'b', 1200, 500, 0, 0.8);
  });
  on('onPortal', (idx) => {
    const a = A(), p = pl.pos, q = game.L.portals[idx], c = PCOL[idx % PCOL.length];
    if (a.tone) { a.tone(300, 0.38, 's', 0.16, 2.6); a.tone(900, 0.3, 't', 0.06, 0.45, 0.03); }
    a.noise && a.noise(0.4, 0.14, 'b', 3200, 400, 0, 1.2);
    if (q) P().burst({ x: q.a.x, y: q.a.y, z: q.a.z }, c, 40, 6);
    P().burst({ x: p.x, y: p.y + 1, z: p.z }, c, 50, 7);
    game.rig.snap(p, pl.yaw);
    if (!calm()) { game.rig.fov += 7; game.ui.flash('cp'); }
    haptic('grapple', [20, 30, 40]);
    game.save.stat('portals', 1);
  });

  // رقبا: فقط ذره (صدا و لرزش مال بازیکن است)
  game.on('levelLoaded', () => {
    const be = game.bots && game.bots.events;
    if (!be) return;
    be.botPortal = (b, idx) => {
      const c = PCOL[(idx || 0) % PCOL.length];
      P().burst({ x: b.pos.x, y: b.pos.y + 1, z: b.pos.z }, c, 24, 5);
    };
    be.botSpeedPad = (b) => P().ring(b.pos, PAD, 16, 6);
    hintRoute = -1;
  });

  game.on('frame', (dt, realDt, st) => {
    if (st !== 'play' && st !== 'menu') return;
    const a = A(), parts = P(), L = game.L;
    // صدای ریل با سرعت
    if (pl.grind) {
      a.setZipSpeed && a.setZipSpeed(pl.grind.v / 19);
      sparks(pl.pos, pl.vel, 4, 1);
      parts.trail(at(pl.pos.x, pl.pos.y + 0.03, pl.pos.z), SPARK, 0.55);
    }
    // ردّ پرتاب پد
    if ((pl.padT > 0 || pl.padFly) && st === 'play') parts.trail(at(pl.pos.x, pl.pos.y + 0.6, pl.pos.z), PAD, 0.5);
    // داخل ستون باد: هوهوی تکراری و ذره‌های دور بدن
    if (pl.inFan >= 0 && !pl.grounded) {
      fanT -= dt;
      if (fanT <= 0) { fanT = 0.42; a.noise && a.noise(0.5, 0.06, 'b', 500 + Math.random() * 300, 1300, 0, 0.8); }
      motes(pl.pos.x, pl.pos.y, pl.pos.z, 1.1, 2);
    }
    const q = game.quality || {};
    // ذره‌های محیطی ستون‌های باد و حلقه‌ها (کیفیت متوسط به بالا، فقط نزدیک دوربین)
    ambT -= dt;
    if (ambT <= 0 && q.particles >= 0.7) {
      ambT = q.fx ? 0.06 : 0.12;
      const cam = game.camera.position;
      for (const f of L.fans || []) {
        if (Math.hypot(f.x - cam.x, f.z - cam.z) > 70) continue;
        const ang = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (f.r || 1.7) * 0.9;
        motes(f.x + Math.cos(ang) * r, f.y0 + Math.random() * (f.y1 - f.y0) * 0.5, f.z + Math.sin(ang) * r, 0, 1);
      }
      const ps = q.fx ? L.portals || [] : [];
      for (let i = 0; i < ps.length * 2; i++) {
        const po = ps[i >> 1], e = i & 1 ? po.b : po.a;
        if (Math.hypot(e.x - cam.x, e.z - cam.z) > 50) continue;
        const ang = Math.random() * 6.283, c = PCOL[(i >> 1) % PCOL.length], R = (po.r || 1.25) + 0.05;
        const cx = Math.cos(e.yaw), sx = -Math.sin(e.yaw);
        parts.add.spawn(e.x + cx * Math.cos(ang) * R, e.y + Math.sin(ang) * R, e.z + sx * Math.cos(ang) * R, 0, 0.6, 0, 0.6, 0.14, 0.02, c[0] * 2.5, c[1] * 2.5, c[2] * 2.5, 1, -0.5, 1);
      }
    }
    // رقبای روی ریل: جرقه (فقط نزدیک)
    if (game.bots && q.particles >= 0.7) {
      const cam = game.camera.position;
      for (const b of game.bots.bots) {
        const g = b.pilot ? b.pilot.pl.grind : b.mode === 'rail';
        if (!g || b.out || b.pos.distanceToSquared(cam) > 1600) continue;
        sparks(b.pos, b.vel, 1, 0.7);
      }
    }
    if (st === 'play') firstHints();
  });

  function sparks(p, v, n, k) {
    const add = P().add;
    for (let i = 0, c = P().n(n); i < c; i++) {
      add.spawn(p.x + (Math.random() - 0.5) * 0.2, p.y + 0.02, p.z + (Math.random() - 0.5) * 0.2,
        -v.x * 0.25 + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 3, -v.z * 0.25 + (Math.random() - 0.5) * 3,
        0.25 + Math.random() * 0.35, 0.2 * k, 0.03, SPARK[0] * 3, SPARK[1] * 3, SPARK[2] * 3, 1, 14, 0.5);
    }
  }
  function motes(x, y, z, spread, n) {
    const add = P().add;
    for (let i = 0; i < n; i++) {
      add.spawn(x + (Math.random() - 0.5) * spread, y + Math.random() * 0.5, z + (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * 0.4, 5 + Math.random() * 4, (Math.random() - 0.5) * 0.4,
        0.8 + Math.random() * 0.6, 0.12, 0.03, WIND[0] * 1.6, WIND[1] * 1.6, WIND[2] * 1.6, 0.7, 0, 0.6);
    }
  }
  // بار اولی که به یک سازوکار نزدیک می‌شوی (آموزش راهنمای خودش را دارد)
  function firstHints() {
    if (game.tutorial || !pl.lastGround || !pl.lastGround.p || !game.bots) return;
    const k0 = game.bots.platRoute.get(pl.lastGround.p.id);
    if (k0 === undefined || k0 === hintRoute) return;
    hintRoute = k0;
    const R = game.L.route, S = seen();
    for (let k = k0 + 1; k < Math.min(R.length, k0 + 7); k++) {
      const e = R[k], id = e.pad !== undefined ? 'speedpad' : ENTRY_SEG[e.type];
      if (!id || S[id]) continue;
      S[id] = true;
      game.save.save();
      game.ui.hint(MECH_HINTS[id], 7);
      return;
    }
  }
}
