// Island entries for the add-on regions (plain data, no imports: data.js appends these to ISLANDS).
// Same fields as ISLANDS in data.js: { id, name, type, x, z, r, h, seed, desc, music? }.
// The `type` must have a module registered in ./index.js (terrain shape, palette, vegetation, landmarks).
export const REGION_ISLANDS = [
  // ---- regions pack B
  { id: 'candy', name: 'جزیره‌ی شیرینی', type: 'candy', x: 230, z: -730, r: 170, h: 16, seed: 811, desc: 'تپه‌های پاستیلی، درخت‌های آب‌نباتی، خانه‌های زنجبیلی و برکه‌ی شکلات! مراقب دندان‌هات باش!' },
];
