// every pack-2 sound recipe plays without throwing
export default async ({ ev, wait }) => {
  await ev(() => __game.audio.unlock()); await wait(800);
  const r = await ev(() => { const a = __game.audio; const out = {}; for (const n of ['funBurner', 'funStar', 'funNeigh', 'funSnort', 'funHoof', 'funKnock', 'funWhaleSong', 'funSpout', 'funIgnite', 'funCampCrackle', 'funSizzle', 'funStoryHum', 'funLullaby', 'funMorning', 'funBonk', 'shantyNote', 'shantyStomp', 'shantyClap', 'shantyBass']) { try { a._play(n, { volume: 0.5, pitch: 1.2 }, null); out[n] = 'ok'; } catch (e) { out[n] = String(e && e.stack || e).slice(0, 300); } } return { state: a.ctx?.state, out }; });
  console.log(JSON.stringify(r, null, 1));
};
