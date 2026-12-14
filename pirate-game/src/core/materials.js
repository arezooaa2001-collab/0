// Shared, cached materials + shader injections (wind sway for vegetation, emissive pulses).
import * as THREE from 'three';
import { woodGrain, ropeTexture, metalTexture } from './textures.js';

const cache = new Map();
export function mat(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }

export const std = (color, o = {}) => mat(`std:${color}:${JSON.stringify(o)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o }));
export const lambert = (color, o = {}) => mat(`lam:${color}:${JSON.stringify(o)}`, () => new THREE.MeshLambertMaterial({ color, ...o }));
export const woodMat = (base = 0x7b4a28, seed = 5) => mat(`wood:${base}:${seed}`, () => new THREE.MeshStandardMaterial({ map: woodGrain({ base, seed }), roughness: 0.82 }));
export const ropeMat = (base = 0xb08a55) => mat(`rope:${base}`, () => { const t = ropeTexture(base).clone(); t.needsUpdate = true; t.repeat.set(1, 8); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); });
export const metalMat = (base = 0x34373d) => mat(`metal:${base}`, () => new THREE.MeshStandardMaterial({ map: metalTexture(base), roughness: 0.45, metalness: 0.75 }));
export const goldMat = () => mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.28, metalness: 1.0, emissive: 0x4a2a00, emissiveIntensity: 0.4 }));
export const silverMat = () => mat('silver', () => new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.25, metalness: 1.0 }));
export const glowMat = (color, intensity = 2.5) => mat(`glow:${color}:${intensity}`, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }));
export const basicMat = (color, o = {}) => mat(`basic:${color}:${JSON.stringify(o)}`, () => new THREE.MeshBasicMaterial({ color, ...o }));

// Global shader time uniform shared by every animated material
export const shaderTime = { value: 0 };
export const windUniform = { value: new THREE.Vector3(1, 0, 0.3) }; // xz direction * strength (y unused)

// Inject wind sway into a standard material. Height above `base` bends along wind.
// For instanced meshes the instance translation phase-shifts the motion.
export function addSway(material, { amount = 0.15, freq = 1.4, heightScale = 0.12, key = 'sway' } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime; shader.uniforms.uWind = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec3 uWind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float hgt = max(position.y, 0.0) * ${heightScale.toFixed(4)};
        float ph = ip.x * 0.13 + ip.z * 0.17;
        float w = length(uWind.xz);
        vec2 wd = w > 0.001 ? uWind.xz / w : vec2(1.0, 0.0);
        // gust fronts roll across the island downwind; everything sways harder as the wind rises (storms)
        vec3 gp = (modelMatrix * vec4(ip, 1.0)).xyz;
        float gust = max(0.0, sin(dot(gp.xz, wd) * 0.12 - uTime * (0.8 + w * 0.8))); gust *= gust * gust;
        float osc = 0.6 + w * 0.45;
        float s = ((sin(uTime * ${freq.toFixed(3)} + ph) * 0.6 + sin(uTime * ${(freq * 2.3).toFixed(3)} + ph * 1.7) * 0.25) * osc + w * 0.8 + gust * (0.25 + w * 0.9)) * ${amount.toFixed(4)} * hgt * hgt;
        transformed.xz += wd * s + vec2(-wd.y, wd.x) * sin(uTime * ${(freq * 1.37).toFixed(3)} + ph * 2.3) * 0.18 * osc * ${amount.toFixed(4)} * hgt * hgt;
        transformed.y -= abs(s) * 0.15;
      }`);
  };
  material.customProgramCacheKey = () => key + amount + freq + heightScale;
  return material;
}

