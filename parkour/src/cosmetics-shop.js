// فروشگاه ظاهر با پیش‌نمایش سه‌بعدی چرخان: صحنهٔ استودیو جدا، شخصیت خود بازیکن روی سکو، کشیدن برای چرخاندن
import * as THREE from 'three';
import { Character } from './character.js';
import { Wearer, FxContext } from './cosmetics-fx.js';
import { Drone } from './cosmetics-drone.js';
import { ACHIEVEMENTS, SEASON, SEASON_THEMES } from './progression-data.js';
import { fa, faNum, escapeHtml, damp } from './util.js';

const V3 = THREE.Vector3;
export const RARITY = { 'معمولی': 'r0', 'کمیاب': 'r1', 'حماسی': 'r2', 'افسانه‌ای': 'r3' };
const EMOTE_ICON = { wave: '👋', clap: '👏', laugh: '😂', salute: '🫡', cry: '😭', taunt: '😏', bow: '🙇', heart: '❤️', sit: '☀️', cheer: '🎉', dance1: '🕺', dance2: '🤖', flex: '💪', spin: '🌀' };
const STYLE_ICON = { backpack: '🎒', guitar: '🎸', sword: '🗡️', cape: '🦸', jetpack: '🚀', wings: '🪽', flag: '🚩', quad: '🛸', mini: '🛸', orb: '🔮', bird: '🐦', ufo: '👽', cube: '🧊', lantern: '🏮' };
const TYPE_DESC = {
  emote: 'ژست پیروزی: بعد از رسیدن به خط پایان اجرا می‌شود. تا ۴ شکلک را می‌توانی با هم انتخاب کنی.',
  trail: 'وقتی تند می‌دوی یا در هوایی، نوار نورانی پشت پاهایت می‌ماند و آرام محو می‌شود.',
  aura: 'هاله‌ای که همیشه دورت می‌درخشد.',
  landFx: 'افکت لحظهٔ فرود؛ هرچه محکم‌تر فرود بیایی بزرگ‌تر است.',
  jumpFx: 'افکت لحظهٔ پرش؛ پرش دوبل پررنگ‌تر است.',
  backItem: 'روی پشتت می‌نشیند و جای کولهٔ ساده را می‌گیرد.',
  drone: 'پهپاد همراه دنبالت پرواز می‌کند، سکه‌های خیلی نزدیک به خودش را برایت جمع می‌کند و در عکس‌ها و بازپخش هم دیده می‌شود.',
};
const STYLE_DESC = { wings: ' در هوا باز می‌شود و بال می‌زند.', flag: ' پرچم با سرعتت موج برمی‌دارد.' };

// از کجا به دست می‌آید (برای آیتم‌هایی که خریدنی نیستند)
function sourceText(it) {
  const ach = ACHIEVEMENTS.find((a) => a.reward && a.reward.cosmetic === it.id);
  if (ach) return `🏆 دستاورد «${ach.name}»: ${ach.desc}`;
  const tier = SEASON.tiers.find((t) => t.reward && t.reward.cosmetic === it.id);
  if (tier) return `🎫 جایزهٔ طبقهٔ ${fa(tier.tier)} مسیر فصل`;
  const ev = SEASON_THEMES.find((t) => (t.exclusiveCosmetics || []).includes(it.id));
  if (ev) return `🎉 فقط در رویداد «${ev.name}»`;
  return { boss: '👹 با شکست دادن غول‌ها', story: '📖 با پیش رفتن در داستان', season: '🎫 جایزهٔ مسیر فصل', event: '🎉 رویداد ویژه', achievement: '🏆 از دستاوردها', buddy: '🤝 جایزهٔ دوستی با آرش', default: '✔ از اول داری' }[it.source] || '🔒 قفل';
}
export function itemIcon(it) {
  if (it.type === 'emote') return EMOTE_ICON[it.anim] || '💃';
  return STYLE_ICON[it.style] || { trail: '✨', aura: '🔆', landFx: '💥', jumpFx: '⚡' }[it.type] || '🎁';
}
function itemColors(it) {
  if (it.colors) return it.colors;
  if (it.color1) return [it.color1, it.color2 || it.color1];
  const c = it.color || it.light || '#b9b4d6';
  return [c, it.light || c];
}

