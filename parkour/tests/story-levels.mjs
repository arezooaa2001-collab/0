// آزمون داستان و فصل (Node): هر مرحلهٔ داستان ساخته و با حل‌کننده تأیید می‌شود؛ ریاضی فصل قطعی است.
// اجرا: node tests/story-levels.mjs
import assert from 'node:assert/strict';
import { STORY_CHAPTERS, SPEAKERS } from '../src/story-data.js';
import { storyLevelDef, makeStoryLevel, BOSS, LEVELS_PER_CHAPTER } from '../src/story-levels.js';
import { OUTFITS, LIGHTINGS, THEMES, EVENT_THEMES, PERSIA_THEMES, themeForLevel, themeOverride } from '../src/config.js';
import { COSMETICS, SEASON } from '../src/progression-data.js';
import * as S from '../src/season-logic.js';

let fails = 0;
const test = (name, fn) => {
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n   ', e.message); }
};
const COS = new Set(Object.values(COSMETICS).flat().map((c) => c.id));

test('story data: 5 chapters, Persian themes, speakers and rewards exist', () => {
  assert.equal(STORY_CHAPTERS.length, 5);
  for (const ch of STORY_CHAPTERS) {
    assert.ok(PERSIA_THEMES.some((t) => t.id === ch.themeId), ch.themeId);
    assert.equal(ch.levels.length, BOSS);
    for (const line of [...ch.intro, ...ch.outro, ...ch.boss.intro]) assert.ok(SPEAKERS[line.speaker], `speaker ${line.speaker}`);
    const o = OUTFITS.find((x) => x.id === ch.reward.outfit);
    assert.ok(o && o.exclusive === 'story', `outfit ${ch.reward.outfit}`);
    if (ch.reward.cosmetic) assert.ok(COS.has(ch.reward.cosmetic), ch.reward.cosmetic);
    assert.ok(['guardian', 'storm', 'collapse'].includes(ch.boss.type));
  }
});

