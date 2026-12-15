// Landmarks of the overworld: home, square, party hall (multi-floor interior), hotel, restaurant, factory, parking, arenas...
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { mat, stdMat, textTex, canvasTex, TEX, BOXB } from './textures.js';
import { buildPot } from '../entities/models.js';
import { rand, mulberry, TAU, fa } from '../core/util.js';

let D; // overworld
const anim = [];
function box(p, x0, y0, z0, x1, y1, z1, m, o = {}) {
  const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
  const mesh = new THREE.Mesh(BOXB(), m); mesh.scale.set(w, h, d); mesh.position.set((x0 + x1) / 2, Math.min(y0, y1), (z0 + z1) / 2);
  mesh.castShadow = o.cast !== false; mesh.receiveShadow = true; p.add(mesh);
  if (o.col !== false) mesh.userData.box = D.addBox(x0, y0, z0, x1, y1, z1, o.colOpts || {});
  return mesh;
}
function cyl(p, x, y, z, r, h, m, o = {}) { const c = new THREE.Mesh(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 24, 1, !!o.open), m); c.position.set(x, y + h / 2, z); c.castShadow = true; c.receiveShadow = true; p.add(c); if (o.col !== false) D.addBox(x - r * 0.8, y, z - r * 0.8, x + r * 0.8, y + h, z + r * 0.8); return c; }
function sign(p, text, x, y, z, w, h, o = {}) { const t = textTex(Array.isArray(text) ? text : [text], { w: 1024, h: Math.round(1024 * h / w), bg: o.bg ?? 'rgba(0,0,0,0)', fg: o.fg || '#fff', glow: o.glow || '#000', grad: o.grad, border: o.border }); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, toneMapped: false })); m.position.set(x, y, z); m.rotation.y = o.ry || 0; p.add(m); return m; }
function poi(id, name, x, y, z, dim = 'earth') { G.pois[id] = { id, name, x, y, z, dim }; }
function inter(o) { return D.addInteract(o); }
function grp(p) { const g = new THREE.Group(); p.add(g); return g; }
function stairs(p, x0, x1, z0, y0, dir, steps, rise, run, m) { for (let i = 0; i < steps; i++) { const za = z0 + dir * i * run, zb = za + dir * run; box(p, x0, y0, Math.min(za, zb), x1, y0 + (i + 1) * rise, Math.max(za, zb), m, { cast: false }); } }

export function buildLandmarks(dim) {
  D = dim; anim.length = 0; const R = dim.root, n0 = R.children.length;
  home(R); square(R); wizardGarden(R); partyHall(R); hotel(R); restaurant(R); partyParking(R); megaParking(R); dealership(R); factory(R); rapArena(R); examCenter(R); puzzleCenter(R); robotHQ(R); goldenPalace(R); skyTower(R); nature(R);
  // distance culling: anything past the (linear) fog end is invisible anyway, so skip its draw calls.
  // Compact landmarks are culled as a whole (keeps their own built/site visibility toggles intact);
  // groups spread over the map are culled child by child.
  const items = [], bb = new THREE.Box3(), sp = new THREE.Sphere();
  const add = o => { bb.setFromObject(o); if (bb.isEmpty()) return null; bb.getBoundingSphere(sp); const it = { o, c: sp.center.clone(), r: sp.radius }; return it; };
  for (const g of R.children.slice(n0)) {
    const it = add(g); if (!it) continue;
    if (it.r > 450 && !g.userData.noSplit) { for (const c of g.children) { const ci = add(c); if (ci) items.push(ci); } } else items.push(it);
  }
  dim.cullItems = items;
  let cullT = 0;
  dim.landmarksUpdate = dt => {
    for (const f of anim) f(dt);
    if ((cullT -= dt) > 0) return; cullT = 0.25;
    const cp = G.camera.position, far = G.scene.fog ? G.scene.fog.far * 1.05 + 40 : 1e9;
    for (const it of items) it.o.visible = it.c.distanceTo(cp) - it.r < far;
  };
}

