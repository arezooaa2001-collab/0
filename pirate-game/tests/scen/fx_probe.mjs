export default async ({ ev }) => {
  const r = await ev(() => {
    const g = __game; const T = g.terrain; const H = (x, z) => +T.heightAt(x, z).toFixed(1);
    const out = {};
    out.islands = g.islands.map((i) => [i.id, i.type, Math.round(i.x), Math.round(i.z), i.r, i.h]);
    out.pts = {};
    for (const [x, z] of [[-40, 120], [-100, 140], [30, 130], [100, 100], [150, 80], [160, 120], [120, 40], [200, 60], [60, 150], [90, 150], [-160, 150], [0, 60]]) out.pts[x + ',' + z] = H(x, z);
    out.crow = g.ship.model.crowsNest ? g.ship.model.crowsNest.toArray() : null; out.helm = g.ship.model.helmPos?.toArray(); out.type = g.state.ship;
    out.lh = g.world.objects.lighthouse; const lamp = g.world.interactables.find((i) => i.id === 'lighthouseLamp'); out.lamp = lamp && [lamp.x, lamp.y, lamp.z];
    out.shipPos = g.ship.pos.toArray(); out.wind = g.weather.wind; out.day = g.state.world.day;
    const j = g.world.islandById('jungle'); out.jl = j.landmarks; const m = g.world.islandById('monkey'); out.ml = m.landmarks;
    out.masts = Object.keys(g.ship.model).filter((k) => /mast|nest|sail/i.test(k));
    return out;
  });
  console.log(JSON.stringify(r));
};
