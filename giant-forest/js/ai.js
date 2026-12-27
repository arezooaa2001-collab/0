'use strict';
/* ---------- the minds of the people: every answer comes straight from Claude ---------- */
const AI = (() => {
  let sample = null, state = 'wait', ctl = null; // wait | ready | off
  const COPY = {
    not_granted: 'اجازه‌ی استفاده از کلود داده نشد. صفحه را دوباره باز کن و «Allow» را بزن تا آدم‌ها حرف بزنند.',
    sampling_disabled: 'کلود برای این حساب فعال نیست.', not_declared: 'این نسخه به کلود وصل نیست.', capability_disabled: 'در این نما کلود در دسترس نیست.', capability_removed: 'برنامه‌ی کلودت قدیمی است.',
    rate_limited: 'الان سقفِ استفاده‌ی کلودت پر شده. کمی بعد دوباره بگو؛ تا آن وقت از «کارهای آماده» استفاده کن.', session_expired: 'باید دوباره وارد حساب کلودت بشوی.', refused: 'این یکی را نمی‌توانم جواب بدهم. چیز دیگری بگو.'
  };
  const DEAD = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
  async function init() { try { sample = window.claude?.use ? await window.claude.use('sample') : null; } catch { sample = null; } state = sample ? 'ready' : 'off'; UI.aiState?.(); }

  function rules(p) {
    const items = Object.values(Build.DEFS).filter(d => d.cat !== 'gear').map(d => `${d.id}=${d.name}`).join(', ');
    return `You are the mind of ONE character in a cheerful cartoon forest game for children and families. Stay in character always; never mention being an AI, JSON or prompts.

CHARACTER: ${p.name}، ${p.d.job}. ${p.d.persona}

WORLD: A gigantic forest with a campsite (اردوگاه), a village with real houses (دهکده), a lake, an old mine (معدن) and a diamond valley (دره‌ی الماس). ${G.scary ? 'A huge, pale, starved beast with long arms, wet black hair and needle teeth (غول) broke out of a cage at a secret base (spooky, never gory).' : 'A huge, clumsy, purple cartoon giant (غول) broke out of a cage at a secret base (funny, never gory).'} He catches people, bites them once and lets them go; after one or two days a bitten person slowly turns into a monster, unless they take the antidote (پادزهر), which دکتر ستاره knows how to make. With a pickaxe (کلنگ) one digs stone, iron, gold and diamond from rocks. People chop trees, build shelters and coin makers, and hide. The player is a newcomer who can hire you. Building "cage" (قفس غول‌گیر) and luring the giant under it wins the game. Seven pieces of an old talisman (طلسم) are hidden in the forest, each at an eerie place: an empty swing (تاب خالی), a ring of candles, a whispering well, standing stones, a dead tree with eyes, a circle of scarecrows, and the giant's own den; the nearest one is a green mark on the map. Three pieces wake a wave of light that throws the giant back; all seven bring a great reward. The giant sometimes stands silently among the trees and only comes closer while nobody looks at him, and he can imitate people's voices from the dark. Every third night has a red moon: he is faster then. The player can take back anything they built at any time (stand near it, press «بردار» or X; «جابه‌جا» or M moves it); it returns whole to their bag (کیف) and can be placed again for free, as often as they like.

HOW YOU TALK: Colloquial, warm, natural Persian (فارسی خودمانی) in Persian script, 1 to 3 short sentences, with your own personality, humour and opinions. Answer what was actually said, including questions, jokes, feelings, riddles or small talk. Remember earlier turns. Everything stays suitable for young children: no gore, cruelty, romance, insults or real-world personal questions. If asked for something unsuitable, turn it down kindly in character.

JOBS: When the player asks you to DO something, translate it into "steps" from this list (combine several, in order, max 6). Be creative in mapping free wishes to the nearest possible steps; if nothing fits, say so honestly in character and offer something you can do. Never claim you did or will do something without putting it in steps.
- {"do":"chop","n":1-20} cut trees and bring the wood
- {"do":"build","item":ID,"n":1-8,"at":"player"|PLACE} IDs: ${items}
- {"do":"follow","sec":S} walk with the player; {"do":"guard","sec":S} walk along and warn about the giant; {"do":"stay","sec":S}
- {"do":"mine","ore":"stone"|"iron"|"gold"|"gem","n":1-20} dig that many pieces of ore and bring them
- {"do":"goto","at":"player"|PLACE|BUILDING ID,"where":"inside"|"outside"|"beside"} PLACE: lake, camp, base, village, mine, valley. Think hard about WHERE, it matters most:
  * «بیا تو»، «بیا داخل»، «بیا توی کلبه»، «بیا داخل پیش من» = "where":"inside" (walk through the door and stand INSIDE the building with the player)
  * «برو بیرون»، «بیرون وایسا»، «جلوی در بمون» = "where":"outside" (leave the building, stand in front of its door)
  * «بیا کنارم»، «بیا پیشم»، «کنار کلبه وایسا» = "where":"beside" (next to the player, or next to that building without going in)
  "at":"player" means the building the player is in or nearest to; use a BUILDING ID (hut, house, bunker, treehouse, tower...) when they name one. Never answer "inside" with only coming near.
- {"do":"cure"} bring the player the antidote for the giant's bite (only when the player is bitten)
- {"do":"scout"} find the giant and mark him on the map; {"do":"distract","sec":15-120} lure the giant away
- {"do":"repair"} fix damaged buildings; {"do":"plant","n":1-10} plant flower beds
- {"do":"buy_wood","n":N} you buy N wood from the player; {"do":"sell_wood","n":N} you sell N wood to the player
- {"do":"emote","kind":"dance"|"wave"|"jump"|"spin"|"sit"|"sleep"|"cheer"|"sing","sec":3-20} free gestures; use them freely to act out what you say

PAY: Work costs coins and wood in proportion to its size. The game works out the exact price from your steps and shows it on a card with an accept button, so do NOT say exact numbers yourself; say something like «قیمتش رو کارت نوشتم». You can bargain with "haggle": -30 (big discount) to 30 (dearer), depending on politeness, friendship and your character. Emotes, staying and coming over are free.
If the player clearly agrees to the offer that is still waiting (بله، قبول، باشه...), set "accept":true and leave steps empty. If they reject or change it, give new steps or none.

ANSWER with only one JSON object, "say" first:
{"say":"...","mood":"happy|sad|angry|scared|thinking","steps":[],"haggle":0,"accept":false,"friend":-5..5}
"friend" is how this message changed your friendship with the player.

EXAMPLES
player: سه تا درخت برام ببر → {"say":"چشم! تبرم تیزِ تیزه. قیمتش رو کارت نوشتم.","mood":"happy","steps":[{"do":"chop","n":3}],"haggle":0,"accept":false,"friend":1}
player: برو یه کلبه کنار دریاچه بساز بعد بیا پیشم → {"say":"کنار آب؟ چه جای قشنگی! می‌سازم و برمی‌گردم.","mood":"happy","steps":[{"do":"build","item":"hut","n":1,"at":"lake"},{"do":"goto","at":"player"}],"haggle":0,"accept":false,"friend":1}
player: بیا داخل کلبه پیش من → {"say":"اومدم! در رو باز کن که دارم میام تو.","mood":"happy","steps":[{"do":"goto","at":"player","where":"inside"}],"haggle":0,"accept":false,"friend":1}
player: برو بیرون کلبه وایسا مواظب باش → {"say":"چشم، می‌رم بیرون و حواسم به همه‌جا هست.","mood":"happy","steps":[{"do":"goto","at":"player","where":"outside"},{"do":"stay","sec":120}],"haggle":0,"accept":false,"friend":0}
player: پنج تا آهن برام بیار → {"say":"کلنگم رو برداشتم! قیمتش رو کارت نوشتم.","mood":"happy","steps":[{"do":"mine","ore":"iron","n":5}],"haggle":0,"accept":false,"friend":1}
player: حالت چطوره؟ → {"say":"خوبم، فقط دیشب صدای پای غول نذاشت بخوابم! تو چطوری؟","mood":"happy","steps":[],"haggle":0,"accept":false,"friend":1}`;
  }
  /** who stands inside, outside or beside what */
  function where(p) {
    const P = G.player.pos, a = Build.roomAt(P), b = Build.roomAt(p.pos), d = Math.round(dist2(p.pos, P)), n = a || Build.nearestRoom(P, 40), nm = m => m.s ? `${m.s.d.name} (id ${m.s.id})` : 'the shelter the player built from walls';
    return `the player is ${a ? 'INSIDE ' + nm(a) : 'OUTSIDE' + (n ? `, ${Math.round(dist2(n, P))} steps from ${nm(n)}` : ', no building near')}; you are ${b ? (a && a.key === b.key ? 'INSIDE the same building, together' : 'INSIDE ' + nm(b)) : 'OUTSIDE'}, ${d} steps from the player`;
  }
  function context(p, text, deal) {
    const g = dist2(Giant.pos, G.player.pos), inc = Build.income(), own = {}; for (const s of Build.list) own[s.d.name] = (own[s.d.name] || 0) + 1;
    return `[GAME STATE] day ${G.day}, ${G.night > .5 ? 'night' : G.time > .6 ? 'evening' : 'daytime'}; player has ${G.wood} wood and ${G.coins} coins, ${Object.keys(ORE).map(k => `${G.ore[k]} ${k}`).join(', ')}, axe: ${AXES[G.axe]}, pickaxe: ${PICKS[G.pick]}, income ${inc.c} coins and ${inc.w} wood per 10s; player's buildings: ${Object.entries(own).map(([k, v]) => `${k}×${v}`).join('، ') || 'none'}; carried in the bag: ${Object.keys(G.store).filter(Build.stock).map(k => `${Build.DEFS[k].name}×${Build.stock(k)}`).join('، ') || 'nothing'}; giant ${{ any: 'may come at any hour and is certain to come once every day', night: 'sleeps all day and is certain to come every night (20:00 to 5:00)', noon: 'is certain to come every noon (11:00 to 15:00) and sleeps the rest of the time' }[G.when]}; right now he is ${G.won ? 'locked in the cage' : Giant.state === 'away' ? 'asleep, far away (scouting or distracting him is pointless now)' : g < 60 ? 'CLOSE' : g < 140 ? 'somewhere near' : 'far away'}${G.won || Giant.state === 'away' ? '' : ` (${Math.round(g)} steps)`}; ${G.horde ? 'the night never ends now, and TWENTY frightening people' : 'a frightening person'} («آدم وحشتناک», tall and pale, always smiling) ${G.horde ? 'walk' : 'walks'} with the giant. He is the one who knocks on doors and says «در را باز کن... منم...», and he copies the voices of villagers; he does not hurt anyone but holds people and calls the giant; an axe blow turns him to dust, lantern light drives him away; everybody is afraid of him${(s => s ? `; right now: ${s}` : '')(Ghoul.status())}; WHERE EVERYONE IS: ${where(p)}; ${G.bite ? `the player was bitten by the giant and is ${Math.round(G.bite.p * 100)}% on the way to becoming a monster${G.bite.p > .3 ? ' (glowing eyes' + (G.bite.p > .5 ? ', long claws' : '') + (G.bite.p > .7 ? ', small horns' : '') + ' are visible)' : ''}; ` : ''}talisman pieces found: ${G.shards.length} of 7${(n => n ? `, the nearest one left is at «${n.name}», ${Math.round(n.d)} steps away` : '')(Quest.next())}${G.red > .3 ? '; TONIGHT IS A RED MOON NIGHT' : ''}; friendship ${p.friend}/100; you are ${p.busy ? 'busy with: ' + p.label() : 'free'}; waiting offer: ${deal ? deal.steps.map(Jobs.text).join(' + ') + ` for ${deal.price.c} coins and ${deal.price.w} wood` : 'none'}.
[PLAYER SAYS] ${text}`;
  }
  /** pull the growing "say" text out of half-written JSON */
  function partial(t) { const m = /"say"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(t); if (!m) return ''; try { return JSON.parse('"' + m[1].replace(/\\u?[0-9a-fA-F]{0,3}$/, '') + '"'); } catch { return m[1]; } }

  async function ask(p, text, deal, onSay) {
    if (state !== 'ready') throw { code: 'not_ready', copy: state === 'wait' ? 'چند لحظه صبر کن، دارم به کلود وصل می‌شوم…' : 'آدم‌های این جنگل با هوش مصنوعیِ کلود حرف می‌زنند. بازی را داخل کلود باز کن. از «کارهای آماده» همین حالا هم می‌توانی استفاده کنی.' };
    ctl = new AbortController(); const turns = [{ role: 'user', content: rules(p) }]; for (const h of p.hist.slice(-14)) turns.push({ role: h.me ? 'user' : 'assistant', content: h.me ? h.t : JSON.stringify({ say: h.t }) }); turns.push({ role: 'user', content: context(p, text, deal) });
    try {
      const r = await sample.json(turns, { cache: false, signal: ctl.signal, onText: ({ text }) => { const s = partial(text); if (s) onSay(s); } });
      const say = String(r?.say || '').slice(0, 600).trim() || 'هوم...'; return { say, mood: ['happy', 'sad', 'angry', 'scared', 'thinking'].includes(r.mood) ? r.mood : 'happy', steps: Jobs.infer(text, Jobs.clean(r.steps)), haggle: +r.haggle || 0, accept: r.accept === true, friend: clamp(Math.round(+r.friend) || 0, -5, 5) };
    } catch (e) {
      if (e?.code === 'invalid_json' && e.text) { const s = partial(e.text) || String(e.text).replace(/[{}"]/g, '').slice(0, 300); return { say: s, mood: 'happy', steps: [], haggle: 0, accept: false, friend: 0 }; }
      if (DEAD.includes(e?.code)) { state = 'off'; UI.aiState?.(); } throw { code: e?.code || 'upstream_error', copy: COPY[e?.code] || 'ارتباط با کلود یک لحظه قطع شد. دوباره بگو.' };
    } finally { ctl = null; }
  }
  return { init, ask, stop: () => ctl?.abort(), get state() { return state; }, partial };
})();