// ---------------------------------------------------- home of the Pot
function home(R) {
  const g = grp(R), cx = -50, cz = 50, wall = stdMat(0xf3e3c3, { r: 0.9 }), roofM = stdMat(0xb5462f, { r: 0.7 }), floorM = stdMat(0xc49a6c, { r: 0.6 });
  box(g, cx - 30, 0, cz - 30, cx + 30, 0.06, cz + 30, stdMat(0x5e9c45), { col: false, cast: false });
  box(g, cx - 8, 0, cz - 6, cx + 8, 0.2, cz + 6, floorM, { cast: false });
  box(g, cx - 8, 0, cz + 5.7, cx + 8, 5, cz + 6, wall); box(g, cx - 8, 0, cz - 6, cx - 7.7, 5, cz + 6, wall); box(g, cx + 7.7, 0, cz - 6, cx + 8, 5, cz + 6, wall);
  box(g, cx - 8, 0, cz - 6, cx - 1.5, 5, cz - 5.7, wall); box(g, cx + 1.5, 0, cz - 6, cx + 8, 5, cz - 5.7, wall); box(g, cx - 1.5, 3.2, cz - 6, cx + 1.5, 5, cz - 5.7, wall);
  box(g, cx - 0.15, 0, cz - 5.7, cx + 0.15, 5, cz + 1, wall); // inner wall
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 11, 4, 4, 1), roofM); roof.rotation.y = Math.PI / 4; roof.scale.set(1.05, 1, 0.8); roof.position.set(cx, 7, cz); roof.castShadow = true; g.add(roof);
  D.addBox(cx - 8, 5, cz - 6, cx + 8, 5.4, cz + 6);
  const door = box(g, cx - 1.5, 0, cz - 6.6, cx - 1.4, 3.2, cz - 6, mat('wood'), { col: false }); door.rotation.y = -1.2;
  box(g, cx + 4, 0.2, cz + 2, cx + 7.5, 0.9, cz + 5.5, stdMat(0x6a8caf)); // bed
  box(g, cx - 7.5, 0.2, cz + 3, cx - 4, 1.1, cz + 5.6, stdMat(0xdddddd)); // kitchen counter
  sign(g, 'خانه قابلمه 🍲', cx, 4.2, cz - 6.05, 5, 1, { ry: Math.PI, bg: '#3b2414', fg: '#ffd34a' });
  const mb = box(g, cx + 4, 0, cz - 12, cx + 4.6, 1.3, cz - 11.4, stdMat(0x1565c0));
  poi('home', 'خانه قابلمه', cx, 0.3, cz - 9);
  inter({ pos: new THREE.Vector3(cx + 4.3, 1, cz - 11.7), r: 2.5, label: 'صندوق نامه‌ها', act: () => G.story?.openLog() });
  inter({ pos: new THREE.Vector3(cx + 5.5, 0.6, cz + 3.7), r: 2.5, label: 'خوابیدن تا صبح 🛏️', act: () => { G.S.world.time = 7; G.S.world.day++; G.ui.toast('صبح بخیر قابلمه! ☀️'); Events.emit('sleep'); } });
}
// ---------------------------------------------------- main square
function square(R) {
  const g = grp(R), cx = 50, cz = -50;
  box(g, cx - 38, 0, cz - 38, cx + 38, 0.08, cz + 38, stdMat(0xd9cdb8, { r: 0.8 }), { col: false, cast: false });
  cyl(g, cx, 0, cz, 9, 1.2, stdMat(0xe8e0d0)); const water = new THREE.Mesh(new THREE.CircleGeometry(8.4, 32).rotateX(-Math.PI / 2), mat('water')); water.position.set(cx, 1.1, cz); g.add(water);
  cyl(g, cx, 1.2, cz, 1.6, 4, stdMat(0xe8e0d0));
  const statue = buildPot({ color: 0xffc23a }); statue.root.scale.setScalar(3.2); statue.root.position.set(cx, 5.2, cz); statue.root.traverse(o => { if (o.isMesh && o.material !== mat('eyeB') && o.material !== mat('eyeW')) o.material = mat('gold'); }); g.add(statue.root);
  anim.push(dt => { statue.root.rotation.y += dt * 0.3; if (G.particles && Math.random() < 0.5 && G.player && G.player.pos.distanceTo(statue.root.position) < 120) G.particles.emit(new THREE.Vector3(cx, 5.5, cz), 3, { color: 0x9fd8ff, speed: 6, gravity: 12, life: 1.2, size: 0.5, up: true }); });
  sign(g, 'میدان اصلی شهر قابلمه', cx, 3, cz - 36, 16, 2.5, { bg: '#1a237e', fg: '#fff' });
  // fruit stand
  const fx = cx + 22, fz = cz + 18;
  box(g, fx - 4, 0, fz - 1.5, fx + 4, 1.1, fz + 1.5, mat('wood'));
  const umb = new THREE.Mesh(new THREE.ConeGeometry(5.5, 1.6, 12), stdMat(0xff5a5a)); umb.position.set(fx, 4, fz); g.add(umb); cyl(g, fx, 0, fz, 0.1, 4, mat('white'), { col: false });
  const fruit = (c, r, n, xo) => { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), stdMat(c, { r: 0.5 })); m.position.set(fx + xo + (i % 3 - 1) * r * 2.1, 1.1 + r + Math.floor(i / 3) * r * 1.6, fz + (Math.floor(i / 3) % 2 - 0.5) * r * 1.5); g.add(m); } };
  fruit(0x2e7d32, 0.45, 6, -2.4); fruit(0xe53935, 0.12, 9, 0); fruit(0xffa726, 0.32, 6, 2.4);
  sign(g, 'هندوانه • توت‌فرنگی • طالبی', fx, 2.2, fz - 1.6, 7, 0.9, { bg: '#2e7d32' });
  poi('square', 'میدان اصلی', cx, 0.2, cz - 14); poi('fruit', 'میوه‌فروشی', fx, 0.2, fz - 3);
  // benches
  for (const [bx, bz, ry] of [[cx - 20, cz - 12, 0], [cx - 20, cz + 12, Math.PI], [cx + 12, cz - 22, 0]]) {
    const b = box(g, bx - 1.6, 0, bz - 0.4, bx + 1.6, 0.5, bz + 0.4, mat('wood'));
    inter({ pos: new THREE.Vector3(bx, 0.5, bz), r: 2, label: 'نشستن روی نیمکت', act: () => G.player.sit(new THREE.Vector3(bx, 0.5, bz), ry) });
  }
}
// ---------------------------------------------------- wizard pots garden
function wizardGarden(R) {
  const g = grp(R), cx = 150, cz = 150;
  box(g, cx - 38, 0, cz - 38, cx + 38, 0.07, cz + 38, stdMat(0x3f7f5a), { col: false, cast: false });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const c = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), stdMat([0x7c4dff, 0x00e5ff, 0xff4081][i % 3], { e: [0x7c4dff, 0x00e5ff, 0xff4081][i % 3], ei: 1.2, r: 0.2 })); c.position.set(cx + Math.cos(a) * 26, 2.5, cz + Math.sin(a) * 26); g.add(c); anim.push(dt => { c.rotation.y += dt; c.position.y = 2.5 + Math.sin(G.time * 2 + i) * 0.4; }); }
  cyl(g, cx, 0, cz, 7, 0.6, stdMat(0xe0d8ff)); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cyl(g, cx + Math.cos(a) * 6, 0.6, cz + Math.sin(a) * 6, 0.3, 5, stdMat(0xffffff), { col: true }); }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(8, 3.5, 6), stdMat(0x512da8)); roof.position.set(cx, 7.4, cz); g.add(roof);
  sign(g, 'باغ قابلمه‌های جادوگر', cx, 3, cz - 37, 14, 2, { bg: '#311b92' });
  poi('garden', 'باغ قابلمه‌های جادوگر', cx, 0.6, cz - 10);
}
// ---------------------------------------------------- PARTY HALL (huge golden multi-floor building)
export const HALL = { x0: -80, x1: 80, z0: 930, z1: 1070, floors: [0, 20, 34, 48, 62] };
function partyHall(R) {
  const g = grp(R), H = HALL, gold = mat('goldMatte'), glass = stdMat(0xffe7a0, { m: 0.9, r: 0.05, t: true, o: 0.45 }), floorM = stdMat(0xf5ecd7, { r: 0.35, m: 0.1 }), slabM = stdMat(0xe7d3a1, { r: 0.6 });
  const top = 62, t = 1;
  box(g, H.x0 - 20, 0, H.z0 - 40, H.x1 + 20, 0.09, H.z1 + 12, stdMat(0xe8d9b0), { col: false, cast: false });
  box(g, H.x0, 0, H.z0, H.x1, 0.15, H.z1, floorM, { cast: false });
  // walls with entrance in south
  box(g, H.x0, 0, H.z1 - t, H.x1, top, H.z1, gold); box(g, H.x0, 0, H.z0, H.x0 + t, top, H.z1, gold); box(g, H.x1 - t, 0, H.z0, H.x1, top, H.z1, gold);
  box(g, H.x0, 0, H.z0, -14, top, H.z0 + t, gold); box(g, 14, 0, H.z0, H.x1, top, H.z0 + t, gold); box(g, -14, 14, H.z0, 14, top, H.z0 + t, gold);
  for (const y of [8, 26, 40, 54]) { box(g, H.x0 - 0.2, y, H.z0 - 0.3, H.x1 + 0.2, y + 3.5, H.z0, glass, { col: false, cast: false }); box(g, H.x0 - 0.3, y, H.z0, H.x0, y + 3.5, H.z1, glass, { col: false, cast: false }); box(g, H.x1, y, H.z0, H.x1 + 0.3, y + 3.5, H.z1, glass, { col: false, cast: false }); }
  // floor slabs with stair/elevator openings
  for (const fy of H.floors.slice(1)) {
    box(g, H.x0, fy - 1, H.z0, H.x1, fy, 1008, slabM, { cast: fy === top });
    box(g, H.x0, fy - 1, 1008, 28, fy, H.z1, slabM, { cast: fy === top }); box(g, 42, fy - 1, 1052, H.x1, fy, H.z1, slabM, { cast: fy === top });
    if (fy !== 20) box(g, 28, fy - 1, 1008, 42, fy, 1052, slabM, { cast: false }); // stair hole only between ground & 1
    box(g, 42, fy - 1, 1008, H.x1, fy, 1052, slabM, { cast: fy === top });
    for (let x = -70; x <= 70; x += 20) box(g, x - 3, fy - 1.15, 960, x + 3, fy - 1, 1040, stdMat(0xfff4d0, { e: 0xffe7a8, ei: 0.7 }), { col: false, cast: false });
  }
  // grand staircase ground -> floor1
  stairs(g, 30, 40, 1010, 0, 1, 40, 0.5, 1, stdMat(0xf0e0b0));
  // roof: dome + statue + helipad
  const dome = new THREE.Mesh(new THREE.SphereGeometry(34, 32, 16, 0, TAU, 0, Math.PI / 2), gold); dome.position.set(0, top, 1000); dome.scale.y = 0.55; g.add(dome);
  D.addBox(-24, top, 976, 24, top + 14, 1024);
  const st = buildPot({ color: 0xffc23a, hat: 'crown' }); st.root.scale.setScalar(6); st.root.position.set(0, top + 18, 1000); st.root.traverse(o => { if (o.isMesh && o.material !== mat('eyeB') && o.material !== mat('eyeW')) o.material = mat('gold'); }); g.add(st.root);
  anim.push(dt => st.root.rotation.y += dt * 0.4);
  box(g, 45, top, 1035, 70, top + 0.3, 1060, stdMat(0x333333), { cast: false }); sign(g, 'H', 57.5, top + 0.4, 1047.5, 8, 8, { fg: '#ffeb3b', glow: '#ffeb3b' }).rotation.x = -Math.PI / 2;
  sign(g, ['ساختمان جشن جهانی', 'World Celebration'], 0, 22, H.z0 - 0.6, 60, 10, { fg: '#fff8e1', glow: '#ff9800' }).rotation.y = Math.PI;
  // ---- ground floor: stage, LED wall, dance floor, beams
  box(g, -30, 0, 1048, 30, 1.6, 1068, stdMat(0x1a1a2e, { r: 0.3, m: 0.5 }));
  const led = canvasTex(512, 256, () => { }); const ledC = led.image, lx = ledC.getContext('2d');
  const ledM = new THREE.Mesh(new THREE.PlaneGeometry(56, 17), new THREE.MeshBasicMaterial({ map: led, toneMapped: false })); ledM.position.set(0, 10.5, 1068.8); ledM.rotation.y = Math.PI; g.add(ledM);
  box(g, -6, 1.6, 1056, 6, 3, 1060, stdMat(0x222244, { e: 0x3311ff, ei: 0.3 })); // DJ booth
  for (const sx of [-26, 26]) box(g, sx - 2.5, 1.6, 1052, sx + 2.5, 10, 1056, mat('black'));
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(7.4, 0.1, 7.4), new THREE.MeshBasicMaterial({ toneMapped: false }), 64); const mt = new THREE.Matrix4();
  for (let i = 0; i < 64; i++) { mt.makeTranslation(-28 + (i % 8) * 8, 0.2, 988 + Math.floor(i / 8) * 7.5); tiles.setMatrixAt(i, mt); tiles.setColorAt(i, new THREE.Color(0x000000)); } g.add(tiles);
  const beams = []; const beamM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(new THREE.ConeGeometry(3, 19, 16, 1, true).translate(0, -9.5, 0), beamM.clone()); b.position.set(-40 + i * 9, 19, 1030 - (i % 2) * 40); b.material.color.setHSL(i / 10, 1, 0.6); g.add(b); beams.push(b); }
  const lights = []; for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 90, 1.2); l.position.set(-40 + i * 40, 16, 1000); g.add(l); lights.push(l); }
  let ledT = 0;
  anim.push(dt => {
    const p = G.player?.pos; if (!p) return; const inside = p.x > H.x0 && p.x < H.x1 && p.z > H.z0 && p.z < H.z1 && p.y < top;
    const near = p.distanceTo(new THREE.Vector3(0, 10, 1000)) < 250; lights.forEach((l, i) => { l.intensity = inside ? 600 : 0; l.color.setHSL((G.time * 0.1 + i / 3) % 1, 0.6, 0.6); });
    if (!near) return; const t = G.time, beat = Math.floor(t * 2.07);
    beams.forEach((b, i) => { b.rotation.x = Math.sin(t * 1.3 + i) * 0.6; b.rotation.z = Math.cos(t * 1.1 + i * 2) * 0.6; b.material.color.setHSL((t * 0.15 + i / 10) % 1, 1, 0.6); });
    const c = new THREE.Color(); for (let i = 0; i < 64; i++) { const v = ((i * 7 + beat * 3) % 11) / 11; tiles.setColorAt(i, c.setHSL((v + beat * 0.13) % 1, 1, (i + beat) % 3 ? 0.5 : 0.15)); } tiles.instanceColor.needsUpdate = true;
    ledT += dt; if (ledT > 0.1) { ledT = 0; lx.fillStyle = '#05010f'; lx.fillRect(0, 0, 512, 256); for (let i = 0; i < 32; i++) { const h = (Math.sin(t * 6 + i * 0.7) * 0.5 + 0.5) * (Math.sin(t * 2.3 + i) * 0.3 + 0.7) * 200; lx.fillStyle = `hsl(${(i * 11 + t * 60) % 360},100%,55%)`; lx.fillRect(i * 16 + 2, 256 - h, 12, h); } lx.direction = 'rtl'; lx.textAlign = 'center'; lx.font = 'bold 44px Tahoma'; lx.fillStyle = '#fff'; lx.shadowColor = '#f0f'; lx.shadowBlur = 20; lx.fillText('جشن جهانی 🎉 روز ' + fa((G.S.party?.day || 0) + 1), 256, 70); lx.shadowBlur = 0; led.needsUpdate = true; }
  });
  D.zones.push({ id: 'dance', name: 'سالن رقص', min: [-30, 0, 985], max: [30, 19, 1046], dance: 1, music: 'electro', density: 1 });
  D.zones.push({ id: 'hall', name: 'ساختمان جشن جهانی', min: [H.x0, 0, H.z0], max: [H.x1, 19, H.z1], music: 'electro', density: 0.6 });
  // restaurant + ice cream (west)
  box(g, -78, 0, 955, -72, 1.2, 995, stdMat(0x8d1c1c)); sign(g, 'رستوران جشن: غذای ایرانی و طلایی 🍢', -71.5, 5, 975, 20, 2.5, { ry: Math.PI / 2, bg: '#8d1c1c' });
  for (let i = 0; i < 9; i++) { const tx = -62 + (i % 3) * 7, tz = 945 + Math.floor(i / 3) * 14; cyl(g, tx, 0, tz, 1.4, 1, stdMat(0xffffff)); }
  inter({ pos: new THREE.Vector3(-70, 1, 975), r: 4, label: 'سفارش غذا (رستوران جشن)', act: () => G.econ.foodMenu('party') });
  box(g, -78, 0, 1010, -72, 1.2, 1032, stdMat(0xf8bbd0)); sign(g, 'بستنی‌فروشی سنتی 🍨', -71.5, 4.5, 1021, 12, 2, { ry: Math.PI / 2, bg: '#ec407a' });
  inter({ pos: new THREE.Vector3(-70, 1, 1021), r: 4, label: 'خرید بستنی', act: () => G.econ.foodMenu('icecream') });
  // pool (east)
  box(g, 46, 0, 938, 77, 1.5, 939, stdMat(0x90caf9)); box(g, 46, 0, 999, 77, 1.5, 1000, stdMat(0x90caf9)); box(g, 46, 0, 938, 47, 1.5, 1000, stdMat(0x90caf9));
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(30, 60).rotateX(-Math.PI / 2), stdMat(0x29b6f6, { r: 0.05, m: 0.2, t: true, o: 0.75, e: 0x0277bd, ei: 0.3 })); pool.position.set(62, 1.2, 969); g.add(pool);
  D.zones.push({ id: 'pool', name: 'استخر جشن', min: [47, 0, 939], max: [77, 1.2, 999], water: 1.2 });
  sign(g, 'استخر 🏊', 62, 6, 937.5, 10, 2, { bg: '#0277bd' });
  // elevator
  box(g, -42, 0, 1052, -40, 62, 1060, mat('chrome')); box(g, -32, 0, 1052, -30, 62, 1060, mat('chrome'));
  for (const fy of H.floors) inter({ pos: new THREE.Vector3(-36, fy + 1, 1054), r: 4, label: 'آسانسور (طبقه ' + fa(H.floors.indexOf(fy)) + ')', act: () => G.ui.elevator('ساختمان جشن جهانی', H.floors.map((y, i) => ({ name: ['همکف: سالن رقص، رستوران، استخر', 'طبقه ۱: سینما و رپ', 'طبقه ۲: لانژ VIP و غذای طلایی', 'طبقه ۳: باغ آسمانی و فونک', 'پشت‌بام: هلی‌پد و آتش‌بازی'][i], pos: new THREE.Vector3(-36, y + 0.2, 1046), floor: i }))) });
  // floor 1: cinema + rap stage
  const f1 = 20;
  const cin = canvasTex(480, 256, () => { }); const cc = cin.image.getContext('2d');
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(60, 12), new THREE.MeshBasicMaterial({ map: cin, toneMapped: false })); scr.position.set(-38, f1 + 7.5, 1068.8); scr.rotation.y = Math.PI; g.add(scr);
  const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 1.2, 1.2), stdMat(0xb71c1c), 60); for (let i = 0; i < 60; i++) { mt.makeTranslation(-66 + (i % 12) * 5, f1 + 0.6, 1000 + Math.floor(i / 12) * 6); seats.setMatrixAt(i, mt); } g.add(seats);
  sign(g, 'سینمای طلایی 🎬', -38, f1 + 14.5, 1068.6, 22, 2.5, { ry: Math.PI, bg: '#4a148c' });
  inter({ pos: new THREE.Vector3(-36, f1 + 1, 1012), r: 5, label: 'نشستن و تماشای فیلم 🎬', act: () => { G.player.sit(new THREE.Vector3(-36, f1 + 0.6, 1012), 0); Events.emit('cinema'); G.ui.toast('فیلم: «قابلمه و هندوانه سرکش» 🍉'); } });
  let cinT = 0, frame = 0;
  anim.push(dt => {
    const p = G.player?.pos; if (!p || Math.abs(p.y - f1) > 10 || p.distanceTo(scr.position) > 90) return; cinT += dt; if (cinT < 0.08) return; cinT = 0; frame++;
    const t = frame * 0.08; cc.fillStyle = `hsl(${200 + Math.sin(t * 0.2) * 30},60%,70%)`; cc.fillRect(0, 0, 480, 256); cc.fillStyle = '#6ab04c'; cc.fillRect(0, 190, 480, 66);
    const px = (t * 60) % 600 - 60, wx = px + 90 + Math.sin(t * 3) * 10;
    cc.fillStyle = '#2e7d32'; cc.beginPath(); cc.ellipse(wx, 170, 30, 22, 0, 0, 7); cc.fill(); cc.fillStyle = '#c62828'; cc.beginPath(); cc.ellipse(wx, 168, 22, 15, 0, 0, 7); cc.fill();
    cc.fillStyle = '#b0bec5'; cc.fillRect(px - 25, 140 - Math.abs(Math.sin(t * 8)) * 20, 50, 45); cc.fillStyle = '#222'; cc.fillRect(px - 30, 135 - Math.abs(Math.sin(t * 8)) * 20, 60, 8);
    cc.fillStyle = '#fff'; cc.beginPath(); cc.arc(px - 8, 155 - Math.abs(Math.sin(t * 8)) * 20, 6, 0, 7); cc.arc(px + 8, 155 - Math.abs(Math.sin(t * 8)) * 20, 6, 0, 7); cc.fill();
    cc.direction = 'rtl'; cc.textAlign = 'center'; cc.font = 'bold 22px Tahoma'; cc.fillStyle = '#fff'; cc.strokeStyle = '#000'; cc.lineWidth = 4;
    const subs = ['قابلمه: وایسا هندوانه! منطقت کجاست؟', 'هندوانه: من منطق ندارم، من آبدارم!', 'قابلمه: پس جادوی کامل فعال!', 'راوی: و این‌گونه شهر پر از هندوانه شد...'];
    const s = subs[Math.floor(t / 4) % subs.length]; cc.strokeText(s, 240, 236); cc.fillText(s, 240, 236); cin.needsUpdate = true;
  });
  box(g, 20, f1, 1040, 60, f1 + 1.4, 1066, stdMat(0x212121)); sign(g, 'صحنه رپ طبقه اول 🎤', 40, f1 + 8, 1066.5, 18, 2.5, { ry: Math.PI, bg: '#e65100' });
  inter({ pos: new THREE.Vector3(40, f1 + 1.5, 1040), r: 5, label: 'شروع نبرد رپ 🎤', act: () => G.mini.rapBattle() });
  D.zones.push({ id: 'cinema', name: 'سینمای طلایی', min: [-75, f1, 990], max: [0, f1 + 13, 1069], music: 'city', density: 0.3 });
  // floor 2: VIP lounge gold food
  const f2 = 34;
  box(g, -20, f2, 1040, 20, f2 + 1.2, 1046, mat('gold')); sign(g, 'بوفه غذاهای خیالی با روکش طلا ✨', 0, f2 + 5, 1046.5, 26, 2.5, { ry: Math.PI, bg: '#5d4037', fg: '#ffd54f' });
  inter({ pos: new THREE.Vector3(0, f2 + 1, 1038), r: 5, label: 'غذای طلایی VIP', act: () => G.econ.foodMenu('gold') });
  for (let i = 0; i < 6; i++) box(g, -60 + i * 22, f2, 960, -52 + i * 22, f2 + 1, 966, stdMat(0x6d4c41));
  D.zones.push({ id: 'vip', name: 'لانژ VIP', min: [H.x0, f2, H.z0], max: [H.x1, f2 + 13, H.z1], music: 'persian', density: 0.5 });
  // floor 3: sky garden phonk room
  const f3 = 48;
  for (let i = 0; i < 10; i++) { const tx = -70 + i * 15, tz = 945; cyl(g, tx, f3, tz, 0.5, 4, mat('trunk')); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 1), stdMat(0x43a047)); c.position.set(tx, f3 + 6, tz); g.add(c); }
  D.zones.push({ id: 'phonk', name: 'اتاق فونک', min: [-40, f3, 990], max: [40, f3 + 13, 1066], dance: 1, music: 'phonk', density: 1 });
  sign(g, 'اتاق فونک 🔔', 0, f3 + 9, 1068.6, 16, 2.5, { ry: Math.PI, bg: '#000', fg: '#ff1744', glow: '#ff1744' });
  // roof: fireworks
  inter({ pos: new THREE.Vector3(30, top + 1, 1000), r: 6, label: 'شلیک آتش‌بازی 🎆', act: () => G.magic.cast('fireworks', true) });
  D.zones.push({ id: 'roof', name: 'پشت‌بام جشن', min: [H.x0, top, H.z0], max: [H.x1, top + 40, H.z1], music: 'electro', density: 0.2 });
  poi('partyHall', 'ساختمان جشن جهانی', 0, 0.2, 915);
}
// ---------------------------------------------------- hotel
function hotel(R) {
  const g = grp(R), cx = 250, cz = 900, W = 32, z0 = cz - W, z1 = cz + W, x0 = cx - W, x1 = cx + W, gold = mat('goldMatte');
  const built = grp(g), site = grp(g);
  // lobby walls
  box(built, x0, 0, z1 - 1, x1, 12, z1, gold); box(built, x0, 0, z0, x0 + 1, 12, z1, gold); box(built, x1 - 1, 0, z0, x1, 12, z1, gold);
  box(built, x0, 0, z0, cx - 8, 12, z0 + 1, gold); box(built, cx + 8, 0, z0, x1, 12, z0 + 1, gold); box(built, cx - 8, 7, z0, cx + 8, 12, z0 + 1, gold);
  box(built, x0, 0, z0, x1, 0.15, z1, stdMat(0xfaf3e0, { r: 0.2, m: 0.2 }), { cast: false });
  const tower = new THREE.InstancedMesh(BOXB(), D.bmat, 1); const tg = BOXB().clone(); tg.userData = {}; tower.geometry = tg;
  tower.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(cx, 12, cz), new THREE.Quaternion(), new THREE.Vector3(W * 2, 288, W * 2)));
  tower.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([0.95, 0.85, 0.6]), 3); tg.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0.77, 1]), 4)); tower.castShadow = true; tower.computeBoundingSphere(); built.add(tower);
  const towerBox = D.addBox(x0, 12, z0, x1, 300, z1);
  box(built, cx - 10, 0, cz + 14, cx + 10, 1.3, cz + 17, stdMat(0x3e2723)); // reception
  const chand = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), stdMat(0xfff3c4, { e: 0xffd54f, ei: 2 })); chand.position.set(cx, 9.5, cz); built.add(chand);
  for (let i = 0; i < 4; i++) box(built, cx - 25 + i * 13, 0, cz - 20, cx - 19 + i * 13, 1, cz - 17, stdMat(0x880e4f));
  sign(built, ['هتل جهانی', 'WORLD HOTEL'], cx, 30, z0 - 0.7, 50, 12, { fg: '#ffe082', glow: '#ff6f00' }).rotation.y = Math.PI;
  box(built, cx - 24, 300, cz - 24, cx + 24, 301, cz + 24, stdMat(0xdddddd), { cast: false });
  const rp = new THREE.Mesh(new THREE.PlaneGeometry(20, 12).rotateX(-Math.PI / 2), stdMat(0x29b6f6, { e: 0x0288d1, ei: 0.4 })); rp.position.set(cx + 8, 301.1, cz); built.add(rp);
  inter({ pos: new THREE.Vector3(cx, 1, cz + 12), r: 5, label: 'پذیرش هتل جهانی 🏨', cond: () => G.S.flags.hotelBuilt, act: () => G.econ.panel('hotel') });
  inter({ pos: new THREE.Vector3(cx + 20, 1, cz + 20), r: 4, label: 'آسانسور هتل', cond: () => G.S.flags.hotelBuilt, act: () => G.ui.elevator('هتل جهانی', [{ name: 'لابی', pos: new THREE.Vector3(cx + 20, 0.2, cz + 16) }, { name: 'سوئیت VIP و استخر پشت‌بام (طبقه ۹۰)', pos: new THREE.Vector3(cx, 301.2, cz - 10) }]) });
  inter({ pos: new THREE.Vector3(cx, 302, cz - 10), r: 6, label: 'آسانسور (بازگشت به لابی)', act: () => G.ui.elevator('هتل جهانی', [{ name: 'لابی', pos: new THREE.Vector3(cx + 20, 0.2, cz + 16) }]) });
  // construction site variant
  for (let i = 0; i < 2; i++) { cyl(site, cx - 20 + i * 40, 0, cz, 0.8, 60 - i * 15, stdMat(0xffb300), { col: false }); box(site, cx - 20 + i * 40 - 1, 60 - i * 15, cz - 1, cx - 20 + i * 40 + 30, 61.5 - i * 15, cz + 1, stdMat(0xffb300), { col: false }); }
  box(site, x0, 0, z0, x1, 1.5, z0 + 0.3, stdMat(0xff7043), { col: false });
  sign(site, 'محل ساخت هتل جهانی 🚧', cx, 4, z0 - 1, 20, 3, { bg: '#ff7043' });
  inter({ pos: new THREE.Vector3(cx, 1, z0 - 4), r: 7, label: 'ساخت هتل جهانی با جادو ✨', cond: () => !G.S.flags.hotelBuilt, act: () => G.magic.cast('worldHotel', true) });
  let shown = null;
  const allBuiltBoxes = [towerBox]; built.traverse(o => o.userData.box && allBuiltBoxes.push(o.userData.box));
  anim.push(() => { const b = !!G.S.flags.hotelBuilt; if (b === shown) return; shown = b; built.visible = b; site.visible = !b; for (const bx of allBuiltBoxes) { if (b && !bx._cells) D.col.add(bx); if (!b && bx._cells) D.col.remove(bx); } });
  poi('hotel', 'هتل جهانی', cx, 0.2, z0 - 6);
}
// ---------------------------------------------------- world restaurant
function restaurant(R) {
  const g = grp(R), cx = -250, cz = 950; const built = grp(g), site = grp(g);
  const wallM = stdMat(0xc62828, { r: 0.5 }), rr = 34;
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; if (i === 15) continue; const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; const b = box(built, x - 5.5, 0, z - 5.5, x + 5.5, 16, z + 5.5, wallM); b.scale.set(11, 16, 2); b.rotation.y = -a + Math.PI / 2; }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(38, 10, 24), mat('goldMatte')); roof.position.set(cx, 21, cz); built.add(roof); const roofBox = D.addBox(cx - 30, 16, cz - 30, cx + 30, 18, cz + 30);
  box(built, cx - 33, 0, cz - 33, cx + 33, 0.12, cz + 33, stdMat(0xfff8e1), { cast: false });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; cyl(built, cx + Math.cos(a) * 18, 0, cz + Math.sin(a) * 18, 1.6, 1, stdMat(0xffffff)); }
  box(built, cx - 12, 0, cz + 24, cx + 12, 1.3, cz + 27, stdMat(0x5d4037));
  sign(built, ['رستوران جهانی 🍽️', 'غذاهای ایرانی و خیالی'], cx, 26, cz - 30, 34, 8, { fg: '#fff', glow: '#b71c1c' }).rotation.y = Math.PI;
  inter({ pos: new THREE.Vector3(cx, 1, cz + 21), r: 6, label: 'آشپزخانه رستوران جهانی 🍲', cond: () => G.S.flags.restaurantBuilt, act: () => G.econ.panel('restaurant') });
  inter({ pos: new THREE.Vector3(cx + 10, 1, cz + 20), r: 5, label: 'سفارش غذا', cond: () => G.S.flags.restaurantBuilt, act: () => G.econ.foodMenu('restaurant') });
  D.zones.push({ id: 'restaurant', name: 'رستوران جهانی', min: [cx - 30, 0, cz - 30], max: [cx + 30, 15, cz + 30], music: 'persian', density: 0.7, cond: () => G.S.flags.restaurantBuilt });
  cyl(site, cx, 0, cz, 0.7, 45, stdMat(0xffb300), { col: false }); box(site, cx - 1, 45, cz - 1, cx + 30, 46, cz + 1, stdMat(0xffb300), { col: false });
  sign(site, 'محل ساخت رستوران جهانی 🚧', cx, 4, cz - 34, 22, 3, { bg: '#ff7043' });
  inter({ pos: new THREE.Vector3(cx, 1, cz - 36), r: 8, label: 'ساخت رستوران جهانی با جادو ✨', cond: () => !G.S.flags.restaurantBuilt, act: () => G.magic.cast('worldRestaurant', true) });
  const bb = []; built.traverse(o => o.userData.box && bb.push(o.userData.box)); bb.push(roofBox);
  let shown = null; anim.push(() => { const b = !!G.S.flags.restaurantBuilt; if (b === shown) return; shown = b; built.visible = b; site.visible = !b; for (const bx of bb) { if (b && !bx._cells) D.col.add(bx); if (!b && bx._cells) D.col.remove(bx); } });
  poi('restaurant', 'رستوران جهانی', cx, 0.2, cz - 40);
}
// ---------------------------------------------------- parking structures
function parkingStructure(g, cx, cz, size, levels, title, carColorSeed) {
  const lh = 4.2, half = size / 2, slab = stdMat(0x9e9e9e, { r: 0.9 });
  for (let l = 1; l <= levels; l++) { const y = l * lh; box(g, cx - half, y - 0.4, cz - half, cx + half - 16, y, cz + half, slab); box(g, cx + half - 16, y - 0.4, cz - half + 40, cx + half, y, cz + half, slab); }
  for (let x = -half; x <= half; x += size / 6) for (let z = -half; z <= half; z += size / 6) box(g, cx + x - 0.6, 0, cz + z - 0.6, cx + x + 0.6, levels * lh, cz + z + 0.6, slab, { cast: false });
  for (let l = 0; l < levels; l++) stairs(g, cx + half - 15, cx + half - 1, cz - half + 1, l * lh, 1, 21, lh / 21, 1.8, stdMat(0x757575));
  const pos = []; const r = mulberry(carColorSeed);
  for (let l = 0; l <= levels; l++) for (let x = -half + 6; x < half - 20; x += 5) for (const z of [-half + 6, -half + 20, half - 20, half - 6, -12, 12]) if (r() < 0.8) pos.push([cx + x, l * lh, cz + z, z > 0 ? Math.PI : 0, Math.floor(r() * 1000)]);
  G.vehicles?.addParked(pos, g);
  sign(g, title, cx, levels * lh + 6, cz - half - 0.5, size * 0.6, 6, { bg: '#0d47a1', fg: '#fff' }).rotation.y = Math.PI;
  return pos.length;
}
function partyParking(R) { const g = grp(R); parkingStructure(g, 150, 950, 70, 4, 'پارکینگ جشن جهانی 🅿️', 5); poi('partyParking', 'پارکینگ جشن', 150, 0.2, 910); }
function megaParking(R) {
  const g = grp(R); const n = parkingStructure(g, -1000, 1000, 170, 8, 'پارکینگ عظیم جهانی 🅿️', 9);
  poi('megaParking', 'پارکینگ عظیم', -1000, 0.2, 905);
  inter({ pos: new THREE.Vector3(-1000, 1, 912), r: 8, label: 'دفتر پارکینگ عظیم (گاراژ من)', act: () => G.vehicles.garage() });
}
function dealership(R) {
  const g = grp(R), cx = -1150, cz = 1150, glass = stdMat(0x99ccff, { m: 0.9, r: 0.05, t: true, o: 0.35 });
  box(g, cx - 34, 0, cz - 26, cx + 34, 0.2, cz + 26, stdMat(0xf5f5f5, { r: 0.15, m: 0.3 }), { cast: false });
  box(g, cx - 34, 12, cz - 26, cx + 34, 13, cz + 26, stdMat(0xeeeeee)); for (const [x, z] of [[-34, -26], [34, -26], [-34, 26], [34, 26]]) box(g, cx + x - 0.5, 0, cz + z - 0.5, cx + x + 0.5, 12, cz + z + 0.5, mat('chrome'));
  box(g, cx - 34, 0, cz + 25.7, cx + 34, 12, cz + 26, glass, { cast: false }); box(g, cx - 34, 0, cz - 26, cx - 33.7, 12, cz + 26, glass, { cast: false }); box(g, cx + 33.7, 0, cz - 26, cx + 34, 12, cz + 26, glass, { cast: false });
  sign(g, 'نمایشگاه خودروهای رویایی 🚗', cx, 15.5, cz - 26.5, 40, 5, { bg: '#b71c1c' }).rotation.y = Math.PI;
  const tables = [];
  for (let i = 0; i < 3; i++) { const tx = cx - 20 + i * 20; const t = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.4, 32), stdMat(0x212121, { m: 0.6, r: 0.2 })); t.position.set(tx, 0.4, cz); g.add(t); tables.push(t); }
  G.vehicles?.showcase(tables, g);
  inter({ pos: new THREE.Vector3(cx, 1, cz - 22), r: 8, label: 'خرید و فروش ماشین 🚗', act: () => G.vehicles.dealer() });
  poi('dealer', 'نمایشگاه ماشین', cx, 0.2, cz - 30);
  anim.push(dt => tables.forEach((t, i) => t.rotation.y += dt * (0.3 + i * 0.1)));
}
// ---------------------------------------------------- money factory
function factory(R) {
  const g = grp(R), cx = 1000, cz = 1000, wm = stdMat(0x607d8b, { r: 0.7, m: 0.3 });
  box(g, cx - 75, 0, cz + 49, cx + 75, 24, cz + 50, wm); box(g, cx - 75, 0, cz - 50, cx - 74, 24, cz + 50, wm); box(g, cx + 74, 0, cz - 50, cx + 75, 24, cz + 50, wm);
  box(g, cx - 75, 0, cz - 50, cx - 20, 24, cz - 49, wm); box(g, cx + 20, 0, cz - 50, cx + 75, 24, cz - 49, wm); box(g, cx - 20, 12, cz - 50, cx + 20, 24, cz - 49, wm);
  for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.BoxGeometry(150, 1, 18), stdMat(0x455a64)); r.position.set(cx, 26, cz - 42 + i * 17); r.rotation.x = 0.35; g.add(r); }
  D.addBox(cx - 75, 24, cz - 50, cx + 75, 26, cz + 50);
  box(g, cx - 75, 0, cz - 50, cx + 75, 0.15, cz + 50, stdMat(0x9e9e9e), { cast: false });
  const chim = []; for (let i = 0; i < 4; i++) chim.push(cyl(g, cx - 60 + i * 40, 24, cz + 35, 3.5, 30, stdMat(0x8d6e63)));
  const rollers = []; for (let i = 0; i < 5; i++) { box(g, cx - 50 + i * 25 - 6, 0, cz - 10, cx - 50 + i * 25 + 6, 6, cz + 10, stdMat(0x37474f)); const r = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 14, 16), mat('chrome')); r.rotation.z = Math.PI / 2; r.position.set(cx - 50 + i * 25, 7.5, cz); g.add(r); rollers.push(r); }
  const N = 60, bills = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 0.8), stdMat(0x2e7d32, { e: 0x1b5e20, ei: 0.3 }), N); g.add(bills); const mt = new THREE.Matrix4();
  box(g, cx - 70, 0, cz + 20, cx + 70, 1.2, cz + 24, stdMat(0x212121));
  sign(g, ['کارخانه پول‌سازی 💸', 'Money Factory'], cx, 32, cz - 51, 50, 10, { fg: '#c8e6c9', glow: '#1b5e20' }).rotation.y = Math.PI;
  inter({ pos: new THREE.Vector3(cx, 1, cz - 44), r: 8, label: 'دفتر مدیریت کارخانه پول 💰', act: () => G.econ.panel('factory') });
  poi('factory', 'کارخانه پول‌سازی', cx, 0.2, cz - 58);
  anim.push(dt => {
    const p = G.player?.pos; if (!p || Math.hypot(p.x - cx, p.z - cz) > 400) return;
    rollers.forEach(r => r.rotation.x += dt * 4);
    const speed = 6 + (G.S.biz.factory || 0) * 0.5; for (let i = 0; i < N; i++) { const x = ((G.time * speed + i * 140 / N) % 140) - 70; mt.makeTranslation(cx + x, 1.5 + Math.floor(i % 3) * 0.6, cz + 22); bills.setMatrixAt(i, mt); } bills.instanceMatrix.needsUpdate = true;
    if (Math.random() < dt * 4) { const c = chim[Math.floor(Math.random() * 4)]; G.particles.cubesBurst(new THREE.Vector3(c.position.x, 55, c.position.z), 2, { colors: [0x43a047, 0x66bb6a], size: [1.2, 0.05, 0.6], flutter: true, speed: 3, life: 6, upMul: 2 }); }
  });
}
// ---------------------------------------------------- contest district
function rapArena(R) {
  const g = grp(R), cx = -100, cz = -1000;
  for (let ring = 0; ring < 6; ring++) { const rr = 44 + ring * 4, h = 1 + ring * 1.6; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; if (Math.abs(a - Math.PI * 1.5) < 0.3) continue; const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; const b = new THREE.Mesh(BOXB(), stdMat(ring % 2 ? 0x424242 : 0x616161)); b.scale.set(10.5, h, 4); b.position.set(x, 0, z); b.rotation.y = -a + Math.PI / 2; b.castShadow = true; g.add(b); D.addBox(x - 3, 0, z - 3, x + 3, h, z + 3); } }
  cyl(g, cx, 0, cz, 14, 1.5, stdMat(0x111111, { m: 0.5, r: 0.3 }));
  for (const s of [-1, 1]) box(g, cx + s * 16 - 2, 0, cz + 10 - 2, cx + s * 16 + 2, 9, cz + 10 + 2, mat('black'));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(15, 0.4, 8, 40), mat('neonPink')); ring.rotation.x = Math.PI / 2; ring.position.set(cx, 1.6, cz); g.add(ring);
  sign(g, ['مرکز مسابقات جهانی رپ 🎤'], cx, 22, cz - 70, 36, 6, { bg: '#000', fg: '#ff4081', glow: '#ff4081' }).rotation.y = Math.PI;
  inter({ pos: new THREE.Vector3(cx, 1.6, cz), r: 9, label: 'ثبت‌نام در نبرد رپ طنز 🎤', act: () => G.mini.rapBattle() });
  D.zones.push({ id: 'rap', name: 'مرکز رپ', min: [cx - 60, 0, cz - 60], max: [cx + 60, 20, cz + 60], music: 'rap', density: 1, cheer: 1 });
  poi('rapCenter', 'مرکز مسابقات رپ', cx, 0.2, cz - 52);
}
function examCenter(R) {
  const g = grp(R), cx = 200, cz = -1000; const covers = [0xc62828, 0x1565c0, 0x2e7d32, 0x6a1b9a, 0xef6c00];
  let y = 0; for (let i = 0; i < 5; i++) { const h = 9; const w = 70 - i * 6, d = 50 - i * 3; const rot = (i % 2 ? 0.08 : -0.06); const b = new THREE.Group(); b.position.set(cx, y, cz); b.rotation.y = rot; g.add(b);
    const cover = new THREE.Mesh(BOXB(), stdMat(covers[i])); cover.scale.set(w, h, d); b.add(cover); const pages = new THREE.Mesh(BOXB(), stdMat(0xfafafa)); pages.scale.set(w - 2, h - 1.4, d + 0.4); pages.position.y = 0.7; b.add(pages); cover.castShadow = true;
    D.addBox(cx - w / 2, y, cz - d / 2, cx + w / 2, y + h, cz + d / 2); y += h; }
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 60, 6), stdMat(0xffd600)); pen.position.set(cx + 42, 28, cz); pen.rotation.z = 0.35; g.add(pen); const tip = new THREE.Mesh(new THREE.ConeGeometry(2.5, 7, 6), stdMat(0xffccbc)); tip.position.set(cx + 52.5, 0.5, cz); tip.rotation.z = Math.PI + 0.35; g.add(tip);
  sign(g, ['مرکز امتحانات غول‌آسا 📚', 'امتحان ۸ میلیارد صفحه‌ای'], cx, y + 10, cz, 50, 10, { fg: '#fff', glow: '#0d47a1' });
  inter({ pos: new THREE.Vector3(cx, 1, cz - 28), r: 9, label: 'ورود به امتحان‌ها و معماها 📝', act: () => G.mini.examMenu() });
  poi('examCenter', 'مرکز امتحانات', cx, 0.2, cz - 34);
}
function puzzleCenter(R) {
  const g = grp(R), cx = 50, cz = -750; const cube = new THREE.Group(); cube.position.set(cx, 22, cz); g.add(cube); const cols = [0xff1744, 0x2979ff, 0x00e676, 0xffea00, 0xff9100, 0xffffff];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const m = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.6, 5.6), stdMat(cols[(x + y * 2 + z * 3 + 9) % 6], { r: 0.3 })); m.position.set(x * 6, y * 6, z * 6); cube.add(m); }
  cyl(g, cx, 0, cz, 6, 8, stdMat(0x263238)); D.addBox(cx - 9, 13, cz - 9, cx + 9, 31, cz + 9);
  anim.push(dt => { cube.rotation.y += dt * 0.3; cube.rotation.x = Math.sin(G.time * 0.4) * 0.3; });
  sign(g, 'مرکز معماهای غول‌آسا 🧩', cx, 4, cz - 8, 14, 2.5, { bg: '#263238' }).rotation.y = Math.PI;
  inter({ pos: new THREE.Vector3(cx, 1, cz - 9), r: 7, label: 'حل معمای غول‌آسا 🧩', act: () => G.mini.puzzleMenu() });
  poi('puzzleCenter', 'مرکز معماها', cx, 0.2, cz - 14);
}
function robotHQ(R) {
  const g = grp(R), cx = 1050, cz = -950;
  cyl(g, cx, 0, cz, 16, 140, stdMat(0x78909c, { m: 0.9, r: 0.3 }), { r2: 9 });
  const rings = []; for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(16 - i * 1.1, 0.6, 8, 40), i % 2 ? mat('neonCyan') : mat('neonPink')); r.rotation.x = Math.PI / 2; r.position.set(cx, 20 + i * 20, cz); g.add(r); rings.push(r); }
  anim.push(dt => rings.forEach((r, i) => r.position.y = 20 + i * 20 + Math.sin(G.time + i) * 2));
  sign(g, 'ستاد شهر ربات‌ها 🤖', cx, 8, cz - 16.5, 18, 3, { bg: '#263238', fg: '#80deea' }).rotation.y = Math.PI;
  poi('robotHQ', 'ستاد ربات‌ها', cx, 0.2, cz - 24);
}
function goldenPalace(R) {
  const g = grp(R), cx = -950, cz = 50, gold = mat('gold');
  box(g, cx - 34, 0, cz - 30, cx + 34, 22, cz + 30, gold);
  for (const [x, z] of [[-30, -26], [30, -26], [-30, 26], [30, 26]]) { cyl(g, cx + x, 0, cz + z, 3, 45, gold); const c = new THREE.Mesh(new THREE.ConeGeometry(3.5, 9, 12), gold); c.position.set(cx + x, 49.5, cz + z); g.add(c); }
  const dm = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12, 0, TAU, 0, Math.PI / 2), gold); dm.position.set(cx, 22, cz); g.add(dm);
  sign(g, 'قصر طلایی 👑', cx, 26, cz - 30.5, 20, 4, { fg: '#fff8e1', glow: '#ff8f00' }).rotation.y = Math.PI;
  inter({ pos: new THREE.Vector3(cx, 1, cz - 33), r: 7, label: 'خزانه قصر طلایی', act: () => G.magic.cast('goldBars', true) });
  poi('goldPalace', 'قصر طلایی', cx, 0.2, cz - 40);
}
function skyTower(R) {
  const g = grp(R), cx = 1050, cz = 50;
  const t = new THREE.InstancedMesh(BOXB(), D.bmat, 1); const tg = BOXB().clone(); tg.userData = {}; t.geometry = tg; t.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion(), new THREE.Vector3(40, 500, 40)));
  t.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([0.55, 0.75, 0.95]), 3); tg.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0.31, 2]), 4)); t.castShadow = true; t.computeBoundingSphere(); g.add(t);
  D.addBox(cx - 20, 4, cz - 20, cx + 20, 500, cz + 20);
  box(g, cx - 28, 500, cz - 28, cx + 28, 501, cz + 28, stdMat(0xcfd8dc));
  const sp = new THREE.Mesh(new THREE.ConeGeometry(4, 80, 8), mat('chrome')); sp.position.set(cx, 541, cz); g.add(sp);
  inter({ pos: new THREE.Vector3(cx, 1, cz - 22), r: 6, label: 'آسانسور برج آسمان (۵۰۰ متر)', act: () => G.ui.elevator('برج آسمان', [{ name: 'همکف', pos: new THREE.Vector3(cx, 0.2, cz - 26) }, { name: 'سکوی دیدبانی ۵۰۰ متری', pos: new THREE.Vector3(cx, 501.2, cz - 22) }]) });
  inter({ pos: new THREE.Vector3(cx, 502, cz - 22), r: 6, label: 'آسانسور (پایین)', act: () => G.ui.elevator('برج آسمان', [{ name: 'همکف', pos: new THREE.Vector3(cx, 0.2, cz - 26) }]) });
  poi('skyTower', 'برج آسمان', cx, 0.2, cz - 26);
}
function nature(R) {
  poi('giantSpot', 'دشت غول‌ها (بیابان)', 0, 0, 2050);
  poi('crystal1', 'کریستال جنگل', -1600, 0, -1000); poi('crystal2', 'کریستال کوهستان', -400, 0, -1750); poi('crystal3', 'کریستال بیابان', 1200, 0, 2100);
  poi('beach', 'ساحل لوکس', 1530, 0, 0);
  for (const k of ['crystal1', 'crystal2', 'crystal3', 'giantSpot', 'beach']) G.pois[k].y = D.heightAt(G.pois[k].x, G.pois[k].z) + 0.5;
}
