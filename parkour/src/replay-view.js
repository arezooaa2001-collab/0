// بازپخش آخرین اجرا: مسیر و رقبا با زمان، دوربین سینمایی با برش بین نماها، کنترل سرعت و جابه‌جایی زمانی
import * as THREE from 'three';
import { Puppet, snapChar, restoreChar } from './replay-puppet.js';
import { F, EV, sampleTrack } from './replay-codec.js';
import { OrbitCam, bindGestures, readPad, primePad, PAD } from './replay-photo.js';
import { clamp, damp, lerp, smoothstep, fa, formatTime, mulberry32 } from './util.js';

const V3 = THREE.Vector3;
const TAIL = 1.8; // ادامهٔ بازپخش بعد از خط پایان (جشن)
const SPEEDS = [0.25, 0.5, 1, 2];
const CAMS = [['auto', '🎬 سینمایی'], ['follow', '🏃 دنبال'], ['side', '↔️ کنار'], ['low', '⬆️ پایین'], ['drone', '🚁 پهپاد'], ['free', '✋ آزاد']];
const SHOT_NAMES = { follow: 'دنبال‌کننده', side: 'کنار مسیر', low: 'زاویهٔ پایین', drone: 'پهپاد', tripod: 'سه‌پایه', finish: 'خط پایان', free: 'آزاد' };
const FOV = { follow: 62, side: 52, low: 72, drone: 50, tripod: 44, finish: 50, free: 60 };
const SPECIAL = F.WALL_L | F.WALL_R | F.SWING | F.ZIP | F.GRAPPLE | F.HANG;
const CYCLE = ['follow', 'tripod', 'side', 'follow', 'drone', 'tripod'];

export class ReplayView {
  constructor(game, host) {
    this.game = game;
    this.host = host;
    this.active = false;
    this.speed = 1;
    this.cam = 'auto';
    this.timeScale = 1;
    this.orbit = new OrbitCam();
    this.pad = { held: 0, edge: 0 };
    this.s = {};
    this.P = new V3(); this.D = new V3(); this.Sd = new V3(); this.A = new V3(); this.B = new V3();
    this.want = new V3(); this.wantLook = new V3(); this.look = new V3();
    this.onEvent = (type, v, s) => this.fx(type, v, s);
  }

