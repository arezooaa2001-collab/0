// Preview: props & effects. ?view=sheet&set=props|items|chests|fx  |  ?view=vista  |  ?view=scene
// common: t=<seconds simulated>, bloom=1, cols=N, cam=x,y,z (vista), only=name1,name2
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as P from '../../src/models/props.js';
import { variantMesh } from '../../src/models/nature.js';
import { shaderTime } from '../../src/core/materials.js';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'sheet';
const set = q.get('set') || 'props';
const T = +(q.get('t') || 1.2);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true });
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = q.get('shadow') !== '0'; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const night = q.get('night') === '1';
scene.background = new THREE.Color(night ? 0x0b1530 : 0x9fd3f5);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 5000);
scene.add(new THREE.HemisphereLight(night ? 0x334477 : 0xcfe8ff, night ? 0x111122 : 0x6a5a3a, night ? 0.5 : 1.3));
const sun = new THREE.DirectionalLight(night ? 0x8899ff : 0xfff2dc, night ? 0.4 : 2.6); sun.position.set(30, 50, 25); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; scene.add(sun); scene.add(sun.target);
shaderTime.value = T;
const updaters = [];
const addU = (fn) => { if (fn) updaters.push(fn); };
const info = [];

function entries() {
  if (set === 'items') return P.ITEM_MODEL_IDS.concat(['unknownThing']).map((id) => ({ name: id, make: () => P.itemModel(id) }));
  if (set === 'chests') {
    const out = [];
    for (const kind of ['wood', 'gold', 'sunken']) for (const t of [0, 0.5, 1]) out.push({ name: `${kind} ${t}`, make: () => { const c = P.treasureChest({ kind }); c.setOpen(t); return c.group; } });
    return out;
  }
  if (set === 'fx') return [
    { name: 'waterfall', make: () => { const w = P.waterfall({ height: 24, width: 10 }); addU(w.update); const g = new THREE.Group(); g.add(w.group); const cliff = new THREE.Mesh(new THREE.BoxGeometry(30, 24, 10), new THREE.MeshStandardMaterial({ color: 0x7c8a6a })); cliff.position.set(0, 12, -5); g.add(cliff); const pool = new THREE.Mesh(new THREE.CircleGeometry(14, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a8fb0, roughness: 0.2 })); pool.position.set(0, 0.02, 6); g.add(pool); return g; } },
    { name: 'lavaFlow', make: () => { const l = P.lavaFlow({ points: [new THREE.Vector3(0, 3, 0), new THREE.Vector3(2, 2, 8), new THREE.Vector3(-1, 1, 16), new THREE.Vector3(1, 0, 24)], width: 3.5 }); addU(l.update); return l.mesh; } },
    { name: 'whirlpool', make: () => { const w = P.whirlpool(30); addU(w.update); const g = new THREE.Group(); const sea = new THREE.Mesh(new THREE.CircleGeometry(45, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f7fa8, roughness: 0.3 })); g.add(sea, w.mesh); return g; } },
    { name: 'sparkleMarker', make: () => { const m = P.sparkleMarker(); addU((dt) => m.update(dt, camera)); return m.group; } },
    { name: 'campfire', make: () => { const c = P.campfire(); addU(c.userData.update); return c; } },
    { name: 'lightning', make: () => { const g = new THREE.Group(); const l = P.lightningBolt(3); l.setIntensity(1); g.add(l.mesh); return g; } },
    { name: 'godRays', make: () => { const g = P.godRays(); addU(g.update); return g.group; } },
    { name: 'mapPieces', make: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = P.mapPiece(i); m.position.set(m.userData.offsetX * 1.25, 0.5, 0); m.rotation.x = -0.6; g.add(m); } return g; } },
  ];
  return [
    { name: 'coin', make: () => { const g = new THREE.Group(); const c = P.coin(); c.rotation.x = 1.1; c.position.y = 0.11; g.add(c); return g; } },
    { name: 'coinPile 30', make: () => P.coinPile(30) },
    { name: 'messageBottle', make: () => P.messageBottle() },
    { name: 'floatingCrate', make: () => P.floatingCrate() },
    { name: 'floatingBarrel', make: () => P.floatingBarrel() },
    { name: 'lootBundle', make: () => P.lootBundle() },
    { name: 'digMound', make: () => P.digMound() },
    { name: 'digHole', make: () => P.digHole() },
    { name: 'xMarkDecal', make: () => P.xMarkDecal() },
    { name: 'cannonBalls', make: () => { const g = new THREE.Group(); ['normal', 'chain', 'color'].forEach((k, i) => { const b = P.cannonBall(k); b.position.set((i - 1) * 0.6, 0.16, 0); g.add(b); }); return g; } },
    { name: 'bobber', make: () => P.bobber() },
    { name: 'campfire', make: () => { const c = P.campfire(); addU(c.userData.update); return c; } },
    { name: 'shovel', make: () => { const s = P.shovel(); s.rotation.z = 0.25; return s; } },
    { name: 'whiteFlag', make: () => { const f = P.whiteFlag(); addU(f.userData.update); return f; } },
    { name: 'beachUmbrella', make: () => P.beachUmbrella() },
    { name: 'rowboatSmall', make: () => P.rowboatSmall() },
    { name: 'rowboat side', make: () => { const b = P.rowboatSmall(); b.rotation.y = 2.2; return b; } },
    { name: 'anchorBuoy', make: () => { const b = P.anchorBuoy(); addU(b.userData.update); return b; } },
    { name: 'anchorBuoy green', make: () => P.anchorBuoy(0x2fbf71) },
    { name: 'mapPiece 1', make: () => { const m = P.mapPiece(1); m.rotation.x = -0.9; m.position.y = 0.4; return m; } },
    { name: 'fishingLine', make: () => { const g = new THREE.Group(); const l = P.fishingLine(); l.userData.set(new THREE.Vector3(-1, 1.5, 0), new THREE.Vector3(1, 0.1, 0), 0.4); const b = P.bobber(); b.position.set(1, 0, 0); g.add(l, b); return g; } },
  ];
}

