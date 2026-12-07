// منطق زندهٔ همکاری (صفحه‌ها، دروازه‌ها، پل، سکوی پرتاب، تضمین‌ها) و خلبان آرش.
// CoopRuntime مستقل از گرافیک است: هم بازی و هم آزمون بی‌سر (tests/companion-logic.mjs) از آن استفاده می‌کنند.
// بازیگر ۰ = «پیشرو» (بازیکن، یا در آزمون یک خلبان جایگزین)، بازیگر ۱ = آرش.
import { PhysPilot, BOT_H } from './physbots.js';
import { anchorWorld } from './level.js';
import { PHYS } from './config.js';
import { COOP, coopColliders, toLocal, toWorld, boostStart, boostGuide } from './buddy-course.js';
import { clamp, lerp, wrapAngle } from './util.js';

const _l = { x: 0, z: 0 }, _w = { x: 0, y: 0, z: 0 };
const sstep = (u) => u * u * (3 - 2 * u);

export class CoopRuntime {
  constructor(L, opts = {}) {
    this.L = L;
    this.failsafe = opts.failsafe !== false;
    this.events = opts.events || {};
    this.actors = [null, null];
    this.pilots = [null, null];
    this.worlds = [];
    this.flights = new Map();
    this.fsCount = 0;
    const route = L.route;
    this.S = (L.coop || []).map((el, ci) => {
      const idx = [];
      route.forEach((e, i) => { if (e.coop === ci) idx.push(i); });
      const last = idx[idx.length - 1];
      return {
        el, ci, idx, p1: 0, p2: 0, plates: [0, 0], open: false, closeT: 0, latched: false, waitT: 0,
        auto: false, ready: false, passed: [false, false], fs: false, solid: true, occ: false,
        // پس از گذشتن: کجا دوباره ظاهر شود (سکو و اندیس مسیر)
        resP: el.type === 'boost' ? el.c : el.type === 'bridge' ? el.b : el.a,
        resI: el.type === 'boost' || el.type === 'bridge' ? last + 1 : idx[0],
        endP: el.type === 'boost' ? el.c : el.type === 'bridge' ? el.b : el.a,
      };
    });
  }
  setActors(lead, buddy, leadPilot = null, buddyPilot = null) {
    this.actors[0] = lead;
    this.actors[1] = buddy;
    this.pilots[0] = leadPilot;
    this.pilots[1] = buddyPilot;
  }
  emit(name, ci, a) {
    const f = this.events[name];
    if (f) f(ci, a);
  }
  // دیوار، در و پل را به یک دنیای فیزیکی اضافه کن
  attach(world) {
    if (!world || this.worlds.some((w) => w.world === world)) return;
    const cols = coopColliders(this.L);
    for (const c of cols) world.colliders.push(c.col);
    this.worlds.push({ world, cols });
    this.sync();
  }
  detach(world) {
    const k = this.worlds.findIndex((w) => w.world === world);
    if (k < 0) return;
    const { cols } = this.worlds[k];
    // همان آرایه (course.colliders به آن اشاره می‌کند)
    for (const c of cols) { const i = world.colliders.indexOf(c.col); if (i >= 0) world.colliders.splice(i, 1); }
    this.worlds.splice(k, 1);
  }
  sync() {
    for (const { cols } of this.worlds) {
      for (const c of cols) {
        const S = this.S[c.ci];
        if (c.role === 'door') c.col.solid = S.solid;
        else if (c.role === 'bridge') c.col.solid = !S.solid;
      }
    }
  }