test('every story level generates and validates (default flags and moves off)', () => {
  const t0 = Date.now();
  let n = 0;
  for (let ci = 0; ci < STORY_CHAPTERS.length; ci++)
    for (let li = 0; li < LEVELS_PER_CHAPTER; li++)
      for (const flags of [{ moves: true, shortcuts: true, powerups: true }, { moves: false, shortcuts: false, powerups: false }]) {
        const def = storyLevelDef(ci, li);
        const L = makeStoryLevel(ci, li, flags);
        n++;
        assert.ok(L.validation.ok, `ch${ci + 1} L${li + 1} ${JSON.stringify(flags)}: fails ${L.validation.fails}`);
        assert.equal(L.theme.id, STORY_CHAPTERS[ci].themeId);
        assert.equal(!!L.boss, li === BOSS);
        assert.ok(L.segments.length >= 6 && L.segments.length <= 18, `segments ${L.segments.length}`);
        // همان بذر = همان مسیر
        const again = makeStoryLevel(ci, li, flags);
        assert.equal(again.platforms.length, L.platforms.length);
        assert.equal(again.seed, L.seed);
        assert.equal(def.salt, L.salt);
      }
  console.log(`      ${n} levels in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
});

test('themes: persia + event themes are complete theme objects and in rotation', () => {
  const keys = Object.keys(THEMES[0]).filter((k) => k !== 'aurora' && k !== 'nebula');
  for (const t of [...PERSIA_THEMES, ...EVENT_THEMES]) for (const k of keys) assert.ok(t[k] !== undefined, `${t.id}.${k}`);
  assert.equal(PERSIA_THEMES.length, 5);
  const seen = new Set();
  for (let lv = 1; lv <= 120; lv++) seen.add(themeForLevel(lv, 'forward').id);
  for (const t of THEMES) assert.ok(seen.has(t.id), `rotation misses ${t.id}`);
  themeOverride.fn = (lv) => (lv === 7 ? EVENT_THEMES[0] : null);
  assert.equal(themeForLevel(7, 'forward').id, EVENT_THEMES[0].id);
  themeOverride.fn = null;
  assert.equal(themeForLevel(7, 'forward').id, 'sunset');
});

test('season: day → season is deterministic, 30 days, 50 tiers', () => {
  const a = S.seasonAt(new Date(2026, 10, 30, 9)), b = S.seasonAt(new Date(2026, 10, 30, 23, 59));
  assert.equal(a.id, b.id);
  assert.equal(a.id, 's8');
  assert.equal(a.day, 15);
  assert.equal(S.seasonAt(new Date(2026, 2, 21)).id, 's0');
  assert.equal(S.seasonAt(new Date(2026, 2, 20)).id, 's-1');
  assert.equal(S.seasonAt(new Date(2026, 3, 19, 23)).id, 's0');
  assert.equal(S.seasonAt(new Date(2026, 3, 20)).id, 's1');
  assert.equal(SEASON.days, 30);
  assert.deepEqual(S.toJalali(2026, 3, 21), [1405, 1, 1]);
  assert.deepEqual(S.toJalali(2026, 12, 21), [1405, 9, 30]);
  assert.deepEqual(S.toJalali(2025, 3, 20), [1403, 12, 30]);
  const envs = new Set();
  for (let i = 0; i < 12; i++) envs.add(S.envForSeason(i));
  assert.deepEqual([...envs].sort(), ['nowruz', 'summer', 'winter', 'yalda']);
  assert.equal(S.festivalAt(new Date(2026, 11, 21)).envHint, 'yalda');
  assert.equal(S.festivalAt(new Date(2026, 10, 30)), null);
});

test('season: track, tiers and points', () => {
  for (let i = -3; i < 14; i++) {
    const tr = S.seasonTrack(i);
    assert.equal(tr.length, 50);
    assert.equal(tr[0].pass, 0);
    for (let k = 1; k < 50; k++) assert.ok(tr[k].pass > tr[k - 1].pass);
    for (const t of tr) {
      const r = t.reward;
      if (r.cosmetic) assert.ok(COS.has(r.cosmetic), r.cosmetic);
      if (r.outfit) assert.equal(OUTFITS.find((o) => o.id === r.outfit).exclusive, 'season');
      if (r.lighting) assert.equal(LIGHTINGS.find((l) => l.id === r.lighting).exclusive, 'season');
      assert.ok(S.rewardHead(r).text);
    }
    assert.deepEqual(S.seasonTrack(i), tr, 'same season → same track');
  }
  const tr = S.seasonTrack(8);
  assert.equal(S.tierFor(0, tr), 1);
  assert.equal(S.tierFor(tr[9].pass - 1, tr), 9);
  assert.equal(S.tierFor(tr[9].pass, tr), 10);
  assert.equal(S.tierFor(1e9, tr), 50);
  assert.equal(S.nextTier(1e9, tr), null);
  assert.deepEqual(S.claimable(tr[2].pass, [1], tr), [2, 3]);
  assert.equal(S.racePoints({ win: false, tricks: 0 }).total, 20);
  assert.equal(S.racePoints({ win: true, tricks: 99 }).total, 45, 'trick cap');
  assert.equal(S.racePoints({ win: true, tricks: 3 }, 2).total, 66);
});

test('season: weekend events on Thursday and Friday only', () => {
  // ۳ و ۴ دسامبر ۲۰۲۶ = پنجشنبه و جمعه
  const days = [[new Date(2026, 11, 2, 23), false], [new Date(2026, 11, 3, 0, 5), true], [new Date(2026, 11, 4, 22), true], [new Date(2026, 11, 5, 0, 1), false]];
  for (const [d, on] of days) assert.equal(S.weekendAt(d).active, on, d.toString());
  const w = S.weekendAt(new Date(2026, 11, 3, 12));
  assert.equal(w.ms, new Date(2026, 11, 5) - new Date(2026, 11, 3, 12));
  assert.equal(S.weekendAt(new Date(2026, 11, 1, 12)).id, w.id, 'countdown targets this weekend');
  assert.deepEqual(S.eventCourse(w.week), S.eventCourse(w.week));
  let n = 0;
  for (let lv = 1; lv <= 400; lv++) if (S.isSeasonLevel(lv, 8)) n++;
  assert.ok(n > 70 && n < 130, `season levels ${n}`);
});

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
