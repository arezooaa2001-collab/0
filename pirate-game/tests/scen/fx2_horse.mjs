import { start, tap, clean } from './fx_common.mjs';
// horse riding: stable, mount, gallop, jump the five bars of the lane, knock a bar, dismount
const drive = (ev, stopAt) => ev((stopAt) => {
  const g = __game; const S = window.__S; const h = S.h; const out = []; g.noRender = true;
  for (let i = 0; i < 600; i++) {
    g.cameraCtl.yaw = S.yaw; h.yaw = S.yaw; const along = (h.x - S.x) * Math.sin(S.yaw) + (h.z - S.z) * Math.cos(S.yaw);
    const nb = S.bars.find((b) => b.d > along); if (nb && !h.air && nb.d - along < 4.4 && nb.d - along > 2.0) { g.input.press('hJump'); g.update(0.02); g.input.release('hJump'); out.push('jump@' + along.toFixed(1)); continue; }
    g.update(0.02); if (stopAt && S.run && S.run.n === stopAt && h.air) break; if (!stopAt && !S.run && out.length >= 5) break;
  }
  g.noRender = false; g.update(0.016);
  return { out, run: S.run, speed: +h.speed.toFixed(1), air: h.air };
}, stopAt);
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  const at = (process.env.STABLE || 'port');
  await ev((at) => { const g = __game; const S = g.sys.fun.horses.list.find((q) => q.def.id === at); window.__S = S; const h = S.h; const x = h.x - Math.cos(S.yaw) * 4, z = h.z + Math.sin(S.yaw) * 4; g.player.setPos(x, g.terrain.heightAt(x, z), z, S.yaw); g.cameraCtl.snapBehind(S.yaw - 0.9, 0.22); g.sky.hour = 9.5; g.world.decorateNear(x, z, 300); }, at);
  await sim(1.5); await clean(ev); await shot('fx2-horse-0-stable');
  await ev(() => { const g = __game; const h = window.__S.h; g.player.setPos(h.x + 1.2, g.terrain.heightAt(h.x + 1.2, h.z), h.z, 0); }); await sim(0.3);
  console.log('prompt', await ev(() => document.querySelector('.prompt')?.textContent));
  await tap(ev, 'interact'); await sim(1.0);
  console.log('mount', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, ach: !!g.state.ach.horse1 }; })));
  await ev(() => { const g = __game; const S = window.__S; g.cameraCtl.snapBehind(S.h.yaw + 0.8, 0.2); }); await sim(0.5);
  await clean(ev); await shot('fx2-horse-1-mounted');
  // to the lane start, facing down the lane, gallop and jump each bar
  await ev(() => { const g = __game; const S = window.__S; const h = S.h; h.x = S.x + Math.sin(S.yaw) * 2; h.z = S.z + Math.cos(S.yaw) * 2; h.y = g.terrain.heightAt(h.x, h.z); h.yaw = S.yaw; h.along = undefined; g.cameraCtl.snapBehind(S.yaw, 0.22); g.cameraCtl.idle = 0; });
  await tap(ev, 'gallop'); await ev(() => __game.input.press('up'));
  console.log('lane', JSON.stringify(await drive(ev, 3)));
  await clean(ev); await shot('fx2-horse-2-jump');
  console.log('lane2', JSON.stringify(await drive(ev, 0)));
  await ev(() => __game.input.release('up')); await sim(1.5);
  console.log('course', JSON.stringify(await ev(() => { const g = __game; const D = g.state.fun.more.horse; return { courses: D.courses, best: D.best, ach: !!g.state.ach.horseCourse, gold: g.state.gold }; })));
  await clean(ev); await shot('fx2-horse-3-after');
  // knock a bar on purpose: ride into bar 0 without jumping
  await ev(() => { const g = __game; const S = window.__S; const h = S.h; h.x = S.x + Math.sin(S.yaw) * 6; h.z = S.z + Math.cos(S.yaw) * 6; h.y = g.terrain.heightAt(h.x, h.z); h.yaw = S.yaw; h.along = undefined; h.speed = 9; g.cameraCtl.snapBehind(S.yaw, 0.2); });
  await ev(() => __game.input.press('up')); await sim(1.0); await ev(() => __game.input.release('up')); await sim(0.2);
  console.log('knock', JSON.stringify(await ev(() => window.__S.bars.map((b) => +b.fall.toFixed(2)))));
  await ev(() => { const g = __game; const S = window.__S; g.cameraCtl.snapBehind(S.yaw + 2.6, 0.2); }); await sim(0.3);
  await clean(ev); await shot('fx2-horse-4-knock');
  await tap(ev, 'hOff'); await sim(0.6);
  console.log('off', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, hstate: window.__S.h.state, dist: Math.round(g.state.fun.more.horse.dist) }; })));
  await clean(ev); await shot('fx2-horse-5-off');
};
