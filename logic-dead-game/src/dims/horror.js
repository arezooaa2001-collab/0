// Cartoon horror world: eternal night, purple fog, pumpkins, graves, a haunted house, friendly ghosts, candies, flashlight
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Input } from '../core/input.js';
import { Dimension } from './base.js';
import { makeTerrain, block, sign, portal, scatter, anim } from './common.js';
import { stdMat, canvasTex } from '../world/textures.js';
import { buildGhost } from '../entities/models.js';
import { mulberry, fbm2, vnoise2, rand, pick, TAU, fa, smooth } from '../core/util.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BOO = ['بخ! 👻 ... ببخشید، عادت کردم!', 'بووو! ترسیدی؟ نه؟ منم نترسیدم!', 'من روح نیستم، فقط ملافه‌ام رو نشستم!', 'هاهاها! جیغ تو از جیغ من قشنگ‌تر بود!', 'یه آب‌نبات بده، وگرنه... بغلت می‌کنم!'];
export class HorrorWorld extends Dimension {
  constructor() {
    super('horror', 'دنیای کارتونی ترسناک'); this.gravity = 20; this.music = 'spooky'; this.crowdType = 'horror'; this.crowdMul = 0.4; this.allowCars = true; this.skyMode = 'horror';
    this.skyOpt = { top: 0x0d0221, bot: 0x3a0f5c, fog: 0x2a0d45, sunColor: 0xb388ff, hemiTop: 0x9575cd, hemiBot: 0x1a0a2a, stars: 1, sunI: 0.5, hemiI: 0.55, fogNear: 25, fogFar: 260, fixedHour: 23 };
    this.spawn.set(0, this.heightAt(0, -6) + 0.5, -6); this.candies = []; this.flash = false; this.booT = rand(20, 40);
  }
  heightAt(x, z) { return (fbm2(x / 120, z / 120, 4, 66) * 14 + vnoise2(x / 18, z / 18, 2) * 0.8) * smooth(30, 130, Math.hypot(x, z - 40)); }
  regionAt(p) { const d = Math.hypot(p.x, p.z - 70); return d < 40 ? { id: 'haunted', name: 'خانه جن‌زده (ولی بامزه)' } : Math.hypot(p.x + 60, p.z) < 45 ? { id: 'graveyard', name: 'قبرستان کارتونی' } : { id: 'pumpkin', name: 'دشت کدوهای خندان' }; }
  build() {
    super.build(); const hf = (x, z) => this.heightAt(x, z);
    makeTerrain(this, 1400, 120, hf, (x, z, h, c) => { const n = vnoise2(x / 14, z / 14, 7) * 0.05; c.setRGB(0.16 + n, 0.22 + n + h * 0.004, 0.18 + n); });
    // moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.MeshBasicMaterial({ color: 0xfff9c4, fog: false })); moon.position.set(-300, 380, 700); this.root.add(moon); this.moon = moon;
    const mf = canvasTex(256, 256, x => { x.fillStyle = '#000'; x.beginPath(); x.arc(90, 110, 16, 0, TAU); x.arc(170, 110, 16, 0, TAU); x.fill(); x.lineWidth = 10; x.beginPath(); x.arc(128, 150, 50, 0.2, Math.PI - 0.2); x.stroke(); });
    const face = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial({ map: mf, transparent: true, fog: false, opacity: 0.45 })); face.position.copy(moon.position).add(new THREE.Vector3(0, 0, -61)); face.rotation.y = Math.PI; face.lookAt(0, 0, 0); this.root.add(face);
    // pumpkins (instanced) with faces
    const pf = canvasTex(128, 64, x => { x.fillStyle = '#ff8f00'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#ffeb3b'; x.beginPath(); x.moveTo(40, 22); x.lineTo(50, 12); x.lineTo(56, 26); x.fill(); x.beginPath(); x.moveTo(72, 26); x.lineTo(78, 12); x.lineTo(88, 22); x.fill(); x.beginPath(); x.moveTo(36, 36); x.quadraticCurveTo(64, 60, 92, 36); x.quadraticCurveTo(64, 46, 36, 36); x.fill(); });
    const pumpGeo = new THREE.SphereGeometry(1, 16, 10); pumpGeo.scale(1.2, 0.85, 1.2); pumpGeo.translate(0, 0.8, 0);
    scatter(this, pumpGeo, new THREE.MeshStandardMaterial({ map: pf, emissive: 0xff6f00, emissiveIntensity: 0.6, emissiveMap: pf, roughness: 0.6 }), 160, 11, 700, hf, { avoid: 12, smin: 0.6, smax: 2.4, collide: 1, colH: 1.6 });
    // dead trees
    const trunk = new THREE.CylinderGeometry(0.25, 0.6, 7, 6).translate(0, 3.5, 0); const br = new THREE.CylinderGeometry(0.1, 0.22, 3.5, 5).translate(0, 1.75, 0).rotateZ(0.9).translate(0, 4.5, 0); const br2 = br.clone().rotateY(2.3).translate(0, 1, 0); const br3 = br.clone().rotateY(4.4).translate(0, -0.6, 0);
    const tg = mergeAll([trunk, br, br2, br3]); scatter(this, tg, stdMat(0x2e1a12, { r: 1, flat: true }), 120, 12, 900, hf, { avoid: 25, smin: 0.8, smax: 2, collide: 0.4, colH: 6, tilt: 0.25 });
    // graveyard
    const gx = -60, gz = 0; const stone = stdMat(0x78909c, { r: 0.95 });
    for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) { const x = gx - 20 + i * 9 + rand(-1, 1), z = gz - 22 + j * 8, y = this.heightAt(x, z); const s = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.4, 0.4).translate(0, 1.2, 0), stone); s.position.set(x, y - 0.2, z); s.rotation.set(rand(-0.15, 0.15), rand(-0.3, 0.3), rand(-0.15, 0.15)); s.castShadow = true; this.root.add(s); const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.4, 16, 1, false, 0, Math.PI), stone); top.rotation.set(Math.PI / 2, 0, Math.PI / 2); top.position.set(0, 2.4, 0); s.add(top); this.addBox(x - 0.9, y, z - 0.3, x + 0.9, y + 2.4, z + 0.3); }
    sign(this, ['⚰️ قبرستان کارتونی', 'اینجا کسی نمرده، فقط خوابیدن'], gx, this.heightAt(gx, gz + 30) + 7, gz + 30, 12, { face: true, glow: '#7c4dff' });
    // haunted house
    const hx = 0, hz = 70, hy = this.heightAt(hx, hz) - 0.3; this.house = { x: hx, y: hy, z: hz }; const wall = stdMat(0x4a3b5c, { r: 0.9 }), roof = stdMat(0x1a1026, { r: 0.8 }), win = stdMat(0xffeb3b, { e: 0xffc400, ei: 1.8 });
    block(this, hx - 14, hy, hz - 10, hx + 14, hy + 14, hz + 10, wall); block(this, hx - 6, hy + 14, hz - 6, hx + 6, hy + 24, hz + 6, wall);
    const r1 = new THREE.Mesh(new THREE.ConeGeometry(19, 9, 4), roof); r1.rotation.y = Math.PI / 4; r1.position.set(hx, hy + 18.5, hz); r1.scale.z = 0.75; this.root.add(r1);
    const r2 = new THREE.Mesh(new THREE.ConeGeometry(8, 10, 4), roof); r2.rotation.y = Math.PI / 4; r2.position.set(hx, hy + 29, hz); this.root.add(r2);
    this.wins = []; for (let i = -2; i <= 2; i++) for (const yy of [4, 10]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), win.clone()); w.position.set(hx + i * 5, hy + yy, hz - 10.02); w.rotation.y = Math.PI; this.root.add(w); this.wins.push(w); }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), stdMat(0x3e2723)); door.position.set(hx, hy + 3, hz - 10.03); door.rotation.y = Math.PI; this.root.add(door);
    sign(this, ['🏚️ خانه جن‌زده', 'ورود فقط با خنده'], hx, hy + 38, hz, 16, { face: true, glow: '#d500f9' });
    this.addInteract({ pos: new THREE.Vector3(hx, hy + 1, hz - 12), r: 5, label: '🚪 در زدن به خانه جن‌زده', act: () => this.knock() });
    // bats
    const batG = new THREE.BufferGeometry(); batG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, 0.2, -0.3, -0.4, 0, 0.3, 0, 0, 0, 1, 0.2, -0.3, 0.4, 0, 0.3], 3)); batG.computeVertexNormals();
    this.bats = new THREE.InstancedMesh(batG, new THREE.MeshBasicMaterial({ color: 0x120818, side: THREE.DoubleSide }), 40); this.batD = Array.from({ length: 40 }, () => [rand(0, TAU), rand(10, 80), rand(12, 40), rand(0.4, 1.2), rand(0, TAU)]); this.root.add(this.bats);
    // candies
    const got = G.S.world.horrorCandies ||= []; const cr = mulberry(8);
    for (let i = 0; i < 12; i++) { const a = cr() * TAU, d = 15 + cr() * 110, x = Math.cos(a) * d, z = Math.sin(a) * d, y = this.heightAt(x, z) + 1.4; const c = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), stdMat(pick([0xff4081, 0x76ff03, 0x18ffff, 0xffea00]), { e: 0x330022, r: 0.2 })); c.add(b); for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 6), b.material); w.rotation.z = s * Math.PI / 2; w.position.x = s * 0.6; c.add(w); } c.position.set(x, y, z); c.visible = !got.includes(i); this.root.add(c); this.candies.push({ i, c, y }); }
    // flashlight
    this.spot = new THREE.SpotLight(0xfff3c4, 0, 70, 0.45, 0.5, 1.2); this.spot.castShadow = false; G.scene.add(this.spot); G.scene.add(this.spot.target);
    this.moonLight = new THREE.PointLight(0xb388ff, 0.8, 200, 1.2); this.moonLight.position.set(0, 30, 40); this.root.add(this.moonLight);
    portal(this, 16, -14, { color: 0x7c4dff });
    G.pois.haunted = { id: 'haunted', name: 'خانه جن‌زده', x: hx, y: hy, z: hz - 12, dim: 'horror' };
    G.ui.toast('🔦 چراغ‌قوه: دکمه L یا 💡');
  }
  dispose() { G.scene.remove(this.spot); G.scene.remove(this.spot.target); this.spot.dispose(); super.dispose(); }
  knock() {
    Audio.sfx('door'); const H = this.house, g = buildGhost(0xf3e5f5); g.root.position.set(H.x, H.y + 2, H.z - 12); g.root.rotation.y = Math.PI; this.root.add(g.root);
    let t = 0; const arr = this.anims ||= []; const f = dt => { t += dt; g.root.position.y = H.y + 2 + Math.min(1, t * 3) * 2 + Math.sin(t * 6) * 0.3; g.root.scale.setScalar(Math.min(1.6, t * 4)); if (t > 4) { g.root.removeFromParent(); g.root.traverse(o => o.geometry?.dispose?.()); arr.splice(arr.indexOf(f), 1); } }; arr.push(f);
    setTimeout(() => { Audio.sfx('boo'); G.cam.shake(0.3); G.ui.dialog({ name: '👻 روح صاحبخونه', text: pick(['بخ!!! ... خب حالا که ترسوندمت، چای می‌خوری؟', 'کرایه این ماه رو آوردی؟ آهان تو مستأجر نیستی! ببخشید!', 'من ۳۰۰ ساله اینجام و هنوز یاد نگرفتم در رو باز کنم!']), options: [{ t: '🍬 یه آب‌نبات بهش بده', fn: () => { G.econ.add(G.econ.scaled(4)); Audio.sfx('success'); G.ui.toast('روح خوشحال شد و کلی سکه طلایی شبح‌وار داد!'); Events.emit('ghostGift'); } }, { t: '🤗 بغلش کن', fn: () => { G.particles.cubesBurst(new THREE.Vector3(H.x, H.y + 4, H.z - 12), 30, { colors: [0xf3e5f5, 0xb388ff, 0xff80ab] }); Events.emit('poof', { kind: 'ghost', id: 'houseGhost' }); G.ui.toast('روح به ذرات رنگی دوستانه تبدیل شد و رفت استراحت کنه 💜'); } }] }); }, 600);
    Events.emit('haunted');
  }
  update(dt) {
    anim(this, dt); const P = G.player, pp = P.pos, sc = Math.max(1, P.scale);
    // flashlight
    if (Input.pressed('lights') && !P.car) { this.flash = !this.flash; Audio.sfx('click'); G.ui.toast(this.flash ? '🔦 چراغ‌قوه روشن' : 'چراغ‌قوه خاموش'); }
    this.spot.intensity = this.flash ? 60 : 0; if (this.flash) { const cam = G.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); this.spot.position.copy(cam.position).addScaledVector(d, 0.5); this.spot.target.position.copy(cam.position).addScaledVector(d, 20); this.spot.distance = 70 * sc; }
    // bats
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    this.batD.forEach((b, i) => { b[0] += dt * b[3] * 0.5; const flap = Math.sin(G.time * 18 + b[4]) * 0.6; p.set(Math.cos(b[0]) * b[1], b[2] + Math.sin(G.time + b[4]) * 3, 40 + Math.sin(b[0]) * b[1]); e.set(flap, -b[0], 0); q.setFromEuler(e); s.set(1, 1 + flap * 0.5, 1); m.compose(p, q, s); this.bats.setMatrixAt(i, m); }); this.bats.instanceMatrix.needsUpdate = true;
    for (const w of this.wins) w.material.emissiveIntensity = 1.2 + Math.sin(G.time * 7 + w.position.x) * 0.6 * (Math.random() < 0.02 ? 3 : 1);
    // candies
    const got = G.S.world.horrorCandies ||= [];
    for (const c of this.candies) { if (!c.c.visible) continue; c.c.rotation.y += dt * 2; c.c.position.y = c.y + Math.sin(G.time * 3 + c.i) * 0.3; if (c.c.position.distanceTo(pp) < 2 * sc) { c.c.visible = false; got.push(c.i); Audio.sfx('coin'); G.particles.emit(c.c.position, 14, { colors: [0xff4081, 0xffea00, 0x18ffff], speed: 4 }); Events.emit('candy', c.i); G.ui.toast(`🍬 آب‌نبات ${fa(got.length)} از ${fa(this.candies.length)}`); if (got.length >= this.candies.length) { G.ui.toast('همه آب‌نبات‌ها جمع شد! روح‌ها دوباره آب‌نبات قایم می‌کنن...'); setTimeout(() => { got.length = 0; this.candies.forEach(o => o.c.visible = true); }, 45000); } } }
    // cartoon jump scares (harmless and funny)
    this.booT -= dt; if (this.booT < 0) { this.booT = rand(30, 60); const g = G.chars.list.find(c => c.id.startsWith('ghost')); if (g) { const f = G.player.forward(); g.pos.set(pp.x + f.x * 4, pp.y, pp.z + f.z * 4); Audio.sfx('boo'); G.cam.shake(0.25); G.chars.list.includes(g) && g.say?.(pick(BOO)); G.ui.toast('👻 ' + pick(BOO)); } }
  }
}
function mergeAll(list) { return mergeGeometries(list.map(g => g.index ? g.toNonIndexed() : g)); }
