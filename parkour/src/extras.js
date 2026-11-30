// سامانه‌های فاز ۱: دید دونده، طناب قلاب، قدرت‌ها، اصلاح‌گرها، حرکت نمایشی و جریان، مدال و ستاره،
// میانبر، رد کردن بخش، آهسته‌شدن سینمایی و مرحلهٔ باس
import * as THREE from 'three';
import { anchorWorld, platTransform } from './level.js';
import { medalFor, medalTimes, MEDAL_NAMES } from './solver.js';
import { MODIFIERS, POWERUPS } from './progression-data.js';
import { Boss } from './boss.js';
import { clamp, damp, fa, formatTime } from './util.js';

const V3 = THREE.Vector3;
export const TRICK_NAMES = { front: 'پشتک', back: 'پشتک وارو', spin: 'چرخش ۳۶۰', side: 'پیچ پهلو' };
const $ = (id) => document.getElementById(id);

export class Extras {
  constructor(game) {
    this.g = game;
    this.scene = game.scene;
    // طناب قلاب
    const rg = new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]);
    this.rope = new THREE.Line(rg, new THREE.LineBasicMaterial({ color: new THREE.Color('#7af2ff').multiplyScalar(2.5) }));
    this.rope.frustumCulled = false;
    this.rope.visible = false;
    this.scene.add(this.rope);
    // دید دونده
    this.visGroup = new THREE.Group();
    this.scene.add(this.visGroup);
    this.hl = [];
    const hlMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a3d').multiplyScalar(2.2), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#ff4d5e').multiplyScalar(3), transparent: true, opacity: 0.9 });
    for (let i = 0; i < 3; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hlMat.clone());
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), edgeMat.clone());
      box.add(edges);
      box.visible = false;
      this.visGroup.add(box);
      this.hl.push(box);
    }
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4d5e').multiplyScalar(2.5), transparent: true, opacity: 0.85, depthWrite: false }), 40);
    this.dots.frustumCulled = false;
    this.dots.count = 0;
    this.visGroup.add(this.dots);
    this.cinema = 0;
    this.cinemaScale = 1;
    this.pendingMods = [];
    this.flash = null;
  }

  // ---------- شروع مرحله ----------
  levelLoaded() {
    const g = this.g, L = g.L;
    this.trickScore = 0;
    this.tricksDone = 0;
    this.fallsSinceCp = 0;
    this.foundShortcut = false;
    this.skipped = false;
    this.revealed = false;
    this.cinema = 0;
    this.overShown = false;
    if (this.boss) { this.boss.dispose(); this.boss = null; }
    if (L.boss && g.save.lab('boss')) this.boss = new Boss(g, L);
    $('skipSec').hidden = true;
    this.applyMods();
  }
  // اصلاح‌گرها (فقط برای همین مسابقه)
  modList() {
    return this.activeMods || [];
  }
  coinMult() {
    let m = 1;
    for (const id of this.modList()) {
      const d = MODIFIERS.find((x) => x.id === id);
      if (d) m *= d.coinMult;
    }
    return m;
  }
  applyMods() {
    const g = this.g, pl = g.player;
    const mods = new Set(g.state === 'menu' ? [] : this.activeMods || []);
    pl.mods.gravity = mods.has('lowGravity') ? 0.62 : 1;
    pl.mods.speed = mods.has('speed') ? 1.3 : 1;
    g.input.mirror = false;
    g.canvas.style.transform = mods.has('mirror') ? 'scaleX(-1)' : '';
    pl.char.root.scale.setScalar(mods.has('giant') ? 1.45 : 1);
    g.camDistMul = mods.has('giant') ? 1.35 : 1;
    if (mods.has('fog')) {
      g.scene.fog.density *= 3.2;
      g.world.shared.uFogDensity.value = g.scene.fog.density;
    }
    if (this.torch) { this.scene.remove(this.torch); this.scene.remove(this.torch.target); this.torch = null; }
    if (mods.has('night')) {
      g.renderer.toneMappingExposure = g.world.exposure * 0.32;
      this.torch = new THREE.SpotLight('#fff3d6', 220, 45, 0.55, 0.45, 1.4);
      this.scene.add(this.torch, this.torch.target);
    }
  }

  // ---------- رویدادهای بازیکن ----------
  extendEvents(ev) {
    const g = this.g, st = (k, n) => g.save.stat(k, n);
    const pop = (html, bad) => {
      const el = $('trickPop');
      el.innerHTML = `<span class="tp${bad ? ' bad' : ''}">${html}</span>`;
    };
    Object.assign(ev, {
      onTrick: (kind) => { this.tricksStarted = (this.tricksStarted || 0) + 1; g.audio.trick && g.audio.trick(kind); },
      onTrickDone: (kind, n) => { pop(`${TRICK_NAMES[kind] || ''}${n > 1 ? ` ×${fa(n)}` : ''}`); st('tricks', 1); this.tricksDone++; },
      onTrickLand: (good, combo, n) => {
        if (good) {
          const pts = 100 * combo * n;
          this.trickScore += pts;
          pop(`فرود عالی! ${combo > 1 ? `زنجیره ×${fa(combo)}` : ''} <small>+${fa(pts)}</small>`);
          g.audio.trickLand && g.audio.trickLand(true, combo);
          st('tricksPerfect', 1);
          g.save.stat('maxCombo', combo, true);
          g.particles.ring(g.player.pos, [1, 0.5, 1], 30, 5);
          g.haptic([0, 20, 30, 20]);
        } else {
          pop('فرود بد!', true);
          g.audio.trickLand && g.audio.trickLand(false, 0);
          g.rig.shake(0.12);
          g.haptic(60);
        }
      },
      onOverdrive: () => {
        g.audio.flowStart && g.audio.flowStart();
        g.ui.toast('⚡ فوق‌سرعت!', 'gold');
        st('overdrives', 1);
        this.cinemaHit(0.6, 0.35);
        g.chat.event('idle', null, 0.15);
      },
      onSwing: () => { g.audio.swing && g.audio.swing(); st('swings', 1); },
      onZip: (on) => { g.audio.zipline && g.audio.zipline(on); if (on) st('ziplines', 1); },
      onZipSpeed: (v) => { g.audio.setZipSpeed && g.audio.setZipSpeed(v); },
      onGrapple: () => { g.audio.grapple && g.audio.grapple(); st('grapples', 1); },
      onGrappleEnd: () => {},
      onHang: () => { g.audio.hang && g.audio.hang(); st('hangs', 1); },
      onVault: () => { g.audio.vault && g.audio.vault(); st('vaults', 1); },
      onRoll: () => { g.audio.roll && g.audio.roll(); st('rolls', 1); pop('غلت!'); g.particles.dust(g.player.pos, 1.2); },
      onHardLand: () => { g.rig.shake(0.25); g.haptic(70); pop('فرود سخت!', true); if (!this.rollHint) { this.rollHint = true; g.ui.hint(g.isTouch ? 'قبل از فرودِ بلند «سُر» را بزن تا غلت بزنی و سرعتت کم نشود.' : 'قبل از فرودِ بلند <kbd>Shift</kbd> بزن تا غلت بزنی و سرعتت کم نشود.', 5); } },
      onDash: () => { g.audio.dash && g.audio.dash(); st('focusUses', 1); g.particles.ring(g.player.pos, [0.5, 0.9, 1], 24, 6); },
      onShield: () => { g.audio.shieldBreak && g.audio.shieldBreak(); g.ui.toast('🛡️ سپر نجاتت داد!', 'good'); g.particles.burst(g.player.pos, [0.4, 0.9, 1], 50, 6); },
    });
    const wr = ev.onWallrun;
    ev.onWallrun = () => { wr && wr(); st('wallruns', 1); };
    const bo = ev.onBounce;
    ev.onBounce = (p) => { bo && bo(p); this.cinemaHit(0.55, 0.4); };
    return ev;
  }
  cinemaHit(scale, dur) {
    if (!this.g.save.lab('cinematic') || this.g.save.s.reduceMotion) return;
    this.cinemaScale = scale;
    this.cinema = dur;
  }
  timeScale() {
    const pl = this.g.player;
    let s = 1;
    if (pl.focusOn) s = Math.min(s, 0.35);
    if (this.cinema > 0) s = Math.min(s, this.cinemaScale);
    return s;
  }

  // ---------- هر فریم ----------
  update(dt, realDt) {
    const g = this.g, pl = g.player, L = g.L;
    if (!L) return;
    this.cinema -= realDt;
    const playing = g.state === 'play';
    // طناب قلاب
    if (pl.grap && !pl.headless) {
      const a = this._ra || (this._ra = new V3());
      pl.char.boneWorld('handR', a);
      const pos = this.rope.geometry.attributes.position;
      pos.setXYZ(0, a.x, a.y, a.z);
      pos.setXYZ(1, pl.grap.g.x, pl.grap.g.y, pl.grap.g.z);
      pos.needsUpdate = true;
      this.rope.visible = true;
    } else this.rope.visible = false;
    if (this.torch) {
      this.torch.position.set(pl.pos.x, pl.pos.y + 3, pl.pos.z);
      this.torch.target.position.set(pl.pos.x + Math.sin(pl.yaw) * 8, pl.pos.y, pl.pos.z + Math.cos(pl.yaw) * 8);
    }
    this.updateVision(playing);
    if (playing) {
      this.updatePowerups(dt);
      this.updateShortcut();
    }
    if (this.boss) this.boss.update(dt);
    // HUD
    if ((this._hud = (this._hud || 0) + realDt) > 0.08) {
      this._hud = 0;
      this.hud();
    }
  }

  updateVision(playing) {
    const g = this.g, pl = g.player, L = g.L;
    const mode = g.save.s.runnerVision || 'classic';
    if (!playing || mode === 'off') { this.hl.forEach((h) => (h.visible = false)); this.dots.count = 0; return; }
    const cur = pl.lastGround && pl.lastGround.p ? pl.lastGround.p.id : L.start.plat;
    let i = g.bots.platRoute.get(cur) ?? 0;
    const targets = [];
    const want = mode === 'full' ? 3 : 1;
    for (let k = i; k < L.route.length && targets.length < want; k++) {
      const r = L.route[k];
      if (r.b && r.b.p !== cur && r.type !== 'run' && !targets.includes(r.b.p)) targets.push(r.b.p);
    }
    const tr = { x: 0, y: 0, z: 0, yaw: 0 };
    const t = g.t;
    const pulse = 0.18 + Math.sin(t * 5) * 0.08;
    this.hl.forEach((h, k) => {
      const id = targets[k];
      if (id === undefined) { h.visible = false; return; }
      const p = L.platforms[id];
      platTransform(p, t, tr);
      h.visible = true;
      const sx = p.shape === 'cyl' ? p.r * 2 : p.sx, sz = p.shape === 'cyl' ? p.r * 2 : p.sz;
      h.scale.set(sx + 0.25, p.sy + 0.15, sz + 0.25);
      h.position.set(tr.x, tr.y, tr.z);
      h.rotation.y = tr.yaw;
      h.material.opacity = pulse * (k === 0 ? 1 : 0.55);
      h.children[0].material.opacity = k === 0 ? 0.95 : 0.45;
    });
    // نقطه‌های مسیر
    if (mode === 'full') {
      const m = this._m || (this._m = new THREE.Matrix4());
      const w = { x: 0, y: 0, z: 0 };
      let n = 0, prev = { x: pl.pos.x, y: pl.pos.y + 0.3, z: pl.pos.z };
      for (let k = i; k < L.route.length && n < 38; k++) {
        const r = L.route[k];
        if (!r.b) continue;
        anchorWorld(L, r.b, t, w);
        const steps = 4;
        for (let s = 1; s <= steps && n < 38; s++) {
          const f = s / steps;
          const arc = r.type !== 'run' ? Math.sin(f * Math.PI) * 1.4 : 0;
          m.makeTranslation(prev.x + (w.x - prev.x) * f, prev.y + (w.y + 0.3 - prev.y) * f + arc, prev.z + (w.z - prev.z) * f);
          this.dots.setMatrixAt(n++, m);
        }
        prev = { x: w.x, y: w.y + 0.3, z: w.z };
        if (n >= 38) break;
      }
      this.dots.count = n;
      this.dots.instanceMatrix.needsUpdate = true;
    } else this.dots.count = 0;
  }

  updatePowerups(dt) {
    const g = this.g, pl = g.player;
    if (!g.save.lab('powerups')) return;
    for (const b of g.course.pw.powerups) {
      if (b.taken) continue;
      const dx = b.x - pl.pos.x, dy = b.y - (pl.pos.y + 1), dz = b.z - pl.pos.z;
      if (dx * dx + dy * dy + dz * dz < 1.5 * 1.5) {
        b.taken = true;
        b.respawn = 12;
        this.applyPowerup(b.type);
        continue;
      }
      // ربات‌ها هم برمی‌دارند
      for (const bot of g.bots.bots) {
        const ex = b.x - bot.pos.x, ez = b.z - bot.pos.z, ey = b.y - (bot.pos.y + 1);
        if (ex * ex + ey * ey + ez * ez < 1.4) { b.taken = true; b.respawn = 12; g.bots.givePowerup ? g.bots.givePowerup(bot, b.type) : (bot.boostT = 3); g.particles.sparkle({ x: b.x, y: b.y, z: b.z }, [1, 0.8, 0.3], 12); break; }
      }
    }
  }
  applyPowerup(type) {
    const g = this.g, pu = g.player.pu;
    const def = POWERUPS.find((p) => p.id === type);
    if (type === 'jetpack') pu.jet = 3;
    else if (type === 'shield') pu.shield = true;
    else if (type === 'coin2') pu.coin2 = 15;
    else if (type === 'magnet') pu.magnet = 15;
    else if (type === 'spring') pu.spring = 5;
    g.audio.powerup && g.audio.powerup(type);
    g.ui.toast(`${def ? def.icon + ' ' + def.name : type}`, 'gold');
    g.particles.burst({ x: g.player.pos.x, y: g.player.pos.y + 1, z: g.player.pos.z }, [1, 0.85, 0.3], 40, 6);
    g.save.stat('powerups', 1);
    g.haptic(25);
  }

  updateShortcut() {
    const g = this.g, pl = g.player;
    const c = pl.groundCol;
    if (pl.grounded && c && c.p && c.p.hidden && !this.foundShortcut) {
      this.foundShortcut = true;
      g.save.data.insight++;
      g.save.stat('shortcutsFound', 1);
      g.ui.toast('🗝️ میانبر مخفی پیدا شد! +۱ بینش', 'gold');
      g.audio.achievement ? g.audio.achievement() : g.audio.checkpoint();
      g.course.revealShortcuts(true);
    }
  }
  revealShortcuts() {
    const g = this.g;
    if (this.revealed || !g.L.shortcuts.length) return false;
    if (g.save.data.insight < 3) return false;
    g.save.data.insight -= 3;
    g.save.save();
    this.revealed = true;
    g.course.revealShortcuts(true);
    return true;
  }

  // افتادن پشت سر هم در یک بخش
  onFall() {
    this.fallsSinceCp++;
    if (this.fallsSinceCp >= 5 && this.nextCheckpoint()) $('skipSec').hidden = false;
  }
  onCheckpoint() {
    this.fallsSinceCp = 0;
    $('skipSec').hidden = true;
  }
  nextCheckpoint() {
    const g = this.g, L = g.L;
    const curOrder = g.checkpoint.order;
    const cps = L.checkpoints.map((id) => L.platforms[id]).filter((p) => p.order > curOrder).sort((a, b) => a.order - b.order);
    return cps[0] || null;
  }
  skipSection() {
    const g = this.g;
    const cp = this.nextCheckpoint();
    if (!cp) return;
    this.skipped = true;
    $('skipSec').hidden = true;
    g.checkpoint = { plat: cp.id, order: cp.order };
    g.course.activateCheckpoint(cp.id);
    this.fallsSinceCp = 0;
    g.respawnPlayer(false, 0.1);
    g.ui.toast('⏭ رفتی به پرچم بعدی');
  }

  hud() {
    const g = this.g, pl = g.player;
    const fb = $('flowBar');
    $('flowFill').style.width = `${Math.round(clamp(pl.overT > 0 ? pl.overT / 4 : pl.flow, 0, 1) * 100)}%`;
    fb.classList.toggle('over', pl.overT > 0);
    fb.hidden = !g.save.lab('flow');
    const eb = $('energyBar');
    eb.hidden = !pl.hasFocus;
    if (pl.hasFocus) $('energyFill').style.width = `${Math.round(pl.energy * 100)}%`;
    const pu = pl.pu;
    const chips = [];
    if (pu.jet > 0) chips.push(`🚀 ${fa(Math.ceil(pu.jet))}`);
    if (pu.shield) chips.push('🛡️');
    if (pu.coin2 > 0) chips.push(`✖️۲ ${fa(Math.ceil(pu.coin2))}`);
    if (pu.magnet > 0) chips.push(`🧲 ${fa(Math.ceil(pu.magnet))}`);
    if (pu.spring > 0) chips.push(`👟 ${fa(Math.ceil(pu.spring))}`);
    for (const id of this.modList()) { const d = MODIFIERS.find((x) => x.id === id); if (d) chips.push(d.icon); }
    const html = chips.map((c) => `<span class="pu-chip">${c}</span>`).join('');
    if (html !== this._puHtml) { $('puList').innerHTML = html; this._puHtml = html; }
    // مدال هدف
    const mt = $('medalTarget');
    if (g.state === 'play' && g.L.devTime) {
      const m = medalTimes(g.L.devTime);
      const tt = g.raceTime;
      const next = tt <= m.diamond ? ['الماس', m.diamond] : tt <= m.gold ? ['طلا', m.gold] : tt <= m.silver ? ['نقره', m.silver] : null;
      mt.textContent = next ? `${next[0]} تا ${formatTime(next[1])}` : '';
    } else mt.textContent = '';
    // هشدار باس
    if (this.boss && this.boss.warn > 0.05 && g.state === 'play') {
      document.getElementById('flash').style.opacity = String(this.boss.warn * (0.5 + 0.5 * Math.sin(g.t * 8)) * 0.3);
      if (!this._alarmT || performance.now() - this._alarmT > 1800) { this._alarmT = performance.now(); g.audio.alarm && g.audio.alarm(); }
    }
  }

  // ---------- پایان مسابقه ----------
  finish(time, picked, totalCoins, falls, record = true) {
    const g = this.g, L = g.L, save = g.save;
    const medal = medalFor(time, L.devTime || 60);
    const m = medalTimes(L.devTime || 60);
    const stars = [time <= m.gold, totalCoins > 0 ? picked >= totalCoins : true, falls === 0 && !this.skipped];
    const key = `${g.mode}:${L.level}`;
    const prev = save.data.medals[key] || { medal: -1, stars: [false, false, false], best: 0 };
    // امتیاز بینش برای هر سطح مدال جدید
    const insightFor = [0, 1, 2, 3, 5];
    let gain = 0;
    for (let k = Math.max(0, prev.medal + 1); k <= medal; k++) gain += insightFor[k];
    const newStars = stars.filter((s, i) => s && !prev.stars[i]).length;
    const rec = { medal: Math.max(prev.medal, medal), stars: prev.stars.map((s, i) => s || stars[i]), best: prev.best ? Math.min(prev.best, time) : time };
    if (!record) return { medal, medalName: MEDAL_NAMES[medal], stars, insight: 0, times: m, trickScore: this.trickScore, newRecord: false, devShown: medal >= 4 };
    save.data.medals[key] = rec;
    save.data.insight += gain;
    if (newStars) save.stat('stars', newStars);
    if (medal >= 3 && prev.medal < 3) save.stat('diamonds', 1);
    if (medal >= 4 && prev.medal < 4) save.stat('devMedals', 1);
    if (falls === 0) save.stat('noFallLevels', 1);
    if (L.boss) save.stat('bossWins', 1);
    if (this.modList().length) save.stat('mutatorRaces', 1);
    save.save();
    return { medal, medalName: MEDAL_NAMES[medal], stars, insight: gain, times: m, trickScore: this.trickScore, newRecord: !prev.best || time < prev.best, devShown: medal >= 4 };
  }
}

export function totalStars(save) {
  let n = 0;
  for (const v of Object.values(save.data.medals)) n += v.stars.filter(Boolean).length;
  return n;
}
