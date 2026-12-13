// Core sailing test: Game without UI modules / decoration. ?mode=ship|foot &x &z &hour &weather &t (seconds to simulate)
import { Game } from '../../src/game/game.js';
import { Combat } from '../../src/game/combat.js';
import { Treasure } from '../../src/game/treasure.js';
import { Fishing } from '../../src/game/fishing.js';
import { Progress } from '../../src/game/progress.js';
import { Quests } from '../../src/game/quests.js';
import { Photo } from '../../src/game/photo.js';
const q = new URLSearchParams(location.search);
const game = new Game({ systems: [Combat, Treasure, Fishing, Progress, Quests, Photo] });
(async () => {
await game.init((p, l) => {});
game.mode = q.get('mode') || 'ship';
const S = game.ship;
if (q.get('x')) { S.pos.x = +q.get('x'); S.pos.z = +q.get('z'); S.heading = +(q.get('h') || 0); }
game.sky.hour = +(q.get('hour') || 10);
if (q.get('weather')) game.weather.set(q.get('weather'), true);
if (game.mode === 'ship') { game.attachPlayerToHelm(); S.anchored = false; S.sailTarget = 1; S.sailLevel = 1; S.speed = 8; game.touch.setMode('ship'); game.cameraCtl.snapBehind(S.heading + (+(q.get('cy') || 0)), +(q.get('cp') || 0.3)); }
else { game.touch.setMode('foot'); const px = +(q.get('px') || 0), pz = +(q.get('pz') || 200); game.player.setPos(px, game.terrain.heightAt(px, pz), pz, 0); game.cameraCtl.snapBehind(+(q.get('cy') || 0), 0.3); }
if (q.get('enemy')) { game.state.story.chapter = 1; const e = game.sys.combat.spawnEnemy(q.get('enemy'), S.pos.x + Math.sin(S.heading) * 90 + 40, S.pos.z + Math.cos(S.heading) * 90, { aggro: true }); }
if (q.get('fire')) { setTimeout(() => {}, 0); }
// simulate T seconds quickly
const T = +(q.get('t') || 2); const steps = Math.round(T / 0.033);
const joy = q.get('joy'); if (joy) { const [jx, jy] = joy.split(',').map(Number); game.input.joy.x = jx; game.input.joy.y = jy; game.input.joy.active = true; }
game.noRender = true;
for (let i = 0; i < steps; i++) { game.update(0.033); if (q.get('fire') && i % 60 === 10) { game.input.press(i % 120 === 10 ? 'fireLeft' : 'fireRight'); } }
game.noRender = false; game.update(0.016);
console.log('enemies', game.sys.combat.enemies.map(e => e.state + ':' + Math.round(e.ship.hp) + '/' + e.ship.maxHp + ' d=' + Math.round(Math.hypot(e.ship.pos.x - S.pos.x, e.ship.pos.z - S.pos.z))).join(' '), 'playerHp', Math.round(S.hp), 'balls', game.sys.combat.balls.length);
window.__ready = true; window.__game = game;
console.log('ship', S.pos.x.toFixed(1), S.pos.z.toFixed(1), 'speed', S.speed.toFixed(2), 'heading', S.heading.toFixed(2), 'player', game.player.pos.x.toFixed(1), game.player.pos.y.toFixed(2), game.player.pos.z.toFixed(1), game.player.state, 'fps-ish');
game.start();
})();
