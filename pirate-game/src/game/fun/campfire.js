// «آتش ساحلی» — at dusk or night on a sandy beach (away from the towns) the 🔥 button lights a campfire. The hero
// and up to three crew mates sit round it: grill a fish 🍢, listen to an old sailor's tale 📜 (each one points to
// a secret: a sky star, a pearl bed, a stable...), sing a shanty together 🎵 or sleep till morning 😴.
import * as THREE from 'three';
import { clamp, damp, rng } from '../../core/util.js';
import { colorGeo, mtx, el, puff } from './util.js';
import { moreOf } from './more-data.js';
import { Character, randomLook } from '../../models/character.js';
import { ITEMS } from '../../world/data.js';
import { SKY_STARS } from './balloon.js';

const FLAME = { additive: true, tile: 0, color: 0xffb03a, colorEnd: 0xff3d00, size: 0.6, grow: 0.35, life: 0.6, alpha: 1 };
const SPARK = { additive: true, tile: 11, color: 0xffd27a, size: 0.16, life: 1.3, alpha: 1, gravity: -0.6, drag: 0.6 };
const SMOKE = { tile: 1, color: 0x8a8a8a, size: 0.8, life: 2.6, grow: 3, alpha: 0.35, drag: 0.4 };
const DECK = [{ seed: 501, name: 'ملوان رامین' }, { seed: 777, name: 'ملوان سارا' }, { seed: 913, name: 'ناخدا پیر' }];
const TALES = [
  'می‌گن یه شب طوفانی، نهنگ سفیدی کشتی ما رو تا ساحل هل داد... از اون شب هر وقت نهنگ می‌بینم بهش سلام می‌کنم!',
  'پدربزرگم می‌گفت اگه شب‌ها به شهاب‌ها آرزو کنی، دریا آرزوت رو تو یه بطری برات پس می‌فرسته!',
  'یه بار یه طوطی دیدم که می‌تونست تا صد بشمره... ولی فقط به فارسی!',
  'گرداب‌ها گاهی بشکه‌های گنج قدیمی رو بالا می‌آرن؛ ولی فقط اگه بادبان‌ها رو کامل باز کنی ازشون فرار می‌کنی!',
  'دلفین‌ها صدای سوت رو از چند کیلومتری می‌شنون؛ ملوون خوب همیشه سوت زدن بلده!',
  'روی جزیره‌ی دایناسورها یه دایناسور هست که فقط بغل می‌خواد. باور نمی‌کنی؟ برو ببین!',
];
const _v = new THREE.Vector3();

