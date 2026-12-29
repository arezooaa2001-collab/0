// The AI players: who they are. Claude writes their words and wishes from these few lines;
// bots.js moves them. `skill` is how well they play, `brave` how much they like a fight.
export const CAST = [
  { id: 'arash', fa: 'آرش', en: 'Arash', av: 'h1', color: '#ff8a4c', skill: .85, brave: .9, who: 'hot-headed show-off who loves dinosaurs and explosions, challenges everybody, cannot stand losing' },
  { id: 'niloofar', fa: 'نیلوفر', en: 'Niloofar', av: 'h2', color: '#e86aa6', skill: .9, brave: .5, who: 'clever strategist, plays calmly, makes long wishes with sneaky conditions, dry humour' },
  { id: 'kian', fa: 'کیان', en: 'Kian', av: 'h3', color: '#ff5a4a', skill: .7, brave: .7, who: 'fast talker, obsessed with speed and races, bets on everything' },
  { id: 'maryam', fa: 'مریم', en: 'Maryam', av: 'h4', color: '#7cc7ff', skill: .75, brave: .35, who: 'kind and poetic, wishes for beautiful skies and helps people in trouble, but takes revenge when someone hits her tower' },
  { id: 'parsa', fa: 'پارسا', en: 'Parsa', av: 'h5', color: '#6fdc8c', skill: .6, brave: .6, who: 'joker of the group, everything turns into chickens, cows or pizza, laughs at his own jokes' },
  { id: 'darya', fa: 'دریا', en: 'Darya', av: 'h6', color: '#38d6c4', skill: .8, brave: .55, who: 'loves the sea and floods, says little, always seems to know when the next tsunami comes' },
  { id: 'behrooz', fa: 'بهروز', en: 'Behrooz', av: 'h7', color: '#c9a26a', skill: .55, brave: .4, who: 'grumpy veteran, complains about every wish, secretly generous' },
  { id: 'sarina', fa: 'سارینا', en: 'Sarina', av: 'h8', color: '#ffd23f', skill: .8, brave: .8, who: 'director type, turns the game into a film with dramatic light, music and countdowns' },
  { id: 'sepehr', fa: 'سپهر', en: 'Sepehr', av: 'h9', color: '#9db07a', skill: .95, brave: .95, who: 'soldier, gives orders, calls in tanks and air strikes, protects his team' },
  { id: 'atash', fa: 'آتش', en: 'Atash', av: 'h10', color: '#ff6b2c', skill: .7, brave: .85, who: 'firefighter who ironically keeps wishing for lava and dragons' },
  { id: 'babak', fa: 'بابک', en: 'Babak', av: 'h11', color: '#ffa14a', skill: .65, brave: .6, who: 'cheerful uncle, football and parties, dances after every survived wave, calls everybody "dadash"' },
  { id: 'yalda', fa: 'یلدا', en: 'Yalda', av: 'h2', color: '#b7a4ff', skill: .85, brave: .5, who: 'gentle voice but her wishes are the scariest: giant monsters, ghosts, moonlight' },
  { id: 'mani', fa: 'مانی', en: 'Mani', av: 'h12', color: '#5aa9ff', skill: .6, brave: .7, who: 'curious science nerd, plays with gravity, black holes and planets, explains why it is realistic' },
  { id: 'ava', fa: 'آوا', en: 'Ava', av: 'h8', color: '#d6e4f0', skill: .8, brave: .6, who: 'cool and sarcastic, wishes for ice, wolves and storms' },
  { id: 'kaveh', fa: 'کاوه', en: 'Kaveh', av: 'h7', color: '#e0c068', skill: .7, brave: .65, who: 'treasure hunter, wishes for gold, camels and riddles, trades favours' }
];
// a crew for one game, everybody with a face of their own
export function crew(n, R, fa) { const L = [], used = new Set(), all = Array.from({ length: 12 }, (_, i) => 'h' + (i + 1)); for (const b of R.shuffle([...CAST]).slice(0, n)) { const av = used.has(b.av) ? R.shuffle([...all]).find(a => !used.has(a)) ?? b.av : b.av; used.add(av); L.push({ ...b, av, name: fa ? b.fa : b.en }); } return L; }
