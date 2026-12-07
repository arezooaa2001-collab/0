// آزمون مرورگر «سینما» (Playwright): دوربین سینمایی، موسیقی پویا و آب‌وهوای اثرگذار.
// حلقهٔ رندر به حالت فقط‌رندر (overlay) می‌رود و آزمون خود g.frame() را با dt ثابت ۱/۶۰ صدا می‌زند (همان مسیر واقعی
// ورودی ← فیزیک ← رویدادها ← دوربین)، پس نتیجه به سرعت SwiftShader بستگی ندارد. ورودی با صفحه‌کلید واقعی (W) است.
// اجرا: node build.mjs --out <dir> && python3 -m http.server 4245 -d <dir>  سپس  node tests/cinema-flow.cjs [url] [shotsDir]
const { chromium, devices } = require('playwright');
const fs = require('fs');

const URL = process.argv[2] || 'http://localhost:4245/index.html';
const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };

async function boot(ctxOpts, quality) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|WebGL|AudioContext/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await p.evaluate((q) => {
    const g = window.__game;
    g.save.s.quality = q;
    g.applyQuality();
    const l = document.getElementById('progLogin');
    if (l) l.remove();
    // آزمون گام‌ها را خودش می‌زند: dt ثابت، و بین گام‌ها فقط رندر
    g.clock.getDelta = () => 1 / 60;
    window.__cin = {
      step(n, until) {
        const o = g.overlay, r = g.render;
        g.overlay = null;
        g.render = () => {};
        let k = 0;
        try { for (; k < n; k++) { g.frame(); if (until && until()) return k; } } finally { g.overlay = o; g.render = r; }
        return -1;
      },
      ang: (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))),
    };
  }, quality);
  await p.waitForTimeout(800);
  await p.evaluate(() => { const l = document.getElementById('progLogin'); if (l) l.remove(); });
  return { browser, p, errs };
}
const shot = async (p, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(900); // چند فریم رندر (حلقهٔ فقط‌رندر)
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};

// شروع مرحله با هوای مشخص؛ پرواز معرفی و شمارش معکوس رد می‌شود و حلقه به حالت فقط‌رندر می‌رود
async function startCourse(p, { weather = 'clear', level = 40, seq, salt = 11 } = {}) {
  await p.evaluate(({ weather, level, seq, salt }) => {
    const g = window.__game;
    g.overlay = null;
    g.cinema.weather.forceNext = weather;
    const extra = { kind: 'cinema-test', salt, noProgress: true, noPowerups: true, noShortcuts: true, noBoss: true };
    if (seq) extra.sequence = seq;
    g.startLevel(level, extra);
    g.rig.fly && (g.rig.fly.t = g.rig.fly.T);
  }, { weather, level, seq, salt });
  await p.evaluate(() => {
    const g = window.__game;
    window.__cin.step(3, () => g.state === 'countdown');
    if (g.state === 'countdown') g.go();
    g.overlay = { frame: () => true };
  });
}

