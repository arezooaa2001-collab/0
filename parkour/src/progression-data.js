// داده‌های پیشرفت «پارکور اوج»: دستاوردها، مأموریت‌ها، جایزه‌ها، فصل، آیتم‌های ظاهری و متن‌های آفلاین
// ماژول دادهٔ خالص و بدون import.
//
// شکل جایزه (reward) در کل این فایل:
//   coins    → سکه
//   insight  → امتیاز بینش
//   cosmetic → شناسهٔ یک آیتم از COSMETICS
//   random   → true = یک آیتم ظاهری تصادفی که بازیکن هنوز ندارد (rarity اختیاری برای محدود کردن)
//   powerup  → شناسه از POWERUPS یا 'random' = یک ژتون قدرتی
//   dupCoins → اگر بازیکن آن آیتم را از قبل داشت، به‌جایش این‌قدر سکه بگیرد
// اعداد داخل متن‌ها فارسی‌اند؛ جای‌نگهدارهای {n}، {section}، {sec}، {player}، {me} و {name} را بازی پر می‌کند.

// کلیدهای آماری که بازی دنبال می‌کند
export const STAT_KEYS = [
  'levelsCompleted', 'wins', 'falls', 'tricks', 'tricksPerfect', 'maxCombo', 'coinsEarned', 'coinsPicked',
  'wallruns', 'grapples', 'ziplines', 'swings', 'hangs', 'rolls', 'vaults', 'shortcutsFound', 'bossWins',
  'noFallLevels', 'stars', 'diamonds', 'devMedals', 'powerups', 'chaseWins', 'hunterWins', 'eliminationWins',
  'duelWins', 'towerWins', 'dailyDone', 'loginStreak', 'photos', 'levelsCreated', 'prestige', 'maxLevelForward',
  'maxLevelDown', 'maxLevelUp', 'chatMessages', 'emotesUsed', 'storyChapters', 'overdrives', 'ghostWins',
  'focusUses', 'mutatorRaces', 'missionsDone', 'wheelSpins',
  'itemsUsed', 'itemHits', 'itemBlocks', 'itemraceWins',
  'keysFound', 'keysGold', 'stickers', 'chestsOpened', 'splitRecords', 'tourWins', 'tourLeague',
  'timetrialWins', 'trialGolds', 'trialAuthors', 'trialFriendWins', 'trendWins', 'trendDistinct',
];

