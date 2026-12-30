// Loads the game's own model packs: quantised geometry in JSON + separate textures.
// A pack holds rigid parts (wheels, rotors...) or a skinned body with animation clips.
import { Q } from '../gfx/globals.js';

const cache = new Map(), built = new Set();

function bytes(s) {
  const bin = atob(s), n = bin.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeGeometry(THREE, e) {
  const g = new THREE.BufferGeometry(), n = e.n;
  const q = new Uint16Array(bytes(e.p).buffer), P = new Float32Array(n * 3), b = e.pb;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = b[k] + q[i * 3 + k] / 65535 * (b[k + 3] - b[k]);
  const o = new Int8Array(bytes(e.o).buffer), N = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) { N[i * 4] = o[i * 3]; N[i * 4 + 1] = o[i * 3 + 1]; N[i * 4 + 2] = o[i * 3 + 2]; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  if (e.u) {
    const uq = new Uint16Array(bytes(e.u).buffer), U = new Float32Array(n * 2), ub = e.ub;
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) U[i * 2 + k] = ub[k] + uq[i * 2 + k] / 65535 * (ub[k + 2] - ub[k]);
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  }
  if (e.j) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(bytes(e.j)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(bytes(e.w), 4, true));
  }
  const ib = bytes(e.i).buffer;
  g.setIndex(new THREE.BufferAttribute(e.i32 ? new Uint32Array(ib) : new Uint16Array(ib), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export function decodeClip(THREE, c, names, posScale = 1) {
  const tracks = [], T = new Float32Array(c.n);
  for (let i = 0; i < c.n; i++) T[i] = i / c.fps;
  if (c.r) {
    const q = new Int16Array(bytes(c.r).buffer);
    c.rn.forEach((j, k) => {
      const v = new Float32Array(c.n * 4), o = k * c.n * 4;
      for (let i = 0; i < c.n * 4; i++) v[i] = q[o + i] / 32767;
      tracks.push(new THREE.QuaternionKeyframeTrack(names[j] + '.quaternion', T, v));
    });
  }
  if (c.t) {
    const q = new Uint16Array(bytes(c.t).buffer);
    c.tn.forEach((j, k) => {
      const v = new Float32Array(c.n * 3), o = k * c.n * 3, b = c.tb[k];
      for (let i = 0; i < c.n; i++) for (let a = 0; a < 3; a++) v[i * 3 + a] = (b[a] + q[o + i * 3 + a] / 65535 * (b[a + 3] - b[a])) * posScale;
      tracks.push(new THREE.VectorKeyframeTrack(names[j] + '.position', T, v));
    });
  }
  const clip = new THREE.AnimationClip(c.name, (c.n - 1) / c.fps, tracks);
  clip.userData = c.meta || {};
  return clip;
}

function image(url) {
  return new Promise((ok, no) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => ok(im);
    im.onerror = () => no(new Error('image ' + url));
    im.src = url;
  });
}

export async function loadTexture(THREE, url, { srgb = false, repeat = false, aniso = 4, mip = true } = {}) {
  const im = await image(url), t = new THREE.Texture(im);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export class Pack {
  constructor(THREE, d, base) {
    this.THREE = THREE; this.d = d; this.id = d.id; this.meta = d.meta || {}; this.box = d.box; this.base = base;
  }
  async build() {
    const { THREE, d, base } = this;
    this.geos = d.prims.map(p => decodeGeometry(THREE, p));
    this.mats = await Promise.all(d.mats.map(async m => {
      const o = { roughness: m.rough ?? 1, metalness: m.metal ?? 0 };
      const jobs = [];
      const rep = !!d.repeat;
      if (m.c) jobs.push(loadTexture(THREE, base + 't/' + m.c, { srgb: true, repeat: rep }).then(t => { o.map = t; }));
      if (m.n) jobs.push(loadTexture(THREE, base + 't/' + m.n, { repeat: rep }).then(t => { o.normalMap = t; }));
      if (m.o) jobs.push(loadTexture(THREE, base + 't/' + m.o, { repeat: rep }).then(t => { o.roughnessMap = o.metalnessMap = o.aoMap = t; o.roughness = 1; o.metalness = 1; }));
      if (m.e) jobs.push(loadTexture(THREE, base + 't/' + m.e, { srgb: true, repeat: rep }).then(t => { o.emissiveMap = t; o.emissive = new THREE.Color(1, 1, 1); }));
      await Promise.all(jobs);
      const mat = new THREE.MeshStandardMaterial(o);
      if (m.col) mat.color.setRGB(...m.col);
      if (m.blend) { mat.transparent = true; mat.depthWrite = false; } else if (m.alpha) { mat.alphaTest = d.kind === 'skin' ? 0.3 : 0.4; mat.side = THREE.DoubleSide; mat.alphaToCoverage = Q.level >= 2; }
      if (m.ds) mat.side = THREE.DoubleSide;
      if (o.normalMap) mat.normalScale.set(1, 1);
      return mat;
    }));
    if (d.kind === 'skin') {
      const names = d.joints.map(j => j.n);
      this.ibm = [];
      const f = new Float32Array(bytes(d.ibm).buffer);
      for (let i = 0; i < names.length; i++) this.ibm.push(new THREE.Matrix4().fromArray(f, i * 16));
      this.clips = (d.clips || []).map(c => decodeClip(THREE, c, names));
    }
    return this;
  }
  instantiate(o = {}) {
    const { THREE, d } = this, root = new THREE.Group();
    root.name = d.id;
    const mat = i => (o.cloneMaterials ? (o._m ??= [])[i] ??= this.mats[i].clone() : this.mats[i]);
    if (d.kind === 'skin') {
      const bones = d.joints.map(j => {
        const b = new THREE.Bone();
        b.name = j.n; b.position.fromArray(j.t); b.quaternion.fromArray(j.r);
        if (j.s) b.scale.fromArray(j.s);
        return b;
      });
      const holder = new THREE.Group();
      if (d.rootM) { holder.matrix.fromArray(d.rootM); holder.matrix.decompose(holder.position, holder.quaternion, holder.scale); }
      d.joints.forEach((j, i) => (j.p < 0 ? holder : bones[j.p]).add(bones[i]));
      root.add(holder);
      root.updateMatrixWorld(true);
      const skel = new THREE.Skeleton(bones, this.ibm);
      const meshes = this.geos.map((g, i) => {
        const m = new THREE.SkinnedMesh(g, mat(d.prims[i].mat));
        m.bind(skel, new THREE.Matrix4());
        m.castShadow = true; m.receiveShadow = true;
        holder.add(m);
        // fixed, generous bounds: the exact ones would be recomputed from every vertex
        const b = this.box ?? [-1, 0, -1, 1, 2, 1], inv = holder.matrixWorld.clone().invert(), c = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), s = new THREE.Vector3().setFromMatrixScale(inv);
        m.boundingSphere = new THREE.Sphere(c.applyMatrix4(inv), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * .72 * Math.max(s.x, s.y, s.z));
        return m;
      });
      const byName = {};
      for (const b of bones) byName[b.name] = b;
      return { root, holder, bones, bone: byName, meshes, skeleton: skel, pack: this };
    }
    const parts = {};
    d.parts.forEach((p, i) => {
      const g = new THREE.Group();
      g.position.fromArray(p.at); g.name = p.name;
      parts[p.name] = g;
      root.add(g);
    });
    const list = d.parts.map(p => parts[p.name]);
    const meshes = this.geos.map((g, i) => {
      const m = new THREE.Mesh(g, mat(d.prims[i].mat));
      m.castShadow = !this.d.mats[d.prims[i].mat].blend; m.receiveShadow = true;
      list[d.prims[i].part].add(m);
      return m;
    });
    return { root, parts, meshes, pack: this };
  }
}

// Shared human motion library: rotations fit every avatar, pelvis heights scale with the hips.
let humanLib = null;
export async function loadHumanClips(THREE, base, hip) {
  humanLib ??= fetch(base + 'm/human_anims.json').then(r => r.json());
  const L = await humanLib, out = {};
  for (const c of L.clips) out[c.name] = decodeClip(THREE, c, L.names, hip);
  return out;
}

// between two worlds the graphics card lets go of every model; what is needed again goes up again
export function restPacks() { for (const p of built) { for (const g of p.geos) g.dispose(); for (const m of p.mats) { for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) m[k]?.dispose(); m.dispose(); } } }

export function loadPack(id, base, THREE) {
  const key = base + id;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const r = await fetch(base + 'm/' + id + '.json');
      if (!r.ok) throw new Error('pack ' + id + ' ' + r.status);
      const p = await new Pack(THREE, await r.json(), base).build(); built.add(p); return p;
    })().catch(e => { cache.delete(key); throw e; }));
  }
  return cache.get(key);
}
