// «🧱 شهر ناپدیدشونده»: هر سکوی معمولی چند لحظه بعد از فرود می‌لرزد، ترک می‌خورد و می‌ریزد.
// - مسیر: ۱۰ سگمنت بدون انتظار (modes2-logic.js)؛ مهلت هر سکو = زمان لازم برای رد شدن از آن با فیزیک واقعی +
//   مهلت پایه (۱٫۲ ثانیه در مرحله‌های اول تا ۰٫۶ در مرحلهٔ ۱۰۰۰). کل مسیر با همین ریزش‌ها یک بار شبیه‌سازی
//   می‌شود (prepareVanish) تا رد شدنی بودنش ثابت شود.
// - سکوهای محکم (شروع، پرچم‌ها و یک «لنگر» در هر سه سگمنت) با قاب و ستون نور آبی مشخص‌اند (۲ فراخوان رسم)؛
//   روی لنگر که برسی همان‌جا جای برگشتنت می‌شود.
// - رقیبی در کار نیست: سکوها مشترک‌اند و رقیب‌ها راه بازیکن را خراب می‌کردند.
// - رفتار سکو: حالت «armed» (فقط این فایل) → «shaking» و «falling» همان منطق course.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeVanishLevel } from './modes2-logic.js';
import { THEMES } from './config.js';
import { fa, formatTime, clamp } from './util.js';

const CITY = ['neon', 'sunset', 'persia2', 'persia4', 'persia1'];
const LIVES = 3;
const SHAKE = 0.55; // مدت لرزش course.js پیش از ریزش
const newSalt = () => (Math.random() * 0x7fffffff) >>> 0;

