// 🌦️ آب‌وهوای اثرگذار در بازی: هوای قطعی هر مرحله (cinema-wx.js) را به فیزیک بازیکن، رقبا و نفر دوم وصل می‌کند،
// ظاهرش را با تغییر هوای world.js یکی می‌کند (world.dynForce)، و نشانه‌هایش را می‌سازد:
// زمین خیس براق، شتک باران و پف برف زیر پا، ستون‌های نورانی سکوهای بعدی در مه، خط‌های باد در تندباد،
// هشدار ۱ ثانیه‌ای تندباد (پیکان + هوهو)، چیپ HUD و پاداش سکه در نتیجه.
// اگر حل‌کننده مسیر را با بدترین حالت هوا نرود، اثر نصف یا فقط ظاهری می‌شود (fail-safe؛ cinema-wx.validateWeather).
import * as THREE from 'three';
import { anchorWorld } from './level.js';
import { fa } from './util.js';
import { CALM } from './player.js';
import { WX, weatherFor, climate, windPlan, validateWeather, calmEnv, setEnv, windAt, gustSoon, weatherBonus } from './cinema-wx.js';

// نوع تغییر هوای world.js برای هر هوا (صاف و باد: غروب معمولی در روز، در شب هیچ)
const LOOK = { rain: 'rain', storm: 'rain', snow: 'blizzard', fog: 'fog' };
const FOG_MIN = 0.024; // چگالی مه: دید حدود ۵۰ متر
const HINTS = {
  rain: '🌧️ باران: زمین خیس و لغزنده است؛ دیرتر شتاب می‌گیری و دیرتر می‌ایستی. زودتر ترمز کن! پاداش: +{}٪ سکه',
  snow: '❄️ برف: روی برف کمی کندتر می‌دوی و باد ملایمی تو را در هوا کنار می‌برد. پاداش: +{}٪ سکه',
  fog: '🌫️ مه: دید کم است؛ ستون‌های نورانی سکوهای بعدی را نشان می‌دهند. پاداش: +{}٪ سکه',
  wind: '💨 باد: تندبادها تو را در هوا به پهلو هل می‌دهند؛ یک ثانیه قبل هشدار و صدای هوهو می‌آید. پاداش: +{}٪ سکه',
  storm: '⛈️ طوفان: زمین لغزنده و تندباد با هم! به هشدار تندبادها نگاه کن. پاداش: +{}٪ سکه',
};
const BONUS_LINE = {
  rain: '🌧️ پاداش باران: +{}٪ سکه',
  snow: '❄️ پاداش برف: +{}٪ سکه',
  fog: '🌫️ پاداش مه: +{}٪ سکه',
  wind: '💨 پاداش باد: +{}٪ سکه',
  storm: '⛈️ پاداش طوفان: +{}٪ سکه',
};

