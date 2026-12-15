// The main open world: 7x7 km of regions, streamed in 250 m chunks
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { G } from '../core/ctx.js';
import { Dimension } from './base.js';
import { mulberry, smooth, fbm2, ridge2, vnoise2, hash2, clamp, disposeTree, rand, pick } from '../core/util.js';
import { TEX, mat, BOXB } from '../world/textures.js';
import { buildLandmarks } from '../world/structures.js';

export const CELL = 1000, CH = 250;
export const REGIONS = {
  main: { name: 'شهر قابلمه (شهر اصلی)', city: 1, col: '#f0b44c' },
  luxury: { name: 'شهر مدرن و لوکس', city: 1, col: '#5fb8ff' },
  golden: { name: 'شهر طلایی', city: 1, col: '#ffd700' },
  cars: { name: 'شهر ماشین‌ها و پارکینگ عظیم', city: 1, col: '#ff6b6b' },
  party: { name: 'منطقه جشن جهانی، هتل و رستوران', city: 1, col: '#ff4fd8' },
  factory: { name: 'کارخانه پول‌سازی', city: 1, col: '#4caf50' },
  robots: { name: 'شهر ربات‌ها', city: 1, col: '#9fa8da' },
  contest: { name: 'مرکز مسابقات رپ و امتحانات غول‌آسا', city: 1, col: '#ff9800' },
  forest: { name: 'جنگل انبوه', col: '#2e7d32' },
  mount: { name: 'کوهستان برفی', col: '#8d8d8d' },
  desert: { name: 'بیابان بی‌انتها', col: '#e6c27a' },
  sea: { name: 'دریای آبی', col: '#1e6fb8' },
};
const GRID = [
  'sea sea sea sea sea sea sea',
  'sea mount mount mount mount sea sea',
  'sea forest forest contest robots sea sea',
  'sea forest golden main luxury sea sea',
  'sea desert cars party factory desert sea',
  'sea desert desert desert desert desert sea',
  'sea sea sea sea sea sea sea',
].map(r => r.split(' '));
export function typeAt(i, j) { if (i < -3 || i > 3 || j < -3 || j > 3) return 'sea'; return GRID[j + 3][i + 3]; }
export const cellOf = (x, z) => [Math.round(x / CELL), Math.round(z / CELL)];
export const regionTypeAt = (x, z) => { const [i, j] = cellOf(x, z); return typeAt(i, j); };

const STYLE = {
  main: { hmin: 8, hmax: 60, cols: [0xe8d5b7, 0xd98c6a, 0xf2e8cf, 0xa8c5da, 0xc9b79c, 0xe9b44c, 0x9ec1a3, 0xd4a5a5], park: 0.14, split: [1, 2, 4] },
  luxury: { hmin: 60, hmax: 320, cols: [0x8fb8d8, 0x5f7f99, 0xc8d8e8, 0x2f4f6f, 0xa0c4c8, 0xe0e8f0], park: 0.1, split: [1, 1, 2] },
  golden: { hmin: 15, hmax: 110, cols: [0xffd36b, 0xf5c542, 0xe8b130, 0xfff0a0], park: 0.12, split: [1, 2], gold: 1 },
  cars: { hmin: 8, hmax: 30, cols: [0xd0d0d0, 0xff6b6b, 0x4a4a4a, 0xffffff, 0x3a86ff], park: 0.05, split: [1, 2] },
  party: { hmin: 10, hmax: 70, cols: [0xff9ad5, 0xffd6a5, 0xcaffbf, 0x9bf6ff, 0xbdb2ff, 0xffc6ff], park: 0.12, split: [1, 2, 4] },
  factory: { hmin: 10, hmax: 35, cols: [0x8d99ae, 0x6c757d, 0xadb5bd, 0x5c677d, 0x7f5539], park: 0.05, split: [1, 2] },
  robots: { hmin: 25, hmax: 180, cols: [0x9fa8da, 0x607d8b, 0xb0bec5, 0x37474f, 0x80deea], park: 0.06, split: [1, 2] },
  contest: { hmin: 10, hmax: 50, cols: [0xffb74d, 0xff8a65, 0xfff176, 0xaed581, 0x81d4fa], park: 0.12, split: [1, 2, 4] },
};
// reserved blocks [bi0,bj0,bi1,bj1] per region for landmarks
export const RESERVED = {
  main: [[4, 5, 4, 5], [5, 4, 5, 4], [6, 6, 6, 6]],
  party: [[4, 4, 5, 5], [7, 3, 7, 4], [2, 4, 2, 4], [6, 4, 6, 4]],
  cars: [[4, 4, 5, 5], [3, 6, 3, 6]],
  factory: [[4, 4, 5, 5]],
  contest: [[3, 4, 4, 5], [6, 4, 7, 5], [5, 7, 5, 7]],
  robots: [[5, 5, 5, 5]], golden: [[5, 5, 5, 5]], luxury: [[5, 5, 5, 5]],
};

