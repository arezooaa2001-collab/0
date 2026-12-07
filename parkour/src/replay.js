// ضبط اجرا، روح بهترین اجرا (و روح دوستان با کد متنی)، بازپخش سینمایی و حالت عکاسی
// فقط از رویدادهای بازی و ابزار UI استفاده می‌کند. سه وصلهٔ کوچک روی نمونهٔ game (نه فایل‌های مشترک):
//   updateTags: برچسب نام روح بعد از جابه‌جایی دوربین · onBack: دکمهٔ برگشت اندروید بازپخش/عکاسی را می‌بندد
//   render: فقط وقتی حالت عکاسی باز است (فیلتر روی شیدر رنگ؛ در replay-photo.js)
import * as THREE from 'three';
import { encodeCourse, decodeCourse, packData, unpackData, shareText } from './codes.js';
import { MODES } from './config.js';
import { censorText } from './progression-data.js';
import { F, EV, TRICK_KINDS, makeTrack, pushFrame, poseBits, poseEx, encodeRun, decodeRun, packRun, unpackRun } from './replay-codec.js';
import { Puppet, makeGhostChar, setGhostAlpha } from './replay-puppet.js';
import { ReplayView } from './replay-view.js';
import { PhotoMode } from './replay-photo.js';
import { clamp, fa, formatTime, escapeHtml } from './util.js';

const DT = 0.05; // ۲۰ هرتز برای بازیکن
const MAX_RACE = 20 * 60;
const MAX_GHOSTS = 12;
const MAX_GHOST_CHARS = 60000; // هر روح در ذخیره
const MAX_TOTAL_CHARS = 320000; // همهٔ روح‌ها با هم (localStorage محدود است)
const OWN_TINT = '#8fe3ff', FRIEND_TINT = '#ff9df0';
const TELEPORT = 5; // متر در یک فریم = برگشت به پرچم
const TAG_V = new THREE.Vector3();

let host = null;
export function install(game) {
  host = new ReplayHost(game);
}
// ورود کد روح دوست (OUJG…) و شروع مسابقه با آن؛ { ok, msg }
export function importGhostCode(str) {
  return host ? host.importGhostCode(str) : Promise.resolve({ ok: false, msg: '' });
}