const CSS = `
body.cosmetics-on #tags { visibility: hidden; }
#looks.panel-screen { background: none; isolation: isolate; } /* پنجرهٔ تأیید خرید بالای پنل بماند */
#looks .cosmetics-stage { position: absolute; inset: 0; touch-action: none; cursor: grab; }
#looks .cosmetics-stage:active { cursor: grabbing; }
#looks .panel { position: relative; z-index: 1; }
#looks .shop-body { flex: 1; }
#looks .tab { padding: 8px 11px; }
.cosmetics-hint { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); pointer-events: none; font-size: 12.5px; color: var(--ink-2); background: var(--glass); border: 1px solid var(--line); padding: 5px 12px; border-radius: 999px; white-space: nowrap; transition: opacity 0.6s; }
.cosmetics-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 10px; }
.cosmetics-card { position: relative; display: grid; justify-items: center; gap: 4px; padding: 12px 8px 10px; border-radius: 14px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.035); text-align: center; min-height: 112px; font-size: 13.5px; }
.cosmetics-card b { font-size: 13.5px; line-height: 1.5; }
.cosmetics-card.sel { border-color: var(--sky); box-shadow: inset 0 0 0 1px var(--sky), 0 6px 22px rgba(61, 225, 255, 0.18); }
.cosmetics-card.on::after { content: '✔'; position: absolute; top: 6px; left: 8px; color: var(--ok); font-weight: 900; }
.cosmetics-card.locked .cosmetics-ic { filter: grayscale(0.7) brightness(0.7); }
.cosmetics-ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; font-size: 24px; background: linear-gradient(135deg, var(--c1), var(--c2)); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.25), 0 0 16px color-mix(in srgb, var(--c1) 45%, transparent); }
.cosmetics-st { font-size: 12px; color: var(--ink-2); display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.cosmetics-rar { font-size: 11px; font-weight: 800; }
.cosmetics-rar.r0 { color: #b9c2d6; } .cosmetics-rar.r1 { color: var(--sky); } .cosmetics-rar.r2 { color: #c3a2ff; } .cosmetics-rar.r3 { color: var(--gold); }
.cosmetics-bar { display: flex; align-items: center; gap: 12px; padding: 12px 16px max(12px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: rgba(10, 9, 26, 0.5); }
.cosmetics-info { flex: 1; min-width: 0; }
.cosmetics-info h3 { margin: 0; font-size: 15.5px; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.cosmetics-info p { margin: 3px 0 0; font-size: 12.5px; line-height: 1.7; color: var(--ink-2); }
.cosmetics-acts { display: flex; gap: 8px; flex: none; }
.cosmetics-acts .btn { min-width: 96px; }
.cosmetics-note { grid-column: 1 / -1; }
@media (orientation: landscape) {
  #looks.panel-screen { justify-content: flex-start; align-items: stretch; }
  .cosmetics-hint { left: 25%; }
  #looks .panel { width: min(470px, 50vw); max-height: none; }
}
@media (orientation: portrait) {
  #looks.panel-screen { align-items: flex-end; padding-left: 0; padding-right: 0; padding-bottom: 0; }
  #looks .panel { width: 100%; height: 60%; max-height: 60%; border-radius: 22px 22px 0 0; }
  .cosmetics-hint { bottom: calc(60% + 12px); }
  .cosmetics-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .cosmetics-card { min-height: 100px; padding: 10px 6px 8px; }
}
@media (orientation: landscape) and (max-height: 500px) {
  #looks .panel-head { padding: 8px 14px; }
  #looks .tabs { padding: 6px 10px; }
  #looks .shop-body { padding: 10px; }
  .cosmetics-bar { padding: 8px 12px; }
  .cosmetics-info p { display: none; }
  .cosmetics-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .cosmetics-card { min-height: 92px; padding: 8px 6px; gap: 2px; }
  .cosmetics-ic { width: 38px; height: 38px; font-size: 20px; }
}`;