  // ---------- پرس‌وجو ----------
  plat(pl) {
    const c = pl.grounded ? pl.groundCol : pl.lastGround;
    return c && c.p ? c.p : null;
  }
  on(pl, pid) {
    const p = pl && this.plat(pl);
    return !!p && p.id === pid;
  }
  local(pl, pid) {
    return toLocal(this.L.platforms[pid], pl.pos.x, pl.pos.z, _l);
  }
  near(pl, pid, lx, lz, r) {
    if (!pl || !pl.grounded || !this.on(pl, pid)) return false;
    const l = this.local(pl, pid);
    return Math.hypot(l.x - lx, l.z - lz) < r;
  }
  // سمت دیوار: ۱ آن طرف، −۱ این طرف (فقط روی سکوی A)
  side(ci, pl) {
    const S = this.S[ci], el = S.el;
    if (!this.on(pl, el.a)) return 0;
    return this.local(pl, el.a).z > el.zD + COOP.wallT + 0.2 ? 1 : -1;
  }
  passed(ci, k) {
    return this.S[ci].passed[k];
  }
  avail(ci) {
    const S = this.S[ci];
    return S.ready || S.auto;
  }
  down(ci) {
    return !this.S[ci].solid;
  }
  canPass(ci, k) {
    const S = this.S[ci];
    if (S.latched || S.p2) return true;
    const me = 1 << k, other = 1 << (1 - k);
    // هر دو روی صفحهٔ این طرف: پیشرو رد می‌شود، آرش نگه می‌دارد
    if (k === 1) return !!(S.p1 & other) && !(S.p1 & me);
    return !!(S.p1 & other);
  }
  onSpot(ci, pl) {
    const el = this.S[ci].el;
    return this.near(pl, el.a, el.spot.lx, el.spot.lz, el.type === 'bridge' ? 1.1 : COOP.spotR);
  }

  // ---------- پرتاب ----------
  tryBoost(pl) {
    const k = this.actors.indexOf(pl);
    if (k !== 0 || this.flights.has(pl)) return false;
    for (const S of this.S) {
      const el = S.el;
      if (el.type !== 'boost' || S.passed[0] || !(S.ready || S.auto)) continue;
      const c = pl.lastGround;
      if (!c || !c.p || c.p.id !== el.a) continue;
      const l = this.local(pl, el.a);
      if (Math.hypot(l.x - el.spot.lx, l.z - el.spot.lz) > COOP.spotR) continue;
      this.flights.set(pl, boostStart(pl, el, this.L));
      this.emit('boost', S.ci, S.auto && !S.ready);
      return true;
    }
    return false;
  }
  flightTick(pl, h) {
    const f = this.flights.get(pl);
    if (!f) return;
    boostGuide(pl, f, h);
    if (f.done) this.flights.delete(pl);
  }