// ───────────────────────────── ۱. دستاوردها ─────────────────────────────
export const ACHIEVEMENTS = [
  // مراحل
  { id: 'lvl_1', name: 'اولین قدم', desc: 'اولین مرحله‌ات را تمام کن.', icon: '👟', stat: 'levelsCompleted', gte: 1, reward: { coins: 50 } },
  { id: 'lvl_10', name: 'گرم کردن', desc: '۱۰ مرحله را تمام کن.', icon: '🏃', stat: 'levelsCompleted', gte: 10, reward: { coins: 150 } },
  { id: 'lvl_50', name: 'دوندهٔ پشت‌بام‌ها', desc: '۵۰ مرحله را تمام کن.', icon: '🏙️', stat: 'levelsCompleted', gte: 50, reward: { coins: 500, insight: 1 } },
  { id: 'lvl_200', name: 'خستگی‌ناپذیر', desc: '۲۰۰ مرحله را تمام کن.', icon: '🔋', stat: 'levelsCompleted', gte: 200, reward: { coins: 1500, insight: 2 } },
  { id: 'lvl_1000', name: 'افسانهٔ هزار مرحله', desc: '۱٬۰۰۰ مرحله را تمام کن.', icon: '🏛️', stat: 'levelsCompleted', gte: 1000, reward: { coins: 5000, insight: 5, cosmetic: 'aura_halo', dupCoins: 1500 } },

  // برد
  { id: 'win_1', name: 'اولین پیروزی', desc: 'برای اولین بار در یک مسابقه اول شو.', icon: '🥇', stat: 'wins', gte: 1, reward: { coins: 100 } },
  { id: 'win_10', name: 'طعم برد', desc: 'در ۱۰ مسابقه اول شو.', icon: '🏆', stat: 'wins', gte: 10, reward: { coins: 300 } },
  { id: 'win_50', name: 'قهرمان محله', desc: 'در ۵۰ مسابقه اول شو.', icon: '🎖️', stat: 'wins', gte: 50, reward: { coins: 800, cosmetic: 'emote_bow' } },
  { id: 'win_200', name: 'شکست‌ناپذیر', desc: 'در ۲۰۰ مسابقه اول شو.', icon: '👑', stat: 'wins', gte: 200, reward: { coins: 2500, insight: 2 } },
  { id: 'win_500', name: 'اسطورهٔ خط پایان', desc: 'در ۵۰۰ مسابقه اول شو.', icon: '💫', stat: 'wins', gte: 500, reward: { coins: 5000, insight: 4, cosmetic: 'trail_champion' } },

  // افتادن (برای دلگرمی!)
  { id: 'fall_10', name: 'زمین سفت است', desc: '۱۰ بار بیفت؛ اشکالی ندارد، همه می‌افتند!', icon: '🤕', stat: 'falls', gte: 10, reward: { coins: 30 } },
  { id: 'fall_100', name: 'رفیق جاذبه', desc: '۱۰۰ بار بیفت و باز هم بلند شو.', icon: '🍂', stat: 'falls', gte: 100, reward: { coins: 150 } },
  { id: 'fall_1000', name: 'استاد سقوط آزاد', desc: '۱٬۰۰۰ بار بیفت و هنوز کوتاه نیا.', icon: '🪂', stat: 'falls', gte: 1000, reward: { coins: 600, insight: 1 } },

  // حرکت‌های نمایشی
  { id: 'trick_10', name: 'نمایش شروع شد', desc: '۱۰ حرکت نمایشی انجام بده.', icon: '🤸', stat: 'tricks', gte: 10, reward: { coins: 60 } },
  { id: 'trick_100', name: 'آکروبات', desc: '۱۰۰ حرکت نمایشی انجام بده.', icon: '🎪', stat: 'tricks', gte: 100, reward: { coins: 300 } },
  { id: 'trick_1000', name: 'سلطان پشتک', desc: '۱٬۰۰۰ حرکت نمایشی انجام بده.', icon: '🌀', stat: 'tricks', gte: 1000, reward: { coins: 1200, cosmetic: 'trail_galaxy', dupCoins: 500 } },
  { id: 'trick_5000', name: 'هنرمند آسمان', desc: '۵٬۰۰۰ حرکت نمایشی انجام بده.', icon: '🎭', stat: 'tricks', gte: 5000, reward: { coins: 3000, insight: 3 } },
  { id: 'perfect_10', name: 'فرود تمیز', desc: '۱۰ حرکت نمایشی را بی‌نقص فرود بیا.', icon: '✨', stat: 'tricksPerfect', gte: 10, reward: { coins: 100 } },
  { id: 'perfect_100', name: 'دقت جراحی', desc: '۱۰۰ حرکت نمایشی را بی‌نقص فرود بیا.', icon: '🎯', stat: 'tricksPerfect', gte: 100, reward: { coins: 600, insight: 1 } },
  { id: 'perfect_500', name: 'کمال‌گرا', desc: '۵۰۰ حرکت نمایشی را بی‌نقص فرود بیا.', icon: '💯', stat: 'tricksPerfect', gte: 500, reward: { coins: 2000, insight: 2, cosmetic: 'land_shock', dupCoins: 400 } },

  // کمبو
  { id: 'combo_5', name: 'زنجیره', desc: 'یک کمبوی ۵تایی بساز.', icon: '🔗', stat: 'maxCombo', gte: 5, reward: { coins: 80 } },
  { id: 'combo_10', name: 'ریتم را گرفتی', desc: 'یک کمبوی ۱۰تایی بساز.', icon: '🎵', stat: 'maxCombo', gte: 10, reward: { coins: 250 } },
  { id: 'combo_20', name: 'بی‌توقف', desc: 'یک کمبوی ۲۰تایی بساز.', icon: '⛓️', stat: 'maxCombo', gte: 20, reward: { coins: 800, insight: 1 } },
  { id: 'combo_40', name: 'جریان مطلق', desc: 'یک کمبوی ۴۰تایی بدون قطع شدن بساز.', icon: '🌊', stat: 'maxCombo', gte: 40, reward: { coins: 2000, insight: 2, cosmetic: 'aura_electric', dupCoins: 1000 } },

  // سکه
  { id: 'earn_1k', name: 'جیب پر', desc: 'در مجموع ۱٬۰۰۰ سکه به دست بیاور.', icon: '💰', stat: 'coinsEarned', gte: 1000, reward: { coins: 100 } },
  { id: 'earn_10k', name: 'پس‌اندازکن', desc: 'در مجموع ۱۰٬۰۰۰ سکه به دست بیاور.', icon: '🏦', stat: 'coinsEarned', gte: 10000, reward: { coins: 500, insight: 1 } },
  { id: 'earn_100k', name: 'گنج قارون', desc: 'در مجموع ۱۰۰٬۰۰۰ سکه به دست بیاور.', icon: '🪙', stat: 'coinsEarned', gte: 100000, reward: { coins: 3000, insight: 3, cosmetic: 'land_coins', dupCoins: 1000 } },
  { id: 'pick_100', name: 'سکه‌جمع‌کن', desc: '۱۰۰ سکه از روی مسیر جمع کن.', icon: '👛', stat: 'coinsPicked', gte: 100, reward: { coins: 50 } },
  { id: 'pick_1000', name: 'آهنربای انسانی', desc: '۱٬۰۰۰ سکه از روی مسیر جمع کن.', icon: '🧲', stat: 'coinsPicked', gte: 1000, reward: { coins: 300 } },
  { id: 'pick_10000', name: 'هیچ سکه‌ای جا نمی‌ماند', desc: '۱۰٬۰۰۰ سکه از روی مسیر جمع کن.', icon: '🤑', stat: 'coinsPicked', gte: 10000, reward: { coins: 1500, insight: 2 } },

  // حرکت‌های پارکور
  { id: 'wall_25', name: 'دیوار رفیق من است', desc: '۲۵ بار روی دیوار بدو.', icon: '🧱', stat: 'wallruns', gte: 25, reward: { coins: 100 } },
  { id: 'wall_250', name: 'نینجای شهری', desc: '۲۵۰ بار روی دیوار بدو.', icon: '🥷', stat: 'wallruns', gte: 250, reward: { coins: 500, cosmetic: 'back_sword', dupCoins: 400 } },
  { id: 'wall_1000', name: 'ضدجاذبه', desc: '۱٬۰۰۰ بار روی دیوار بدو.', icon: '🦎', stat: 'wallruns', gte: 1000, reward: { coins: 1500, insight: 2 } },
  { id: 'grap_10', name: 'قلاب‌انداز', desc: '۱۰ بار با قلاب خودت را بالا بکش.', icon: '🪝', stat: 'grapples', gte: 10, reward: { coins: 100 } },
  { id: 'grap_100', name: 'عنکبوت شهر', desc: '۱۰۰ بار از قلاب استفاده کن.', icon: '🕸️', stat: 'grapples', gte: 100, reward: { coins: 500 } },
  { id: 'grap_500', name: 'استاد طناب', desc: '۵۰۰ بار از قلاب استفاده کن.', icon: '🪢', stat: 'grapples', gte: 500, reward: { coins: 1500, insight: 1 } },
  { id: 'zip_10', name: 'مسافر کابلی', desc: '۱۰ بار با زیپ‌لاین برو.', icon: '🚡', stat: 'ziplines', gte: 10, reward: { coins: 100 } },
  { id: 'zip_100', name: 'پرواز روی سیم', desc: '۱۰۰ بار با زیپ‌لاین برو.', icon: '🚠', stat: 'ziplines', gte: 100, reward: { coins: 600, insight: 1 } },
  { id: 'swing_10', name: 'تاب‌باز', desc: '۱۰ بار از میلهٔ تاب بپر.', icon: '🐒', stat: 'swings', gte: 10, reward: { coins: 100 } },
  { id: 'swing_100', name: 'تارزان', desc: '۱۰۰ بار از میلهٔ تاب بپر.', icon: '🌴', stat: 'swings', gte: 100, reward: { coins: 600, insight: 1 } },
  { id: 'hang_10', name: 'آویزان', desc: '۱۰ بار از لبه آویزان شو و خودت را بالا بکش.', icon: '🧗', stat: 'hangs', gte: 10, reward: { coins: 80 } },
  { id: 'hang_100', name: 'انگشت‌های فولادی', desc: '۱۰۰ بار از لبه آویزان شو.', icon: '💪', stat: 'hangs', gte: 100, reward: { coins: 500 } },
  { id: 'roll_25', name: 'غلت نجات', desc: '۲۵ بار موقع فرود غلت بزن.', icon: '🔄', stat: 'rolls', gte: 25, reward: { coins: 80 } },
  { id: 'roll_250', name: 'فرود گربه‌ای', desc: '۲۵۰ بار موقع فرود غلت بزن.', icon: '🐈', stat: 'rolls', gte: 250, reward: { coins: 600, insight: 1 } },
  { id: 'vault_25', name: 'پرش از مانع', desc: '۲۵ بار از روی مانع بپر.', icon: '🚧', stat: 'vaults', gte: 25, reward: { coins: 80 } },
  { id: 'vault_250', name: 'پارکورکار واقعی', desc: '۲۵۰ بار از روی مانع بپر.', icon: '🦘', stat: 'vaults', gte: 250, reward: { coins: 600, insight: 1 } },

  // کشف
  { id: 'short_1', name: 'راه میان‌بر', desc: 'اولین میان‌بر مخفی را پیدا کن.', icon: '🗺️', stat: 'shortcutsFound', gte: 1, reward: { coins: 100 } },
  { id: 'short_10', name: 'کاشف', desc: '۱۰ میان‌بر مخفی پیدا کن.', icon: '🧭', stat: 'shortcutsFound', gte: 10, reward: { coins: 500, insight: 1 } },
  { id: 'short_50', name: 'نقشه در ذهن', desc: '۵۰ میان‌بر مخفی پیدا کن.', icon: '🔭', stat: 'shortcutsFound', gte: 50, reward: { coins: 1500, insight: 2 } },
  { id: 'dia_1', name: 'درخشش الماس', desc: 'اولین مدال الماس را بگیر.', icon: '💎', stat: 'diamonds', gte: 1, reward: { coins: 150 } },
  { id: 'dia_10', name: 'جواهرشناس', desc: '۱۰ مدال الماس بگیر.', icon: '💍', stat: 'diamonds', gte: 10, reward: { coins: 600, insight: 1 } },
  { id: 'dia_50', name: 'گنجینهٔ اوج', desc: '۵۰ مدال الماس بگیر.', icon: '🏺', stat: 'diamonds', gte: 50, reward: { coins: 2000, insight: 2, cosmetic: 'drone_orb', dupCoins: 600 } },

  // غول‌ها
  { id: 'boss_1', name: 'غول‌کش', desc: 'اولین غول را شکست بده.', icon: '👹', stat: 'bossWins', gte: 1, reward: { coins: 300, cosmetic: 'emote_flex' } },
  { id: 'boss_5', name: 'شکارچی غول‌ها', desc: '۵ غول را شکست بده.', icon: '⚔️', stat: 'bossWins', gte: 5, reward: { coins: 800, cosmetic: 'aura_boss' } },
  { id: 'boss_20', name: 'اژدهاکش', desc: '۲۰ غول را شکست بده.', icon: '🐉', stat: 'bossWins', gte: 20, reward: { coins: 2500, insight: 3, cosmetic: 'back_dragon' } },

  // مهارت
  { id: 'nofall_5', name: 'پاهای محکم', desc: '۵ مرحله را بدون افتادن تمام کن.', icon: '🦶', stat: 'noFallLevels', gte: 5, reward: { coins: 150 } },
  { id: 'nofall_25', name: 'بی‌خطا', desc: '۲۵ مرحله را بدون افتادن تمام کن.', icon: '🛡️', stat: 'noFallLevels', gte: 25, reward: { coins: 600, insight: 1 } },
  { id: 'nofall_100', name: 'تعادل کامل', desc: '۱۰۰ مرحله را بدون افتادن تمام کن.', icon: '⚖️', stat: 'noFallLevels', gte: 100, reward: { coins: 2000, insight: 3 } },
  { id: 'star_10', name: 'ستاره‌چین', desc: '۱۰ ستاره جمع کن.', icon: '⭐', stat: 'stars', gte: 10, reward: { coins: 100 } },
  { id: 'star_100', name: 'آسمان پرستاره', desc: '۱۰۰ ستاره جمع کن.', icon: '🌟', stat: 'stars', gte: 100, reward: { coins: 600, insight: 1 } },
  { id: 'star_500', name: 'کهکشان من', desc: '۵۰۰ ستاره جمع کن.', icon: '🌌', stat: 'stars', gte: 500, reward: { coins: 2500, insight: 3 } },
  { id: 'dev_1', name: 'سریع‌تر از سازنده', desc: 'در یک مرحله رکورد سازندهٔ بازی را بشکن.', icon: '🏅', stat: 'devMedals', gte: 1, reward: { coins: 300, insight: 1 } },
  { id: 'dev_10', name: 'رقیب سازنده', desc: '۱۰ مدال سازنده بگیر.', icon: '⏱️', stat: 'devMedals', gte: 10, reward: { coins: 1000, insight: 2 } },
  { id: 'dev_50', name: 'سازنده دیگر کیست؟', desc: '۵۰ مدال سازنده بگیر.', icon: '🧠', stat: 'devMedals', gte: 50, reward: { coins: 3000, insight: 4, cosmetic: 'drone_ufo', dupCoins: 1200 } },
  { id: 'pow_10', name: 'قدرت‌گیر', desc: '۱۰ بار از قدرتی‌ها استفاده کن.', icon: '⚡', stat: 'powerups', gte: 10, reward: { coins: 100 } },
  { id: 'pow_100', name: 'انبار قدرت', desc: '۱۰۰ بار از قدرتی‌ها استفاده کن.', icon: '🧪', stat: 'powerups', gte: 100, reward: { coins: 500, insight: 1 } },
  { id: 'od_10', name: 'پا روی گاز', desc: '۱۰ بار اوردرایو را فعال کن.', icon: '☄️', stat: 'overdrives', gte: 10, reward: { coins: 100 } },
  { id: 'od_100', name: 'موتور داغ', desc: '۱۰۰ بار اوردرایو را فعال کن.', icon: '🏎️', stat: 'overdrives', gte: 100, reward: { coins: 600, insight: 1 } },
  { id: 'ghost_1', name: 'روح‌شکن', desc: 'روح رکوردت را در یک مرحله شکست بده.', icon: '👻', stat: 'ghostWins', gte: 1, reward: { coins: 150 } },
  { id: 'ghost_25', name: 'شکارچی ارواح', desc: '۲۵ بار روح رکورد را شکست بده.', icon: '🕯️', stat: 'ghostWins', gte: 25, reward: { coins: 800, insight: 1 } },
  { id: 'focus_10', name: 'تمرکز', desc: '۱۰ بار از حالت تمرکز استفاده کن.', icon: '🧘', stat: 'focusUses', gte: 10, reward: { coins: 80 } },
  { id: 'focus_100', name: 'زمان در دست من', desc: '۱۰۰ بار از حالت تمرکز استفاده کن.', icon: '⏳', stat: 'focusUses', gte: 100, reward: { coins: 500, insight: 1 } },
  { id: 'mut_5', name: 'قانون‌شکن', desc: 'در ۵ مسابقه با قانون ویژه شرکت کن.', icon: '🎲', stat: 'mutatorRaces', gte: 5, reward: { coins: 150 } },
  { id: 'mut_50', name: 'عاشق هرج‌ومرج', desc: 'در ۵۰ مسابقه با قانون ویژه شرکت کن.', icon: '🃏', stat: 'mutatorRaces', gte: 50, reward: { coins: 1000, insight: 1, cosmetic: 'trail_retro', dupCoins: 300 } },

  // حالت‌های ویژه
  { id: 'chase_1', name: 'فرار بزرگ', desc: 'در حالت تعقیب برنده شو.', icon: '💨', stat: 'chaseWins', gte: 1, reward: { coins: 200 } },
  { id: 'chase_10', name: 'دست‌نیافتنی', desc: '۱۰ بار در حالت تعقیب برنده شو.', icon: '🌪️', stat: 'chaseWins', gte: 10, reward: { coins: 800, insight: 1 } },
  { id: 'hunt_1', name: 'شکارچی', desc: 'در حالت شکارچی برنده شو.', icon: '🐺', stat: 'hunterWins', gte: 1, reward: { coins: 200 } },
  { id: 'hunt_10', name: 'چشم عقاب', desc: '۱۰ بار در حالت شکارچی برنده شو.', icon: '🦅', stat: 'hunterWins', gte: 10, reward: { coins: 800, insight: 1 } },
  { id: 'elim_1', name: 'آخرین بازمانده', desc: 'در حالت حذفی برنده شو.', icon: '🔥', stat: 'eliminationWins', gte: 1, reward: { coins: 200 } },
  { id: 'elim_10', name: 'جان‌سخت', desc: '۱۰ بار در حالت حذفی برنده شو.', icon: '🗡️', stat: 'eliminationWins', gte: 10, reward: { coins: 800, insight: 1 } },
  { id: 'duel_1', name: 'دوئل‌باز', desc: 'اولین دوئل تن‌به‌تن را ببر.', icon: '🤺', stat: 'duelWins', gte: 1, reward: { coins: 150 } },
  { id: 'duel_10', name: 'حریف‌طلب', desc: '۱۰ دوئل را ببر.', icon: '🥊', stat: 'duelWins', gte: 10, reward: { coins: 500 } },
  { id: 'duel_50', name: 'سلطان دوئل', desc: '۵۰ دوئل را ببر.', icon: '🏹', stat: 'duelWins', gte: 50, reward: { coins: 2000, insight: 2, cosmetic: 'emote_dance2', dupCoins: 600 } },
  { id: 'tower_1', name: 'فاتح برج', desc: 'در حالت برج بی‌پایان برنده شو.', icon: '🗼', stat: 'towerWins', gte: 1, reward: { coins: 200 } },
  { id: 'tower_10', name: 'بالاتر از ابرها', desc: '۱۰ بار در حالت برج بی‌پایان برنده شو.', icon: '☁️', stat: 'towerWins', gte: 10, reward: { coins: 1000, insight: 1, cosmetic: 'back_jet', dupCoins: 600 } },
  // مسابقهٔ آیتمی (src/items.js)
  { id: 'item_1', name: 'شانس جعبه', desc: 'در مسابقهٔ آیتمی اول شو.', icon: '🎉', stat: 'itemraceWins', gte: 1, reward: { coins: 200 } },
  { id: 'item_10', name: 'سلطان آشوب', desc: '۱۰ بار در مسابقهٔ آیتمی اول شو.', icon: '🎊', stat: 'itemraceWins', gte: 10, reward: { coins: 800, insight: 1 } },
  { id: 'itemhit_25', name: 'نشانه‌گیر', desc: '۲۵ بار با آیتم به رقیب‌ها بزن.', icon: '🎆', stat: 'itemHits', gte: 25, reward: { coins: 150 } },
  { id: 'itemhit_200', name: 'توپخانهٔ سیار', desc: '۲۰۰ بار با آیتم به رقیب‌ها بزن.', icon: '💥', stat: 'itemHits', gte: 200, reward: { coins: 800, insight: 1 } },
  { id: 'itemblock_10', name: 'حباب‌باز', desc: 'با حباب بلورین ۱۰ ضربه را دفع کن.', icon: '🔮', stat: 'itemBlocks', gte: 10, reward: { coins: 250 } },

  // پیشروی در حالت‌ها
  { id: 'fwd_25', name: 'رو به افق', desc: 'در حالت رو به جلو به مرحلهٔ ۲۵ برس.', icon: '➡️', stat: 'maxLevelForward', gte: 25, reward: { coins: 200 } },
  { id: 'fwd_100', name: 'سه‌رقمی', desc: 'در حالت رو به جلو به مرحلهٔ ۱۰۰ برس.', icon: '🌅', stat: 'maxLevelForward', gte: 100, reward: { coins: 1000, insight: 1 } },
  { id: 'fwd_500', name: 'تا ته دنیا', desc: 'در حالت رو به جلو به مرحلهٔ ۵۰۰ برس.', icon: '🌍', stat: 'maxLevelForward', gte: 500, reward: { coins: 4000, insight: 4 } },
  { id: 'down_10', name: 'شیرجه', desc: 'در حالت از بالا به پایین به مرحلهٔ ۱۰ برس.', icon: '⬇️', stat: 'maxLevelDown', gte: 10, reward: { coins: 200 } },
  { id: 'down_50', name: 'نترس', desc: 'در حالت از بالا به پایین به مرحلهٔ ۵۰ برس.', icon: '🌠', stat: 'maxLevelDown', gte: 50, reward: { coins: 1000, insight: 1 } },
  { id: 'down_200', name: 'عمق‌پیما', desc: 'در حالت از بالا به پایین به مرحلهٔ ۲۰۰ برس.', icon: '🕳️', stat: 'maxLevelDown', gte: 200, reward: { coins: 3000, insight: 3 } },
  { id: 'up_10', name: 'صعود', desc: 'در حالت از پایین به بالا به مرحلهٔ ۱۰ برس.', icon: '⬆️', stat: 'maxLevelUp', gte: 10, reward: { coins: 200 } },
  { id: 'up_50', name: 'کوهنورد شهری', desc: 'در حالت از پایین به بالا به مرحلهٔ ۵۰ برس.', icon: '🏔️', stat: 'maxLevelUp', gte: 50, reward: { coins: 1000, insight: 1 } },
  { id: 'up_200', name: 'هم‌قد ابرها', desc: 'در حالت از پایین به بالا به مرحلهٔ ۲۰۰ برس.', icon: '🚀', stat: 'maxLevelUp', gte: 200, reward: { coins: 3000, insight: 3 } },
  { id: 'pres_1', name: 'تولد دوباره', desc: 'برای اولین بار پرستیژ بگیر.', icon: '🔱', stat: 'prestige', gte: 1, reward: { coins: 1000, insight: 2 } },
  { id: 'pres_3', name: 'سه بار از نو', desc: '۳ بار پرستیژ بگیر.', icon: '♾️', stat: 'prestige', gte: 3, reward: { coins: 2500, insight: 3, cosmetic: 'aura_prestige' } },
  { id: 'pres_10', name: 'اسطوره', desc: '۱۰ بار پرستیژ بگیر.', icon: '🏵️', stat: 'prestige', gte: 10, reward: { coins: 6000, insight: 6 } },

  // داستان
  { id: 'story_1', name: 'آغاز داستان', desc: 'فصل اول داستان را تمام کن.', icon: '📖', stat: 'storyChapters', gte: 1, reward: { coins: 200 } },
  { id: 'story_5', name: 'نیمهٔ راه', desc: '۵ فصل از داستان را تمام کن.', icon: '📚', stat: 'storyChapters', gte: 5, reward: { coins: 800, cosmetic: 'back_flag' } },
  { id: 'story_10', name: 'اوج داستان', desc: '۱۰ فصل از داستان را تمام کن.', icon: '🏁', stat: 'storyChapters', gte: 10, reward: { coins: 3000, insight: 3, cosmetic: 'emote_spin' } },

  // وفاداری و عادت
  { id: 'daily_1', name: 'چالش‌پذیر', desc: 'اولین چالش روزانه را تمام کن.', icon: '🎯', stat: 'dailyDone', gte: 1, reward: { coins: 60 } },
  { id: 'daily_7', name: 'وظیفه‌شناس', desc: 'چالش روزانه را در ۷ روز تمام کن.', icon: '📋', stat: 'dailyDone', gte: 7, reward: { coins: 150 } },
  { id: 'daily_30', name: 'برنامه‌ریز', desc: 'چالش روزانه را در ۳۰ روز تمام کن.', icon: '🗓️', stat: 'dailyDone', gte: 30, reward: { coins: 600, insight: 1 } },
  { id: 'daily_100', name: 'عادت قهرمان‌ها', desc: 'چالش روزانه را در ۱۰۰ روز تمام کن.', icon: '📈', stat: 'dailyDone', gte: 100, reward: { coins: 2000, insight: 2 } },
  { id: 'streak_3', name: 'برمی‌گردم!', desc: '۳ روز پشت سر هم وارد بازی شو.', icon: '📅', stat: 'loginStreak', gte: 3, reward: { coins: 100 } },
  { id: 'streak_7', name: 'یک هفتهٔ کامل', desc: '۷ روز پشت سر هم وارد بازی شو.', icon: '🌙', stat: 'loginStreak', gte: 7, reward: { coins: 300, insight: 1 } },
  { id: 'streak_30', name: 'وفادار', desc: '۳۰ روز پشت سر هم وارد بازی شو.', icon: '❤️', stat: 'loginStreak', gte: 30, reward: { coins: 2000, insight: 3, cosmetic: 'drone_bird', dupCoins: 800 } },
  { id: 'mis_10', name: 'مأمور ویژه', desc: '۱۰ مأموریت روزانه انجام بده.', icon: '📌', stat: 'missionsDone', gte: 10, reward: { coins: 150 } },
  { id: 'mis_50', name: 'همیشه آماده', desc: '۵۰ مأموریت روزانه انجام بده.', icon: '🗂️', stat: 'missionsDone', gte: 50, reward: { coins: 600, insight: 1 } },
  { id: 'mis_200', name: 'فرماندهٔ مأموریت', desc: '۲۰۰ مأموریت روزانه انجام بده.', icon: '🪖', stat: 'missionsDone', gte: 200, reward: { coins: 2000, insight: 2, cosmetic: 'back_guitar', dupCoins: 500 } },
  { id: 'wheel_7', name: 'چرخ‌وفلک', desc: '۷ بار گردونهٔ شانس را بچرخان.', icon: '🎡', stat: 'wheelSpins', gte: 7, reward: { coins: 100 } },
  { id: 'wheel_30', name: 'خوش‌شانس', desc: '۳۰ بار گردونهٔ شانس را بچرخان.', icon: '🍀', stat: 'wheelSpins', gte: 30, reward: { coins: 500, powerup: 'random' } },

  // اجتماعی و خلاقیت
  { id: 'photo_1', name: 'عکاس', desc: 'اولین عکس را در حالت عکاسی بگیر.', icon: '📸', stat: 'photos', gte: 1, reward: { coins: 50 } },
  { id: 'photo_25', name: 'آلبوم پارکور', desc: '۲۵ عکس در حالت عکاسی بگیر.', icon: '🖼️', stat: 'photos', gte: 25, reward: { coins: 400, cosmetic: 'emote_salute', dupCoins: 150 } },
  { id: 'create_1', name: 'معمار', desc: 'اولین مرحلهٔ خودت را بساز.', icon: '🏗️', stat: 'levelsCreated', gte: 1, reward: { coins: 200 } },
  { id: 'create_10', name: 'طراح مسیر', desc: '۱۰ مرحله بساز.', icon: '📐', stat: 'levelsCreated', gte: 10, reward: { coins: 1000, insight: 2 } },
  { id: 'chat_10', name: 'اهل گپ', desc: '۱۰ پیام در چت بفرست.', icon: '💬', stat: 'chatMessages', gte: 10, reward: { coins: 50 } },
  { id: 'chat_200', name: 'رفیق همه', desc: '۲۰۰ پیام در چت بفرست.', icon: '🗨️', stat: 'chatMessages', gte: 200, reward: { coins: 300, cosmetic: 'emote_laugh', dupCoins: 100 } },
  { id: 'gest_10', name: 'زبان بدن', desc: '۱۰ بار ژست بگیر.', icon: '💃', stat: 'emotesUsed', gte: 10, reward: { coins: 50 } },
  { id: 'gest_100', name: 'ستارهٔ صحنه', desc: '۱۰۰ بار ژست بگیر.', icon: '🕺', stat: 'emotesUsed', gte: 100, reward: { coins: 400, cosmetic: 'emote_dance1', dupCoins: 400 } },

  // گنجینه: کلید، صندوقچه، آلبوم برچسب، زمان‌های میانی و تورنمنت هفتگی (src/collect.js)
  { id: 'key_1', name: 'اولین کلید', desc: 'اولین کلید گنج را در یک مسیر پیدا کن.', icon: '🗝️', stat: 'keysFound', gte: 1, reward: { coins: 60 } },
  { id: 'key_25', name: 'گنج‌یاب', desc: '۲۵ کلید گنج پیدا کن.', icon: '🧭', stat: 'keysFound', gte: 25, reward: { coins: 400, insight: 1 } },
  { id: 'key_100', name: 'نقشهٔ گنج در سر', desc: '۱۰۰ کلید گنج پیدا کن.', icon: '🗺️', stat: 'keysFound', gte: 100, reward: { coins: 1500, insight: 3 } },
  { id: 'gkey_5', name: 'کلیددار طلایی', desc: '۵ کلید طلایی پیدا کن.', icon: '🔑', stat: 'keysGold', gte: 5, reward: { coins: 500, powerup: 'random' } },
  { id: 'chest_10', name: 'صندوق‌باز', desc: '۱۰ صندوقچه باز کن.', icon: '🎁', stat: 'chestsOpened', gte: 10, reward: { coins: 150 } },
  { id: 'stk_20', name: 'برچسب‌باز', desc: '۲۰ برچسب مختلف جمع کن.', icon: '📒', stat: 'stickers', gte: 20, reward: { coins: 200 } },
  { id: 'stk_50', name: 'کلکسیونر حرفه‌ای', desc: '۵۰ برچسب مختلف جمع کن.', icon: '📚', stat: 'stickers', gte: 50, reward: { coins: 1000, insight: 2 } },
  { id: 'split_10', name: 'ساعت‌ساز', desc: '۱۰ بار رکورد زمان‌های میانی یک مسیر را بشکن.', icon: '⏱️', stat: 'splitRecords', gte: 10, reward: { coins: 300 } },
  { id: 'tour_1', name: 'قهرمان هفته', desc: 'در تورنمنت هفتگی نفر اول شو.', icon: '🏆', stat: 'tourWins', gte: 1, reward: { coins: 600, insight: 2 } },

  // تایم تریل و چالش‌های ترند (src/trials*.js)
  { id: 'tt_1', name: 'اولین مدال', desc: 'در تایم تریل اولین مدالت را بگیر.', icon: '⏱️', stat: 'timetrialWins', gte: 1, reward: { coins: 60 } },
  { id: 'tt_all', name: 'رکوردباز', desc: 'در همهٔ مسیرهای تایم تریل مدال بگیر.', icon: '🗂️', stat: 'timetrialWins', gte: 28, reward: { coins: 1200, insight: 3 } },
  { id: 'tt_gold10', name: 'طلای ناب', desc: 'در ۱۰ مسیر تایم تریل مدال طلا بگیر.', icon: '🥇', stat: 'trialGolds', gte: 10, reward: { coins: 500, insight: 1 } },
  { id: 'tt_author', name: 'هم‌پای سازنده', desc: 'در یک مسیر تایم تریل مدال سازنده بگیر.', icon: '🏅', stat: 'trialAuthors', gte: 1, reward: { coins: 300, insight: 1 } },
  { id: 'tt_friend', name: 'رفیق رکوردشکن', desc: 'زمان یک دوست را در تایم تریل بشکن.', icon: '🤝', stat: 'trialFriendWins', gte: 1, reward: { coins: 120 } },
  { id: 'trend_1', name: 'ترندباز', desc: 'اولین چالش ترند را انجام بده.', icon: '📱', stat: 'trendWins', gte: 1, reward: { coins: 60 } },
  { id: 'trend_10', name: 'سلطان چالش', desc: '۱۰ چالش ترند مختلف را انجام بده.', icon: '🔥', stat: 'trendDistinct', gte: 10, reward: { coins: 400, insight: 1 } },
  { id: 'trend_all', name: 'همه‌فن‌حریف', desc: 'همهٔ ۲۰ چالش ترند را انجام بده.', icon: '🌟', stat: 'trendDistinct', gte: 20, reward: { coins: 1000, insight: 2 } },
];

