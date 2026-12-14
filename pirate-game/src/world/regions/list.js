// Island entries for the add-on regions (plain data, no imports: data.js appends these to ISLANDS).
// Same fields as ISLANDS in data.js: { id, name, type, x, z, r, h, seed, desc, music? }.
// The `type` must have a module registered in ./index.js (terrain shape, palette, vegetation, landmarks).
export const REGION_ISLANDS = [
  // ---- regions pack B
  { id: 'candy', name: 'جزیره‌ی شیرینی', type: 'candy', x: 230, z: -730, r: 170, h: 16, seed: 811, desc: 'تپه‌های پاستیلی، درخت‌های آب‌نباتی، خانه‌های زنجبیلی و برکه‌ی شکلات! مراقب دندان‌هات باش!' },
  { id: 'dino', name: 'جزیره‌ی دایناسورهای مهربان', type: 'dino', x: -1490, z: -890, r: 190, h: 40, seed: 823, desc: 'جنگل سرخس‌های غول‌پیکر، یک آتشفشان کوچولوی دودی و دایناسورهایی که فقط بغل می‌خوان! فسیل هم پیدا می‌شه.' },
  { id: 'sunken', name: 'شهر غرق‌شده‌ی مرجان', type: 'sunken', x: 950, z: 1150, r: 130, h: 6, seed: 837, desc: 'یک شهر باستانی زیر آب‌های شفاف! ستون‌ها، مجسمه‌ی پری دریایی و صندوق‌هایی که فقط غواص‌ها پیداشون می‌کنن. از سکوی شیرجه بپر!' },
  { id: 'lantern', name: 'تالاب فانوس‌ها', type: 'lantern', x: -810, z: -690, r: 120, h: 10, seed: 851, desc: 'یک جزیره‌ی حلقه‌ای دور یک تالاب آروم، پر از نیلوفر آبی. غروب که بشه فانوس‌ها از روی آب پرواز می‌کنن و عروس‌دریایی‌ها برق می‌زنن! یه آرزو هم بکن.' },
  { id: 'windmill', name: 'تپه‌های آسیاب بادی', type: 'windmill', x: 1670, z: 1550, r: 190, h: 30, seed: 863, desc: 'تپه‌های سبز با آسیاب‌های بادی که همیشه می‌چرخن، مزرعه‌ی لاله‌های رنگی، گوسفندای پشمالو و بادبادک‌هایی که تا ابرها می‌رن. روی بلندترین تپه یه پیک‌نیک منتظرته!' },
  // ---- regions pack A
  { id: 'badgir', name: 'بندر بادگیر', type: 'badgir', x: 1230, z: -130, r: 190, h: 20, seed: 301, music: 'port', desc: 'بندر آفتابی با بادگیرهای بلند، بازار سرپوشیده و لنج‌های بادبانی' },
  { id: 'carnival', name: 'جزیره‌ی شهربازی شادی', type: 'carnival', x: -10, z: 1110, r: 170, h: 12, seed: 311, desc: 'چرخ‌وفلک بزرگ، اسب‌های چرخان و چراغ‌های رنگی' },
  { id: 'fortress', name: 'قلعه‌ی ریش‌قرمز', type: 'fortress', x: 270, z: -1410, r: 190, h: 34, seed: 321, desc: 'قلعه‌ی سنگی روی صخره‌ها؛ توپ‌هایش برای کشتی‌ها سلام نظامی می‌دهند' },
  { id: 'bigtree', name: 'درخت کهن غول‌پیکر', type: 'bigtree', x: -1450, z: 1110, r: 190, h: 24, seed: 331, desc: 'درختی آن‌قدر بزرگ که یک دهکده رویش ساخته‌اند' },
];