async function cameraChecks(p, tag) {
  // ---------- دکمهٔ توقف: روشن کردن دوربین سینمایی ----------
  const pb = await p.evaluate(() => {
    const g = window.__game;
    g.pause();
    const b = document.getElementById('pCinema');
    b.scrollIntoView({ block: 'center' }); // کارت توقف در گوشی افقی اسکرول می‌خورد
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: b.textContent, w: r.width, h: r.height, top: hit === b || b.contains(hit) };
  });
  check(pb.w > 40 && pb.h > 24 && pb.top, `${tag}: pause button visible and tappable at its centre (${pb.text})`);
  await shot(p, `${tag}-pause`);
  await p.click('#pCinema');
  const on = await p.evaluate(() => ({ en: window.__game.cinema.cam.enabled, text: document.getElementById('pCinema').textContent }));
  check(on.en && /روشن/.test(on.text), `${tag}: pause button turns the cinematic camera on (${on.text})`);
  await p.evaluate(() => window.__game.resume());

  // ---------- پرش بزرگ: نمای قهرمانی؛ کنترل همچنان رو به جهت دویدن ----------
  await p.keyboard.down('KeyW');
  const hero = await p.evaluate(() => {
    const g = window.__game, pl = g.player, C = window.__cin, cam = g.cinema.cam;
    C.step(40); // دویدن روی سکوی شروع
    const chasePitch = cam.state().camPitch;
    pl.boostT = 3;
    pl.vel.set(Math.sin(g.rig.yaw) * pl.baseSpeed * 1.3, 0, Math.cos(g.rig.yaw) * pl.baseSpeed * 1.3);
    pl.jumpBuf = 0.2;
    C.step(1, () => cam.shot && cam.shot.kind === 'hero');
    C.step(14);
    const s = cam.state();
    const v = Math.atan2(pl.vel.x, pl.vel.z);
    return { kind: s.kind, w: +s.w.toFixed(2), camVsCtrl: +C.ang(s.camYaw, s.ctrlYaw).toFixed(2), velVsCtrl: +C.ang(v, s.ctrlYaw).toFixed(2), up: +(s.camPitch - chasePitch).toFixed(2), bars: document.querySelector('.cinema-bars').classList.contains('on') };
  });
  check(hero.kind === 'hero' && hero.w > 0.2, `${tag}: big jump switches to the low hero angle (${JSON.stringify(hero)})`);
  check(hero.up > 0.15 && hero.camVsCtrl > 0.15 && hero.velVsCtrl < 0.35, `${tag}: low side angle looking up while W still runs along the route direction`);
  check(hero.bars, `${tag}: letterbox bars on during the shot`);
  await shot(p, `${tag}-hero`);
  const back = await p.evaluate(() => { const g = window.__game, cam = g.cinema.cam; window.__cin.step(120, () => !cam.shot && cam.w <= 0 && g.player.grounded); return { kind: cam.state().kind, w: cam.w, bars: document.querySelector('.cinema-bars').classList.contains('on') }; });
  check(!back.kind && back.w === 0 && !back.bars, `${tag}: blends back to the chase camera after landing`);
  await p.keyboard.up('KeyW');

  // ---------- دیواردوی: نمای پهلو ----------
  const wall = await p.evaluate(() => {
    const g = window.__game, pl = g.player, C = window.__cin, cam = g.cinema.cam, L = g.L;
    const e = L.route.find((r) => r.type === 'wallrun');
    if (!e) return { none: true };
    const c = g.course.colliders[e.wall];
    const side = e.side || 1, lx = side * (c.hx + 0.55), lz = -c.hz + 1.2;
    const x = c.cx + c.cos * lx + c.sin * lz, z = c.cz - c.sin * lx + c.cos * lz;
    cam.cool = 0;
    pl.spawn({ x, y: c.top - 1.6, z }, Math.atan2(c.sin, c.cos));
    pl.pos.y = c.top - 1.6;
    pl.vel.set(c.sin * 8, 1.5, c.cos * 8);
    pl.grounded = false; pl.groundCol = null;
    g.rig.snap(pl.pos, Math.atan2(c.sin, c.cos));
    C.step(30, () => cam.shot && cam.shot.kind === 'wall' && cam.w > 0.6);
    const s = cam.state();
    return { kind: s.kind, onWall: !!pl.wall, w: s.w, camVsCtrl: C.ang(s.camYaw, s.ctrlYaw), ctrlVsWall: C.ang(s.ctrlYaw, Math.atan2(c.sin, c.cos)) };
  });
  if (wall.none) check(false, `${tag}: course has a wallrun`);
  else {
    check(wall.kind === 'wall' && wall.onWall, `${tag}: wallrun switches to the side tracking shot (${JSON.stringify(wall)})`);
    check(wall.camVsCtrl > 0.5 && wall.ctrlVsWall < 0.6, `${tag}: side view while the control yaw stays along the wall`);
    await shot(p, `${tag}-wall`);
    // توقف وسط نما (و عکاسی از صفحهٔ توقف): نما قطع و نوارها برداشته می‌شوند
    const pz = await p.evaluate(() => { const g = window.__game; g.pause(); const r = { kind: g.cinema.cam.state().kind, bars: document.querySelector('.cinema-bars').classList.contains('on') }; g.resume(); return r; });
    check(!pz.kind && !pz.bars, `${tag}: pausing mid-shot cuts back (no bars on the pause/photo screen)`);
  }

  // ---------- حرکت نمایشی: چرخش کوتاه، فرود عالی: نمای آهسته ----------
  const trick = await p.evaluate(() => {
    const g = window.__game, pl = g.player, C = window.__cin, cam = g.cinema.cam, L = g.L;
    cam.cut(); cam.cool = 0; cam.orbitCool = 0;
    const P = L.platforms[L.start.plat];
    pl.spawn({ x: P.x, y: P.top + 0.1, z: P.z }, P.yaw);
    pl.groundCol = g.course.colliders[P.id]; pl.lastGround = pl.groundCol; pl.grounded = true;
    g.rig.snap(pl.pos, P.yaw);
    C.step(5);
    pl.vel.set(0, 11, 0); pl.grounded = false; pl.groundCol = null;
    pl.trickBuf = 0.25;
    const k = C.step(20, () => cam.count.orbit > 0);
    const orbit = cam.count.orbit;
    let slow = 0;
    C.step(200, () => { if (g.extras.cinema > 0) slow = Math.max(slow, g.extras.cinema); return cam.count.land > 0 && pl.grounded; });
    return { k, orbit, land: cam.count.land, slow, scale: g.extras.cinemaScale };
  });
  check(trick.orbit > 0, `${tag}: trick starts the short orbit (${JSON.stringify(trick)})`);
  check(trick.land > 0 && trick.slow > 0 && trick.scale === 0.35, `${tag}: perfect trick landing gives the slow-motion angle`);

  // ---------- اول‌شخص: خاموش ----------
  const fp = await p.evaluate(() => {
    const g = window.__game, pl = g.player, C = window.__cin, cam = g.cinema.cam;
    C.step(60);
    cam.cut(); cam.heroCool = 0; cam.cool = 0;
    g.save.s.firstPerson = true;
    pl.grounded = true; pl.vel.set(Math.sin(g.rig.yaw) * pl.baseSpeed * 1.4, 0, Math.cos(g.rig.yaw) * pl.baseSpeed * 1.4); pl.jumpBuf = 0.2;
    C.step(3);
    const k = cam.state().kind;
    g.save.s.firstPerson = false;
    return k;
  });
  check(!fp, `${tag}: no cinematic shots in first person`);
}