// ───────────────────────────── ۲. مأموریت‌های روزانه ─────────────────────────────
// هر روز چند الگو (پیشنهاد: ۳ تا) انتخاب می‌شود؛ n بین [min,max] به‌صورت تصادفی و stat به‌صورت تغییرِ همان روز شمرده می‌شود.
// requires (اختیاری): حالت یا قابلیتی که باید باز باشد تا این مأموریت انتخاب شود:
//   boss · grapple · focus (خریده شده) · tricks · flow (آزمایشگاه) · mutator (چالش امروز قانون ویژه دارد) · editor · photo · شناسهٔ حالت‌ها
// minLevel (اختیاری): کمترین «بالاترین مرحلهٔ باز» تا آن حرکت در مسیرها پیدا شود.
export const DAILY_MISSIONS = [
  { id: 'm_levels', text: '{n} مرحله را تمام کن', stat: 'levelsCompleted', n: [3, 6], reward: { coins: 60, pass: 50 } },
  { id: 'm_marathon', text: 'ماراتن امروز: {n} مرحله را تمام کن', stat: 'levelsCompleted', n: [8, 12], reward: { coins: 140, pass: 80 } },
  { id: 'm_wins', text: 'در {n} مسابقه اول شو', stat: 'wins', n: [1, 3], reward: { coins: 90, pass: 60 } },
  { id: 'm_tricks', text: '{n} حرکت نمایشی انجام بده', stat: 'tricks', n: [10, 30], reward: { coins: 60, pass: 45 }, requires: 'tricks' },
  { id: 'm_perfect', text: '{n} حرکت نمایشی را بی‌نقص فرود بیا', stat: 'tricksPerfect', n: [3, 10], reward: { coins: 80, pass: 55 }, requires: 'tricks' },
  { id: 'm_pick', text: '{n} سکه از روی مسیر جمع کن', stat: 'coinsPicked', n: [40, 120], reward: { coins: 50, pass: 40 } },
  { id: 'm_earn', text: 'امروز {n} سکه به دست بیاور', stat: 'coinsEarned', n: [200, 600], reward: { coins: 70, pass: 45 } },
  { id: 'm_wallrun', text: '{n} بار روی دیوار بدو', stat: 'wallruns', n: [5, 15], reward: { coins: 60, pass: 45 }, minLevel: 14 },
  { id: 'm_grapple', text: '{n} بار از قلاب استفاده کن', stat: 'grapples', n: [3, 8], reward: { coins: 70, pass: 50 }, requires: 'grapple' },
  { id: 'm_zipline', text: '{n} بار با زیپ‌لاین برو', stat: 'ziplines', n: [2, 6], reward: { coins: 60, pass: 45 }, minLevel: 18 },
  { id: 'm_swing', text: '{n} بار از میلهٔ تاب بپر', stat: 'swings', n: [3, 8], reward: { coins: 60, pass: 45 }, minLevel: 16 },
  { id: 'm_hang', text: '{n} بار از لبه آویزان شو', stat: 'hangs', n: [3, 8], reward: { coins: 50, pass: 40 }, minLevel: 13 },
  { id: 'm_roll', text: 'موقع فرود {n} بار غلت بزن', stat: 'rolls', n: [5, 12], reward: { coins: 50, pass: 40 } },
  { id: 'm_vault', text: '{n} بار از روی مانع بپر', stat: 'vaults', n: [5, 12], reward: { coins: 50, pass: 40 }, minLevel: 8 },
  { id: 'm_shortcut', text: '{n} میان‌بر مخفی پیدا کن', stat: 'shortcutsFound', n: [1, 3], reward: { coins: 100, pass: 60 }, minLevel: 6 },
  { id: 'm_boss', text: '{n} غول را شکست بده', stat: 'bossWins', n: [1, 1], reward: { coins: 150, pass: 80 }, requires: 'boss', minLevel: 50 },
  { id: 'm_nofall', text: '{n} مرحله را بدون افتادن تمام کن', stat: 'noFallLevels', n: [1, 3], reward: { coins: 90, pass: 60 } },
  { id: 'm_stars', text: '{n} ستاره جمع کن', stat: 'stars', n: [3, 9], reward: { coins: 70, pass: 50 } },
  { id: 'm_diamond', text: '{n} مدال الماس بگیر', stat: 'diamonds', n: [1, 2], reward: { coins: 120, pass: 70 } },
  { id: 'm_devmedal', text: '{n} مدال سازنده بگیر', stat: 'devMedals', n: [1, 1], reward: { coins: 150, pass: 80 }, minLevel: 5 },
  { id: 'm_powerups', text: '{n} بار از قدرتی‌ها استفاده کن', stat: 'powerups', n: [2, 5], reward: { coins: 50, pass: 40 }, minLevel: 4 },
  { id: 'm_overdrive', text: '{n} بار اوردرایو را فعال کن', stat: 'overdrives', n: [2, 5], reward: { coins: 60, pass: 45 }, requires: 'flow' },
  { id: 'm_ghost', text: 'روح رکورد را {n} بار شکست بده', stat: 'ghostWins', n: [1, 3], reward: { coins: 80, pass: 55 } },
  { id: 'm_focus', text: '{n} بار از حالت تمرکز استفاده کن', stat: 'focusUses', n: [2, 6], reward: { coins: 50, pass: 40 }, requires: 'focus' },
  { id: 'm_mutator', text: 'در {n} مسابقه با قانون ویژه شرکت کن', stat: 'mutatorRaces', n: [1, 3], reward: { coins: 80, pass: 55 }, requires: 'mutator' },
  { id: 'm_chase', text: 'در حالت تعقیب {n} بار برنده شو', stat: 'chaseWins', n: [1, 2], reward: { coins: 100, pass: 60 }, requires: 'chase' },
  { id: 'm_hunter', text: 'در حالت شکارچی {n} بار برنده شو', stat: 'hunterWins', n: [1, 2], reward: { coins: 100, pass: 60 }, requires: 'hunter' },
  { id: 'm_elim', text: 'در حالت حذفی {n} بار برنده شو', stat: 'eliminationWins', n: [1, 2], reward: { coins: 110, pass: 65 }, requires: 'elimination' },
  { id: 'm_duel', text: '{n} دوئل را ببر', stat: 'duelWins', n: [1, 3], reward: { coins: 90, pass: 55 }, requires: 'duel' },
  { id: 'm_tower', text: 'در حالت برج بی‌پایان {n} بار برنده شو', stat: 'towerWins', n: [1, 1], reward: { coins: 120, pass: 70 }, requires: 'tower' },
  { id: 'm_story', text: '{n} فصل از داستان را تمام کن', stat: 'storyChapters', n: [1, 1], reward: { coins: 120, pass: 70 }, requires: 'story' },
  { id: 'm_create', text: '{n} مرحلهٔ جدید بساز', stat: 'levelsCreated', n: [1, 1], reward: { coins: 80, pass: 50 }, requires: 'editor' },
  { id: 'm_photo', text: '{n} عکس در حالت عکاسی بگیر', stat: 'photos', n: [1, 3], reward: { coins: 40, pass: 35 }, requires: 'photo' },
  { id: 'm_emotes', text: '{n} بار ژست بگیر', stat: 'emotesUsed', n: [3, 8], reward: { coins: 40, pass: 35 } },
  { id: 'm_chat', text: '{n} پیام در چت بفرست', stat: 'chatMessages', n: [3, 6], reward: { coins: 40, pass: 35 } },
];