export function vanishMode(g, opts, modes) {
  const M = {
    salt: opts.salt !== undefined ? opts.salt >>> 0 : newSalt(),
    lives: LIVES,
    launch() {
      this.levelN = clamp(Math.round(modes.baseLevel() * 0.8), 6, 600);
      return { level: this.levelN, extra: { mode: 'forward', makeL: () => this.makeL() } };
    },
    // همان شهر برای «دوباره» (مقایسهٔ زمان)؛ «شهر تازه» بذر تازه می‌گیرد
    makeL() {
      const own = g.levelOpts({});
      const key = `${this.levelN}:${this.salt}:${own.abilities.grapple ? 1 : 0}:${own.flags.mechanics ? 1 : 0}`;
      if (this.cache && this.cache.key === key) return this.cache.L;
      const want = CITY[this.salt % CITY.length];
      const theme = THEMES.find((t) => t.id === want) || THEMES.find((t) => t.id === 'neon');
      const L = makeVanishLevel(this.levelN, this.salt, { ...own, theme });
      this.cache = { key, L };
      return L;
    },
    best() { return ((g.save.data.stats2 || {}).vanishBest) || 0; },
    prepare(L) {
      for (const b of g.bots.bots) g.bots.setOut(b, true);
      this.L = L;
      this.lives = LIVES;
      this.dead = false;
      this.hudT = 0;
      this.bindCourse();
      this.buildGlow(L);
      document.body.classList.add('m2-solo');
      this.hud();
    },
    // قلاب touchCrumble روی همین Course (با هر ساخت دوبارهٔ Course دوباره بسته می‌شود)
    bindCourse() {
      const C = (this.C = g.course);
      const orig = C.touchCrumble;
      this.dyn = C.dynamic.filter((d) => d.p.vanish);
      this.byId = new Map(this.dyn.map((d) => [d.p.id, d]));
      this.armed = [];
      for (const d of this.dyn) {
        const tm = d.mesh.children[0];
        d.trim = tm && tm.material && tm.material.color ? tm.material : null;
        if (d.trim) d.base = d.trim.color.clone();
      }
      C.touchCrumble = (col) => {
        const p = col && col.p;
        if (!p || !p.vanish) return orig.call(C, col);
        const d = this.byId.get(p.id);
        if (!d || d.state !== 'idle') return;
        d.state = 'armed';
        d.armT = d.timer = Math.max(0.05, (p.vanishGrace || 1.2) - SHAKE);
        d.dusted = false;
        this.armed.push(d);
      };
    },
    unbindCourse() {
      const C = this.C;
      if (C && Object.prototype.hasOwnProperty.call(C, 'touchCrumble')) delete C.touchCrumble;
      this.C = null;
    },
    // قاب نورانی دور لبهٔ بالایی و ستون نور ملایم روی هر سکوی محکم (دو مش ادغام‌شده)
    buildGlow(L) {
      this.disposeGlow();
      const frames = [], beams = [];
      const q = new THREE.Quaternion(), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      const H = 5.5;
      for (const p of L.platforms) {
        if (!p.stable || p.kind === 'start' || p.kind === 'finish') continue;
        const parts = [];
        let beam;
        if (p.shape === 'cyl') {
          const t = new THREE.TorusGeometry(p.r + 0.08, 0.06, 6, 32);
          t.rotateX(Math.PI / 2);
          parts.push(t);
          beam = new THREE.CylinderGeometry(p.r * 0.92, p.r * 0.98, H, 20, 1, true);
        } else {
          const w = 0.09, hx = p.sx / 2 + 0.06, hz = p.sz / 2 + 0.06;
          for (const [sx, sz, x, z] of [[p.sx + 0.24, w, 0, hz], [p.sx + 0.24, w, 0, -hz], [w, p.sz + 0.24, hx, 0], [w, p.sz + 0.24, -hx, 0]]) {
            const b = new THREE.BoxGeometry(sx, 0.07, sz);
            b.translate(x, 0, z);
            parts.push(b);
          }
          beam = new THREE.CylinderGeometry(0.71, 0.71, H, 4, 1, true);
          beam.rotateY(Math.PI / 4);
          beam.scale(p.sx * 0.96, 1, p.sz * 0.96);
        }
        beam.translate(0, H / 2, 0);
        // محو شدن رو به بالا با رنگ رأس (افزایشی: سیاه = نامرئی)
        const bp = beam.attributes.position, col = new Float32Array(bp.count * 3);
        for (let i = 0; i < bp.count; i++) {
          const k = 1 - bp.getY(i) / H;
          col[i * 3] = 0.12 * k; col[i * 3 + 1] = 0.55 * k; col[i * 3 + 2] = 0.9 * k;
        }
        beam.setAttribute('color', new THREE.BufferAttribute(col, 3));
        beam.deleteAttribute('uv');
        beam.deleteAttribute('normal');
        m.compose(pos.set(p.x, p.top + 0.04, p.z), q.setFromAxisAngle(up, p.yaw), one);
        for (const f of parts) { f.deleteAttribute('uv'); f.deleteAttribute('normal'); frames.push(f.applyMatrix4(m)); }
        beams.push(beam.applyMatrix4(m));
      }
      if (!frames.length) return;
      const grp = new THREE.Group();
      const fg = mergeGeometries(frames);
      const bg = mergeGeometries(beams);
      frames.forEach((f) => f.dispose());
      beams.forEach((b) => b.dispose());
      this.frameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5fe6ff').multiplyScalar(2.2), toneMapped: true });
      const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const fm = new THREE.Mesh(fg, this.frameMat);
      const bm = new THREE.Mesh(bg, beamMat);
      bm.renderOrder = 2;
      this.beamMat = beamMat;
      grp.add(fm, bm);
      g.scene.add(grp);
      this.glow = grp;
    },
    disposeGlow() {
      if (!this.glow) return;
      g.scene.remove(this.glow);
      this.glow.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      this.glow = null;
    },
    start() {
      g.ui.toast('🧱 سکوها کمی بعد از فرود می‌ریزند! فقط سکوهای آبیِ نورانی محکم‌اند.', 'gold');
    },
    hud() {
      const h = '❤️'.repeat(Math.max(0, this.lives)) + '🖤'.repeat(Math.max(0, LIVES - this.lives));
      const b = this.best();
      const warn = this.lives <= 1 || (this.under && this.under.state === 'armed' && this.under.timer < this.under.armT * 0.45);
      // زمان خود HUD در صفحهٔ باریک پنهان است؛ آنجا در همین نوار
      const time = innerWidth <= 560 ? ` · ⏱️ ${formatTime(g.raceTime)}` : '';
      modes.setHud(`${h}${time}${b ? ` · 🏆 ${formatTime(b)}` : ''}`, warn);
    },
    frame(dt) {
      const pl = g.player;
      // سکوهای فعال: لرزش رو به افزایش و لبهٔ قرمز چشمک‌زن، بعد لرزش و ریزش course.js
      const A = this.armed;
      for (let i = A.length - 1; i >= 0; i--) {
        const d = A[i];
        if (d.state !== 'armed') { A[i] = A[A.length - 1]; A.pop(); continue; }
        d.timer -= dt;
        const k = clamp(1 - d.timer / d.armT, 0, 1);
        const a = 0.01 + 0.05 * k * k;
        d.mesh.position.x += (Math.random() - 0.5) * a;
        d.mesh.position.z += (Math.random() - 0.5) * a;
        d.mesh.rotation.z = (Math.random() - 0.5) * a * 0.5;
        if (d.trim) {
          const f = Math.sin(g.t * (8 + 26 * k)) > 0 ? 1 : 0.35;
          d.trim.color.copy(d.base).lerp(this.hot || (this.hot = new THREE.Color('#ff2020').multiplyScalar(3)), k * f);
        }
        if (d.timer <= 0) { d.state = 'shaking'; d.timer = SHAKE; }
      }
      // گردوغبار لحظهٔ ریزش
      for (const d of this.dyn) {
        if (d.state === 'falling' && !d.dusted) {
          d.dusted = true;
          g.particles.dust(d.mesh.position, 1.6, [0.72, 0.62, 0.52]);
          if (d.trim) d.trim.color.copy(d.base);
        }
      }
      // لنگر امن = جای برگشتن
      const gc = pl.grounded && pl.groundCol ? pl.groundCol.p : null;
      this.under = gc && gc.vanish ? this.byId.get(gc.id) : null;
      // رسیدن بدون «فرود» (راه رفتن از روی درز دو سکو) هم سکو را فعال می‌کند
      if (this.under && this.under.state === 'idle' && !g.respawning) g.course.touchCrumble(pl.groundCol);
      if (gc && gc.vanishAnchor && gc.order > g.checkpoint.order) {
        g.checkpoint = { plat: gc.id, order: gc.order };
        g.audio.checkpoint();
        g.particles.burst({ x: gc.x, y: gc.top + 1, z: gc.z }, [0.35, 0.9, 1], 40, 7);
        g.ui.toast('🔷 سکوی امن — اگر بیفتی از اینجا ادامه می‌دهی', 'good');
      }
      this.hudT -= dt;
      if (this.hudT <= 0 && !this.dead && !g.finished) { this.hudT = 0.1; this.hud(); }
    },
    visual(dt, realDt, st) {
      if (g.course !== this.C && this.L === g.L) this.bindCourse(); // ساخت دوبارهٔ Course (تغییر ظاهر وسط مسابقه)
      if (this.beamMat) this.beamMat.opacity = 0.42 + Math.sin((g.t || 0) * 2.2) * 0.12;
    },
    // بعد از سقوط: سکوهای جلو برمی‌گردند (تا مسیر دوباره رد شدنی باشد) و یک جان کم می‌شود
    resetPlatforms() {
      for (const d of this.dyn) {
        if (d.state === 'armed' || d.state === 'shaking') {
          d.state = 'idle';
          d.mesh.rotation.set(0, d.mesh.rotation.y, 0);
        } else if (d.state === 'falling') {
          d.state = 'respawn';
          d.timer = 0.6;
          d.mesh.visible = true;
        }
        if (d.trim) d.trim.color.copy(d.base);
      }
      this.armed.length = 0;
    },
    fall() {
      if (g.finished || this.dead) return;
      this.resetPlatforms();
      this.lives--;
      g.haptic([40, 60, 40]);
      if (this.lives <= 0) {
        this.dead = true;
        g.after(0.6, () => g.finishRace({ lose: true, title: '💀 جان‌هایت تمام شد!' }));
      } else g.ui.toast(`💔 یک جان رفت! ${fa(this.lives)} جان مانده`);
      this.hud();
    },
    finishing(ctx) {
      const st2 = g.save.data.stats2 || (g.save.data.stats2 = {});
      if (ctx.lose) {
        ctx.flatReward = Math.round(8 + this.level * 0.25);
        ctx.lines.push('🧱 سکوها زودتر از تو ریختند. دوباره امتحان کن!');
        return;
      }
      ctx.win = true;
      ctx.rank = 1;
      const nofall = g.falls === 0;
      ctx.rewardMul = 0.75 + (nofall ? 0.25 : 0);
      const prev = st2.vanishBest || 0;
      const rec = !prev || ctx.time < prev;
      if (rec) st2.vanishBest = ctx.time;
      ctx.title = rec && prev ? '🏆 رکورد تازهٔ شهر ناپدیدشونده!' : '🧱 از شهر ناپدیدشونده گذشتی!';
      ctx.lines.push(`⏱️ زمان: ${formatTime(ctx.time)} · بهترین: ${formatTime(st2.vanishBest)}`);
      if (nofall) ctx.lines.push('✨ بدون افتادن: جایزهٔ بیشتر!');
      else ctx.lines.push(`❤️ جان‌های مانده: ${fa(this.lives)} از ${fa(LIVES)}`);
      modes.winStat('vanish');
    },
    results(ctx) {
      if (ctx.lose) document.getElementById('resMedal').innerHTML = '';
      g.ui.resultButton('🧱 شهر تازه', () => modes.begin('vanish', { salt: newSalt() }), 'primary');
    },
    cleanup() {
      document.body.classList.remove('m2-solo');
      this.unbindCourse();
      this.disposeGlow();
      this.armed = [];
      this.dyn = [];
    },
  };
  return M;
}

