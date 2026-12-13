import * as THREE from 'three';
import { Renderer } from './fx/post.js';
import { Sky } from './env/sky.js';
import { Ocean } from './env/ocean.js';
import { Terrain } from './world/terrain.js';
import { ISLANDS } from './world/data.js';
import { setAnisotropy } from './core/textures.js';
import { ShipModel } from './models/ship.js';
import { shaderTime } from './core/materials.js';

const canvas = document.getElementById('game');
const R = new Renderer(canvas);
setAnisotropy(R.maxAnisotropy);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 5000);
R.setup(scene, camera);
const islands = ISLANDS.map((i) => ({ ...i }));
const terrain = new Terrain(islands);
let t0 = performance.now();
terrain.precompute();
console.log('precompute', performance.now() - t0); t0 = performance.now();
terrain.buildDepthTexture(1024);
console.log('depth', performance.now() - t0);
for (const isl of islands) scene.add(terrain.buildMesh(isl, 0));
const sky = new Sky(scene);
const ocean = new Ocean(scene, terrain, 224);
const params = new URLSearchParams(location.search);
sky.hour = parseFloat(params.get('hour') || '10');
const weather = { rain: 0, storm: parseFloat(params.get('storm') || '0'), cloud: 0.4, fog: 0 };
sky.weather = weather;
const cx = parseFloat(params.get('x') || '0'), cz = parseFloat(params.get('z') || '120');
camera.position.set(cx, parseFloat(params.get('y') || '30'), cz);
camera.lookAt(parseFloat(params.get('lx') || '0'), 0, parseFloat(params.get('lz') || '420'));
const ships = [];
if (params.get('ships')) {
  const types = params.get('ships').split(',');
  types.forEach((t, i) => { const s = new ShipModel(t, { hull: ['natural','red','navy','green','black','teal'][i%6], sail: ['cream','white','red','striped','blue','cream'][i%6], figure: ['none','mermaid','lion','dolphin','eagle','dragon'][i%6], flag: ['skull','swords','anchor','parrot','star','sun'][i%6] }); s.group.position.set(i * 40 - (types.length-1)*20, 0, 0); s.group.rotation.y = parseFloat(params.get('rot')||'0.9'); scene.add(s.group); ships.push(s); });
}
document.getElementById('loading').style.display = 'none';
let last = performance.now();
function frame() {
  const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  sky.update(0, camera.position, camera, new THREE.Vector2(1, 0), R.q);
  ocean.update(dt, camera, sky, weather);
  shaderTime.value += dt;
  for (const s of ships) { s.update(dt, { sailLevel: 1, windSide: 0.5, windPower: 0.8, night: sky.night, windLocalAngle: -1.2 }); s.group.position.y = ocean.heightAt(s.group.position.x, s.group.position.z) - 0.3; }
  R.render(dt);
  requestAnimationFrame(frame);
}
frame();
window.__ready = true;
window.__dbg = { ships, ocean, camera, scene, THREE };
if (params.get('box')) { const b = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial({ color: 0xff0000 })); b.position.set(-12, -2.5, 0); scene.add(b); }