// ───────────────────────────── ۳. جایزهٔ ورود روزانه (۷ روز پیاپی) ─────────────────────────────
export const LOGIN_REWARDS = [
  { day: 1, label: 'روز ۱', reward: { coins: 40 } },
  { day: 2, label: 'روز ۲', reward: { coins: 60 } },
  { day: 3, label: 'روز ۳', reward: { coins: 80, powerup: 'shield' } },
  { day: 4, label: 'روز ۴', reward: { coins: 100 } },
  { day: 5, label: 'روز ۵', reward: { coins: 120, insight: 1 } },
  { day: 6, label: 'روز ۶', reward: { coins: 150, powerup: 'random' } },
  { day: 7, label: 'صندوقچهٔ هفته', chest: true, reward: { coins: 300, insight: 3, random: true, dupCoins: 300 } },
];

// ───────────────────────────── ۴. گردونهٔ شانس روزانه ─────────────────────────────
// weight نسبی است (جمع = ۱۰۰). میانگین سود هر چرخش حدود یک مسابقهٔ معمولی است.
export const WHEEL_SLICES = [
  { id: 'w_coins_s', label: '۲۰ سکه', weight: 30, color: '#ffb13d', reward: { coins: 20 } },
  { id: 'w_power', label: 'ژتون قدرتی', weight: 14, color: '#3de1ff', reward: { powerup: 'random' } },
  { id: 'w_coins_m', label: '۵۰ سکه', weight: 22, color: '#ff6a3d', reward: { coins: 50 } },
  { id: 'w_insight', label: '۱ بینش', weight: 10, color: '#b388ff', reward: { insight: 1 } },
  { id: 'w_coins_l', label: '۱۲۰ سکه', weight: 12, color: '#4dff6a', reward: { coins: 120 } },
  { id: 'w_rare', label: 'آیتم کمیاب', weight: 4, color: '#ff3dd9', reward: { random: true, rarity: 'کمیاب', dupCoins: 300 } },
  { id: 'w_coins_xl', label: '۳۰۰ سکه', weight: 6, color: '#f5c242', reward: { coins: 300 } },
  { id: 'w_jackpot', label: '۱٬۰۰۰ سکه!', weight: 2, color: '#fff07a', reward: { coins: 1000 } },
];

// ───────────────────────────── ۴٫۵. چالش روزانه ─────────────────────────────
// مسیر فقط از تاریخ ساخته می‌شود تا برای همه یکسان باشد. سختی از شنبه (آسان) تا جمعه (سخت) بالا می‌رود.
// modes: [حالت، وزن]. جایزه فقط برای اولین پایان هر روز است؛ پایان‌های بعدی به اندازهٔ مرحلهٔ خود بازیکن سکه می‌دهند.
export const DAILY_CHALLENGE = {
  levels: [15, 300],
  modes: [['forward', 2], ['down', 1], ['up', 1]],
  mutatorChance: 0.6,
  mutators: ['lowGravity', 'giant', 'night', 'fog', 'speed'],
  reward: { coins: 120, insight: 1 },
};

// سکهٔ مأموریت‌ها و چالش روزانه با «بالاترین مرحلهٔ باز» بازیکن تغییر می‌کند (مثل پاداش مسابقه: ۱۰ + ۱٫۲۵×مرحله)
// تا برای تازه‌کار سیل سکه نشود و برای حرفه‌ای ناچیز نباشد: ضریب = پاداش مرحلهٔ بازیکن ÷ پاداش مرحلهٔ refLevel
export const REWARD_SCALE = { refLevel: 30, min: 0.5, max: 2.5 };

// دسته‌بندی دستاوردها بر اساس آمارشان (برای فیلتر صفحهٔ دستاوردها)
export const ACH_CATEGORIES = [
  { id: 'race', name: 'مسابقه', icon: '🏁', stats: ['levelsCompleted', 'wins', 'noFallLevels', 'stars', 'diamonds', 'devMedals', 'ghostWins', 'maxLevelForward', 'maxLevelDown', 'maxLevelUp', 'prestige'] },
  { id: 'moves', name: 'حرکت‌ها', icon: '🤸', stats: ['tricks', 'tricksPerfect', 'maxCombo', 'wallruns', 'grapples', 'ziplines', 'swings', 'hangs', 'rolls', 'vaults', 'overdrives', 'focusUses', 'powerups'] },
  { id: 'explore', name: 'سکه و کشف', icon: '🧭', stats: ['coinsEarned', 'coinsPicked', 'shortcutsFound', 'falls', 'mutatorRaces'] },
  { id: 'modes', name: 'حالت‌ها و داستان', icon: '⚔️', stats: ['bossWins', 'chaseWins', 'hunterWins', 'eliminationWins', 'duelWins', 'towerWins', 'storyChapters', 'itemraceWins', 'itemHits', 'itemsUsed', 'itemBlocks'] },
  { id: 'daily', name: 'روزانه', icon: '📅', stats: ['dailyDone', 'loginStreak', 'missionsDone', 'wheelSpins'] },
  { id: 'social', name: 'اجتماعی و خلاقیت', icon: '🎨', stats: ['photos', 'levelsCreated', 'chatMessages', 'emotesUsed'] },
  { id: 'treasure', name: 'گنجینه', icon: '🎁', stats: ['keysFound', 'keysGold', 'stickers', 'chestsOpened', 'splitRecords', 'tourWins', 'tourLeague'] },
  { id: 'trials', name: 'تایم تریل و چالش‌ها', icon: '⏱️', stats: ['timetrialWins', 'trialGolds', 'trialAuthors', 'trialFriendWins', 'trendWins', 'trendDistinct'] },
];

// ───────────────────────────── ۵. فصل (Season Pass) ─────────────────────────────
// امتیاز فصل از این منابع: پایان هر مرحله، هر برد، هر حرکت نمایشی (تا سقف هر مسابقه) و مأموریت‌ها.
// مأموریت‌ها reward.pass خودشان را می‌دهند؛ SEASON_SOURCES.mission مقدار پیش‌فرض برای مأموریتی است که pass ندارد.
// بازیکن معمولی (۳ تا ۵ مسابقه + ۳ مأموریت در روز) حدود ۲۵۰ تا ۳۳۰ امتیاز می‌گیرد ← طبقهٔ ۵۰ در حدود روز ۲۵.
export const SEASON_SOURCES = { level: 20, mission: 50, trick: 1, win: 10, trickCapPerRace: 15 };

const SEASON_REWARDS = [
  { coins: 50 },
  { coins: 60 },
  { powerup: 'shield' },
  { coins: 80 },
  { cosmetic: 'trail_breeze', dupCoins: 150 },
  { coins: 100 },
  { powerup: 'magnet' },
  { coins: 120 },
  { insight: 1 },
  { cosmetic: 'emote_heart', dupCoins: 250 }, // ۱۰
  { coins: 130 },
  { powerup: 'coin2' },
  { coins: 140 },
  { cosmetic: 'back_pack', dupCoins: 200 },
  { coins: 100, insight: 1 },
  { coins: 150 },
  { powerup: 'jetpack' },
  { coins: 160 },
  { random: true, dupCoins: 250 },
  { coins: 250, insight: 1 }, // ۲۰
  { coins: 170 },
  { powerup: 'spring' },
  { coins: 180 },
  { cosmetic: 'land_sparks', dupCoins: 250 },
  { cosmetic: 'trail_season', dupCoins: 400 },
  { coins: 190 },
  { powerup: 'random' },
  { coins: 200 },
  { insight: 2 },
  { coins: 400 }, // ۳۰
  { coins: 210 },
  { powerup: 'shield' },
  { coins: 220 },
  { cosmetic: 'aura_orbit', dupCoins: 400 },
  { random: true, insight: 1, dupCoins: 300 },
  { coins: 230 },
  { powerup: 'coin2' },
  { coins: 240 },
  { insight: 2 },
  { cosmetic: 'back_cape_season', dupCoins: 600 }, // ۴۰
  { coins: 250 },
  { powerup: 'random' },
  { coins: 260 },
  { cosmetic: 'emote_dance1', dupCoins: 500 },
  { coins: 500, insight: 2 },
  { coins: 280 },
  { powerup: 'jetpack' },
  { coins: 300 },
  { insight: 3 },
  { cosmetic: 'drone_cube', coins: 1000, insight: 3, dupCoins: 1000 }, // ۵۰
];

// منحنی نرم: طبقهٔ ۱ رایگان (۰)، فاصلهٔ طبقه‌ها از حدود ۱۱۰ تا ۲۰۰ امتیاز بیشتر می‌شود، طبقهٔ ۵۰ = ۷۵۵۰.
export const SEASON = {
  days: 30,
  tiers: SEASON_REWARDS.map((reward, i) => ({
    tier: i + 1,
    pass: Math.round((110 * i + 0.9 * i * i) / 10) * 10,
    reward,
  })),
};

// رویدادهای فصلی بر اساس تقویم شمسی. اولین موردی که با تاریخ جور شود فعال است (ترتیب = اولویت).
// from/to اختیاری‌اند: [ماه، روز]؛ اگر باشند، رویداد فقط در همان بازه فعال است.
export const SEASON_THEMES = [
  {
    id: 'nowruz', name: 'جشن نوروز', desc: 'سبزه، شکوفه و ماهی قرمز روی پشت‌بام‌ها؛ سال نو مبارک!',
    months: [12, 1], from: [12, 25], to: [1, 13], envHint: 'nowruz',
    exclusiveCosmetics: ['emote_cheer', 'trail_sabze', 'land_flowers'],
  },
  {
    id: 'yalda', name: 'شب یلدا', desc: 'بلندترین شب سال با انار، هندوانه و فانوس‌های روشن.',
    months: [9, 10], from: [9, 25], to: [10, 3], envHint: 'yalda',
    exclusiveCosmetics: ['aura_yalda', 'drone_lantern'],
  },
  {
    id: 'winter', name: 'زمستان برفی', desc: 'برف روی سکوها نشسته؛ مراقب لیز خوردن باش!',
    months: [10, 11, 12], envHint: 'winter',
    exclusiveCosmetics: ['trail_snow', 'land_snow'],
  },
  {
    id: 'summer', name: 'تابستان داغ', desc: 'آفتاب داغ، آب‌های فیروزه‌ای و مسیرهای ساحلی.',
    months: [4, 5, 6], envHint: 'summer',
    exclusiveCosmetics: ['back_beach', 'emote_sit'],
  },
];

