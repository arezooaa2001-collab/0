// رکوردها و اشتراک: «کد مسیر»، مسابقهٔ زمانی سفارشی (شروع و پایان دلخواه)، جدول امتیاز محلی،
// و در نسخهٔ Claude: جدول امتیاز مشترک (db) و مسابقهٔ زنده با دیدن بقیه روی همان مسیر (room).
import { encodeCourse, decodeCourse, encodeTrial, decodeTrial, copyText, shareText } from './codes.js';
import { Character } from './character.js';
import { anchorWorld } from './level.js';
import { MODES } from './config.js';
import { medalFor, MEDAL_NAMES, MEDAL_COLORS } from './solver.js';
import { fa, faNum, formatTime, clamp, escapeHtml, lerp } from './util.js';

const CSS = `
.rec-code{font:900 26px/1.4 ui-monospace,Menlo,monospace;letter-spacing:2px;direction:ltr;text-align:center;padding:10px;border-radius:12px;background:rgba(255,255,255,.08);user-select:all}
.rec-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.rec-row input,.rec-in{flex:1;min-width:180px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:12px;padding:0 12px;min-height:42px;font-size:16px;direction:ltr;text-align:center;text-transform:uppercase}
.rec-board{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.rec-board .r{display:grid;grid-template-columns:28px 1fr auto auto;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.05);font-size:13.5px}
.rec-board .r.me{background:rgba(255,122,61,.18);outline:1px solid rgba(255,122,61,.5)}
.rec-board .r .m{font-size:11px;padding:1px 7px;border-radius:99px;color:#1a1300;font-weight:800}
.rec-board .r .bot{opacity:.7;font-size:11px}
.rec-sec{margin:12px 0 4px;font-size:14px;color:#ffd27a}
.rec-list{display:flex;flex-direction:column;gap:6px}
.rec-item{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.05);font-size:13px;flex-wrap:wrap}
.rec-item code{direction:ltr;font-size:12px;opacity:.85}
.rec-range{display:flex;flex-direction:column;gap:4px;margin:8px 0}
.rec-range input[type=range]{width:100%}
.rec-live{font-size:13px;line-height:1.8}
.rec-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
`;

const TRICKY_KINDS = new Set(['normal', 'daily', 'code', 'ghost', 'trial', 'ranked']);
const safeKey = (k) => String(k).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60);
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'دونده';
const timeout = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

export function install(game) {
  game.records = new Records(game);
}

class Records {
  constructor(g) {
    this.g = g;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    this.body = g.ui.addScreen('records', '📊 رکوردها و کد مسیر', { wide: true });
    g.ui.menuButton('btnRecords', '📊 رکوردها', () => this.open('code'));
    this.tab = 'code';
    this.peers = new Map();
    g.on('prepare', (L, extra) => this.onPrepare(L, extra));
    g.on('frame', (dt, realDt, st) => this.onFrame(dt, st));
    g.on('finish', (ctx) => this.onFinish(ctx));
    g.on('results', (ctx, res) => this.onResults(ctx, res));
    g.on('leave', () => this.leaveRoom());
    // قلاب موقت برای کد مسیرهایی که قلاب لازم دارند، بعد از مسابقه برمی‌گردد
    g.on('leave', () => g.applyUpgrades());
    g.on('menu', () => this.leaveRoom());
    // قابلیت‌های Claude (اگر نباشند، همه‌چیز محلی کار می‌کند)
    this.cap = { db: null, user: null, room: null, uid: null };
    this.capReady = this.loadCaps();
  }
  async loadCaps() {
    try {
      if (!window.claude || !window.claude.use) return;
      const [db, user, room] = await Promise.all(['db', 'user', 'room'].map((n) => Promise.race([window.claude.use(n), timeout(10000, null)]).catch(() => null)));
      this.cap.db = db; this.cap.user = user; this.cap.room = room;
      if (user && user.id) this.cap.uid = await Promise.race([user.id(), timeout(5000, null)]).catch(() => null);
    } catch (e) { /* بدون قابلیت */ }
  }