// Emissive flicker for torches/lanterns: uses shaderTime
export function addFlicker(material, key = 'flicker') {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.85 + 0.15 * sin(uTime * 13.0 + vViewPosition.x * 3.0) * sin(uTime * 7.3);`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// Merge a list of meshes (same material) into one geometry, applying their world-relative transforms.
export function bakeGeometry(geo, pos, rot, scale) {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(pos || new THREE.Vector3(), rot instanceof THREE.Quaternion ? rot : new THREE.Quaternion().setFromEuler(rot || new THREE.Euler()), scale instanceof THREE.Vector3 ? scale : new THREE.Vector3(1, 1, 1).multiplyScalar(scale || 1));
  g.applyMatrix4(m);
  return g;
}

// Collects geometries by material and produces merged meshes. Strips non-shared attributes to keep merges compatible.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export class GeoBatch {
  constructor() { this.groups = new Map(); }
  add(material, geometry, matrix) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!this.groups.has(material)) this.groups.set(material, []);
    this.groups.get(material).push(g);
  }
  addMesh(mesh, parentInverse) {
    mesh.updateMatrixWorld(true);
    const m = mesh.matrixWorld.clone(); if (parentInverse) m.premultiply(parentInverse);
    this.add(mesh.material, mesh.geometry, m);
  }
  build(target, { castShadow = true, receiveShadow = true } = {}) {
    const out = [];
    for (const [material, list] of this.groups) {
      const hasColor = list.some((g) => g.attributes.color);
      if (hasColor) for (const g of list) if (!g.attributes.color) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material); mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
      if (target) target.add(mesh); out.push(mesh);
      list.forEach((g) => g.dispose());
    }
    this.groups.clear();
    return out;
  }
}

// ---------------------------------------------------------------- static batching
// Merge the static meshes under `root` by material (and shadow flags), optionally per spatial cell, to cut draw calls.
// Subtrees listed in `keep` (animated / toggled / referenced parts), hidden subtrees, userData.noBatch, instanced,
// skinned, morphed or multi-material meshes are left untouched. Returns the number of meshes removed.
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _c = new THREE.Vector3();
export function batchStatic(root, { keep = [], cell = 0, min = 2, dedup = false, skipBatched = false } = {}) {
  const keepSet = keep instanceof Set ? keep : new Set(keep.filter(Boolean));
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  if (dedup) dedupMaterials(root, keepSet);
  const groups = new Map(); const base = THREE.Object3D.prototype.onBeforeRender;
  const visit = (o) => {
    if (o !== root && (keepSet.has(o) || !o.visible || o.userData.noBatch)) return;
    for (const ch of o.children) visit(ch);
    if (o === root || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || Array.isArray(o.material) || (skipBatched && o.name === 'batch')) return;
    const g = o.geometry; if (!g || !g.attributes.position || g.morphAttributes?.position || o.onBeforeRender !== base || o.customDepthMaterial || o.customDistanceMaterial || o.children.length) return;
    const attrs = Object.keys(g.attributes).filter((n) => ['position', 'normal', 'uv', 'color'].includes(n)).sort().join(',');
    let ck = '';
    if (cell) { if (!g.boundingSphere) g.computeBoundingSphere(); _c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); ck = Math.floor(_c.x / cell) + ':' + Math.floor(_c.z / cell); }
    const k = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${o.frustumCulled ? 1 : 0}|${attrs}|${ck}`;
    let L = groups.get(k); if (!L) groups.set(k, (L = [])); L.push(o);
  };
  visit(root);
  let removed = 0; const emptied = new Set();
  for (const list of groups.values()) {
    if (list.length < min) continue;
    const geos = []; const indexed = list.every((o) => o.geometry.index); // keep shared vertices when every part has them
    for (const o of list) {
      let g = indexed ? o.geometry.clone() : o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n);
      _rel.multiplyMatrices(_inv, o.matrixWorld); g.applyMatrix4(_rel);
      if (_rel.determinant() < 0 && o.material.side !== THREE.DoubleSide) flipWinding(g); // mirrored parts keep facing out
      g.clearGroups(); geos.push(g);
    }
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    const a = list[0]; const m = new THREE.Mesh(merged, a.material);
    m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.renderOrder = a.renderOrder; m.frustumCulled = a.frustumCulled; m.name = 'batch';
    root.add(m);
    for (const o of list) { if (o.parent) emptied.add(o.parent); o.parent?.remove(o); removed++; }
    removed--;
  }
  // drop plain groups that batching left empty (and their parents if that empties them too); nothing else
  for (let o of emptied) while (o && o !== root && !o.children.length && !o.isMesh && (o.type === 'Group' || o.type === 'Object3D') && !keepSet.has(o)) { const p = o.parent; p?.remove(o); o = p; }
  return removed;
}
function flipWinding(g) {
  if (g.index) { const a = g.index.array; for (let i = 0; i + 2 < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } return; }
  for (const n of Object.keys(g.attributes)) {
    const at = g.attributes[n]; const s = at.itemSize; const a = at.array;
    for (let i = 0; i + 2 < at.count; i += 3) for (let j = 0; j < s; j++) { const p = (i + 1) * s + j, q = (i + 2) * s + j; const t = a[p]; a[p] = a[q]; a[q] = t; }
  }
}
// Objects a model exposes for animation: anything with a function in its userData (update, setOpen, setDoorOpen...),
// anything referenced from a userData field (e.g. userData.beam, userData.flag, userData.crane) and every ship model.
export function animatedRefs(root, into = new Set()) {
  root.traverse((o) => {
    const u = o.userData; if (!u) return;
    if (u.dynamic || (o.name && o.name.startsWith('ship:'))) into.add(o);
    for (const k of Object.keys(u)) { const v = u[k]; if (typeof v === 'function') into.add(o); else if (v && v.isObject3D) into.add(v); else if (Array.isArray(v)) for (const x of v) if (x && x.isObject3D) into.add(x); }
  });
  return into;
}