async function musicChecks(p, tag) {
  await p.keyboard.down('KeyW');
  const m = await p.evaluate(() => {
    const g = window.__game, pl = g.player, C = window.__cin, M = g.cinema.music;
    const L = g.L, P = L.platforms[L.start.plat];
    pl.spawn({ x: P.x, y: P.top + 0.05, z: P.z }, P.yaw);
    pl.groundCol = g.course.colliders[P.id]; pl.lastGround = pl.groundCol; pl.grounded = true;
    g.rig.snap(pl.pos, P.yaw);
    C.step(30);
    const low = M.state();
    // زیاد: سرعت بالا (پد سرعت) و نوار جریان پر، روی دوندهٔ ثابت تا از سکو نیفتد
    const out = [];
    for (let i = 0; i < 360; i++) {
      pl.flow = 1; pl.boostT = 1;
      pl.pos.set(P.x, P.top + 0.05, P.z); pl.grounded = true; pl.groundCol = g.course.colliders[P.id];
      pl.vel.set(Math.sin(P.yaw) * pl.baseSpeed * 1.25, 0, Math.cos(P.yaw) * pl.baseSpeed * 1.25);
      C.step(1);
    }
    const high = M.state();
    return { low, high };
  });
  await p.keyboard.up('KeyW');
  check(m.high.energy > 0.6 && m.low.energy < 0.35, `${tag}: music energy follows speed and flow (${m.low.energy.toFixed(2)} → ${m.high.energy.toFixed(2)})`);
  check(m.high.tempo > 1.1 && m.high.tempo <= 1.18 && m.low.tempo < 1.07, `${tag}: tempo rises with energy (×${m.low.tempo} → ×${m.high.tempo}, ≤ +18%)`);
  check(m.high.intensity > m.low.intensity + 0.3 && m.high.open > 0.85, `${tag}: more layers and an open filter at high energy (intensity ${m.low.intensity.toFixed(2)} → ${m.high.intensity.toFixed(2)}, lp open ${m.high.open})`);
  // صدای واقعی (اگر AudioContext اجرا می‌شود): BPM و لایه‌ها پس از چند میزان
  await p.waitForTimeout(3500);
  const live = await p.evaluate(() => window.__game.cinema.music.state());
  if (live.running && live.baseBpm) {
    check(live.bpm >= Math.round(live.baseBpm * 1.08), `${tag}: scheduler BPM ${live.baseBpm} → ${live.bpm} at bar boundary`);
    check(live.layers && live.layers.arp > 0.8 && live.layers.lead > 0.3, `${tag}: arp/lead layers up (${JSON.stringify(live.layers && { arp: +live.layers.arp.toFixed(2), lead: +live.layers.lead.toFixed(2), drive: +live.layers.drive.toFixed(2) })})`);
    check(live.lp > 2000, `${tag}: music low-pass opened (${Math.round(live.lp)} Hz)`);
  } else console.log('info', `${tag}: AudioContext not running here; live BPM check skipped`);
  // افتادن: افت فوری
  const drop = await p.evaluate(() => {
    const g = window.__game, M = g.cinema.music;
    g.respawnPlayer(true);
    window.__cin.step(6);
    return M.state();
  });
  check(drop.energy < 0.15 && drop.open <= 0.2 && drop.tempo < 1.04, `${tag}: falling drops the music back (energy ${drop.energy.toFixed(2)}, open ${drop.open}, tempo ×${drop.tempo})`);
  // پایان مسیر: شدت خود بازی کف است (دوبار حساب نمی‌شود)
  const fin = await p.evaluate(() => { const M = window.__game.cinema.music; M.energy = 1; M.base = 0.9; M.push(true); const a = M.state().intensity; M.energy = 0; M.push(true); const b = M.state().intensity; return { a, b }; });
  check(fin.a <= 1 && fin.b >= 0.9, `${tag}: finish-line intensity is a floor, not added (${fin.b.toFixed(2)}..${fin.a.toFixed(2)})`);
  // آزمایشگاه خاموش: همان موسیقی ۴.۰
  const off = await p.evaluate(() => { const g = window.__game, M = g.cinema.music; g.save.s.lab.dynMusic = false; window.__cin.step(15); const s = M.state(); g.save.s.lab.dynMusic = true; return s; });
  check(off.tempo === 1 && off.open === 1 && Math.abs(off.intensity - off.base) < 1e-9, `${tag}: lab off restores the plain 4.0 music`);
}