// ───────────────────────────── ۶. آیتم‌های ظاهری ─────────────────────────────
// price صفر یعنی فقط از راه source به دست می‌آید:
// 'default' (از اول باز) | 'season' (طبقه‌های فصل) | 'event' (رویداد فصلی) | 'achievement' | 'boss' | 'story' | 'shop' (خریدنی)
export const COSMETICS = {
  emotes: [
    { id: 'emote_wave', type: 'emote', name: 'سلام', price: 0, rarity: 'معمولی', source: 'default', anim: 'wave', duration: 1.6 },
    { id: 'emote_clap', type: 'emote', name: 'دست زدن', price: 150, rarity: 'معمولی', source: 'shop', anim: 'clap', duration: 1.8 },
    { id: 'emote_laugh', type: 'emote', name: 'قهقهه', price: 200, rarity: 'معمولی', source: 'shop', anim: 'laugh', duration: 2 },
    { id: 'emote_salute', type: 'emote', name: 'احترام', price: 250, rarity: 'معمولی', source: 'shop', anim: 'salute', duration: 1.5 },
    { id: 'emote_cry', type: 'emote', name: 'گریهٔ الکی', price: 400, rarity: 'کمیاب', source: 'shop', anim: 'cry', duration: 2.2 },
    { id: 'emote_taunt', type: 'emote', name: 'بیا جلو!', price: 500, rarity: 'کمیاب', source: 'shop', anim: 'taunt', duration: 1.8 },
    { id: 'emote_bow', type: 'emote', name: 'تعظیم قهرمان', price: 0, rarity: 'کمیاب', source: 'achievement', anim: 'bow', duration: 1.6 },
    { id: 'emote_heart', type: 'emote', name: 'قلب', price: 0, rarity: 'کمیاب', source: 'season', anim: 'heart', duration: 1.8 },
    { id: 'emote_sit', type: 'emote', name: 'آفتاب‌گرفتن', price: 0, rarity: 'کمیاب', source: 'event', anim: 'sit', duration: 3, loop: true },
    { id: 'emote_cheer', type: 'emote', name: 'هورای نوروزی', price: 0, rarity: 'حماسی', source: 'event', anim: 'cheer', duration: 2 },
    { id: 'emote_dance1', type: 'emote', name: 'رقص بندری', price: 900, rarity: 'حماسی', source: 'shop', anim: 'dance1', duration: 4, loop: true },
    { id: 'emote_dance2', type: 'emote', name: 'رقص رباتی', price: 1400, rarity: 'حماسی', source: 'shop', anim: 'dance2', duration: 4, loop: true },
    { id: 'emote_flex', type: 'emote', name: 'عضله‌نمایی غول‌کش', price: 0, rarity: 'حماسی', source: 'boss', anim: 'flex', duration: 2 },
    { id: 'emote_spin', type: 'emote', name: 'چرخش اوج', price: 0, rarity: 'افسانه‌ای', source: 'story', anim: 'spin', duration: 1.8 },
  ],
  trails: [
    { id: 'trail_breeze', type: 'trail', name: 'نسیم', price: 250, rarity: 'معمولی', source: 'shop', color1: '#7af2ff', color2: '#ffffff', width: 0.3, style: 'ribbon' },
    { id: 'trail_ember', type: 'trail', name: 'جرقه‌های داغ', price: 450, rarity: 'کمیاب', source: 'shop', color1: '#ffb13d', color2: '#ff3d3d', width: 0.25, style: 'sparks' },
    { id: 'trail_retro', type: 'trail', name: 'پیکسل رترو', price: 700, rarity: 'کمیاب', source: 'shop', color1: '#00f0ff', color2: '#ff3dd9', width: 0.35, style: 'pixels' },
    { id: 'trail_galaxy', type: 'trail', name: 'کهکشان', price: 1000, rarity: 'حماسی', source: 'shop', color1: '#b388ff', color2: '#3de1ff', width: 0.4, style: 'stars' },
    { id: 'trail_inferno', type: 'trail', name: 'دوزخ', price: 1600, rarity: 'حماسی', source: 'shop', color1: '#ff5a1a', color2: '#ffd23d', width: 0.5, style: 'fire' },
    { id: 'trail_rainbow', type: 'trail', name: 'رنگین‌کمان', price: 2800, rarity: 'افسانه‌ای', source: 'shop', color1: '#ff3d3d', color2: '#3d7bff', width: 0.45, style: 'rainbow' },
    { id: 'trail_season', type: 'trail', name: 'دنبالهٔ طلایی فصل', price: 0, rarity: 'حماسی', source: 'season', color1: '#f5c242', color2: '#7a3dff', width: 0.4, style: 'ribbon' },
    { id: 'trail_sabze', type: 'trail', name: 'سبزهٔ نوروزی', price: 0, rarity: 'حماسی', source: 'event', color1: '#4dff6a', color2: '#fff07a', width: 0.35, style: 'stars' },
    { id: 'trail_snow', type: 'trail', name: 'کولاک', price: 0, rarity: 'کمیاب', source: 'event', color1: '#ffffff', color2: '#7af2ff', width: 0.3, style: 'sparks' },
    { id: 'trail_champion', type: 'trail', name: 'شعلهٔ قهرمان', price: 0, rarity: 'افسانه‌ای', source: 'achievement', color1: '#fff07a', color2: '#f5c242', width: 0.55, style: 'fire' },
  ],
  auras: [
    { id: 'aura_ring', type: 'aura', name: 'حلقهٔ آبی', price: 400, rarity: 'معمولی', source: 'shop', color: '#3de1ff', style: 'ring' },
    { id: 'aura_orbit', type: 'aura', name: 'مدار ستاره‌ها', price: 900, rarity: 'کمیاب', source: 'shop', color: '#b388ff', style: 'orbit' },
    { id: 'aura_flames', type: 'aura', name: 'شعلهٔ سرخ', price: 1300, rarity: 'حماسی', source: 'shop', color: '#ff3d3d', style: 'flames' },
    { id: 'aura_halo', type: 'aura', name: 'هالهٔ طلایی', price: 1700, rarity: 'حماسی', source: 'shop', color: '#fff07a', style: 'halo' },
    { id: 'aura_electric', type: 'aura', name: 'صاعقه', price: 2800, rarity: 'افسانه‌ای', source: 'shop', color: '#7af2ff', style: 'electric' },
    { id: 'aura_boss', type: 'aura', name: 'خشم غول', price: 0, rarity: 'حماسی', source: 'boss', color: '#9d3dff', style: 'flames' },
    { id: 'aura_yalda', type: 'aura', name: 'دانه‌های انار', price: 0, rarity: 'کمیاب', source: 'event', color: '#d81b47', style: 'orbit' },
    { id: 'aura_prestige', type: 'aura', name: 'هالهٔ اسطوره', price: 0, rarity: 'افسانه‌ای', source: 'achievement', color: '#ff3dd9', style: 'halo' },
  ],
  landFx: [
    { id: 'land_dust', type: 'landFx', name: 'گرد و خاک', price: 0, rarity: 'معمولی', source: 'default', style: 'dust', color: '#d8c3a5' },
    { id: 'land_sparks', type: 'landFx', name: 'جرقهٔ فرود', price: 500, rarity: 'کمیاب', source: 'shop', style: 'sparks', color: '#ffd23d' },
    { id: 'land_shock', type: 'landFx', name: 'موج ضربه', price: 800, rarity: 'کمیاب', source: 'shop', style: 'shockwave', color: '#3de1ff' },
    { id: 'land_coins', type: 'landFx', name: 'باران سکه', price: 2400, rarity: 'افسانه‌ای', source: 'shop', style: 'coins', color: '#f5c242' },
    { id: 'land_flowers', type: 'landFx', name: 'شکوفهٔ بهاری', price: 0, rarity: 'حماسی', source: 'event', style: 'flowers', color: '#ff9ae0' },
    { id: 'land_snow', type: 'landFx', name: 'برف‌پاش', price: 0, rarity: 'کمیاب', source: 'event', style: 'snow', color: '#e8f6ff' },
  ],
  // افکت لحظهٔ پرش (پرش دوبل پررنگ‌تر)
  jumpFx: [
    { id: 'jump_ring', type: 'jumpFx', name: 'حلقهٔ جهش', price: 300, rarity: 'معمولی', source: 'shop', style: 'ring', color: '#7af2ff' },
    { id: 'jump_feather', type: 'jumpFx', name: 'پر سبک', price: 550, rarity: 'کمیاب', source: 'shop', style: 'feathers', color: '#ffffff' },
    { id: 'jump_stars', type: 'jumpFx', name: 'ستاره‌پاش', price: 900, rarity: 'کمیاب', source: 'shop', style: 'stars', color: '#ffd23d' },
    { id: 'jump_bolt', type: 'jumpFx', name: 'جهش برقی', price: 1300, rarity: 'حماسی', source: 'shop', style: 'bolt', color: '#b388ff' },
    { id: 'jump_rocket', type: 'jumpFx', name: 'موشک‌پا', price: 2400, rarity: 'افسانه‌ای', source: 'shop', style: 'rocket', color: '#ff8a3d' },
  ],
  // شنل‌ها مدل سخت و یک‌تکه‌اند (rigid) و شبیه‌سازی پارچه ندارند.
  backItems: [
    { id: 'back_pack', type: 'backItem', name: 'کولهٔ دونده', price: 300, rarity: 'معمولی', source: 'shop', style: 'backpack', colors: ['#ff6a3d', '#1d2338'] },
    { id: 'back_guitar', type: 'backItem', name: 'گیتار راک', price: 700, rarity: 'کمیاب', source: 'shop', style: 'guitar', colors: ['#ff3d8b', '#1a1a1a'] },
    { id: 'back_sword', type: 'backItem', name: 'شمشیر نینجا', price: 900, rarity: 'کمیاب', source: 'shop', style: 'sword', colors: ['#16161d', '#ff2a4d'] },
    { id: 'back_cape', type: 'backItem', name: 'شنل قهرمان', price: 1200, rarity: 'حماسی', source: 'shop', style: 'cape', rigid: true, colors: ['#ff2a4d', '#f5c242'], desc: 'شنلی یک‌تکه و فرم‌گرفته که پشتت ثابت می‌ماند؛ فقط موقع دویدن و پریدن نرم عقب می‌رود و هیچ‌وقت نمی‌پیچد.' },
    { id: 'back_jet', type: 'backItem', name: 'جت‌پک فلزی', price: 1500, rarity: 'حماسی', source: 'shop', style: 'jetpack', colors: ['#9aa3b5', '#ff5a1a'], desc: 'فقط تزئینی است؛ برای پرواز واقعی قدرتی جت‌پک را بردار.' },
    { id: 'back_wings', type: 'backItem', name: 'بال فرشته', price: 2600, rarity: 'افسانه‌ای', source: 'shop', style: 'wings', colors: ['#ffffff', '#cfe6ff'] },
    { id: 'back_flag', type: 'backItem', name: 'پرچم اوج', price: 0, rarity: 'کمیاب', source: 'story', style: 'flag', colors: ['#3de1ff', '#ffffff'] },
    { id: 'back_beach', type: 'backItem', name: 'کولهٔ ساحلی', price: 0, rarity: 'کمیاب', source: 'event', style: 'backpack', colors: ['#2fd0c0', '#ffd23d'] },
    { id: 'back_cape_season', type: 'backItem', name: 'شنل فصل', price: 0, rarity: 'حماسی', source: 'season', style: 'cape', rigid: true, colors: ['#7a3dff', '#fff07a'], desc: 'شنل طرح‌دار فصل؛ یک‌تکه است، پشتت آرام می‌ماند و نمی‌پیچد.' },
    { id: 'back_dragon', type: 'backItem', name: 'بال اژدها', price: 0, rarity: 'افسانه‌ای', source: 'boss', style: 'wings', shape: 'membrane', colors: ['#4a0a0a', '#ff5a1a'] },
  ],
  // پهپاد همراه (آزمایشگاه: drone): دنبالت می‌آید و سکه‌های خیلی نزدیک به خودش را جمع می‌کند
  drones: [
    { id: 'drone_mini', type: 'drone', name: 'پهپاد کوچولو', price: 350, rarity: 'معمولی', source: 'shop', style: 'mini', color: '#ff7a3d', light: '#ffd9a8' },
    { id: 'drone_quad', type: 'drone', name: 'کوادکوپتر', price: 1000, rarity: 'کمیاب', source: 'shop', style: 'quad', color: '#3de1ff', light: '#3de1ff' },
    { id: 'drone_orb', type: 'drone', name: 'گوی نور', price: 1500, rarity: 'حماسی', source: 'shop', style: 'orb', color: '#fff07a', light: '#fff07a' },
    { id: 'drone_bird', type: 'drone', name: 'هدهد', price: 1800, rarity: 'حماسی', source: 'shop', style: 'bird', color: '#f5a442', light: '#ffd9a8' },
    { id: 'drone_ufo', type: 'drone', name: 'بشقاب‌پرنده', price: 3200, rarity: 'افسانه‌ای', source: 'shop', style: 'ufo', color: '#9aa3b5', light: '#4dff6a' },
    { id: 'drone_cube', type: 'drone', name: 'هستهٔ فصل', price: 0, rarity: 'افسانه‌ای', source: 'season', style: 'cube', color: '#00f0ff', light: '#ff3dd9' },
    { id: 'drone_lantern', type: 'drone', name: 'فانوس یلدا', price: 0, rarity: 'کمیاب', source: 'event', style: 'lantern', color: '#ff8a3d', light: '#ffb36b' },
  ],
};