// ---------- استودیو ----------
class Studio {
  constructor(game, looks) {
    this.game = game;
    this.looks = looks;
    this.active = false;
    this.rotY = 0.5;
    this.spin = 0;
    this.idleT = 0;
    this.t = 0;
    this.timeScale = 1;
    this.fwd = new V3();
    this.anchor = new V3();
    this.S = { speed: 0, maxSpeed: 7.4, grounded: true, vy: 0, slide: false, wall: 0, mantle: -1, knock: false, cele: false, bank: 0, lean: 0, hang: false, swing: null, zip: false, grapple: false, vault: -1, roll: -1, jet: false };
    this.ov = { vx: 0, vy: 0, vz: 0, speed: 0, air: 0, trail: 0, scroll: null };
    this.mode = 'idle';
  }
  ensure() {
    const qk = this.game.qualityKey;
    if (this.scene && this.qk === qk) return;
    if (this.ctx) this.ctx.dispose();
    this.qk = qk;
    if (!this.scene) this.buildScene();
    this.ctx = new FxContext(this.scene, qk);
  }
  buildScene() {
    const s = (this.scene = new THREE.Scene());
    const bg = document.createElement('canvas');
    bg.width = 4; bg.height = 256;
    const g = bg.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#120e2c'); gr.addColorStop(0.55, '#2a1a55'); gr.addColorStop(1, '#090814');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const bt = new THREE.CanvasTexture(bg);
    bt.colorSpace = THREE.SRGBColorSpace;
    s.background = bt;
    this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    s.add(new THREE.HemisphereLight(0xc9d6ff, 0x2a1d3a, 1.1));
    const key = new THREE.DirectionalLight(0xfff0dd, 2.6);
    key.position.set(2.5, 4, 3.5);
    const rim = new THREE.DirectionalLight(0x6fd8ff, 2.2);
    rim.position.set(-3, 2.5, -3);
    const fill = new THREE.DirectionalLight(0xff7ab8, 0.7);
    fill.position.set(-3, 1, 2);
    s.add(key, rim, fill);
    // سکو با لبهٔ نورانی
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.3, 48), new THREE.MeshStandardMaterial({ color: 0x1c1834, roughness: 0.32, metalness: 0.45 }));
    ped.position.y = -0.15;
    const rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a3d').multiplyScalar(2.2) });
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.955, 0.016, 8, 72), rimMat);
    rimTop.rotation.x = Math.PI / 2;
    const rimLow = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.012, 8, 72), new THREE.MeshBasicMaterial({ color: new THREE.Color('#3de1ff').multiplyScalar(2) }));
    rimLow.rotation.x = Math.PI / 2;
    rimLow.position.y = -0.3;
    const soft = (inner, outer) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, inner); r.addColorStop(1, outer);
      x.fillStyle = r; x.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
    shadow.position.y = 0.005;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft('rgba(110,80,255,0.4)', 'rgba(20,14,50,0)'), transparent: true, depthWrite: false }));
    floor.position.y = -0.3;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft('rgba(150,110,255,0.55)', 'rgba(60,30,140,0)'), transparent: true, depthWrite: false }));
    glow.scale.set(5, 5, 1);
    glow.position.set(0, 1.2, -2.2);
    this.turn = new THREE.Group();
    s.add(ped, rimTop, rimLow, shadow, floor, glow, this.turn);
  }
  // set: { trail, aura, landFx, jumpFx, back }، drone: آیتم یا null، mode: idle | run | hop | glide | emote
  preview(set, drone, mode, emote) {
    if (!this.active) return;
    if (this.wearer) this.wearer.dispose();
    this.wearer = new Wearer(this.ctx, this.char, set, { shadow: false });
    if (drone) {
      if (!this.drone) {
        this.drone = new Drone(this.scene, drone, this.qk);
        this.drone.offset.set(-0.7, 1.75, -0.35);
      } else if (this.drone.item !== drone) this.drone.setSkin(drone);
    } else if (this.drone) { this.drone.dispose(); this.drone = null; }
    this.mode = mode;
    this.modeT = 0;
    this.emote = emote || null;
    if (emote) this.char.emote(emote.anim, emote.duration || 2);
    else if (this.char.emoteT >= 0) this.char.emoteT = -1;
    this.char.root.position.y = 0;
  }
  open() {
    if (this.active) return;
    const g = this.game;
    this.ensure();
    this.active = true;
    this.char = new Character(g.outfitLook(), {});
    this.char.root.rotation.y = 0;
    this.turn.add(this.char.root);
    this.prevOverlay = g.overlay;
    g.overlay = this;
    this.ownRender = Object.prototype.hasOwnProperty.call(g, 'render');
    this.prevRender = g.render;
    g.render = (dt) => this.render(dt);
    document.body.classList.add('cosmetics-on');
  }
  close() {
    if (!this.active) return;
    const g = this.game;
    this.active = false;
    if (this.ownRender) g.render = this.prevRender;
    else delete g.render;
    if (g.overlay === this) g.overlay = this.prevOverlay || null;
    if (this.wearer) { this.wearer.dispose(); this.wearer = null; }
    if (this.drone) { this.drone.dispose(); this.drone = null; }
    this.turn.remove(this.char.root);
    this.char.dispose();
    this.char = null;
    document.body.classList.remove('cosmetics-on');
  }
  // ظاهر بازیکن عوض شد (سازندهٔ شخصیت): شخصیت پیش‌نمایش از نو با g.outfitLook()؛ old برای پاک کردن هندسه برمی‌گردد
  rebuild() {
    if (!this.active) return null;
    const old = this.char;
    this.turn.remove(old.root);
    old.dispose();
    this.char = new Character(this.game.outfitLook(), {});
    this.turn.add(this.char.root);
    return old.look;
  }
  drag(dx) {
    this.rotY += dx * 0.011;
    this.spin = dx * 0.011 * 60;
    this.idleT = 0;
  }
  frame(dt) {
    const g = this.game;
    if (g.ui.screen !== 'looks') { this.close(); return false; }
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.modeT += dt;
    // چرخش آرام خودکار، با اینرسی بعد از کشیدن
    this.idleT += dt;
    this.spin = damp(this.spin, this.idleT > 1.5 ? 0.45 : 0, this.idleT > 1.5 ? 1.2 : 4, dt);
    this.rotY += this.spin * dt;
    this.turn.rotation.y = this.rotY;
    const S = this.S, ov = this.ov, ch = this.char;
    S.speed = 0; S.grounded = true; S.vy = 0;
    ov.air = 0; ov.trail = 0; ov.speed = 0; ov.vx = ov.vz = ov.vy = 0; ov.scroll = null;
    let y = 0;
    if (this.mode === 'run') {
      // دویدن درجا روی سکو؛ دنباله و شنل مثل دویدن واقعی رفتار می‌کنند
      const sp = 6.8;
      this.fwd.set(Math.sin(this.rotY), 0, Math.cos(this.rotY)).multiplyScalar(sp);
      S.speed = sp;
      ov.speed = sp; ov.trail = 1; ov.vx = this.fwd.x; ov.vz = this.fwd.z; ov.scroll = this.fwd;
    } else if (this.mode === 'hop' || this.mode === 'glide') {
      // پرش‌های کوتاه پشت سر هم برای افکت پرش، فرود و بال
      const air = this.mode === 'glide' ? 1.3 : 0.75, cyc = air + 1.1, p = this.modeT % cyc;
      if (p > 0.6 && p < 0.6 + air) {
        const f = (p - 0.6) / air;
        y = Math.sin(f * Math.PI) * (this.mode === 'glide' ? 0.75 : 0.55);
        S.grounded = false;
        S.vy = Math.cos(f * Math.PI) * 4;
        ov.air = 1; ov.vy = S.vy; ov.trail = 0.6;
        this.wasAir = true;
      } else if (this.wasAir) {
        this.wasAir = false;
        ch.triggerLand(0.7);
      }
    }
    ch.root.position.y = y;
    ch.update(dt, S);
    this.cam.updateMatrixWorld();
    this.wearer.update(dt, this.cam.position, ov);
    if (this.emote && ch.emoteT < 0 && this.modeT > 0.6) { ch.emote(this.emote.anim, this.emote.duration || 2); this.modeT = 0; }
    if (this.drone) this.drone.update(dt, this.anchor.set(0, y, 0), this.rotY, 0, true);
    this.ctx.update(dt);
    return true;
  }
  // صحنه را در ناحیهٔ آزاد کنار/بالای پنل قاب می‌گیرد (پس‌زمینه کل صفحه را می‌پوشاند)
  render(dt) {
    const g = this.game, r = g.renderer, cam = this.cam;
    const W = innerWidth, H = innerHeight;
    const pb = this.panel.getBoundingClientRect();
    const cands = [[0, 0, pb.left, H], [pb.right, 0, W - pb.right, H], [0, 0, W, pb.top], [0, pb.bottom, W, H - pb.bottom]];
    let best = cands[0];
    for (const c of cands) if (c[2] * c[3] > best[2] * best[3]) best = c;
    let [x0, y0, pw, ph] = best;
    if (pw < 40 || ph < 40) { x0 = 0; y0 = 0; pw = W; ph = H; }
    const tanH = Math.tan((cam.fov * Math.PI) / 360);
    const hs = 2.75, ws = 2.1, yc = 1.0;
    const d = Math.max((hs * H) / (0.86 * ph * 2 * tanH), (ws * H) / (0.92 * pw * 2 * tanH));
    const el = 0.12;
    cam.position.set(0, yc + Math.sin(el) * d, Math.cos(el) * d);
    cam.lookAt(0, yc, 0);
    cam.aspect = W / H;
    cam.setViewOffset(W, H, W / 2 - (x0 + pw / 2), H / 2 - (y0 + ph / 2), W, H);
    const exp = r.toneMappingExposure;
    r.toneMappingExposure = 1.05;
    const comp = g.composer, rp = comp && comp.passes[0];
    if (comp && g.grade && rp && rp.scene) {
      const sc = rp.scene, cm = rp.camera, u = g.grade.uniforms;
      const bl = g.bloom ? [g.bloom.strength, g.bloom.radius, g.bloom.threshold] : null;
      rp.scene = this.scene; rp.camera = cam;
      if (g.bloom) { g.bloom.strength = 0.75; g.bloom.radius = 0.5; g.bloom.threshold = 0.82; }
      for (const [k, v] of [['uSpeed', 0], ['uAberr', 0.1], ['uFlash', 0], ['uRays', 0], ['uVig', 0.32], ['uSat', 1.06], ['uContrast', 1.04]]) if (u[k]) u[k].value = v;
      comp.render(dt);
      rp.scene = sc; rp.camera = cm;
      if (bl) [g.bloom.strength, g.bloom.radius, g.bloom.threshold] = bl;
    } else r.render(this.scene, cam);
    r.toneMappingExposure = exp;
  }
}