  // ---------- هر فریم ----------
  update(dt) {
    const A0 = this.actors[0], A1 = this.actors[1];
    if (!A0 || !A1) return;
    const L = this.L;
    let changed = false;
    for (const S of this.S) {
      const el = S.el;
      // گذشتن (چسبنده)
      for (let k = 0; k < 2; k++) {
        if (S.passed[k]) continue;
        const pl = this.actors[k], p = this.plat(pl);
        if (!p || p.hidden) continue;
        const end = L.platforms[S.endP];
        let ok = p.order > end.order + 0.6;
        if (p.id === S.endP) ok = el.type === 'gate' || el.type === 'team' ? this.side(S.ci, pl) > 0 : true;
        if (ok) {
          S.passed[k] = true;
          const P = this.pilots[k];
          if (P && P.respawnEntry < S.resI) { P.respawnPlat = S.resP; P.respawnEntry = S.resI; }
          this.emit('passed', S.ci, k);
        }
      }
      const both = S.passed[0] && S.passed[1];
      const onA0 = this.on(A0, el.a), onA1 = this.on(A1, el.a);
      let stall = false;
      if (el.type === 'boost') {
        const P = this.pilots[1];
        const rdy = !S.passed[1] && !!P && P.coState === 'boostReady' && this.near(A1, el.a, el.spot.lx, el.spot.lz, 0.9);
        if (rdy !== S.ready) { S.ready = rdy; this.emit(rdy ? 'ready' : 'unready', S.ci); }
        stall = onA0 && !S.passed[0] && !S.ready && !S.auto;
        if (this.tick(S, stall, dt, COOP.fs.boost)) { S.auto = true; this.emit('auto', S.ci); }
      } else if (el.type === 'gate' || el.type === 'team') {
        const plates = el.type === 'gate' ? [el.p1, el.p2] : el.plates;
        for (let q = 0; q < 2; q++) {
          let m = 0;
          for (let k = 0; k < 2; k++) if (this.near(this.actors[k], el.a, plates[q].lx, plates[q].lz, COOP.plateR)) m |= 1 << k;
          S.plates[q] = m;
        }
        S.p1 = S.plates[0];
        S.p2 = S.plates[1];
        if (el.type === 'team') {
          if (!S.latched && S.p1 && S.p2 && (S.p1 | S.p2) === 3) { S.latched = true; this.emit('open', S.ci, 'team'); }
          stall = !S.latched && onA0 && !S.passed[0];
        } else {
          if (both && !S.latched) { S.latched = true; this.emit('latch', S.ci); }
          stall = !S.latched && ((onA0 && !S.passed[0]) || (onA1 && !S.passed[1] && S.passed[0]));
        }
        if (this.tick(S, stall, dt, el.type === 'gate' ? COOP.fs.gate : COOP.fs.team)) { S.latched = true; this.emit('open', S.ci, 'failsafe'); }
        const open = S.latched || (el.type === 'gate' && !!(S.p1 || S.p2));
        if (open) S.closeT = COOP.closeDelay;
        else S.closeT -= dt;
        S.occ = this.inDoor(S, A0) || this.inDoor(S, A1);
        const solid = !(open || S.closeT > 0 || S.occ);
        if (solid !== S.solid) { S.solid = solid; changed = true; this.emit(solid ? 'close' : 'opened', S.ci); }
        S.open = !solid;
      } else if (el.type === 'bridge') {
        S.p1 = 0;
        for (let k = 0; k < 2; k++) if (this.near(this.actors[k], el.b, el.plate.lx, el.plate.lz, COOP.plateR)) S.p1 |= 1 << k;
        if (both && !S.latched) S.latched = true;
        stall = !S.latched && !S.p1 && ((onA0 && !S.passed[0]) || (onA1 && !S.passed[1] && S.passed[0]));
        if (this.tick(S, stall, dt, COOP.fs.bridge)) { S.latched = true; this.emit('open', S.ci, 'failsafe'); }
        S.occ = this.onBridge(S, A0) || this.onBridge(S, A1);
        const down = S.latched || !!S.p1 || (S.occ && !S.solid);
        if (down === S.solid) { S.solid = !down; changed = true; this.emit(down ? 'opened' : 'close', S.ci); }
        S.open = down;
      }
    }
    if (changed) this.sync();
  }
  tick(S, stall, dt, lim) {
    if (!this.failsafe || !stall) return false;
    S.waitT += dt;
    if (S.waitT < lim || S.fs) return false;
    S.fs = true;
    this.fsCount++;
    return true;
  }
  inDoor(S, pl) {
    const A = this.L.platforms[S.el.a];
    if (!pl || Math.abs(pl.pos.y - A.top) > 4) return false;
    const l = toLocal(A, pl.pos.x, pl.pos.z, _l);
    return Math.abs(l.x) < COOP.doorW + 0.45 && Math.abs(l.z - S.el.zD) < COOP.wallT + 0.5;
  }
  onBridge(S, pl) {
    const A = this.L.platforms[S.el.a];
    if (!pl || pl.pos.y < A.top - 2.5 || pl.pos.y > A.top + 3) return false;
    const l = toLocal(A, pl.pos.x, pl.pos.z, _l);
    return Math.abs(l.x) < 1.6 && l.z > A.sz / 2 - 0.2 && l.z < A.sz / 2 + S.el.gap + 0.2;
  }
  // مرحلهٔ کامل: هر دو از همهٔ عنصرها گذشته‌اند؟
  allPassed() {
    return this.S.every((S) => S.passed[0] && S.passed[1]);
  }
}

