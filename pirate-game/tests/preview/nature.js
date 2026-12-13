// Preview: nature kinds. ?view=garden|kind|inst|lod &k=palm &t=time &seeds=3 &opts={json}
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { KINDS, makeVariant, lowVariant, variantMesh, instanced } from '../../src/models/nature.js';
import { shaderTime } from '../../src/core/materials.js';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'garden';
const T = +(q.get('t') || 0);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true });
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = q.get('shadow') !== '0'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const night = q.get('night') === '1';
scene.background = new THREE.Color(night ? 0x0b1530 : 0x9fd3f5);
scene.fog = new THREE.Fog(scene.background, 120, 400);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 2000);
scene.add(new THREE.HemisphereLight(night ? 0x334477 : 0xcfe8ff, night ? 0x111122 : 0x6a5a3a, night ? 0.5 : 1.3));
const sun = new THREE.DirectionalLight(night ? 0x8899ff : 0xfff2dc, night ? 0.4 : 2.6); sun.position.set(30, 50, 25); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.far = 200; scene.add(sun); scene.add(sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80000, 3000), new THREE.MeshStandardMaterial({ color: q.get('ground') ? +q.get('ground') : 0xe8d6a8, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.x = 30000; ground.receiveShadow = true; scene.add(ground);
shaderTime.value = T;

const opts = q.get('opts') ? JSON.parse(q.get('opts')) : {};
const label = [];
let triTotal = 0;
if (view === 'garden') {
  const kinds = q.get('kinds') ? q.get('kinds').split(',') : KINDS;
  const seeds = +(q.get('seeds') || 2);
  const cols = +(q.get('cols') || 7); const sp = +(q.get('sp') || 9);
  kinds.forEach((k, i) => {
    for (let s = 0; s < seeds; s++) {
      const o = { ...opts };
      if (k === 'rock' || k === 'boulder') o.style = ['beach', 'cliff', 'volcanic', 'ice', 'moss'][(s + i) % 5];
      if (k === 'coral') o.type = ['brain', 'branch', 'fan', 'tube'][s % 4];
      if (k === 'bush' && s % 2) o.flowers = true;
      if (k === 'pine' && s % 2) o.snow = true;
      if (k === 'mushroom' && s % 2) o.glow = true;
      const m = variantMesh(k, s + 1, o);
      const cx = (i % cols) - (cols - 1) / 2, cz = Math.floor(i / cols);
      m.position.set(cx * sp + (s - (seeds - 1) / 2) * sp * 0.38, 0, cz * sp * 1.1);
      scene.add(m); triTotal += m.userData.variant.tris; label.push(`${k}#${s + 1}:${m.userData.variant.tris}`);
    }
  });
  const rows = Math.ceil(kinds.length / cols);
  const cx = +(q.get('cx') || 0), cz = +(q.get('cz') || rows * sp * 0.55);
  camera.position.set(cx, +(q.get('cy') || 38), cz + +(q.get('dist') || 70)); camera.lookAt(cx, 0, cz);
} else if (view === 'kind') {
  const k = q.get('k') || 'palm'; const seeds = +(q.get('seeds') || 4); const sp = +(q.get('sp') || 8);
  for (let s = 0; s < seeds; s++) {
    const o = { ...opts };
    const m = variantMesh(k, (+q.get('s0') || 1) + s, o, q.get('lod') === '1');
    m.position.set((s - (seeds - 1) / 2) * sp, 0, 0); scene.add(m); triTotal += m.userData.variant ? m.userData.variant.tris : 0;
    label.push(`${k}#${s}:${m.userData.variant ? m.userData.variant.tris : 0}`);
  }
  const h = +(q.get('h') || 6);
  camera.position.set(0, +(q.get('cy') || h * 0.8), +(q.get('dist') || 26)); camera.lookAt(0, +(q.get('ly') || h * 0.45), 0);
} else if (view === 'lod') {
  const kinds = (q.get('kinds') || 'palm,bananaTree,jungleTree,pine,bush,cactus,mushroom,rock,boulder,iceCrystal,crystal,driftwood,bamboo,lavaRock,deadTree,flowerTree').split(',');
  kinds.forEach((k, i) => {
    const hi = variantMesh(k, 3, {}), lo = variantMesh(k, 3, {}, true);
    const x = (i % 8 - 3.5) * 10, z = Math.floor(i / 8) * 22;
    hi.position.set(x - 2.2, 0, z); lo.position.set(x + 2.2, 0, z); scene.add(hi, lo);
    label.push(`${k}: hi ${hi.userData.variant.tris} lo ${lo.userData.variant.tris}`);
  });
  camera.position.set(0, 30, 70); camera.lookAt(0, 0, 14);
} else if (view === 'inst') {
  const n = +(q.get('n') || 200); const k = q.get('k') || 'palm';
  const mats = []; const variants = [];
  for (let s = 1; s <= 4; s++) variants.push({ v: makeVariant(k, s, opts), m: [] });
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, d = Math.sqrt(i + 1) * 5.0;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.3), new THREE.Vector3().setScalar(0.85 + ((i * 37) % 10) / 30));
    variants[i % 4].m.push(m); mats.push(m);
  }
  let calls = 0;
  for (const v of variants) { const g = instanced(v.v, v.m); scene.add(g); calls += g.children.length; triTotal += v.v.tris * v.m.length; }
  label.push(`instances ${n}, draw groups ${calls}`);
  camera.position.set(0, 35, 95); camera.lookAt(0, 4, 0);
}

