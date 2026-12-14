import { start } from './fx_common.mjs';
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const m = __game.ui.menus; m.tabs.guide = 'fun'; m.open('guide'); }); await wait(500);
  console.log('tab', await ev(() => document.querySelector('.tab.active')?.textContent));
  await shot('fx-guide-fun');
};
