// ۵.۰ «قدرت‌ها و تجهیزات»: جادهٔ ستاره (ستاره‌ها قدرت، سکه، کوپن و تکهٔ شخصیت باز می‌کنند)، قدرت‌های
// بال‌پرواز / کوبش / جهش زنجیره‌ای، اثر تجهیزات روی ضربهٔ آیتم‌ها، و ظاهر سفارشی بازیکن (سازنده در powers-ui.js).
// API: game.powers = { kit, road, look, wing, breakCrumble, syncKit } · رویداد: game.emit('powers', name, arg)
import { totalStars } from './extras.js';
import { OUTFITS } from './config.js';
import { forgetLook } from './character.js';
import { PowerKit, POW } from './powers-phys.js';
import { installLookExt, GlideWing } from './powers-look.js';
import { installPowersUI } from './powers-ui.js';
import { ROAD, POWER_BY_ID, powersState, pendingRoad, claimRoad, powerOn, partUnlocked, shoeTier, cleanLook, optionLocked, HAIR_STYLES, HATS, GLASSES } from './powers-data.js';
import { fa, faNum } from './util.js';

const PART_NAMES = { 'glasses:visor': '🕶️ نقاب نئونی', 'hair:mohawk': '💇 موی کاکلی', 'hat:crown': '👑 تاج ستاره', 'wing:gold': '🪽 بال طلایی' };
const CHAIN_COLORS = [[0.5, 0.9, 1], [1, 0.85, 0.3], [1, 0.45, 0.85]];
// زمان‌سنج‌های آیتم که لباس مقاوم کوتاهشان می‌کند (همان نام‌ها در items.js)
const ITEM_TIMERS = ['freezeT', 'honeyT', 'blindT', 'thunderT', 'dizzyT'];