// ───────────────────────────── ۷. نکته‌های مربی آفلاین ─────────────────────────────
// {section} = نام بخش مسیر (مثلاً «بخش لیزرها»)، {sec} = تعداد ثانیه
export const COACH_TIPS = {
  slowRun: [
    'توی {section} حدود {sec} ثانیه از وقتت رفت؛ اون‌جا مستقیم‌تر بدو و بی‌خودی زیگزاگ نرو.',
    'سرعتت توی {section} افت کرد. وسط پرش هم دکمهٔ جلو رو ول نکن.',
    'توی {section} {sec} ثانیه کند بودی؛ با سُر خوردن زیر میله‌ها سرعتت حفظ می‌شه.',
    'برای {section} یه خط صاف‌تر پیدا کن؛ هر پیچ اضافه وقت می‌خوره.',
    'با ارتقای سرعت دویدن، همین {section} چند ثانیه کوتاه‌تر می‌شه.',
    'توی {section} بعد از هر فرود یه مکث کوچیک داری؛ فرود و دویدن رو یکی کن.',
  ],
  lateJump: [
    'توی {section} دیر پریدی؛ پرش رو درست لب سکو بزن.',
    'لبهٔ سکو بهترین نقطهٔ پرشه. توی {section} چند قدم دیرتر از لازم پریدی.',
    'وقتی سایه‌ت به لبه رسید، بپر. توی {section} یه لحظه دیر بودی.',
    'پرش‌هات توی {section} کوتاه دراومد چون دیر زدی؛ یه‌کم زودتر دکمه رو بزن.',
    'پرش دیر یعنی از دست دادن فاصله. توی {section} روی ریتم دویدنت تمرکز کن.',
    'اگه دیر پریدی، با پرش دوبل جبرانش کن، نه با شانس!',
  ],
  earlyJump: [
    'توی {section} زود پریدی و به لبه نرسیدی؛ یکی دو قدم بیشتر بدو، بعد بپر.',
    'عجله نکن! توی {section} پرشت قبل از لبه شروع شد و فاصله کم آوردی.',
    'برای پرش‌های بلند {section} تا آخرین لحظه صبر کن.',
    'دکمهٔ پرش رو نگه دار تا پرش کامل بشه؛ توی {section} زود ولش کردی.',
    'توی {section} زود پریدی و سکوی متحرک هنوز نرسیده بود؛ یه نفس صبر کن.',
    'اول نگاه کن، بعد بپر. {section} عجله لازم نداره.',
  ],
  missedCoins: [
    'توی {section} چند تا سکه جا موند؛ یه‌کم از وسط مسیر فاصله بگیر تا جمعشون کنی.',
    'سکه‌های {section} معمولاً روی قوس پرش چیده شدن؛ با همون قوس بپر.',
    'آهنربای سکه رو ارتقا بده تا سکه‌های کنار مسیر خودشون بیان سمتت.',
    'بعضی سکه‌های {section} بالای سرت بودن؛ با پرش دوبل بهشون می‌رسی.',
    'سکه یعنی ارتقا! توی {section} با یه انحراف کوچیک همه‌شون مال تو بود.',
    'اگه دنبال رکوردی بی‌خیال سکه‌ها شو، ولی اگه پول می‌خوای {section} پر از سکه‌ست.',
  ],
  waitedLasers: [
    'پشت لیزرهای {section} حدود {sec} ثانیه صبر کردی؛ ریتمشون ثابته، با خاموش شدن اولی راه بیفت.',
    'لیزرها رو بشمار: روشن، خاموش، برو! توی {section} یه دور اضافه منتظر موندی.',
    'لازم نیست همهٔ لیزرها با هم خاموش بشن؛ وقتی اولی خاموش شد حرکت کن.',
    'زیر لیزرهای پایین می‌شه سُر خورد؛ اصلاً لازم نیست منتظر بمونی.',
    'توی {section} {sec} ثانیه ایستادی؛ با حالت تمرکز زمان‌بندی لیزرها راحت‌تر می‌شه.',
    'ریتم لیزرها رو از دور بگیر، نه وقتی درست جلوشون ایستادی.',
  ],
  waitedMovers: [
    'توی {section} حدود {sec} ثانیه منتظر سکوی متحرک موندی؛ وقتی داره میاد سمتت بپر، نه وقتی رسید.',
    'سکوهای متحرک مسیر ثابتی دارن؛ توی {section} زودتر راه بیفت تا هم‌زمان با سکو برسی.',
    'لازم نیست سکو کامل نزدیک بشه؛ پرشت تا وسط راه می‌رسه.',
    'توی {section} {sec} ثانیه ایستادی. روی سکوی متحرک هم می‌شه دوید!',
    'به‌جای صبر کردن، دنبال دیوار یا میان‌بر کنار {section} بگرد.',
    'حرکت سکوها رو از دور ببین تا وقتی رسیدی دقیقاً بدونی کی بپری.',
  ],
  fellOften: [
    'توی {section} چند بار افتادی؛ اون‌جا آروم‌تر برو، سرعت بعداً خودش میاد.',
    'افتادن بخشی از یادگیریه! {section} رو یه بار با حوصله برو تا مسیرش دستت بیاد.',
    'قبل از پرش‌های {section} یه نگاه به سکوی بعدی بنداز.',
    'پرش دوبل رو برای وقتی نگه دار که پرش اول کم آورد.',
    'اگه {section} زیادی سخته، با قانون ویژهٔ «جاذبهٔ کم» تمرینش کن.',
    'روی سکوهای یخی {section} زودتر ترمز کن؛ وگرنه لیز می‌خوری.',
    'دوربین رو کمی بچرخون تا لبهٔ سکوها رو بهتر ببینی.',
  ],
  noTricks: [
    'وسط هوا یه حرکت نمایشی بزن! هم امتیاز فصل داره، هم کمبو می‌سازه.',
    'توی {section} کلی پرش بلند بود؛ جای خوبی برای یه پشتک.',
    'با پرش دوبل یه پشتک خودکار می‌زنی؛ از همین شروع کن.',
    'حرکت نمایشی رو زود شروع کن تا قبل از فرود تموم بشه و بی‌نقص حساب بشه.',
    'کمبو یعنی حرکت پشت حرکت؛ بعد از دیواردوی یه حرکت نمایشی بزن.',
    'یه پرش ساده توی {section} رو انتخاب کن و وسطش یه حرکت نمایشی امتحان کن؛ کم‌کم دستت میاد.',
  ],
  noWallrun: [
    'توی {section} می‌تونستی روی دیوار بدوی و چند ثانیه جلو بیفتی.',
    'برای دویدن روی دیوار، کنار دیوار بپر و جلو رو نگه دار.',
    'دیواردوی زمانش محدوده؛ قبل از تموم شدنش بپر سمت مقابل.',
    'دیوارهای {section} میان‌بر واقعی‌ان، نه فقط دکور!',
    'از دیوار به دیوار پریدن کمبو می‌سازه و حسابی سرعت می‌ده.',
    'اگه دیوار رو ندیدی، فاصلهٔ دوربین رو کمی بیشتر کن.',
  ],
  goodRun: [
    'عالی بود! {section} رو خیلی تمیز رد کردی.',
    'ریتمت حرف نداشت؛ همین‌طور ادامه بده.',
    'مثل یه حرفه‌ای رفتی. حالا یه قانون ویژه رو امتحان کن!',
    'توی {section} حتی یه ثانیه هم هدر ندادی. آفرین!',
    'دویدن خوبی بود؛ چند تا حرکت نمایشی هم اضافه کنی، کامل می‌شه.',
    'خیلی خوب بود! فقط حدود {sec} ثانیه تا مدال سازنده فاصله داری.',
  ],
  newRecord: [
    'رکورد جدید! {sec} ثانیه از رکورد قبلیت سریع‌تر بودی.',
    'وای! رکوردت رو {sec} ثانیه بهتر کردی. {section} نقطهٔ قوتت بود.',
    'رکورد رو شکستی! حالا روحت سریع‌تر شده؛ می‌تونی دوباره شکستش بدی؟',
    'رکورد تازه ثبت شد. یه عکس یادگاری بگیر!',
    'عالی! {sec} ثانیه از رکورد قبلی کم کردی؛ با یه میان‌بر بیشتر هم می‌شه.',
    'رکورد جدید! {section} رو بهتر از همیشه رفتی.',
  ],
};

// ───────────────────────────── ۸. ساخت مرحله از روی توضیح ─────────────────────────────
// متن ورودی را کوچک‌حرف و نیم‌فاصله‌ها را به فاصله تبدیل کن؛ هر مورد که یکی از keywords در متن باشد، اعمال می‌شود.
// پارامترهای تکی (mode/theme/difficulty/length/night) از موردهای بعدی جایگزین قبلی‌ها می‌شوند؛ bias‌ها با هم جمع می‌شوند.
export const LEVEL_FROM_TEXT = [
  // محیط‌ها
  { keywords: ['غروب', 'عصر', 'آفتاب نشین', 'sunset', 'ghoroob', 'ghorub'], params: { theme: 'sunset', bias: ['hop', 'stairs', 'pillars'] } },
  { keywords: ['نئون', 'نیون', 'سایبرپانک', 'cyberpunk', 'neon'], params: { theme: 'neon', night: true, bias: ['lasers', 'blink', 'wallrun'] } },
  { keywords: ['صبح', 'ابری', 'ابرها', 'آسمان', 'sobh', 'morning', 'cloud', 'aseman'], params: { theme: 'morning', bias: ['bounce', 'beam', 'zipline'] } },
  { keywords: ['کویر', 'بیابان', 'صحرا', 'شن', 'kavir', 'biaban', 'biyaboon', 'desert', 'sahra'], params: { theme: 'desert', bias: ['crumble', 'pillars', 'vaults'] } },
  { keywords: ['یخ', 'برف', 'زمستان', 'قطبی', 'yakh', 'barf', 'zemestan', 'snow', 'frozen', 'icy'], params: { theme: 'frozen', bias: ['ice', 'slidebar', 'beam'] } },
  { keywords: ['آتشفشان', 'آتش فشان', 'گدازه', 'مذاب', 'lava', 'volcano', 'atashfeshan', 'godaze'], params: { theme: 'volcano', bias: ['crumble', 'hammers', 'bounce'] } },
  { keywords: ['فضا', 'فضایی', 'کهکشان', 'سیاره', 'کره ماه', 'space', 'fazaa', 'fazayi', 'galaxy', 'planet'], params: { theme: 'space', bias: ['bounce', 'blink', 'grapple'] } },
  { keywords: ['جنگل', 'درخت', 'جادویی', 'jangal', 'derakht', 'forest', 'jungle'], params: { theme: 'forest', bias: ['swingbar', 'zipline', 'ledges'] } },
  { keywords: ['جزیره', 'ساحل', 'دریا', 'استوایی', 'نخل', 'jazire', 'sahel', 'darya', 'beach', 'island', 'tropic'], params: { theme: 'tropic', bias: ['zipline', 'bounce', 'moverX'] } },
  { keywords: ['سینث', 'رترو', 'دهه شصت', 'ویپرویو', 'synth', 'retro', 'vaporwave', 'outrun'], params: { theme: 'synth', night: true, bias: ['conveyor', 'lasers', 'spinner'] } },

  // مانع‌ها
  { keywords: ['لیزر', 'پرتو', 'laser', 'leyzer', 'lizer'], params: { bias: ['lasers', 'blink'] } },
  { keywords: ['چکش', 'پتک', 'کوبنده', 'hammer', 'chakosh', 'potk'], params: { bias: ['hammers', 'sweeper'] } },
  { keywords: ['چرخان', 'چرخ و فلک', 'فرفره', 'گردان', 'spinner', 'charkhan', 'charkhoon'], params: { bias: ['spinner', 'sweeper'] } },
  { keywords: ['لیز خوردن', 'لیزخور', 'لغزنده', 'سرسره', 'slippery', 'liz khordan'], params: { bias: ['ice', 'slidebar'] } },
  { keywords: ['فنر', 'ترامپولین', 'پرش بلند', 'جهش', 'fanar', 'trampoline', 'bounce', 'jump pad'], params: { bias: ['bounce', 'elevator'] } },
  { keywords: ['دیوار', 'دیواردوی', 'wallrun', 'wall run', 'divar'], params: { bias: ['wallrun', 'ledges'] } },
  { keywords: ['ریل', 'اسکیت', 'گرایند', 'rail', 'grind', 'skate'], params: { bias: ['rail', 'zipline'] } },
  { keywords: ['پورتال', 'دروازه', 'تله پورت', 'تلپورت', 'portal', 'teleport', 'darvaze'], params: { bias: ['portal'] } },
  { keywords: ['فن هوا', 'پنکه', 'جریان هوا', 'هواکش', 'updraft', 'air fan', 'panke'], params: { bias: ['updraft'] } },
  { keywords: ['بوست', 'پد سرعت', 'شتاب', 'boost', 'speed pad', 'speedpad'], params: { bias: ['speedpad'] } },
  { keywords: ['زیپ لاین', 'زیپلاین', 'کابل', 'zipline', 'zip line', 'kabl'], params: { bias: ['zipline', 'grapple'] } },
  { keywords: ['قلاب', 'چنگک', 'طناب', 'grapple', 'hook', 'ghollab', 'ghelab', 'tanab'], params: { bias: ['grapple', 'swingbar', 'zipline'] } },
  { keywords: ['تاب خوردن', 'میله تاب', 'میلهٔ تاب', 'بارفیکس', 'swing', 'taab', 'barfiks'], params: { bias: ['swingbar', 'ledges'] } },
  { keywords: ['لبه', 'آویزان', 'صخره نوردی', 'ledge', 'labe', 'avizoon', 'climbing'], params: { bias: ['ledges', 'stairs'] } },
  { keywords: ['مانع', 'پارکور کلاسیک', 'فری ران', 'vault', 'mane', 'freerun', 'free run'], params: { bias: ['vaults', 'hop', 'ledges'] } },
  { keywords: ['فروریز', 'ریزشی', 'خراب', 'ترک دار', 'شکننده', 'crumble', 'rizesh', 'kharab'], params: { bias: ['crumble', 'blink'] } },
  { keywords: ['آسانسور', 'بالابر', 'elevator', 'asansor', 'lift'], params: { bias: ['elevator', 'moverZ'] } },
  { keywords: ['نوار نقاله', 'نقاله', 'تسمه', 'conveyor', 'naghale'], params: { bias: ['conveyor', 'slidebar'] } },
  { keywords: ['چشمک', 'ناپدید', 'محو', 'غیب', 'blink', 'cheshmak'], params: { bias: ['blink', 'crumble'] } },
  { keywords: ['متحرک', 'جابه جا', 'moving', 'motaharrek', 'mover'], params: { bias: ['moverX', 'moverZ', 'elevator'] } },
  { keywords: ['تیر باریک', 'باریک', 'تعادل', 'beam', 'balance', 'barik', 'tadol'], params: { bias: ['beam', 'pillars'] } },
  { keywords: ['ستون', 'pillar', 'sotoon', 'sotun'], params: { bias: ['pillars', 'hop'] } },
  { keywords: ['پله', 'پلکان', 'stairs', 'pelle', 'pele'], params: { bias: ['stairs', 'ledges'] } },
  { keywords: ['پیچ', 'مارپیچ', 'زیگزاگ', 'turn', 'pich', 'zigzag'], params: { bias: ['turn', 'moverX'] } },
  { keywords: ['جارو', 'میله گردان', 'میله چرخان', 'sweeper', 'jaroo'], params: { bias: ['sweeper', 'spinner'] } },
  { keywords: ['سر خوردن', 'سرخوردن', 'زیر میله', 'اسلاید', 'slide', 'sor khordan'], params: { bias: ['slidebar', 'conveyor'] } },
  { keywords: ['سکو', 'پرش ساده', 'jump', 'paresh', 'hopping'], params: { bias: ['hop', 'pillars'] } },

  // سختی
  { keywords: ['آسون', 'آسان', 'راحت', 'ساده', 'مبتدی', 'easy', 'asoon', 'asan', 'rahat', 'noob'], params: { difficulty: 'easy', bias: ['hop', 'stairs', 'turn'] } },
  { keywords: ['معمولی', 'متوسط', 'نرمال', 'normal', 'mamooli', 'motavaset'], params: { difficulty: 'normal', bias: ['hop', 'moverX', 'wallrun'] } },
  { keywords: ['سخت', 'چالشی', 'حرفه ای', 'hard', 'sakht', 'challenge'], params: { difficulty: 'hard', bias: ['lasers', 'crumble', 'moverZ'] } },
  { keywords: ['خیلی سخت', 'غیرممکن', 'غیر ممکن', 'دیوانه', 'جهنمی', 'وحشتناک', 'insane', 'crazy', 'impossible', 'kheili sakht', 'jahanami'], params: { difficulty: 'insane', bias: ['blink', 'lasers', 'spinner', 'crumble', 'hammers'] } },

  // طول
  { keywords: ['کوتاه', 'کوچیک', 'کوچک', 'یه دقیقه', 'short', 'kootah', 'kutah', 'quick'], params: { length: 'short', bias: ['hop', 'slidebar'] } },
  { keywords: ['نه کوتاه نه بلند', 'اندازه معمولی', 'medium'], params: { length: 'medium', bias: ['turn'] } },
  { keywords: ['طولانی', 'مسیر بلند', 'خیلی بلند', 'دراز', 'ماراتن', 'long', 'toolani', 'marathon'], params: { length: 'long', bias: ['stairs', 'turn', 'zipline'] } },

  // حالت و زمان
  { keywords: ['رو به جلو', 'مستقیم', 'پشت بام', 'forward', 'rooftop', 'posht bam'], params: { mode: 'forward', bias: ['hop', 'vaults', 'wallrun'] } },
  { keywords: ['از بالا به پایین', 'سقوط', 'پایین رفتن', 'شیرجه', 'سرپایینی', 'downhill', 'soghoot', 'paeen'], params: { mode: 'down', bias: ['ledges', 'bounce', 'elevator'] } },
  { keywords: ['از پایین به بالا', 'صعود', 'بالا رفتن', 'برج', 'سربالایی', 'tower', 'climb up', 'bala raftan', 'soood'], params: { mode: 'up', bias: ['elevator', 'ledges', 'stairs', 'wallrun'] } },
  { keywords: ['شبانه', 'در شب', 'توی شب', 'نیمه شب', 'تاریک', 'night', 'shab', 'dark', 'tarik'], params: { night: true, bias: ['blink', 'lasers'] } },

  // ترکیبی و سبک‌ها
  { keywords: ['نینجا', 'مخفی کاری', 'ninja', 'shinobi'], params: { difficulty: 'hard', night: true, bias: ['wallrun', 'blink', 'lasers', 'ledges'] } },
  { keywords: ['کارخانه', 'صنعتی', 'کارگاه', 'factory', 'industrial', 'karkhane'], params: { bias: ['conveyor', 'hammers', 'elevator', 'sweeper'] } },
  { keywords: ['شهربازی', 'لونا پارک', 'سیرک', 'luna park', 'shahre bazi', 'circus', 'amusement'], params: { bias: ['bounce', 'spinner', 'swingbar', 'zipline'] } },
  { keywords: ['تارزان', 'میمون', 'tarzan', 'monkey'], params: { theme: 'forest', bias: ['swingbar', 'zipline', 'grapple', 'ledges'] } },
  { keywords: ['اسپایدرمن', 'مرد عنکبوتی', 'عنکبوت', 'spiderman', 'spider'], params: { theme: 'neon', night: true, bias: ['grapple', 'wallrun', 'zipline'] } },
  { keywords: ['معبد', 'باستانی', 'تخت جمشید', 'temple', 'ancient', 'mabad'], params: { theme: 'desert', bias: ['pillars', 'crumble', 'hammers', 'vaults'] } },
  { keywords: ['اسکی', 'پیست', 'دیزین', 'ski', 'snowboard'], params: { theme: 'frozen', bias: ['ice', 'slidebar', 'beam'] } },
  { keywords: ['دزد', 'سرقت', 'گاوصندوق', 'heist', 'robbery', 'dozd'], params: { theme: 'neon', night: true, bias: ['lasers', 'blink', 'slidebar', 'ledges'] } },
  { keywords: ['ربات', 'روبات', 'آینده', 'علمی تخیلی', 'robot', 'sci-fi', 'future'], params: { theme: 'space', bias: ['conveyor', 'lasers', 'elevator', 'blink'] } },
  { keywords: ['پرواز', 'پرنده', 'عقاب', 'flying', 'bird', 'parvaz'], params: { theme: 'morning', bias: ['zipline', 'bounce', 'grapple'] } },
  { keywords: ['ماریو', 'قارچ', 'سکوبازی', 'mario', 'platformer'], params: { theme: 'morning', difficulty: 'easy', bias: ['hop', 'pillars', 'bounce', 'moverX'] } },
  { keywords: ['اسپیدران', 'سرعتی', 'مسابقه سرعت', 'speedrun', 'speed run', 'fast', 'sorat'], params: { length: 'short', bias: ['hop', 'slidebar', 'conveyor', 'wallrun'] } },
  { keywords: ['زمین داغه', 'کف گدازه', 'floor is lava'], params: { theme: 'volcano', bias: ['pillars', 'moverX', 'crumble', 'beam'] } },
  { keywords: ['بهار', 'شکوفه', 'نوروز', 'عید', 'bahar', 'nowruz', 'norooz'], params: { theme: 'morning', bias: ['hop', 'bounce', 'stairs'] } },
  { keywords: ['یلدا', 'انار', 'هندوانه', 'yalda'], params: { theme: 'frozen', night: true, bias: ['ledges', 'beam', 'blink'] } },
  { keywords: ['آروم', 'آرام', 'ریلکس', 'بی دردسر', 'chill', 'relax', 'aroom'], params: { theme: 'tropic', difficulty: 'easy', length: 'medium', bias: ['hop', 'zipline', 'stairs'] } },
  { keywords: ['شلوغ', 'پرهیجان', 'هرج و مرج', 'دیوونه وار', 'chaos', 'chaotic', 'hayajan'], params: { difficulty: 'hard', bias: ['hammers', 'spinner', 'sweeper', 'moverZ', 'lasers'] } },
  { keywords: ['تمرین', 'آموزشی', 'باشگاه', 'training', 'practice', 'tamrin'], params: { difficulty: 'easy', length: 'short', bias: ['hop', 'vaults', 'wallrun', 'slidebar', 'ledges'] } },
];

