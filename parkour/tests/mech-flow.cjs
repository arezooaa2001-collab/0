// آزمون مرورگر سازوکارهای مسیر (Playwright): مرحله‌ای با پد سرعت، ریل، فن هوا و دروازه می‌سازد،
// بازیکن را کنار هر سازوکار می‌گذارد و فیزیک را گام‌به‌گام جلو می‌برد (بدون وابستگی به سرعت رندر SwiftShader)،
// وضعیت را بررسی می‌کند و از هر کدام عکس می‌گیرد؛ رقبای فیزیکی و ساده (کیفیت کم) هم مسیر را می‌روند.
// اجرا: node build.mjs --out <dir> && python3 -m http.server 4221 -d <dir>  سپس  node tests/mech-flow.cjs [url] [shotsDir]
const { chromium, devices } = require('playwright');
const fs = require('fs');

const URL = process.argv[2] || 'http://localhost:4221/index.html';
const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };

async function boot(ctxOpts, quality) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|WebGL/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await p.evaluate((q) => { const g = window.__game; g.save.s.quality = q; g.applyQuality(); const l = document.getElementById('progLogin'); if (l) l.hidden = true; }, quality);
  await p.waitForTimeout(1200);
  await p.evaluate(() => { const l = document.getElementById('progLogin'); if (l) l.hidden = true; });
  return { browser, p, errs };
}
const shot = async (p, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(700); // چند فریم رندر بعد از جابه‌جایی
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};

// شروع مرحله با سگمنت‌های مشخص و گرفتن کنترل حلقه (overlay): فیزیک را خود آزمون جلو می‌برد، بازی فقط رندر می‌کند
async function startCourse(p, seq, level = 40, physics = true) {
  await p.evaluate(({ seq, level, physics }) => {
    const g = window.__game;
    g.save.data.settings.lab.physicsBots = physics;
    g.save.data.mechSeen = {};
    g.startLevel(level, { kind: 'mech-test', salt: 7, sequence: seq, noProgress: true, noPowerups: true, noShortcuts: true, theme: undefined });
  }, { seq, level, physics });
  await p.evaluate(() => { const g = window.__game; g.rig.fly && (g.rig.fly.t = g.rig.fly.T); });
  // شمارش معکوس را منتظر نمان (روی SwiftShader با کیفیت زیاد خیلی کند است)
  await p.waitForFunction(() => window.__game.state === 'countdown' || window.__game.state === 'play', null, { timeout: 120000 });
  await p.evaluate(() => { const g = window.__game; if (g.state === 'countdown') g.go(); });
  await p.evaluate(() => {
    const g = window.__game;
    const inp = { x: 0, z: 0, mag: 0, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false, jump: false };
    window.__mech = {
      inp,
      events: [],
      // sec ثانیه شبیه‌سازی با گام‌های ۱/۱۲۰ مثل بازی
      run(sec, until) {
        const h = 1 / 120;
        for (let k = 0; k < Math.round(sec * 60); k++) {
          const dt = 1 / 60;
          for (let i = 0; i < 2; i++) {
            const tt = g.t + h * (i + 1);
            g.course.updateColliders(tt);
            g.player.step(h, inp, g.course, tt);
          }
          g.t += dt; g.raceTime += dt;
          g.course.update(g.t, dt);
          g.player.updateVisual(dt);
          g.bots.update(dt, g.t, g.camera.position);
          g.emit('frame', dt, dt, 'play', inp);
          g.rig.update(dt, g.player, null, { camDist: 1, colliders: g.course.colliders, mode: g.mode });
          g.particles.update(dt);
          g.world.update(dt, g.camera, g.player.pos);
          if (until && until()) return k;
        }
        return -1;
      },
      stop() { inp.x = 0; inp.z = 0; inp.mag = 0; inp.jumpHeld = false; },
      // دوربین آزاد برای عکس (حلقهٔ overlay دوربین را جابه‌جا نمی‌کند)
      look(x, y, z, tx, ty, tz) { g.camera.position.set(x, y, z); g.camera.lookAt(tx, ty, tz); },
      // بازیکن را با سرعت مشخص جایی بگذار (بدون ورودی)
      place(x, y, z, vx, vy, vz) {
        this.stop();
        const pl = g.player;
        pl.spawn({ x, y, z }, Math.atan2(vx, vz));
        pl.pos.y = y;
        pl.vel.set(vx, vy, vz);
        pl.grounded = false; pl.groundCol = null;
        g.rig.snap(pl.pos, pl.yaw);
      },
      ground(pid, lx, lz, speed) {
        const pl = g.player, P = g.L.platforms[pid], c = Math.cos(P.yaw), s = Math.sin(P.yaw);
        const x = P.x + c * lx + s * lz, z = P.z - s * lx + c * lz;
        pl.spawn({ x, y: P.top, z }, P.yaw);
        pl.pos.y = P.top;
        pl.vel.set(Math.sin(P.yaw) * speed, 0, Math.cos(P.yaw) * speed);
        pl.grounded = true; pl.groundCol = g.course.colliders[pid]; pl.lastGround = pl.groundCol;
        g.rig.snap(pl.pos, P.yaw);
        inp.x = Math.sin(P.yaw); inp.z = Math.cos(P.yaw); inp.mag = speed > 0 ? 1 : 0;
      },
    };
    for (const k of ['onGrind', 'onSpeedPad', 'onFan', 'onPortal']) g.on('player', (name, a, b, c) => { if (name === k) window.__mech.events.push([k, a, b, c]); });
    g.overlay = { frame: () => true };
  });
}

