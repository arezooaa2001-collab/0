// ظاهر کامل (آیتم‌های تزئینی): مالکیت و پوشیدن، افکت‌ها روی بازیکن و رقبا، پهپاد همراه، و رفتار شخصیت
// (حالت چهره با رویدادها، نگاه به مسیر و سکوی بعدی، جای پا روی لبه). فروشگاه در cosmetics-shop.js است.
import * as THREE from 'three';
import { COSMETICS } from './progression-data.js';
import { Wearer, FxContext } from './cosmetics-fx.js';
import { Drone } from './cosmetics-drone.js';
import { installShop } from './cosmetics-shop.js';
import { anchorWorld } from './level.js';
import { mulberry32, smoothstep, wrapAngle } from './util.js';

const V3 = THREE.Vector3;
// نوع‌ها به ترتیب زبانه‌ها؛ slot = کلید در save.data.equip
const TYPES = [
  { key: 'emote', list: 'emotes', slot: 'emote', label: 'شکلک', icon: '💃', multi: 4 },
  { key: 'trail', list: 'trails', slot: 'trail', label: 'دنباله', icon: '✨' },
  { key: 'aura', list: 'auras', slot: 'aura', label: 'هاله', icon: '🔆' },
  { key: 'landFx', list: 'landFx', slot: 'landFx', label: 'فرود', icon: '💥' },
  { key: 'jumpFx', list: 'jumpFx', slot: 'jumpFx', label: 'پرش', icon: '⚡' },
  { key: 'backItem', list: 'backItems', slot: 'back', label: 'پشتی', icon: '🎒' },
  { key: 'drone', list: 'drones', slot: 'drone', label: 'پهپاد', icon: '🛸' },
];
const RARITY_ORDER = { 'معمولی': 0, 'کمیاب': 1, 'حماسی': 2, 'افسانه‌ای': 3 };
const strHash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; };

// مالکیت و پوشیدن (save.data.owned.cosmetics و save.data.equip)
class Looks {
  constructor(save) {
    this.save = save;
    this.types = TYPES;
    this.items = TYPES.flatMap((t) => COSMETICS[t.list] || []);
    this.byId = Object.fromEntries(this.items.map((c) => [c.id, c]));
    this.typeByKey = Object.fromEntries(TYPES.map((t) => [t.key, t]));
  }
  typeOf(it) {
    return this.typeByKey[it.type];
  }
  get equip() {
    const d = this.save.data;
    const e = (d.equip = d.equip && typeof d.equip === 'object' ? d.equip : {});
    if (!Array.isArray(e.emote)) e.emote = [];
    for (const t of TYPES) if (!t.multi && typeof e[t.slot] !== 'string') e[t.slot] = '';
    return e;
  }
  ownedList() {
    const o = this.save.data.owned;
    return (o.cosmetics = Array.isArray(o.cosmetics) ? o.cosmetics : []);
  }
  owned(it) {
    return !!it && (it.source === 'default' || this.ownedList().includes(it.id));
  }
  grant(it) {
    if (!this.owned(it)) this.ownedList().push(it.id);
    this.save.save();
  }
  isOn(it) {
    const t = this.typeOf(it), e = this.equip;
    return t.multi ? e.emote.includes(it.id) : e[t.slot] === it.id;
  }
  // پوشیدن/درآوردن؛ on = true فقط می‌پوشاند
  toggle(it, on) {
    const t = this.typeOf(it), e = this.equip;
    if (!this.owned(it)) return;
    const now = this.isOn(it);
    if (on === true && now) return;
    if (t.multi) {
      if (now) e.emote = e.emote.filter((x) => x !== it.id);
      else { e.emote.push(it.id); while (e.emote.length > t.multi) e.emote.shift(); }
    } else e[t.slot] = now ? '' : it.id;
    this.save.save();
    if (this.onChange) this.onChange(t);
  }
  equipped(slot) {
    const it = this.byId[this.equip[slot]];
    return it && this.owned(it) ? it : null;
  }
  emotes() {
    return this.equip.emote.map((id) => this.byId[id]).filter((it) => it && this.owned(it));
  }
  wearSet() {
    return { trail: this.equipped('trail'), aura: this.equipped('aura'), landFx: this.equipped('landFx'), jumpFx: this.equipped('jumpFx'), back: this.equipped('back') };
  }
  // فهرست یک نوع: پوشیده‌ها و داشته‌ها اول، بعد خریدنی‌ها به ترتیب قیمت، بعد جایزه‌ها
  list(key) {
    const t = this.typeByKey[key];
    const rank = (it) => (this.isOn(it) ? 0 : this.owned(it) ? 1 : it.source === 'shop' ? 2 : 3);
    return (COSMETICS[t.list] || []).slice().sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? a.price - b.price : RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]));
  }
  firstOf(key) {
    const L = this.list(key);
    return L.length ? L[0].id : null;
  }
}

