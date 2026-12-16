// City street furniture & rooftop clutter: instanced, vertex-coloured, one draw call per prop type per chunk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../core/util.js';

const cache = {};
function part(g, c, lamp = 0) {
  g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count, a = new Float32Array(n * 3), l = new Float32Array(n).fill(lamp);
  for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aLamp', new THREE.BufferAttribute(l, 1)); return g;
}
const B = (w, h, d, x, y, z, c, l) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c, l);
const C = (r0, r1, h, x, y, z, c, seg = 10) => part(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), c);
const WOOD = [0.42, 0.26, 0.14], IRON = [0.09, 0.1, 0.11], STEEL = [0.55, 0.57, 0.6], CONC = [0.62, 0.6, 0.56];
const merge = (list) => { const g = mergeGeometries(list); g.computeBoundingSphere(); g.userData.shared = true; return g; };

export function propGeos() {
  if (cache.g) return cache.g;
  const g = {};
  // bench facing +z
  { const p = []; for (let i = 0; i < 3; i++) p.push(B(1.8, 0.05, 0.13, 0, 0.45, -0.12 + i * 0.15, WOOD)); for (let i = 0; i < 2; i++) { const s = part(new THREE.BoxGeometry(1.8, 0.11, 0.04).rotateX(-0.25).translate(0, 0.64 + i * 0.15, -0.25 - i * 0.03), WOOD); p.push(s); }
    for (const x of [-0.8, 0.8]) { p.push(B(0.06, 0.45, 0.5, x, 0.22, 0, IRON)); p.push(B(0.06, 0.5, 0.06, x, 0.65, -0.27, IRON)); p.push(B(0.06, 0.05, 0.42, x, 0.62, -0.02, IRON)); } g.bench = merge(p); }
  // litter bin
  g.bin = merge([C(0.28, 0.24, 0.85, 0, 0.43, 0, [0.12, 0.28, 0.18], 14), C(0.3, 0.3, 0.07, 0, 0.88, 0, [0.08, 0.18, 0.12], 14), C(0.2, 0.2, 0.02, 0, 0.92, 0, [0.02, 0.02, 0.02], 12), C(0.29, 0.29, 0.06, 0, 0.62, 0, STEEL, 14)]);
  // fire hydrant
  g.hydrant = merge([C(0.17, 0.2, 0.08, 0, 0.04, 0, [0.6, 0.05, 0.04]), C(0.13, 0.14, 0.5, 0, 0.32, 0, [0.75, 0.07, 0.05]), part(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.57, 0), [0.75, 0.07, 0.05]), C(0.03, 0.03, 0.06, 0, 0.71, 0, [0.6, 0.55, 0.2]), part(new THREE.CylinderGeometry(0.055, 0.055, 0.36, 8).rotateZ(Math.PI / 2).translate(0, 0.4, 0), [0.7, 0.62, 0.25]), part(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8).rotateX(Math.PI / 2).translate(0, 0.38, 0.14), [0.75, 0.07, 0.05])]);
  // planter with shrub
  { const sh = new THREE.IcosahedronGeometry(0.45, 1); const pp = sh.attributes.position; for (let i = 0; i < pp.count; i++) { const k = 1 + 0.18 * Math.sin(pp.getX(i) * 13 + pp.getZ(i) * 9) * Math.cos(pp.getY(i) * 11); pp.setXYZ(i, pp.getX(i) * k * 1.3, pp.getY(i) * k * 0.8, pp.getZ(i) * k); } sh.computeVertexNormals(); sh.translate(0, 0.85, 0);
    g.planter = merge([B(1.4, 0.55, 0.7, 0, 0.275, 0, CONC), B(1.3, 0.05, 0.6, 0, 0.55, 0, [0.18, 0.12, 0.08]), part(sh, [0.16, 0.36, 0.1])]); }
  // bus shelter (open to +z)
  g.bus = merge([B(3.6, 0.1, 1.5, 0, 2.45, 0, [0.85, 0.86, 0.88]), B(3.5, 1.9, 0.05, 0, 1.3, -0.68, [0.16, 0.22, 0.28]), ...[-1.75, 1.75].flatMap(x => [B(0.08, 2.4, 0.08, x, 1.2, -0.68, STEEL), B(0.08, 2.4, 0.08, x, 1.2, 0.68, STEEL), B(0.05, 1.9, 1.3, x, 1.3, 0, [0.16, 0.22, 0.28])]), B(2.2, 0.06, 0.4, 0, 0.48, -0.42, WOOD), B(0.08, 2.9, 0.08, 2.3, 1.45, 0.75, STEEL), B(0.6, 0.6, 0.06, 2.3, 2.75, 0.75, [0.1, 0.35, 0.8])]);
  // traffic light: pole + arm over the road (+z) + signal head with 3 lamps (aLamp 1 red, 2 amber, 3 green)
  { const p = [C(0.11, 0.14, 5.6, 0, 2.8, 0, [0.2, 0.21, 0.22], 10), part(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 8).rotateX(Math.PI / 2).translate(0, 5.45, 2.1), [0.2, 0.21, 0.22]), B(0.38, 1.05, 0.3, 0, 4.85, 3.9, [0.04, 0.04, 0.045]), B(0.3, 0.9, 0.22, 0, 2.6, 0.2, [0.04, 0.04, 0.045])];
    [[1, 5.18], [2, 4.85], [3, 4.52]].forEach(([l, y]) => { p.push(part(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12).rotateX(Math.PI / 2).translate(0, y, 4.06), [0.15, 0.15, 0.15], l)); p.push(part(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12).rotateX(Math.PI / 2).translate(0, y, 3.74), [0.15, 0.15, 0.15], l)); });
    p.push(part(new THREE.BoxGeometry(0.2, 0.2, 0.04).translate(0, 2.85, 0.33), [0.15, 0.15, 0.15], 4), part(new THREE.BoxGeometry(0.2, 0.2, 0.04).translate(0, 2.4, 0.33), [0.15, 0.15, 0.15], 5)); g.light = merge(p); }
  // rooftop: AC unit, water tank, antenna mast
  g.ac = merge([B(1.6, 0.9, 1.1, 0, 0.45, 0, [0.72, 0.73, 0.74]), C(0.4, 0.4, 0.06, 0.35, 0.93, 0, [0.15, 0.15, 0.16], 12), B(0.5, 0.25, 0.3, -0.5, 0.2, 0.7, STEEL)]);
  g.tank = merge([C(1.3, 1.3, 2.2, 0, 2.6, 0, [0.45, 0.32, 0.2], 16), part(new THREE.ConeGeometry(1.35, 0.7, 16).translate(0, 4.05, 0), [0.3, 0.22, 0.15]), ...[[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].map(([x, z]) => B(0.12, 1.5, 0.12, x, 0.75, z, IRON)), B(2.2, 0.1, 2.2, 0, 1.5, 0, IRON)]);
  g.mast = merge([C(0.06, 0.12, 7, 0, 3.5, 0, STEEL, 6), B(1.2, 0.04, 0.04, 0, 5.2, 0, STEEL), B(0.8, 0.04, 0.04, 0, 6.1, 0, STEEL), part(new THREE.SphereGeometry(0.12, 8, 6).translate(0, 7.05, 0), [1.6, 0.1, 0.1], 6)]);
  return cache.g = g;
}

