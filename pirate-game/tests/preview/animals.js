// Preview for src/models/animals.js
// ?a=<creature>&s=<state>&times=0.5,1,1.5&yaws=0.6,2&pitch=0.2&d=<dist>&cols=3&opt=<json>&speed=0
import * as THREE from 'three';
import * as A from '../../src/models/animals.js';
import { shaderTime } from '../../src/core/materials.js';
import { rng } from '../../src/core/util.js';
Math.random = rng(+(new URLSearchParams(location.search).get('seed') || 7));

const q = new URLSearchParams(location.search);
const which = q.get('a') || 'parrot';
const state = q.get('s');
const times = (q.get('times') || q.get('t') || '1.5').split(',').map(Number);
const yaws = (q.get('yaws') || '0.6').split(',').map(Number);
const pitch = +(q.get('pitch') ?? 0.18);
const opt = q.get('opt') ? JSON.parse(q.get('opt')) : undefined;
const speed = +(q.get('speed') || 0);
const water = q.get('water') === '1';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = q.get('shadow') !== '0';
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.get('bg') ? +q.get('bg') : 0x9fd3f0);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x8a7a5a, 1.4));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(4, 8, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun); scene.add(sun.target);
if (q.get('night') === '1') scene.background = new THREE.Color(0x0b1430);

// creature registry: [factory, focus size, focus center y]
const R = {
  parrot: () => [new A.Parrot(opt), 0.45, 0.16],
  gulls: () => [new A.GullFlock(opt ?? 8), 90, 22],
  gull: () => { const f = new A.GullFlock(1); return [f, 2.2, 0, f]; },
  dolphin: () => [new A.Dolphin(opt), 5, 0.3],
  whale: () => [new A.Whale(), 26, 0],
  turtle: () => [new A.Turtle(opt), 1.6, 0.25],
  crab: () => [new A.Crab(opt), 0.8, 0.12],
  monkey: () => [new A.Monkey(opt), 1.3, 0.45],
  penguin: () => [new A.Penguin(), 1.0, 0.32],
  school: () => [new A.FishSchool(opt), 14, 0],
  fish: () => { const g = new THREE.Group(); const kinds = (q.get('kinds') || 'sardine,mackerel,snapper,tuna,swordfish,goldfish,eel,puffer,clownfish,squid,salmon,lobster,boot,rainbowFish').split(','); kinds.forEach((k, i) => { const f = A.fishModel(k); f.position.set(((i % 4) - 1.5) * 1.5, 2.4 - Math.floor(i / 4) * 1.0, 0); f.rotation.y = Math.PI / 2; g.add(f); }); return [{ group: g, update() {} }, 6.5, 0.9]; },
  cat: () => [new A.Cat(opt), 0.9, 0.18],
  octopus: () => [new A.OctopusBoss(), 30, 3],
  jelly: () => [new A.Jellyfish(opt ?? 0x7fd8ff), 1.4, 0],
  butterflies: () => [new A.Butterflies(opt ?? 10, +(q.get('area') || 4)), 9, 1.2],
  skeleton: () => [new A.Skeleton(opt), 2.0, 0.75],
  chicken: () => [new A.Chicken(opt), 0.8, 0.22],
  goat: () => [new A.Goat(opt), 1.8, 0.5],
};
const [obj, size, cy] = R[which]();
scene.add(obj.group);
for (const cb of ['onSlam', 'onSplash', 'onSpout', 'onThrow', 'onDone']) obj[cb] = (p, b) => console.log(cb, 't=' + (window.__simT || 0).toFixed(2), p && p.toArray ? p.toArray().map((n) => n.toFixed(1)).join(',') : '', b ?? '');
if (state && obj.setState) obj.setState(state);
if (q.get('moving') && obj.setMoving) obj.setMoving(q.get('moving') === '1');
if (q.get('talk') === '1') obj.talking = true;
if (q.get('still') === '1') { obj.nextLook = 1e9; obj.nextAct = 1e9; }
if (q.get('lod') === '1' && obj.setLOD) obj.setLOD(true);

// ground or water plane
if (water) {
  const w = new THREE.Mesh(new THREE.PlaneGeometry(size * 8, size * 8), new THREE.MeshStandardMaterial({ color: 0x2a8fc0, transparent: true, opacity: 0.55, roughness: 0.2 }));
  w.rotation.x = -Math.PI / 2; scene.add(w);
} else if (q.get('ground') !== '0') {
  const g = new THREE.Mesh(new THREE.CircleGeometry(size * 2, 32), new THREE.MeshStandardMaterial({ color: 0xe9d6a5, roughness: 1 }));
  g.rotation.x = -Math.PI / 2; g.position.y = q.get('perch') === '1' ? -0.03 : 0; g.receiveShadow = true; scene.add(g);
}
if (q.get('perch') === '1') { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.4, 10), new THREE.MeshStandardMaterial({ color: 0x8a5a2b })); p.rotation.z = Math.PI / 2; p.position.y = -0.013; scene.add(p); }