// هوای مشخص: اثر، چیپ، ظاهر و پاداش
async function weatherChecks(p, tag, kind, opts = {}) {
  await startCourse(p, { weather: kind, level: 60, salt: 23 });
  const s = await p.evaluate(() => {
    const g = window.__game, W = g.cinema.weather;
    window.__cin.step(180); // ۳ ثانیه: تغییر هوا کامل
    const st = W.state();
    const B = g.bots;
    st.shared = g.player.env === W.env && (!B.physics || (B.planner.env === W.env && B.bots.every((b) => !b.pilot || b.pilot.pl.env === W.env)));
    const chip = document.querySelector('.cinema-wx-chip'), r = chip.getBoundingClientRect();
    st.chipBox = { w: r.width, h: r.height, x: r.left, y: r.top };
    // هم‌پوشانی چیپ با بقیهٔ HUD سمت راست
    // هم‌پوشانی چیپ و هشدار تندباد با بقیهٔ HUD و دکمه‌های لمسی (راهنمای موقت و نام‌ها حساب نیستند)
    const others = [...document.querySelectorAll('#hud .hud-top > *, #hud .hud-bars > *:not(.cinema-wx-chip), #hud > *:not(.hud-top):not(.hud-bars):not(.hint):not(.trick-pop):not(.cinema-gust), #touch .tbtn, #socialEmote')];
    const hits = (r, list) => list.filter((n) => {
      const q = n.getBoundingClientRect();
      return n.offsetParent !== null && q.width > 0 && q.height > 0 && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1;
    }).map((n) => n.id || n.className);
    st.overlap = hits(r, others);
    st.inView = r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    const ge = document.querySelector('.cinema-gust');
    ge.classList.add('on');
    st.gustOverlap = hits(ge.getBoundingClientRect(), [...others, chip]);
    ge.classList.remove('on');
    st.mats = g.course.mats.top.roughness;
    const d = g.save.data.cinema;
    st.seen = !!(d && d.wxSeen && d.wxSeen[st.kind]);
    st.hint = !document.getElementById('hint').hidden ? document.getElementById('hint').textContent : '';
    return st;
  });
  check(s.on && s.kind === kind, `${tag} ${kind}: weather forced (k=${s.k}, bonus ${s.bonus})`);
  check(s.shared, `${tag} ${kind}: player, rivals and the rival planner share the weather env`);
  check(s.k === 0 || s.seen, `${tag} ${kind}: first-time explanation shown once (${s.hint.slice(0, 50)})`);
  check(!!s.chip && s.chipBox.w > 30 && s.inView && !s.overlap.length, `${tag} ${kind}: HUD chip «${s.chip}» shown in view without overlap ${s.overlap.join(',')}`);
  check(!s.gustOverlap.length, `${tag} ${kind}: gust warning box overlaps nothing ${s.gustOverlap.join(',')}`);
  const look = { rain: 'rain', storm: 'rain', snow: 'blizzard', fog: 'fog' }[kind] || null;
  if (look) check(s.dyn === look, `${tag} ${kind}: matching sky/particles (${s.dyn})`);
  if (kind === 'rain' || kind === 'storm') check(s.k === 0 || (s.env.accel < 1 && s.env.friction < 1), `${tag} ${kind}: slippery ground env (${JSON.stringify(s.env)})`);
  if (kind === 'snow') check(s.k === 0 || s.env.topSpeed < 1, `${tag} ${kind}: lower top speed (${s.env.topSpeed})`);
  if (kind === 'fog') check(s.fog >= 0.02 && s.beacons === 3, `${tag} fog: dense fog ${s.fog.toFixed(4)} and ${s.beacons} guide beacons`);
  // اثر واقعی روی فیزیک: همان حرکت با و بی هوا
  if (s.k > 0 && kind !== 'fog') {
    const fx = await p.evaluate((kind) => {
      const g = window.__game, pl = g.player, W = g.cinema.weather, L = g.L;
      const calm = { accel: 1, friction: 1, topSpeed: 1, windX: 0, windZ: 0 };
      const P = L.platforms[L.start.plat];
      const run = (env) => {
        pl.env = env;
        pl.spawn({ x: P.x, y: P.top + 0.05, z: P.z }, P.yaw);
        pl.groundCol = g.course.colliders[P.id]; pl.lastGround = pl.groundCol; pl.grounded = true;
        const v = pl.baseSpeed, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
        const inp = { x: 0, z: 0, mag: 0, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false };
        const h = 1 / 120;
        if (kind === 'snow') {
          // دویدن از ایست: سرعت بیشینه
          Object.assign(inp, { x: fx, z: fz, mag: 1 });
          let top = 0;
          for (let i = 0; i < 160; i++) { pl.step(h, inp, g.course, g.t); top = Math.max(top, Math.hypot(pl.vel.x, pl.vel.z)); pl.pos.set(P.x, pl.pos.y, P.z); }
          return top;
        }
        if (kind === 'rain' || kind === 'storm') {
          // ترمز از سرعت کامل: مسافت لغزیدن
          pl.vel.set(fx * v, 0, fz * v);
          const x0 = pl.pos.x, z0 = pl.pos.z;
          for (let i = 0; i < 120; i++) pl.step(h, inp, g.course, g.t);
          return Math.hypot(pl.pos.x - x0, pl.pos.z - z0);
        }
        // باد: پرش با تندباد کامل، جابه‌جایی پهلو
        pl.vel.set(fx * v, 7, fz * v); pl.grounded = false; pl.groundCol = null;
        pl.pos.y = P.top + 6;
        const x0 = pl.pos.x, z0 = pl.pos.z;
        Object.assign(inp, { x: fx, z: fz, mag: 1 });
        for (let i = 0; i < 90; i++) pl.step(h, inp, g.course, g.t);
        return Math.abs((pl.pos.x - x0) * fz - (pl.pos.z - z0) * fx);
      };
      let wenv = W.env;
      if (kind === 'wind') { const ax = W.plan.axis; wenv = { ...calm, windX: ax.x * W.k, windZ: ax.z * W.k }; }
      const a = run(calm), b = run(wenv);
      pl.env = W.env;
      return { calm: a, weather: b };
    }, kind);
    const ok = kind === 'snow' ? fx.weather < fx.calm * 0.97 : fx.weather > fx.calm + (kind === 'wind' ? 0.1 : 0.3);
    check(ok, `${tag} ${kind}: real Player physics feels it (calm ${fx.calm.toFixed(2)} vs ${fx.weather.toFixed(2)})`);
  }
  // تندباد: هشدار ۱ ثانیه قبل، صدا، خط‌های باد، باد واقعی در env
  if ((kind === 'wind' || kind === 'storm') && s.k > 0) {
    const gst = await p.evaluate(() => {
      const g = window.__game, W = g.cinema.weather, C = window.__cin;
      let sounds = 0;
      const a = g.audio, og = a.gust;
      a.gust = (pan) => { sounds++; return og.call(a, pan); };
      const t0 = W.plan.list[0].t;
      g.raceTime = t0 - 0.9;
      C.step(2);
      const warn = W.state().gust;
      const hintHidden = document.getElementById('hint').hidden;
      C.step(90); // اوج تندباد
      const mid = W.state();
      a.gust = og;
      return { warn, hintHidden, sounds, wind: mid.wind, env: mid.env, streaks: mid.streaks };
    });
    check(gst.warn && gst.sounds === 1 && gst.hintHidden, `${tag} ${kind}: gust warning icon + whoosh ~1 s before the gust (hint cleared for it)`);
    check(Math.abs(gst.wind) > 0.4 && Math.hypot(gst.env.windX, gst.env.windZ) > 0.4 && gst.streaks, `${tag} ${kind}: gust pushes (wind ${gst.wind.toFixed(2)} m/s) with visible streaks`);
  }
  if (opts.shot) await shot(p, `${tag}-${kind}`);
  // پاداش در نتیجه
  const fin = await p.evaluate(() => {
    const g = window.__game;
    let got = null;
    const off = g.on('finish', (ctx) => { got = { lines: ctx.lines.slice(), mul: ctx.rewardMul }; });
    g.finishRace({});
    off();
    return got;
  });
  const b = s.bonus;
  check(b === 0 ? !fin.lines.some((l) => /پاداش/.test(l) && /سکه/.test(l) && /🌧️|❄️|🌫️|💨|⛈️/.test(l)) : fin.lines.some((l) => l.includes('٪ سکه')) && Math.abs(fin.mul - (1 + b)) < 1e-6, `${tag} ${kind}: results bonus ×${fin.mul.toFixed(2)} ${fin.lines.filter((l) => /٪ سکه/.test(l)).join(' ')}`);
  await p.evaluate(() => { const g = window.__game; g.ui.hideResults(); g.overlay = null; g.toMenu(); window.__cin.step(2); g.overlay = { frame: () => true }; });
}

