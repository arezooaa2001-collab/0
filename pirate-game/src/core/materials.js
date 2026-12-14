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
