import * as THREE from 'three';
import * as B from '../../src/models/buildings.js';
const out = {};
for (const [n, f] of Object.entries({ tavern: () => B.tavern(), captain: () => B.captainHouse(), museum: () => B.museum(), market: () => B.market(), shipyard: () => B.shipyard(), lighthouse: () => B.lighthouse(), pier: () => B.pier({ length: 44 }), house: () => B.house({ seed: 3 }), temple: () => B.templeExterior(), skull: () => B.skullRock(), cave: () => B.caveEntrance({ style: 'rock' }), hut: () => B.hut(), igloo: () => B.igloo(), wreck: () => B.shipwreck({ seed: 2, size: 1 }) })) {
  try { const r = f(); const b = new THREE.Box3().setFromObject(r.group); out[n] = { min: b.min.toArray().map((v) => +v.toFixed(1)), max: b.max.toArray().map((v) => +v.toFixed(1)), doors: r.doors, spots: Object.keys(r.spots || {}).join(','), cols: (r.colliders || []).length }; } catch (e) { out[n] = 'ERR ' + e.message; }
}
console.log(JSON.stringify(out));
window.__ready = true;