// Identical-looking materials created separately (same type, colours, maps, flags) → one shared instance, so they
// can batch together. Materials referenced from userData (animated: lamps, water...) or with shader hooks are left alone.
const _matProps = ['color', 'emissive', 'emissiveIntensity', 'roughness', 'metalness', 'opacity', 'transparent', 'side', 'flatShading', 'vertexColors', 'alphaTest', 'depthWrite', 'depthTest', 'blending', 'fog', 'toneMapped', 'wireframe', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'shininess', 'specular', 'envMapIntensity', 'clearcoat', 'sheen', 'transmission'];
const _mapProps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'envMap', 'lightMap', 'specularMap', 'displacementMap'];
function matKey(m) {
  if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if (m.isShaderMaterial || m.isRawShaderMaterial) return null;
  const parts = [m.type];
  for (const k of _matProps) { const v = m[k]; if (v === undefined) continue; parts.push(v && v.isColor ? v.getHexString() : typeof v === 'number' ? +v.toFixed(4) : v); }
  for (const k of _mapProps) { const v = m[k]; parts.push(v ? v.uuid : '-'); }
  try { parts.push(JSON.stringify(m.userData || {})); } catch { return null; }
  return parts.join('|');
}
export function dedupMaterials(root, keepSet = new Set()) {
  const protect = new Set();
  root.traverse((o) => { const u = o.userData; if (!u) return; for (const k of Object.keys(u)) { const v = u[k]; if (v && v.isMaterial) protect.add(v); else if (Array.isArray(v)) for (const x of v) if (x && x.isMaterial) protect.add(x); } });
  const canon = new Map();
  const visit = (o) => {
    if (o !== root && keepSet.has(o)) return;
    for (const ch of o.children) visit(ch);
    if (!o.isMesh || Array.isArray(o.material) || protect.has(o.material)) return;
    const k = matKey(o.material); if (!k) return;
    const c = canon.get(k); if (!c) canon.set(k, o.material); else if (c !== o.material) o.material = c;
  };
  visit(root);
}

// ---------------------------------------------------------------- shadow proxies
// The shadow pass ignores materials (it only needs depth), so every static opaque caster under `root` can be merged
// into a few position-only meshes per spatial cell, drawn ONLY by the sun's shadow camera (layer SHADOW_LAYER).
// The originals keep rendering normally but stop casting. Cuts hundreds of shadow draw calls to a handful.
export const SHADOW_LAYER = 1;
const _proxyMats = {};
export function shadowProxy(root, { keep = [], cell = 70 } = {}) {
  const keepSet = keep instanceof Set ? keep : new Set(keep.filter(Boolean));
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const groups = new Map(); const base = THREE.Object3D.prototype.onBeforeRender;
  const visit = (o) => {
    if (o !== root && (keepSet.has(o) || !o.visible || o.userData.noBatch)) return;
    for (const ch of o.children) visit(ch);
    if (!o.isMesh || !o.castShadow || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.layers.mask !== 1) return;
    const m = o.material; const g = o.geometry;
    if (!g || !g.attributes.position || m.transparent || m.alphaTest > 0 || m.alphaMap || !m.visible || g.morphAttributes?.position || o.onBeforeRender !== base || o.customDepthMaterial) return;
    if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return; // vertex-animated (wind sway etc.)
    if (!g.boundingSphere) g.computeBoundingSphere(); _c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
    const side = m.shadowSide ?? m.side; const k = side + '|' + Math.floor(_c.x / cell) + ':' + Math.floor(_c.z / cell);
    let L = groups.get(k); if (!L) groups.set(k, (L = { side, list: [] })); L.list.push(o);
  };
  visit(root);
  let n = 0;
  for (const { side, list } of groups.values()) {
    const geos = []; const indexed = list.every((o) => o.geometry.index);
    for (const o of list) {
      const src = o.geometry.index && !indexed ? o.geometry.toNonIndexed() : o.geometry;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', src.attributes.position.clone()); if (indexed) g.setIndex(src.index.clone()); if (src !== o.geometry) src.dispose();
      _rel.multiplyMatrices(_inv, o.matrixWorld); g.applyMatrix4(_rel);
      if (_rel.determinant() < 0 && side !== THREE.DoubleSide) flipWinding(g);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose()); if (!merged) continue;
    merged.computeBoundingSphere();
    const mat = _proxyMats[side] || (_proxyMats[side] = new THREE.MeshBasicMaterial({ side, colorWrite: false }));
    const p = new THREE.Mesh(merged, mat); p.name = 'shadowProxy'; p.castShadow = true; p.receiveShadow = false; p.layers.set(SHADOW_LAYER); p.userData.noBatch = true;
    root.add(p); n++;
    for (const o of list) o.castShadow = false;
  }
  return n;
}