/** vertex-coloured standard material; traffic-light lamps cycle red/amber/green per intersection; aLamp 6 = blinking beacon */
export function propMaterial(U) {
  if (cache.m) return cache.m;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7, metalness: 0.15 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uNight = U.uNight;
    sh.vertexShader = 'attribute float aLamp; varying float vLamp; varying float vPhase;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLamp = aLamp; vPhase = 0.0;
      #ifdef USE_INSTANCING
        vec2 ip = instanceMatrix[3].xz; vec2 g = floor(ip / 100.0 + 0.5); vPhase = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
      #endif`);
    sh.fragmentShader = 'uniform float uTime; uniform float uNight; varying float vLamp; varying float vPhase;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vLamp > 0.5) {
        float ph = fract(uTime / 24.0 + vPhase); vec3 L = vec3(0.0);
        if (vLamp < 1.5) L = vec3(1.0, 0.06, 0.03) * step(ph, 0.46);
        else if (vLamp < 2.5) L = vec3(1.0, 0.6, 0.02) * step(0.46, ph) * step(ph, 0.54);
        else if (vLamp < 3.5) L = vec3(0.1, 1.0, 0.35) * step(0.54, ph);
        else if (vLamp < 4.5) L = vec3(1.0, 0.3, 0.05) * step(ph, 0.5);
        else if (vLamp < 5.5) L = vec3(0.8, 0.95, 1.0) * step(0.5, ph);
        else L = vec3(1.0, 0.1, 0.05) * step(0.5, fract(uTime * 0.7 + vPhase)) * (0.3 + uNight);
        totalEmissiveRadiance += L * 5.0; diffuseColor.rgb = mix(diffuseColor.rgb, L, min(1.0, length(L)));
      }`);
  };
  m.customProgramCacheKey = () => 'props1'; m.userData.shared = true;
  return cache.m = m;
}

/** sidewalk slots for a block: side -> [x, z, yaw] facing the road */
export function blockSlots(bx, bz) {
  const out = [], ts = [22, 36, 64, 78];
  for (const t of ts) { out.push([bx + t, bz + 10.9, Math.PI, 'N', t]); out.push([bx + t, bz + 89.1, 0, 'S', t]); out.push([bx + 10.9, bz + t, -Math.PI / 2, 'W', t]); out.push([bx + 89.1, bz + t, Math.PI / 2, 'E', t]); }
  return out;
}
export const propHash = (x, z, k = 0) => hash2((x * 7.31 + k * 13) | 0, (z * 3.17 - k * 7) | 0);
