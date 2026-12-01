// سکوی قهرمانی (آزمایشگاه: podium): بعد از مسابقه، سه نفر اول (شخصیت‌های واقعی بازیکن و رقبا) روی سکوی
// سه‌پله‌ای کنار خط پایان می‌ایستند؛ با شکلک جشن، کاغذرنگی، آتش‌بازی و دوربین سینمایی.
// - کارت نتایج کنار صحنه (گوشی عمودی: پایین صفحه) جا می‌گیرد و دوربین سکو را در بخش آزاد صفحه قاب می‌گیرد؛
//   دکمهٔ «🏆 سکوی قهرمانی» کارت را کنار می‌زند تا مراسم کامل دیده شود (لمس صفحه کارت را برمی‌گرداند).
// - رقبا در مراسم ثابت می‌شوند: update مدیر رقبا تا پایان مراسم با نسخهٔ خودمان عوض می‌شود، پس حالت فیزیکی
//   خلبان‌ها (bot.pilot) دست نمی‌خورد. بازیکن یخ‌زده است و فقط جایش روی سکو می‌رود.
// - پاک‌سازی با prepare / levelLoaded / leave / menu؛ اگر همان مرحله ادامه یابد جای همه برمی‌گردد.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, easeInOutCubic, easeOutBack, smoothstep } from './util.js';
import { FONT, tr, num, isEn, linColor, paint, roundRect } from './show-util.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const DAIS = 0.16; // ارتفاع سکوی گرد زیر پله‌ها
const HEIGHTS = [1.25, 0.85, 0.55]; // نفر اول، دوم، سوم
const STEP_X = [0, -2.05, 2.05]; // اول وسط، دوم سمت چپ و سوم سمت راستِ تماشاگر
const STEP_W = 1.95;
const MEDAL = ['#ffd24a', '#e4ecf7', '#ec9a5c'];
const EMOTES = [['cheer', 'flex', 'dance1', 'cheer', 'dance2'], ['clap', 'wave', 'cheer', 'clap'], ['clap', 'salute', 'wave', 'clap']];
const REVEAL = [1.75, 1.25, 0.85]; // لحظهٔ آمدن نفر اول، دوم و سوم روی سکو
const RISE = 0.7; // بالا آمدن سکو
// جای تماشاچی‌های روی سکوی گرد (بازیکنِ بیرون از سه نفر اول و رقبای رسیده): x، z، چرخش به سمت وسط
const SPOTS = [[3.9, 0.9, -0.5], [-3.9, 0.9, 0.5], [4.6, 1.95, -0.7], [-4.6, 1.95, 0.7], [5.2, 3.0, -0.85], [-5.2, 3.0, 0.85]];
const FOV = 50;

export const PODIUM_CSS = `
body.show-pod #results{background:none;-webkit-backdrop-filter:none;backdrop-filter:none;justify-items:start;align-items:center}
body.show-pod #results::before{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(270deg,rgba(4,3,12,.74),rgba(4,3,12,.3) 44%,rgba(4,3,12,0) 66%)}
html[dir=ltr] body.show-pod #results::before{background:linear-gradient(90deg,rgba(4,3,12,.74),rgba(4,3,12,.3) 44%,rgba(4,3,12,0) 66%)}
body.show-pod #results .card.results{position:relative;width:min(440px,44vw);animation:showPodIn .45s ease-out}
@keyframes showPodIn{from{opacity:0;transform:translateY(16px)}}
@media (max-height:520px){body.show-pod #results .card.results{width:min(400px,46vw);grid-template-columns:1fr}body.show-pod #results .results .podium{grid-row:auto}}
@media (orientation:portrait) and (max-width:720px){
body.show-pod #results{justify-items:center;align-items:end}
body.show-pod #results::before{background:linear-gradient(0deg,rgba(4,3,12,.8),rgba(4,3,12,.3) 52%,rgba(4,3,12,0) 64%)}
body.show-pod #results .card.results{width:100%;max-height:54%}}
body.show-pod #results .res-buttons{position:sticky;bottom:-22px;z-index:1;margin:2px -22px -22px;padding:12px 22px 18px;background:linear-gradient(0deg,rgba(16,14,34,.97) 74%,rgba(16,14,34,0));flex-wrap:nowrap}
body.show-pod #results .res-buttons .btn{min-width:0;padding-inline:10px}
@media (max-height:520px){body.show-pod #results .res-buttons{bottom:-14px;margin:0 -14px -14px;padding:10px 14px 12px}}
body.show-pod.show-pod-full #results::before{opacity:0}
body.show-pod.show-pod-full #results .card{display:none}
.show-pod-back{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:4;pointer-events:auto;box-shadow:0 8px 26px rgba(0,0,0,.4)}
`;

