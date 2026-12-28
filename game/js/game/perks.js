// Rewards between waves: pick one of three. They stack.
const mul = (k, f, lo = 0, hi = 99) => p => { p.perk[k] = Math.min(hi, Math.max(lo, (p.perk[k] ?? 1) * f)); };
const add = (k, n, hi = 99) => p => { p.perk[k] = Math.min(hi, (p.perk[k] ?? 0) + n); };
export const PERKS = {
  vital: { fa: 'تن پولادین', en: 'Iron body', dfa: '۳۰٪ جان بیشتر', den: '30% more health', ic: 'heart', do: p => { mul('hp', 1.3)(p); p.hp = 100 * p.mod('hp'); } },
  regen: { fa: 'ترمیم', en: 'Regrowth', dfa: 'هر ثانیه ۱٫۶ جان برمی‌گردد', den: 'Recover 1.6 health a second', ic: 'plus', do: add('regen', 1.6, 6) },
  armor: { fa: 'زره', en: 'Armour', dfa: '۱۵٪ آسیب کمتر', den: '15% less damage', ic: 'shield', do: mul('armor', .85, .45) },
  speed: { fa: 'پای باد', en: 'Swift feet', dfa: '۱۲٪ سریع‌تر', den: '12% faster', ic: 'speed', do: mul('speed', 1.12, 0, 1.6) },
  jumps: { fa: 'پرش در هوا', en: 'Air jump', dfa: 'یک پرش دیگر وسط هوا', den: 'One more jump in mid-air', ic: 'jump', max: 3, do: p => { p.perk.jumps = (p.perk.jumps ?? 1) + 1; } },
  rate: { fa: 'رگبار', en: 'Rapid fire', dfa: '۲۵٪ شلیک سریع‌تر', den: 'Fire 25% faster', ic: 'fire', do: mul('rate', 1.25, 0, 2.4) },
  power: { fa: 'ضربه‌ی سنگین', en: 'Heavy shots', dfa: '۳۰٪ آسیب بیشتر', den: '30% more damage', ic: 'power', do: mul('power', 1.3) },
  cooler: { fa: 'خنک‌کننده', en: 'Heat sink', dfa: 'سلاح دیرتر داغ می‌کند', den: 'The blaster overheats much later', ic: 'cool', max: 3, do: mul('cooler', 1.5) },
  hooks: { fa: 'قلاب دوم', en: 'Extra hook', dfa: 'یک شارژ بیشتر و شارژ سریع‌تر', den: 'One more charge, and they refill faster', ic: 'hook', max: 3, do: p => { add('hooks', 1)(p); mul('hookRate', 1.5)(p); } },
  pulse: { fa: 'موج پیاپی', en: 'Quick pulse', dfa: 'موج انفجاری ۳۰٪ زودتر آماده می‌شود', den: 'The pulse is ready 30% sooner', ic: 'pulse', max: 4, do: mul('pulseCd', .7) },
  vamp: { fa: 'خون‌آشام', en: 'Vampire', dfa: 'هر شکار ۷ جان می‌دهد', den: 'Every kill gives 7 health', ic: 'drop', do: add('vamp', 7, 28) },
  shield: { fa: 'سپر همراه', en: 'Carried shield', dfa: '۵۰ سپر همین حالا و بعد از هر برگشت', den: '50 shield now and after every return', ic: 'shield', do: p => { add('shield', 50, 150)(p); p.sh = Math.min(150, p.sh + 50); } },
  fall: { fa: 'فرود گربه‌ای', en: 'Cat landing', dfa: 'از بلندی خیلی کمتر آسیب می‌بینی', den: 'Falls hurt far less', ic: 'jump', max: 2, do: mul('fall', 1.6) },
  lungs: { fa: 'ریه‌ی ماهی', en: 'Fish lungs', dfa: 'سه برابر زیر آب نفس می‌کشی', den: 'Breathe three times as long under water', ic: 'drop', max: 2, wet: 1, do: mul('lungs', 3) },
  plating: { fa: 'وسیله‌ی زرهی', en: 'Armoured ride', dfa: 'وسیله ۳۵٪ آسیب کمتر می‌بیند', den: 'Vehicles take 35% less damage', ic: 'gear', max: 3, do: mul('plating', .65) },
  nitro: { fa: 'نیترو', en: 'Nitro', dfa: 'توربو دو برابر سریع‌تر پر می‌شود', den: 'Boost refills twice as fast', ic: 'speed', max: 2, do: mul('nitro', 2) },
  climb: { fa: 'دست عنکبوتی', en: 'Spider hands', dfa: '۴۰٪ سریع‌تر از نردبان بالا می‌روی', den: 'Climb ladders 40% faster', ic: 'ladder', max: 2, do: mul('climb', 1.4) },
  steady: { fa: 'ثابت‌قدم', en: 'Steady', dfa: 'زلزله زمینت نمی‌زند، نفست هم تمام نمی‌شود', den: 'Quakes cannot topple you and you never tire', ic: 'gear', max: 1, do: p => { p.perk.steady = 1; p.perk.tireless = 1; } },
  greed: { fa: 'ستاره‌جمع‌کن', en: 'Star hunter', dfa: '۴۰٪ امتیاز بیشتر', den: '40% more points', ic: 'star', max: 3, do: mul('greed', 1.4) },
  life: { fa: 'جان اضافه', en: 'Extra life', dfa: 'یک بار دیگر برمی‌گردی', den: 'Come back one more time', ic: 'heart', rare: .25, max: 2, do: (p, g) => { g.lives++; } }
};
export function offer(g) { const T = g.taken ??= {}, wet = g.env.water && !g.env.under, ids = Object.keys(PERKS).filter(k => { const d = PERKS[k]; return !(d.max && (T[k] ?? 0) >= d.max) && !(d.wet && !wet) && !(d.rare && Math.random() > d.rare); }), out = []; while (out.length < 3 && ids.length) out.push(ids.splice(Math.random() * ids.length | 0, 1)[0]); return out; }
export function take(g, p, k) { const d = PERKS[k]; if (!d) return; d.do(p, g); if (p === g.me) { const T = g.taken ??= {}; T[k] = (T[k] ?? 0) + 1; } }
