import { G, PI } from './core.js';
import { terrainAt } from './terrain.js';
import { pitch, findFlat, coneLine, crateStack, barrelGroup, football, addProp, rectHits } from './props.js';
import { PlayerBike } from './garage.js';

// ---------------------------------------------------------------------------------------------
// Extras put into every zone after it is built: a football pitch in a free flat spot, traffic
// cones along the road edges, a wall of crates, a cluster of oil drums, and a motorbike next to
// the car (or near the start).
// ---------------------------------------------------------------------------------------------
const BIKE_COLORS = [0xd21f2b, 0x111214, 0x2f7fd0, 0xf2c200, 0x3aa655, 0x9b5cff, 0xff6a00];

// a free rectangle (w along x, d along z) in a ring round (x, z), clear of colliders, roads, uses
function spotNear(K, x, z, w, d, r0, r1, roads) {
  const cols = G.colliders.filter((c) => c.y1 > 0.12 && c.y0 < 3);
  const b = K.bounds || { x0: -70, x1: 70, z0: -70, z1: 70 };
  for (let r = r0; r <= r1; r += 2) {
    const n = Math.max(8, Math.round(r * 1.2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + r * 0.37, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      if (cx - w / 2 < b.x0 + 4 || cx + w / 2 > b.x1 - 4 || cz - d / 2 < (b.z0 ?? -70) + 4 || cz + d / 2 > b.z1 - 4) continue;
      if (terrainAt(cx, cz) > 0.05) continue;
      let ok = true;
      for (const c of cols) if (rectHits(c, cx, cz, w / 2, d / 2, 0.6)) { ok = false; break; }
      if (!ok) continue;
      if (roads && roads.some((q) => cx + w / 2 > q.x0 - 0.5 && cx - w / 2 < q.x1 + 0.5 && cz + d / 2 > q.z0 - 0.5 && cz - d / 2 < q.z1 + 0.5)) continue;
      if ((K.uses || []).some((u) => Math.abs(u.x - cx) < w / 2 + 1.5 && Math.abs(u.z - cz) < d / 2 + 1.5)) continue;
      return [cx, cz];
    }
  }
  return null;
}
const freeAt = (x, z, m) => { for (const c of G.colliders) if (c.y1 > 0.12 && c.y0 < 2 && rectHits(c, x, z, 0, 0, m)) return false; return terrainAt(x, z) <= 0.05; };

export function furnish(K, def) {
  const roads = (K.mapPaint || []).filter((r) => r.t === 'road');
  const sp = K.spawn || { x: 0, z: 0 };
  const b = K.bounds || { x0: -70, x1: 70, z0: -70, z1: 70 };
  // the football pitch: along x first, else turned
  const box = [Math.max(b.x0 + 6, -110), (b.z0 ?? -70) + 22, Math.min(b.x1 - 6, 110), b.z1 - 6];
  const avoid = (cx, cz, L, W) => roads.some((q) => cx + L / 2 > q.x0 - 1 && cx - L / 2 < q.x1 + 1 && cz + W / 2 > q.z0 - 1 && cz - W / 2 < q.z1 + 1);
  let at = findFlat(K, 25, 16, { bounds: box, avoid: (x, z) => avoid(x, z, 25, 16), prefer: 40 });
  if (at) pitch(K, at[0], at[1], 0);
  else if ((at = findFlat(K, 16, 25, { bounds: box, avoid: (x, z) => avoid(x, z, 16, 25), prefer: 40 }))) pitch(K, at[0], at[1], PI / 2);
  else { const s = spotNear(K, sp.x, sp.z + 10, 2, 2, 6, 24, roads); if (s) football(K, s[0], s[1]); }
  // cones: short rows along the edges of the long roads, where there is room
  let cones = 0;
  for (const r of roads) {
    const lx = r.x1 - r.x0, lz = r.z1 - r.z0;
    if (Math.max(lx, lz) < 40 || cones > 24) continue;
    const alongX = lx > lz;
    for (const t of [0.3, 0.7]) {
      const n = 6;
      if (alongX) {
        const x0 = r.x0 + lx * t - 6, z = (t < 0.5 ? r.z0 + 0.7 : r.z1 - 0.7);
        if (Math.abs(x0 + 6 - sp.x) < 8 && Math.abs(z - sp.z) < 8) continue;
        if ([0, 6, 12].every((k) => freeAt(x0 + k, z, 0.5))) { coneLine(K, x0, z, x0 + 12, z, n); cones += n; }
      } else {
        const z0 = r.z0 + lz * t - 6, x = (t < 0.5 ? r.x0 + 0.7 : r.x1 - 0.7);
        if (Math.abs(x - sp.x) < 8 && Math.abs(z0 + 6 - sp.z) < 8) continue;
        if ([0, 6, 12].every((k) => freeAt(x, z0 + k, 0.5))) { coneLine(K, x, z0, x, z0 + 12, n); cones += n; }
      }
    }
  }
  // a wall of crates and a cluster of drums near the start (things to drive through)
  const cw = spotNear(K, sp.x, sp.z, 3.4, 1.6, 9, 30, roads); if (cw) crateStack(K, cw[0], cw[1], 0);
  const bg = spotNear(K, sp.x + 6, sp.z + 6, 2.2, 2.2, 8, 30, roads); if (bg) barrelGroup(K, bg[0], bg[1], 5);
  // a second crate wall further in
  const cw2 = spotNear(K, sp.x, sp.z + 30, 3.4, 1.6, 4, 30, roads); if (cw2) crateStack(K, cw2[0], cw2[1], PI / 2);
  // the motorbike: beside the car, else near the start
  const car = (K.drivables || []).find((d) => d.kind === 'car');
  let bk = null;
  if (car) { const g = car.g, s = Math.sin(g.rotation.y), c = Math.cos(g.rotation.y); for (const [lx, lz] of [[2.6, 0], [-2.6, 0], [0, -5.6], [0, 5.6]]) { const x = g.position.x + lx * c + lz * s, z = g.position.z - lx * s + lz * c; if (freeAt(x, z, 1.2) && freeAt(x + s, z + c, 1.2) && freeAt(x - s, z - c, 1.2)) { bk = [x, z, g.rotation.y]; break; } } }
  if (!bk) { const s = spotNear(K, sp.x, sp.z, 1.2, 2.6, 5, 26, null); if (s) bk = [s[0], s[1], 0]; }
  if (bk) new PlayerBike(K, bk[0], bk[1], bk[2], BIKE_COLORS[(def.ti ?? 0) % BIKE_COLORS.length]);
  return { pitch: !!at, cones, bike: !!bk };
}
export { addProp };