const rnd = (a, b) => a + Math.random() * (b - a);

export class Podium {
  constructor(game) {
    this.g = game;
    this.on = null; // مراسم در جریان
    this.T = { p: new V3(), look: new V3(), d: new V3(), r: new V3(), u: new V3(), v: new V3(), fx: { x: 0, y: 0, z: 0 } };
    for (const ev of ['prepare', 'levelLoaded', 'leave', 'menu']) game.on(ev, () => this.stop());
    game.on('results', (ctx, res) => {
      try { this.start(ctx, res); } catch (e) { this.stop(); throw e; }
    });
    game.on('frame', (dt, realDt, st) => this.frame(dt, realDt, st));
    // دوربین مراسم جای چرخش ساده دور بازیکن (rig.startOrbit در نتایج) را می‌گیرد
    const rig = game.rig, upd = rig.update;
    rig.update = (dt, player, input, opts) => (this.camera(dt) ? undefined : upd.call(rig, dt, player, input, opts));
    addEventListener('resize', () => { if (this.on) this.on.layoutT = 0; });
    const res = document.getElementById('results');
    res.addEventListener('click', (e) => { if (this.on && (e.target === res || this.on.full)) this.setFull(!this.on.full); });
    this.back = document.createElement('button');
    this.back.className = 'btn small show-pod-back';
    this.back.type = 'button';
    this.back.textContent = '📋 نتایج';
    this.back.hidden = true;
    this.back.onclick = (e) => { e.stopPropagation(); this.setFull(false); };
    document.getElementById('ui').appendChild(this.back);
  }
  get active() {
    return !!this.on;
  }