  // ---------- کد مسیر ----------
  courseOf(L = this.g.L, kind = this.g.kind) {
    if (!L || !L.opts || L.salt === undefined || L.custom || !TRICKY_KINDS.has(kind)) return null;
    const o = L.opts;
    if (o.sequence || o.custom || o.tutorial || (o.lengthMul && o.lengthMul !== 1) || o.bias || o.difficultyOverride !== undefined) return null;
    return { level: L.level, mode: L.mode, salt: L.salt >>> 0, grapple: !!(o.abilities && o.abilities.grapple), flags: { moves: true, shortcuts: true, powerups: true, boss: true, ...(o.flags || {}) } };
  }
  codeOf(L, kind) {
    const c = this.courseOf(L, kind);
    return c ? encodeCourse(c) : null;
  }
  playCode(str) {
    const g = this.g;
    const c = decodeTrial(str);
    if (!c) { g.ui.toast('این کد درست نیست؛ دوباره بررسی کن.'); return false; }
    const extra = { kind: c.trialFrom !== undefined ? 'trial' : 'code', salt: c.salt, mode: c.mode, noProgress: true, abilities: { grapple: c.grapple }, flags: c.flags, modeLabel: c.trialFrom !== undefined ? '⏱️ زمان‌سنجی' : '🔗 کد مسیر' };
    if (c.trialFrom !== undefined) { extra.trialFrom = c.trialFrom; extra.trialTo = c.trialTo; }
    this.rememberCode(encodeCourse(c), c);
    g.startLevel(c.level, extra);
    return true;
  }
  rememberCode(code, c) {
    const loc = this.local();
    const list = (loc._codes = (loc._codes || []).filter((x) => x.code !== code));
    list.unshift({ code, level: c.level, mode: c.mode, at: Date.now() });
    if (list.length > 12) list.length = 12;
    this.g.save.save();
  }
  showCode(code, title = '🔗 کد این مسیر') {
    const g = this.g;
    const ov = el('div', 'overlay');
    const card = el('div', 'card small');
    card.appendChild(el('h3', '', title));
    card.appendChild(el('div', 'rec-code', escapeHtml(code)));
    card.appendChild(el('p', 'note', 'دوستت این کد را در «📊 رکوردها ← کد مسیر» وارد کند تا دقیقاً همین مسیر را بدود.'));
    const row = el('div', 'res-buttons');
    const cp = el('button', 'btn primary', '📋 کپی');
    const sh = el('button', 'btn', '📤 اشتراک');
    const no = el('button', 'btn ghost', 'بستن');
    row.append(cp, sh, no);
    card.appendChild(row);
    ov.appendChild(card);
    document.getElementById('ui').appendChild(ov);
    cp.onclick = async () => { g.ui.click(); g.ui.toast((await copyText(code)) ? '📋 کپی شد' : 'کپی نشد؛ کد را دستی انتخاب کن.'); };
    sh.onclick = async () => { g.ui.click(); await shareText(`مسیر پارکور اوج من را بدو! کد: ${code}`); };
    no.onclick = () => { g.ui.click(); ov.remove(); };
  }