export function buildingMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 aMeta;\nvarying vec4 vMeta;\nvarying vec3 vWP;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vMeta = aMeta; vec4 _wp = modelMatrix * instanceMatrix * vec4(position,1.0); vWP = _wp.xyz; vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);`);
    sh.fragmentShader = 'uniform float uNight; uniform float uStyle; uniform float uTime; uniform float uLights;\nvarying vec4 vMeta;\nvarying vec3 vWP;\nvarying vec3 vWN;\nfloat h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float side = step(abs(vWN.y), 0.5);
        float uu = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
        float ww = vMeta.w > 0.5 ? 2.0 : 3.2;
        vec2 cell = vec2(floor(uu/ww), floor(vWP.y/3.6));
        vec2 ff = vec2(fract(uu/ww), fract(vWP.y/3.6));
        float isWin = side * step(0.16,ff.x)*step(ff.x,0.84)*step(0.22,ff.y)*step(ff.y,0.86) * step(2.0, vWP.y);
        if (vMeta.w > 1.5) isWin = side * step(2.0, vWP.y) * step(0.1, ff.y);
        float isLit = isWin * step(0.48, h21(cell + vMeta.z*13.0)) * max(uNight, uLights);
        vec3 base = diffuseColor.rgb;
        if (uStyle > 0.5 && uStyle < 1.5) base = mix(base, vec3(1.0,0.72,0.86) + 0.25*vec3(h21(vec2(vMeta.z)), h21(vec2(vMeta.z+3.0)), 0.6), 0.75);
        if (uStyle > 2.5) base = 0.55 + 0.45*cos(6.28*(vWP.y*0.008 + uTime*0.08 + vMeta.z + vec3(0.0,0.33,0.67)));
        if (vMeta.x > 0.5) base = vec3(1.0,0.77,0.28);
        base *= 1.0 - vMeta.y*0.6*(0.6+0.4*h21(floor(vWP.xz*0.4+vWP.y*0.3)));
        vec3 glass = vMeta.x > 0.5 ? vec3(0.55,0.4,0.12) : (uStyle > 1.5 && uStyle < 2.5 ? vec3(0.3,0.6,0.9) : vec3(0.1,0.14,0.2));
        diffuseColor.rgb = mix(base, glass, isWin * (1.0 - isLit*0.7));
        if (vWN.y > 0.5) diffuseColor.rgb = base * 0.72;
        if (uStyle > 1.5 && uStyle < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55,0.85,1.0), 0.6);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.06, isWin); if (vMeta.x > 0.5) roughnessFactor = mix(0.24, 0.1, isWin); if (uStyle > 1.5 && uStyle < 2.5) roughnessFactor = 0.04;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, isWin); if (vMeta.x > 0.5) metalnessFactor = 1.0; if (uStyle > 1.5 && uStyle < 2.5) metalnessFactor = 0.95;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += isLit * vec3(1.0,0.8,0.48) * (0.7 + 0.8*h21(cell*3.1));`);
  };
  m.customProgramCacheKey = () => 'bld';
  return m;
}