// ---------- ضبط‌کننده: نمونه‌برداری روی شبکهٔ زمانی یکنواخت با درون‌یابی بین فریم‌ها ----------
class Recorder {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.run = null;
    this.botPose = { speed: 0, maxSpeed: 7, grounded: true, slide: false, wall: 0, knock: false, cele: false, zip: false, swing: null, grapple: false };
  }
  reset() {
    this.on = false;
    this.run = null;
  }
  start() {
    const g = this.game, pl = g.player;
    const bots = g.bots ? g.bots.bots : [];
    this.bots = bots.slice();
    this.run = {
      seed: g.L.seed >>> 0, time: 0, t0: g.t, origin: { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z },
      tracks: [makeTrack(DT, pl.baseSpeed, 1024), ...bots.map((b) => makeTrack(DT * 2, b.baseSpeed || b.speed || 7, 512))],
      events: [],
    };
    this.prev = new Float64Array(4 * (1 + bots.length));
    this.prevT = 0;
    this.on = true;
    this.capture(this.prev, 0);
    this.sample(0, 1, false);
  }
  // مکان فعلی بازیکن و رقبا در آرایهٔ out
  capture(out, k) {
    const pl = this.game.player, bots = this.bots;
    out[k] = pl.pos.x; out[k + 1] = pl.pos.y + pl.visOffY; out[k + 2] = pl.pos.z; out[k + 3] = pl.yaw;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i], r = b.char.root.position, j = k + 4 + i * 4;
      out[j] = r.x; out[j + 1] = r.y; out[j + 2] = r.z; out[j + 3] = b.yaw;
    }
  }
  // یک نمونه در زمان شبکه؛ a = سهم فریم فعلی در درون‌یابی
  sample(gt, a, jumped) {
    const g = this.game, pl = g.player, tr = this.run.tracks[0], p = this.prev;
    const S = pl.pose || this.botPose;
    const cx = pl.pos.x, cy = pl.pos.y + pl.visOffY, cz = pl.pos.z;
    let f = poseBits(S, false);
    if (jumped) f |= F.CUT;
    pushFrame(tr, lerp(p[0], cx, a), lerp(p[1], cy, a), lerp(p[2], cz, a), lerpYaw(p[3], pl.yaw, a), f, clamp(Math.round((S.speed || 0) * 10), 0, 255), poseEx(S, f));
    // رقبا هر دو نمونه یک بار (۱۰ هرتز)
    if ((tr.n - 1) % 2) return;
    const bots = this.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i], r = b.char.root.position, j = 4 + i * 4, t = this.run.tracks[i + 1];
      const far = Math.hypot(r.x - p[j], r.y - p[j + 1], r.z - p[j + 2]) > TELEPORT;
      const k = far ? 1 : a;
      const bs = botPose(b, this.botPose);
      let bf = poseBits(bs, !b.char.root.visible);
      if (far && t.n) bf |= F.CUT;
      pushFrame(t, lerp(p[j], r.x, k), lerp(p[j + 1], r.y, k), lerp(p[j + 2], r.z, k), lerpYaw(p[j + 3], b.yaw, k), bf, clamp(Math.round((bs.speed || 0) * 10), 0, 255), poseEx(bs, bf));
    }
  }
  frame() {
    if (!this.on) return;
    const g = this.game, pl = g.player, T = g.raceTime, tr = this.run.tracks[0];
    if (T > MAX_RACE) { this.reset(); return; }
    const dtF = T - this.prevT;
    if (dtF <= 0) return;
    const p = this.prev;
    const jumped = Math.hypot(pl.pos.x - p[0], pl.pos.y - p[1], pl.pos.z - p[2]) > TELEPORT;
    let first = true;
    while (tr.n * DT <= T + 1e-6) {
      this.sample(tr.n * DT, jumped ? 1 : clamp((tr.n * DT - this.prevT) / dtF, 0, 1), jumped && first);
      first = false;
    }
    this.capture(p, 0);
    this.prevT = T;
  }
  event(type, v = 0) {
    if (!this.on || type < 0) return;
    this.run.events.push({ i: Math.max(0, this.run.tracks[0].n - 1), type, v });
  }
  // پایان: نمونهٔ آخر را هم بگذار تا خط پایان پوشش داده شود
  finish(time) {
    if (!this.on) return null;
    this.frame();
    const tr = this.run.tracks[0];
    if ((tr.n - 1) * DT < time) this.sample(tr.n * DT, 1, false);
    const run = this.run;
    run.time = time;
    this.reset();
    return run;
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
function lerpYaw(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
// ژست رقیب: رقبای فیزیکی ژست کامل بازیکن را دارند؛ رقبای مسیری از حالتشان
const AIR = { arc: 1, fall: 1, wall: 1, zip: 1 };
function botPose(b, o) {
  const pp = b.pilot && b.pilot.pl && b.pilot.pl.pose;
  if (pp) return pp;
  const m = b.mode;
  const still = m === 'idle' || m === 'ride' || m === 'done' || (m === 'prejump' && b.wait > 0);
  o.speed = still || !b.vel ? 0 : Math.min(25, Math.hypot(b.vel.x, b.vel.z));
  o.grounded = !AIR[m];
  o.knock = m === 'fall' && !!b.knocked;
  o.cele = m === 'done' && !!b.finished;
  o.zip = m === 'zip';
  o.wall = m === 'wall' ? 1 : 0;
  const grab = m === 'arc' && b.grabbing && b.arc && b.arc.s < 0.75;
  o.swing = grab && b.grabbing.type === 'bar' ? Math.sin(b.arc.s * Math.PI * 1.2 - 0.6) * 1.1 : null;
  o.grapple = grab && b.grabbing.type !== 'bar';
  return o;
}

// ---------- روح: یک شخصیت نیمه‌شفاف که اجرای ذخیره‌شده را با زمان مسابقه تکرار می‌کند ----------
class GhostRunner {
  constructor(game) {
    this.game = game;
    this.char = null;
    this.run = null;
    this.lookKey = '';
  }
  start(run, label, friend) {
    const g = this.game, look = g.outfitLook(), key = JSON.stringify(look) + friend;
    if (!this.char || this.lookKey !== key) {
      if (this.char) { g.scene.remove(this.char.root); this.char.dispose(); }
      this.char = makeGhostChar(look, friend ? FRIEND_TINT : OWN_TINT);
      g.scene.add(this.char.root);
      this.puppet = new Puppet(this.char);
      this.lookKey = key;
    }
    this.run = run;
    this.label = label;
    this.color = friend ? FRIEND_TINT : OWN_TINT;
    this.tagId = `replay-ghost:${label}`;
    this.puppet.bind(run.tracks[0], run.events);
    this.t = 0;
    this.char.root.visible = true;
  }
  stop() {
    this.run = null;
    if (this.char) this.char.root.visible = false;
  }
  get shown() {
    return !!(this.run && this.char && this.char.root.visible);
  }
  frame(dt, st) {
    if (!this.run) return;
    if (st === 'play') this.t = this.game.raceTime;
    else if (st === 'results') this.t += dt;
    else if (st === 'intro' || st === 'countdown') this.t = 0;
    else { this.char.root.visible = false; return; }
    this.puppet.apply(this.t, dt, true, null);
    this.fade();
  }
  // نزدیک بازیکن کم‌رنگ‌تر شود تا جلوی دید را نگیرد
  fade() {
    const d = this.char.root.position.distanceTo(this.game.player.char.root.position);
    setGhostAlpha(this.char, 0.38 * clamp((d - 0.3) / 1.8, 0.25, 1));
  }
}

class ReplayHost {
  constructor(game) {
    this.game = game;
    this.rec = new Recorder(game);
    this.ghost = new GhostRunner(game);
    this.view = new ReplayView(game, this);
    this.photo = new PhotoMode(game, this);
    this.lastRun = null;
    this.lastPhoto = null;
    this.resultRun = null;
    this.pending = null;
    this.prepToken = 0;
    this.injectCss();
    this.wire();
    const self = this;
    game.replay = {
      get lastRun() { return self.lastRun; },
      get lastPhoto() { return self.lastPhoto; },
      get recording() { return self.rec.on; },
      get ghost() { return self.ghost.shown ? { char: self.ghost.char, label: self.ghost.label, time: self.ghost.run.time } : null; },
      get mode() { return self.photo.active ? 'photo' : self.view.active ? 'replay' : null; },
      courseKey: (L) => self.courseKey(L),
      // روح آماده برای مسابقهٔ بعدی (مثل «مسابقه با روح»)؛ در prepare فقط اگر بذر مسیر یکی باشد اجرا می‌شود
      primeGhost: (run, label, friend = true) => { self.pending = run ? { run, label, friend } : null; },
      openReplay: (run) => self.view.open(run || self.lastRun, run ? null : self.lastRun && self.lastRun.ghost),
      openPhoto: () => {
        if (self.view.active) return self.view.photo();
        if (game.state === 'play' || game.state === 'countdown') game.pause();
        self.photo.open('pause', null);
      },
      ghostCode: () => self.ghostCode(),
      importGhostCode: (s) => self.importGhostCode(s),
      raceGhost: () => self.raceOwnGhost(),
      encodeRun, decodeRun, packRun, unpackRun,
    };
  }

  wire() {
    const g = this.game, ui = g.ui, save = g.save;
    g.on('prepare', (L) => this.prepare(L));
    g.on('raceStart', () => { this.rec.start(); this.ghost.t = 0; });
    g.on('frame', (dt, realDt, st) => {
      if (st === 'play') this.rec.frame();
      this.ghost.frame(dt, st);
    });
    g.on('checkpoint', (p) => this.rec.event(EV.CHECKPOINT, p.id));
    // حرکت نمایشی و پشتک پرش دوبل (همان چیزی که شخصیت بازیکن نشان می‌دهد)
    g.on('player', (name, arg) => {
      if (name === 'onTrick') this.rec.event(TRICK_KINDS.indexOf(arg));
      else if (name === 'onJump' && arg === 'double' && !g.player.trick) this.rec.event(EV.FLIP);
    });
    g.on('fall', () => this.rec.event(EV.FALL));
    g.on('finishing', (ctx) => {
      const gr = this.activeGhost;
      if (!gr || !this.ghost.run || ctx.lose) return;
      const d = gr.run.time - ctx.time;
      const sec = fa(Math.abs(d).toFixed(2).replace('.', '٫'));
      ctx.lines.push(`👻 ${escapeHtml(gr.label)}: ${formatTime(gr.run.time)} — ${d > 0 ? `${sec} ثانیه جلو زدی!` : `${sec} ثانیه عقب ماندی`}`);
    });
    g.on('finish', (ctx) => this.finish(ctx));
    g.on('results', () => this.resultButtons());
    g.on('leave', () => { this.closeAll(); this.rec.reset(); this.ghost.stop(); this.resultRun = null; });
    g.on('menu', () => { this.ghost.stop(); this.menuBtn.hidden = !save.lab('ghost'); });
    g.on('levelLoaded', () => this.closeAll());
    ui.pauseButton('pPhoto', '📸 حالت عکاسی', () => this.photo.open('pause', null));
    this.menuBtn = ui.menuButton('btnGhosts', '👻 روح‌ها', () => this.openScreen());
    this.menuBtn.hidden = !save.lab('ghost');
    // برچسب نام روح، بعد از به‌روز شدن دوربین (یک فریم عقب نماند)
    const baseTags = g.updateTags.bind(g);
    g.updateTags = () => { baseTags(); this.placeGhostTag(); };
    const baseBack = g.onBack.bind(g);
    g.onBack = () => {
      if (this.photo.active) { this.photo.close(); return true; }
      if (this.view.active) { this.view.close(); return true; }
      return baseBack();
    };
    // صفحه‌کلید در بازپخش و عکاسی مال همین حالت‌هاست (Esc نباید بازی را از توقف درآورد)
    addEventListener('keydown', (e) => {
      const m = this.photo.active ? this.photo : this.view.active ? this.view : null;
      if (!m || (e.target && (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && e.target.type !== 'range')))) return;
      e.stopPropagation();
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Enter') e.preventDefault();
      if (!e.repeat) m.onKey(e, true);
    }, true);
    addEventListener('keyup', (e) => { if (this.photo.active) this.photo.onKey(e, false); }, true);
  }
  closeAll() {
    if (this.photo.active) this.photo.close();
    if (this.view.active) this.view.close();
  }
  fadeGhost() {
    if (this.ghost.char && this.ghost.char.root.visible) this.ghost.fade();
  }

  // ---------- شناسهٔ مسیر ----------
  // مسیرهای ساخته‌شدهٔ سازنده با «کد مسیر»؛ مرحله‌های سفارشی و آموزشی با بذر مسیر
  courseKey(L = this.game.L) {
    if (!L) return null;
    const o = L.opts;
    if (!o || L.salt === undefined || o.sequence || o.custom || o.tutorial) return `S${(L.seed >>> 0).toString(36)}-${L.platforms.length}`;
    return encodeCourse({ level: L.level, mode: L.mode, salt: L.salt >>> 0, grapple: !!(o.abilities && o.abilities.grapple), flags: o.flags });
  }
  ghosts() {
    const d = this.game.save.data;
    if (!d.ghosts || typeof d.ghosts !== 'object' || Array.isArray(d.ghosts)) d.ghosts = {};
    return d.ghosts;
  }
  entry(key) {
    const e = key && this.ghosts()[key];
    return e && typeof e === 'object' && typeof e.data === 'string' && Number.isFinite(e.time) ? e : null;
  }
  storeEntry(key, e) {
    const G = this.ghosts();
    G[key] = e;
    // حداکثر ۱۲ روح و حجم محدود؛ قدیمی‌ترین استفاده‌شده حذف می‌شود
    const keys = Object.keys(G).sort((a, b) => ((G[b] && G[b].at) || 0) - ((G[a] && G[a].at) || 0));
    let total = 0;
    keys.forEach((k, i) => {
      total += (G[k] && typeof G[k].data === 'string' ? G[k].data.length : 0) + 80;
      if (i >= MAX_GHOSTS || total > MAX_TOTAL_CHARS || !this.entry(k)) delete G[k];
    });
    this.game.save.save();
  }
  async bestRun(key) {
    const e = this.entry(key), last = this.lastRun;
    if (last && this.lastKey === key && (!e || last.time <= e.time + 1e-3)) return last;
    return e ? unpackRun(e.data) : null;
  }

  // ---------- مسابقه ----------
  prepare(L) {
    this.rec.reset();
    this.resultRun = null;
    this.ghost.stop();
    this.activeGhost = null;
    const token = ++this.prepToken;
    const pend = this.pending;
    this.pending = null;
    const seed = L.seed >>> 0;
    if (pend) {
      if (pend.run.seed === seed) this.startGhost(pend.run, pend.label, pend.friend);
      else this.game.ui.toast('این روح مال نسخهٔ دیگری از این مسیر است؛ بدون روح مسابقه بده.');
      return;
    }
    if (!this.game.save.lab('ghost')) return;
    const e = this.entry(this.courseKey(L));
    if (!e || e.seed !== seed || e.np !== L.platforms.length) return;
    e.at = Date.now();
    unpackRun(e.data).then((run) => {
      if (run && token === this.prepToken && run.seed === seed && this.game.L === L) this.startGhost(run, 'روح تو', false);
    });
  }
  startGhost(run, label, friend) {
    this.ghost.start(run, label, friend);
    this.activeGhost = { run, label, friend, char: this.ghost.char };
  }
  finish(ctx) {
    const g = this.game;
    const run = this.rec.finish(ctx.time);
    if (!run) return;
    const gr = this.activeGhost;
    run.ghost = gr ? { run: gr.run, char: gr.char, label: gr.label } : null;
    this.lastRun = this.resultRun = run;
    const key = (this.lastKey = ctx.lose ? null : this.courseKey());
    if (!key) return; // باخت (گرفتار شدن، حذف، تمام شدن وقت): بازپخش آری، رکورد روح نه
    if (gr && ctx.time < gr.run.time) {
      g.save.stat('ghostWins', 1);
      g.ui.toast(`👻 ${gr.label} را شکست دادی!`, 'gold');
    }
    this.storeBest(run, key);
  }
  async storeBest(run, key) {
    const L = this.game.L, cur = this.entry(key);
    if (!key) return;
    if (cur && cur.time <= run.time) { cur.at = Date.now(); this.game.save.save(); return; }
    const data = await packRun(run, { rivals: false });
    if (data.length > MAX_GHOST_CHARS) return;
    this.storeEntry(key, { time: Math.round(run.time * 1000) / 1000, name: this.game.save.s.playerName || 'تو', seed: run.seed, np: L.platforms.length, at: Date.now(), data });
  }
  resultButtons() {
    const g = this.game, ui = g.ui, run = this.resultRun;
    if (!run || g.split) return; // دونفره: فقط بازیکن اول ضبط می‌شود
    ui.resultButton('🎬 بازپخش', () => this.view.open(run, run.ghost));
    if (!g.save.lab('ghost') || !this.lastKey) return;
    ui.resultButton('🏁 مسابقه با روح خودم', () => this.raceOwnGhost());
    if (this.lastKey && this.lastKey[0] !== 'S') ui.resultButton('📤 کد روح', (b) => this.shareGhost(b));
  }
  // همان مسیر دوباره، با بهترین اجرا به‌عنوان روح؛ پیشرفت عادی دست نمی‌خورد
  async raceOwnGhost() {
    const g = this.game, L = g.L, ex = g.levelExtra || {};
    const run = await this.bestRun(this.courseKey());
    if (!run) return;
    this.pending = { run, label: 'روح تو', friend: false };
    g.startLevel(g.level, { ...ex, salt: L.salt, mode: L.mode, kind: g.kind === 'normal' ? 'ghost' : g.kind, noProgress: true, ...(ex.makeL ? {} : { fixedL: L }) });
  }
  // متن کد روح برای مسیر فعلی (بهترین اجرا)
  async ghostCode() {
    const key = this.courseKey();
    if (!key || key[0] === 'S') return null;
    const run = await this.bestRun(key);
    if (!run) return null;
    const e = this.entry(key);
    return packData('OUJG', { course: key, name: (e && e.name) || this.game.save.s.playerName || 'تو', time: Math.round(run.time * 1000) / 1000, data: await packRun(run, { rivals: false }) });
  }
  async shareGhost(btn) {
    const ui = this.game.ui;
    if (btn) btn.disabled = true;
    try {
      const code = await this.ghostCode();
      if (!code) return ui.toast('روحی برای این مسیر نیست.');
      const ok = await shareText(`👻 روح من در پارکور اوج — بیا مسابقه بده! (در منو: «روح‌ها»)\n${code}`);
      ui.toast(ok ? '📤 کد روح آماده شد؛ برای دوستت بفرست.' : 'کپی نشد؛ دوباره امتحان کن.', ok ? 'good' : '');
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  // کد روح از دیگران: همه‌چیز اعتبارسنجی می‌شود
  async importGhostCode(str) {
    const m = /OUJG[ZJ]:[A-Za-z0-9_-]+/.exec(String(str || '').replace(/\s+/g, ''));
    const obj = m && m[0].length < 400000 ? await unpackData('OUJG', m[0]) : null;
    const bad = { ok: false, msg: 'کد روح معتبر نیست.' };
    if (!obj || typeof obj !== 'object' || typeof obj.course !== 'string' || typeof obj.data !== 'string' || obj.data.length > MAX_GHOST_CHARS) return bad;
    // روح مسیرهای تایم تریل (course = «T:شناسه») مال صفحهٔ تایم تریل است
    if (obj.course.startsWith('T:') && this.game.trials) return this.game.trials.importFriendObj(obj);
    const c = decodeCourse(obj.course);
    const run = c && (await unpackRun(obj.data));
    if (!run || !(run.time > 0.5)) return bad;
    const code = encodeCourse(c);
    const name = cleanName(obj.name) || 'دوست';
    this.storeEntry(`F${code}`, { time: Math.round(run.time * 1000) / 1000, name, seed: run.seed, np: 0, at: Date.now(), data: obj.data, friend: true, code });
    this.raceCourse(c, run, `👻 ${name}`, true);
    return { ok: true, msg: '' };
  }
  raceCourse(c, run, label, friend) {
    const g = this.game;
    if (c.grapple && !g.save.data.owned.grapple) g.ui.toast('⚓ این مسیر بخش قلاب دارد و تو هنوز قلاب نخریده‌ای.');
    this.pending = { run, label, friend };
    g.startLevel(c.level, { salt: c.salt, mode: c.mode, kind: 'ghost', noProgress: true, abilities: { grapple: c.grapple }, flags: c.flags });
  }

  placeGhostTag() {
    const gh = this.ghost, g = this.game, ui = g.ui;
    if (!gh.tagId) return;
    if (!gh.shown || this.photo.active || g.state === 'menu') {
      if (ui.tags.has(gh.tagId)) ui.placeTag(gh.tagId, 0, 0, 1, false);
      return;
    }
    ui.ensureTag(gh.tagId, gh.label, gh.color);
    const v = gh.char.headWorld(TAG_V);
    v.y += 0.42;
    const dist = v.distanceTo(g.camera.position);
    v.project(g.camera);
    const vis = v.z < 1 && v.z > -1 && dist < 55 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    ui.placeTag(gh.tagId, (v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, clamp(1.25 - dist / 45, 0.55, 1.1), vis);
  }

  // ---------- صفحهٔ «روح‌ها»: فهرست، اشتراک، حذف و ورود کد دوست ----------
  openScreen() {
    const ui = this.game.ui;
    this.body = ui.addScreen('ghosts', '👻 روح‌ها', {});
    this.buildScreen();
    ui.show('ghosts');
  }
  buildScreen() {
    const g = this.game, body = this.body;
    body.innerHTML = `<p class="note">روح، اجرای ثبت‌شدهٔ بهترین رکورد توست که نیمه‌شفاف کنارت می‌دود. بعد از هر مسابقه با «🏁 مسابقه با روح خودم» همان مسیر را دوباره برو، یا «📤 کد روح» را برای دوستت بفرست.</p>
      <div class="item"><h4><span class="ico">📥</span>کد روح دوستت</h4>
        <textarea class="replay-code" id="replayCodeIn" placeholder="OUJGZ:…" aria-label="کد روح" spellcheck="false" autocomplete="off"></textarea>
        <p class="replay-msg" id="replayCodeMsg" aria-live="polite"></p>
        <div class="replay-acts"><button class="btn primary" id="replayImport">🏁 مسابقه با روح دوستم</button></div></div>
      <div class="card-row" id="replayList"></div>`;
    const msg = body.querySelector('#replayCodeMsg'), inp = body.querySelector('#replayCodeIn');
    body.querySelector('#replayImport').onclick = async (e) => {
      g.ui.click();
      const b = e.currentTarget;
      b.disabled = true;
      msg.className = 'replay-msg';
      msg.textContent = 'در حال خواندن کد…';
      const r = await this.importGhostCode(inp.value);
      b.disabled = false;
      msg.className = r.ok ? 'replay-msg' : 'replay-msg bad';
      msg.textContent = r.msg;
    };
    const list = body.querySelector('#replayList');
    const G = this.ghosts();
    const keys = Object.keys(G).filter((k) => this.entry(k)).sort((a, b) => (G[b].at || 0) - (G[a].at || 0));
    if (!keys.length) list.innerHTML = '<p class="note">هنوز روحی نداری؛ یک مسابقه را تمام کن.</p>';
    for (const k of keys) {
      const e = G[k], code = e.friend ? e.code : k, c = code && code[0] !== 'S' ? decodeCourse(code) : null;
      const mode = c && MODES.find((m) => m.id === c.mode);
      const card = document.createElement('div');
      card.className = 'item';
      card.innerHTML = `<h4><span class="ico">${e.friend ? '👤' : '👻'}</span>${c ? `مرحلهٔ ${fa(c.level)} · ${escapeHtml(mode ? mode.name : '')}` : 'مرحلهٔ سفارشی'}</h4>
        <p>⏱️ ${formatTime(e.time)} · ${escapeHtml(cleanName(e.name) || 'تو')}${c ? `<br><small dir="ltr">${code}</small>` : ''}</p>
        <div class="replay-acts"></div>`;
      const acts = card.querySelector('.replay-acts');
      const btn = (label, cls, fn) => {
        const b = document.createElement('button');
        b.className = `btn small ${cls}`;
        b.innerHTML = label;
        b.onclick = () => { g.ui.click(); fn(b); };
        acts.appendChild(b);
      };
      if (c) {
        btn('🏁 مسابقه', 'primary', async () => {
          const run = await unpackRun(e.data);
          if (!run) return g.ui.toast('این روح خراب شده است.');
          e.at = Date.now();
          this.raceCourse(c, run, e.friend ? `👻 ${cleanName(e.name)}` : 'روح تو', !!e.friend);
        });
        if (!e.friend) btn('📤 اشتراک', '', async (b) => {
          b.disabled = true;
          const code2 = await packData('OUJG', { course: code, name: e.name, time: e.time, data: e.data });
          const ok = await shareText(`👻 روح من در پارکور اوج — بیا مسابقه بده! (در منو: «روح‌ها»)\n${code2}`);
          b.disabled = false;
          g.ui.toast(ok ? '📤 کد روح آماده شد؛ برای دوستت بفرست.' : 'کپی نشد؛ دوباره امتحان کن.', ok ? 'good' : '');
        });
      }
      btn('🗑️ حذف', 'ghost', async () => {
        if (!(await g.ui.confirm('حذف روح', 'این روح برای همیشه پاک شود؟'))) return;
        delete this.ghosts()[k];
        g.save.save();
        this.buildScreen();
      });
      list.appendChild(card);
    }
  }

  injectCss() {
    const st = document.createElement('style');
    st.id = 'replay-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
}

// نام از کد دیگران: بدون نویسهٔ کنترلی، کوتاه، سانسورشده (همیشه با textContent یا escape نمایش داده می‌شود)
function cleanName(s) {
  if (typeof s !== 'string') return '';
  return censorText(s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, 18));
}

const CSS = `
body.replay-on #hud,body.replay-on #touch,body.replay-on #results,body.replay-on #pause,body.replay-on #chat,body.replay-on #countdown{display:none!important}
body.replay-photo #tags{display:none!important}
#ui>.replay-root{position:absolute;inset:0;pointer-events:none}
#ui>.replay-root>*{pointer-events:auto}
#ui>.replay-root>.replay-top,#ui>.replay-root>.replay-flash{pointer-events:none}
.replay-hit{position:absolute;inset:0;touch-action:none;cursor:grab}
.replay-top{position:absolute;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));left:max(12px,env(safe-area-inset-left));display:flex;align-items:center;gap:10px}
.replay-badge{font-weight:800;font-size:14px}
.replay-badge b{color:var(--sky);font-weight:700}
.replay-tip{font-size:12px;color:var(--ink-2);background:var(--glass);border:1px solid var(--line);padding:5px 10px;border-radius:10px}
.replay-bar{position:absolute;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(780px,calc(100% - 20px));display:grid;gap:8px;padding:10px 12px;border-radius:18px;background:var(--glass);border:1px solid var(--line);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 16px 40px rgba(0,0,0,.4)}
.replay-scrub{display:flex;align-items:center;gap:10px}
.replay-scrub input{flex:1;min-width:0;height:30px;accent-color:var(--peak-a)}
.replay-time{font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;direction:ltr;min-width:64px;text-align:center}
.replay-btns{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center}
.replay-root .btn{min-height:42px;padding:6px 12px;font-size:14px}
.replay-root .replay-play{min-width:54px;font-size:18px}
.replay-seg{display:inline-flex;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--glass-2)}
.replay-seg button{border:0;background:transparent;min-width:46px;min-height:42px;padding:0 9px;font-weight:800;font-size:13px}
.replay-seg button.on,.replay-chip.on{background:linear-gradient(100deg,var(--peak-a),var(--peak-b));color:#fff;border-color:transparent}
.replay-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.replay-chips::-webkit-scrollbar{display:none}
.replay-chip{flex:none;border:1px solid var(--line);background:rgba(255,255,255,.06);border-radius:99px;padding:6px 14px;min-height:40px;font-size:13px;font-weight:700;white-space:nowrap}
.replay-lift{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700}
.replay-lift input{width:min(150px,28vw);accent-color:var(--peak-a)}
#replayWm.on{box-shadow:inset 0 0 0 1px var(--sky)}
.replay-ui-off>.replay-bar,.replay-ui-off>.replay-top{display:none}
.replay-flash{position:absolute;inset:0;background:#fff;opacity:0}
.replay-flash.on{animation:replayFlash .45s ease-out}
@keyframes replayFlash{0%{opacity:.85}100%{opacity:0}}
.replay-code{width:100%;min-height:76px;direction:ltr;text-align:left;font-size:12px;background:rgba(255,255,255,.06);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:8px 10px;resize:vertical}
.replay-acts{display:flex;flex-wrap:wrap;gap:6px}
.replay-msg{margin:0;min-height:1.6em;font-size:13px;color:var(--ink-2)}
.replay-msg.bad{color:var(--bad)}
#replayList small{color:var(--ink-3);word-break:break-all}
@media (max-width:640px){.replay-tip{display:none}}
@media (max-height:460px){.replay-bar{padding:6px 10px;gap:5px}.replay-root .btn,.replay-seg button,.replay-chip{min-height:36px}}
`;