// ---------- خلبان همکار (آرش یا پیشروی آزمایشی) ----------
export class CoPilot extends PhysPilot {
  constructor(mgr, b, role = 'buddy') {
    super(mgr, b);
    this.role = role;
    this.k = role === 'lead' ? 0 : 1;
    this.rt = null;
    this.coState = '';
    this.hold = false; // مسابقهٔ تیمی: کمی صبر برای بازیکن
    this.arc = null;
  }
  makeEvents() {
    const ev = super.makeEvents();
    const onJump = ev.onJump;
    ev.onJump = (kind) => {
      if (kind === 'ground' && this.rt && this.k === 0) this.rt.tryBoost(this.pl);
      onJump(kind);
    };
    return ev;
  }
  step(t) {
    if (this.phase === 'coarc') {
      this.prev.copy(this.pl.pos);
      this.arcStep(t);
      return;
    }
    super.step(t);
    if (this.rt) this.rt.flightTick(this.pl, BOT_H);
  }
  routeStep(t, input) {
    this.coState = '';
    if (this.ps && this.ps.going) return super.routeStep(t, input);
    if (this.rt) {
      if (this.helpStep(t, input)) return;
      const e = this.detour ? null : this.L.route[this.i];
      if (e && e.coop !== undefined && this.coopStep(e, t, input)) return;
    }
    if (this.hold && this.pl.grounded && !this.pl.busy) {
      this.lastProgressT = t;
      return;
    }
    super.routeStep(t, input);
    this.unstick(t, input);
  }
  // نگهبان گیر کردن: روی سکوی مانع‌دار، اگر برنامهٔ جهش پیدا نشود خلبان بی‌پایان می‌ایستد → بعد از چند ثانیه با کمک رد شو
  unstick(t, input) {
    const pl = this.pl, e = this.phase === 'route' && !this.detour ? this.L.route[this.i] : null;
    if (!e || e.type !== 'run' || !pl.grounded || input.mag > 0.05 || pl.vel.x * pl.vel.x + pl.vel.z * pl.vel.z > 0.1) { this.stillT = 0; return; }
    this.stillT = (this.stillT || 0) + BOT_H;
    if (this.stillT > 6) { this.stillT = 0; this.startAssist(e, t, 0.3); }
  }

  // به نقطه‌ای روی سکو برو؛ true یعنی رسیدی (و ایستادی)
  walkTo(input, pid, lx, lz, tol = 0.3) {
    const p = this.L.platforms[pid];
    toWorld(p, lx, lz, _w);
    return this.walkW(input, _w.x, _w.z, tol);
  }
  walkW(input, x, z, tol) {
    const pl = this.pl;
    const dx = x - pl.pos.x, dz = z - pl.pos.z, d = Math.hypot(dx, dz);
    if (d < tol) { input.x = 0; input.z = 0; input.mag = 0; return true; }
    const m = d > 1.2 ? 1 : Math.max(0.25, d / 1.2);
    input.mag = m;
    input.x = (dx / d) * m;
    input.z = (dz / d) * m;
    return false;
  }
  face(yaw) {
    const pl = this.pl;
    pl.yaw += wrapAngle(yaw - pl.yaw) * 0.12;
  }
  idle(t) {
    this.lastProgressT = t;
    this.wait = 0;
  }
  jumpTo(i, pid, t) {
    this.i = i;
    this.b.entry = i;
    this.cur = pid;
    this.lastProgressT = t;
    this.planT = 0;
    this.ps = null;
  }

  // کمک به هم‌تیمی که هنوز پشت عنصر مانده (نگه داشتن صفحهٔ آن طرف)
  helpStep(t, input) {
    const rt = this.rt, k = this.k, pl = this.pl;
    if (!pl.grounded) return false;
    for (const S of rt.S) {
      const el = S.el;
      if (S.latched || !S.passed[k] || S.passed[1 - k]) continue;
      if (el.type === 'gate' && rt.side(S.ci, pl) > 0) {
        if (this.walkTo(input, el.a, el.p2.lx, el.p2.lz, 0.35)) this.face(this.L.platforms[el.a].yaw + Math.PI);
        this.coState = 'hold';
        this.idle(t);
        return true;
      }
      if (el.type === 'bridge' && rt.on(pl, el.b)) {
        if (this.walkTo(input, el.b, el.plate.lx, el.plate.lz, 0.35)) this.face(this.L.platforms[el.b].yaw + Math.PI);
        this.coState = 'hold';
        this.idle(t);
        return true;
      }
    }
    return false;
  }

