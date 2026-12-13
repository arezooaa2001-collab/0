// Preview for src/models/buildings.js. Query: v=<builder>&seed=&cam=over|tp|x,y,z&look=x,y,z&debug=1&night=1&t=sec&az=&el=&dist=
import * as THREE from 'three';
import * as B from '../../src/models/buildings.js';
import { shaderTime } from '../../src/core/materials.js';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true });
renderer.setSize(innerWidth, innerHeight, false); renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
const night = q.get('night') === '1';
const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x0b1530 : 0x9fd4f2);
scene.add(new THREE.HemisphereLight(night ? 0x3a4a80 : 0xcfe9ff, night ? 0x1a1a22 : 0x8a7a5a, night ? 0.5 : 1.2));
const sun = new THREE.DirectionalLight(night ? 0x8090c0 : 0xfff2d8, night ? 0.4 : 2.6); sun.position.set(30, 50, 25); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 150 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: q.get('ground') ? +q.get('ground') : 0xd9c89a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
if (q.get('sea')) { const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2a9fc0, roughness: 0.2, transparent: true, opacity: 0.85 })); sea.rotation.x = -Math.PI / 2; sea.position.y = +q.get('sea'); scene.add(sea); if (q.get('sea') < 0) ground.position.y = -8; }
const camera = new THREE.PerspectiveCamera(+(q.get('fov') || 50), innerWidth / innerHeight, 0.1, 600);

document.fonts.load('900 40px Vazirmatn').then(main);
function main() {
const v = q.get('v') || 'house'; const seed = +(q.get('seed') || 1);
const results = [];
function add(res, x = 0, z = 0, ry = 0) { res.group.position.set(x, 0, z); res.group.rotation.y = ry; scene.add(res.group); results.push({ res, x, z, ry }); return res; }
const args = q.get('args') ? JSON.parse(q.get('args')) : undefined;
if (v === 'houses') { let i = 0; for (let gz = 0; gz < 3; gz++) for (let gx = 0; gx < 3; gx++) add(B.house({ seed: seed + i++ }), (gx - 1) * 10, (gz - 1) * 10); }
else if (v === 'props') {
  const list = [['lampPost'], ['well'], ['fountain'], ['bench'], ['crateStack', 3], ['fence', 6], ['signpost', ['بازار', 'بندر', 'فانوس دریایی']], ['flagPole', 0xd1442f], ['cart'], ['barrelGroup', 4], ['stairs', { width: 3, height: 2, run: 4 }], ['stoneWall', 6, 1.2], ['bridge', 8]];
  list.forEach((it, i) => { const f = B[it[0]]; if (!f) return; add(f(...it.slice(1)), (i % 5 - 2) * 9, (Math.floor(i / 5) - 1) * 9); });
}
else if (v === 'isl') {
  const list = [['totem'], ['ruinColumn', 3], ['campfireRing'], ['hut'], ['igloo'], ['shipwreck', { seed: 2, size: 0.6 }]];
  list.forEach((it, i) => { const f = B[it[0]]; if (!f) return; add(f(...it.slice(1)), (i % 3 - 1) * 12, (Math.floor(i / 3) - 0.5) * 12); });
}
else if (v === 'caves') { ['rock', 'crystal', 'skull', 'waterfall'].forEach((s, i) => add(B.caveEntrance({ style: s }), (i - 1.5) * 13, 0)); }
else if (v === 'stalls') { ['fruit', 'fish', 'fabric', 'pottery', 'spice'].forEach((s, i) => add(B.stall(s), (i - 2) * 4.5, 0)); }
else { const f = B[v]; add(args !== undefined ? f(args) : f({ seed })); }

// debug colliders
if (q.get('debug')) {
  for (const { res } of results) {
    const g = new THREE.Group(); g.position.copy(res.group.position); g.rotation.copy(res.group.rotation); scene.add(g);
    for (const c of res.colliders) {
      const col = c.id ? 0xff2020 : c.walk ? 0x20ff40 : 0xffee00;
      let geo; if (c.type === 'box') geo = new THREE.BoxGeometry(c.w, c.h, c.d); else geo = new THREE.CylinderGeometry(c.r, c.r, c.h, 12);
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.8 }));
      ls.position.set(c.x, c.type === 'box' ? c.y : c.y + c.h / 2, c.z); ls.rotation.y = c.rot || 0; ls.renderOrder = 10; g.add(ls);
    }
    for (const d of res.doors) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0xff00ff, depthTest: false })); m.position.set(d.x, d.y + 0.3, d.z); m.renderOrder = 11; g.add(m); }
    for (const [n, s] of Object.entries(res.spots)) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6), new THREE.MeshBasicMaterial({ color: 0x00ffff, depthTest: false })); m.position.set(s.x, s.y + 0.3, s.z); m.renderOrder = 11; g.add(m); }
  }
}
if (night) for (const { res } of results) { if (res.group.userData.beam) { res.group.userData.beam.visible = true; res.group.userData.beam.rotation.y = 0.6; } if (res.group.userData.lamp) res.group.userData.lamp.emissiveIntensity = res.group.userData.lamp.userData.nightIntensity; for (const m of res.group.userData.nightMats || []) m.emissiveIntensity = m.userData.nightIntensity; for (const l of res.lights.slice(0, 4)) { const pl = new THREE.PointLight(l.color, 8 * l.intensity, 14, 1.6); pl.position.set(l.x, l.y, l.z).applyMatrix4(res.group.matrixWorld); scene.add(pl); } }
// camera
scene.updateMatrixWorld(true);
const box = new THREE.Box3(); for (const { res } of results) res.group.traverseVisible((o) => { if (o.isMesh) box.expandByObject(o); });
const ctr = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
const cam = q.get('cam') || 'over';
if (cam === 'over') { const az = +(q.get('az') ?? 35) * Math.PI / 180, el = +(q.get('el') ?? 28) * Math.PI / 180; const d = (q.get('dist') ? +q.get('dist') : Math.max(size.x, size.y * 1.3, size.z) * 1.25 + 4);
  camera.position.set(ctr.x + Math.sin(az) * Math.cos(el) * d, ctr.y + Math.sin(el) * d, ctr.z + Math.cos(az) * Math.cos(el) * d); camera.lookAt(ctr); }
else { const p = cam.split(',').map(Number); camera.position.set(p[0], p[1], p[2]); const l = (q.get('look') || '0,1.5,0').split(',').map(Number); camera.lookAt(l[0], l[1], l[2]); }
const t = +(q.get('t') || 1); shaderTime.value = t;
for (const { res } of results) if (res.group.userData.setDoorOpen && q.get('open')) res.group.userData.setDoorOpen(+q.get('open'));
let frames = 0; let tris = 0;
function loop() { renderer.render(scene, camera); if (frames === 0) tris = renderer.info.render.triangles; if (++frames < 3) requestAnimationFrame(loop); else {
  let meshes = 0; for (const { res } of results) res.group.traverse((o) => { if (o.isMesh) meshes++; });
  console.log(`v=${v} meshes=${meshes} calls=${renderer.info.render.calls} tris=${tris} colliders=${results.reduce((a, r) => a + r.res.colliders.length, 0)} size=${size.toArray().map((x) => x.toFixed(1))}`);
  for (const { res } of results) { if (q.get('dump')) console.log(JSON.stringify({ doors: res.doors, spots: res.spots, lights: res.lights.length })); }
  window.__ready = true; } }
loop();
}