export class Campfire {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'camp'; this.mode = 'camp'; this.btns = ['camp'];
    this.on = false; this.fire = new THREE.Vector3(); this.crew = []; this.crackT = 0; this.gen = 0; this.sleeping = false; this.suspended = false; this.cookT = 0; this.hintT = 0; this.storyT = 0;
  }
  get D() { return moreOf(this.fun).camp; }
  init() {
    const g = this.g; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const parts = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; parts.push({ geo: new THREE.DodecahedronGeometry(0.22, 0), color: i % 2 ? 0x8d8a84 : 0x6f6c68, m: mtx(Math.sin(a) * 0.75, 0.1, Math.cos(a) * 0.75, i, i * 2, 0, 1, 0.7, 1) }); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; parts.push({ geo: new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), color: 0x6b4426, m: mtx(Math.sin(a) * 0.18, 0.32, Math.cos(a) * 0.18, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9) }); }
    parts.push({ geo: new THREE.CircleGeometry(0.62, 12), color: 0x2a1c14, m: mtx(0, 0.03, 0, -Math.PI / 2, 0, 0) });
    this.pit = new THREE.Mesh(colorGeo(parts), mat); this.pit.castShadow = true;
    const fm = new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const fm2 = new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flames = [new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 7), fm), new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.8, 7), fm2), new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 6), fm)];
    this.flames[0].position.y = 0.7; this.flames[1].position.y = 0.55; this.flames[2].position.set(0.15, 0.6, -0.1);
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'); const gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), color: 0xff8a2a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2; this.glow.position.y = 0.06;
    this.group = new THREE.Group(); this.group.add(this.pit, ...this.flames, this.glow); this.group.visible = false; g.scene.add(this.group);
    this.bubble = el('div', 'camp-story hidden'); this.fun.layer.appendChild(this.bubble);
  }
  // crew mates round the fire: hired crew first, then the two deckhands / the old captain
  crewList() {
    const out = []; for (const c of this.g.state.crew || []) { if (out.length >= 3) break; out.push({ seed: (c.seed || (typeof c.id === 'number' ? c.id : 99)) + 7, name: c.name || 'ملوان' }); }
    for (const d of DECK) if (out.length < 3) out.push(d); return out;
  }
  wants(mode, id) { if (id !== 'camp') return false; return this.canLight(); }
  canLight() {
    const g = this.g; const p = g.player; if (g.mode !== 'foot' || g.inInterior || this.on || g.locks) return false;
    if (p.state !== 'ground' || !p.onGround || p.busy()) return false;
    const h = g.sky.hour; if (h > 5.5 && h < 18) return false; if (g.weather.rain > 0.5) return false;
    if (g.location?.().port) return false;
    const gy = g.terrain.heightAt(p.pos.x, p.pos.z); if (gy < 0.25 || gy > 5 || Math.abs(p.pos.y - gy) > 0.3) return false;
    return g.world.surfaceAt(p.pos.x, p.pos.z, p.pos.y) === 'sand';
  }

  light() {
    const g = this.g; const p = g.player; if (!this.canLight()) { if (g.mode === 'foot') { g.toast(g.sky.hour > 5.5 && g.sky.hour < 18 ? '🔥 آتش ساحلی مال شبه! غروب که شد بیا.' : '🔥 یه ساحل شنی آروم پیدا کن (دور از شهر).', 'info'); g.audio.play('error'); } return; }
    // fire 1.8 m ahead (or toward the camera if that is wet)
    let fx = Math.sin(p.heading), fz = Math.cos(p.heading); let x = p.pos.x + fx * 1.8, z = p.pos.z + fz * 1.8;
    if (g.terrain.heightAt(x, z) < g.ocean.heightAt(x, z) + 0.05 || g.world.colliders.query(x, z, 0.8).length) { fx = -fx; fz = -fz; x = p.pos.x + fx * 1.8; z = p.pos.z + fz * 1.8; p.heading += Math.PI; }
    const y = g.terrain.heightAt(x, z); this.fire.set(x, y, z); this.group.position.copy(this.fire); this.group.visible = true; this.on = true; this.gen++;
    this.fun.enterMode(this, 'camp'); g.uiRoot.classList.add('camp-on'); p.vel.set(0, 0); p.action = null; p.seq = null; p.char.setTool?.(null);
    const yaw = Math.atan2(x - p.pos.x, z - p.pos.z); p.heading = yaw; p.char.play('sit', true); p.group.rotation.set(0, yaw, 0);
    // crew mates sit round the fire
    const list = this.crewList(); this.crew.forEach((c) => c.char.group.removeFromParent()); this.crew = [];
    list.forEach((c, i) => {
      let ch = this.cache?.get(c.seed); if (!ch) { (this.cache = this.cache || new Map()); ch = new Character(randomLook(c.seed, 'adult'), { name: 'crew' }); this.cache.set(c.seed, ch); }
      const a = yaw + (i - (list.length - 1) / 2) * 1.2; const cx = x + Math.sin(a) * 1.9, cz = z + Math.cos(a) * 1.9; // across the fire
      const cy = Math.max(g.terrain.heightAt(cx, cz), g.ocean.heightAt(cx, cz) - 0.6); ch.group.position.set(cx, cy, cz); ch.group.rotation.set(0, Math.atan2(x - cx, z - cz), 0); ch.play('sit', true); ch.setTool?.(null);
      g.scene.add(ch.group); this.crew.push({ char: ch, name: c.name, t: Math.random() * 5 });
    });
    if (!this.zoomed) { g.cameraCtl.zoom *= 1.2; this.zoomed = true; } g.cameraCtl.snapBehind(yaw + 0.55, 0.26);
    g.audio.play('funIgnite'); g.vibrate(20); const D = this.D; D.fires++; this.fun.ach('campfire1'); g.sys.quests?.onEvent?.('campfire');
    for (let i = 0; i < 8; i++) puff(g.particles, SPARK, x, y + 0.5, z, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2);
    const tt = this.fun.touchy() ? 'چه آتیش گرمی! 🔥 ماهی کباب کن 🍢، قصه بشنو 📜، با خدمه آواز بخون 🎵 یا تا صبح بخواب 😴.' : 'چه آتیش گرمی! 🔥 کلید ۴ کباب، ۵ آواز، ۶ قصه، ۷ خواب. E یا Esc بلند می‌شی.';
    if (!this.fun.tip('campfire', tt, 7)) g.toast('🔥 آتش روشن شد!', 'green');
    this.syncCook();
  }
  // put the fire out (stand up), or just clean up after a load / new game
  out(force = false) {
    const g = this.g; if (!this.on) return; this.on = false; this.gen++; this.suspended = false;
    if (this.zoomed) { g.cameraCtl.zoom /= 1.2; this.zoomed = false; }
    this.group.visible = false; for (const c of this.crew) c.char.group.removeFromParent(); this.crew = []; this.bubble.classList.add('hidden'); g.uiRoot.classList.remove('camp-on');
    if (this.sleeping) { this.sleeping = false; g.locks--; g.ui.dialog?.fade?.(false, 0.25); } // (a load already zeroed the locks; they never go below 0)
    if (force) return;
    for (let i = 0; i < 6; i++) puff(g.particles, SMOKE, this.fire.x + (Math.random() - 0.5) * 0.6, this.fire.y + 0.4, this.fire.z + (Math.random() - 0.5) * 0.6, 0, 1 + Math.random(), 0);
    g.audio.play('funFold', { vol: 0.5 });
    if (g.mode === this.mode) { g.player.doAction?.('idle', 0.01); this.fun.exitMode('foot'); }
  }
  reset() { this.out(true); }
  load() { this.out(true); }
  abort() { if (this.suspended) return; this.out(true); } // a shanty sung by the fire keeps the camp
  onBack() { if (this.g.mode === this.mode && !this.sleeping) { this.out(false); return true; } return false; }
  markers() { return this.on ? [{ x: this.fire.x, z: this.fire.z, icon: '🔥', label: 'آتش ساحلی' }] : []; }

  update(dt, blocked) {
    const g = this.g; const I = g.input;
    // the button in foot mode (and N key); dusk tip on a beach
    if (g.mode === 'foot' && !blocked && I.pressed.has('camp')) this.light();
    if (g.mode === 'foot' && !this.on && !this.fun.S.tips.campHint) { this.hintT -= dt; if (this.hintT <= 0) { this.hintT = 1.5; if (this.canLight()) { this.fun.tip('campHint', this.fun.touchy() ? 'هوا تاریک شده... یه آتیش ساحلی روشن کنیم؟ 🔥 دکمه‌ی «آتش» رو بزن!' : 'هوا تاریک شده... یه آتیش ساحلی روشن کنیم؟ 🔥 کلید N رو بزن!', 6); g.touch.setGlow('camp', true); setTimeout(() => g.touch.setGlow('camp', false), 6000); } } }
    if (!this.on) return;
    const cam = g.camera.position; const near = Math.abs(cam.x - this.fire.x) + Math.abs(cam.z - this.fire.z) < 160;
    if (near) this.animateFire(dt);
    for (const c of this.crew) { c.t += dt; c.char.play(c.talk > 0 ? 'talk' : 'sit'); if (c.talk > 0) c.talk -= dt; c.char.update(dt, 0); }
    if (this.suspended || this.sleeping) return; // the shanty game owns the controls / falling asleep
    if (g.mode !== this.mode) { if (g.mode !== 'cutscene') this.out(true); return; }
    // rain puts it out
    if (g.weather.rain > 0.65) { g.toast('🌧️ بارون آتیش رو خاموش کرد!', 'info'); this.out(false); return; }
    const p = g.player; p.char.play('sit'); p.char.update(dt, 0); p.group.position.copy(p.pos); p.group.rotation.set(0, p.heading, 0);
    if (this.cookT > 0) { const ch = p.char; ch.shR.rotation.x = -1.3; ch.elR.rotation.x = -0.3; ch.shL.rotation.x = -1.2; ch.elL.rotation.x = -0.4; } // fish on a stick over the fire
    this.cookT = Math.max(0, this.cookT - dt); this.storyT = Math.max(0, this.storyT - dt); if (this.storyT <= 0 && !this.bubble.classList.contains('hidden')) this.bubble.classList.add('hidden');
    if (blocked) return;
    if (I.pressed.has('cook')) this.cook();
    if (I.pressed.has('story')) this.story();
    if (I.pressed.has('sing')) this.sing();
    if (I.pressed.has('sleep')) this.sleep();
    if (I.pressed.has('campOff') || I.pressed.has('interact')) this.out(false);
  }
  animateFire(dt) {
    const g = this.g; const t = g.time; const f = this.flames;
    f[0].scale.set(1 + Math.sin(t * 13) * 0.08, 0.85 + Math.sin(t * 9.3) * 0.15 + Math.random() * 0.1, 1 + Math.cos(t * 11) * 0.08); f[0].rotation.y = t * 0.7;
    f[1].scale.set(1, 0.9 + Math.sin(t * 15 + 1) * 0.2, 1); f[2].scale.set(1, 0.8 + Math.sin(t * 7 + 2) * 0.25, 1); f[2].rotation.z = Math.sin(t * 3) * 0.15;
    this.glow.material.opacity = 0.16 + g.sky.night * 0.14 + Math.sin(t * 17) * 0.03;
    if (Math.random() < dt * 8 * g.particles.scale) puff(g.particles, FLAME, this.fire.x + (Math.random() - 0.5) * 0.3, this.fire.y + 0.6, this.fire.z + (Math.random() - 0.5) * 0.3, 0, 1.5 + Math.random(), 0);
    if (Math.random() < dt * 3 * g.particles.scale) puff(g.particles, SPARK, this.fire.x, this.fire.y + 0.9, this.fire.z, (Math.random() - 0.5) * 0.8, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 0.8);
    this.crackT -= dt; if (this.crackT <= 0) { this.crackT = 1.3 + Math.random() * 0.8; g.audio.play('funCampCrackle', { pos: this.fire, vol: 0.8 }); }
  }
  // the cheapest raw fish in the hold
  rawFish() { const inv = this.g.state.inv; let best = null; for (const id in inv) { const it = ITEMS[id]; if (!it || it.kind !== 'fish' || it.museum || !(inv[id] > 0)) continue; if (!best || it.value < ITEMS[best].value) best = id; } return best; }
  syncCook() { this.g.touch.setEnabled('cook', !!this.rawFish()); }
  cook() {
    const g = this.g; if (this.cookT > 0) return; const id = this.rawFish();
    if (!id) { g.toast('🎣 ماهی نداری! اول با قلاب ماهی بگیر.', 'info'); g.audio.play('error'); return; }
    g.removeItem(id, 1); g.addItem('grilledFish', 1); this.cookT = 1.6; const D = this.D; D.cooked++; if (D.cooked >= 5) this.fun.ach('chef');
    g.audio.play('funSizzle', { pos: this.fire }); for (let i = 0; i < 4; i++) puff(this.g.particles, SMOKE, this.fire.x, this.fire.y + 1, this.fire.z, (Math.random() - 0.5) * 0.4, 0.8, (Math.random() - 0.5) * 0.4);
    this.fun.tip('cook', `${ITEMS[id].name} کباب شد! 🍢 ماهی کبابی بیشتر می‌ارزه و خدمه رو سیرتر می‌کنه.`, 5); this.syncCook();
  }
  // a crew mate tells a tale; most tales end with a hint to one of the secrets (set as the map waypoint)
  story() {
    const g = this.g; if (this.storyT > 1) return; const D = this.D; const i = D.stories++; const teller = this.crew[i % Math.max(1, this.crew.length)];
    let text = TALES[i % TALES.length], tip = null;
    const hint = this.hint(i);
    if (hint) { text = hint.text; tip = hint; }
    this.bubble.innerHTML = ''; this.bubble.appendChild(el('b', null, (teller?.name || 'ملوان') + ':')); this.bubble.appendChild(el('span', null, ' ' + text));
    this.bubble.classList.remove('hidden'); this.storyT = 9; if (teller) teller.talk = 3.5; g.audio.play('funStoryHum', { vol: 0.7 });
    if (tip) { g.state.waypoint = { x: tip.x, z: tip.z }; g.toast('🗺️ روی نقشه علامت زدم!', 'gold'); }
  }
  hint(i) {
    const g = this.g; const more = moreOf(this.fun); const F = g.state.found || {};
    const opts = [];
    const stars = SKY_STARS.map((s, k) => ({ s, k })).filter(({ k }) => !more.balloon.stars[k]);
    if (stars.length) { const { s } = stars[i % stars.length]; const isl = g.terrain.nearestIsland(s[0], s[1]).island; opts.push({ x: s[0], z: s[1], text: `یه شب از بالای دکل دیدم یه ستاره‌ی طلایی 🌟 ${isl ? 'نزدیک ' + isl.name : 'وسط دریا'} توی آسمون برق می‌زد... فقط با بالن می‌شه بهش رسید!` }); }
    const beds = this.fun.pearls?.beds || []; const bed = beds.find((b) => !more.pearl.count || !F[b.isl.id]) || beds[i % Math.max(1, beds.length)];
    if (bed) opts.push({ x: bed.x, z: bed.z, text: `غواص‌های قدیم می‌گفتن کف دریای ${bed.isl.name} پر از صدف مرواریده 🦪. شاید مروارید سیاه هم پیدا کنی!` });
    const st = this.fun.horses?.list || []; const S = st.find((q) => !more.horse.courses[q.def.id]);
    if (S) opts.push({ x: S.x, z: S.z, text: `توی ${S.isl.name} یه اسب به اسم «${S.def.name}» هست 🐴 که از هر مانعی می‌پره. برو سوارش شو!` });
    if (!opts.length || i % 3 === 2) return null; return opts[i % opts.length];
  }
  sing() { const sh = this.fun.shanty; if (!sh) return; this.suspended = true; this.bubble.classList.add('hidden'); this.storyT = 0; if (!sh.start('camp')) this.suspended = false; }
  // the shanty finished (or was closed) by the fire: back to the camp controls
  resume() { const g = this.g; this.suspended = false; if (!this.on) return; this.fun.enterMode(this, 'camp'); g.player.char.play('sit', true); }
  async sleep() {
    const g = this.g; if (this.sleeping) return; const gen = this.gen; this.sleeping = true; g.locks++;
    g.audio.play('funLullaby'); this.bubble.classList.add('hidden');
    await g.ui.dialog?.fade?.(true, 1.1);
    if (gen !== this.gen || !this.on) return; // a load / new game happened meanwhile (it released the lock)
    const h = g.sky.hour; if (h >= 12) g.state.world.day = (g.state.world.day || 1) + 1; g.sky.hour = 6.6;
    const s = g.ship; s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.25); if (g.weather.type === 'storm' || g.weather.type === 'rainy') g.weather.set('cloudy');
    const D = this.D; D.sleeps++; this.fun.ach('sleepStars'); g.locks = Math.max(0, g.locks - 1); this.sleeping = false;
    this.out(true); g.player.char.play('idle', true); this.fun.exitMode('foot'); g.save('auto');
    await g.ui.dialog?.fade?.(false, 1.0);
    if (g.mode === 'foot') { g.player.doAction?.('cheer', 1.4); g.ui.hud?.banner?.('☀️ صبح بخیر!', 'خدمه سرحال‌اند و کشتی کمی تعمیر شد'); g.audio.play('funMorning'); }
  }
  save(S) { void S; }
}
void clamp; void damp; void rng;
