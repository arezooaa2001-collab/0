// Tame animals that belong to a place: they pull carriages, carry loads, stand and graze. Where each
// of them is depends only on the clock of the travelling things, so all players see them alike.
import * as THREE from '../vendor/three.js';
import { loadPack } from '../core/pack.js';
import { FOES, PackRig } from '../ent/creature.js';
import { damp } from '../core/util.js';

// pose(t, q, i) gives x, z and yaw of number i (y and pitch if it does not simply stand on the land)
// o: size, gains [[r, g, b], …] colours, far
export function beasts(w, kind, n, pose, o = {}) {
  const d = FOES[kind], L = []; (w.jobs ??= []).push(loadPack(d.pack ?? kind, w.base, THREE).then(p => { for (let i = 0; i < n; i++) { const r = new PackRig(p, d, { gain: o.gains?.[i % o.gains.length] }); r.root.visible = false; w.group.add(r.root); (w.rigs ??= []).push(r); L.push({ r, i, q: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, c: { kind, spd: 0, size: o.size ?? 1, st: 'go', at: null, rt: 0, ground: true, v: new THREE.Vector3() } }); } }).catch(e => console.warn('beasts', kind, e)));
  w.anim.push((dt, _, cam) => { const t = w.mov.t; if (t === null) return; for (const { r, i, q, c } of L) { const x = q.x, z = q.z; q.y = NaN; q.pitch = 0; pose(t, q, i); if (Number.isNaN(q.y)) q.y = w.t.heightAt(q.x, q.z); const far = Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z), R = r.root; R.visible = far < (o.far ?? 240); if (!R.visible) continue; R.position.set(q.x, q.y, q.z); R.rotation.set(q.pitch, q.yaw, 0); R.scale.setScalar(c.size); const v = dt > 1e-4 ? Math.hypot(q.x - x, q.z - z) / dt : 0; c.spd = v > 25 ? 0 : damp(c.spd, v, 8, dt); r.update(c, dt, far < 40 ? 0 : far < 100 ? 1 : 2); } });
  return L;
}