  coopStep(e, t, input) {
    const rt = this.rt, k = this.k, pl = this.pl, L = this.L;
    const S = rt.S[e.coop], el = S.el, A = L.platforms[el.a];
    if (!pl.grounded) {
      if (rt.flights.has(pl)) { this.idle(t); return true; }
      return false;
    }
    if (el.type === 'boost') {
      const C = L.platforms[el.c];
      if (S.passed[k] || rt.on(pl, C.id)) {
        if (e.stage === 'spot' && rt.on(pl, A.id)) this.jumpTo(S.idx[1], A.id, t);
        else if (rt.on(pl, C.id)) { this.cur = C.id; this.advance(t); }
        else { const p = rt.plat(pl); if (p) this.resync(p, t); if (this.i <= S.idx[1]) this.jumpTo(S.resI, S.resP, t); }
        return true;
      }
      if (!rt.on(pl, A.id)) return false;
      const at = this.walkTo(input, A.id, el.spot.lx, el.spot.lz, 0.3);
      if (e.stage === 'spot') {
        if (at) { this.cur = A.id; this.advance(t); }
        return true;
      }
      this.idle(t);
      if (k === 0) {
        if (at && rt.avail(e.coop)) { pl.jumpBuf = 0.1; input.jumpHeld = true; }
        return true;
      }
      if (S.passed[0]) {
        // بالا رفتن خود آرش: یک جهش دیوارپیما
        const w = anchorWorld(L, e.b, t, {});
        this.startArc(w, C.id, S.idx[1] + 1, 1.35, 'climb', t);
        rt.emit('climb', e.coop);
        return true;
      }
      if (at) { this.coState = 'boostReady'; this.face(A.yaw + Math.PI); }
      return true;
    }
    if (el.type === 'gate') {
      if (S.passed[k] || rt.side(e.coop, pl) > 0) return false;
      if (!rt.on(pl, A.id)) return false;
      this.idle(t);
      if (rt.canPass(e.coop, k)) {
        const l = rt.local(pl, A.id);
        if (l.z < el.zD - 0.9 && Math.abs(l.x) > 0.5) this.walkTo(input, A.id, 0, el.zD - 1.1, 0.35);
        else this.walkTo(input, A.id, 0, el.zD + 1.6, 0.2);
        this.coState = 'pass';
        return true;
      }
      if (this.walkTo(input, A.id, el.p1.lx, el.p1.lz, 0.35)) this.face(A.yaw);
      this.coState = 'press';
      return true;
    }
    if (el.type === 'bridge') {
      const B = L.platforms[el.b];
      if (S.passed[k] || rt.on(pl, B.id)) {
        if (e.bridge === undefined) this.jumpTo(S.idx[1], A.id, t);
        else { this.cur = B.id; this.advance(t); }
        return true;
      }
      if (!rt.on(pl, A.id)) return false;
      this.idle(t);
      if (e.bridge !== undefined) {
        if (!rt.down(e.coop)) { this.walkTo(input, A.id, el.spot.lx, el.spot.lz - 0.6, 0.4); return true; }
        anchorWorld(L, e.b, t, _w);
        this.walkW(input, _w.x, _w.z, 0.3);
        this.coState = 'cross';
        return true;
      }
      // مرحلهٔ «نشانه»
      if (rt.down(e.coop)) { this.advance(t); return true; }
      if (k === 0) {
        if (this.walkTo(input, A.id, el.spot.lx, el.spot.lz, 0.3)) this.face(A.yaw + Math.PI);
        this.coState = 'spot';
        return true;
      }
      // آرش پشت نشانه صبر می‌کند تا بازیکن رویش بایستد، بعد از روی دستش به آن طرف می‌پرد
      const at = this.walkTo(input, A.id, el.spot.lx, el.spot.lz - 2.6, 0.35);
      if (at) this.face(A.yaw);
      const lead = rt.actors[0];
      if (at && lead && lead.grounded && rt.onSpot(e.coop, lead)) {
        toWorld(B, el.plate.lx, el.plate.lz, _w);
        this.startArc({ x: _w.x, y: B.top, z: _w.z }, B.id, S.idx[1] + 1, 1.7, 'hop', t);
        rt.emit('launch', e.coop);
      } else this.coState = 'queue';
      return true;
    }
    if (el.type === 'team') {
      if (S.latched) return false;
      if (!rt.on(pl, A.id)) return false;
      // صفحهٔ خالی را بردار (بازیکن ممکن است روی هر کدام بایستد)
      const mine = k === 0 ? 0 : 1, oth = 1 - mine;
      const q = el.plates[S.plates[mine] & (1 << (1 - k)) ? oth : mine];
      if (this.walkTo(input, A.id, q.lx, q.lz, 0.35)) this.face(A.yaw);
      this.coState = 'team';
      this.idle(t);
      return true;
    }
    return false;
  }