const camera = new THREE.PerspectiveCamera(+(q.get('fov') || 35), 1, size * 0.01, size * 50);
const dist = +(q.get('d') || size * 2.0);
const cyv = +(q.get('cy') ?? cy);
const tiles = [];
for (const t of times) for (const y of yaws) tiles.push({ t, y });
const cols = +(q.get('cols') || Math.min(tiles.length, Math.ceil(Math.sqrt(tiles.length * 1.6))));
const rows = Math.ceil(tiles.length / cols);
const W = innerWidth, H = innerHeight; const tw = Math.floor(W / cols), th = Math.floor(H / rows);
const ui = document.getElementById('ui');
const target = new THREE.Vector3(+(q.get('tx') || 0), 0, +(q.get('tz') || 0));
if (q.get('attack')) obj.__attackAt = +q.get('attack');

let simT = 0; const dt = 1 / 30;
function stepTo(t) {
  while (simT < t - 1e-6) {
    simT += dt; shaderTime.value = simT; window.__simT = simT;
    if (obj.__attackAt !== undefined && simT >= obj.__attackAt && !obj.__attacked) { obj.__attacked = true; obj.attack(new THREE.Vector3(+(q.get('ax') || 0), 0, +(q.get('az') || 18))); }
    if (q.get('stateAt') && simT >= +q.get('stateAt').split(':')[0] && !obj.__st) { obj.__st = true; obj.setState(q.get('stateAt').split(':')[1]); }
    if (q.get('hitAt') && simT >= +q.get('hitAt') && !obj.__hit) { obj.__hit = true; obj.setState('hit'); }
    if (q.get('scatterAt') && simT >= +q.get('scatterAt') && !obj.__sc) { obj.__sc = true; obj.scatter(); }
    obj.update(dt, speed);
  }
}
tiles.forEach((tile, i) => {
  stepTo(tile.t);
  if (q.get('fixbody')) { obj.body.position.set(0, +q.get('fixbody'), 0); obj.body.rotation.set(0, 0, 0); }
  let cyT = cyv;
  if (q.get('follow') && (obj.gulls || obj.b)) { const gp = obj.gulls ? obj.gulls[+q.get('follow') - 1].pos : obj.b[+q.get('follow') - 1].prev; target.set(gp.x, 0, gp.z); cyT = gp.y; }
  const cx = i % cols, ry = Math.floor(i / cols);
  const x = cx * tw, y = H - (ry + 1) * th;
  renderer.setViewport(x, y, tw, th); renderer.setScissor(x, y, tw, th);
  camera.aspect = tw / th; camera.updateProjectionMatrix();
  camera.position.set(target.x + Math.sin(tile.y) * Math.cos(pitch) * dist, cyT + Math.sin(pitch) * dist, target.z + Math.cos(tile.y) * Math.cos(pitch) * dist);
  camera.lookAt(target.x, cyT, target.z);
  sun.target.position.set(0, cyv, 0); sun.position.set(size * 2, cyv + size * 4, size * 3); sun.shadow.camera.left = sun.shadow.camera.bottom = -size; sun.shadow.camera.right = sun.shadow.camera.top = size; sun.shadow.camera.far = size * 12; sun.shadow.camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  if (q.get('log')) console.log('t', tile.t, q.get('log').split(',').map((k) => k + '=' + (typeof obj[k] === 'number' ? obj[k].toFixed(2) : obj[k])).join(' '));
  const d = document.createElement('div'); d.textContent = `t=${tile.t} yaw=${tile.y}`; d.style.cssText = `position:fixed;left:${x + 4}px;top:${(ry) * th + 2}px;color:#000;font:12px monospace;direction:ltr;background:rgba(255,255,255,.6);padding:1px 3px`; ui.appendChild(d);
});
let tris = 0, calls = 0; obj.group.traverse((o) => { if (o.isMesh && o.visible) { calls++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
console.log(`${which}: meshes=${calls} tris=${Math.round(tris)}`);
if (obj.tentacleTips) console.log('tips', obj.tentacleTips().map((v) => v.toArray().map((n) => n.toFixed(1)).join(',')).join(' | '));
window.__ready = true;