(async () => {
  // ---------- دسکتاپ، کیفیت متوسط: هر چهار سازوکار ----------
  {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 640 } }, 'medium');
    await startCourse(p, ['speedpad', 'rail', 'updraft', 'portal', 'hop']);
    const info = await p.evaluate(() => { const L = window.__game.L; return { rails: L.rails.length, pads: L.pads.length, fans: L.fans.length, portals: L.portals.length, types: L.route.map((e) => e.type) }; });
    check(info.rails === 1 && info.pads === 1 && info.fans === 1 && info.portals === 1, `course has one of each mechanic (${JSON.stringify(info).slice(0, 140)})`);
    // فراخوان‌های رسم: کل فریم با و بدون مش‌های متحرک سازوکارها (قطعه‌های ثابت در مش‌های سکوها ادغام شده‌اند)
    const calls = await p.evaluate(() => {
      const g = window.__game, V = g.course.mechVis, ri = g.renderer.info;
      const mats = new Set([V.padMat, V.colMat, V.ringMat, V.discMat, V.blades && V.blades.material].filter(Boolean));
      const meshes = g.course.group.children.filter((o) => o.isMesh && mats.has(o.material));
      const count = () => { ri.autoReset = false; ri.reset(); g.render(0.016); const c = ri.render.calls; ri.autoReset = true; return c; };
      const out = {};
      for (const [name, fn] of [['wide', () => { g.camera.position.set(g.L.bounds.center.x - 60, g.L.bounds.maxY + 50, g.L.bounds.center.z - 60); g.camera.lookAt(g.L.bounds.center.x, g.L.bounds.minY, g.L.bounds.center.z); }]]) {
        fn();
        const all = count();
        meshes.forEach((m) => (m.visible = false));
        const without = count();
        meshes.forEach((m) => (m.visible = true));
        out[name] = { all, without };
      }
      return { meshes: meshes.length, ...out };
    });
    console.log('     draw calls (medium):', JSON.stringify(calls));
    check(calls.meshes <= 5 && calls.wide.all - calls.wide.without <= 5, `mechanics add at most 5 draw calls (${calls.wide.all - calls.wide.without})`);

    // پد سرعت
    const pad = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, d = g.L.pads[0];
      M.ground(d.p, 0, d.lz - 1.4, 7.4);
      const fov0 = g.rig.fov;
      M.run(0.25);
      const pl = g.player;
      return { padT: pl.padT, hs: Math.hypot(pl.vel.x, pl.vel.z), fov: g.rig.fov - fov0, ev: M.events.filter((e) => e[0] === 'onSpeedPad').length };
    });
    check(pad.padT > 0 && pad.hs > 11 && pad.ev === 1, `speed pad boosts (${JSON.stringify(pad)})`);
    check(pad.fov > 2, `speed pad kicks camera FOV (+${pad.fov.toFixed(1)})`);
    await p.evaluate(() => window.__mech.run(0.05));
    await shot(p, 'mech-speedpad');

    // ریل: فرود، سُر، پرش و برگشت، پرتاب در انتها
    const rail = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, R = g.L.rails[0], pl = g.player;
      const a = R.pts[1], b = R.pts[2], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
      M.place(a[0], a[1] + 1.0, a[2], (dx / l) * 7.4, -1, (dz / l) * 7.4);
      M.stop();
      M.run(0.4, () => pl.grind);
      const on = !!pl.grind;
      const v0 = on ? pl.grind.v : 0;
      M.run(0.5);
      const v1 = pl.grind ? pl.grind.v : 0;
      const pose = pl.pose && pl.pose.grind;
      return { on, v0, v1, pose };
    });
    check(rail.on && rail.pose, `landing on the rail starts a grind with grind pose (${JSON.stringify(rail)})`);
    check(rail.v1 > rail.v0, `grind speed builds (${rail.v0.toFixed(1)} → ${rail.v1.toFixed(1)})`);
    await shot(p, 'mech-rail-grind');
    await p.evaluate(() => {
      const g = window.__game, pl = g.player, s = Math.atan2(pl.vel.x, pl.vel.z);
      window.__mech.look(pl.pos.x + Math.cos(s) * 4.5 + Math.sin(s) * 2, pl.pos.y + 1.6, pl.pos.z - Math.sin(s) * 4.5 + Math.cos(s) * 2, pl.pos.x, pl.pos.y + 0.6, pl.pos.z);
    });
    await shot(p, 'mech-rail-side');
    const hop = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, pl = g.player;
      pl.jumpBuf = 0.15;
      M.inp.jumpHeld = true;
      M.run(1 / 60);
      const off = !pl.grind && pl.vel.y > 5;
      M.inp.jumpHeld = false;
      M.run(1.2, () => pl.grind);
      return { off, back: !!pl.grind };
    });
    check(hop.off && hop.back, `jump off the rail and land back on it (${JSON.stringify(hop)})`);
    const end = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, pl = g.player;
      M.run(4, () => !pl.grind);
      const ev = M.events.filter((e) => e[0] === 'onGrind' && e[1] === false).map((e) => e[3]);
      const up = pl.vel.y;
      M.run(2, () => pl.grounded);
      const e = g.L.route.find((x) => x.type === 'rail');
      return { ended: ev.includes('end'), up, landed: pl.grounded && pl.groundCol && pl.groundCol.id === e.b.p };
    });
    check(end.ended && end.up > 3 && end.landed, `rail end launches onto the landing platform (${JSON.stringify(end)})`);

    // فن هوا
    const fan = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, f = g.L.fans[0], pl = g.player;
      M.place(f.x, f.y0 + 0.6, f.z, 0, -2, 0);
      M.stop();
      M.run(0.7);
      const mid = { inFan: pl.inFan, vy: pl.vel.y, y: pl.pos.y };
      M.run(2.2);
      return { mid, y: pl.pos.y, y1: f.y1, inFan: pl.inFan, jet: pl.pose && pl.pose.jet };
    });
    check(fan.mid.inFan === 0 && fan.mid.vy > 4, `updraft lifts (${JSON.stringify(fan.mid)})`);
    check(fan.inFan === 0 && fan.y > fan.y1 - 2.6 && fan.y < fan.y1 + 0.3 && fan.jet, `floats near the top of the column (y ${fan.y.toFixed(2)} / top ${fan.y1.toFixed(2)})`);
    await p.evaluate(() => { const g = window.__game, f = g.L.fans[0]; window.__mech.place(f.x, f.y0 + 3, f.z, 0, 4, 0); window.__mech.run(0.5); });
    await shot(p, 'mech-updraft');
    await p.evaluate(() => { const g = window.__game, f = g.L.fans[0], pl = g.player; window.__mech.look(f.x + 7, f.y0 + 1.5, f.z + 5, f.x, (f.y0 + f.y1) / 2, f.z); });
    await shot(p, 'mech-updraft-side');
    await p.evaluate(() => { const g = window.__game, f = g.L.fans[0]; window.__mech.look(f.x + 4.5, f.y0 + 2.6, f.z + 3.5, f.x, f.y0, f.z); });
    await shot(p, 'mech-updraft-fan');

    // دروازه
    const portal = await p.evaluate(() => {
      const g = window.__game, M = window.__mech, q = g.L.portals[0], pl = g.player, a = q.a, b = q.b;
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      M.place(a.x - fx * 1.2, a.y - 1.25, a.z - fz * 1.2, fx * 7.4, 0, fz * 7.4);
      M.inp.x = fx; M.inp.z = fz; M.inp.mag = 1; // بدو رو به حلقه
      const n0 = pl.tpN;
      M.run(0.5, () => pl.tpN !== n0);
      const d = Math.hypot(pl.pos.x - b.x, pl.pos.z - b.z);
      const sp = Math.hypot(pl.vel.x, pl.vel.z);
      const out = (pl.vel.x * Math.sin(b.yaw) + pl.vel.z * Math.cos(b.yaw)) / Math.max(sp, 1e-3);
      return { tp: pl.tpN - n0, d, sp, out, cam: Math.hypot(g.camera.position.x - b.x, g.camera.position.z - b.z) };
    });
    check(portal.tp === 1 && portal.d < 1.5 && portal.sp > 6 && portal.out > 0.95, `portal teleports and keeps speed along the exit (${JSON.stringify(portal)})`);
    check(portal.cam < 12, `camera snaps to the exit portal (${portal.cam.toFixed(1)} m)`);
    await p.evaluate(() => { window.__mech.stop(); window.__mech.run(0.15); });
    await shot(p, 'mech-portal-exit');
    await p.evaluate(() => {
      const g = window.__game, q = g.L.portals[0], a = q.a, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      window.__mech.place(a.x - fx * 4, a.y - 1.3, a.z - fz * 4, 0, 0, 0);
      g.player.grounded = true;
      window.__mech.run(0.3);
    });
    await shot(p, 'mech-portal-entry');

    // راهنمای بار اول (خارج از آموزش)
    const hint = await p.evaluate(() => {
      const g = window.__game, e = g.L.route.findIndex((x) => x.type === 'rail');
      const pid = g.L.route[e - 1].b.p;
      g.save.data.mechSeen = {};
      window.__mech.ground(pid, 0, 0, 0);
      window.__mech.run(0.1);
      const el = document.getElementById('hint');
      return { seen: !!g.save.data.mechSeen.rail, text: el ? el.textContent : '' };
    });
    check(hint.seen && hint.text.includes('ریل'), `first-time rail hint (${hint.text.slice(0, 40)})`);

    // رقبای فیزیکی همهٔ مسیر را تا پایان می‌روند
    const race = await p.evaluate(() => {
      const g = window.__game, M = window.__mech;
      g.bots.reset(); g.bots.start();
      M.events.length = 0;
      M.run(70, () => g.bots.bots.every((b) => b.finished));
      return { fin: g.bots.bots.filter((b) => b.finished).length, n: g.bots.bots.length };
    });
    check(race.fin === race.n, `physics rivals finish the mechanics course (${race.fin}/${race.n})`);
    check(errs.length === 0, `desktop: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }

  // ---------- Pixel 7، کیفیت کم: رقبای ساده (بدون فیزیک) و نمای نزدیک ----------
  {
    const { browser, p, errs } = await boot({ ...devices['Pixel 7'] }, 'low');
    await startCourse(p, ['rail', 'portal', 'updraft', 'speedpad'], 60, false);
    const kin = await p.evaluate(() => {
      const g = window.__game, M = window.__mech;
      g.bots.reset(); g.bots.start();
      const modes = new Set();
      M.run(80, () => { for (const b of g.bots.bots) modes.add(b.mode); return g.bots.bots.every((b) => b.finished); });
      return { fin: g.bots.bots.filter((b) => b.finished).length, modes: [...modes] };
    });
    check(kin.fin === 6 && ['rail', 'fan', 'portalRun'].every((m) => kin.modes.includes(m)), `simple rivals grind, float and take portals (${JSON.stringify(kin)})`);
    await p.evaluate(() => {
      const g = window.__game, R = g.L.rails[0], a = R.pts[2], b = R.pts[3], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
      window.__mech.place(a[0], a[1] + 0.6, a[2], (dx / l) * 7.4, -1, (dz / l) * 7.4);
      window.__mech.run(0.6);
    });
    await shot(p, 'mech-rail-pixel7-low');
    check(errs.length === 0, `pixel7: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }

  // ---------- کیفیت زیاد: عکس‌های نزدیک با ذره‌های محیطی ----------
  if (SHOTS) {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 640 } }, 'high');
    await startCourse(p, ['updraft', 'portal', 'rail', 'speedpad'], 120);
    await p.evaluate(() => { const g = window.__game, f = g.L.fans[0], e = g.L.route.find((x) => x.type === 'fan'); const pid = g.L.route[g.L.route.indexOf(e) - 1].b.p; window.__mech.ground(pid, 0, 0, 0); window.__mech.run(0.8); });
    await shot(p, 'mech-updraft-high');
    await p.evaluate(() => { const g = window.__game, q = g.L.portals[0], a = q.a, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw); window.__mech.place(a.x - fx * 5, a.y - 1.3, a.z - fz * 5, 0, 0, 0); window.__mech.run(0.6); });
    await shot(p, 'mech-portal-high');
    await p.evaluate(() => { const g = window.__game, d = g.L.pads[0]; window.__mech.ground(d.p, 0, d.lz - 3, 0); window.__mech.run(0.3); });
    await shot(p, 'mech-speedpad-high');
    check(errs.length === 0, `high: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