  // ---------- حرکت نمایشی (پرش بلند/بالا رفتن) ----------
  startArc(to, pid, next, T, kind, t) {
    const pl = this.pl;
    this.arc = { from: pl.pos.clone(), to: { x: to.x, y: to.y, z: to.z }, pid, next, T, s: 0, kind };
    this.phase = 'coarc';
    this.ps = null;
    this.b.mode = 'arc';
    pl.grounded = false;
    pl.groundCol = null;
    if (kind === 'hop' && pl.char && pl.char.triggerFlip) pl.char.triggerFlip();
  }
  arcStep(t) {
    const a = this.arc, pl = this.pl;
    a.s = Math.min(1, a.s + BOT_H / a.T);
    const s = a.s, F = a.from, E = a.to;
    let y, u;
    if (a.kind === 'climb') {
      const peak = E.y + 1.2;
      y = s < 0.7 ? F.y + (peak - F.y) * Math.sin((s / 0.7) * Math.PI / 2) : peak - 1.2 * ((s - 0.7) / 0.3) ** 2;
      u = sstep(clamp((s - 0.45) / 0.55, 0, 1));
    } else {
      y = lerp(F.y, E.y, s) + 4 * 4.5 * s * (1 - s);
      u = s;
    }
    const px = pl.pos.x, py = pl.pos.y, pz = pl.pos.z;
    pl.pos.set(lerp(F.x, E.x, u), y, lerp(F.z, E.z, u));
    pl.vel.set((pl.pos.x - px) / BOT_H, (pl.pos.y - py) / BOT_H, (pl.pos.z - pz) / BOT_H);
    if (s >= 1) {
      pl.pos.set(E.x, E.y + 0.02, E.z);
      pl.vel.set(0, 0, 0);
      pl.grounded = true;
      pl.groundCol = this.mgr.world.colliders[a.pid];
      pl.lastGround = pl.groundCol;
      pl.fallStartY = pl.pos.y;
      this.phase = 'route';
      this.arc = null;
      this.jumpTo(a.next, a.pid, t);
      this.b.mode = 'run';
    }
  }
  // پرش به جای دیگر مسیر (آرش که خیلی عقب مانده به بازیکن می‌رسد)
  warp(pid, entry) {
    if (this.phase === 'respawn' || this.b.finished) return false;
    this.arc = null;
    this.ps = null;
    this.respawnPlat = pid;
    this.respawnEntry = entry;
    this.phase = 'respawn';
    this.respawnT = 0.01;
    this.b.char.root.visible = false;
    return true;
  }
}

// مقداردهی سرعت آرش بر اساس سرعت بازیکن (ارتقاها) — همان بازهٔ رقبا
export function pilotSpeedFor(playerBase) {
  return clamp(playerBase / PHYS.baseSpeed, 0.78, 1.34);
}