export function install(game) {
  const { save } = game;
  const looks = new Looks(save);
  let ctx = null, qk = '', playerW = null, botsRef = null, botW = [], drone = null, groundY = 0, droneTaken = 0;
  const tv = new V3(), headV = new V3();
  const camPos = () => game.camera.position;

  // ---------- ساخت و نگه‌داری افکت‌ها ----------
  function ensureCtx() {
    if (ctx && qk === game.qualityKey) return;
    if (ctx) { clearAll(); ctx.dispose(); }
    qk = game.qualityKey;
    ctx = new FxContext(game.scene, qk);
  }
  function clearAll() {
    if (playerW) { playerW.dispose(); playerW = null; }
    for (const w of botW) w && w.dispose();
    botW = [];
    botsRef = null;
    if (drone) { drone.dispose(); drone = null; }
  }
  function buildPlayer() {
    if (playerW) playerW.dispose();
    playerW = new Wearer(ctx, game.player.char, looks.wearSet(), { shadow: true });
    const item = save.lab('drone') ? looks.equipped('drone') : null;
    if (!item) { if (drone) { drone.dispose(); drone = null; } }
    else if (!drone) drone = new Drone(game.scene, item, qk);
    else if (drone.item !== item) drone.setSkin(item);
  }
  // رقبا: هر شخصیت همیشه همان مجموعهٔ تصادفیِ بذری خودش را دارد (سبک‌تر در کیفیت پایین)
  function botSet(b) {
    const rng = mulberry32(strHash(String(b.persona && b.persona.id) + ':looks'));
    const q = { low: 0, medium: 1, high: 2, ultra: 3 }[qk] ?? 1;
    const pick = (list) => list[Math.floor(rng() * list.length)];
    const set = { trail: null, aura: null, landFx: null, jumpFx: null, back: null };
    const back = pick(COSMETICS.backItems), trail = pick(COSMETICS.trails), aura = pick(COSMETICS.auras), land = pick(COSMETICS.landFx), jump = pick(COSMETICS.jumpFx);
    const r = [rng(), rng(), rng(), rng(), rng()];
    if (r[0] < 0.75) set.back = back;
    if (q >= 1 && r[1] < 0.45) set.trail = { ...trail, style: q >= 2 ? trail.style : 'ribbon' };
    if (q >= 1 && r[2] < 0.35 && (q >= 2 || aura.style === 'ring' || aura.style === 'halo')) set.aura = aura;
    if (q >= 2 && r[3] < 0.5) set.landFx = land;
    if (q >= 2 && r[4] < 0.3) set.jumpFx = jump;
    return set;
  }
  function buildBots() {
    for (const w of botW) w && w.dispose();
    botsRef = game.bots;
    botW = botsRef ? botsRef.bots.map((b) => new Wearer(ctx, b.char, botSet(b), { shadow: false })) : [];
    botFace = botsRef ? botsRef.bots.map(() => ({ fin: false })) : [];
  }
  looks.refresh = () => { if (ctx) buildPlayer(); };
  looks.onChange = () => looks.refresh();

  // به‌روزرسانی هر فریم؛ live = بازی عادی (نه بازپخش/عکاسی)
  function tick(dt, live) {
    if (!game.player || !game.scene || game.state === 'boot') return;
    ensureCtx();
    if (!playerW || playerW.char !== game.player.char) buildPlayer();
    if (game.bots !== botsRef || botW.some((w, i) => w.char !== botsRef.bots[i].char)) buildBots();
    const cam = camPos();
    playerW.update(dt, cam);
    const bots = botsRef ? botsRef.bots : [];
    for (let i = 0; i < botW.length; i++) {
      const w = botW[i], b = bots[i];
      // رقیب دور: فقط پنهان کردن دنباله (بدون محاسبه)
      if (b.out || b.char.root.position.distanceToSquared(cam) > 45 * 45) { for (const p of w.parts) if (p.mesh) p.mesh.visible = false; continue; }
      w.update(dt, cam);
    }
    if (drone) {
      // از خود شخصیت پیروی می‌کند تا در بازپخش هم دنبال عروسک برود
      const ch = game.player.char, r = ch.root;
      if (!ch.S || ch.S.grounded) groundY = r.position.y;
      drone.update(dt, r.position, r.rotation.y, groundY, r.visible);
      if (live) droneCoins();
    }
    ctx.update(dt);
  }

  // ---------- پهپاد: جمع کردن سکه‌های نزدیک ----------
  const SEEK = 2.6, PICK = 0.6, flying = [];
  let seekCoin = null;
  const seekV = new V3();
  function droneCoins() {
    const g = game, cs = g.course && g.course.coinState, d = drone.pos, pl = g.player;
    if (!cs || g.state !== 'play' || g.finished || g.respawning) { drone.target = null; seekCoin = null; return; }
    if (seekCoin && seekCoin.taken) seekCoin = null;
    let best = null, bd = SEEK * SEEK;
    for (const c of cs) {
      if (c.taken) continue;
      const dx = c.x - d.x, dy = c.y - d.y, dz = c.z - d.z;
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd < PICK * PICK) { take(c); continue; }
      // فقط سکه‌های نزدیک خانهٔ پهپاد و نزدیک بازیکن (کمک، نه جاروکشی)
      if (dd < bd) {
        const hx = c.x - drone.home.x, hy = c.y - drone.home.y, hz = c.z - drone.home.z, px = c.x - pl.pos.x, pz = c.z - pl.pos.z;
        if (hx * hx + hy * hy + hz * hz < SEEK * SEEK && px * px + pz * pz < 16) { bd = dd; best = c; }
      }
    }
    if (!seekCoin || (best && best !== seekCoin)) seekCoin = best;
    drone.target = seekCoin ? seekV.set(seekCoin.x, seekCoin.y + 0.15, seekCoin.z) : null;
    // سکه‌های گرفته‌شده به سمت پهپاد پرواز می‌کنند (بعد از کشش سکه‌ها به سمت بازیکن در game، پس آخرین حرف با ماست)
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i], c = f.c;
      if (c.fly <= 0) { flying.splice(i, 1); continue; }
      const k = 1 - c.fly / 0.25;
      c.x = f.x + (d.x - f.x) * k; c.y = f.y + (d.y - f.y) * k; c.z = f.z + (d.z - f.z) * k;
    }
  }
  function take(c) {
    const g = game, pl = g.player;
    c.taken = true;
    c.fly = 0.25;
    if (flying.length < 8) flying.push({ c, x: c.x, y: c.y, z: c.z });
    // همان حساب‌وکتاب game.gameplayChecks
    g.picked += pl.pu.coin2 > 0 ? 2 : 1;
    g.pickedCount = (g.pickedCount || 0) + 1;
    save.stat('coinsPicked', 1);
    g.audio.coin(g.coinCombo = (performance.now() - (g.lastCoinT || 0) < 600 ? (g.coinCombo || 0) + 1 : 0));
    g.lastCoinT = performance.now();
    g.particles.sparkle(c, [1, 0.82, 0.25], 8);
    droneTaken++;
  }

  // ---------- نگاه، جای پا و چهره ----------
  let gazePid = -2, gazeAnchor = null, botFace = [];
  function nextAnchor(pid) {
    const L = game.L, map = game.bots && game.bots.platRoute;
    if (!L || !map || !map.has(pid)) return null;
    for (let j = map.get(pid); j < L.route.length; j++) { const e = L.route[j]; if (e.b && e.b.p !== pid) return e.b; }
    return null;
  }
  function driveCharacter() {
    const g = game, pl = g.player, ch = pl.char, st = g.state;
    if (!ch.lookAt) return;
    ch.setGround(pl.grounded && !pl.busy && pl.groundCol ? pl.groundCol : null);
    if (st === 'results') {
      // در نتایج به دوربین نگاه می‌کند
      ch.headWorld(headV);
      const c = camPos(), dx = c.x - headV.x, dz = c.z - headV.z;
      ch.lookAt(wrapAngle(Math.atan2(dx, dz) - pl.yaw) * 0.7, Math.atan2(c.y - headV.y, Math.hypot(dx, dz)) * 0.5);
      return;
    }
    if (st !== 'play' && st !== 'countdown') { ch.lookAt(0, 0); return; }
    const gr = pl.groundCol || pl.lastGround, pid = gr && gr.p ? gr.p.id : -1;
    if (pid !== gazePid) { gazePid = pid; gazeAnchor = nextAnchor(pid); }
    if (!gazeAnchor || pl.busy || pl.wall) { ch.lookAt(0, 0); return; }
    const t = anchorWorld(g.L, gazeAnchor, g.t, tv);
    const dx = t.x - pl.pos.x, dz = t.z - pl.pos.z, dist = Math.hypot(dx, dz);
    let rel = wrapAngle(Math.atan2(dx, dz) - pl.yaw);
    if (Math.abs(rel) > 1.6) rel = 0; // پشت سر: نگاه نکن
    // دور: نیم‌نگاهی به مسیر؛ نزدیک لبه یا در هوا: نگاه کامل به سکوی بعدی (بالا/پایین هم)
    const near = pl.grounded ? smoothstep(8, 2.5, dist) : 0.85;
    const pitch = Math.atan2(t.y - (pl.pos.y + 1.55), Math.max(0.5, dist));
    ch.lookAt(rel * (0.3 + 0.7 * near), pitch * near);
  }
  function faceBots() {
    if (!botsRef) return;
    const bots = botsRef.bots;
    for (let i = 0; i < bots.length && i < botFace.length; i++) {
      const b = bots[i], f = botFace[i];
      if (b.finished && !f.fin) b.char.setExpression('smile', 6);
      f.fin = b.finished;
    }
  }
  const expr = (name, sec) => game.player && game.player.char.setExpression && game.player.char.setExpression(name, sec);
  game.on('player', (ev, a) => {
    if (ev === 'onKnock' || ev === 'onZap') expr('surprise', 1.2);
    else if (ev === 'onTrickLand' && a) expr('smile', 1.4);
    else if (ev === 'onBounce') expr('smile', 0.9);
    else if (ev === 'onHardLand') expr('sad', 0.9);
  });
  game.on('fall', () => expr('surprise', 1.6));
  game.on('raceStart', () => expr('neutral', 0));
  game.on('levelLoaded', () => { expr('neutral', 0); gazePid = -2; flying.length = 0; seekCoin = null; });
  game.on('finish', (c) => {
    const good = !c.lose && (c.win || c.rank <= 3);
    expr(good ? 'smile' : 'sad', 0);
    // رقبا: اگر بردی ناراحت، اگر باختی برنده‌ها خوشحال
    if (botsRef) for (const b of botsRef.bots) if (!b.out) b.char.setExpression(c.win ? 'sad' : b.finished ? 'smile' : 'neutral', 8);
    // ژست پیروزی با شکلک‌های انتخابی
    const em = looks.emotes();
    if (!c.lose && em.length) {
      game.after(1.1, () => {
        const it = em[Math.floor(Math.random() * em.length)];
        if (game.finished && game.player.char.emote) game.player.char.emote(it.anim, it.duration || 2);
      });
    }
  });
  game.on('results', (c, res) => { if (c.lose || (res && res.rank > 3)) expr('sad', 0); });
  game.on('menu', () => expr('neutral', 0));

  game.on('frame', (dt) => {
    tick(dt, true);
    if (game.player && game.player.char.setGround) driveCharacter();
    faceBots();
  });
  // در بازپخش و عکاسی حلقهٔ عادی اجرا نمی‌شود؛ ذرات بازی هنوز به‌روز می‌شوند، پس افکت‌ها هم همراه آن‌ها
  // (شخصیت‌های بازپخش جابه‌جا می‌شوند و دنباله و پهپاد باید دنبالشان بروند). استودیوی فروشگاه خودش به‌روز می‌کند.
  const pUpdate = game.particles.update.bind(game.particles);
  game.particles.update = (dt) => {
    pUpdate(dt);
    if (game.overlay && game.overlay !== shop.studio && ctx) tick(dt, false);
  };

  const shop = installShop(game, looks);
  // رابط عمومی برای ماژول‌های دیگر (مثلاً چرخهٔ شکلک)
  game.cosmetics = {
    looks,
    items: looks.items,
    owned: (id) => looks.owned(looks.byId[id]),
    equipped: (slot) => looks.equipped(slot),
    emotes: () => looks.emotes(),
    grant: (id) => looks.byId[id] && looks.grant(looks.byId[id]),
    refresh: () => looks.refresh(),
    openShop: () => shop.open(),
    shop, // زبانهٔ افزوده و پیش‌نمایش (addTab، refresh، studio)
    get drone() { return drone; },
    // برای آزمون‌ها و اشکال‌زدایی
    stats: () => ({ droneCoins: droneTaken, bots: botW.length, player: !!playerW, wearer: playerW, pool: ctx ? ctx.points.n : 0 }),
  };
}