  // ---------- مسابقهٔ زمانی سفارشی ----------
  stops(L) {
    // سکوهای مسیر اصلی به ترتیب
    const out = [], seen = new Set();
    out.push(L.start.plat); seen.add(L.start.plat);
    for (const e of L.route) {
      if (!e.b) continue;
      const p = L.platforms[e.b.p];
      if (seen.has(p.id) || p.hidden) continue;
      seen.add(p.id);
      out.push(p.id);
    }
    return out;
  }
  trialPicker(L = this.g.L) {
    const g = this.g;
    const c = this.courseOf(L, g.kind === 'trial' ? 'code' : g.kind);
    if (!c) return g.ui.toast('برای این مسیر نمی‌شود بازهٔ زمانی ساخت.');
    const stops = this.stops(L);
    const segName = (pid) => {
      const p = L.platforms[pid];
      return p.kind === 'checkpoint' ? '🚩 پرچم' : p.kind === 'finish' ? '🏁 پایان' : p.kind === 'start' || pid === L.start.plat ? '▶ شروع' : `سکوی ${fa(stops.indexOf(pid))}`;
    };
    let from = 0, to = stops.length - 1;
    const wrap = el('div', 'rec-range');
    const lab = el('p', 'note');
    const r1 = el('input'); r1.type = 'range'; r1.min = 0; r1.max = stops.length - 2; r1.value = from;
    const r2 = el('input'); r2.type = 'range'; r2.min = 1; r2.max = stops.length - 1; r2.value = to;
    const upd = () => {
      from = Math.min(+r1.value, stops.length - 2);
      to = Math.max(+r2.value, from + 1);
      r2.value = to;
      lab.textContent = `از «${segName(stops[from])}» تا «${segName(stops[to])}» — ${fa(to - from)} سکو`;
    };
    r1.oninput = upd; r2.oninput = upd;
    wrap.append(el('small', '', 'شروع'), r1, el('small', '', 'پایان'), r2, lab);
    upd();
    const ov = el('div', 'overlay');
    const card = el('div', 'card small');
    card.appendChild(el('h3', '', '⏱️ مسابقهٔ زمانی سفارشی'));
    card.appendChild(el('p', 'note', 'هر تکه از همین مسیر را انتخاب کن و فقط همان را با زمان‌سنج بدو. کدش را هم می‌توانی برای دوستت بفرستی.'));
    card.appendChild(wrap);
    const row = el('div', 'res-buttons');
    const go = el('button', 'btn primary', '▶ شروع');
    const cd = el('button', 'btn', '🔗 کد بازه');
    const no = el('button', 'btn ghost', 'بستن');
    row.append(go, cd, no);
    card.appendChild(row);
    ov.appendChild(card);
    document.getElementById('ui').appendChild(ov);
    no.onclick = () => { g.ui.click(); ov.remove(); };
    cd.onclick = () => { g.ui.click(); this.showCode(encodeTrial(c, from, to), '⏱️ کد این بازه'); };
    go.onclick = () => {
      g.ui.click();
      ov.remove();
      g.startLevel(c.level, { kind: 'trial', salt: c.salt, mode: c.mode, noProgress: true, abilities: { grapple: c.grapple }, flags: c.flags, trialFrom: from, trialTo: to, modeLabel: '⏱️ زمان‌سنجی' });
    };
  }
  onPrepare(L, extra) {
    const g = this.g;
    this.trial = null;
    // مسابقهٔ زنده فقط روی همان کد مسیر ادامه دارد
    if (this.live && this.codeOf(L, 'code') !== this.live.code) this.leaveRoom();
    if (extra && (extra.kind === 'code' || extra.kind === 'trial') && extra.abilities && extra.abilities.grapple) g.player.hasGrapple = true;
    if (!extra || extra.kind !== 'trial') return;
    const stops = this.stops(L);
    const from = clamp(extra.trialFrom | 0, 0, stops.length - 2), to = clamp(extra.trialTo | 0, from + 1, stops.length - 1);
    const fromP = L.platforms[stops[from]], toP = L.platforms[stops[to]];
    const route = g.bots.platRoute;
    this.trial = { from, to, toIdx: route.get(toP.id) ?? L.route.length, code: encodeTrial(this.courseOf(L, 'code'), from, to) };
    for (const b of g.bots.bots) g.bots.setOut(b, true);
    // شروع روی سکوی انتخاب‌شده
    const w = anchorWorld(L, { p: fromP.id, lx: 0, lz: fromP.id === L.start.plat ? -3 : 0 }, g.t);
    g.player.spawn(w, fromP.yaw);
    g.player.groundCol = g.course.colliders[fromP.id];
    g.player.lastGround = g.player.groundCol;
    g.player.grounded = true;
    g.checkpoint = { plat: fromP.id, order: fromP.order };
    g.rig.snap(g.player.pos, fromP.yaw);
  }
  onFrame(dt, st) {
    const g = this.g;
    if (this.trial && st === 'play' && !g.finished) {
      const lg = g.player.grounded && g.player.groundCol && g.player.groundCol.p;
      if (lg) {
        const ri = g.bots.platRoute.get(lg.id);
        if (ri !== undefined && ri >= this.trial.toIdx) g.finishRace({ title: '⏱️ پایان بازه!' });
      }
    }
    this.updatePeers(dt, st);
  }