  // ---------- شروع ----------
  start(ctx, res) {
    const g = this.g;
    this.stop();
    if (!g.save.lab('podium') || g.split || g.tutorial || g.state !== 'results' || !g.L || !g.L.finish) return;
    const standings = (res && res.standings) || [];
    const P = g.L.platforms[g.L.finish.plat];
    if (standings.length < 2 || !P) return;
    const mgr = g.bots, pl = g.player;
    // نفرات جدول ← شخصیت‌ها (رقیب با نام و رنگ پیدا می‌شود؛ ردیف‌های بدون شخصیت فقط برچسب می‌گیرند)
    const used = new Set();
    const top = standings.slice(0, 3).map((s, i) => {
      const r = { place: i + 1, name: s.name, color: s.color, me: !!s.me, bot: null, char: null };
      if (s.me) r.char = pl.char;
      else {
        r.bot = mgr.bots.find((b) => !used.has(b) && !b.out && b.name === s.name && b.color === s.color) || null;
        if (r.bot) { used.add(r.bot); r.char = r.bot.char; }
      }
      return r;
    });
    const on = (this.on = {
      L: g.L, t: 0, s: 1, full: false, layoutT: 0, relayout: [0.45, 1.3],
      racers: [], botRacers: [], hide: [], disposables: [], sprites: [],
      fx: 0, fy: 0, fw: 1, fh: 1, R: 0, region: { cx: 0, cy: 0, fw: 1, fh: 1 },
      start: g.camera.position.clone(), startLook: g.rig.look.clone(),
      center: new V3(), fwd: new V3(), right: new V3(), fount: [new V3(), new V3()],
      fwT: 0, spT: 0, wsT: 0, cheered: false, mgr,
    });
    this.build(P, top);
    // ذخیرهٔ حالت برای برگرداندن
    on.pl = { pos: pl.pos.clone(), yaw: pl.yaw, prevYaw: pl.prevYaw, grounded: pl.grounded, cele: pl.cele, visible: pl.char.root.visible };
    on.saved = mgr.bots.map((b) => ({ b, pos: b.pos.clone(), yaw: b.yaw, visible: b.char.root.visible }));
    // جای هر کس: سه نفر اول روی پله‌ها، بازیکن و رقبای رسیدهٔ دیگر کنار سکو، بقیه پنهان
    const spots = SPOTS.slice();
    const g2w = (x, y, z, out) => on.group.localToWorld(out.set(x, y, z));
    on.group.updateMatrixWorld(true);
    const yawOf = (off) => P.yaw + off;
    const add = (r, x, y, z, yawOff, place) => {
      const e = { ...r, place, pos: g2w(x, y, z, new V3()), yaw: yawOf(yawOff), shown: false, drop: 0, landAt: -1, ei: 0, nextEmote: 0, reveal: place ? REVEAL[place - 1] : REVEAL[2] - 0.25 };
      e.emotes = place ? EMOTES[place - 1] : ['clap', 'wave', 'clap'];
      e.nextEmote = e.reveal + 0.55 + Math.random() * 0.4;
      if (e.bot) {
        e.S = { speed: 0, maxSpeed: 7.4, grounded: true, vy: 0, slide: false, wall: 0, mantle: -1, knock: false, cele: !!place, bank: 0 };
        on.botRacers.push(e);
      }
      on.racers.push(e);
      return e;
    };
    const s = on.s, halfX = (P.sx || P.r * 2 || 8) / 2 - 0.5;
    top.forEach((r, i) => {
      if (!r.char) return;
      add(r, STEP_X[i] * s, DAIS + HEIGHTS[i] * s + 0.08, 0.05 * s, i === 1 ? 0.2 : i === 2 ? -0.2 : 0, i + 1);
    });
    const spot = (r) => {
      const sp = spots.shift();
      if (!sp) return false;
      add(r, clamp(sp[0] * s, -halfX, halfX), DAIS, sp[1] * s, sp[2], 0);
      return true;
    };
    if (!top.some((r) => r.me)) spot({ me: true, char: pl.char, name: '', color: '' });
    for (const b of mgr.bots) {
      if (used.has(b) || b.out) continue;
      if (!(b.finished && spot({ bot: b, char: b.char, name: b.name, color: b.color }))) on.hide.push(b);
    }
    // رقبا تا پایان مراسم ثابت‌اند (به‌جای گام فیزیکی، فقط انیمیشن ایستاده روی سکو)
    on.prevUpdate = Object.prototype.hasOwnProperty.call(mgr, 'update') ? mgr.update : null;
    on.botUpdate = (dt) => this.botFrame(dt);
    mgr.update = on.botUpdate;
    // بازیکن روی جایش (یخ‌زده؛ updateVisual شخصیت را همان‌جا می‌کشد)
    const me = on.racers.find((e) => e.me);
    if (me) {
      pl.pos.copy(me.pos);
      pl.vel.set(0, 0, 0);
      pl.yaw = pl.prevYaw = me.yaw;
      pl.grounded = true;
      pl.cele = !!me.place;
      pl.char.root.visible = false;
    }
    for (const e of on.botRacers) e.bot.char.root.visible = false;
    on.group.position.y = on.baseY - 2.6 * s; // سکو از زیر سکوی پایان بالا می‌آید
    on.win = on.racers.find((e) => e.place === 1) || null;
    document.body.classList.add('show-pod');
    g.ui.resultButton('🏆 سکوی قهرمانی', () => this.setFull(true));
  }