if (q.get('normals') === '1') scene.overrideMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
let sheet = null;
if (view === 'sheet') {
  scene.fog = null;
  const kinds = q.get('kinds') ? q.get('kinds').split(',') : KINDS;
  const seeds = +(q.get('seeds') || 3); const cols = +(q.get('cols') || 5); const rows = Math.ceil(kinds.length / cols);
  const lodMode = q.get('lod') === '1';
  sheet = [];
  kinds.forEach((k, i) => {
    const vs = []; let maxR = 0, maxH = 0;
    for (let s = 0; s < seeds; s++) {
      const o = { ...opts };
      if (k === 'rock' || k === 'boulder') o.style = ['beach', 'cliff', 'volcanic', 'ice', 'moss'][s % 5];
      if (k === 'coral') o.type = ['brain', 'branch', 'fan', 'tube'][s % 4];
      if (k === 'bush' && s % 2) o.flowers = true;
      if (k === 'pine' && s % 2) o.snow = true;
      if (k === 'mushroom' && s % 2) o.glow = true;
      const m = variantMesh(k, s + 1 + (+q.get('s0') || 0), o, lodMode); const v = m.userData.variant;
      if (!v) continue;
      vs.push(m); maxR = Math.max(maxR, v.radius); maxH = Math.max(maxH, v.height); triTotal += v.tris; label.push(`${k}#${s + 1}:${v.tris}`);
    }
    const base = new THREE.Vector3(i * 1500, 0, 0); const sp = Math.max(maxR * 2.1, maxH * 0.7);
    vs.forEach((m, j) => { m.position.set(base.x + (j - (vs.length - 1) / 2) * sp, 0, 0); scene.add(m); });
    const width = sp * vs.length; const fit = Math.max(width * 0.62, maxH * 1.25);
    sheet.push({ k, base, maxH, fit, tris: vs.map((m) => m.userData.variant.tris).join('/') });
  });
  const W = innerWidth, H = innerHeight; const cw = W / cols, ch = H / rows;
  sheet.forEach((c, i) => {
    c.vp = [(i % cols) * cw, H - (Math.floor(i / cols) + 1) * ch, cw, ch];
    const d = document.createElement('div'); d.textContent = `${c.k} (${c.tris})`;
    d.style.cssText = `position:fixed;left:${(i % cols) * cw + 6}px;top:${Math.floor(i / cols) * ch + 4}px;color:#123;font:bold 13px sans-serif;direction:ltr;background:rgba(255,255,255,.6);padding:1px 4px;border-radius:3px`;
    document.body.appendChild(d);
  });
  sheet.cam = new THREE.PerspectiveCamera(35, cw / ch, 0.05, 3000);
}
let composer = null;
if (q.get('bloom') === '1') {
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.32, 0.55, 0.88)); composer.addPass(new OutputPass());
}
console.log('tris total', triTotal, '|', label.join(' '));
let frames = 0;
function loop() {
  if (q.get('anim') === '1') shaderTime.value += 1 / 30;
  if (sheet) {
    renderer.setScissorTest(true); const cam = sheet.cam;
    for (const c of sheet) {
      renderer.setViewport(...c.vp); renderer.setScissor(...c.vp);
      const dist = c.fit / (2 * Math.tan((35 * Math.PI) / 360)) * 1.05;
      cam.position.set(c.base.x, c.maxH * 0.5 + dist * 0.42, dist); cam.lookAt(c.base.x, c.maxH * 0.38, 0);
      sun.position.set(c.base.x + 30, 50, 25); sun.target.position.copy(c.base); sun.target.updateMatrixWorld();
      renderer.render(scene, cam);
    }
  } else if (composer) composer.render(); else renderer.render(scene, camera);
  if (++frames >= 3) { window.__ready = true; return; }
  requestAnimationFrame(loop);
}
loop();