// ───────────────────────────── ۹. فیلتر کلمات ناشایست چت ─────────────────────────────
// فقط برای فیلتر کردن. قرارداد: هر مورد از ابتدای یک کلمه تطبیق داده می‌شود؛
// بدون «*» باید کل کلمه باشد، با «*» در انتها کلمه می‌تواند ادامه داشته باشد (پسوندها).
// فاصله/نیم‌فاصلهٔ داخل یک مورد یعنی «فاصله، نیم‌فاصله یا هیچ».
// برای جلوگیری از خطای «کسی، آخر، اگه، گوهر، تلاشی» تطابق ساده با includes نکنید؛ از censorText استفاده کنید.
export const PROFANITY = [
  // فارسی — ملایم
  'احمق*', 'کودن*', 'نفهم', 'بی‌شعور*', 'بی شعور*', 'خنگ*', 'خر', 'خره', 'الاغ*', 'گوساله*',
  'اسکل', 'شاسکول*', 'الدنگ*', 'عوضی*', 'آشغال*', 'کثافت*', 'کثافط*', 'لاشی*',
  'گم شو', 'خفه شو', 'خفه‌شو', 'خفشو', 'زنیکه*', 'مرتیکه*', 'پفیوز*', 'بی پدر*',
  'پدر سگ*', 'سگ پدر*', 'توله سگ*', 'بی شرف*', 'بی ناموس*', 'دیوث*', 'دیوس', 'قرمساق*',
  'گوه', 'گه خور*', 'گه نخور*', 'تخمی', 'تخم سگ*',
  // فارسی — شدید
  'حرامزاده*', 'حروم زاده*', 'هرومزاده*', 'جنده*', 'مادر جنده*', 'جاکش*', 'هرزه*', 'فاحشه*',
  'کسکش*', 'کس کش*', 'کص کش*', 'کس خل*', 'کصخل*', 'کس ننت*', 'کص ننت*', 'کس مغز*',
  'کس شعر*', 'کس شر*', 'کص شر*', 'کص', 'کیر', 'کیری*', 'کیرم*', 'کیرت', 'کیرخور*',
  'کون', 'کونی*', 'کونده*', 'کون گشاد*', 'گایید*', 'ریدم*', 'ریدی*',
  // فینگلیش
  'ahmagh*', 'ahmaq*', 'nafahm', 'bi shoor*', 'bishour*', 'khar', 'olagh*', 'avazi', 'ashghal*', 'kesafat*', 'kasafat*',
  'lashi*', 'gam sho', 'khafe sho', 'eskol', 'oskol', 'shaskool*', 'pofyooz*', 'pedar sag*', 'toole sag*',
  'bi sharaf*', 'bi namoos*', 'dayoos*', 'dayus*', 'goh', 'tokhmi',
  'haromzade*', 'haramzade*', 'jende*', 'madar jende*', 'jakesh*',
  'kos kesh*', 'kos khol*', 'kos nanat*', 'kos sher*', 'kos',
  'kir', 'kiri*', 'kiram*', 'kirkhar*', 'koon', 'kooni*', 'gayidam*', 'ridam*',
  // انگلیسی رایج در چت
  'fuck*', 'shit', 'bitch*', 'asshole*',
];

// معادل‌های املایی هنگام تطبیق (عربی/فارسی)
const PF_EQ = { 'ی': '[یيى]', 'ک': '[کك]', 'ه': '[هةۀ]', 'ا': '[اأإ]' };
const PF_MARKS = '[ً-ٰٟـ‌‍]*'; // اعراب، کشیده و نیم‌فاصلهٔ بین حروف
const PF_GAP = '[\\s‌‍._\\-]*'; // جای فاصله در یک عبارت
const PF_WORD = '\\p{L}\\p{M}\\p{N}‌';
let pfRegex = null;

