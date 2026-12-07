// «آرش»: دوست همراه. دو حالت در 🏁: «🤝 مسابقهٔ تیمی» (تو و آرش در برابر دو تیم رقیب، پاس دادن قدرتی)
// و «🧩 همکاری» (مسیرهای دونفره: پرتاب از روی دست، دروازهٔ صفحه‌دار، پل متحرک، دروازهٔ تیمی).
// آرش یک خلبان فیزیکی جدا (BotManager خودش) است؛ جزو رقبای بازی (g.bots) نیست، پس رتبه و گفت‌وگوی رقبا دست نمی‌خورد.
import { BotManager } from './bots.js';
import { CoPilot, CoopRuntime, pilotSpeedFor } from './buddy-pilot.js';
import { makeCoopLevel, coopLevelFor } from './buddy-course.js';
import { CoopVis, addScarf, removeScarf } from './buddy-vis.js';
import { ARASH, ARASH_LOOKS, BUDDY_COSMETICS, BUDDY_OUTFIT, FRIEND_REWARDS, FRIEND_MAX, buddyState, friendLevel, raceXp, addFriendXp, lookUnlocked, pickLine, teamScores } from './buddy-data.js';
import { COSMETICS, POWERUPS } from './progression-data.js';
import { OUTFITS } from './config.js';
import { generateValidLevel } from './solver.js';
import { bounds } from './a11y-touch.js';
import { fa, faNum, clamp, escapeHtml } from './util.js';

const CSS = `
.buddy-card{display:flex;align-items:center;gap:10px;padding:10px 12px;margin:8px 0;border-radius:14px;background:linear-gradient(120deg,rgba(47,174,106,.22),rgba(255,159,28,.16));border:1px solid rgba(255,255,255,.12)}
.buddy-card .av{font-size:28px;line-height:1}
.buddy-card .tx{flex:1;min-width:0;font-size:12.5px;line-height:1.6}
.buddy-card .tx b{color:#9dffc4}
.buddy-card .bar{height:6px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden;margin-top:3px}
.buddy-card .bar i{display:block;height:100%;background:linear-gradient(90deg,#2fae6a,#ff9f1c)}
.buddy-card .btn{flex:none}
.buddy-pass{position:absolute;z-index:3;width:62px;height:62px;border-radius:18px;border:2px solid rgba(255,255,255,.35);background:linear-gradient(145deg,rgba(47,174,106,.45),rgba(255,159,28,.3));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#fff;display:grid;place-items:center;align-content:center;padding:0;line-height:1;pointer-events:auto;touch-action:none;box-shadow:0 6px 18px rgba(0,0,0,.35);font-family:inherit}
.buddy-pass .ic{font-size:26px;line-height:1}
.buddy-pass .lb{font-size:10px;font-weight:800;margin-top:2px;opacity:.9}
.buddy-pass .key{position:absolute;bottom:-7px;left:50%;transform:translateX(-50%);font:800 10px/1 inherit;background:#17142b;border:1px solid rgba(255,255,255,.35);border-radius:6px;padding:2px 5px;color:#ffd27a;white-space:nowrap}
.buddy-pass.dim{opacity:.55}
.buddy-pass.has{border-color:#9dffc4;box-shadow:0 0 0 2px rgba(61,255,138,.35),0 0 20px rgba(61,255,138,.45)}
.buddy-pass.desk{left:max(16px,env(safe-area-inset-left));top:calc(max(12px,env(safe-area-inset-top)) + 62px * max(1,var(--a11y-ts,1)))}
`;
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const PU = (id) => POWERUPS.find((p) => p.id === id);

