// Dump the cost of each object in a region's decoration group (meshes, instances, triangles, shadow casters).
export default async ({ ev, sim }) => {
  await ev(() => { const g = __game; const df = g.world.decorFn; window.__decor = {}; g.world.decorFn = (isl) => { const s = performance.now(); df(isl); window.__decor[isl.id] = Math.round(performance.now() - s); }; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(0.5);
  for (const id of (process.env.REG || 'candy').split(',')) {
    const out = await ev((id) => {
      const g = __game; const isl = g.world.islandById(id); const t0 = performance.now(); g.world.decorateNear(isl.x, isl.z, 10); const ms = performance.now() - t0;
      const rows = []; let calls = 0, tris = 0, casters = 0;
      isl.meshes.deco.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isLine && !o.isLineSegments) return; const geo = o.geometry; const n = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3; const inst = o.isInstancedMesh ? o.count : 1; const name = (o.parent?.name && o.parent.name !== 'deco' ? o.parent.name + '/' : '') + (o.name || o.type) + ':' + (Array.isArray(o.material) ? 'multi' : (o.material.type + (o.material.map ? '+map' : ''))); rows.push([name, Math.round(n * (o.isPoints ? 3 : 1)), inst, o.castShadow ? 1 : 0]); calls++; tris += n * inst; if (o.castShadow) casters++; });
      rows.sort((a, b) => b[1] * b[2] - a[1] * a[2]);
      return { ms: window.__decor[id] ?? Math.round(ms), prof: (window.__wmProf || []).join(' '), calls, tris: Math.round(tris), casters, top: rows.slice(0, 45).map((r) => r.join(' ')) };
    }, id);
    console.log(id, 'decorate', out.ms, out.prof, 'ms objects', out.calls, 'tris', out.tris, 'casters', out.casters); for (const r of out.top) console.log('  ', r);
  }
};