function pfBuild() {
  const alts = PROFANITY.map((raw) => {
    let w = raw.trim().toLowerCase();
    const prefix = w.endsWith('*');
    if (prefix) w = w.slice(0, -1);
    let src = '';
    for (const ch of w) {
      if (ch === ' ' || ch === '‌') { src += PF_GAP; continue; }
      const cls = PF_EQ[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      src += `(?:${cls})+${PF_MARKS}`; // حروف کشیده مثل «احمققققق» هم گرفته شوند
    }
    return { len: w.length, src: src + (prefix ? `[${PF_WORD}]*` : `(?![${PF_WORD}])`) };
  });
  alts.sort((a, b) => b.len - a.len);
  return new RegExp(`(^|[^${PF_WORD}])(?:${alts.map((a) => a.src).join('|')})`, 'giu');
}

// متن چت را می‌گیرد و کلمات ناشایست را با *** جایگزین می‌کند
export function censorText(text) {
  if (!text) return text;
  try {
    if (!pfRegex) pfRegex = pfBuild();
    pfRegex.lastIndex = 0;
    return String(text).replace(pfRegex, (m, pre) => `${pre}***`);
  } catch (e) {
    return text;
  }
}

// ───────────────────────────── ۱۰. جمله‌های رقیب (با حافظه) ─────────────────────────────
// {player} = نام بازیکن، {me} = نام ربات، {n} = عدد (تعداد برد، روز، مسابقه یا اختلاف)
export const RIVAL_LINES = {
  playerBeatMeLast: [
    'دفعهٔ قبل منو بردی {player}، امروز نوبت منه!',
    '{player}، هنوز اون باخت قبلی یادمه... این دفعه فرق داره.',
    'آهای {player}! انتقام دور قبل رو امروز می‌گیرم.',
    'دفعهٔ قبل شانس آوردی {player}، قبول کن 😏',
    'از اون دفعه کلی تمرین کردم {player}، آماده باش.',
    'باشه، دفعهٔ قبل تو بهتر بودی. ولی امروز؟ ببینیم!',
    '{player} همونی نیست که منو برد؟ این بار حواسم جمعه.',
    'دور قبل تو اول شدی؛ این دور جامون عوض می‌شه.',
    'یه بار باختن به {player} بسه، دو بار نمی‌شه!',
  ],
  iBeatPlayerLast: [
    'سلام {player}! اومدی جبران کنی؟ 😄',
    'دفعهٔ قبل من بردم {player}، یادته؟',
    '{player}، این دفعه یه‌کم بهت فرصت می‌دم... شوخی کردم!',
    'هنوز طعم برد دفعهٔ قبل زیر زبونمه.',
    'دور قبل خیلی نزدیک بود {player}؛ امروز هم همون‌قدر بجنگ.',
    'می‌خوای دوباره پشت سرم بمونی {player}؟ 😏',
    'دفعهٔ قبل بهم نرسیدی؛ ببینم این بار چی کار می‌کنی.',
    'از طرف قهرمان دور قبل به {player}: موفق باشی!',
    'دوباره اومدی؟ خوبه، از رقیب سمج خوشم میاد.',
  ],
  playerWinStreak: [
    '{player}، {n} بار پشت سر هم بردی؟ یکی باید جلوت رو بگیره!',
    '{n} برد پیاپی؟ امروز این زنجیره رو پاره می‌کنم.',
    'همه دارن از {n} برد پشت سر هم {player} حرف می‌زنن...',
    'وای {player}، {n} تا برد! چه خبره؟',
    'رکورد {n} بردت قشنگه، ولی امروز تموم می‌شه.',
    '{player} داغه! {n} برد پشت سر هم.',
    'بچه‌ها بیاین با هم جلوی {player} رو بگیریم؛ {n} تا برد بسه دیگه!',
    'یکی باید این {player} رو متوقف کنه... پس من!',
  ],
  myWinStreak: [
    '{n} برد پشت سر هم! کسی نیست جلوم رو بگیره؟',
    'این {n}مین برد پیاپیمه، {player}. تو نفر بعدی هستی؟',
    'زنجیرهٔ {n} برد من هنوز سالمه.',
    'هر کی این زنجیرهٔ {n}تایی رو بشکنه، قهرمانه.',
    'امروز روز {me}ـه؛ {n} برد و هنوز ادامه داره.',
    '{player}، اگه منو ببری زنجیرهٔ {n} بردم می‌شکنه. جرئتشو داری؟',
    '{n} تا برد پیاپی... خودمم باورم نمی‌شه!',
    'دستم گرمه! {n} برد پشت سر هم.',
  ],
  closeFinish: [
    'وای {player}، فقط یه ذره فاصله بود!',
    'چه پایان نفس‌گیری! یه لحظه دیرتر می‌رسیدم، باخته بودم.',
    'این یکی عکس پایانی می‌خواست {player}!',
    'فقط {n} صدم ثانیه فاصله داشتیم! جدی؟',
    'دست‌مریزاد {player}، تا آخرین لحظه نفسم رو بند آوردی.',
    'این‌قدر نزدیک بود که هنوز قلبم تند می‌زنه.',
    'دفعهٔ بعد این فاصلهٔ کوچیک رو جبران می‌کنم.',
    'یه پرش زودتر و نتیجه برعکس می‌شد!',
    'رقابت یعنی همین، {player}! عالی بود.',
  ],
  longTimeNoSee: [
    '{player}! {n} روزه ندیدمت، کجا بودی؟',
    'به‌به، {player} برگشته! دلمون تنگ شده بود.',
    'بعد از {n} روز؟ ببینم هنوز پریدن یادته!',
    'سلام {player}، توی این {n} روز کلی مرحلهٔ جدید باز کردم.',
    '{player} جان، خوش برگشتی! دست و پات زنگ نزده؟',
    'فکر کردم دیگه نمیای {player}!',
    '{n} روز غیبت؟ امروز باید جبرانش کنی.',
    'چه عجب {player}! بیا یه مسابقه بدیم.',
  ],
  friendly: [
    'سلام {player}! آماده‌ای؟',
    'موفق باشی {player}، خوش بگذره.',
    '{player}، دیروز چند تا ترفند جدید یاد گرفتم؛ بعداً نشونت می‌دم.',
    'هر کی برد، مهم اینه که خوش بگذره.',
    'با تو مسابقه دادن همیشه کیف می‌ده {player}.',
    '{player}، یادت باشه لیزرهای وسط مسیر ریتم دارن.',
    'بریم یه مسابقهٔ تمیز داشته باشیم.',
    'تا حالا {n} بار با هم مسابقه دادیم {player}! دیگه رفیق قدیمی شدیم.',
    'دمت گرم که اومدی {player}.',
  ],
  rivalry: [
    '{player}، {n} بار با هم مسابقه دادیم؛ امروز معلوم می‌شه کی بهتره.',
    'رقیب همیشگی‌م اومد! آماده باش {player}.',
    'امتیازمون خیلی نزدیکه {player}؛ این دور تعیین‌کننده‌ست.',
    'من و {player}، همون داستان همیشگی 😏',
    'هر بار با تو مسابقه می‌دم بهتر می‌شم، ولی امروز می‌خوام ببرم.',
    '{player}، این رقابت داره حسابی جالب می‌شه!',
    'نتیجهٔ ما دو تا رو هیچ‌کس نمی‌تونه پیش‌بینی کنه.',
    'بیا یه بار برای همیشه تکلیف رو روشن کنیم {player}!',
    'امروز {me} آماده‌تر از همیشه‌ست.',
    'خط پایان می‌دونه کدوممون اول می‌رسه... بیا ببینیم!',
  ],
};

// ───────────────────────────── ۱۱. گزارشگر مسابقه (برای TTS) ─────────────────────────────
// {name} = نام دونده، {n} = عدد (جایگاه، فاصله، تعداد یا زمان)
export const ANNOUNCER = {
  start: [
    'و مسابقه شروع شد!',
    'دونده‌ها راه افتادن! ببینیم امروز کی اول می‌شه.',
    'سه، دو، یک... بریم!',
    'صدای سوت اومد؛ مسابقه آغاز شد!',
    'همه روی پشت‌بوم‌ها! مسابقه شروع شد.',
    'نفس‌ها حبس شده؛ {n} دونده آمادهٔ پروازن!',
    'شروع طوفانی! مسیر امروز حسابی پرچالشه.',
    'و رفتن! چه شروع پرانرژی‌ای.',
    'خط شروع پشت سر موند؛ حالا وقت دویدنه!',
  ],
  lead: [
    '{name} جلوی همه‌ست!',
    '{name} صدر مسابقه رو گرفته.',
    'نگاه کنین! {name} داره فاصله می‌گیره.',
    '{name} فعلاً اوله، ولی راه هنوز طولانیه.',
    '{name} با {n} متر اختلاف جلوتره!',
    'کسی به گرد پای {name} نمی‌رسه!',
    '{name} مثل باد می‌ره!',
    'صدرنشین فعلی: {name}!',
    '{name} هنوز اوله؛ کی می‌تونه بهش برسه؟',
  ],
  overtake: [
    '{name} سبقت گرفت!',
    'چه سبقتی! {name} اومد بالا.',
    '{name} رفت به جایگاه {n}!',
    'وای! {name} از کنار همه رد شد!',
    '{name} با یه پرش بلند جلو افتاد!',
    'جابه‌جایی توی صدر! حالا {name} اوله.',
    '{name} یکی دیگه رو پشت سر گذاشت!',
    'این بود سبقت! آفرین {name}!',
    '{name} داره یکی‌یکی رد می‌کنه!',
  ],
  fall: [
    'آخ! {name} افتاد!',
    '{name} از سکو پرت شد... ولی برمی‌گرده!',
    'اوه‌اوه، {name} جاذبه رو فراموش کرد!',
    'سقوط {name}! چه حیف.',
    '{name} افتاد؛ باید از نقطهٔ ذخیره ادامه بده.',
    'یه اشتباه کوچیک و {name} پایین رفت!',
    'نه! {name} لبه رو از دست داد.',
    '{name} افتاد، ولی بازی هنوز تموم نشده!',
    '{name} تا حالا {n} بار افتاده!',
  ],
  finalStretch: [
    'رسیدیم به آخر مسیر!',
    'خط پایان دیده می‌شه!',
    'فقط چند متر دیگه مونده!',
    'آخرین پرش‌ها! هر چیزی ممکنه.',
    'بخش پایانی! {name} هنوز جلوئه.',
    'نفس‌ها بند اومده؛ چیزی تا پایان نمونده!',
    '{n} متر تا خط پایان!',
    'حالا وقت تموم کردنه!',
    'قدم‌های آخر! کی اول می‌رسه؟',
  ],
  finishFirst: [
    'و {name} اول شد!',
    'قهرمان این مسابقه: {name}!',
    '{name} زودتر از همه رسید! چه دویدنی!',
    'پیروزی برای {name}!',
    '{name} با اقتدار اول شد!',
    'خط پایان مال {name} بود!',
    'باورنکردنیه! {name} برنده شد!',
    '{name} طلا رو گرفت!',
    'یه برد تمیز برای {name}!',
  ],
  finish: [
    '{name} رسید! جایگاه {n}.',
    '{name} هم از خط پایان رد شد.',
    'آفرین {name}، مسیر تموم شد!',
    '{name} نفر {n} شد.',
    '{name} با تلاش زیاد به پایان رسید.',
    '{name} هم رسید؛ مسابقهٔ سختی بود!',
    'و حالا {name}، جایگاه {n}!',
    '{name} به خط پایان رسید.',
  ],
  boss: [
    'غول مرحله ظاهر شد!',
    'حواس‌تون باشه! غول بیدار شده.',
    'نبرد با غول شروع شد!',
    '{name} رو در رو با غول!',
    'زمین داره می‌لرزه... غول اومد!',
    'غول ضربه خورد! ادامه بده {name}!',
    'فقط یه قدم دیگه تا شکست غول!',
    'غول شکست خورد! {name} قهرمانه!',
    'این غول شوخی نداره!',
  ],
  overdrive: [
    '{name} اوردرایو رو روشن کرد!',
    'اوردرایو! {name} مثل موشک می‌ره!',
    'نگاه کنین! {name} آتیش گرفته!',
    '{name} رفت روی دور تند!',
    'قدرت کامل برای {name}!',
    'اوردرایو! دیگه کسی جلودارش نیست!',
    '{name} با تمام قدرت داره می‌ره!',
    'نوار انرژی پر شد؛ {name} داره پرواز می‌کنه!',
  ],
  record: [
    'رکورد جدید!',
    '{name} رکورد رو شکست!',
    'تاریخ‌سازی! رکورد {n} ثانیه‌ای ثبت شد.',
    'سریع‌ترین زمان تا امروز!',
    'باورنکردنیه! بهترین زمان مال {name}ـه!',
    '{name} از روح رکورد هم جلو زد!',
    'یه رکورد تازه برای تاریخ!',
    'رکورد شخصی جدید برای {name}!',
  ],
};

// ───────────────────────────── ۱۲. قانون‌های ویژه (Modifiers) ─────────────────────────────
// coinMult کمتر از ۱ = آسان‌تر، بیشتر از ۱ = سخت‌تر
export const MODIFIERS = [
  { id: 'lowGravity', name: 'جاذبهٔ کم', desc: 'پرش‌ها بلندتر و فرودها نرم‌تر می‌شوند.', icon: '🪶', price: 300, coinMult: 0.8 },
  { id: 'extraTime', name: 'زمان اضافه', desc: 'وقت بیشتری برای تمام کردن مسیر داری؛ مناسب تمرین.', icon: '⏳', price: 250, coinMult: 0.75 },
  { id: 'giant', name: 'غول‌پیکر', desc: 'دونده بزرگ‌تر می‌شود و سکوها تنگ‌تر به نظر می‌رسند.', icon: '🦍', price: 450, coinMult: 1.15 },
  { id: 'night', name: 'شب تاریک', desc: 'همه‌جا تاریک است و فقط نورهای مسیر راه را نشان می‌دهند.', icon: '🌑', price: 400, coinMult: 1.2 },
  { id: 'fog', name: 'مه غلیظ', desc: 'دید کم می‌شود؛ مسیر را باید از نزدیک بشناسی.', icon: '🌫️', price: 400, coinMult: 1.25 },
  { id: 'mirror', name: 'آینه', desc: 'مسیر برعکس می‌شود؛ چپ راست است و راست چپ!', icon: '🪞', price: 500, coinMult: 1.3 },
  { id: 'speed', name: 'دور تند', desc: 'همه‌چیز سریع‌تر حرکت می‌کند؛ تو هم!', icon: '⏩', price: 600, coinMult: 1.4 },
];

// ───────────────────────────── ۱۳. قدرتی‌ها ─────────────────────────────
// duration به ثانیه؛ ۰ یعنی یک‌بارمصرف
export const POWERUPS = [
  { id: 'jetpack', name: 'جت‌پک', desc: 'تا ۳ ثانیه پرواز کن و از روی دره‌ها رد شو.', icon: '🚀', duration: 3 },
  { id: 'shield', name: 'سپر', desc: 'یک بار از سقوط یا ضربه نجاتت می‌دهد.', icon: '🛡️', duration: 0, oneShot: true },
  { id: 'coin2', name: 'سکهٔ دوبرابر', desc: 'تا ۱۵ ثانیه هر سکه دو تا حساب می‌شود.', icon: '💰', duration: 15 },
  { id: 'magnet', name: 'آهنربا', desc: 'تا ۱۵ ثانیه سکه‌های اطراف خودشان به سمتت می‌آیند.', icon: '🧲', duration: 15 },
  { id: 'spring', name: 'کفش فنری', desc: 'تا ۵ ثانیه پرش‌هایت خیلی بلندتر می‌شود.', icon: '👟', duration: 5 },
];

// ───────────────────────────── ۱۴. رتبه‌های رقابتی و حالت‌های اضافه ─────────────────────────────
export const RANKS = [
  { id: 'bronze', name: 'برنز', min: 0, color: '#cd7f32', icon: '🥉' },
  { id: 'silver', name: 'نقره', min: 500, color: '#c0c7d1', icon: '🥈' },
  { id: 'gold', name: 'طلا', min: 1500, color: '#f5c242', icon: '🥇' },
  { id: 'diamond', name: 'الماس', min: 3500, color: '#7af2ff', icon: '💎' },
  { id: 'legend', name: 'افسانه‌ای', min: 7000, color: '#ff3dd9', icon: '👑' },
];

export const MODES_EXTRA = {
  duel: { name: 'دوئل', desc: 'مسابقهٔ تن‌به‌تن با یک رقیب روی یک مسیر؛ فقط یک نفر می‌برد.', icon: '⚔️', unlockStars: 5 },
  split: { name: 'دونفره', desc: 'دو بازیکن روی یک دستگاه؛ صفحه نصف می‌شود و هر کس مسیر خودش را می‌رود.', icon: '👥', unlockStars: 10 },
  chase: { name: 'تعقیب', desc: 'یک تعقیب‌گر دنبالت است؛ قبل از این‌که بگیردت به خط پایان برس.', icon: '🏃', unlockStars: 15 },
  hunter: { name: 'شکارچی', desc: 'این بار تو تعقیب‌گری؛ قبل از رسیدن بقیه به خط پایان، همه را بگیر.', icon: '🎯', unlockStars: 30 },
  elimination: { name: 'حذفی', desc: 'در هر دور آخرین نفر حذف می‌شود تا فقط یک قهرمان بماند.', icon: '🔻', unlockStars: 45 },
  tower: { name: 'برج بی‌پایان', desc: 'تا جایی که می‌توانی از برج بالا برو؛ هر طبقه از قبلی سخت‌تر است.', icon: '🗼', unlockStars: 60 },
};

// ───────────────────────────── ۱۵. تغییرات نسخه ─────────────────────────────
export const CHANGELOG = [];