  // ---------- جدول امتیاز محلی ----------
  local() {
    const d = this.g.save.data;
    if (!d.local || typeof d.local !== 'object') d.local = {};
    return d.local;
  }
  boardKeys(ctx) {
    const keys = [];
    if (ctx.kind === 'normal') keys.push(`${ctx.mode}:${ctx.level}`);
    if (ctx.kind === 'trial' && this.trial) keys.push(`t:${this.trial.code}`);
    else {
      const code = this.codeOf(ctx.L, ctx.kind === 'trial' ? 'code' : ctx.kind);
      if (code && ctx.kind !== 'normal') keys.push(`c:${code}`);
    }
    if (ctx.kind === 'daily' && this.g.progression && this.g.progression.dailyInfo) keys.push(`d:${this.g.progression.dailyInfo().date}`);
    return keys;
  }
  addLocal(key, entry) {
    const loc = this.local();
    const list = Array.isArray(loc[key]) ? loc[key] : [];
    // هر نام فقط بهترین زمانش
    const same = list.findIndex((x) => x.n === entry.n && !!x.bot === !!entry.bot);
    if (same >= 0) { if (list[same].t <= entry.t) return false; list.splice(same, 1); }
    list.push(entry);
    list.sort((a, b) => a.t - b.t);
    if (list.length > 10) list.length = 10;
    loc[key] = list;
    // سقف تعداد جدول‌ها
    const ks = Object.keys(loc).filter((k) => k[0] !== '_');
    if (ks.length > 160) {
      ks.sort((a, b) => Math.max(...(loc[a] || []).map((x) => x.d || 0)) - Math.max(...(loc[b] || []).map((x) => x.d || 0)));
      for (const k of ks.slice(0, ks.length - 160)) delete loc[k];
    }
    return list.indexOf(entry) === 0;
  }
  onFinish(ctx) {
    const g = this.g;
    if (ctx.lose) return;
    const keys = this.boardKeys(ctx);
    if (!keys.length) return;
    const name = cleanName(g.save.s.playerName || 'تو');
    const medal = ctx.summary ? ctx.summary.medal : 0;
    this.lastKeys = keys;
    this.newBest = false;
    for (const k of keys) {
      if (this.addLocal(k, { n: name, t: +ctx.time.toFixed(2), m: medal, d: Date.now(), me: 1 })) this.newBest = true;
      // رقبایی که همین حالا رسیدند
      if (!k.startsWith('t:')) for (const b of g.bots.bots) if (b.finished && !b.out) this.addLocal(k, { n: b.name, t: +b.finishTime.toFixed(2), m: medalFor(b.finishTime, ctx.L.devTime || 60), d: Date.now(), bot: 1 });
    }
    g.save.save();
    this.submitShared(keys, { n: name, t: +ctx.time.toFixed(2), m: medal });
  }
  onResults(ctx, res) {
    const g = this.g;
    const code = this.codeOf(ctx.L, ctx.kind === 'trial' ? 'code' : ctx.kind);
    if (code) g.ui.resultButton('🔗 کد مسیر', () => this.showCode(ctx.kind === 'trial' && this.trial ? this.trial.code : code, ctx.kind === 'trial' ? '⏱️ کد این بازه' : undefined));
    if (code && ctx.kind !== 'trial') g.ui.resultButton('⏱️ بازهٔ زمانی', () => this.trialPicker(ctx.L));
    if (this.lastKeys && this.lastKeys.length && !ctx.lose) {
      g.ui.resultButton('🏅 جدول امتیاز', () => this.open('board', this.lastKeys[this.lastKeys.length - 1]));
      if (this.newBest) ctx.lines && document.getElementById('resLines').appendChild(el('p', 'res-line', '🏅 رکورد تازه در جدول امتیاز این مسیر!'));
      this.lastKeys = null;
    }
  }