// ---------- صفحهٔ فروشگاه ----------
export function installShop(game, looks) {
  const { ui, save } = game;
  const h = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const studio = new Studio(game, looks);
  const body = ui.addScreen('looks', '🎨 ظاهر', { wide: true, coins: true, tabs: true, onClose: () => close() });
  const screen = document.getElementById('looks'), panel = screen.querySelector('.panel'), tabsEl = document.getElementById('looksTabs');
  studio.panel = panel;
  const stage = h('div', 'cosmetics-stage');
  const hint = h('div', 'cosmetics-hint', '👆 بکش تا بچرخد');
  stage.appendChild(hint);
  screen.insertBefore(stage, panel);
  const bar = h('div', 'cosmetics-bar');
  panel.appendChild(bar);
  let tab = looks.types[0].key, sel = null, hover = null;

  // کشیدن برای چرخاندن
  let dragX = null;
  stage.addEventListener('pointerdown', (e) => { dragX = e.clientX; stage.setPointerCapture(e.pointerId); hint.style.opacity = '0'; });
  stage.addEventListener('pointermove', (e) => { if (dragX === null) return; studio.drag(e.clientX - dragX); dragX = e.clientX; });
  const end = () => { dragX = null; };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  // زبانه‌های افزوده (مثلاً ساخت شخصیت در powers-ui.js): { key, icon, label, render(body, bar) } اول ردیف می‌آیند
  const extra = [];
  const isExtra = (k) => extra.some((x) => x.key === k);
  const buildTabs = () => { tabsEl.innerHTML = [...extra, ...looks.types].map((t) => `<button class="tab" data-tab="${t.key}">${t.icon} ${t.label}</button>`).join(''); };
  buildTabs();
  // چرخ موس زبانه‌ها را افقی جابه‌جا می‌کند (دسکتاپ)
  tabsEl.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tabsEl.scrollLeft -= e.deltaY; e.preventDefault(); } }, { passive: false });
  tabsEl.onclick = (e) => {
    const b = e.target.closest('.tab');
    if (!b || b.dataset.tab === tab) return;
    ui.click();
    tab = b.dataset.tab;
    sel = isExtra(tab) ? null : looks.firstOf(tab);
    hover = null;
    render();
  };

  // پیش‌نمایش: مجموعهٔ پوشیده + آیتم انتخابی/زیر موس به‌جای هم‌نوعش
  function showPreview() {
    const it = looks.byId[hover || sel];
    const set = looks.wearSet();
    let drone = looks.equipped('drone'), emote = null, mode = 'idle';
    if (it) {
      const t = looks.typeOf(it);
      if (t.key === 'emote') emote = it;
      else if (t.key === 'drone') drone = it;
      else set[t.slot] = it;
      mode = { trail: 'run', landFx: 'hop', jumpFx: 'hop', emote: 'emote' }[t.key] || (it.style === 'cape' || it.style === 'flag' ? 'run' : it.style === 'wings' || it.style === 'jetpack' ? 'glide' : 'idle');
    }
    if (!save.lab('drone') && (!it || it.type !== 'drone')) drone = null;
    studio.preview(set, drone, mode, emote);
  }

  function card(it) {
    const own = looks.owned(it), on = looks.isOn(it), shop = it.source === 'shop' || it.source === 'default';
    const [c1, c2] = itemColors(it);
    const b = h('button', `cosmetics-card${it.id === sel ? ' sel' : ''}${on ? ' on' : ''}${!own && !shop ? ' locked' : ''}`);
    b.type = 'button';
    b.dataset.id = it.id;
    b.innerHTML = `<span class="cosmetics-ic" style="--c1:${c1};--c2:${c2}">${itemIcon(it)}</span><b>${escapeHtml(it.name)}</b><small class="cosmetics-rar ${RARITY[it.rarity] || 'r0'}">${it.rarity}</small><span class="cosmetics-st">${own ? (on ? 'پوشیده' : 'مال توست') : shop ? `<i class="coin-ic"></i>${faNum(it.price)}` : '🔒 جایزه'}</span>`;
    b.onclick = () => { ui.click(); sel = it.id; hover = null; render(); };
    b.onpointerenter = (e) => { if (e.pointerType === 'mouse' && hover !== it.id) { hover = it.id; showPreview(); } };
    b.onpointerleave = (e) => { if (e.pointerType === 'mouse' && hover === it.id) { hover = null; showPreview(); } };
    return b;
  }

  function renderBar() {
    const it = looks.byId[sel];
    bar.innerHTML = '';
    if (!it) return;
    const t = looks.typeOf(it), own = looks.owned(it), on = looks.isOn(it);
    const info = h('div', 'cosmetics-info');
    const desc = it.desc || TYPE_DESC[t.key] + (STYLE_DESC[it.style] || '');
    info.innerHTML = `<h3>${itemIcon(it)} ${escapeHtml(it.name)} <small class="cosmetics-rar ${RARITY[it.rarity] || 'r0'}">${it.rarity}</small></h3><p>${own || it.source === 'shop' ? escapeHtml(desc) : escapeHtml(sourceText(it))}</p>`;
    const acts = h('div', 'cosmetics-acts');
    const btn = h('button', 'btn');
    btn.id = 'looksAct';
    if (own) {
      btn.className = on ? 'btn' : 'btn primary';
      btn.textContent = on ? (t.multi ? 'برداشتن' : 'درآوردن') : t.multi ? 'افزودن' : 'بپوش';
      btn.onclick = () => { ui.click(); looks.toggle(it); render(); };
    } else if (it.source === 'shop') {
      btn.className = 'btn primary';
      btn.innerHTML = `خرید <span class="price"><i class="coin-ic"></i>${faNum(it.price)}</span>`;
      btn.onclick = async () => {
        if (!(await ui.purchase(it.name, it.price))) return;
        looks.grant(it);
        looks.toggle(it, true);
        ui.refreshCoins();
        render();
      };
    } else {
      btn.textContent = '🔒 قفل';
      btn.disabled = true;
    }
    acts.appendChild(btn);
    bar.append(info, acts);
  }

  function render() {
    tabsEl.querySelectorAll('.tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
      if (b.dataset.tab === tab) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    ui.refreshCoins();
    const ext = extra.find((x) => x.key === tab);
    if (ext) { body.innerHTML = ''; bar.innerHTML = ''; ext.render(body, bar); showPreview(); return; }
    const t = looks.types.find((x) => x.key === tab);
    body.innerHTML = '';
    const grid = h('div', 'cosmetics-grid');
    if (t.key === 'drone') {
      const note = h('div', 'cosmetics-note');
      note.appendChild(ui.switchRow('پهپاد همراه روشن باشد', save.lab('drone'), (v) => { save.s.lab.drone = v; save.save(); looks.refresh(); showPreview(); }));
      grid.appendChild(note);
    } else if (t.key === 'emote') grid.appendChild(h('p', 'note cosmetics-note', `شکلک‌های انتخابی (${fa(looks.equip.emote.length)} از ${fa(t.multi)}) بعد از رسیدن به خط پایان اجرا می‌شوند.`));
    for (const it of looks.list(t.key)) grid.appendChild(card(it));
    body.appendChild(grid);
    renderBar();
    showPreview();
  }

  function open() {
    if (game.state !== 'menu') return;
    ui.show('looks');
    studio.open();
    sel = isExtra(tab) ? null : looks.firstOf(tab);
    hint.style.opacity = '1';
    render();
  }
  function close() {
    studio.close();
    ui.back();
  }
  ui.menuButton('btnLooks', '🎨 ظاهر', open);
  // زبانهٔ تازه؛ refresh = پیش‌نمایش با ظاهر تازه از نو ساخته شود
  const addTab = (def) => { extra.push(def); buildTabs(); };
  const refresh = () => { const old = studio.rebuild(); if (old) showPreview(); return old; };
  return { open, close, studio, addTab, refresh, get tab() { return tab; } };
}