export function install(g) {
  const save = g.save, ui = g.ui, modes = g.modes;
  if (!modes) return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  // ---------- جایزه‌های دوستی در فهرست‌های بازی ----------
  for (const { list, it } of BUDDY_COSMETICS) {
    const arr = COSMETICS[list];
    if (arr && !arr.some((x) => x.id === it.id)) arr.push(it);
    const lk = g.cosmetics && g.cosmetics.looks;
    if (lk && !lk.byId[it.id]) { lk.items.push(it); lk.byId[it.id] = it; }
  }
  if (!OUTFITS.some((o) => o.id === BUDDY_OUTFIT.id)) OUTFITS.push(BUDDY_OUTFIT);
  const state = () => buddyState(save.data);

  // ---------- وضعیت ----------
  const B = { kind: null, mgr: null, bot: null, pilot: null, rt: null, vis: null, scarf: null, bag: null, bagT: 0, holdT: 0, holdCd: 0, behindT: 0, hudT: 0, hud: '', seen: new Set(), lastSay: -99, recent: [], teams: null, fsSaid: 0 };
  g.buddy = B; // برای آزمون‌ها و اشکال‌زدایی

  const look = () => {
    const s = state();
    return ARASH_LOOKS.find((l) => l.id === s.look && lookUnlocked(s, l.id)) || ARASH_LOOKS[0];
  };
  function say(cat, prio = false, arg) {
    if (!B.mgr) return;
    const now = performance.now() / 1000;
    if (now - B.lastSay < (prio ? 2.5 : 7)) return;
    if (!prio && save.s.botChat === false) return;
    let s = pickLine(cat, Math.random, B.recent);
    if (!s) return;
    if (arg !== undefined) s = s.replace('{}', arg);
    B.lastSay = now;
    B.recent.push(s);
    if (B.recent.length > 6) B.recent.shift();
    g.chat.botSay(ARASH, s, 0);
  }
  B.say = say;
  const emote = (a, d = 1.6) => { if (B.bot && B.bot.char.emote) B.bot.char.emote(a, d); };

  // ---------- ساختن و برداشتن آرش ----------
  function despawn() {
    if (B.rt && g.course && g.course.pw) B.rt.detach(g.course.pw);
    if (B.vis) B.vis.dispose();
    if (B.scarf) removeScarf(B.scarf);
    if (B.mgr) B.mgr.removeFrom(g.scene);
    Object.assign(B, { mgr: null, bot: null, pilot: null, rt: null, vis: null, scarf: null, bag: null, holdT: 0, behindT: 0 });
    ui.placeTag(ARASH.id, 0, 0, 1, false);
    showPass(false);
  }
  function spawn(kind) {
    despawn();
    const L = g.L, Lk = look();
    B.kind = kind;
    const mgr = new BotManager(L, g.course, [ARASH], [Lk.look], { physics: true, events: botEvents(), planMs: g.isTouch ? 0.9 : 0.8 });
    const bot = mgr.bots[0];
    bot.pilot = new CoPilot(mgr, bot, 'buddy');
    bot.lane = -0.3;
    mgr.addTo(g.scene);
    mgr.reset();
    bot.pilot.setup(pilotSpeedFor(g.player.baseSpeed) * (kind === 'team' ? 0.97 : 1.04));
    const sp = L.platforms[L.start.plat];
    bot.pilot.reset({ p: L.start.plat, lx: clamp(kind === 'team' ? 2.2 : -1.0, -sp.sx / 2 + 0.6, sp.sx / 2 - 0.6), lz: -3.4 }, L.start.yaw, mgr.lastT);
    Object.assign(B, { mgr, bot, pilot: bot.pilot, bag: null, bagT: 0, holdT: 0, holdCd: 0, behindT: 0, hud: '', seen: new Set(), fsSaid: 0, lastSay: -99 });
    B.scarf = addScarf(bot.char, Lk.scarf);
    ui.ensureTag(ARASH.id, ARASH.name, ARASH.color);
    if (kind === 'coop' && L.coop && L.coop.length) {
      const rt = (B.rt = new CoopRuntime(L, { failsafe: true, events: coopEvents() }));
      rt.attach(g.course.pw);
      rt.attach(mgr.world);
      rt.attach(mgr.planWorld);
      bot.pilot.rt = rt;
      rt.setActors(g.player, bot.pilot.pl, null, bot.pilot);
      B.vis = new CoopVis(L, g.scene, g.quality);
    }
    if (kind === 'team') showPass(true);
  }
  function botEvents() {
    return {
      botFell: () => say('buddyFell'),
      botRespawn: (b) => g.particles && g.particles.poof(b.pilot.pl.pos, [0.4, 1, 0.6]),
      botFinished: () => emote('cheer', 2),
    };
  }

  // ---------- رویدادهای همکاری ----------
  function coopEvents() {
    return {
      ready: () => say('boostReady', true),
      boost: (ci, auto) => {
        save.data.buddy.boosts = (state().boosts || 0) + (auto ? 0 : 1);
        if (!auto) { emote('cheer', 1.2); say('boosted', true); }
        g.audio.powerup && g.audio.powerup('spring');
        g.particles && g.particles.burst({ x: g.player.pos.x, y: g.player.pos.y + 0.4, z: g.player.pos.z }, [1, 0.7, 0.25], 40, 7);
        g.haptic && g.haptic(30);
      },
      climb: () => say('climb', true),
      launch: () => { say('launch', true); g.player.char.emote && g.player.char.emote('cheer', 1); },
      auto: () => { B.fsSaid++; say('autoBoost', true); },
      open: (ci, why) => {
        if (why === 'failsafe') { B.fsSaid++; say('failsafe', true); ui.toast('🛟 کمک خودکار: راه باز شد', 'good'); }
        else if (why === 'team') { say('teamOpen', true); emote('clap', 1.6); g.audio.checkpoint && g.audio.checkpoint(); }
      },
      opened: (ci) => { if (B.rt && B.rt.S[ci].el.type === 'bridge' && !B.rt.S[ci].passed[0]) say('bridgeDown', true); },
      passed: (ci, k) => {
        if (k !== 0 || !B.rt) return;
        const S = B.rt.S[ci], p = g.L.platforms[S.resP];
        // سکوی بعد از عنصر = پرچم ذخیره (اگر بازیکن بیفتد همین‌جا برمی‌گردد)
        if (p && p.order > g.checkpoint.order) {
          g.checkpoint = { plat: p.id, order: p.order };
          g.extras.onCheckpoint && g.extras.onCheckpoint();
          ui.toast('🚩 پرچم ذخیره شد', 'good');
        }
        if (S.el.type !== 'team') say('cheer');
      },
    };
  }

  // ---------- دکمهٔ «پاس» (مسابقهٔ تیمی) ----------
  let passBtn = null;
  function showPass(on) {
    if (!passBtn && on) {
      passBtn = h('button', 'buddy-pass', '<span class="ic">🤝</span><span class="lb">پاس</span>');
      passBtn.id = 'buddyPass';
      passBtn.setAttribute('aria-label', 'پاس دادن قدرتی به آرش یا گرفتن از او');
      if (!g.isTouch) { passBtn.classList.add('desk'); passBtn.appendChild(h('span', 'key', 'X')); }
      const go = (e) => { e.preventDefault(); e.stopPropagation(); pass(); };
      passBtn.addEventListener('pointerdown', go);
      (g.isTouch ? document.getElementById('touch') : document.getElementById('hud')).appendChild(passBtn);
    }
    if (passBtn) {
      passBtn.hidden = !on;
      B.placed = on && placePass();
    }
  }
  // جای دکمه: کنار دکمهٔ پرش، جایی که با هیچ دکمه/نواری هم‌پوشانی ندارد (وقتی دکمه‌های لمسی دیده می‌شوند)
  function placePass() {
    const b = passBtn;
    if (!b || b.hidden || !g.isTouch) return true;
    const jb = document.getElementById('tJump');
    const J = jb && jb.getBoundingClientRect();
    if (!J || !J.width) return false;
    b.style.left = b.style.top = '';
    const r = b.offsetWidth / 2 || 31, W = innerWidth, Bd = bounds(), GAP = 12;
    const obs = [];
    for (const el of document.querySelectorAll('#touch .tbtn, #socialEmote, #hud .hud-top button, #hud .hud-bars, #skipSec, .items-slot')) {
      if (el === b || el.hidden || el.closest('[hidden]') || (!el.offsetParent && getComputedStyle(el).position !== 'fixed')) continue;
      const R = el.getBoundingClientRect();
      // نوارهای بالا در طول مسابقه بلندتر می‌شوند (قدرتی‌ها، هدف مدال)
      if (R.width && R.height) obs.push(el.classList.contains('hud-bars') ? { left: R.left, right: R.right, top: R.top, bottom: R.bottom + 64 } : R);
    }
    const jx = J.left + J.width / 2, jy = J.top + J.height / 2, jr = J.width / 2;
    const lefty = !!save.s.leftHanded, s = lefty ? -1 : 1;
    const free = (x, y) => {
      if (x - r < Bd.x0 || x + r > Bd.x1 || y - r < Bd.y0 || y + r > Bd.y1) return false;
      if (lefty ? x + r > W * 0.5 : x - r < W * 0.5) return false;
      for (const R of obs) {
        const cx = Math.max(R.left, Math.min(x, R.right)), cy = Math.max(R.top, Math.min(y, R.bottom));
        if (Math.hypot(x - cx, y - cy) < r + GAP) return false;
      }
      return true;
    };
    const angles = [120, 135, 105, 150, 90, 165, 180, 75, 60, 195];
    let best = null;
    for (let d = jr + r + GAP; d < Math.max(W, innerHeight) && !best; d += 8) {
      for (const a of angles) {
        const rad = (a * Math.PI) / 180, x = jx + s * Math.cos(rad) * d, y = jy - Math.sin(rad) * d;
        if (free(x, y)) { best = [x, y]; break; }
      }
    }
    if (!best) best = [lefty ? Bd.x0 + r : Bd.x1 - r, Bd.y0 + r];
    b.style.left = `${Math.round(best[0] - r)}px`;
    b.style.top = `${Math.round(best[1] - r)}px`;
    return true;
  }
  const onResize = () => { clearTimeout(B._rt); B._rt = setTimeout(placePass, 80); };
  addEventListener('resize', onResize);
  addEventListener('orientationchange', onResize);
  const ACTIVE = ['jet', 'spring', 'shield', 'magnet', 'coin2'];
  const PU_OF = { jet: 'jetpack', spring: 'spring', shield: 'shield', magnet: 'magnet', coin2: 'coin2' };
  function mine() {
    const pu = g.player.pu;
    return ACTIVE.find((k) => (k === 'shield' ? pu.shield : pu[k] > 0.3)) || null;
  }
  function giveArash(type, amount) {
    const P = B.pilot;
    if (!P) return;
    if (type === 'shield') P.shield = true;
    else if (type === 'spring') P.pl.pu.spring = Math.max(P.pl.pu.spring, amount || 4);
    else B.bot.boostT = Math.max(B.bot.boostT || 0, type === 'jetpack' || type === 'jet' ? 3.5 : 2.5);
  }
  function pass() {
    if (B.kind !== 'team' || !B.mgr || g.state !== 'play') return;
    if (B.bag) {
      const t = B.bag;
      B.bag = null;
      g.extras.applyPowerup(t);
      say('passGive', true);
      save.data.buddy.passes = (state().passes || 0) + 1;
    } else {
      const k = mine();
      if (!k) { ui.toast('🤝 الان چیزی برای پاس دادن نیست؛ آرش جعبهٔ قدرتی بردارد، با این دکمه به تو می‌دهد.'); return; }
      const pu = g.player.pu, amt = k === 'shield' ? 1 : pu[k];
      if (k === 'shield') pu.shield = false;
      else pu[k] = 0;
      giveArash(PU_OF[k], amt);
      say('passTake', true);
      const d = PU(PU_OF[k]);
      ui.toast(`🤝 ${d ? d.icon + ' ' + d.name : ''} را به آرش دادی`, 'good');
      save.data.buddy.passes = (state().passes || 0) + 1;
    }
    g.audio.click && g.audio.click();
    updatePass();
  }
  function updatePass() {
    if (!passBtn || passBtn.hidden) return;
    const ic = passBtn.firstChild;
    const d = B.bag ? PU(B.bag) : null;
    const want = d ? d.icon : '🤝';
    if (ic.textContent !== want) ic.textContent = want;
    const has = !!B.bag, can = has || !!mine();
    passBtn.classList.toggle('has', has);
    passBtn.classList.toggle('dim', !can);
  }
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyX' || e.repeat || B.kind !== 'team' || !B.mgr || g.state !== 'play' || g.ui.chatOpen) return;
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
    pass();
  });
  let padPrev = false;
  function pollPad() {
    if (!navigator.getGamepads) return;
    let down = false;
    for (const gp of navigator.getGamepads()) if (gp && gp.buttons[13] && gp.buttons[13].pressed) down = true;
    if (down && !padPrev) pass();
    padPrev = down;
  }

  // ---------- هر فریم ----------
  g.on('player', (name, kind) => {
    if (name === 'onJump' && kind === 'ground' && B.rt && g.state === 'play') B.rt.tryBoost(g.player);
    if (name === 'onTrickLand' && kind && B.mgr && Math.random() < 0.3) say('cheer');
  });
  g.on('frame', (dt, realDt, st) => {
    if (!B.mgr) return;
    if (st === 'menu' || st === 'boot') return;
    const pl = g.player, mgr = B.mgr;
    const prog = g.bots.playerProgress(pl.lastGround ? pl.lastGround.p : null);
    mgr.setPlayerProgress(prog, st === 'play' && B.kind === 'team');
    mgr.update(dt, g.t, g.camera.position);
    if (B.rt && st === 'play') {
      B.rt.flightTick(pl, dt);
      B.rt.update(dt);
    }
    if (B.vis) B.vis.update(B.rt, dt, g.t);
    if (passBtn && !passBtn.hidden && !B.placed && (st === 'play' || st === 'countdown')) B.placed = placePass();
    if (st !== 'play') return;
    if (B.kind === 'team') teamFrame(dt, prog);
    else coopFrame(dt, prog);
  });
  // برچسب نام آرش همراه برچسب رقبا
  const ut = g.updateTags.bind(g);
  const tv = { x: 0, y: 0, z: 0 };
  g.updateTags = () => {
    ut();
    if (!B.bot) return;
    const c = B.bot.char, cam = g.camera;
    if (!c.root.visible || g.state === 'boot') { ui.placeTag(ARASH.id, 0, 0, 1, false); return; }
    const v = B._v || (B._v = cam.position.clone());
    c.headWorld(v);
    v.y += 0.42;
    const dist = v.distanceTo(cam.position);
    v.project(cam);
    const vis = v.z < 1 && v.z > -1 && dist < 70 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    tv.x = (v.x * 0.5 + 0.5) * innerWidth;
    tv.y = (-v.y * 0.5 + 0.5) * innerHeight;
    ui.placeTag(ARASH.id, tv.x, tv.y, clamp(1.25 - dist / 45, 0.6, 1.1), vis);
  };

  // ---------- مسابقهٔ تیمی ----------
  function teamFrame(dt, prog) {
    pollPad();
    const P = B.pilot, b = B.bot;
    // جعبه‌های قدرتی که آرش برمی‌دارد (در کیفش می‌ماند تا پاس بدهد)
    if (save.lab('powerups') && g.course.pw.powerups) {
      for (const box of g.course.pw.powerups) {
        if (box.taken) continue;
        const ex = box.x - b.pos.x, ey = box.y - (b.pos.y + 1), ez = box.z - b.pos.z;
        if (ex * ex + ey * ey + ez * ez < 1.5) {
          box.taken = true;
          box.respawn = 12;
          g.particles && g.particles.sparkle({ x: box.x, y: box.y, z: box.z }, [0.4, 1, 0.6], 12);
          if (!B.bag) { B.bag = box.type; B.bagT = 0; const d = PU(box.type); say('bagGot', true, d ? `${d.icon} ${d.name}` : ''); }
          else giveArash(box.type);
        }
      }
    }
    if (B.bag) {
      B.bagT += dt;
      if (B.bagT > 12) { giveArash(B.bag); B.bag = null; say('bagUse'); }
    }
    // اگر بازیکن خیلی عقب ماند، آرش کمی صبر می‌کند
    B.holdCd -= dt;
    const gap = (b.entry || 0) - prog;
    if (P.hold) {
      B.holdT -= dt;
      if (B.holdT <= 0 || gap < 4 || b.finished) { P.hold = false; B.holdCd = 14; }
    } else if (!b.finished && gap > 11 && B.holdCd <= 0 && P.pl.grounded) {
      P.hold = true;
      B.holdT = 5;
      say('waiting', true);
      emote('wave', 1.4);
    }
    B.hudT -= dt;
    if (B.hudT <= 0) {
      B.hudT = 0.3;
      updatePass();
      const sc = liveTeam();
      const t = `🤝 ${fa(sc.us)} امتیاز · رتبهٔ تیم ${fa(sc.rank)} از ${fa(sc.n)}${B.bag && PU(B.bag) ? ` · 🎒${PU(B.bag).icon}` : ''}`;
      if (t !== B.hud) { B.hud = t; modes.setHud(t); }
    }
  }
  // ترتیب لحظه‌ای (یا نهایی) همهٔ دونده‌ها
  function order(finalT) {
    const L = g.L, list = [];
    const est = (b, skill) => (b.finished ? b.finishTime : (finalT ?? g.raceTime) + (L.route.length - (b.entry || 0)) * (0.9 + (1 - skill)) + 2);
    const prog = g.bots.playerProgress(g.player.lastGround ? g.player.lastGround.p : null);
    list.push({ id: 'me', sort: finalT !== undefined ? finalT : g.raceTime + (L.route.length - prog) * 0.9 + 2 });
    if (B.bot) list.push({ id: ARASH.id, sort: est(B.bot, ARASH.skill), b: B.bot });
    for (const b of g.bots.bots) if (!b.out) list.push({ id: b.persona.id, sort: est(b, b.skill), b });
    list.sort((a, c) => a.sort - c.sort);
    return list;
  }
  function liveTeam() {
    const o = order();
    const sc = teamScores(o.map((x) => x.id), B.teams || []);
    const k = sc.findIndex((t) => t.id === 'us');
    return { us: k >= 0 ? sc[k].score : 0, rank: k + 1, n: sc.length };
  }

  // ---------- همکاری ----------
  function coopFrame(dt) {
    const rt = B.rt;
    B.hudT -= dt;
    // آرش که خیلی عقب مانده (مثلاً چند بار افتاده) کنار پرچم بازیکن ظاهر می‌شود
    const P = B.pilot, cp = g.checkpoint;
    const cpIdx = B.mgr.landIndex.get(cp.plat);
    if (cpIdx !== undefined && P.phase === 'route' && P.i < cpIdx - 6) B.behindT += dt;
    else B.behindT = 0;
    if (B.behindT > 4) {
      B.behindT = 0;
      if (P.warp(cp.plat, cpIdx + 1)) say('catchUp', true);
    }
    if (B.hudT > 0) return;
    B.hudT = 0.25;
    const t = coopHint(rt);
    if (t !== B.hud) { B.hud = t; modes.setHud(t); }
  }
  function coopHint(rt) {
    const pl = g.player, s = state();
    const tail = `🤝 دوستی سطح ${fa(friendLevel(s.xp).lvl)}`;
    if (!rt) return tail;
    const done = rt.S.filter((S) => S.passed[0] && S.passed[1]).length;
    const base = `🧩 ${fa(done)}/${fa(rt.S.length)} · ${tail}`;
    for (const S of rt.S) {
      const el = S.el, ci = S.ci;
      const onA = rt.on(pl, el.a);
      // اول کمک به آرش که پشت مانده
      if (S.passed[0] && !S.passed[1] && !S.latched) {
        if (el.type === 'gate' && rt.side(ci, pl) > 0) return once(ci, 'gateNeed', '🟢 روی صفحهٔ سبزِ این طرف بایست تا در برای آرش باز شود!');
        if (el.type === 'bridge' && rt.on(pl, el.b)) return once(ci, 'gateNeed', '🟢 روی صفحهٔ سبز بایست تا پل برای آرش پایین بماند!');
        continue;
      }
      if (S.passed[0]) continue;
      if (!onA) return base;
      if (el.type === 'boost') return rt.avail(ci) ? once(ci, 'boostReady', '🟠 برو روی دایرهٔ نارنجی و بپر — آرش پرتابت می‌کند!') : '⏳ صبر کن آرش برسد و دستش را قلاب کند…';
      if (el.type === 'gate') {
        if (rt.canPass(ci, 0)) return once(ci, 'gateFar', '🚪 در باز است — رد شو!');
        if (S.passed[1]) return '⏳ آرش آن طرف است؛ الان صفحه را برایت نگه می‌دارد…';
        return once(ci, 'gateYou', '🟢 روی صفحهٔ سبز بایست تا در برای آرش باز شود؛ بعد او برایت نگه می‌دارد.');
      }
      if (el.type === 'bridge') return rt.down(ci) ? '🌉 پل پایین است — بدو!' : once(ci, 'queue', '🔵 روی نشانهٔ آبی کنار دره بایست تا آرش از روی دستت به آن طرف بپرد.');
      if (el.type === 'team') return once(ci, 'team', '🟣 هر کدام روی یک صفحهٔ بنفش بایستید تا دروازهٔ آخر باز شود!');
    }
    return base;
  }
  // اولین بار که بازیکن به یک عنصر می‌رسد، آرش هم یک جمله می‌گوید
  function once(ci, cat, text) {
    const key = `${ci}:${cat}`;
    if (!B.seen.has(key)) { B.seen.add(key); say(cat, true); }
    return text;
  }

  // ---------- تعریف حالت‌ها ----------
  modes.register('team', {
    name: 'مسابقهٔ تیمی', icon: '🤝', unlockStars: 6, lengthMul: 0.85,
    desc: 'تو و آرش یک تیمید در برابر دو تیم رقیب. امتیاز تیم از رتبهٔ هر دو نفر است؛ قدرتی‌ها را با دکمهٔ «پاس» به هم بدهید!',
  }, () => ({
    prepare() {
      const rivals = g.bots.bots;
      for (let i = 4; i < rivals.length; i++) g.bots.setOut(rivals[i], true);
      const act = rivals.filter((b) => !b.out);
      B.teams = [{ id: 'us', name: 'تیم تو و آرش', members: ['me', ARASH.id] }];
      for (let i = 0; i + 1 < act.length; i += 2) B.teams.push({ id: `t${i}`, name: `تیم ${act[i].name} و ${act[i + 1].name}`, members: [act[i].persona.id, act[i + 1].persona.id] });
      spawn('team');
    },
    start() {
      if (B.mgr) B.mgr.start();
      say('teamStart', true);
    },
    fall() { say('playerFell'); },
    finishing(ctx) {
      const o = order(ctx.time);
      const ids = o.map((x) => x.id);
      const sc = teamScores(ids, B.teams || []);
      const k = sc.findIndex((t) => t.id === 'us');
      const tr = k + 1;
      B.place = ids.indexOf('me') + 1;
      ctx.win = tr === 1 && !ctx.lose;
      ctx.title = tr === 1 ? '🏆 تیم شما اول شد!' : tr === 2 ? '🥈 تیم شما دوم شد' : '🥉 تیم شما سوم شد';
      const indiv = ctx.rank === 1 ? 2 : ctx.rank === 2 ? 1.6 : ctx.rank === 3 ? 1.3 : 1;
      ctx.rewardMul *= [2, 1.5, 1.1][Math.min(2, k)] / indiv;
      const a = B.bot;
      if (a) ctx.extraStandings = [{ name: ARASH.name, color: ARASH.color, time: a.finished ? a.finishTime : 0, sort: o.find((x) => x.id === ARASH.id).sort }];
      B.score = sc;
      ctx.lines.push(...sc.map((t, i) => `${['🥇', '🥈', '🥉'][i] || '•'} ${t.name}: ${fa(t.score)} امتیاز`));
      if (ctx.win) modes.winStat('team');
      friendship(ctx, 'team', ctx.win, true);
      say(ctx.win ? 'teamWin' : 'teamLose', true);
      showPass(false);
    },
    results(ctx, res) {
      const el = document.getElementById('resRank');
      if (el && B.place) el.textContent = `${fa(B.place)} از ${fa(res.total)}`;
      document.getElementById('rNext').hidden = false;
    },
    next() { modes.begin('team'); },
    cleanup() { despawn(); B.kind = null; },
  }));

  modes.register('coop', {
    name: 'همکاری', icon: '🧩', unlockStars: 10, lengthMul: 1,
    level: (m) => coopLevelFor(m.baseLevel()),
    desc: 'مسیرهای دونفره با آرش: پرتاب از روی دست، دروازه‌های صفحه‌دار، پل متحرک و دروازهٔ تیمی. فقط با هم رد می‌شوید!',
  }, () => {
    const salt = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    let ex = null;
    const M = {
      prepare() {
        for (const b of g.bots.bots) g.bots.setOut(b, true);
        spawn('coop');
      },
      start() {
        if (B.mgr) B.mgr.start();
        say('coopStart', true);
      },
      fall() { say('playerFell'); },
      finishing(ctx) {
        const fs = B.rt ? B.rt.fsCount : 0;
        ctx.title = fs ? '🧩 با هم رسیدید!' : '🧩 همکاری بی‌نقص!';
        ctx.rewardMul *= 1.1;
        const a = B.bot;
        if (a) ctx.extraStandings = [{ name: ARASH.name, color: ARASH.color, time: a.finished ? a.finishTime : 0, sort: a.finished ? a.finishTime : ctx.time + 1 }];
        if (fs) ctx.lines.push(`🛟 کمک خودکار: ${fa(fs)} بار`);
        friendship(ctx, 'coop', true, !fs);
        save.data.buddy.coop = (state().coop || 0) + 1;
        say('coopDone', true);
        emote('dance1', 3);
      },
      results() { document.getElementById('rNext').hidden = false; },
      next() { modes.begin('coop'); },
      cleanup() { despawn(); B.kind = null; },
    };
    // مسیر همکاری با بذر ثابت (دوباره = همین مسیر)؛ modes.begin بعد از ساختن، extra را روی حالت می‌گذارد
    Object.defineProperty(M, 'extra', {
      configurable: true, enumerable: true,
      get: () => ex,
      set: (v) => { ex = v; if (v && typeof v === 'object') v.makeL = () => coopLevel(M.level || 8, salt); },
    });
    return M;
  });
  function coopLevel(level, salt) {
    try {
      const L = makeCoopLevel(level, salt);
      if (L) return L;
    } catch (e) { console.error(e); save.logError && save.logError(`coop: ${e && e.message}`); }
    return generateValidLevel(level, 'forward', salt, g.levelOpts({ noBoss: true }));
  }

  // ---------- دوستی ----------
  function friendship(ctx, kind, win, clean) {
    const s = state();
    s.races++;
    if (kind === 'team') { s.team++; if (win) s.wins++; }
    const n = raceXp(kind, win, clean);
    const r = addFriendXp(s, n);
    ctx.lines.push(`💚 دوستی با آرش +${fa(n)} (سطح ${fa(r.after)})`);
    for (const l of r.fresh) {
      const rw = FRIEND_REWARDS[l];
      s.claimed = Math.max(s.claimed, l);
      if (!rw) continue;
      if (rw.cosmetic && g.cosmetics) g.cosmetics.grant(rw.cosmetic);
      if (rw.outfit) { const o = save.data.owned.outfits; if (Array.isArray(o) && !o.includes(rw.outfit)) o.push(rw.outfit); }
      if (rw.coins) save.addCoins(rw.coins);
      ctx.lines.push(`🎁 جایزهٔ سطح ${fa(l)} دوستی: ${rw.text}`);
      ui.toast(`🎁 دوستی سطح ${fa(l)}: ${rw.text}`, 'gold');
    }
    if (r.after > r.before) setTimeout(() => say('friendUp', true), 2500);
    save.save();
  }

  // ---------- کارت آرش در 🏁 ----------
  const build0 = modes.build.bind(modes);
  modes.build = () => {
    build0();
    try { card(); } catch (e) { console.error(e); }
  };
  function card() {
    const body = modes.body, rank = body && body.querySelector('.modes-rank');
    if (!rank) return;
    const s = state(), fl = friendLevel(s.xp), L = look();
    const next = fl.lvl < FRIEND_MAX ? FRIEND_REWARDS[fl.lvl + 1] : null;
    const c = h('div', 'buddy-card');
    c.id = 'buddyCard';
    c.innerHTML = `<span class="av">🧣</span><div class="tx"><b>${escapeHtml(ARASH.name)}</b> · دوستی سطح ${fa(fl.lvl)} · لباس «${escapeHtml(L.name)}»<div class="bar"><i style="width:${Math.round(fl.frac * 100)}%"></i></div><small>${next ? `جایزهٔ بعد (سطح ${fa(fl.lvl + 1)}): ${next.text} · ${faNum(Math.max(0, fl.next - fl.xp))} امتیاز مانده` : 'بالاترین سطح دوستی! 🎉'} · مسابقه با هم: ${faNum(s.races)}</small></div>`;
    const opts = ARASH_LOOKS.filter((l) => lookUnlocked(s, l.id));
    if (opts.length > 1) {
      const b = h('button', 'btn small', '👕 لباس آرش');
      b.onclick = () => {
        ui.click();
        const i = opts.findIndex((l) => l.id === L.id);
        s.look = opts[(i + 1) % opts.length].id;
        save.save();
        ui.toast(`👕 آرش لباس «${opts[(i + 1) % opts.length].name}» را پوشید`);
        modes.build();
      };
      c.appendChild(b);
    }
    rank.after(c);
  }
}
