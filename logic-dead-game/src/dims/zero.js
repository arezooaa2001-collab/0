// Zero-logic world: upside-down houses, doors that lead elsewhere, bounce pads, rain falling upward, logic shards
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Dimension } from './base.js';
import { makeTerrain, block, sign, portal, scatter, anim } from './common.js';
import { stdMat, canvasTex } from '../world/textures.js';
import { mulberry, vnoise2, rand, pick, TAU, fa, smooth } from '../core/util.js';

const SIGNS = [['۲ + ۲ = سه‌شنبه'], ['این تابلو وجود ندارد'], ['آب خشک است', 'لطفاً خیس نشوید'], ['بالا ⬇️', 'پایین ⬆️'], ['ورود ممنوع', '(لطفاً وارد شوید)'], ['سرعت مجاز: بنفش'], ['امروز دیروزِ فرداست'], ['این طرف = اون طرف'], ['۱ کیلو پر = ۳ کیلو آهن'], ['ساعت: سیب']];
export class ZeroWorld extends Dimension {
  constructor() {
    super('zero', 'دنیای صفر منطق'); this.gravity = 16; this.music = 'phonk'; this.crowdType = 'zero'; this.crowdMul = 0.55; this.allowCars = true; this.skyMode = 'zero';
    this.skyOpt = { top: 0x7c4dff, bot: 0x18ffff, fog: 0xff80ab, sunColor: 0xfff176, hemiTop: 0xffffff, hemiBot: 0xff4081, stars: 0.6, rainbow: 1, clouds: true, cloudColor: 0xff80ab, fogNear: 180, fogFar: 1100, sunI: 2.2, hemiI: 1.0 };
    this.spawn.set(0, this.heightAt(0, -4) + 0.5, -4); this.doors = []; this.shards = []; this.pads = [];
  }
  heightAt(x, z) { const d = Math.hypot(x, z); return (Math.sin(x / 23) * Math.cos(z / 19) * 5 + vnoise2(x / 90, z / 90, 4) * 14) * smooth(40, 140, d) + Math.sin(d / 9) * 0.4; }
  regionAt(p) { const d = Math.hypot(p.x, p.z); return d < 60 ? { id: 'zeroCenter', name: 'میدان بی‌منطق' } : d < 200 ? { id: 'zeroTown', name: 'شهر وارونه' } : { id: 'zeroWild', name: 'دشت شطرنجی بی‌انتها' }; }
  build() {
    super.build(); const hf = (x, z) => this.heightAt(x, z);
    const chk = canvasTex(256, 256, x => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#f8f8ff' : '#22223a'; x.fillRect(i * 32, j * 32, 32, 32); } }); chk.wrapS = chk.wrapT = THREE.RepeatWrapping; chk.repeat.set(120, 120);
    const t = makeTerrain(this, 1600, 140, hf, (x, z, h, c) => c.setHSL(((x + z) / 600 + 10) % 1, 0.7, 0.72), { mat: new THREE.MeshStandardMaterial({ map: chk, vertexColors: true, roughness: 0.7 }) });
    const r = mulberry(404);
    // upside-down houses
    const cols = [0xff4081, 0x18ffff, 0xffea00, 0x76ff03, 0xd500f9, 0xff9100];
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, d = 50 + r() * 170, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.hypot(x, z - 28) < 22) continue; const y = this.heightAt(x, z), w = 6 + r() * 6;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 5, 4), stdMat(pick(cols))); roof.rotation.set(Math.PI, Math.PI / 4, 0); roof.position.set(x, y + 2.5, z); this.root.add(roof);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.8, w), stdMat(pick(cols), { r: 0.5 })); body.position.set(x, y + 5 + w * 0.4, z); body.rotation.z = (r() - 0.5) * 0.5; body.castShadow = true; this.root.add(body);
      this.addBox(x - w * 0.35, y, z - w * 0.35, x + w * 0.35, y + 5, z + w * 0.35); this.addBox(x - w / 2, y + 5, z - w / 2, x + w / 2, y + 5 + w * 0.8, z + w / 2);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4), stdMat(0x5d4037)); door.position.set(x, y + 5 + w * 0.8 - 1.4, z + w / 2 + 0.02); door.rotation.z = Math.PI; this.root.add(door);
    }
    // stairs to nowhere
    for (let i = 0; i < 6; i++) { const a = r() * TAU, d = 70 + r() * 120, x = Math.cos(a) * d, z = Math.sin(a) * d, y = this.heightAt(x, z), ry = r() * TAU; for (let k = 0; k < 14; k++) { const sx = x + Math.sin(ry) * k * 1.2, sz = z + Math.cos(ry) * k * 1.2; block(this, sx - 1.5, y + k * 0.5, sz - 0.6, sx + 1.5, y + k * 0.5 + 0.5, sz + 0.6, stdMat(cols[k % cols.length])); } sign(this, 'پله به هیچ‌جا', x, y + 10, z, 6, { face: true }); }
    // melting clocks + floating fish + upside-down trees
    for (let i = 0; i < 8; i++) { const x = (r() - 0.5) * 300, z = (r() - 0.5) * 300, y = this.heightAt(x, z); const c = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.4, 32), stdMat(0xfff59d, { m: 0.6 })); c.rotation.x = Math.PI / 2; c.scale.set(1, 1, 1.6); c.position.set(x, y + 3 + r() * 4, z); this.root.add(c); const hand = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.4, 0.1), stdMat(0x000000)); hand.position.copy(c.position).add(new THREE.Vector3(0, 0, 0.3)); this.root.add(hand); (this.anims ||= []).push(dt => { hand.rotation.z -= dt * (i % 2 ? 3 : -7); c.rotation.z = Math.sin(G.time + i) * 0.3; }); }
    this.fish = []; for (let i = 0; i < 18; i++) { const f = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), stdMat(pick(cols), { r: 0.3 })); b.scale.set(0.5, 0.7, 1.4); f.add(b); const tl = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1, 4), b.material); tl.rotation.x = -Math.PI / 2; tl.position.z = -1.6; f.add(tl); this.root.add(f); this.fish.push({ f, a: rand(0, TAU), r: rand(20, 120), h: rand(6, 30), s: rand(0.2, 0.6) }); }
    scatter(this, new THREE.ConeGeometry(2.2, 5, 7).rotateX(Math.PI).translate(0, 6, 0), stdMat(0x00e676, { flat: true }), 70, 22, 900, hf, { avoid: 60, smin: 0.8, smax: 2.2, colors: [0x00e676, 0xff4081, 0x40c4ff] });
    // logic signs
    SIGNS.forEach((s, i) => { const a = i / SIGNS.length * TAU, d = 30 + (i % 3) * 18, x = Math.cos(a) * d, z = Math.sin(a) * d; sign(this, s, x, this.heightAt(x, z) + 6, z, 9, { face: true, glow: '#d500f9' }); });
    // Nora's upside-down house
    const nx = 0, nz = 34, ny = this.heightAt(nx, nz);
    const nroof = new THREE.Mesh(new THREE.ConeGeometry(9, 6, 4), stdMat(0xff4081)); nroof.rotation.set(Math.PI, Math.PI / 4, 0); nroof.position.set(nx, ny + 3, nz); this.root.add(nroof);
    const nb = new THREE.Mesh(new THREE.BoxGeometry(12, 9, 12), stdMat(0x18ffff)); nb.position.set(nx, ny + 10.5, nz); this.root.add(nb); this.addBox(nx - 4, ny, nz - 4, nx + 4, ny + 6, nz + 4); this.addBox(nx - 6, ny + 6, nz - 6, nx + 6, ny + 15, nz + 6);
    sign(this, ['🏠 خانه وارونه نورا', 'زنگ رو بزن تا در باز نشه'], nx, ny + 19, nz, 12, { face: true, glow: '#ff4081' });
    this.addInteract({ pos: new THREE.Vector3(nx, ny + 1, nz - 7), r: 5, label: '🔔 زنگ خانه نورا', act: () => { Audio.sfx('door'); G.ui.dialog({ name: 'نورا', text: pick(['کسی خونه نیست! (من خونه‌ام)', 'از پشت بوم بیا تو، در مال تزئینه!', 'خونه من وارونه‌ست ولی چای‌ام صافه!']) }); Events.emit('noraHouse'); } });
    // logic doors (teleport pairs)
    const dm = stdMat(0x6d4c41), fm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.3, d = 90 + (i % 2) * 70, x = Math.cos(a) * d, z = Math.sin(a) * d, y = this.heightAt(x, z); const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = -a; const fr = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5, 0.4).translate(0, 2.5, 0), dm); g.add(fr); const inner = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.2), fm.clone()); inner.position.set(0, 2.2, 0.22); g.add(inner); const back = inner.clone(); back.rotation.y = Math.PI; back.position.z = -0.22; g.add(back); this.root.add(g); this.doors.push({ x, y, z, g, inner, t: 0 }); sign(this, 'در منطقی ' + fa(i + 1), x, y + 7, z, 5, { face: true }); }
    // bounce pads
    for (let i = 0; i < 10; i++) { const a = r() * TAU, d = 20 + r() * 150, x = Math.cos(a) * d, z = Math.sin(a) * d, y = this.heightAt(x, z); const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.5, 24), stdMat(0x76ff03, { e: 0x76ff03, ei: 0.8 })); pad.position.set(x, y + 0.25, z); this.root.add(pad); this.pads.push({ x, y, z, pad }); }
    // logic shards
    const got = G.S.world.zeroShards ||= []; const sm = stdMat(0xffffff, { e: 0xffffff, ei: 1.2, m: 0.3 });
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 1, d = 40 + (i * 37) % 160, x = Math.cos(a) * d, z = Math.sin(a) * d, y = this.heightAt(x, z) + 2.5 + (i % 3) * 3; const s = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), sm.clone()); s.position.set(x, y, z); s.visible = !got.includes(i); this.root.add(s); this.shards.push({ i, s, y }); }
    portal(this, -16, -14, { color: 0xff4081 });
    G.pois.zeroCenter = { id: 'zeroCenter', name: 'میدان بی‌منطق', x: 0, y: 1, z: 0, dim: 'zero' };
  }
  onSpell(sp) { if (Math.random() < 0.12) G.ui.toast(pick(['🌀 در دنیای صفر منطق، جادو اول اجرا شد بعد خونده شد!', '🌀 جادو برعکس... نه، درست کار کرد. عجیبه!', '🌀 این جادو دیروز اجرا شده بود.'])); return false; }
  update(dt) {
    anim(this, dt); const P = G.player, pp = P.pos, sc = Math.max(1, P.scale);
    for (const o of this.fish) { o.a += o.s * dt; o.f.position.set(Math.cos(o.a) * o.r, this.heightAt(Math.cos(o.a) * o.r, Math.sin(o.a) * o.r) + o.h + Math.sin(G.time * 2 + o.r) * 2, Math.sin(o.a) * o.r); o.f.rotation.y = -o.a + (o.s > 0 ? Math.PI : 0); }
    for (const d of this.doors) { d.inner.material.color.setHSL((G.time * 0.3 + d.x * 0.01) % 1, 1, 0.6); d.t -= dt; if (d.t <= 0 && Math.hypot(pp.x - d.x, pp.z - d.z) < 1.8 * sc && pp.y < d.y + 5 * sc) { const to = pick(this.doors.filter(o => o !== d)); to.t = 2; d.t = 2; Audio.sfx('teleport'); P.teleport(new THREE.Vector3(to.x + 3, to.y + 0.5, to.z + 3)); G.ui.toast(pick(['🚪 این در به «اون‌ور» باز می‌شه، نه «اون طرف»!', '🚪 از در رفتی تو، از یه در دیگه اومدی بیرون. منطقیه؟ نه!', '🚪 در گفت: «بفرمایید بیرون» و تو رفتی داخل.'])); Events.emit('logicDoor'); } }
    for (const p of this.pads) { p.pad.scale.y = 1 + Math.sin(G.time * 6) * 0.2; if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.4 * sc && Math.abs(pp.y - p.y) < 1.2 * sc && P.vel.y <= 1) { P.vel.y = 28 * Math.sqrt(sc); Audio.sfx('jump'); G.particles.emit(pp, 15, { colors: [0x76ff03, 0xffffff], speed: 5 }); } }
    const got = G.S.world.zeroShards ||= [];
    for (const s of this.shards) { if (!s.s.visible) continue; s.s.rotation.y += dt * 2; s.s.position.y = s.y + Math.sin(G.time * 2 + s.i) * 0.5; s.s.material.emissive.setHSL((G.time * 0.5 + s.i / 7) % 1, 1, 0.5); if (s.s.position.distanceTo(pp) < 2.5 * sc) { s.s.visible = false; got.push(s.i); Audio.sfx('levelup'); G.particles.cubesBurst(s.s.position, 30, { colors: [0xff4081, 0x18ffff, 0xffea00, 0xffffff] }); Events.emit('shard', s.i); G.ui.toast(`🔷 تکه منطق ${fa(got.length)} از ${fa(this.shards.length)} پیدا شد!`); if (got.length >= this.shards.length) { G.ui.banner?.('🧩 همه تکه‌های منطق!', 'نورا: «حالا دنیامون یه کوچولو کمتر بی‌منطقه... حیف شد!»'); G.econ.add(G.econ.scaled(30)); setTimeout(() => { got.length = 0; this.shards.forEach(o => o.s.visible = true); }, 60000); } } }
    if (Math.random() < dt * 20) { const x = pp.x + rand(-30, 30), z = pp.z + rand(-30, 30); G.particles.emit(new THREE.Vector3(x, this.heightAt(x, z), z), 1, { colors: [0x40c4ff, 0xff80ab], speed: 0.5, life: 3, size: 0.25, gravity: -6 }); }
  }
}
