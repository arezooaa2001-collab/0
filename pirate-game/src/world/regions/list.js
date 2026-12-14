// Island entries for the add-on regions (plain data, no imports: data.js appends these to ISLANDS).
// Same fields as ISLANDS in data.js: { id, name, type, x, z, r, h, seed, desc, music? }.
// The `type` must have a module registered in ./index.js (terrain shape, palette, vegetation, landmarks).
export const REGION_ISLANDS = [
  { id: 'badgir', name: 'بندر بادگیر', type: 'badgir', x: 1230, z: -130, r: 190, h: 20, seed: 301, music: 'port', desc: 'بندر آفتابی با بادگیرهای بلند، بازار سرپوشیده و لنج‌های بادبانی' },
  { id: 'carnival', name: 'جزیره‌ی شهربازی شادی', type: 'carnival', x: -10, z: 1110, r: 170, h: 12, seed: 311, desc: 'چرخ‌وفلک بزرگ، اسب‌های چرخان و چراغ‌های رنگی' },
  { id: 'fortress', name: 'قلعه‌ی ریش‌قرمز', type: 'fortress', x: 270, z: -1410, r: 190, h: 34, seed: 321, desc: 'قلعه‌ی سنگی روی صخره‌ها؛ توپ‌هایش برای کشتی‌ها سلام نظامی می‌دهند' },
  { id: 'bigtree', name: 'درخت کهن غول‌پیکر', type: 'bigtree', x: -1450, z: 1110, r: 190, h: 24, seed: 331, desc: 'درختی آن‌قدر بزرگ که یک دهکده رویش ساخته‌اند' },
];