  // ---------- جدول مشترک (Claude db) ----------
  // ارسال‌ها پشت سر هم تا خواندن/نوشتن هم‌زمان رکورد قبلی را پاک نکند
  submitShared(keys, entry) {
    this.subQ = (this.subQ || Promise.resolve()).then(() => this.submitNow(keys, entry)).catch(() => {});
    return this.subQ;
  }
  async submitNow(keys, entry) {
    await this.capReady;
    const { db, uid } = this.cap;
    if (!db || !uid) return;
    try {
      const ref = db.collection('lb').doc(uid);
      const snap = await ref.get();
      const cur = (snap && snap.data && snap.data()) || {};
      const b = cur.b && typeof cur.b === 'object' ? { ...cur.b } : {};
      let changed = false;
      for (const k of keys) {
        const sk = safeKey(k);
        if (!b[sk] || b[sk].t > entry.t) { b[sk] = { t: entry.t, m: entry.m, at: Date.now() }; changed = true; }
      }
      if (!changed && cur.n === entry.n) return;
      // حداکثر ۳۰۰ رکورد برای هر نفر
      const ks = Object.keys(b);
      if (ks.length > 300) ks.sort((x, y) => (b[x].at || 0) - (b[y].at || 0)).slice(0, ks.length - 300).forEach((k) => delete b[k]);
      await ref.set({ n: entry.n, b, at: Date.now() });
    } catch (e) { this.g.save.logError && this.g.save.logError(`db: ${e && (e.code || e.message)}`); }
  }
  async sharedTop(key) {
    await this.capReady;
    const { db, uid } = this.cap;
    if (!db) return null;
    try {
      const snap = await Promise.race([db.collection('lb').limit(500).get(), timeout(10000, null)]);
      if (!snap) return null;
      const sk = safeKey(key), out = [];
      for (const d of snap.docs || []) push(d);
      function push(d) {
        const v = d.data && d.data();
        const r = v && v.b && v.b[sk];
        if (r && typeof r.t === 'number' && r.t > 0 && r.t < 36000) out.push({ n: cleanName(v.n), t: r.t, m: clamp(r.m | 0, 0, 4), me: d.id === uid });
      }
      out.sort((a, b) => a.t - b.t);
      return out.slice(0, 10);
    } catch (e) { return null; }
  }