export class WeatherFx {
  constructor(game) {
    this.g = game;
    this.env = calmEnv(); // همان شیء در بازیکن، رقبا و پیش‌بین رقبا
    this.kind = 'clear';
    this.k = 0;
    this.plan = null;
    this.on = false;
    this.forceNext = null; // آزمون‌ها: هوای مرحلهٔ بعد
    this.cache = new Map();
    this.warned = null;
    this.warnT = 0;
    this.fxT = 0;
    this.hintWait = false;
    this.hintUntil = 0;
    this.wind = 0;
    this.look = null; // { course, saved[] }
    this.ri = 0;
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), w: { x: 0, y: 0, z: 0 } };
    this.buildHud();
    game.on('levelLoaded', (L, showcase) => this.load(L, showcase));
    game.on('raceStart', () => this.start());
    game.on('frame', (dt, realDt, st) => this.frame(dt, st));
    game.on('player', (name) => this.onPlayer(name));
    game.on('finishing', (ctx) => this.finishing(ctx));
    game.on('menu', () => this.clear());
    game.on('leave', () => this.clear());
    // تغییر هوای ظاهری باید پیش از رویداد raceStart از نو شروع شود تا چرخهٔ روز (biomes) حالت تمیز را بگیرد
    const go = game.go;
    game.go = (...a) => { this.beforeGo(); return go.apply(game, a); };
  }

  // ---------- انتخاب و اتصال ----------
  load(L, showcase) {
    this.clear();
    const g = this.g;
    const forced = this.forceNext;
    this.forceNext = null;
    if (!g.save.lab('weatherFx') || showcase || g.tutorial || !L || !L.theme) return;
    const kind = forced || weatherFor(L);
    this.on = true;
    this.kind = kind;
    this.plan = windPlan(L, kind);
    this.k = kind === 'clear' ? 0 : this.validate(L, kind);
    setEnv(this.env, kind, this.k);
    this.attach();
    this.visuals(L, kind);
    this.showChip();
    this.hintWait = kind !== 'clear' && this.k > 0;
  }
  // نتیجهٔ حل‌کننده برای هر مسیر و هوا یک بار حساب می‌شود (شروع دوباره مجانی است)
  validate(L, kind) {
    const key = `${L.seed}|${L.mode}|${L.level}|${L.theme.id}|${L.platforms.length}|${kind}`;
    let k = this.cache.get(key);
    if (k === undefined) {
      k = validateWeather(L, kind, this.plan);
      if (this.cache.size > 40) this.cache.clear();
      this.cache.set(key, k);
    }
    return k;
  }
  // env مشترک: بازیکن، نفر دوم، رقبای فیزیکی و بازیکن پیش‌بینی پرش رقبا
  attach() {
    const g = this.g, env = this.on ? this.env : null;
    const set = (pl) => { if (pl && (env || pl.env === this.env)) pl.env = env || CALM; };
    set(g.player);
    if (g.split) set(g.split.player);
    const B = g.bots;
    if (B && B.physics) {
      set(B.planner);
      for (const b of B.bots) if (b.pilot) set(b.pilot.pl);
    }
    // آرش (هم‌تیمی) مدیر رقبای جدا دارد؛ هوا روی او هم اثر می‌گذارد
    const M = g.buddy && g.buddy.mgr;
    if (M && M.physics) {
      set(M.planner);
      for (const b of M.bots) if (b.pilot) set(b.pilot.pl);
    }
  }
  visuals(L, kind) {
    const g = this.g, w = g.world;
    if (!climate(L.theme)) return; // فضا: همان تغییر هوای ۴.۰
    const look = LOOK[kind]; // اگر اثر خاموش شد (k = ۰) هوا فقط ظاهری است
    w.dynForce = { kind: look || (w.night ? null : 'dusk') };
    if (look) {
      // هوای اثرگذار از همان اول دیده می‌شود (پرواز معرفی و شمارش معکوس)
      Object.assign(w.dynForce, { start: 0, dur: 2.5 });
      if (look === 'fog') w.dynForce.fogAdd = Math.max(1.8, FOG_MIN / Math.max(1e-4, w.scene.fog.density) - 1);
      w.startDynamic(L.seed ^ 0x5eed);
      w.dynForce.start = -1e3; // شروع دوبارهٔ go() بی‌درنگ کامل است
    }
    if (kind === 'storm') { this.oldLightning = w.lightning; w.lightning = true; }
    this.wetLook();
  }
  beforeGo() {
    const g = this.g, w = g.world, f = w.dynForce;
    if (!this.on || !f || f.start !== -1e3 || !w.dyn) return;
    const gameWill = g.save.lab('weather') && g.qualityKey !== 'low' && !g.tutorial && g.L.route.length > 40;
    if (!gameWill) { w.stopDynamic(); w.startDynamic(g.L.seed ^ 0x5eed); }
  }
  start() {
    if (!this.on) return;
    this.attach();
    this.ri = 0;
    this.warned = null;
    const g = this.g, w = g.world, f = w.dynForce;
    // هوای اثرگذار اگر جایی (مثلاً با چرخهٔ روز) قطع شد، دوباره
    if (f && f.start === -1e3 && !w.dyn) w.startDynamic(g.L.seed ^ 0x5eed);
  }
  // بار اول هر هوا: توضیح در شمارش معکوس (پیش از اولین تندباد تمام می‌شود)
  firstHint() {
    const g = this.g, d = (g.save.data.cinema = g.save.data.cinema || {});
    const seen = (d.wxSeen = d.wxSeen || {});
    this.hintWait = false;
    if (seen[this.kind]) return;
    seen[this.kind] = 1;
    g.save.save();
    g.ui.hint(HINTS[this.kind].replace('{}', fa(Math.round(weatherBonus(this.kind, this.k) * 100))), 6);
    this.hintUntil = performance.now() + 6000;
  }
  clear() {
    const g = this.g, w = g.world;
    this.on = false;
    this.kind = 'clear';
    this.k = 0;
    this.plan = null;
    this.hintWait = false;
    setEnv(this.env, 'clear');
    this.attach();
    if (w.dynForce) w.dynForce = null;
    if (this.oldLightning !== undefined) { w.lightning = this.oldLightning; this.oldLightning = undefined; }
    this.restoreLook();
    this.chip.hidden = true;
    this.gustEl.classList.remove('on');
    if (this.streaks) this.streaks.visible = false;
    if (this.beacons) this.beacons.visible = false;
  }

  // ---------- هر فریم ----------
  frame(dt, st) {
    if (!this.on) return;
    const g = this.g;
    if (g.course !== (this.look && this.look.course)) this.wetLook(); // مسیر از نو ساخته شد (تغییر رنگ‌ها)
    const play = st === 'play';
    if (this.hintWait && (play || st === 'countdown')) this.firstHint();
    this.wind = play && this.k > 0 ? windAt(this.env, this.kind, this.k, this.plan, g.raceTime) : 0;
    if (!play) this.env.windX = this.env.windZ = 0;
    if (this.plan && this.k > 0) this.updateWind(dt, play);
    if (play) this.feet(dt);
    if (this.kind === 'fog') this.updateBeacons();
  }
  // تندباد: هشدار ۱ ثانیه قبل (پیکان سمت وزش نسبت به دوربین + هوهو)، خط‌های باد به اندازهٔ قدرت باد
  updateWind(dt, play) {
    const g = this.g, W = WX[this.kind], plan = this.plan, ax = plan.axis;
    if (W.gust && play) {
      const soon = gustSoon(plan, g.raceTime);
      if (soon && soon !== this.warned) {
        this.warned = soon;
        const e = g.camera.matrixWorld.elements; // ستون اول = سمت راست دوربین
        const side = Math.sign((ax.x * e[0] + ax.z * e[2]) * soon.s) || 1;
        this.gustEl.classList.toggle('left', side < 0);
        this.gustEl.classList.add('on');
        this.warnT = 2.6;
        // هشدار مهم‌تر از توضیح بار اول است
        if (performance.now() < this.hintUntil) { const h = document.getElementById('hint'); if (h) h.hidden = true; this.hintUntil = 0; }
        if (g.audio.gust) g.audio.gust(-0.6 * side); // از سمتی که باد می‌آید
      }
    }
    this.warnT -= dt;
    if (this.warnT <= 0) this.gustEl.classList.remove('on');
    // تندباد: تا ۰.۷۵ با قدرتش؛ باد ملایم برف: کم‌رنگ و پیوسته
    const s = this.wind, a = play ? (W.gust ? Math.min(1, Math.abs(s) / (W.gust * this.k)) * 0.75 : 0) + (W.drift ? 0.15 : 0) : 0;
    const S = this.streaks || (a > 0.01 ? this.makeStreaks() : null);
    if (!S) return;
    const u = S.material.uniforms;
    u.uA.value += (a - u.uA.value) * Math.min(1, dt * 6);
    S.visible = u.uA.value > 0.01;
    if (!S.visible) { u.uOff.value.set(0, 0, 0); return; }
    const sg = s < 0 ? -1 : 1;
    u.uDir.value.set(ax.x * sg, -0.12, ax.z * sg).normalize();
    u.uOff.value.addScaledVector(u.uDir.value, dt * (9 + 8 * Math.abs(s)));
    u.uCam.value.copy(g.camera.position);
  }
  // شتک باران و پف برف زیر پا
  feet(dt) {
    const g = this.g, pl = g.player, k = this.kind;
    if (k !== 'rain' && k !== 'storm' && k !== 'snow') return;
    this.fxT -= dt;
    if (this.fxT > 0 || !pl.grounded) return;
    const hs = Math.hypot(pl.vel.x, pl.vel.z);
    if (hs < 2.5) return;
    this.fxT = 0.09;
    if (k === 'snow') g.particles.step(pl.pos, [0.95, 0.97, 1]);
    else g.particles.step(pl.pos, [0.7, 0.82, 1]);
  }
  onPlayer(name) {
    if (!this.on || name !== 'onLand') return;
    const g = this.g, p = g.player.pos, k = this.kind;
    if (k === 'rain' || k === 'storm') g.particles.ring(p, [0.45, 0.62, 0.85], 16, 3.2);
    else if (k === 'snow') g.particles.dust(p, 0.9, [0.95, 0.97, 1]);
  }

  // ---------- پاداش ----------
  finishing(ctx) {
    if (!this.on || ctx.lose || ctx.flatReward !== null) return;
    const b = weatherBonus(this.kind, this.k);
    if (b <= 0) return;
    ctx.rewardMul *= 1 + b;
    ctx.lines.push(BONUS_LINE[this.kind].replace('{}', fa(Math.round(b * 100))));
  }

  // ---------- ظاهر ----------
  // زمین خیس: زبری کمتر و بازتاب بیشتر (چاله‌های براق) و کمی تیره‌تر؛ برف: مات و کمی سفیدتر
  wetLook() {
    this.restoreLook();
    const g = this.g, c = g.course, k = this.kind;
    this.look = { course: c, saved: [] };
    const wet = k === 'rain' || k === 'storm', snow = k === 'snow';
    if (!c || !c.mats || (!wet && !snow)) return;
    for (const key of ['top', 'metal', 'crumble']) {
      const m = c.mats[key];
      if (!m) continue;
      this.look.saved.push([m, m.roughness, m.envMapIntensity, m.color.getHex(), m.emissive.getHex(), m.emissiveIntensity]);
      if (wet) {
        m.roughness *= 0.4;
        m.envMapIntensity *= 1.6;
        m.color.multiplyScalar(0.82);
      } else {
        m.roughness = Math.min(1, m.roughness * 1.25);
        m.emissive.set('#c4d4e6');
        m.emissiveIntensity = 0.1;
      }
    }
  }
  restoreLook() {
    const L = this.look;
    if (!L) return;
    for (const [m, r, e, col, em, ei] of L.saved) { m.roughness = r; m.envMapIntensity = e; m.color.setHex(col); m.emissive.setHex(em); m.emissiveIntensity = ei; }
    this.look = null;
  }
  // خط‌های باد: N نوار باریک رو به دوربین در جعبه‌ای دور دوربین، چسبیده به دنیا و روان در جهت باد (یک فراخوان رسم)
  makeStreaks() {
    const g = this.g, q = g.qualityKey, N = q === 'low' ? 18 : q === 'medium' ? 36 : 60;
    const pos = new Float32Array(N * 12), seed = new Float32Array(N * 16), idx = new Uint16Array(N * 6);
    let r = 0x9e3779b9;
    const rnd = () => ((r = (Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
    for (let i = 0; i < N; i++) {
      const s = [rnd(), rnd(), rnd(), rnd()];
      for (let v = 0; v < 4; v++) {
        pos.set([v >> 1, v & 1 ? 1 : -1, 0], (i * 4 + v) * 3);
        seed.set(s, (i * 4 + v) * 4);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aS', new THREE.BufferAttribute(seed, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCam: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uOff: { value: new THREE.Vector3() }, uA: { value: 0 }, uColor: { value: new THREE.Color(0.85, 0.92, 1) } },
      vertexShader: `
        uniform vec3 uCam, uDir, uOff; uniform float uA;
        attribute vec4 aS; varying float vA, vU;
        const vec3 BOX = vec3(26.0, 10.0, 26.0);
        void main() {
          vec3 w = aS.xyz * BOX + uOff * (0.7 + 0.6 * aS.w);
          vec3 q = fract((w - uCam) / BOX + 0.5) - 0.5;
          vec3 c = uCam + q * BOX + vec3(0.0, 1.5, 0.0);
          float len = 0.9 + 1.5 * aS.w;
          vec4 h = viewMatrix * vec4(c, 1.0), t = viewMatrix * vec4(c - uDir * len, 1.0);
          vec2 d = h.xy - t.xy; d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
          vec4 p = mix(h, t, position.x);
          p.xy += vec2(-d.y, d.x) * position.y * 0.035;
          float edge = 1.0 - smoothstep(0.32, 0.5, max(abs(q.x), max(abs(q.y), abs(q.z))));
          vA = uA * edge * smoothstep(4.0, 9.0, -h.z); // نه خط‌های درشت جلوی دوربین
          vU = position.x;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vA, vU;
        void main() { gl_FragColor = vec4(uColor, vA * (1.0 - vU) * smoothstep(0.0, 0.12, vU) * 0.55); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const S = (this.streaks = new THREE.Mesh(geo, mat));
    S.frustumCulled = false;
    S.renderOrder = 5;
    S.visible = false;
    g.scene.add(S);
    return S;
  }
  // مه: سه ستون نور کم‌رنگ روی سکوهای بعدی مسیر (بدون مه تا از دور پیدا باشند)
  makeBeacons() {
    const geo = new THREE.CylinderGeometry(0.5, 0.9, 1, 12, 1, true);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0.3 }, uColor: { value: new THREE.Color(1, 0.86, 0.5) } },
      vertexShader: `varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uA; uniform vec3 uColor; varying float vY; void main() { gl_FragColor = vec4(uColor, uA * pow(1.0 - vY, 1.6)); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const B = (this.beacons = new THREE.InstancedMesh(geo, mat, 3));
    B.frustumCulled = false;
    B.renderOrder = 4;
    this.g.scene.add(B);
    return B;
  }
  updateBeacons() {
    const g = this.g, L = g.L, pl = g.player, T = this.tmp;
    const B = this.beacons || this.makeBeacons();
    B.visible = g.state === 'play' || g.state === 'countdown';
    if (!B.visible) return;
    const cur = pl.lastGround && pl.lastGround.p;
    const i = cur && g.bots ? g.bots.platRoute.get(cur.id) : undefined;
    if (i !== undefined) this.ri = i;
    let n = 0, last = cur ? cur.id : -1;
    for (let k = this.ri; k < L.route.length && n < 3; k++) {
      const b = L.route[k].b;
      if (!b || b.p === last) continue;
      last = b.p;
      anchorWorld(L, b, g.t, T.w);
      T.p.set(T.w.x, T.w.y, T.w.z);
      T.s.set(1, 7 - n * 1.2, 1);
      B.setMatrixAt(n++, T.m.compose(T.p, T.q, T.s));
    }
    B.count = n;
    B.instanceMatrix.needsUpdate = true;
    B.material.uniforms.uA.value = 0.22 + 0.08 * Math.sin(g.t * 3);
  }

  // ---------- HUD ----------
  buildHud() {
    const bars = document.querySelector('#hud .hud-bars') || document.getElementById('hud');
    const c = (this.chip = document.createElement('div'));
    c.className = 'pu-chip cinema-wx-chip';
    c.hidden = true;
    bars.appendChild(c);
    const e = (this.gustEl = document.createElement('div'));
    e.className = 'cinema-gust';
    e.setAttribute('aria-hidden', 'true');
    e.innerHTML = '<b>➜</b><span>تندباد!</span>';
    document.getElementById('hud').appendChild(e);
  }
  showChip() {
    const W = WX[this.kind], c = this.chip;
    c.hidden = this.kind === 'clear';
    if (c.hidden) return;
    const b = Math.round(weatherBonus(this.kind, this.k) * 100);
    c.innerHTML = `<b>${W.icon} ${W.name}</b>${this.k > 0 || this.kind === 'fog' ? `<small>${W.fx}${this.k > 0 && this.k < 1 ? ' · ملایم' : ''}</small>` : ''}${b ? `<em>+${fa(b)}٪ سکه</em>` : ''}`;
  }
  state() {
    const e = this.env;
    return { on: this.on, kind: this.kind, k: this.k, env: { ...e }, wind: this.wind, chip: this.chip.hidden ? '' : this.chip.textContent, gust: this.gustEl.classList.contains('on'), dyn: this.g.world.dyn ? this.g.world.dyn.kind : null, fog: this.g.world.scene.fog.density, streaks: !!(this.streaks && this.streaks.visible), beacons: this.beacons && this.beacons.visible ? this.beacons.count : 0, bonus: weatherBonus(this.kind, this.k) };
  }
}
