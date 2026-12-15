// Shared builders for non-earth dimensions
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { stdMat, textTex, mat, BOXB } from '../world/textures.js';
import { mulberry, TAU } from '../core/util.js';

/** heightfield terrain mesh (single draw call) */
export function makeTerrain(dim, size, seg, hf, cf, o = {}) {
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), col = new THREE.Color();
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (o.cx || 0), z = pos.getZ(k) + (o.cz || 0), h = hf(x, z); pos.setY(k, h); cf(x, z, h, col); cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, o.mat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? 0.92, metalness: o.metal ?? 0, flatShading: !!o.flat }));
  m.position.set(o.cx || 0, 0, o.cz || 0); m.receiveShadow = true; dim.root.add(m); return m;
}
/** add a solid box mesh + collider */
export function block(dim, x0, y0, z0, x1, y1, z1, material, o = {}) {
  const m = new THREE.Mesh(BOXB(), material); m.scale.set(x1 - x0, y1 - y0, z1 - z0); m.position.set((x0 + x1) / 2, y0, (z0 + z1) / 2); m.castShadow = !o.noShadow; m.receiveShadow = true; dim.root.add(m);
  if (!o.noCol) dim.addBox(x0, y0, z0, x1, y1, z1, o.box || {}); return m;
}
/** floating Persian sign */
export function sign(dim, text, x, y, z, w = 8, o = {}) {
  const t = textTex(Array.isArray(text) ? text : [text], { w: 1024, h: Array.isArray(text) ? 160 * text.length : 220, fg: o.fg || '#fff', glow: o.glow || '#000', bg: o.bg });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (Array.isArray(text) ? 0.16 * text.length : 0.21)), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  m.position.set(x, y, z); if (o.ry !== undefined) m.rotation.y = o.ry; dim.root.add(m); if (o.face) dim.faceCam = (dim.faceCam || []).concat(m); return m;
}
/** swirling portal that returns to earth (or opens the worlds menu) */
export function portal(dim, x, z, o = {}) {
  const g = new THREE.Group(); const y = o.y ?? dim.heightAt(x, z);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3, 0.4, 12, 48), stdMat(o.color || 0xb388ff, { e: o.color || 0x7c4dff, ei: 2 })); ring.position.y = 3.6; g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.8, 40), new THREE.MeshBasicMaterial({ color: 0x18ffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide })); disc.position.y = 3.6; g.add(disc);
  g.position.set(x, y, z); if (o.ry) g.rotation.y = o.ry; dim.root.add(g);
  sign(dim, o.label || 'دروازه بازگشت به زمین 🌍', x, y + 8, z, 9, { ry: o.ry });
  dim.addInteract({ pos: new THREE.Vector3(x, y + 1, z), r: 5, label: o.label || '🌀 بازگشت به زمین', act: o.act || (() => G.world.switchDim('earth')) });
  dim.addInteract({ pos: new THREE.Vector3(x, y + 1, z + 0.01), r: 5, label: '🪐 سفر به دنیاهای دیگر', act: () => G.ui.worldsMenu() });
  (dim.anims ||= []).push(dt => { disc.rotation.z += dt * 2; disc.material.color.setHSL((G.time * 0.2) % 1, 1, 0.6); ring.rotation.z -= dt * 0.7; });
  return g;
}
/** instanced scatter of a geometry over a heightfield */
export function scatter(dim, geo, material, n, seed, area, hf, o = {}) {
  const r = mulberry(seed), im = new THREE.InstancedMesh(geo, material, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(); let k = 0;
  for (let i = 0; i < n * 3 && k < n; i++) {
    const x = (r() - 0.5) * area, z = (r() - 0.5) * area; if (o.avoid && Math.hypot(x, z) < o.avoid) continue; if (o.filter && !o.filter(x, z)) continue;
    const sc = (o.smin ?? 0.6) + r() * ((o.smax ?? 1.6) - (o.smin ?? 0.6)); e.set(o.tilt ? (r() - 0.5) * o.tilt : 0, r() * TAU, o.tilt ? (r() - 0.5) * o.tilt : 0); q.setFromEuler(e); s.set(sc, sc * (o.yMul || 1), sc); p.set(x, hf(x, z) + (o.y || 0) * sc, z); m4.compose(p, q, s); im.setMatrixAt(k, m4);
    if (o.colors) im.setColorAt(k, col.set(o.colors[Math.floor(r() * o.colors.length)]));
    if (o.collide) dim.addBox(x - o.collide * sc, p.y - (o.y || 0) * sc, z - o.collide * sc, x + o.collide * sc, p.y + (o.colH || 3) * sc, z + o.collide * sc);
    k++;
  }
  im.count = k; im.castShadow = o.shadow !== false; im.receiveShadow = true; im.computeBoundingSphere(); dim.root.add(im); return im;
}
export const anim = (dim, dt) => { for (const f of dim.anims || []) f(dt); for (const m of dim.faceCam || []) m.lookAt(G.camera.position.x, m.position.y, G.camera.position.z); };
