// جلوه‌های سبک: سایهٔ تماسی زیر دونده‌ها (به‌جای سایهٔ کامل روی گوشی‌ها هم کار می‌کند)
import * as THREE from 'three';
import { clamp } from './util.js';

const MAX = 12;

export class ContactShadows {
  constructor(scene, softTex) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    // ترکیب ضربی: رنگ سفید بی‌اثر است و هرچه تیره‌تر، سایه پررنگ‌تر (بافت نرم لبه‌ها را محو می‌کند)
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uMap: { value: softTex } },
      vertexShader: `varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vC; void main(){ float a = texture2D(uMap, vUv).a; gl_FragColor = vec4(mix(vec3(1.0), vC, a), 1.0); }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.c = new THREE.Color();
    this.near = [];
  }
  // pw: دنیای فیزیکی مرحله؛ list: [{pos, visible}]
  update(pw, list) {
    let n = 0;
    for (const it of list) {
      if (n >= MAX) break;
      if (!it || !it.visible) continue;
      const P = it.pos;
      const top = this.groundBelow(pw, P);
      if (top === null) continue;
      const h = P.y - top;
      if (h < -0.3 || h > 7) continue;
      const k = clamp(1 - h / 7, 0, 1);
      const size = 1.15 * (0.55 + 0.45 * k);
      this.p.set(P.x, top + 0.025, P.z);
      this.s.set(size, 1, size);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      // ضربی: سفید = بی‌اثر، تیره = سایه
      const d = 1 - 0.55 * k;
      this.mesh.setColorAt(n, this.c.setRGB(d, d, d));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  groundBelow(pw, P) {
    let best = null;
    for (const c of pw.nearby(P, 1.5, this.near)) {
      if (!c.solid || c.top > P.y + 0.2 || !c.p || c.hidden) continue;
      let inside;
      const dx = P.x - c.cx, dz = P.z - c.cz;
      if (c.shape === 'cyl') inside = dx * dx + dz * dz < c.r * c.r;
      else {
        const lx = c.cos * dx - c.sin * dz, lz = c.sin * dx + c.cos * dz;
        inside = Math.abs(lx) < c.hx && Math.abs(lz) < c.hz;
      }
      if (inside && (best === null || c.top > best)) best = c.top;
    }
    return best;
  }
  dispose() {
    this.mesh.parent && this.mesh.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
