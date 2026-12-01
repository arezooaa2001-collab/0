// کلید گنج سه‌بعدی در مسیر: حلقه، تنه، دندانه و نگین با درخشش؛ می‌چرخد و بالا-پایین می‌رود.
// هندسه‌ها یک بار ساخته و بین کلیدها مشترک‌اند؛ هر کلید فقط مواد خودش را دارد و در dispose آزادشان می‌کند.
import * as THREE from 'three';
import { CHESTS, KEYS } from './collect-data.js';

let GEO = null;
function geos() {
  if (GEO) return GEO;
  GEO = {
    bow: new THREE.TorusGeometry(0.26, 0.075, 8, 22),
    shaft: new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8),
    tooth: new THREE.BoxGeometry(0.2, 0.08, 0.09),
    gem: new THREE.OctahedronGeometry(0.1, 0),
    beam: new THREE.CylinderGeometry(0.1, 0.45, 7, 12, 1, true),
  };
  return GEO;
}
const GEM = { wood: '#3de1ff', silver: '#4da3ff', gold: '#ff3d6a' };

export class KeyPickup {
  // spot: { x, y, z, tier }؛ fx = کیفیت با افکت (پرتو نور و جرقه)
  constructor(game, spot) {
    this.g = game;
    this.spot = spot;
    this.tier = spot.tier;
    const G = geos(), C = CHESTS[spot.tier];
    const color = new THREE.Color(C.color);
    this.metal = new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.28, emissive: color.clone().multiplyScalar(0.55) });
    this.gemMat = new THREE.MeshStandardMaterial({ color: GEM[spot.tier], emissive: new THREE.Color(GEM[spot.tier]).multiplyScalar(1.2), roughness: 0.2 });
    const key = new THREE.Group();
    const bow = new THREE.Mesh(G.bow, this.metal);
    bow.position.y = 0.36;
    const shaft = new THREE.Mesh(G.shaft, this.metal);
    shaft.position.y = -0.18;
    const t1 = new THREE.Mesh(G.tooth, this.metal);
    t1.position.set(0.1, -0.5, 0);
    const t2 = new THREE.Mesh(G.tooth, this.metal);
    t2.position.set(0.08, -0.34, 0);
    t2.scale.x = 0.7;
    const gem = new THREE.Mesh(G.gem, this.gemMat);
    gem.position.y = 0.36;
    key.add(bow, shaft, t1, t2, gem);
    key.rotation.z = 0.25;
    key.scale.setScalar(1.35);
    this.root = new THREE.Group();
    this.root.add(key);
    // هالهٔ نرم (همیشه) و پرتو کم‌رنگ رو به آسمان (فقط کیفیت با افکت) تا از دور دیده شود
    this.glowMat = new THREE.SpriteMaterial({ map: game.assets.soft, color: new THREE.Color(C.glow), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.scale.setScalar(2.2);
    this.root.add(this.glow);
    this.fx = !!(game.quality && game.quality.fx);
    if (this.fx) {
      this.beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.glow), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(G.beam, this.beamMat);
      beam.position.y = 3.6;
      this.root.add(beam);
    }
    this.root.position.set(spot.x, spot.y, spot.z);
    this.root.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
    game.scene.add(this.root);
    this.sp = { x: spot.x, y: spot.y, z: spot.z }; // نقطهٔ جرقه (بدون ساختن شیء در هر فریم)
    this.sparkT = 0;
    this.t = 0;
  }
  update(dt) {
    this.t += dt;
    const r = this.root;
    r.rotation.y += dt * 1.9;
    r.position.y = this.spot.y + Math.sin(this.t * 2.3) * 0.16;
    this.glow.scale.setScalar(2.1 + Math.sin(this.t * 4.1) * 0.25);
    if (this.fx && (this.sparkT -= dt) <= 0) {
      this.sparkT = 0.7;
      this.sp.y = r.position.y;
      const c = this.metal.color;
      this.g.particles.sparkle(this.sp, [c.r, c.g, c.b], 4);
    }
  }
  // آیا بدن بازیکن (پا + ۰٫۹) به کلید رسیده است؟
  touches(pos) {
    const r = this.root.position;
    const dx = r.x - pos.x, dy = r.y - (pos.y + 0.9), dz = r.z - pos.z;
    return dx * dx + dy * dy + dz * dz < KEYS.pickR * KEYS.pickR;
  }
  dispose() {
    this.g.scene.remove(this.root);
    this.metal.dispose();
    this.gemMat.dispose();
    this.glowMat.dispose();
    if (this.beamMat) this.beamMat.dispose();
  }
}