function simpleWaterMaterial(sky) {
  return new THREE.ShaderMaterial({
    transparent: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, deep: { value: new THREE.Color(0x0b4f7a) }, skyC: { value: new THREE.Color(0x9fd0ff) }, night: { value: 0 }, clean: { value: 1 } }]),
    vertexShader: `varying vec3 vW; #include <fog_pars_vertex>
      void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <fog_pars_vertex>/, '\n#include <fog_pars_vertex>\n').replace(/#include <fog_vertex>/, '\n#include <fog_vertex>\n'),
    fragmentShader: `uniform float t; uniform vec3 sunDir; uniform vec3 deep; uniform vec3 skyC; uniform float night; uniform float clean; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW.xz;
        float a = sin(p.x*0.11+t*1.3)+sin(p.y*0.13-t*1.1)+sin((p.x+p.y)*0.07+t*0.7)*0.8+sin(p.x*0.43-p.y*0.31+t*2.3)*0.3;
        float b = cos(p.x*0.12-t*1.2)+cos(p.y*0.1+t*1.4)+cos((p.x-p.y)*0.08+t*0.9)*0.8+cos(p.x*0.37+p.y*0.41-t*2.1)*0.3;
        vec3 n = normalize(vec3(a*0.08, 1.0, b*0.08));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 col = mix(deep * mix(0.55, 1.0, clean), skyC, 0.15 + fres*0.75);
        vec3 h = normalize(normalize(sunDir) + v); col += vec3(1.0,0.95,0.8) * pow(max(dot(n,h),0.0), 180.0) * (1.0-night) * 2.0;
        col *= mix(1.0, 0.25, night);
        gl_FragColor = vec4(col, 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export class Overworld extends Dimension {
  constructor() {
    super('earth', 'زمین');
    this.gravity = 22; this.music = 'city'; this.waterLevel = -0.3; this.crowdType = 'auto';
    this.spawn.set(-38, 0, 28); this.spawnYaw = Math.PI;
    this.U = { uNight: G.sky.uNight, uStyle: { value: G.S.world.cityStyle || 0 }, uTime: { value: 0 }, uLights: { value: G.S.world.lightsAll ? 1 : 0 } };
    this.bmat = buildingMaterial(this.U);
    this.chunks = new Map(); this.buildings = []; this.byChunk = new Map(); this.parks = []; this.reservedSet = new Set();
  }
  build() {
    super.build();
    this.genBuildings();
    buildLandmarks(this);
    this.makeWater();
    this.makeTrash();
    this.update(0, true);
  }
  // ---------------- terrain
  rawHeight(t, x, z) {
    switch (t) {
      case 'mount': { const r = ridge2(x / 700, z / 700, 5, 3); return 15 + r * r * 360 + fbm2(x / 90, z / 90, 3, 9) * 8; }
      case 'forest': return 6 + fbm2(x / 280, z / 280, 4, 5) * 14 + 6;
      case 'desert': { const d = Math.sin(x / 55 + fbm2(x / 400, z / 400, 3, 2) * 6) * 0.5 + 0.5; return 3 + d * d * 16 * (0.5 + 0.5 * vnoise2(x / 500, z / 500, 4)) + fbm2(x / 150, z / 150, 2, 8) * 4 + 4; }
      case 'sea': return -26 + fbm2(x / 200, z / 200, 3, 6) * 6;
      default: return 0;
    }
  }
  heightAt(x, z) {
    const i = Math.round(x / CELL), j = Math.round(z / CELL), t = typeAt(i, j);
    if (REGIONS[t].city) return 0;
    const lx = x - i * CELL, lz = z - j * CELL, H = CELL / 2, W = t === 'sea' ? 320 : 300;
    let f = 1;
    if (typeAt(i + 1, j) !== t) f = Math.min(f, smooth(0, W, H - lx));
    if (typeAt(i - 1, j) !== t) f = Math.min(f, smooth(0, W, H + lx));
    if (typeAt(i, j + 1) !== t) f = Math.min(f, smooth(0, W, H - lz));
    if (typeAt(i, j - 1) !== t) f = Math.min(f, smooth(0, W, H + lz));
    for (const [di, dj] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (typeAt(i + di, j + dj) !== t) f = Math.min(f, smooth(0, W, Math.hypot(H - lx * di, H - lz * dj)));
    if (f <= 0) return 0;
    return this.rawHeight(t, x, z) * f;
  }
  // ---------------- cities
  genBuildings() {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const t = typeAt(i, j), st = STYLE[t]; if (!st) continue;
      const r = mulberry((i + 7) * 131 + (j + 7) * 977), x0 = i * CELL - 500, z0 = j * CELL - 500;
      const res = RESERVED[t] || [];
      for (let bj = 0; bj < 10; bj++) for (let bi = 0; bi < 10; bi++) {
        if (res.some(q => bi >= q[0] && bi <= q[2] && bj >= q[1] && bj <= q[3])) { this.reservedSet.add(`${i},${j},${bi},${bj}`); continue; }
        const lx = x0 + bi * 100 + 12, lz = z0 + bj * 100 + 12;
        if (r() < st.park) { this.parks.push({ x: lx + 38, z: lz + 38, s: 76, seed: r() * 1e6 }); continue; }
        const n = st.split[Math.floor(r() * st.split.length)];
        const cells = n === 1 ? [[0, 0, 76, 76]] : n === 2 ? (r() < 0.5 ? [[0, 0, 37, 76], [39, 0, 37, 76]] : [[0, 0, 76, 37], [0, 39, 76, 37]]) : [[0, 0, 37, 37], [39, 0, 37, 37], [0, 39, 37, 37], [39, 39, 37, 37]];
        for (const [cx, cz, cw, cd] of cells) {
          const m = 2 + r() * 4, w = cw - m * 2 - r() * cw * 0.25, d = cd - m * 2 - r() * cd * 0.25;
          let h = st.hmin + Math.pow(r(), 1.8) * (st.hmax - st.hmin);
          const distC = Math.hypot(i * CELL - (lx + cx + cw / 2), j * CELL - (lz + cz + cd / 2));
          if (t === 'luxury' || t === 'main') h *= 0.6 + 0.8 * (1 - clamp(distC / 700, 0, 1));
          const b = { id: this.buildings.length, x: lx + cx + cw / 2, z: lz + cz + cd / 2, w, d, h: Math.max(6, h), col: st.cols[Math.floor(r() * st.cols.length)], region: t, seed: r(), roof: r(), win: t === 'luxury' || t === 'robots' ? (r() < 0.5 ? 2 : 1) : r() < 0.2 ? 1 : 0 };
          b.goldBase = !!st.gold;
          this.buildings.push(b);
          b.box = this.addBox(b.x - w / 2, 0, b.z - d / 2, b.x + w / 2, b.h, b.z + d / 2, { tag: 'building', ref: b });
          const k = this.chunkKey(Math.floor(b.x / CH), Math.floor(b.z / CH)); if (!this.byChunk.has(k)) this.byChunk.set(k, []); this.byChunk.get(k).push(b);
        }
      }
    }
    for (const p of this.parks) { const k = this.chunkKey(Math.floor(p.x / CH), Math.floor(p.z / CH)); if (!this.byChunk.has(k)) this.byChunk.set(k, []); this.byChunk.get(k).push({ park: p }); }
  }
  isGold(b) { const S = G.S.world; return b.goldBase || S.goldAll || (S.goldRegions || []).includes(b.region) || (S.gold && S.gold[b.id]); }
  isDamaged(b) { return G.S.world.damaged && G.S.world.damaged[b.id] ? 1 : 0; }
  refreshBuildings() { for (const c of this.chunks.values()) if (c.bmesh) this.fillBuildingAttrs(c); if (this.giantB) this.fillBuildingAttrs(this.giantB); }
  chunkKey(ci, cj) { return ci * 1000 + cj; }
  // ---------------- chunk streaming
  update(dt, force) {
    this.U.uTime.value += dt;
    const p = G.player ? G.player.pos : this.spawn; const sc = G.player ? Math.max(1, G.player.scale) : 1;
    const R = G.Q.view * Math.min(4, Math.sqrt(sc)) + CH, RD = G.Q.detail * Math.min(3, Math.sqrt(sc));
    const ci0 = Math.floor((p.x - R) / CH), ci1 = Math.floor((p.x + R) / CH), cj0 = Math.floor((p.z - R) / CH), cj1 = Math.floor((p.z + R) / CH);
    const gs = G.player ? G.player.scale : 1; if (!this.giantOn && gs > 40) this.setGiant(true); else if (this.giantOn && gs < 25) this.setGiant(false);
    let budget = force ? 999 : 2; const want = new Set();
    if (!this.giantOn) {
    const list = [];
    for (let ci = ci0; ci <= ci1; ci++) for (let cj = cj0; cj <= cj1; cj++) {
      const cx = (ci + 0.5) * CH, cz = (cj + 0.5) * CH; const d = Math.hypot(cx - p.x, cz - p.z);
      if (d > R) continue; if (Math.abs(cx) > 6000 || Math.abs(cz) > 6000) continue;
      const k = this.chunkKey(ci, cj); want.add(k); list.push([d, ci, cj, k]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, ci, cj, k] of list) {
      let c = this.chunks.get(k);
      if (!c) { if (budget-- <= 0) continue; c = this.makeChunk(ci, cj); this.chunks.set(k, c); }
      const wantDetail = d < RD + CH * 0.7;
      if (wantDetail && !c.detail && budget-- > 0) this.makeDetail(c);
      else if (!wantDetail && c.detail && d > RD + CH * 1.2) this.dropDetail(c);
    }
    for (const [k, c] of this.chunks) if (!want.has(k)) { const cx = (c.ci + 0.5) * CH, cz = (c.cj + 0.5) * CH; if (Math.hypot(cx - p.x, cz - p.z) > R + CH * 1.5) { this.dropDetail(c); disposeTree(c.group); this.chunks.delete(k); } }
    }
    // water follows camera
    if (this.water) {
      const cam = G.camera.position; this.water.position.x = Math.round(cam.x / 50) * 50; this.water.position.z = Math.round(cam.z / 50) * 50;
      const u = this.water.material.uniforms;
      if (u.t) { u.t.value += dt; u.sunDir.value.copy(G.sky.sun.position).sub(G.sky.sun.target.position).normalize(); u.skyC.value.copy(G.scene.fog.color); u.night.value = G.sky.night; u.clean.value = G.S.world.cleanSea ? 1 : 0.55; }
      else { u.time.value += dt * 0.6; u.sunDirection.value.copy(G.sky.sun.position).sub(G.sky.sun.target.position).normalize(); }
    }
    if (this.trash) this.trash.visible = !(G.S.world.cleanCity && G.S.world.cleanSea);
    this.trashCity.visible = !G.S.world.cleanCity; this.trashSea.visible = !G.S.world.cleanSea;
    this.landmarksUpdate?.(dt);
  }
  rebuildChunks() { for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear(); if (this.giantG) { disposeTree(this.giantG); this.giantG = null; this.giantB = null; if (this.giantOn) this.setGiant(true); } this.update(0, true); }
  onQuality() { for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear(); this.makeWater(); this.update(0, true); }
  makeChunk(ci, cj) {
    const g = new THREE.Group(); this.root.add(g);
    const c = { ci, cj, group: g, detail: false, boxes: [] };
    const x0 = ci * CH, z0 = cj * CH; const t = regionTypeAt(x0 + CH / 2, z0 + CH / 2); c.type = t;
    if (REGIONS[t].city) {
      const geo = new THREE.PlaneGeometry(CH, CH).rotateX(-Math.PI / 2); const uv = geo.attributes.uv, pos = geo.attributes.position;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + x0 + CH / 2) / 100, -(pos.getZ(k) + z0 + CH / 2) / 100);
      const ground = new THREE.Mesh(geo, this.cityGroundMat ||= (() => { const m = new THREE.MeshLambertMaterial({ map: TEX.city() }); m.userData.shared = true; const t2 = TEX.city(); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; return m; })());
      ground.position.set(x0 + CH / 2, 0, z0 + CH / 2); ground.receiveShadow = true; g.add(ground);
      const list = (this.byChunk.get(this.chunkKey(ci, cj)) || []).filter(b => !b.park);
      if (list.length) {
        c.geoInst = BOXB().clone(); c.geoInst.userData = {};
        const m = new THREE.InstancedMesh(c.geoInst, this.bmat, list.length); m.castShadow = m.receiveShadow = true;
        c.blist = list; c.bmesh = m;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
        this.fillBuildingAttrs(c); g.add(m);
        // roofs: domes / spires / AC boxes
        const domes = list.filter(b => b.roof > 0.82 && b.region !== 'factory'), spires = list.filter(b => b.roof > 0.6 && b.roof <= 0.82 && (b.region === 'luxury' || b.region === 'robots' || b.region === 'golden'));
        if (domes.length) { const dm = new THREE.InstancedMesh(this.domeGeo ||= mkShared(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.roofMat ||= mkSharedMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.6 })), domes.length); const mt = new THREE.Matrix4(); domes.forEach((b, k) => { const r = Math.min(b.w, b.d) * 0.4; mt.makeScale(r, r * 0.8, r).setPosition(b.x, b.h, b.z); dm.setMatrixAt(k, mt); dm.setColorAt(k, new THREE.Color(this.isGold(b) ? 0xffcc33 : b.region === 'party' ? 0xff77cc : 0x99bbdd)); }); dm.castShadow = true; dm.computeBoundingSphere(); g.add(dm); c.domes = dm; c.domeList = domes; }
        if (spires.length) { const sm = new THREE.InstancedMesh(this.spireGeo ||= mkShared(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0)), mat('chrome'), spires.length); const mt = new THREE.Matrix4(); spires.forEach((b, k) => { const r = Math.min(b.w, b.d) * 0.12; mt.makeScale(r, b.h * 0.18 + 10, r).setPosition(b.x, b.h, b.z); sm.setMatrixAt(k, mt); }); sm.computeBoundingSphere(); g.add(sm); }
      }
    } else {
      const seg = Math.max(8, Math.round(G.Q.seg * (t === 'mount' ? 1 : t === 'sea' ? 0.4 : 0.7)));
      const geo = new THREE.PlaneGeometry(CH, CH, seg, seg).rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv; const cols = new Float32Array(pos.count * 3);
      const col = new THREE.Color();
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k) + x0 + CH / 2, z = pos.getZ(k) + z0 + CH / 2, h = this.heightAt(x, z);
        pos.setY(k, h); uv.setXY(k, x / 24, z / 24);
        const e = 1.5, nx = this.heightAt(x - e, z) - this.heightAt(x + e, z), nz = this.heightAt(x, z - e) - this.heightAt(x, z + e); const l = Math.hypot(nx, 2 * e, nz); nrm.setXYZ(k, nx / l, 2 * e / l, nz / l);
        this.terrColor(x, z, h, 1 - 2 * e / l, col);
        cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeBoundingSphere();
      const ground = new THREE.Mesh(geo, this.terrMat ||= mkSharedMat(new THREE.MeshLambertMaterial({ vertexColors: true, map: TEX.detail() })));
      ground.position.set(x0 + CH / 2, 0, z0 + CH / 2); ground.receiveShadow = true; g.add(ground);
    }
    return c;
  }
  terrColor(x, z, h, slope, col) {
    const n = vnoise2(x / 30, z / 30, 1) * 0.06; const rt = regionTypeAt(x, z);
    if (REGIONS[rt].city && h < 0.5) col.setRGB(0.42 + n, 0.42 + n, 0.44 + n);
    else if (h < 1.2 && h > -4) col.setRGB(0.86 + n, 0.78 + n, 0.55 + n);
    else if (h <= -4) col.setRGB(0.55 + n, 0.5 + n, 0.38);
    else if (rt === 'desert') col.setRGB(0.92 + n, 0.76 + n, 0.47 + n);
    else if (rt === 'mount') { if (h > 250 - n * 300) col.setRGB(0.95, 0.96, 1); else if (slope > 0.35 || h > 120) col.setRGB(0.48 + n, 0.47 + n, 0.46 + n); else col.setRGB(0.3 + n, 0.5 + n, 0.25); }
    else if (rt === 'forest') col.setRGB(0.22 + n, 0.45 + n * 2, 0.18);
    else col.setRGB(0.35 + n, 0.55 + n, 0.3);
    if (G.S.world.candyLand && !REGIONS[rt].city) col.setRGB(0.95, 0.6 + n * 2, 0.8);
    return col;
  }
  // ---------------- giant-scale LOD: whole world as one terrain mesh + one instanced city (chunks unloaded)
  setGiant(on) {
    this.giantOn = on;
    if (on) {
      for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear();
      if (!this.giantG) {
        const g = this.giantG = new THREE.Group(); const S = 12000, N = Math.min(220, 80 + G.Q.level * 14);
        const geo = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2); const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), col = new THREE.Color();
        for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), z = pos.getZ(k), h = this.heightAt(x, z); pos.setY(k, h); this.terrColor(x, z, h, 0, col); cols.set([col.r, col.g, col.b], k * 3); }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
        const t = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); t.receiveShadow = true; g.add(t);
        const geoI = BOXB().clone(); geoI.userData = {}; const m = new THREE.InstancedMesh(geoI, this.bmat, this.buildings.length); m.castShadow = m.receiveShadow = true;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.buildings.length * 3), 3); this.giantB = { bmesh: m, blist: this.buildings }; this.fillBuildingAttrs(this.giantB); g.add(m);
      }
      this.root.add(this.giantG); this.giantG.visible = true;
    } else if (this.giantG) { this.giantG.visible = false; this.update(0, true); }
  }
  fillBuildingAttrs(c) {
    const m = c.bmesh, list = c.blist, mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    const meta = new Float32Array(list.length * 4);
    list.forEach((b, k) => {
      const dmg = this.isDamaged(b); e.set(dmg ? 0.04 * (b.seed - 0.5) : 0, 0, dmg ? 0.05 * (b.roof - 0.5) : 0); q.setFromEuler(e);
      mt.compose(new THREE.Vector3(b.x, dmg ? -1.5 : 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d)); m.setMatrixAt(k, mt);
      col.set(b.col); m.setColorAt(k, col);
      meta[k * 4] = this.isGold(b) ? 1 : 0; meta[k * 4 + 1] = dmg; meta[k * 4 + 2] = b.seed; meta[k * 4 + 3] = b.win;
    });
    m.geometry.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
    if (c.domes) c.domeList.forEach((b, k) => { c.domes.setColorAt(k, new THREE.Color(this.isGold(b) ? 0xffcc33 : b.region === 'party' ? 0xff77cc : 0x99bbdd)); c.domes.instanceColor.needsUpdate = true; });
  }
  makeDetail(c) {
    c.detail = true; const dg = new THREE.Group(); c.dgroup = dg; c.group.add(dg);
    const x0 = c.ci * CH, z0 = c.cj * CH, t = c.type, r = mulberry(c.ci * 7919 + c.cj * 104729 + 5);
    const trees = []; const Q = G.Q.trees;
    if (REGIONS[t].city) {
      // parks
      for (const it of (this.byChunk.get(this.chunkKey(c.ci, c.cj)) || [])) if (it.park) {
        const p = it.park; const gm = new THREE.Mesh(this.parkGeo ||= mkShared(new THREE.PlaneGeometry(76, 76).rotateX(-Math.PI / 2)), this.parkMat ||= mkSharedMat(new THREE.MeshLambertMaterial({ color: 0x4f9a3f, map: TEX.detail() })));
        gm.position.set(p.x, 0.05, p.z); gm.receiveShadow = true; dg.add(gm);
        const pr = mulberry(p.seed | 0); for (let k = 0; k < 14 * Q; k++) trees.push({ x: p.x + (pr() - 0.5) * 66, z: p.z + (pr() - 0.5) * 66, s: 0.8 + pr() * 0.7, kind: 'round' });
      }
      // lamps at block corners
      const lamps = [];
      for (let x = Math.ceil(x0 / 100) * 100; x < x0 + CH; x += 100) for (let z = Math.ceil(z0 / 100) * 100; z < z0 + CH; z += 100) for (const [dx, dz] of [[10, 10], [-10, 10], [10, -10], [-10, -10], [50, 10], [10, 50]]) lamps.push([x + dx, z + dz]);
      if (lamps.length) {
        const pole = new THREE.InstancedMesh(this.poleGeo ||= mkShared(new THREE.CylinderGeometry(0.12, 0.16, 7, 6).translate(0, 3.5, 0)), mat('dark'), lamps.length);
        const head = new THREE.InstancedMesh(this.headGeo ||= mkShared(new THREE.BoxGeometry(1.4, 0.3, 0.6)), mat('lamp'), lamps.length); const mt = new THREE.Matrix4();
        lamps.forEach(([x, z], k) => { mt.makeTranslation(x, 0, z); pole.setMatrixAt(k, mt); mt.makeTranslation(x, 7, z); head.setMatrixAt(k, mt); c.boxes.push(this.addBox(x - 0.2, 0, z - 0.2, x + 0.2, 7, z + 0.2, { noCam: true })); });
        pole.computeBoundingSphere(); head.computeBoundingSphere(); pole.castShadow = true; dg.add(pole, head);
      }
      // street trees along luxury/party/golden boulevards
      if (t === 'luxury' || t === 'party' || t === 'golden' || t === 'main') for (let x = Math.ceil(x0 / 100) * 100; x < x0 + CH; x += 100) for (let k = 0; k < 8 * Q; k++) { const z = z0 + r() * CH; if (Math.abs(((z % 100) + 100) % 100 - 50) < 30) trees.push({ x: x + (r() < 0.5 ? 10.5 : -10.5), z, s: 0.7, kind: t === 'luxury' ? 'palm' : 'round', noCol: true }); }
    } else {
      const dens = { forest: 260, mount: 60, desert: 14, sea: 0 }[t] * Q;
      for (let k = 0; k < dens; k++) {
        const x = x0 + r() * CH, z = z0 + r() * CH, h = this.heightAt(x, z);
        if (h < 1.5) { if (h > -0.2 && h < 1.5 && r() < 0.3 && t !== 'mount') trees.push({ x, z, s: 1, kind: 'palm' }); continue; }
        if (t === 'mount' && h > 200) continue;
        trees.push({ x, z, y: h, s: 0.7 + r() * 0.9, kind: t === 'desert' ? (r() < 0.6 ? 'cactus' : 'rock') : t === 'mount' ? (r() < 0.75 ? 'pine' : 'rock') : (r() < 0.35 ? 'pine' : 'round') });
      }
    }
    if (trees.length) this.addTrees(c, dg, trees);
  }
  addTrees(c, dg, trees) {
    const kinds = {};
    for (const t of trees) { (kinds[t.kind] ||= []).push(t); if (t.y === undefined) t.y = this.heightAt(t.x, t.z); }
    const mt = new THREE.Matrix4(), col = new THREE.Color(), cand = G.S.world.candyLand;
    const G2 = this.treeGeos ||= {
      trunk: mkShared(new THREE.CylinderGeometry(0.25, 0.4, 1, 6).translate(0, 0.5, 0)), round: mkShared(new THREE.IcosahedronGeometry(1, 1)),
      pine: mkShared(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0)), cactus: mkShared(new THREE.CapsuleGeometry(0.5, 3, 3, 8).translate(0, 2, 0)),
      rock: mkShared(new THREE.DodecahedronGeometry(1, 0)), palmLeaf: mkShared(new THREE.ConeGeometry(2.6, 1.2, 6).translate(0, 0.2, 0)),
    };
    const lam = this.treeMats ||= { trunk: mat('trunk'), leaf: mkSharedMat(new THREE.MeshLambertMaterial({ color: 0xffffff })), cactus: mkSharedMat(new THREE.MeshLambertMaterial({ color: 0x5a8f3c })), rock: mkSharedMat(new THREE.MeshLambertMaterial({ color: 0x8a8580, flatShading: true })) };
    const allTrunks = trees.filter(t => t.kind === 'round' || t.kind === 'pine' || t.kind === 'palm');
    if (allTrunks.length) {
      const tm = new THREE.InstancedMesh(G2.trunk, lam.trunk, allTrunks.length);
      allTrunks.forEach((t, k) => { const h = t.kind === 'palm' ? 9 : t.kind === 'pine' ? 3 : 4; mt.makeScale(t.s, h * t.s, t.s).setPosition(t.x, t.y, t.z); tm.setMatrixAt(k, mt); if (!t.noCol) c.boxes.push(this.addBox(t.x - 0.4 * t.s, t.y, t.z - 0.4 * t.s, t.x + 0.4 * t.s, t.y + h * t.s, t.z + 0.4 * t.s, { noCam: true })); });
      tm.castShadow = true; tm.computeBoundingSphere(); dg.add(tm);
    }
    const crown = (list, geo, sx, sy, oy, colorFn) => {
      if (!list?.length) return; const m = new THREE.InstancedMesh(geo, lam.leaf, list.length);
      list.forEach((t, k) => { mt.makeScale(sx * t.s, sy * t.s, sx * t.s).setPosition(t.x, t.y + oy * t.s, t.z); m.setMatrixAt(k, mt); m.setColorAt(k, colorFn(t)); });
      m.castShadow = true; m.computeBoundingSphere(); dg.add(m);
    };
    crown(kinds.round, G2.round, 3, 3.2, 5.5, t => cand ? col.setHSL((t.x * 0.01) % 1, 0.7, 0.7) : col.setHSL(0.27 + hash2(t.x | 0, t.z | 0) * 0.08, 0.55, 0.3 + hash2(t.z | 0, 3) * 0.12));
    crown(kinds.pine, G2.pine, 2.4, 7, 2, t => cand ? col.set(0xff88cc) : col.setHSL(0.33, 0.45, 0.22 + hash2(t.x | 0, 1) * 0.08));
    crown(kinds.palm, G2.palmLeaf, 1, 1, 9, () => col.set(cand ? 0xffaacc : 0x3f9a3a));
    if (kinds.cactus) { const m = new THREE.InstancedMesh(G2.cactus, lam.cactus, kinds.cactus.length); kinds.cactus.forEach((t, k) => { mt.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y, t.z); m.setMatrixAt(k, mt); c.boxes.push(this.addBox(t.x - 0.5, t.y, t.z - 0.5, t.x + 0.5, t.y + 4, t.z + 0.5, { noCam: true })); }); m.castShadow = true; m.computeBoundingSphere(); dg.add(m); }
    if (kinds.rock) { const m = new THREE.InstancedMesh(G2.rock, lam.rock, kinds.rock.length); kinds.rock.forEach((t, k) => { const s = t.s * 2.2; mt.makeScale(s, s * 0.7, s * 1.2).setPosition(t.x, t.y, t.z); m.setMatrixAt(k, mt); }); m.castShadow = true; m.computeBoundingSphere(); dg.add(m); }
  }
  dropDetail(c) { if (!c.detail) return; c.detail = false; for (const b of c.boxes) this.col.remove(b); c.boxes.length = 0; disposeTree(c.dgroup); c.dgroup = null; }
  makeWater() {
    if (this.water) { disposeTree(this.water); this.water = null; }
    const size = 16000;
    if (G.Q.water) {
      const w = new Water(new THREE.PlaneGeometry(size, size), { textureWidth: 512, textureHeight: 512, waterNormals: TEX.waterNormals(), sunDirection: new THREE.Vector3(0.5, 0.8, 0.2), sunColor: 0xffffff, waterColor: 0x0d4a70, distortionScale: 2.5, fog: true });
      w.material.uniforms.size.value = 6;
      w.rotation.x = -Math.PI / 2; this.water = w;
    } else { this.water = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2), simpleWaterMaterial()); }
    this.water.position.y = this.waterLevel; this.water.renderOrder = 1; this.root.add(this.water);
  }
  makeTrash() {
    const r = mulberry(99), mt = new THREE.Matrix4(), col = new THREE.Color();
    const geo = new THREE.BoxGeometry(1, 1, 1), m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mk = (n, posFn) => { const im = new THREE.InstancedMesh(geo, m, n); for (let k = 0; k < n; k++) { const [x, y, z, s] = posFn(); mt.makeRotationY(r() * 6).scale(new THREE.Vector3(s, s * 0.6, s * 1.4)).setPosition(x, y, z); im.setMatrixAt(k, mt); im.setColorAt(k, col.setHSL(r(), 0.4, 0.45)); } im.computeBoundingSphere(); this.root.add(im); return im; };
    this.trashCity = mk(260, () => { const x = -480 + r() * 960, z = -480 + r() * 960; const onRoad = r() < 0.5; return [onRoad ? Math.round(x / 100) * 100 + (r() - 0.5) * 12 : x, 0.2, onRoad ? z : Math.round(z / 100) * 100 + (r() - 0.5) * 12, 0.4 + r() * 0.5]; });
    this.trashSea = mk(220, () => { const a = r() * 6.28, d = 1600 + r() * 700; return [Math.cos(a) * d + 300, -0.2, Math.sin(a) * d * 0.6, 0.7 + r()]; });
  }
  regionAt(p) { const t = regionTypeAt(p.x, p.z); return { id: t, name: REGIONS[t].name }; }
  isCity(x, z) { return !!REGIONS[regionTypeAt(x, z)].city; }
  /** spawn point on a sidewalk (cities) or open terrain */
  randomSpawn(near, r = 70) {
    for (let k = 0; k < 8; k++) {
      const a = rand(0, Math.PI * 2), d = rand(r * 0.25, r); let x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
      if (this.isCity(x, z)) {
        const bx = Math.floor(x / 100) * 100, bz = Math.floor(z / 100) * 100;
        const [i, j] = cellOf(bx + 50, bz + 50); const bi = Math.floor((bx - (i * CELL - 500)) / 100), bj = Math.floor((bz - (j * CELL - 500)) / 100);
        const side = Math.floor(rand(0, 4)), along = rand(10, 90);
        if (side === 0) { x = bx + along; z = bz + 10; } else if (side === 1) { x = bx + 90; z = bz + along; } else if (side === 2) { x = bx + along; z = bz + 90; } else { x = bx + 10; z = bz + along; }
        return { x, z, y: 0, block: [bx, bz], sidewalk: true };
      }
      const y = this.heightAt(x, z); if (y > 0.5 && y < 140) return { x, z, y };
    }
    return null;
  }
}
const mkShared = g => { g.userData.shared = true; return g; };
const mkSharedMat = m => { m.userData.shared = true; return m; };