export function install(game) {
  const { save, ui } = game;
  const st = powersState(save.data);
  installLookExt();

  // ---------- ظاهر سفارشی ----------
  const baseLook = game.outfitLook.bind(game);
  const presetBase = () => { const o = OUTFITS.find((x) => x.id === save.s.outfit) || OUTFITS[0]; return { ...o.colors }; };
  const look = { get: () => (save.data.look = cleanLook(save.data.look, presetBase())) };
  // ظاهر نهایی بازیکن: لباس انتخابی یا ظاهر سفارشی، به‌علاوهٔ درخشش کفش از ارتقای سرعت
  game.outfitLook = () => {
    const b = baseLook(), L = look.get();
    const opt = (list, v, def) => { const o = list.find((x) => x.id === v); return o && !optionLocked(o, save.data) ? v : def; };
    const out = L.on
      ? { ...b, skin: L.skin, hair: L.hair, shirt: L.shirt, pants: L.pants, shoes: L.shoes, accent: L.accent, hairStyle: opt(HAIR_STYLES, L.hairStyle, 'short'), hat: opt(HATS, L.hat, 'none'), glasses: opt(GLASSES, L.glasses, 'none') }
      : b;
    out.shoeTier = shoeTier((save.data.upgrades && save.data.upgrades.speed) || 0);
    return out;
  };
  // شخصیت بازیکن با ظاهر تازه؛ هندسهٔ ظاهر قبلی اگر بی‌صاحب شد پاک می‌شود
  const applyLook = () => {
    const prev = game.player.char.look;
    game.applyOutfit();
    if (prev) forgetLook(prev);
  };
  look.set = (patch) => {
    Object.assign(save.data.look = look.get(), patch);
    save.save();
  };

  // ---------- قدرت‌ها ----------
  const kit = new PowerKit();
  const wing = new GlideWing();
  const syncKit = () => {
    const ok = save.lab('powers') && !game.split && !game.tutorial && !(game.trials && game.trials.kit);
    for (const id of ['glide', 'pound', 'chain']) kit.on[id] = ok && powerOn(save.data, id);
    const any = kit.on.glide || kit.on.pound || kit.on.chain;
    if (game.player) game.player.powers = any ? kit : null;
    if (!any) kit.reset();
  };
  let shoeKey = shoeTier((save.data.upgrades && save.data.upgrades.speed) || 0);
  const baseApply = game.applyUpgrades.bind(game);
  game.applyUpgrades = () => {
    baseApply();
    syncKit();
    // سطح کفش عوض شد → شخصیت دوباره ساخته شود
    const t = shoeTier(save.data.upgrades.speed || 0);
    if (t !== shoeKey && game.player) { shoeKey = t; applyLook(); }
  };
  game.on('levelLoaded', () => { kit.reset(); syncKit(); });
  game.on('raceStart', () => { kit.reset(); syncKit(); firstHints(); });
  game.on('fall', () => kit.reset());

  const pos = () => game.player.pos;
  const fx = (name, arg) => {
    const P = game.particles, p = pos();
    game.emit('powers', name, arg);
    if (name === 'glide') {
      if (arg) { game.audio.swing(); game.haptic(8); save.stat('glides', 1); }
    } else if (name === 'pound') {
      game.audio.dash();
      P.sparkle({ x: p.x, y: p.y + 1, z: p.z }, [1, 0.75, 0.3], 12);
    } else if (name === 'poundLand') {
      game.audio.land(1);
      game.rig.shake(0.38);
      game.haptic(45);
      P.ring(p, [1, 0.7, 0.3], 50, 8);
      P.dust(p, 2.4);
      save.stat('pounds', 1);
    } else if (name === 'crumble') breakCrumble(arg);
    else if (name === 'chain') {
      P.ring(p, CHAIN_COLORS[Math.min(2, arg - 1)], 22 + arg * 8, 4 + arg);
      game.haptic(10 + arg * 5);
      if (arg >= 2) game.audio.jump('double');
      save.stat('chainHops', 1);
    }
  };
  kit.cb = fx;
  // سکوی ترک‌خورده بی‌درنگ فرو می‌ریزد (همان حالت «falling» در course.js، با بازگشت معمولش)
  function breakCrumble(col) {
    const c = game.course, d = c && c.dynamic && c.dynamic.find((x) => x.p === col.p);
    if (!d || d.state === 'falling' || d.state === 'respawn') return;
    d.state = 'falling'; d.timer = 4.5; d.vy = 0; d.off = 0;
    col.p._fallen = true;
    game.audio.crumble();
    const p = pos();
    game.particles.burst({ x: p.x, y: p.y - 0.2, z: p.z }, [0.95, 0.6, 0.35], 40, 7);
  }

  // بال پشت بازیکن و ردّ کوبش
  let trailT = 0, wingHex = '';
  const tp = { x: 0, y: 0, z: 0 }, TRAIL = [1, 0.6, 0.25];
  game.on('frame', (dt, realDt, state) => {
    const pl = game.player;
    if (wing.char !== pl.char) { wing.attach(pl.char); wingHex = ''; }
    const hex = st.wing === 'gold' && partUnlocked(save.data, 'wing:gold') ? '#ffcf3a' : (pl.char.look && pl.char.look.accent) || '#3de1ff';
    if (hex !== wingHex) { wingHex = hex; wing.setColor(hex); }
    const gliding = pl.powers === kit && kit.gliding && !pl.grounded;
    wing.update(realDt, gliding, gliding ? Math.min(1, (POW.glideMax - kit.glideT) / POW.glideFade) : 1);
    if (pl.powers === kit && kit.pounding && state === 'play' && (trailT += dt) > 0.03) {
      trailT = 0;
      tp.x = pl.pos.x; tp.y = pl.pos.y + 0.9; tp.z = pl.pos.z;
      game.particles.trail(tp, TRAIL, 0.5);
    }
  });

  // ---------- لباس مقاوم: ضربهٔ آیتم‌ها کوتاه‌تر ----------
  const items = game.items;
  if (items && typeof items.apply === 'function') {
    const ap = items.apply.bind(items);
    const before = {};
    items.apply = (r, kind, src) => {
      const me = r && !r.bot, K = game.player.armorK || 1;
      if (!me || K >= 1) return ap(r, kind, src);
      for (const k of ITEM_TIMERS) before[k] = r[k] || 0;
      const st0 = game.player.stumbleT;
      const out = ap(r, kind, src);
      for (const k of ITEM_TIMERS) if (r[k] > before[k]) r[k] = before[k] + (r[k] - before[k]) * K;
      const pl = game.player;
      if (pl.stumbleT > st0) pl.stumbleT = Math.max(st0, 0) + (pl.stumbleT - Math.max(st0, 0)) * K;
      return out;
    };
  }

  // ---------- جادهٔ ستاره ----------
  const stars = () => totalStars(save);
  const rewardText = (m, res) => {
    if (!res) return '';
    if (res.kind === 'coins') return `🪙 ${faNum(res.n)} سکه`;
    if (res.kind === 'coupon') return `🎟️ کوپن ${fa(res.pct)}٪ تخفیف`;
    if (res.kind === 'power') { const p = POWER_BY_ID[res.id]; return `${p.icon} قدرت «${p.name}»`; }
    return PART_NAMES[res.key] || res.key;
  };
  // همهٔ نشانه‌های رسیده را می‌گیرد؛ متن جایزه‌ها برگردانده می‌شود
  function claimAll() {
    const got = [];
    for (const m of pendingRoad(stars(), save.data)) {
      const res = claimRoad(save.data, m, (n) => save.addCoins(n));
      if (res) got.push({ m, res, text: rewardText(m, res) });
    }
    if (got.length) {
      save.save();
      ui.refreshCoins();
      syncKit();
      if (got.some((g) => g.res.kind === 'part')) game.applyOutfit();
    }
    return got;
  }
  // جایزه‌های زیاد (بازیکن قدیمی با ستاره‌های فراوان) در یک پیام خلاصه می‌شوند
  const announce = (got) => {
    const msgs = got.length > 3 ? [...got.slice(0, 2).map((g) => g.text), `${fa(got.length - 2)} جایزهٔ دیگر (فروشگاه ← جادهٔ ستاره)`] : got.map((g) => g.text);
    msgs.forEach((t, i) => setTimeout(() => ui.toast(`⭐ جادهٔ ستاره: ${t}!`, 'gold'), 400 + i * 900));
  };
  game.on('finish', (ctx) => {
    const got = claimAll();
    if (!got.length) return;
    if (ctx && ctx.lines) for (const g of got) ctx.lines.push(`⭐ جادهٔ ستاره (${fa(g.m.stars)} ستاره): <b>${g.text}</b>`);
    announce(got);
  });
  game.on('menu', () => announce(claimAll()));

  // راهنمای اولین مسابقه با هر قدرت تازه
  function firstHints() {
    const seen = (st.hinted = st.hinted && typeof st.hinted === 'object' ? st.hinted : {});
    const id = ['glide', 'pound', 'chain'].find((k) => kit.on[k] && !seen[k]);
    if (!id) return;
    seen[id] = 1;
    save.save();
    const p = POWER_BY_ID[id];
    game.after(1.2, () => ui.hint(`${p.icon} <b>${p.name}</b>: ${p.desc}`, 6));
  }

  const api = (game.powers = {
    kit, POW, wing, look, stars, syncKit, breakCrumble, claimAll, announce,
    road: { list: ROAD, pending: () => pendingRoad(stars(), save.data), state: st },
    applyLook,
  });
  installPowersUI(game, api);
  syncKit();
  // ظاهر سفارشی یا درخشش کفش از همان اول
  if (look.get().on || shoeKey) applyLook();
}