let cells = null;
const only = q.get('only') ? q.get('only').split(',') : null;
if (view === 'sheet') {
  const list = entries().filter((e) => !only || only.includes(e.name));
  const cols = +(q.get('cols') || Math.ceil(Math.sqrt(list.length * 1.6))); const rows = Math.ceil(list.length / cols);
  const W = innerWidth, H = innerHeight; const cw = W / cols, ch = H / rows;
  cells = [];
  list.forEach((e, i) => {
    const base = new THREE.Vector3(i * 400, 0, 0);
    const obj = e.make(); obj.position.add(base); scene.add(obj);
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj); const sph = box.getBoundingSphere(new THREE.Sphere());
    const ground = new THREE.Mesh(new THREE.CircleGeometry(Math.max(2, sph.radius * 3), 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: set === 'items' ? 0xc9a77a : 0xe8d6a8, roughness: 1 }));
    ground.position.copy(base); ground.position.y = -0.001; ground.receiveShadow = true; scene.add(ground);
    let tris = 0; obj.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    const size = box.getSize(new THREE.Vector3());
    cells.push({ name: e.name, sph, vp: [(i % cols) * cw, H - (Math.floor(i / cols) + 1) * ch, cw, ch], base });
    info.push(`${e.name}: ${Math.round(tris)} tris, size ${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}`);
    const d = document.createElement('div'); d.textContent = `${e.name} (${Math.round(tris)})`;
    d.style.cssText = `position:fixed;left:${(i % cols) * cw + 6}px;top:${Math.floor(i / cols) * ch + 4}px;color:#123;font:bold 12px sans-serif;direction:ltr;background:rgba(255,255,255,.6);padding:1px 4px;border-radius:3px`;
    document.body.appendChild(d);
  });
  cells.cam = new THREE.PerspectiveCamera(35, cw / ch, 0.02, 5000);
} else if (view === 'vista') {
  // sea, island, storm wall, rainbow, lightning, whirlpool
  scene.background = new THREE.Color(0x8fc6e8); scene.fog = new THREE.Fog(0x8fc6e8, +(q.get('fognear') || 300), +(q.get('fogfar') || 1600));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f86b5, roughness: 0.25, metalness: 0.1 })); scene.add(sea);
  const sw = P.stormWall({ radius: 260, height: 170 }); sw.group.position.set(0, 0, -520); scene.add(sw.group); addU(sw.update);
  if (q.get('open')) sw.setOpen(+q.get('open'));
  sw.setHaze(scene.fog.color); if (q.get('swpos')) sw.group.position.set(...q.get('swpos').split(',').map(Number));
  if (q.get('swhide')) q.get('swhide').split(',').forEach((i) => { sw.group.children[+i].visible = false; });
  if (q.get('only') === 'storm') { scene.children.forEach((o) => { if (o !== sw.group && !o.isLight && o !== sea) o.visible = false; }); }
  const rb = P.rainbow(); rb.mesh.position.set(200, -40, -900); rb.mesh.rotation.y = -0.3; rb.setAlpha(+(q.get('rain') || 1)); scene.add(rb.mesh);
  const lb = P.lightningBolt(5); lb.mesh.position.set(-150, 0, -300); lb.setIntensity(1); scene.add(lb.mesh);
  const wp = P.whirlpool(35); wp.mesh.position.set(60, 0, -120); scene.add(wp.mesh); addU(wp.update);
  const island = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1), new THREE.MeshStandardMaterial({ color: 0xe8d6a8 })); island.position.set(-120, -2, -80); scene.add(island);
  const palm = variantMesh('palm', 2); palm.position.set(-110, 12, -70); palm.scale.setScalar(2); scene.add(palm);
  const wf = P.waterfall({ height: 24, width: 10 }); wf.group.position.set(-140, 0, -60); scene.add(wf.group); addU(wf.update);
  const cliff = new THREE.Mesh(new THREE.BoxGeometry(30, 24, 10), new THREE.MeshStandardMaterial({ color: 0x7c8a6a })); cliff.position.set(-140, 12, -65); scene.add(cliff);
  const mk = P.sparkleMarker(); mk.group.position.set(20, 0, -40); mk.group.scale.setScalar(3); scene.add(mk.group); addU((dt) => mk.update(dt, camera));
  const ch = P.treasureChest({ kind: 'gold' }); ch.setOpen(1); ch.group.position.set(-112, 13.6, -84); ch.group.scale.setScalar(2); scene.add(ch.group);
  const cf = P.campfire(); cf.position.set(-128, 13.4, -78); cf.scale.setScalar(2); scene.add(cf); addU(cf.userData.update);
  const it = P.itemModel('redGem'); it.position.set(-120, 13.4, -76); it.scale.setScalar(4); scene.add(it);
  const c = (q.get('cam') || '0,25,120').split(',').map(Number); camera.position.set(...c); const lk = (q.get('look') || '-20,40,-400').split(',').map(Number); camera.lookAt(...lk);
  sun.position.set(100, 200, 100);
}
let composer = null;
if (q.get('bloom') === '1' && !cells) {
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.32, 0.55, 0.88)); composer.addPass(new OutputPass());
}
// simulate time
const steps = Math.round(T * 30); for (let i = 0; i < steps; i++) for (const u of updaters) u(1 / 30);
console.log(info.join('\n'));
let frames = 0;
function loop() {
  if (cells) {
    renderer.setScissorTest(true); const cam = cells.cam;
    for (const c of cells) {
      renderer.setViewport(...c.vp); renderer.setScissor(...c.vp);
      const dist = c.sph.radius / Math.sin((35 * Math.PI) / 360) * 0.95;
      const dir = new THREE.Vector3(0.35, 0.55, 1).normalize();
      cam.position.copy(c.sph.center).addScaledVector(dir, dist); cam.lookAt(c.sph.center);
      sun.position.set(c.base.x + 30, 50, 25); sun.target.position.copy(c.base); sun.target.updateMatrixWorld();
      const sc = sun.shadow.camera; const R = Math.max(2, c.sph.radius * 2); sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.far = 200; sc.updateProjectionMatrix();
      renderer.render(scene, cam);
    }
  } else if (composer) composer.render(); else renderer.render(scene, camera);
  if (++frames >= 3) { window.__ready = true; return; }
  requestAnimationFrame(loop);
}
loop();
