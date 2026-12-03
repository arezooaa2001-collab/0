// Entry: renderer, systems, main loop
import * as THREE from 'three';
import { G, QUALITY } from './ctx.js';
import { U, materials } from './materials.js';
import { Sky } from './sky.js';
import { Water } from './water.js';
import { TreeManager, GrassSystem } from './nature.js';
import { ChunkManager } from './chunks.js';
import { Particles } from './particles.js';
import { heightAt } from './terrain.js';
import { setTerrainSampler } from './physics.js';
import { updateDoors } from './buildings.js';
import { regionAt, spawnPoint, CHUNK, REGION_INFO } from './world.js';
import { boot } from './game.js';

const SETTINGS_KEY = 'shahr-bi-payan-settings-v1';
export function loadSettings() {
  const def = { quality: 1, unlockedUltra: false, ctrlWalk: 'joystick', ctrlCar: 'buttons', timeSpeed: 1, sound: 0.8, music: 0.5, sens: 1, fov: 68, gearMode: 'manual', weather: 'auto', vibrate: true, showFps: false, lang: 'fa', completed: [], invertY: false, autoQuality: false };
  try { const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); return Object.assign(def, s); } catch (e) { return def; }
}
export function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(G.settings)); } catch (e) { /* private mode */ } }
G.saveSettings = saveSettings;

function init() {
  window.__G = G; G.THREE = THREE;
  G.settings = loadSettings();
  if (G.settings.quality === 3 && !G.settings.unlockedUltra) G.settings.quality = 2;
  const canvas = document.getElementById('c');
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1400);
  G.isMobile = isMobile;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  G.renderer = renderer;
  const scene = new THREE.Scene(); G.scene = scene;
  const camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.06, 2200); G.camera = camera;
  scene.add(camera);
  setTerrainSampler(heightAt);
  G.mats = materials();
  G.sky = new Sky(scene, renderer);
  G.water = new Water(scene);
  G.trees = new TreeManager(scene);
  G.grass = new GrassSystem(scene);
  G.chunks = new ChunkManager(scene, G.mats, G.trees, G.grass);
  G.particles = new Particles(scene);
  const sp = spawnPoint();
  camera.position.set(sp.x, heightAt(sp.x, sp.z) + 1.7, sp.z);
  applyQuality(G.settings.quality, true);
  addEventListener('resize', onResize); onResize();
  G.applyQuality = applyQuality;
  boot();
  requestAnimationFrame(loop);
}

export function applyQuality(id, first = false) {
  const q = QUALITY[id]; G.q = q; G.settings.quality = id;
  const pr = Math.min(window.devicePixelRatio || 1, q.pr) * (G.isMobile ? 0.9 : 1);
  G.renderer.setPixelRatio(Math.max(0.5, pr));
  G.renderer.shadowMap.enabled = q.shadows > 0;
  G.sky.setShadows(q);
  G.chunks.R = q.view;
  G.chunks.center = { ci: 1e9, cj: 1e9 };
  G.trees.setRadius(q.treeHi);
  G.grass.configure(q);
  G.particles.mul = [0.4, 0.7, 1, 1.3][id];
  G.viewDist = (q.view + 0.6) * CHUNK;
  G.camera.far = G.viewDist * 1.6 + 400; G.camera.updateProjectionMatrix();
  // force all materials to recompile for shadow toggles
  if (!first) G.scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
  if (G.onQuality) G.onQuality(q);
  saveSettings();
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  G.renderer.setSize(w, h, false);
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  G.particles.setScale(h * G.renderer.getPixelRatio());
  if (G.onResize) G.onResize(w, h);
}

let last = performance.now(); let fpsAcc = 0, fpsN = 0;
const _focus = new THREE.Vector3();
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (G.paused) dt = 0;
  G.dt = dt; G.time += dt; G.frame++;
  U.uTime.value = G.time;
  const cam = G.camera;
  if (G.update) G.update(dt); // gameplay (player, vehicles, npcs, camera)
  U.uCam.value.copy(cam.position);
  const focus = G.focus || cam.position; _focus.copy(focus);
  G.region = regionAt(focus.x, focus.z);
  G.chunks.update(focus.x, focus.z, G.loading ? 40 : 5);
  G.trees.update(cam.position);
  G.grass.update(cam.position, G.loading ? 40 : 4);
  G.sky.underwater = !!G.camUnder;
  G.sky.update(dt, _focus, G.region, G.viewDist);
  G.water.update(dt, cam.position, G.region);
  for (let i = 0; i < G.animatedObjs.length; i++) G.animatedObjs[i].update(dt, G.time);
  updateDoors(dt, G.doorActors || [cam.position]);
  G.particles.update(dt, G.time);
  if (G.blinkMat) G.blinkMat.color.setRGB(Math.sin(G.time * 3) > 0.3 ? 1 : 0.15, 0.05, 0.03);
  if (G.glowMats.length) { G.glowMats[0].opacity = G.night * 0.9; G.glowMats[1].opacity = G.night * 0.55; }
  if (G.postUpdate) G.postUpdate(dt);
  G.renderer.render(G.scene, cam);
}

window.addEventListener('DOMContentLoaded', init);
