// Preview for src/world/interiors.js.
// Query: id=<interior>&cam=tp|over|top|spot:<name>|x,y,z&look=x,y,z&debug=1&sim=<sec>&az=&el=&dist=
// temple state: statues=1,0,3&open=a,secret,vault&boulder=<sec after start>&plates=moon,star&gems=1,1,0
import * as THREE from 'three';
import { buildInterior } from '../../src/world/interiors.js';
import { shaderTime } from '../../src/core/materials.js';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: true });
renderer.setSize(innerWidth, innerHeight, false); renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(+(q.get('fov') || 55), innerWidth / innerHeight, 0.1, 400);

document.fonts.load('900 40px Vazirmatn').then(main);
function main() {
  const id = q.get('id') || 'tavern';
  const t0 = performance.now(); const I = buildInterior(id); const buildMs = performance.now() - t0;
  scene.add(I.group);
  scene.background = new THREE.Color(I.background);
  scene.add(new THREE.HemisphereLight(I.ambient.sky, I.ambient.ground, I.ambient.intensity));
  if (I.fog && q.get('nofog') !== '1') scene.fog = new THREE.Fog(I.fog.color, I.fog.near, I.fog.far);
  // temple state
  if (q.get('statues') && I.setStatueRot) q.get('statues').split(',').forEach((k, i) => I.setStatueRot(i, +k, true));
  if (q.get('open') && I.openDoor) q.get('open').split(',').forEach((d) => I.openDoor(d, true));
  if (q.get('plates') && I.pressPlate) q.get('plates').split(',').forEach((p) => I.pressPlate(p, true));
  if (q.get('gems') && I.setGem) q.get('gems').split(',').forEach((g, i) => I.setGem(i, g === '1'));
  if (q.get('boulder') && I.startBoulder) { I.startBoulder(); }
  const sim = +(q.get('boulder') || q.get('sim') || 0.5); const ctx = { player: new THREE.Vector3(I.spawn.x, I.spawn.y, I.spawn.z), time: 0 };
  for (let s = 0; s < sim; s += 1 / 30) { ctx.time = s; shaderTime.value = s; I.update(1 / 30, ctx); }
  if (q.get('boulder') && I.boulderState) { const b = I.boulderState(); console.log('boulder', b.active, b.pos.toArray().map((v) => v.toFixed(2)).join(','), b.radius); }

  if (q.get('debug')) {
    const g = new THREE.Group(); scene.add(g);
    const line = (geo, col, x, y, z, ry = 0) => { const ls = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col, depthTest: q.get('debug') === '2', transparent: true, opacity: 0.85 })); ls.position.set(x, y, z); ls.rotation.y = ry; ls.renderOrder = 10; g.add(ls); return ls; };
    for (const c of I.colliders) {
      const col = c.disabled ? 0x777777 : c.id ? 0xff2020 : c.walk ? 0x20ff40 : 0xffee00;
      if (c.type === 'box') line(new THREE.BoxGeometry(c.w, c.h, c.d), col, c.x, c.y, c.z, c.rot || 0); else line(new THREE.CylinderGeometry(c.r, c.r, c.h, 12), col, c.x, c.y + c.h / 2, c.z);
    }
    for (const z of I.zones || []) line(new THREE.BoxGeometry(z.w, 0.3, z.d), z.type === 'slippery' ? 0x40a0ff : 0xff40ff, z.x, (z.y ?? 0) + 0.15, z.z, z.rot || 0);
    const ring = (x, y, z, r, col) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 4, 24), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); m.rotation.x = Math.PI / 2; m.position.set(x, y + 0.1, z); m.renderOrder = 11; g.add(m); };
    for (const it of I.interactables) ring(it.x, it.y, it.z, it.r, 0xff9900);
    ring(I.exit.x, I.exit.y, I.exit.z, I.exit.r, 0xffffff);
    for (const p of I.plates || []) ring(p.x, p.y ?? 0, p.z, p.r, 0xff00ff);
    const cone = (s, col) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); m.position.set(s.x, s.y + 0.3, s.z); m.renderOrder = 11; g.add(m); const a = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.7), m.material); a.position.set(s.x + Math.sin(s.rot || 0) * 0.35, s.y + 0.05, s.z + Math.cos(s.rot || 0) * 0.35); a.rotation.y = s.rot || 0; a.renderOrder = 11; g.add(a); };
    for (const [n, s] of Object.entries(I.spots)) { if (Array.isArray(s)) s.forEach((p) => cone(p, 0x00ff88)); else if (s && s.x != null) cone(s, 0x00ffff); }
    cone(I.spawn, 0xffffff);
  }
  // camera
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(); I.group.traverseVisible((o) => { if (o.isMesh) box.expandByObject(o); });
  const ctr = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
  const cam = q.get('cam') || 'tp';
  const tpFrom = (s) => { const back = +(q.get('back') || 4), up = +(q.get('up') || 2.6); camera.position.set(s.x - Math.sin(s.rot) * back, s.y + 1.2 + up, s.z - Math.cos(s.rot) * back); camera.lookAt(s.x + Math.sin(s.rot) * 3, s.y + 1.4, s.z + Math.cos(s.rot) * 3); };
  if (cam === 'tp') tpFrom(I.spawn);
  else if (cam.startsWith('spot:')) { const n = cam.slice(5); const s = I.spots[n] || I.interactables.find((i) => i.id === n); tpFrom({ rot: 0, ...s, rot: q.get('rot') != null ? +q.get('rot') : (s.rot ?? 0) }); }
  else if (cam === 'over' || cam === 'top') {
    const az = +(q.get('az') ?? 25) * Math.PI / 180, el = +(q.get('el') ?? (cam === 'top' ? 89 : 52)) * Math.PI / 180; const d = q.get('dist') ? +q.get('dist') : Math.max(size.x, size.z) * 1.05 + 4;
    const c = q.get('look') ? new THREE.Vector3(...q.get('look').split(',').map(Number)) : ctr;
    camera.position.set(c.x + Math.sin(az) * Math.cos(el) * d, c.y + Math.sin(el) * d, c.z + Math.cos(az) * Math.cos(el) * d); camera.lookAt(c);
  } else { const p = cam.split(',').map(Number); camera.position.set(p[0], p[1], p[2]); const l = (q.get('look') || '0,1.5,0').split(',').map(Number); camera.lookAt(l[0], l[1], l[2]); }
  let frames = 0; let tris = 0;
  function loop() {
    renderer.render(scene, camera); if (frames === 0) tris = renderer.info.render.triangles;
    if (++frames < 3) requestAnimationFrame(loop);
    else {
      let meshes = 0; I.group.traverse((o) => { if (o.isMesh) meshes++; });
      console.log(`id=${id} build=${buildMs.toFixed(0)}ms meshes=${meshes} calls=${renderer.info.render.calls} tris=${tris} colliders=${I.colliders.length} lights=${I.lights.length} size=${size.toArray().map((x) => x.toFixed(1))}`);
      if (q.get('dump')) console.log(JSON.stringify({ spawn: I.spawn, exit: I.exit, spots: I.spots, interactables: I.interactables, zones: I.zones, plates: I.plates }));
      window.__ready = true;
    }
  }
  loop();
}