(async () => {
  // ---------- دسکتاپ (کیفیت زیاد: سایه‌روشن و دانه): دوربین، موسیقی، هر پنج هوا ----------
  {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 640 } }, 'high');
    await startCourse(p, { weather: 'clear', level: 40, seq: ['hop', 'hop', 'wallrun', 'hop', 'hop'] });
    await cameraChecks(p, 'desktop');
    await musicChecks(p, 'desktop');
    for (const k of ['rain', 'snow', 'fog', 'wind', 'storm']) await weatherChecks(p, 'desktop', k, { shot: true });
    // هوای صاف / آزمایشگاه خاموش: بدون چیپ و بدون اثر
    await p.evaluate(() => { window.__game.save.s.lab.weatherFx = false; });
    await startCourse(p, { weather: 'storm', level: 60, salt: 23 });
    const off = await p.evaluate(() => { const g = window.__game, W = g.cinema.weather; window.__cin.step(10); return { st: W.state(), env: g.player.env }; });
    check(!off.st.on && off.env.accel === 1 && off.env.windX === 0 && !off.st.chip, 'desktop: weatherFx lab off = no weather effect or chip');
    await p.evaluate(() => { window.__game.save.s.lab.weatherFx = true; });
    check(errs.length === 0, `desktop: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  // ---------- Pixel 7 عمودی: طوفان (چیپ، هشدار، خط باد) و دوربین ----------
  {
    const { browser, p, errs } = await boot({ ...devices['Pixel 7'] }, 'medium');
    await startCourse(p, { weather: 'clear', level: 40, seq: ['hop', 'hop', 'wallrun', 'hop', 'hop'] });
    await cameraChecks(p, 'pixel7');
    await weatherChecks(p, 'pixel7', 'storm', { shot: true });
    await weatherChecks(p, 'pixel7', 'fog', { shot: true });
    check(errs.length === 0, `pixel7: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  // ---------- Pixel 7 افقی ----------
  {
    const d = devices['Pixel 7 landscape'] || { ...devices['Pixel 7'], viewport: { width: 915, height: 412 } };
    const { browser, p, errs } = await boot({ ...d }, 'medium');
    await startCourse(p, { weather: 'clear', level: 40, seq: ['hop', 'hop', 'wallrun', 'hop', 'hop'] });
    await cameraChecks(p, 'landscape');
    await weatherChecks(p, 'landscape', 'wind', { shot: true });
    await weatherChecks(p, 'landscape', 'rain', { shot: true });
    check(errs.length === 0, `landscape: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  console.log(fails ? `\n${fails} FAILED` : '\nall cinema flow checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
