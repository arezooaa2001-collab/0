import { THREE, G, clamp, damp, PI, faNum } from './core.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { M, paint } from './materials.js';
import { GEO } from './build.js';
import { terrainAt } from './terrain.js';

// ---------------------------------------------------------------------------------------------
// Player abilities bought in the tool shop: a glider, a grappling hook, double-jump boots, a
// hoverboard, a slow-motion watch, a coin magnet, a treasure radar and binoculars. The ground
// pound (the flip button in the air) is free. The active ones sit in a small bar on the HUD.
// ---------------------------------------------------------------------------------------------
export const ABIL_TOOLS = [
  { id: 'glider', icon: 'i-glider', name: 'بال پرواز (گلایدر)', desc: 'در هوا دکمهٔ بال (Q) را بزن تا بال‌ها باز شوند و آرام سُر بخوری. از بالای برج‌ها، کوه‌ها و بالن بپر! روی جریان هوا بالا می‌روی.', prices: [700] },
  { id: 'grapple', icon: 'i-hook', name: 'قلاب پرتابی', desc: 'دوربین را به لبهٔ یک بام، مخزن یا سکو بگیر و دکمهٔ قلاب (R) را بزن: طناب تو را بالا می‌کشد.', prices: [900] },
  { id: 'djump', icon: 'i-djump', name: 'کفش دوپرش', desc: 'در هوا یک بار دیگر بپر! سطح ۲ پرش سوم هم می‌دهد.', prices: [500, 1400] },
  { id: 'hover', icon: 'i-board', name: 'هاوربرد', desc: 'اسکیت‌برد پرنده (V): دو برابر سریع‌تر، بی‌صدا و با پرش بلندتر روی هر زمینی.', prices: [1200] },
  { id: 'slowmo', icon: 'i-clock', name: 'ساعت کندکنندهٔ زمان', desc: 'دنیا را چند ثانیه آهسته کن (Z) و ملق‌ها و پرش‌های سینمایی بزن.', prices: [1000] },
  { id: 'magnet', icon: 'i-magnet', name: 'آهنربای سکه', desc: 'سکه‌ها و کلاه‌های طلایی از دور به سمتت کشیده می‌شوند.', prices: [450] },
  { id: 'radar', icon: 'i-radar', name: 'رادار گنج', desc: 'نزدیک‌ترین کلاه طلایی یا صندوق گنج منطقه را با فلش و فاصله نشان می‌دهد و نزدیکش بوق می‌زند.', prices: [650] },
  { id: 'binoc', icon: 'i-binoc', name: 'دوربین شکاری', desc: 'با دکمهٔ دوربین (Y) دور را بزرگ ببین: گنج‌ها و جاهای دیدنی را پیدا کن.', prices: [250] },
];
// the buttons of the ability bar, in order
const BAR = [
  { id: 'glider', key: 'Q', emoji: '🪂', fa: 'بال' },
  { id: 'grapple', key: 'R', emoji: '🪝', fa: 'قلاب' },
  { id: 'hover', key: 'V', emoji: '🛹', fa: 'هاوربرد' },
  { id: 'slowmo', key: 'Z', emoji: '⏱️', fa: 'آهسته' },
  { id: 'binoc', key: 'Y', emoji: '🔭', fa: 'دوربین' },
];
const $ = (id) => document.getElementById(id);
const has = (id) => (G.save.tools[id] || 0) > 0;
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);
const stat = (k, n = 1) => { const s = G.save.stats; s[k] = (s[k] || 0) + n; };
const bump = (k, n = 1) => G.game && G.game.prog && G.game.prog.bump(k, n);
const ui = () => G.ui;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Abilities {
  constructor(scene, game) {
    this.game = game; this.scene = scene;
    this.cd = { grapple: 0, slowmo: 0 };
    this.slowT = 0; this.zoom = false; this.radarT = 0; this.beepT = 0;
    // the hoverboard: a glowing deck under the feet
    const bg = this.board = new THREE.Group();
    const deck = new THREE.Mesh(GEO.box, paint(0x1d1d1f, 0.3, 0.4)); deck.scale.set(0.5, 0.06, 1.25); deck.castShadow = true; bg.add(deck);
    for (const z of [-0.62, 0.62]) { const n = new THREE.Mesh(GEO.cyl(16), paint(0x1d1d1f, 0.3, 0.4)); n.scale.set(0.25, 0.06, 0.25); n.position.z = z; bg.add(n); }
    const stripe = new THREE.Mesh(GEO.box, new THREE.MeshStandardMaterial({ color: 0xff2fa0, emissive: 0xff2fa0, emissiveIntensity: 1.6 })); stripe.scale.set(0.12, 0.065, 1.1); bg.add(stripe);
    this.boardGlow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshBasicMaterial({ color: 0x38e1ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.boardGlow.rotation.x = -PI / 2; this.boardGlow.scale.set(0.6, 1.3, 1); this.boardGlow.position.y = -0.08; bg.add(this.boardGlow);
    for (const z of [-0.45, 0.45]) { const j = new THREE.Mesh(GEO.cyl(12), new THREE.MeshBasicMaterial({ color: 0x9ff3ff })); j.scale.set(0.16, 0.03, 0.16); j.position.set(0, -0.045, z); bg.add(j); }
    bg.visible = false; scene.add(bg);
    // the glider: a red delta wing over the head, its bar in the hands
    const wg = this.wing = new THREE.Group();
    const sh = new THREE.Shape(); sh.moveTo(0, 1.25); sh.lineTo(2.3, -0.55); sh.quadraticCurveTo(0, -0.2, -2.3, -0.55); sh.lineTo(0, 1.25);
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(sh, 8), new THREE.MeshStandardMaterial({ color: 0xd8262a, roughness: 0.6, side: THREE.DoubleSide }));
    sail.rotation.x = -PI / 2 + 0.12; sail.castShadow = true; wg.add(sail);
    const stripeW = new THREE.Mesh(new THREE.ShapeGeometry(sh, 8), new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.6, side: THREE.DoubleSide }));
    stripeW.rotation.x = -PI / 2 + 0.12; stripeW.scale.set(0.42, 0.42, 1); stripeW.position.set(0, 0.01, -0.15); wg.add(stripeW);
    const rod = (ax, ay, az, bx, by, bz) => { const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), m = new THREE.Mesh(GEO.cyl(6), M.darkSteel); m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(0.025, a.distanceTo(b), 0.025); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); wg.add(m); };
    rod(0, 0, -1.25, 0, 0, 0.55); rod(-0.35, -0.75, 0.05, 0.35, -0.75, 0.05); rod(0, 0, 0, -0.35, -0.75, 0.05); rod(0, 0, 0, 0.35, -0.75, 0.05);
    wg.visible = false; scene.add(wg);
    // the grappling rope
    this.rope = new THREE.Mesh(GEO.cyl(6), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.8 }));
    this.rope.visible = false; scene.add(this.rope);
    this.hook = new THREE.Mesh(GEO.sph, M.chrome); this.hook.scale.setScalar(0.12); this.hook.visible = false; scene.add(this.hook);
    // the treasure radar on the HUD
    this.radarEl = $('radar'); this.radarAr = $('rdAr'); this.radarD = $('rdD');
  }
  // the bar: buttons for the active abilities owned
  renderBar() {
    const bar = $('abBar'); if (!bar) return;
    bar.textContent = '';
    for (const b of BAR) {
      if (!has(b.id)) continue;
      const el = document.createElement('button'); el.className = 'ab'; el.id = 'ab_' + b.id;
      el.innerHTML = '<i></i><small></small><em></em>';
      el.querySelector('i').textContent = b.emoji; el.querySelector('small').textContent = b.fa; el.querySelector('em').textContent = b.key;
      el.setAttribute('aria-label', b.fa);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Audio.init(); this.use(b.id); });
      bar.appendChild(el);
    }
    bar.classList.toggle('hidden', !bar.children.length);
    this.radarEl && this.radarEl.classList.toggle('hidden', !has('radar'));
  }
  key(code) {
    const b = BAR.find((q) => 'Key' + q.key === code); if (!b) return false;
    if (!has(b.id)) return false;
    this.use(b.id); return true;
  }
  use(id) {
    const p = G.player; if (!p || G.state !== 'play' || G.paused) return;
    if (id === 'glider') return this.toggleGlide(p);
    if (id === 'grapple') return this.fire(p);
    if (id === 'hover') return this.toggleHover(p);
    if (id === 'slowmo') return this.slowmo();
    if (id === 'binoc') { this.zoom = !this.zoom; Audio.play('click'); if (this.zoom) { ach('binoc'); ui().toast('دوربین شکاری: دور را بزرگ می‌بینی. دوباره بزن تا ببندی.', '', null, 2200); } return; }
  }
  // ---------------------------------------------------------------- glider
  toggleGlide(p) {
    if (p.glide) { p.glide = false; Audio.play('click'); return; }
    if (p.grounded || p.drive || p.perch || p.seated || p.seq) { ui().toast('بال فقط در هوا باز می‌شود: از جای بلند بپر و بعد بزن.', '', null, 2400); Audio.play('deny'); return; }
    if (p.carry.n > 0) { ui().toast('با بار در دست نمی‌شود پرواز کرد.', '', null, 2200); Audio.play('deny'); return; }
    p.glide = { t: 0 }; p.action = null; p.jet.on = 0; Audio.play('whoosh');
  }
  // ---------------------------------------------------------------- double jump
  airJump(p) {
    const lv = G.save.tools.djump || 0;
    if (!lv || p.glide || p.grap || p.pound || p.carry.n > 0) return false;
    if ((p.airJ || 0) >= lv || p.airTime < 0.06) return false;
    p.airJ = (p.airJ || 0) + 1;
    p.vel.y = Math.max(p.vel.y, 0) * 0.2 + 8.6 * p.mods().spring; p.grounded = false;
    Audio.play('boing');
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2; FX.add.spawn(p.pos.x, p.pos.y + 0.1, p.pos.z, Math.cos(a) * 4, 0.3, Math.sin(a) * 4, 0.35, 0.35, 0.05, 0.6, 0.9, 1, 0.9, 2, 0); }
    stat('djumps'); bump('djump'); if ((G.save.stats.djumps || 0) >= 1) ach('djump');
    return true;
  }
  // ---------------------------------------------------------------- ground pound (the flip button in the air)
  pound(p) {
    if (p.grounded || p.drive || p.perch || p.glide || p.grap || p.pound || p.airTime < 0.12) return false;
    if (p.pos.y - Math.max(0, p.groundY || 0) < 1.2 && p.vel.y < 0) return false;
    p.pound = { t: 0, y0: p.pos.y }; p.action = null; p.jet.on = 0;
    p.vel.set(0, 3, 0); Audio.play('whoosh');
    return true;
  }
  shockwave(p) {
    const h = clamp((p.pound.y0 - p.pos.y) / 12, 0.3, 1.4);
    Audio.play('boom', 0.6 + h * 0.3); this.game.shake(0.5 + h * 0.6);
    const n = G.quality === 'low' ? 16 : 30;
    for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2, s = 6 + h * 5; FX.smoke.spawn(p.pos.x, p.pos.y + 0.15, p.pos.z, Math.cos(a) * s, 0.6, Math.sin(a) * s, 0.7, 0.4, 1.6, 0.7, 0.66, 0.6, 0.6, 2.4, 0); }
    emit.sparks(p.pos.x, p.pos.y + 0.1, p.pos.z, 14);
    // shakes the animals off and pulls in the coins around
    const K = G.zone;
    for (const A of (K && K.herds) || []) A.scare && A.scare(p.pos.x, p.pos.z, 9 + h * 6);
    if (K && K.coinPull) K.coinPull(p.pos.x, p.pos.z, 4 + h * 3);
    stat('pounds'); bump('pound'); ach('pound');
    p.pound = null;
  }
  // ---------------------------------------------------------------- grappling hook
  fire(p) {
    if (this.cd.grapple > 0) return;
    if (p.drive || p.perch || p.seated || p.seq || p.work) { Audio.play('deny'); return; }
    if (p.carry.n > 0) { ui().toast('با بار در دست نمی‌شود قلاب انداخت.', '', null, 2200); Audio.play('deny'); return; }
    const t = this.aim(p);
    if (!t) { ui().toast('لبهٔ بلندی پیدا نشد. دوربین را به سمت بام، سکو یا مخزنی در ۴۰ متری بگیر.', '', null, 2600); Audio.play('deny'); return; }
    p.grap = { x: t.x, y: t.y, z: t.z, t: 0, shot: 0 }; p.glide = false; p.action = null; p.work = null; p.emote = null;
    this.cd.grapple = 1.2; Audio.play('whoosh'); Audio.play('ratchet');
    stat('grapples'); bump('grapple'); ach('grapple');
  }
  // the best ledge in front of the camera: the top of a collider, 1.5..40 m away and above the feet
  aim(p) {
    const cam = G.camera; cam.getWorldDirection(_v);
    const fx = _v.x, fz = _v.z, fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
    let best = null, bs = Infinity;
    const consider = (x, z, top) => {
      const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.2 || d > 40 || top < p.pos.y + 0.8 || top > p.pos.y + 34) return;
      const cos = (dx * ux + dz * uz) / d; if (cos < 0.86) return;
      const s = (1 - cos) * 60 + d * 0.15 + Math.abs(top - p.pos.y - 6) * 0.05;
      if (s < bs) { bs = s; best = { x, y: top + 1.3, z }; }
    };
    for (const c of G.colliders) {
      if (c.dyn || c.y1 > 60 || c.y1 - c.y0 < 0.4) continue;
      if (c.t === 1) { if (c.r < 0.6) continue; const dx = p.pos.x - c.x, dz = p.pos.z - c.z, d = Math.hypot(dx, dz) || 1, k = Math.max(0, c.r - 0.7) / d; consider(c.x + dx * k, c.z + dz * k, c.y1); continue; }
      if (c.hx < 0.6 || c.hz < 0.6) continue;
      // the point of the top face nearest the player, a little in from the edge
      const dx = p.pos.x - c.x, dz = p.pos.z - c.z;
      let lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      lx = clamp(lx, -c.hx + 0.6, c.hx - 0.6); lz = clamp(lz, -c.hz + 0.6, c.hz - 0.6);
      consider(c.x + lx * c.c + lz * c.s, c.z - lx * c.s + lz * c.c, c.y1);
    }
    // the hills too
    for (let d = 6; d <= 40; d += 2) { const x = p.pos.x + ux * d, z = p.pos.z + uz * d, h = terrainAt(x, z); if (h > p.pos.y + 3) { consider(x - ux * 0.6, z - uz * 0.6, h); break; } }
    return best;
  }
  // ---------------------------------------------------------------- hoverboard
  toggleHover(p) {
    if (p.hover) { p.hover = false; Audio.play('click'); return; }
    if (p.drive || p.perch || p.seated || p.seq) { Audio.play('deny'); return; }
    p.hover = true; Audio.play('tele'); ach('hover');
    for (let i = 0; i < 16; i++) emit.sparks(p.pos.x, p.pos.y + 0.2, p.pos.z, 1);
  }
  // ---------------------------------------------------------------- slow motion
  slowmo() {
    if (this.cd.slowmo > 0) { ui().toast('ساعت دارد دوباره شارژ می‌شود: ' + faNum(Math.ceil(this.cd.slowmo)) + ' ثانیه.', '', null, 1800); Audio.play('deny'); return; }
    this.slowT = 6; this.cd.slowmo = 22;
    Audio.play('tele'); document.body.classList.add('slowmo');
    stat('slowmo'); bump('slowmo'); ach('slowmo');
  }
  get timeScale() { return this.slowT > 0 ? 0.38 : 1; }
  // ---------------------------------------------------------------- physics hook (inside player.update, before moveBody)
  phys(p, dt, dx, dz, mag) {
    if (p.grounded) p.airJ = 0;
    const g = G.grav || 1;
    // glider: a slow sink, speed along the heading, turned by the stick
    if (p.glide) {
      const Gl = p.glide; Gl.t += dt;
      if (p.grounded || p.drive || p.perch || p.carry.n > 0 || (p.jet && p.jet.on > 0.3)) { p.glide = false; if (p.grounded) { Audio.play('land', 0.5); ach('glide'); } }
      else {
        if (mag > 0.1) { const want = Math.atan2(dx, dz); let d = want - p.facing; d = Math.atan2(Math.sin(d), Math.cos(d)); p.facing += clamp(d, -1, 1) * dt * 1.8; }
        const sp = 11.5, sx = Math.sin(p.facing), sz = Math.cos(p.facing);
        if (Gl.vx == null) { Gl.vx = p.vel.x; Gl.vz = p.vel.z; Gl.vy = p.vel.y; }
        Gl.vx = damp(Gl.vx, sx * sp, 1.6, dt); Gl.vz = damp(Gl.vz, sz * sp, 1.6, dt);
        // a gentle sink; an updraft (which lifts p.vel.y) still carries the wing up
        Gl.vy = Math.max(Gl.vy, p.vel.y - 0.001) > Gl.vy + 0.5 ? p.vel.y : Gl.vy;
        Gl.vy = damp(Gl.vy, -2.2, 2.4, dt);
        p.vel.x = Gl.vx; p.vel.z = Gl.vz; p.vel.y = Gl.vy + GRAVITY_COMP * g * dt;
        if (Gl.t > 3 && !Gl.long) { Gl.long = true; ach('glide'); stat('glides'); bump('glide'); }
        if (G.quality !== 'low' && Math.random() < 0.5) { this.wing.getWorldPosition(_w); emit.trail(_w.x - sz * 2.2, _w.y, _w.z + sx * 2.2, 1, 1, 1); emit.trail(_w.x + sz * 2.2, _w.y, _w.z - sx * 2.2, 1, 1, 1); }
      }
    }
    // grappling: pulled to the ledge along the rope
    if (p.grap) {
      const H = p.grap; H.t += dt; H.shot = Math.min(1, H.shot + dt * 5);
      if (H.shot >= 1) {
        const ex = H.x - p.pos.x, ey = H.y - p.pos.y, ez = H.z - p.pos.z, d = Math.hypot(ex, ey, ez);
        if (d < 1.1 || H.t > 3 || p.drive || p.perch) {
          p.grap = null; p.vel.set(ex * 2, 5.5, ez * 2); p.boostT = 0; Audio.play('land', 0.6);
        } else {
          const sp = Math.min(26, 8 + H.t * 40);
          p.vel.set((ex / d) * sp, (ey / d) * sp + GRAVITY_COMP * g * dt, (ez / d) * sp);
          p.facing = Math.atan2(ex, ez); p.grounded = false;
        }
      } else { p.vel.x *= 0.5; p.vel.z *= 0.5; }
    }
    // ground pound: straight down, fast
    if (p.pound) {
      p.pound.t += dt;
      if (p.pound.t > 0.12) { p.vel.x = 0; p.vel.z = 0; p.vel.y = Math.min(p.vel.y, -30); }
    }
    // hoverboard: glides over the bumps, sparks and a hum under the deck
    if (p.hover && p.grounded && Math.hypot(p.vel.x, p.vel.z) > 3 && G.quality !== 'low' && Math.random() < 0.4) FX.add.spawn(p.pos.x + (Math.random() - 0.5) * 0.4, p.pos.y + 0.1, p.pos.z + (Math.random() - 0.5) * 0.4, -p.vel.x * 0.15, 0.4, -p.vel.z * 0.15, 0.4, 0.25, 0.05, 0.3, 0.9, 1, 0.8, 0.5, 0);
  }
  // ---------------------------------------------------------------- per frame (after the player moved)
  update(dt, rdt, p, camYaw) {
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - rdt);
    if (this.slowT > 0) { this.slowT -= rdt; if (this.slowT <= 0) { document.body.classList.remove('slowmo'); Audio.play('whoosh'); } }
    p.magnet = has('magnet');
    if (p.hover && (p.drive || p.perch || p.seated || p.seq || !has('hover'))) p.hover = false;
    if (p.pound && p.grounded) this.shockwave(p);
    if (p.pound && (p.drive || p.perch)) p.pound = null;
    // the board under the feet
    const B = this.board;
    B.visible = !!p.hover && !p.drive && !p.seated && !p.seq;
    if (B.visible) {
      B.position.set(p.pos.x, p.root.position.y - 0.06, p.pos.z); B.rotation.set(0, p.facing + PI / 2 * 0, 0);
      B.rotation.y = p.facing + 0.9; this.boardGlow.material.opacity = 0.35 + Math.random() * 0.2;
    }
    // the wing over the head
    const W = this.wing; W.visible = !!p.glide;
    if (W.visible) {
      p.hum.B.chest.getWorldPosition(_w);
      W.position.set(_w.x, _w.y + 1.05, _w.z); W.rotation.set(0, p.facing, 0);
      W.rotation.z = clamp(-(p.turnRate || 0) * 0.25, -0.4, 0.4); W.rotation.x = -0.12;
    }
    // the rope from the hand to the hook
    const H = p.grap;
    this.rope.visible = this.hook.visible = !!H;
    if (H) {
      p.hum.B.handR.getWorldPosition(_w);
      const tx = _w.x + (H.x - _w.x) * H.shot, ty = _w.y + (H.y - 1.3 - _w.y) * H.shot, tz = _w.z + (H.z - _w.z) * H.shot;
      _v.set(tx - _w.x, ty - _w.y, tz - _w.z); const L = _v.length();
      this.rope.position.set((tx + _w.x) / 2, (ty + _w.y) / 2, (tz + _w.z) / 2); this.rope.scale.set(0.025, Math.max(0.01, L), 0.025);
      if (L > 0.01) this.rope.quaternion.setFromUnitVectors(UP, _v.normalize());
      this.hook.position.set(tx, ty, tz);
    }
    // the radar: an arrow to the nearest treasure in this zone
    if (this.radarEl && has('radar') && (this.radarT += rdt) > 0.1) {
      this.radarT = 0;
      const K = G.zone, t = this.nearestTreasure(p);
      this.radarEl.classList.toggle('off', !t);
      if (t) {
        const a = Math.atan2(t.x - p.pos.x, t.z - p.pos.z), rel = a - (camYaw + PI);
        this.radarAr.style.transform = `rotate(${(-rel * 180) / PI}deg)`;
        this.radarD.textContent = (t.label === 'صندوق گنج' ? '🧰 ' : '⛑️ ') + faNum(Math.round(t.d)) + ' متر';
        this.beepT -= 0.1;
        if (t.d < 30 && this.beepT <= 0) { Audio.play('beep', clamp(1 - t.d / 30, 0.15, 0.6)); this.beepT = 0.2 + (t.d / 30) * 1.4; }
      } else this.radarD.textContent = K && K.gold ? 'همه پیدا شد ✓' : '—';
    }
  }
  nearestTreasure(p) {
    const K = G.zone; if (!K) return null;
    let best = null;
    const see = (x, z, label) => { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (!best || d < best.d) best = { x, z, d, label }; };
    for (const it of (K.gold && K.gold.items) || []) see(it.x, it.z, 'کلاه طلایی');
    if (K.chest && !(G.save.chests || []).includes(G.zoneIndex)) see(K.chest.x, K.chest.z, 'صندوق گنج');
    return best;
  }
  // the camera's field of view for the binoculars
  fov(base) { return this.zoom ? 18 : base; }
  reset(p) {
    if (p) { p.glide = false; p.grap = null; p.pound = null; }
    this.zoom = false; this.slowT = 0; document.body.classList.remove('slowmo');
  }
}
const GRAVITY_COMP = 24;
const UP = new THREE.Vector3(0, 1, 0);