  // ---------- ساخت سکو (۳ فراخوان رسم + برچسب نام‌ها) ----------
  build(P, top) {
    const g = this.g, on = this.on, th = g.theme || g.L.theme || {};
    const span = Math.min(P.sx || P.r * 2 || 8, P.sz || P.r * 2 || 8);
    const s = (on.s = clamp(span / 13, 0.55, 1));
    const half = (P.sz || P.r * 2 || 8) / 2;
    const lz = P.shape === 'cyl' ? 0 : clamp(-half + 4.7 * s, -half + 2.4 * s, half - 3 * s);
    const c = Math.cos(P.yaw), sn = Math.sin(P.yaw);
    const group = (on.group = new THREE.Group());
    group.position.set(P.x + sn * lz, P.top, P.z + c * lz);
    group.rotation.y = P.yaw;
    on.baseY = P.top;
    on.fwd.set(sn, 0, c);
    on.right.set(c, 0, -sn);
    on.center.copy(group.position).y += 1.9 * s;
    const pal = th.palette || ['#c9c4d6'];
    const body = linColor(pal[0]).lerp(linColor('#1d1a33'), 0.5);
    const cap = linColor(pal[1] || pal[0]).lerp(linColor('#ffffff'), 0.2);
    const dark = linColor('#16142a');
    const trim = linColor(th.trim || '#ffc94a', 1.25);
    const parts = [], glow = [];
    const box = (w, h, d, x, y, z, col, list = parts) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      geo.translate(x, y, z);
      list.push(paint(geo, col));
    };
    const dais = new THREE.CylinderGeometry(4.35 * s, 4.6 * s, DAIS, 56);
    dais.translate(0, DAIS / 2, 0.35 * s);
    parts.push(paint(dais, dark));
    const ring = new THREE.TorusGeometry(4.36 * s, 0.035, 6, 80);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, DAIS + 0.004, 0.35 * s);
    glow.push(paint(ring, trim));
    for (let i = 0; i < 3; i++) {
      const h = HEIGHTS[i] * s, w = STEP_W * s, x = STEP_X[i] * s, mc = linColor(MEDAL[i], 1.3);
      box(w, h, w, x, DAIS + h / 2, 0, body);
      box(w + 0.1, 0.08, w + 0.1, x, DAIS + h + 0.04, 0, cap);
      box(w + 0.14, 0.05, 0.05, x, DAIS + h + 0.005, w / 2 + 0.07, mc, glow);
      for (const k of [-1, 1]) box(0.05, h, 0.05, x + k * (w / 2 + 0.02), DAIS + h / 2, w / 2 + 0.02, mc, glow);
    }
    // طاق جناغی پشت سکو با ستارهٔ هشت‌پر (نقش ساده و تازه، نه کپی بنایی واقعی)
    const zA = -1.55 * s;
    const archHalf = (A, legH, rad, list) => {
      const R = 1.3 * A, xc = R - A, a1 = Math.acos(-xc / R);
      for (const side of [-1, 1]) {
        const pts = [new V3(side * A, DAIS, zA), new V3(side * A, legH * 0.5, zA), new V3(side * A, legH, zA)];
        for (let k = 1; k <= 14; k++) {
          const a = Math.PI + (a1 - Math.PI) * (k / 14);
          pts.push(new V3(-side * (xc + R * Math.cos(a)), legH + R * Math.sin(a), zA));
        }
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, rad, 6, false);
        list.push(paint(tube, trim));
      }
      return legH + R * Math.sin(a1);
    };
    const apex = archHalf(3.6 * s, 1.8 * s, 0.075 * s, glow);
    archHalf(3.28 * s, 1.8 * s, 0.032 * s, glow);
    for (const k of [-1, 1]) box(0.5 * s, 0.42 * s, 0.5 * s, k * 3.6 * s, DAIS + 0.21 * s, zA, cap);
    const star = new THREE.Shape();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, rr = (k % 2 ? 0.25 : 0.46) * s;
      const x = Math.sin(a) * rr, y = apex + 0.62 * s + Math.cos(a) * rr;
      if (k) star.lineTo(x, y); else star.moveTo(x, y);
    }
    const starGeo = new THREE.ShapeGeometry(star);
    starGeo.translate(0, 0, zA);
    glow.push(paint(starGeo, linColor(MEDAL[0], 1.6)));
    const bodyGeo = mergeGeometries(parts), glowGeo = mergeGeometries(glow);
    for (const x of [...parts, ...glow]) x.dispose();
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.18 });
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = bodyMesh.receiveShadow = true;
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    // عددهای نورانی ۱ / ۲ / ۳ روی پیشانی پله‌ها (یک اطلس)
    const atlas = this.numberAtlas();
    const nums = [];
    for (let i = 0; i < 3; i++) {
      const h = HEIGHTS[i] * s, q = Math.min(h * 0.9, STEP_W * s * 0.62);
      const pg = new THREE.PlaneGeometry(q, q);
      const uv = pg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 3);
      pg.translate(STEP_X[i] * s, DAIS + h / 2, (STEP_W * s) / 2 + 0.012);
      nums.push(pg);
    }
    const numGeo = mergeGeometries(nums);
    nums.forEach((x) => x.dispose());
    const numMat = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, toneMapped: false });
    numMat.color.setScalar(1.35);
    const numMesh = new THREE.Mesh(numGeo, numMat);
    group.add(bodyMesh, glowMesh, numMesh);
    on.disposables.push(bodyGeo, glowGeo, numGeo, bodyMat, glowMat, numMat, atlas);
    // برچسب نام بالای سر هر نفر
    top.forEach((r, i) => {
      const tex = this.nameTag(r.name, r.color, i);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const k = Math.max(0.8, s) * (g.camera.aspect < 1 ? 1.3 : 1); // گوشی عمودی: برچسب درشت‌تر
      sp.scale.set(2.4 * k, 0.6 * k, 1);
      sp.position.set(STEP_X[i] * s, DAIS + HEIGHTS[i] * s + 2.35, 0.1);
      sp.visible = false;
      group.add(sp);
      on.sprites[i] = sp;
      on.disposables.push(tex, mat);
    });
    // فواره‌های جرقه دو طرف سکو
    group.updateMatrixWorld(true);
    group.localToWorld(on.fount[0].set(-3.95 * s, DAIS + 0.1, 1.7 * s));
    group.localToWorld(on.fount[1].set(3.95 * s, DAIS + 0.1, 1.7 * s));
    g.scene.add(group);
  }
  numberAtlas() {
    const cv = document.createElement('canvas');
    cv.width = 768;
    cv.height = 256;
    const x = cv.getContext('2d');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `900 200px ${FONT}`;
    for (let i = 0; i < 3; i++) {
      const cx = 128 + i * 256, cy = 136;
      const gr = x.createLinearGradient(0, 36, 0, 236);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.5, MEDAL[i]);
      gr.addColorStop(1, i === 0 ? '#b87a10' : i === 1 ? '#8c9ab0' : '#9a5426');
      // هالهٔ نرم کم و خط تیره دور عدد؛ درخشش اصلی را bloom می‌دهد
      x.lineJoin = 'round';
      x.lineWidth = 14;
      x.strokeStyle = 'rgba(10,6,20,.55)';
      x.strokeText(num(this.g, i + 1), cx, cy);
      x.shadowColor = MEDAL[i];
      x.shadowBlur = 10;
      x.fillStyle = gr;
      x.fillText(num(this.g, i + 1), cx, cy);
      x.shadowBlur = 0;
      x.lineWidth = 3;
      x.strokeStyle = 'rgba(255,255,255,.8)';
      x.strokeText(num(this.g, i + 1), cx, cy);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  nameTag(name, color, i) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 128;
    const x = cv.getContext('2d');
    const rtl = !isEn(this.g);
    x.direction = rtl ? 'rtl' : 'ltr';
    roundRect(x, 6, 16, 500, 96, 48);
    x.fillStyle = 'rgba(12,10,30,.8)';
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = MEDAL[i];
    x.stroke();
    // نشان رتبه و رنگ لباس
    const bx = rtl ? 452 : 60;
    x.beginPath();
    x.arc(bx, 64, 32, 0, Math.PI * 2);
    x.fillStyle = MEDAL[i];
    x.fill();
    x.fillStyle = '#1a1206';
    x.font = `900 40px ${FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(num(this.g, i + 1), bx, 68);
    x.beginPath();
    x.arc(rtl ? 400 : 112, 64, 11, 0, Math.PI * 2);
    x.fillStyle = color || '#ffffff';
    x.fill();
    x.fillStyle = '#ffffff';
    let size = 50;
    const label = tr(this.g, name || '');
    x.font = `900 ${size}px ${FONT}`;
    while (size > 26 && x.measureText(label).width > 330) { size -= 4; x.font = `900 ${size}px ${FONT}`; }
    x.fillText(label, rtl ? 222 : 290, 68);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---------- هر فریم ----------
  frame(dt, realDt, st) {
    const on = this.on;
    if (!on) return;
    const g = this.g;
    // st وضعیت ابتدای همین فریم است؛ زمان‌سنج نتایج ممکن است همین حالا آن را عوض کرده باشد
    if (g.state !== 'results' || g.L !== on.L) { this.stop(); return; }
    const t0 = on.t;
    const t = (on.t += realDt);
    // سکو با فنر بالا می‌آید
    if (t0 < RISE + 0.05) on.group.position.y = on.baseY - 2.6 * on.s * (1 - easeOutBack(clamp(t / RISE, 0, 1)));
    for (let i = 0; i < on.relayout.length; i++) if (t0 < on.relayout[i] && t >= on.relayout[i]) on.layoutT = 0;
    const P = g.particles, pl = g.player;
    for (const e of on.racers) {
      if (!e.shown && t >= e.reveal) {
        e.shown = true;
        e.drop = 1.15;
        e.landAt = t + 0.17;
        if (e.me) pl.visOffY = 1.15;
        if (e.place) {
          on.sprites[e.place - 1].visible = true;
          e.char.setExpression && e.char.setExpression('smile', 0);
          P.ring(e.pos, rgbOf(MEDAL[e.place - 1]), 36, 5);
          P.sparkle({ x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }, rgbOf(MEDAL[e.place - 1]), 18);
        } else P.poof(e.pos, [0.9, 0.9, 1]);
      }
      if (e.me) pl.char.root.visible = e.shown;
      if (e.landAt > 0 && t >= e.landAt) { e.landAt = -1; e.char.triggerLand && e.char.triggerLand(0.7); }
      if (e.shown && t >= e.nextEmote && e.char.emote) {
        const a = e.emotes[e.ei++ % e.emotes.length];
        e.char.emote(a, 2.3);
        e.nextEmote = t + 2.3 + 0.45 + Math.random() * 0.9;
      }
    }
    // جشن نفر اول: کاغذرنگی، تشویق، آتش‌بازی و جرقه
    const C = on.center;
    if (!on.cheered && t >= REVEAL[0]) {
      on.cheered = true;
      P.confetti({ x: C.x, y: C.y + 3, z: C.z }, 170, 5);
      if (g.audio.achievement) g.audio.achievement();
      if (g.audio.crowd) g.audio.crowd();
      on.fwT = 0.25;
    }
    if (!on.cheered) return;
    const fx = this.T.fx, q = g.quality.particles;
    on.fwT -= realDt;
    if (on.fwT <= 0) {
      const f = on.fwd, r = on.right, k = rnd(-6, 6) * on.s, back = rnd(1, 5);
      fx.x = C.x + r.x * k - f.x * back;
      fx.z = C.z + r.z * k - f.z * back;
      fx.y = C.y + rnd(5, 9) * on.s;
      P.firework(fx);
      on.fwT = (t < 14 ? rnd(0.55, 1.2) : rnd(1.4, 2.6)) / Math.max(0.6, q);
    }
    if (q >= 0.7 && t < 30) {
      on.spT -= realDt;
      while (on.spT <= 0) {
        on.spT += 0.05;
        for (const o of on.fount) P.add.spawn(o.x, o.y, o.z, rnd(-0.7, 0.7), rnd(6.5, 9), rnd(-0.7, 0.7), rnd(0.7, 1.1), 0.2, 0.03, 2.4, 1.7, 0.6, 1, 8, 0.6);
      }
    }
    on.wsT -= realDt;
    const win = on.win;
    if (win && on.wsT <= 0) {
      on.wsT = 0.7;
      fx.x = win.pos.x; fx.y = win.pos.y + 1.9; fx.z = win.pos.z;
      P.sparkle(fx, [1, 0.85, 0.3], 8);
    }
  }
  // جایگزین update مدیر رقبا در مراسم
  botFrame(dt) {
    const on = this.on;
    if (!on) return;
    for (const e of on.botRacers) {
      const b = e.bot, root = b.char.root;
      root.visible = e.shown;
      if (!e.shown) continue;
      e.drop = damp(e.drop, 0, 16, dt);
      root.position.set(e.pos.x, e.pos.y + e.drop, e.pos.z);
      root.rotation.set(0, e.yaw, 0);
      b.pos.copy(e.pos);
      b.vel.set(0, 0, 0);
      b.yaw = e.yaw;
      b.char.update(dt, e.S);
    }
    for (const b of on.hide) b.char.root.visible = false;
  }

  // ---------- دوربین ----------
  // بخش آزاد صفحه (بیرون از کارت نتایج) → مرکز و اندازهٔ قاب
  layout() {
    const on = this.on;
    on.layoutT = 1e9;
    const W = innerWidth, H = innerHeight;
    let x0 = 0, y0 = 0, x1 = W, y1 = H;
    const card = document.querySelector('#results .card');
    const res = document.getElementById('results');
    // دکمه‌های چسبان پایین کارت: اسکرول تا یک دکمهٔ دیگر آن را زیر این ردیف نبرد
    const bar = card && card.querySelector('.res-buttons');
    if (bar) card.style.scrollPaddingBottom = `${Math.ceil(bar.offsetHeight) + 6}px`;
    if (!on.full && card && !res.hidden) {
      const r = card.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        let best = 0;
        for (const c of [[0, 0, r.left, H], [r.right, 0, W, H], [0, 0, W, r.top], [0, r.bottom, W, H]]) {
          const a = Math.max(0, c[2] - c[0]) * Math.max(0, c[3] - c[1]);
          if (a > best) { best = a; x0 = c[0]; y0 = c[1]; x1 = c[2]; y1 = c[3]; }
        }
        if (best < W * H * 0.16) { x0 = 0; y0 = 0; x1 = W; y1 = H; }
      }
    }
    const R = on.region;
    R.cx = (x0 + x1) / W - 1;
    R.cy = 1 - (y0 + y1) / H;
    R.fw = Math.max(0.2, (x1 - x0) / W);
    R.fh = Math.max(0.2, (y1 - y0) / H);
    if (!on.framed) { on.framed = true; on.fx = R.cx; on.fy = R.cy; on.fw = R.fw; on.fh = R.fh; }
  }
  camera(dt) {
    const on = this.on, g = this.g;
    if (!on || g.state !== 'results' || g.overlay) return false;
    if (on.layoutT <= 0) this.layout();
    const cam = g.camera, T = this.T, R = on.region, rm = !!g.save.s.reduceMotion;
    on.fx = damp(on.fx, R.cx, 3, dt);
    on.fy = damp(on.fy, R.cy, 3, dt);
    on.fw = damp(on.fw, R.fw, 3, dt);
    on.fh = damp(on.fh, R.fh, 3, dt);
    const tanV = Math.tan((FOV * Math.PI) / 360), aspect = cam.aspect || 1, tanH = tanV * aspect;
    // فاصله‌ای که سه پله و برچسب‌ها در قاب جا شوند
    const s = on.s, want = clamp(Math.max((4.5 * s) / (on.fw * 0.74 * tanH), (2.9 * s) / (on.fh * 0.74 * tanV)), 7, 50);
    on.R = on.R ? damp(on.R, want, 3, dt) : want;
    const t = on.t, T1 = rm ? 1.2 : 3.8;
    let phi, rr, hh;
    if (t < T1) {
      const k = easeInOutCubic(t / T1);
      phi = lerp(rm ? -0.1 : 1.15, -0.3, k);
      rr = lerp(rm ? 1.05 : 1.45, 1, k);
      hh = lerp(rm ? 0.25 : 0.6, 0.2, k);
    } else {
      const u = t - T1;
      phi = -0.3 + Math.sin(u * 0.17) * (rm ? 0.04 : 0.28);
      rr = 1 + 0.05 * Math.sin(u * 0.23);
      hh = 0.2 + 0.05 * Math.sin(u * 0.15);
    }
    const dist = on.R * rr, C = on.center, p = T.p;
    p.copy(C).addScaledVector(on.fwd, Math.cos(phi) * dist).addScaledVector(on.right, Math.sin(phi) * dist);
    p.y += hh * dist;
    // نگاه کمی کنار مرکز تا سکو در بخش آزاد صفحه بنشیند
    T.d.subVectors(C, p).normalize();
    T.r.crossVectors(T.d, UP).normalize();
    T.u.crossVectors(T.r, T.d);
    const hH = dist * tanV, hW = hH * aspect;
    T.look.copy(C).addScaledVector(T.r, -on.fx * hW).addScaledVector(T.u, -on.fy * hH);
    const w = smoothstep(0, rm ? 0.5 : 1.3, t);
    if (w < 1) { p.lerpVectors(on.start, p, w); T.look.lerpVectors(on.startLook, T.look, w); }
    cam.position.copy(p);
    g.rig.look.copy(T.look);
    cam.lookAt(T.look);
    if (Math.abs(cam.fov - FOV) > 0.01) { cam.fov = damp(cam.fov, FOV, 4, dt); cam.updateProjectionMatrix(); }
    return true;
  }
  setFull(v) {
    const on = this.on;
    if (!on) return;
    on.full = !!v;
    document.body.classList.toggle('show-pod-full', on.full);
    this.back.hidden = !on.full;
    on.layoutT = 0;
  }
  // در بازپخش مسابقه سکو پنهان می‌ماند (در عکاسی و صحنهٔ داستان پس‌زمینهٔ شخصیت‌هاست)
  overlayTick() {
    const on = this.on;
    if (!on) return;
    const g = this.g, vis = !(g.overlay && g.replay && g.replay.mode === 'replay');
    on.group.visible = vis;
    if (on.full) this.back.hidden = !!g.overlay;
  }

  // ---------- پایان ----------
  stop() {
    const on = this.on;
    if (!on) return;
    this.on = null;
    const g = this.g, same = g.L === on.L;
    document.body.classList.remove('show-pod', 'show-pod-full');
    const card = document.querySelector('#results .card');
    if (card) card.style.scrollPaddingBottom = '';
    this.back.hidden = true;
    if (on.group.parent) on.group.parent.remove(on.group);
    for (const d of on.disposables) d.dispose();
    const mgr = on.mgr;
    if (mgr.update === on.botUpdate) {
      if (on.prevUpdate) mgr.update = on.prevUpdate;
      else delete mgr.update;
    }
    for (const r of on.saved) {
      const b = r.b, root = b.char.root;
      root.visible = r.visible;
      b.char.emoteT = -1;
      if (!same) continue;
      b.pos.copy(r.pos);
      b.yaw = r.yaw;
      root.position.copy(r.pos);
      root.rotation.set(0, r.yaw, 0);
    }
    const pl = g.player, ps = on.pl;
    pl.char.root.visible = ps.visible;
    pl.char.emoteT = -1; // شکلک نیمه‌کارهٔ مراسم به مسابقهٔ بعد نرسد
    if (same) {
      pl.pos.copy(ps.pos);
      pl.yaw = ps.yaw;
      pl.prevYaw = ps.prevYaw;
      pl.grounded = ps.grounded;
      pl.cele = ps.cele;
      pl.visOffY = 0;
    }
  }
}

const _col = new THREE.Color();
function rgbOf(hex) {
  _col.set(hex);
  return [_col.r, _col.g, _col.b];
}