  // ---------- مسابقهٔ زنده (Claude room) ----------
  async joinRoom(code) {
    await this.capReady;
    const room = this.cap.room;
    if (!room || !code) return false;
    this.leaveRoom();
    try {
      const name = `race-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 48);
      const r = await room.join(name);
      this.live = { room: r, code, t: 0, unsub: null };
      this.live.unsub = r.onPeers((ch) => this.syncPeers(ch.peers));
      this.syncPeers(r.peers());
      return true;
    } catch (e) { this.g.save.logError && this.g.save.logError(`room: ${e && (e.code || e.message)}`); return false; }
  }
  leaveRoom() {
    if (!this.live) return;
    try { this.live.unsub && this.live.unsub(); this.live.room.leave(); } catch (e) { /* ignore */ }
    this.live = null;
    for (const p of this.peers.values()) this.dropPeer(p);
    this.peers.clear();
  }
  syncPeers(list) {
    if (!this.live) return;
    const g = this.g;
    const seen = new Set();
    for (const peer of list || []) {
      if (peer.isMe || peer.kind !== 'viewer') continue;
      const pr = peer.presence || {};
      if (pr.code !== this.live.code) continue;
      seen.add(peer.peer);
      let p = this.peers.get(peer.peer);
      if (!p) {
        const ch = new Character({ shirt: '#9fe8ff', pants: '#2b3350', skin: '#e9b48f', shoes: '#ffffff', hair: '#2a1d14', hairStyle: 'short', hat: 'none' }, { scarf: false });
        ch.setGhost(0.45);
        g.scene.add(ch.root);
        p = { ch, pos: { x: 0, y: 0, z: 0 }, tgt: { x: 0, y: 0, z: 0 }, yaw: 0, id: `peer-${peer.peer}` };
        this.peers.set(peer.peer, p);
        g.ui.ensureTag(p.id, '🌐', '#9fe8ff');
      }
      const num = (v, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : 0);
      p.tgt.x = num(pr.x, -1e5, 1e5); p.tgt.y = num(pr.y, -1e4, 1e4); p.tgt.z = num(pr.z, -1e5, 1e5);
      p.yaw = num(pr.yaw, -10, 10);
      p.prog = num(pr.p, 0, 1);
      p.name = cleanName(pr.n);
      const tag = g.ui.tags.get(p.id);
      if (tag && tag.nm && tag.nm.lastChild) tag.nm.lastChild.textContent = `🌐 ${p.name}`;
    }
    for (const [k, p] of this.peers) if (!seen.has(k)) { this.dropPeer(p); this.peers.delete(k); }
  }
  dropPeer(p) {
    this.g.scene.remove(p.ch.root);
    p.ch.dispose && p.ch.dispose();
    this.g.ui.placeTag(p.id, 0, 0, 1, false);
  }
  updatePeers(dt, st) {
    const g = this.g;
    if (!this.live) return;
    // ارسال وضعیت خودم (۸ بار در ثانیه)
    this.live.t -= dt;
    if (this.live.t <= 0 && (st === 'play' || st === 'countdown' || st === 'results')) {
      this.live.t = 0.125;
      const pl = g.player;
      const prog = g.bots.playerProgress(pl.lastGround ? pl.lastGround.p : null) / Math.max(1, g.L.route.length);
      this.live.room.presence({ code: this.live.code, n: cleanName(g.save.s.playerName), x: +pl.pos.x.toFixed(2), y: +pl.pos.y.toFixed(2), z: +pl.pos.z.toFixed(2), yaw: +pl.yaw.toFixed(2), p: +(g.finished ? 1 : prog).toFixed(3) }).catch(() => {});
    }
    const v = this._v || (this._v = new (g.player.pos.constructor)());
    for (const p of this.peers.values()) {
      const k = 1 - Math.exp(-dt * 10);
      p.pos.x = lerp(p.pos.x, p.tgt.x, k); p.pos.y = lerp(p.pos.y, p.tgt.y, k); p.pos.z = lerp(p.pos.z, p.tgt.z, k);
      const moved = Math.hypot(p.tgt.x - p.pos.x, p.tgt.z - p.pos.z) / Math.max(dt, 1e-3);
      p.ch.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      p.ch.root.rotation.set(0, p.yaw, 0);
      p.ch.update(dt, { speed: clamp(moved, 0, 9), maxSpeed: 8, grounded: true, vy: 0, slide: false, wall: 0, mantle: -1, knock: false, cele: p.prog >= 1, bank: 0 });
      p.ch.headWorld(v);
      v.y += 0.42;
      const dist = v.distanceTo(g.camera.position);
      v.project(g.camera);
      const vis = v.z < 1 && v.z > -1 && dist < 60 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
      g.ui.placeTag(p.id, (v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, clamp(1.25 - dist / 45, 0.55, 1.1), vis);
    }
  }

  // ---------- صفحهٔ رکوردها ----------
  open(tab = 'code', boardKey = null) {
    this.tab = tab;
    if (boardKey) this.boardKey = boardKey;
    this.g.ui.show('records');
    this.build();
  }
  build() {
    const g = this.g, body = this.body;
    body.innerHTML = '';
    const tabs = el('div', 'rec-tabs');
    const T = [['code', '🔗 کد مسیر'], ['board', '🏅 جدول امتیاز'], ['trial', '⏱️ زمان‌سنجی'], ['live', '🌐 زنده']];
    for (const [id, name] of T) {
      const b = el('button', `tab${this.tab === id ? ' active' : ''}`, name);
      b.onclick = () => { g.ui.click(); this.tab = id; this.build(); };
      tabs.appendChild(b);
    }
    body.appendChild(tabs);
    if (this.tab === 'code') this.buildCode(body);
    else if (this.tab === 'board') this.buildBoard(body);
    else if (this.tab === 'trial') this.buildTrials(body);
    else this.buildLive(body);
  }
  codeInput(body, label, onGo) {
    const row = el('div', 'rec-row');
    const inp = el('input', 'rec-in');
    inp.placeholder = 'XXXX-XXXX-XXXX';
    inp.maxLength = 40;
    inp.setAttribute('aria-label', label);
    const go = el('button', 'btn primary', label);
    go.onclick = () => { this.g.ui.click(); onGo(inp.value); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') onGo(inp.value); };
    row.append(inp, go);
    body.appendChild(row);
    return inp;
  }
  buildCode(body) {
    const g = this.g;
    body.appendChild(el('p', 'note', 'کد مسیری که دوستت فرستاده را وارد کن تا دقیقاً همان مسیر را بدوی. کد هر مسیر را هم بعد از پایان مسابقه از دکمهٔ «🔗 کد مسیر» بگیر.'));
    this.codeInput(body, '▶ بدو', (v) => this.playCode(v));
    const list = this.local()._codes || [];
    if (list.length) {
      body.appendChild(el('div', 'rec-sec', 'کدهای اخیر'));
      const L = el('div', 'rec-list');
      for (const c of list) {
        const it = el('div', 'rec-item', `<span>مرحله ${fa(c.level)} · ${escapeHtml((MODES.find((m) => m.id === c.mode) || {}).name || '')}</span><code>${escapeHtml(c.code)}</code>`);
        const p = el('button', 'btn small', '▶');
        p.onclick = () => { g.ui.click(); this.playCode(c.code); };
        const s = el('button', 'btn small', '📤');
        s.onclick = () => { g.ui.click(); this.showCode(c.code); };
        it.append(p, s);
        L.appendChild(it);
      }
      body.appendChild(L);
    }
  }
  boardTitle(key) {
    const [k, rest] = [key.split(':')[0], key.slice(key.indexOf(':') + 1)];
    if (k === 'forward' || k === 'down' || k === 'up') return `مرحله ${fa(rest)} · ${(MODES.find((m) => m.id === k) || {}).name || ''}`;
    if (k === 'd') return `🎯 چالش روزانهٔ ${rest}`;
    if (k === 't') return `⏱️ بازه ${rest}`;
    return `🔗 مسیر ${rest}`;
  }
  renderBoard(list, meName) {
    const wrap = el('div', 'rec-board');
    if (!list || !list.length) { wrap.appendChild(el('p', 'note', 'هنوز رکوردی ثبت نشده.')); return wrap; }
    list.forEach((r, i) => {
      const row = el('div', `r${r.me ? ' me' : ''}`);
      row.innerHTML = `<b>${fa(i + 1)}</b><span>${escapeHtml(r.n)}${r.bot ? ' <span class="bot">(رقیب)</span>' : ''}</span><span class="m" style="background:${MEDAL_COLORS[r.m | 0]}">${MEDAL_NAMES[r.m | 0]}</span><span>${formatTime(r.t)}</span>`;
      wrap.appendChild(row);
    });
    return wrap;
  }
  buildBoard(body) {
    const g = this.g, loc = this.local();
    const keys = Object.keys(loc).filter((k) => k[0] !== '_' && Array.isArray(loc[k]) && loc[k].length);
    keys.sort((a, b) => Math.max(...loc[b].map((x) => x.d || 0)) - Math.max(...loc[a].map((x) => x.d || 0)));
    if (!keys.length) { body.appendChild(el('p', 'note', 'بعد از تمام کردن مرحله‌ها، بهترین زمان‌های تو و رقبا این‌جا جمع می‌شود.')); return; }
    const key = keys.includes(this.boardKey) ? this.boardKey : keys[0];
    const sel = el('select', 'rec-in');
    sel.style.textTransform = 'none';
    sel.style.direction = 'rtl';
    for (const k of keys.slice(0, 80)) { const o = el('option', '', escapeHtml(this.boardTitle(k))); o.value = k; if (k === key) o.selected = true; sel.appendChild(o); }
    sel.onchange = () => { this.boardKey = sel.value; this.build(); };
    body.appendChild(sel);
    body.appendChild(el('div', 'rec-sec', '📱 روی همین دستگاه'));
    body.appendChild(this.renderBoard(loc[key]));
    const shared = el('div');
    body.appendChild(shared);
    if (window.claude && window.claude.use) {
      shared.appendChild(el('div', 'rec-sec', '🌐 جدول مشترک'));
      const wait = el('p', 'note', 'در حال خواندن…');
      shared.appendChild(wait);
      this.sharedTop(key).then((list) => {
        wait.remove();
        if (list === null) shared.appendChild(el('p', 'note', 'جدول مشترک در این نسخه در دسترس نیست.'));
        else shared.appendChild(this.renderBoard(list));
      });
    }
  }
  buildTrials(body) {
    const g = this.g, loc = this.local();
    body.appendChild(el('p', 'note', 'بعد از هر مسابقه با «⏱️ بازهٔ زمانی» یک تکه از مسیر را انتخاب کن، یا کد بازه‌ای که دوستت فرستاده را وارد کن.'));
    this.codeInput(body, '▶ بدو', (v) => this.playCode(v));
    const ks = Object.keys(loc).filter((k) => k.startsWith('t:'));
    if (!ks.length) return;
    body.appendChild(el('div', 'rec-sec', 'بازه‌های تو'));
    const L = el('div', 'rec-list');
    for (const k of ks.slice(-20).reverse()) {
      const code = k.slice(2);
      const best = loc[k][0];
      const it = el('div', 'rec-item', `<code>${escapeHtml(code)}</code><span>بهترین: ${best ? formatTime(best.t) : '—'}</span>`);
      const p = el('button', 'btn small', '▶');
      p.onclick = () => { g.ui.click(); this.playCode(code); };
      const s = el('button', 'btn small', '📤');
      s.onclick = () => { g.ui.click(); this.showCode(code, '⏱️ کد این بازه'); };
      it.append(p, s);
      L.appendChild(it);
    }
    body.appendChild(L);
  }
  buildLive(body) {
    const g = this.g;
    const box = el('div', 'rec-live');
    body.appendChild(box);
    box.innerHTML = '<p class="note">در حال بررسی…</p>';
    this.capReady.then(() => {
      if (!this.cap.room) {
        box.innerHTML = '<p class="note">مسابقهٔ زنده فقط در نسخهٔ Claude در دسترس است. این‌جا می‌توانی با «کد مسیر» و «روح» با دوستانت رقابت کنی.</p>';
        return;
      }
      const daily = g.progression && g.progression.dailyInfo ? g.progression.dailyInfo() : null;
      box.innerHTML = `<p>همه‌ی کسانی که هم‌زمان یک کد مسیر را می‌دوند، همدیگر را به شکل روح آبی می‌بینند. ${daily ? `پیشنهاد: چالش امروز با کد <code dir="ltr">${escapeHtml(daily.code)}</code>.` : ''}</p>`;
      const inp = this.codeInput(box, '🌐 شروع زنده', async (v) => {
        const c = decodeCourse(v);
        if (!c) return g.ui.toast('کد درست نیست.');
        const code = encodeCourse(c);
        this.playCode(code);
        if (!(await this.joinRoom(code))) g.ui.toast('اتصال زنده برقرار نشد؛ مسابقه بدون حالت زنده ادامه دارد.');
        else g.ui.toast('🌐 به مسابقهٔ زنده وصل شدی.', 'good');
      });
      if (daily) inp.value = daily.code;
    });
  }
}