  // run: اجرای ضبط‌شده (با رقبا)، ghost: { run, char } روحی که در همان مسابقه بود
  open(run, ghost) {
    const g = this.game;
    // فقط روی همان مسیری که ضبط شده (رقبا و سکوها همان‌ها هستند)
    if (this.active || !run || !run.tracks[0] || run.tracks[0].n < 2 || run.seed !== g.L.seed >>> 0) return false;
    this.run = run;
    this.track = run.tracks[0];
    this.dur = run.time + TAIL;
    this.course = g.course;
    // بازیگرها: بازیکن، رقبا (به همان ترتیب) و روح
    const actor = (char, track, events, cele) => {
      const p = new Puppet(char);
      p.bind(track, events);
      return { p, cele, snap: snapChar(char) };
    };
    this.actors = [actor(g.player.char, this.track, run.events, true)];
    g.bots.bots.forEach((b, i) => {
      const tr = run.tracks[i + 1];
      if (tr && tr.n) this.actors.push({ ...actor(b.char, tr, null, false), bot: b });
    });
    // سایهٔ تماسی زیر بازیگرها (روح سایه ندارد)
    this.shadows = this.actors.map((a) => ({ pos: a.p.char.root.position, visible: true, char: a.p.char }));
    if (ghost && ghost.char && ghost.run) this.actors.push(actor(ghost.char, ghost.run.tracks[0], ghost.run.events, true));
    this.stepCb = g.player.char.stepCb;
    g.player.char.stepCb = null;
    const cam = g.camera;
    this.camSnap = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, look: g.rig.look.clone() };
    this.prepCoins();
    // برچسب نام رقبا (در صفحهٔ نتایج پاک شده‌اند)
    this.tags = [];
    for (const a of this.actors) {
      if (!a.bot || g.ui.tags.has(a.bot.persona.id)) continue;
      g.ui.ensureTag(a.bot.persona.id, a.bot.persona.name, a.bot.color);
      this.tags.push(a.bot.persona.id);
    }
    this.shots = this.plan();
    this.build();
    this.el.hidden = false;
    this.el.classList.remove('replay-ui-off');
    this.durEl.textContent = formatTime(run.time);
    document.body.classList.add('replay-on');
    primePad(this.pad);
    this.playing = true;
    this.shotIdx = -1;
    this.droneA = 0;
    this.uiT = 0;
    this.active = true;
    g.overlay = this;
    this.seek(0);
    this.syncUI();
    return true;
  }
  close() {
    if (!this.active) return;
    const g = this.game, ph = this.host.photo;
    if (ph.active) ph.close();
    this.active = false;
    if (g.overlay === this) g.overlay = null;
    for (const a of this.actors) restoreChar(a.p.char, a.snap);
    g.player.char.stepCb = this.stepCb;
    const cam = g.camera, s = this.camSnap;
    cam.position.copy(s.pos);
    cam.quaternion.copy(s.q);
    cam.fov = s.fov;
    cam.updateProjectionMatrix();
    g.rig.look.copy(s.look);
    if (g.course === this.course) {
      if (this.coinSnap) g.course.coinState.forEach((c, i) => Object.assign(c, this.coinSnap[i]));
      g.course.updateColliders(g.t);
      g.course.update(g.t, 0);
    }
    for (const id of this.tags) {
      const t = g.ui.tags.get(id);
      if (t) { t.el.remove(); g.ui.tags.delete(id); }
    }
    this.el.hidden = true;
    document.body.classList.remove('replay-on');
    this.actors = null;
    this.run = null;
  }

  // ---------- زمان ----------
  seek(t) {
    this.t = clamp(t, 0, this.dur);
    for (const a of this.actors) a.p.settle(this.t, a.cele);
    this.cut = true;
    this.apply(0);
  }
  togglePlay() {
    if (!this.playing && this.t >= this.dur - 0.01) this.seek(0);
    this.playing = !this.playing;
    this.syncUI();
  }
  setSpeed(s) {
    this.speed = s;
    this.syncUI();
  }
  setCam(id) {
    if (id === 'free') this.orbit.fromCamera(this.game.camera, this.A.copy(this.P).setY(this.P.y + 1));
    this.cam = id;
    this.cut = id !== 'free';
    this.shotIdx = -1;
    this.syncUI();
  }
  // حالت سینمایی: نزدیک خط پایان آهسته شود
  slowMo(t) {
    if (this.cam !== 'auto') return 1;
    const T = this.run.time;
    return lerp(1, 0.38, smoothstep(T - 2.4, T - 1.4, t) * (1 - smoothstep(T + 0.3, T + 1, t)));
  }

  frame(realDt) {
    this.input(realDt);
    if (!this.active) return true;
    const sp = this.playing ? this.speed * this.slowMo(this.t) : 0;
    this.timeScale = sp;
    const dt = realDt * sp;
    if (this.playing) {
      this.t += dt;
      if (this.t >= this.dur) { this.t = this.dur; this.playing = false; this.syncUI(); }
    }
    this.apply(dt);
    this.updateCamera(realDt);
    this.game.world.update(dt, this.game.camera, this.P);
    this.uiT -= realDt;
    if (this.uiT <= 0) { this.uiT = 0.1; this.updateTime(); }
    return true;
  }
  apply(dt) {
    const g = this.game, t = this.t, ct = this.run.t0 + t;
    this.updateCoins(t);
    g.course.updateColliders(ct);
    g.course.update(ct, dt);
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      a.p.apply(t, dt, a.cele, i === 0 && dt > 0 ? this.onEvent : null);
    }
    this.posAt(t, this.P);
    this.host.fadeGhost();
    if (g.contact) {
      for (const s of this.shadows) s.visible = s.char.root.visible;
      g.contact.update(g.course.pw, this.shadows);
    }
  }
  // افکت پرچم و سقوط هنگام پخش
  fx(type, v, s) {
    const g = this.game;
    if (type === EV.CHECKPOINT) {
      const p = g.L.platforms[v];
      if (p) g.particles.burst({ x: p.x, y: p.top + 1, z: p.z }, [0.3, 1, 0.55], 50, 8);
    } else if (type === EV.FALL) g.particles.poof({ x: s.x, y: s.y, z: s.z }, [0.7, 0.95, 1]);
  }

  // سکه‌ها: زمانی که دونده از کنارشان گذشت ناپدید شوند
  prepCoins() {
    const g = this.game, cs = g.course.coinState, L = g.L, tr = this.track;
    this.coinSnap = null;
    this.coinT = null;
    if (!cs || !cs.length) return;
    this.coinSnap = cs.map((c) => ({ taken: c.taken, fly: c.fly, x: c.x, y: c.y, z: c.z }));
    const R = 1.15 + Math.max(0, g.player.magnet || 0) * 1.6, R2 = R * R;
    this.coinT = new Float32Array(cs.length).fill(Infinity);
    cs.forEach((c, k) => {
      const o = L.coins[k];
      if (!o) return;
      c.x = o.x; c.y = o.y; c.z = o.z;
      if (!this.coinSnap[k].taken) return;
      for (let i = 0; i < tr.n; i++) {
        const dx = o.x - tr.x[i], dy = o.y - tr.y[i] - 0.9, dz = o.z - tr.z[i];
        if (dx * dx + dy * dy + dz * dz < R2) { this.coinT[k] = i * tr.dt; break; }
      }
    });
  }
  updateCoins(t) {
    if (!this.coinT) return;
    const cs = this.game.course.coinState;
    for (let k = 0; k < cs.length; k++) { cs[k].taken = t >= this.coinT[k]; cs[k].fly = 0; }
  }

  // ---------- مسیر ----------
  posAt(t, out) {
    sampleTrack(this.track, t, this.s);
    return out.set(this.s.x, this.s.y, this.s.z);
  }
  headingAt(t, out, w = 0.35) {
    this.posAt(t + w, this.A);
    this.posAt(t - w * 1.2, this.B);
    out.subVectors(this.A, this.B);
    out.y = 0;
    if (out.lengthSq() < 0.04) {
      sampleTrack(this.track, t, this.s);
      out.set(Math.sin(this.s.yaw), 0, Math.cos(this.s.yaw));
    }
    return out.normalize();
  }
  scan(a, b, test) {
    const tr = this.track, dt = tr.dt;
    for (let i = Math.max(0, Math.ceil(a / dt)), e = Math.min(tr.n - 1, Math.floor(b / dt)); i <= e; i++) if (test(tr.flags[i])) return i * dt;
    return -1;
  }
  // پرش بلند (دست‌کم ۰٫۵۵ ثانیه در هوا) که در ابتدای بازه شروع شود
  findAir(a, b) {
    const tr = this.track, dt = tr.dt;
    let start = -1;
    for (let i = Math.max(0, Math.ceil(a / dt)), e = Math.min(tr.n - 1, Math.ceil((b + 1.5) / dt)); i <= e; i++) {
      const air = !(tr.flags[i] & (F.GROUND | SPECIAL));
      if (air && start < 0) start = i;
      if (!air && start >= 0) {
        // سقوط به پایین یا برگشت به پرچم نه؛ فقط پرش واقعی
        const jump = tr.y[start] - tr.y[i] < 6 && !(tr.flags[i] & F.CUT);
        if (jump && (i - start) * dt >= 0.55 && start * dt <= a + (b - a) * 0.6) return { ta: start * dt, tb: i * dt };
        start = -1;
      }
    }
    return null;
  }

  // ---------- کارگردان: فهرست نماها از روی خود مسیر (قطعی، برای جابه‌جایی زمانی) ----------
  plan() {
    const T = this.run.time, shots = [];
    const rng = mulberry32((this.run.seed ^ Math.round(T * 1000)) >>> 0);
    const add = (kind, t0, t1, air) => {
      const sh = { kind, t0, t1, side: rng() < 0.5 ? 1 : -1 };
      this.prepShot(sh, air);
      shots.push(sh);
    };
    const finT = Math.max(0, T - 3);
    let t = 0, k = 0, prev = '';
    if (finT > 4) { add('drone', 0, 2.2); t = 2.2; prev = 'drone'; }
    while (t < finT - 0.6) {
      let t1 = Math.min(finT, t + 2.6 + rng() * 1.8);
      const cut = this.scan(t + 0.3, t1, (f) => f & F.CUT);
      if (cut > 0) t1 = cut;
      let kind, air = null;
      if (this.scan(t, Math.min(t1, t + 1.6), (f) => f & SPECIAL) >= 0) kind = 'side';
      else if ((air = this.findAir(t, t1))) { kind = 'low'; t1 = Math.min(finT, Math.max(t1, air.tb + 0.5)); }
      else kind = CYCLE[k++ % CYCLE.length];
      if (kind === prev && kind !== 'follow') kind = 'follow';
      add(kind, t, t1, air);
      prev = kind;
      t = t1;
    }
    add('finish', t, this.dur);
    return shots;
  }
  prepShot(sh, air) {
    const D = this.headingAt(sh.t0 + 0.2, new V3(), 0.6);
    const S = new V3(D.z, 0, -D.x).multiplyScalar(sh.side);
    if (sh.kind === 'tripod') {
      const tp = sh.t0 + (sh.t1 - sh.t0) * 0.7;
      this.headingAt(tp, D, 0.6);
      S.set(D.z, 0, -D.x).multiplyScalar(sh.side);
      sh.cam = this.posAt(tp, new V3()).addScaledVector(S, 5.5);
      sh.cam.y += 1.6;
    } else if (sh.kind === 'low' && air) {
      const a = this.posAt(air.ta, new V3()), b = this.posAt(air.tb, new V3());
      sh.cam = this.posAt((air.ta + air.tb) / 2, new V3()).addScaledVector(S, 2.6);
      sh.cam.y = Math.min(a.y, b.y) + 0.3;
    } else if (sh.kind === 'drone') sh.a0 = Math.atan2(S.x, S.z);
    else if (sh.kind === 'finish') {
      const T = this.run.time;
      this.headingAt(T - 0.4, D, 0.5);
      S.set(D.z, 0, -D.x).multiplyScalar(sh.side);
      sh.cam = this.posAt(T, new V3()).addScaledVector(D, 4.5).addScaledVector(S, 3);
      sh.cam.y += 1.1;
    }
  }
  shotAt(t) {
    const sh = this.shots;
    let i = this.shotIdx >= 0 && this.shotIdx < sh.length && sh[this.shotIdx].t0 <= t ? this.shotIdx : 0;
    while (i < sh.length - 1 && sh[i].t1 <= t) i++;
    return i;
  }

  updateCamera(rdt) {
    const g = this.game, cam = g.camera, t = this.t, P = this.P, W = this.want, Lk = this.wantLook, D = this.D, S = this.Sd;
    let kind = this.cam, sh = null;
    if (kind === 'auto') {
      const i = this.shotAt(t);
      if (i !== this.shotIdx) { this.shotIdx = i; this.cut = true; this.shotEl.textContent = SHOT_NAMES[this.shots[i].kind]; }
      sh = this.shots[i];
      kind = sh.kind;
    }
    let fixed = false;
    Lk.copy(P);
    Lk.y += 1.2;
    switch (kind) {
      case 'follow':
        this.headingAt(t, D);
        W.copy(P).addScaledVector(D, -5.6);
        W.y += 2.3;
        Lk.addScaledVector(D, 1.6);
        break;
      case 'side':
        this.headingAt(t, D, 0.8);
        S.set(D.z, 0, -D.x).multiplyScalar(sh ? sh.side : 1);
        W.copy(P).addScaledVector(S, 7).addScaledVector(D, -1.2);
        W.y += 1.8;
        Lk.y -= 0.1;
        break;
      case 'low':
        if (sh && sh.cam) { W.copy(sh.cam); fixed = true; }
        else {
          this.headingAt(t, D);
          W.copy(P).addScaledVector(D, -3.2).addScaledVector(S.set(D.z, 0, -D.x), 1.5);
          W.y = P.y + 0.35;
        }
        Lk.y += 0.3;
        break;
      case 'drone': {
        const a = sh ? sh.a0 + (t - sh.t0) * 0.22 : (this.droneA += rdt * 0.22);
        W.set(P.x + Math.sin(a) * 15, P.y + 7.5, P.z + Math.cos(a) * 15);
        Lk.y -= 0.2;
        break;
      }
      case 'free':
        this.orbit.base.copy(P);
        this.orbit.base.y += 1;
        this.orbit.apply(cam);
        W.copy(cam.position);
        cam.getWorldDirection(Lk).multiplyScalar(this.orbit.dist).add(W);
        fixed = true;
        break;
      default: // tripod, finish
        W.copy(sh.cam);
        fixed = true;
    }
    const fov = FOV[kind];
    if (this.cut || kind === 'free') {
      cam.position.copy(W);
      this.look.copy(Lk);
      cam.fov = fov;
      this.cut = false;
    } else {
      if (fixed) cam.position.copy(W);
      else cam.position.lerp(W, 1 - Math.exp(-rdt * 7));
      this.look.lerp(Lk, 1 - Math.exp(-rdt * 10));
      cam.fov = damp(cam.fov, fov, 5, rdt);
    }
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
  }
  // ---------- ورودی ----------
  input(rdt) {
    const p = readPad(this.pad);
    if (p.edge & (PAD.B | PAD.START)) return this.close();
    if (p.edge & PAD.A) this.togglePlay();
    if (p.edge & PAD.X) this.nextCam();
    if (p.edge & PAD.Y) this.photo();
    if (p.edge & PAD.LB) this.setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(this.speed) - 1)]);
    if (p.edge & PAD.RB) this.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(this.speed) + 1)]);
    if (p.edge & PAD.LEFT) this.seek(this.t - 2);
    if (p.edge & PAD.RIGHT) this.seek(this.t + 2);
    if (p.rx || p.ry) {
      if (this.cam !== 'free') this.setCam('free');
      this.orbit.orbit(p.rx * 600 * rdt, p.ry * 450 * rdt);
    }
  }
  onKey(e, down) {
    if (!down) return;
    const c = e.code;
    if (c === 'Escape' || c === 'KeyP') this.close();
    else if (c === 'Space' || c === 'KeyK') this.togglePlay();
    else if (c === 'ArrowRight') this.seek(this.t + 2);
    else if (c === 'ArrowLeft') this.seek(this.t - 2);
    else if (c === 'KeyC') this.nextCam();
    else if (/^Digit[1-4]$/.test(c)) this.setSpeed(SPEEDS[+c[5] - 1]);
  }
  nextCam() {
    this.setCam(CAMS[(CAMS.findIndex((c) => c[0] === this.cam) + 1) % CAMS.length][0]);
  }
  photo() {
    this.playing = false;
    this.syncUI();
    this.el.hidden = true;
    this.host.photo.open('replay', () => {
      this.el.hidden = false;
      this.cut = true;
    });
  }

  // ---------- رابط ----------
  build() {
    if (this.el) return;
    const el = (this.el = document.createElement('div'));
    el.id = 'replayView';
    el.className = 'replay-root';
    el.hidden = true;
    const sp = (s) => fa(String(s).replace('.', '٫'));
    el.innerHTML = `<div class="replay-hit"></div>
      <div class="replay-top"><span class="pill replay-badge">🎬 بازپخش <b id="replayShot"></b></span></div>
      <div class="replay-bar">
        <div class="replay-scrub"><span class="replay-time" id="replayTime"></span><input type="range" id="replayRange" min="0" max="1000" step="1" value="0" aria-label="زمان بازپخش"><span class="replay-time" id="replayDur"></span></div>
        <div class="replay-btns">
          <button class="btn primary replay-play" id="replayPlay" aria-label="پخش یا مکث"></button>
          <div class="replay-seg" id="replaySpeed" aria-label="سرعت">${SPEEDS.map((s) => `<button data-s="${s}">${sp(s)}×</button>`).join('')}</div>
          <button class="btn" id="replayCam" aria-label="دوربین"></button>
          <button class="btn" id="replayPhotoBtn">📸 عکس</button>
          <button class="btn" id="replayExit">✕ خروج</button>
        </div>
      </div>`;
    document.getElementById('ui').appendChild(el);
    const $ = (id) => el.querySelector('#' + id);
    const ui = this.game.ui;
    this.timeEl = $('replayTime');
    this.durEl = $('replayDur');
    this.range = $('replayRange');
    this.shotEl = $('replayShot');
    $('replayPlay').onclick = () => { ui.click(); this.togglePlay(); };
    $('replaySpeed').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) { ui.click(); this.setSpeed(+b.dataset.s); }
    };
    $('replayCam').onclick = () => { ui.click(); this.nextCam(); };
    $('replayPhotoBtn').onclick = () => { ui.click(); this.photo(); };
    $('replayExit').onclick = () => { ui.click(); this.close(); };
    this.range.addEventListener('input', () => { this.scrubbing = true; this.seek((+this.range.value / 1000) * this.dur); this.updateTime(); });
    this.range.addEventListener('change', () => { this.scrubbing = false; });
    bindGestures(el.querySelector('.replay-hit'), {
      orbit: (dx, dy) => { if (this.cam !== 'free') this.setCam('free'); this.orbit.orbit(dx, dy); },
      pan: (dx, dy) => { if (this.cam !== 'free') this.setCam('free'); this.orbit.pan(dx, dy); },
      zoom: (f) => { if (this.cam !== 'free') this.setCam('free'); this.orbit.zoom(f); },
      tap: () => el.classList.toggle('replay-ui-off'),
    });
  }
  syncUI() {
    if (!this.el) return;
    const play = this.el.querySelector('#replayPlay');
    play.textContent = this.playing ? '⏸' : '▶';
    play.setAttribute('aria-pressed', String(this.playing));
    this.el.querySelectorAll('#replaySpeed button').forEach((b) => b.classList.toggle('on', +b.dataset.s === this.speed));
    this.el.querySelector('#replayCam').textContent = CAMS.find((c) => c[0] === this.cam)[1];
    if (this.cam !== 'auto') this.shotEl.textContent = SHOT_NAMES[this.cam];
  }
  updateTime() {
    this.timeEl.textContent = formatTime(Math.min(this.t, this.run.time));
    if (!this.scrubbing) this.range.value = String(Math.round((this.t / this.dur) * 1000));
  }
}
