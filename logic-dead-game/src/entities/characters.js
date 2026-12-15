// Story characters with unique looks, voices, behaviours and dialogue + followers (bodyguards, armored dog)
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { buildHumanoid, buildPot, animatePot, buildDog, animateDog, buildGhost, buildItem, buildUFO, buildBlob, Animator, blink } from './models.js';
import { rand, pick, angDiff, damp, clamp, disposeTree, fa } from '../core/util.js';
import { THOUGHTS } from '../data/dialogs.js';
import { B } from '../core/bignum.js';

const V = { deep: { pitch: 110, wave: 'sawtooth', speed: 0.1, lp: 900 }, old: { pitch: 160, wave: 'triangle', speed: 0.11, vib: 5 }, girl: { pitch: 420, wave: 'sine', speed: 0.065 }, robot: { pitch: 200, wave: 'square', speed: 0.06, lp: 1400 }, alien: { pitch: 600, wave: 'sine', speed: 0.05, vib: 10 }, item: { pitch: 300, wave: 'square', speed: 0.07, lp: 2500 }, pot: { pitch: 240, wave: 'triangle', speed: 0.075 }, giant: { pitch: 60, wave: 'sawtooth', speed: 0.16, lp: 500 }, ghost: { pitch: 180, wave: 'sine', speed: 0.14, vib: 7 }, rap: { pitch: 190, wave: 'sawtooth', speed: 0.05, lp: 1800 } };
const H = (o) => ({ kind: 'human', ...o });
export const CHARS = {
  fridge: { name: 'یخچال سخنگو', kind: 'item', item: 'fridge', dim: 'earth', at: [-57, 0.2, 54.5], yaw: Math.PI / 2, voice: V.item, lines: ['قابلمه! درِ منو آروم ببند، سرما می‌خورم!', 'من از وقتی جادو اومده، بستنی خودم رو درست می‌کنم.', 'یه هندوانه تو دلم دارم که از تو بزرگ‌تره!', 'یادته وقتی فقط یه قابلمه بودی؟ چقدر ساکت بودی!'], th: ['(کاش یکی منو تمیز کنه...)', '(این پنیر چند وقته اینجاست؟!)'] },
  tv: { name: 'تلویزیون پرحرف', kind: 'item', item: 'tv', dim: 'earth', at: [-46, 0.2, 58], yaw: Math.PI, voice: V.item, lines: ['اخبار فوری: قابلمه دوباره یه کار عجیب کرد!', 'کانال ۹۰۰۰: پخش زنده از آسمان نهم!', 'تبلیغ: هندوانه جادویی، فقط ۳ کوادریلیون!'], th: ['(کنترلم کجاست؟)'] },
  sofa: { name: 'مبل تنبل', kind: 'item', item: 'sofa', dim: 'earth', at: [-45, 0.2, 52], yaw: Math.PI, voice: { pitch: 120, wave: 'triangle', speed: 0.13 }, lines: ['بشین رو من... آخیش... نه، پاشو سنگینی!', 'من هزار ساله اینجام و هنوز خسته‌ام.'], th: ['(خوابم میاد... همیشه)'] },
  lamp: { name: 'چراغ‌خواب ترسو', kind: 'item', item: 'lamp', dim: 'earth', at: [-43, 0.2, 55], voice: { pitch: 500, wave: 'sine', speed: 0.06 }, lines: ['شب‌ها خاموشم نکن، از تاریکی می‌ترسم!', 'من خودم نورم ولی بازم می‌ترسم!'], th: ['(اون سایه چی بود؟!)'] },
  kettle: { name: 'کتری غرغرو', kind: 'item', item: 'kettle', dim: 'earth', at: [-55, 1.12, 50], voice: { pitch: 700, wave: 'square', speed: 0.05, lp: 3000 }, lines: ['فییییییییش! ببخشید، جوش آوردم.', 'چای می‌خوای؟ قندپهلو یا جادوپهلو؟'], th: ['(داغم! داغم!)'] },
  clock: { name: 'ساعت دیواری فیلسوف', kind: 'item', item: 'clock', dim: 'earth', at: [-50, 1, 56.7], yaw: Math.PI, voice: V.old, lines: ['زمان طلاست... ولی من خودم از طلام!', 'تیک... تاک... تو جادو کنی، زمانم بی‌منطق می‌شه!'], th: ['(ساعت چنده؟ خودمم نمی‌دونم)'] },
  landlord: { ...H({ opts: { skin: 0xe8c39e, hair: 0xdddddd, hairStyle: 'bald', mustache: true, mustacheColor: 0xeeeeee, cane: true, shirt: 0x6d4c41, pants: 0x3e2723, glasses: 'round', hat: 'beanie', hatColor: 0x5d4037 } }), name: 'آقا رحیم (صاحبخانه قدیمی)', dim: 'earth', at: [-28, 0, 36], voice: V.old, wander: 6, lines: ['قابلمه! اجاره‌ات عقب افتاده... اوه، الان پولداری؟ پس دو برابر!', 'من سی سال صاحبخونه‌ام، هیچ‌وقت مستأجر جادوگر نداشتم.', 'این شهر قبلاً منطق داشت. حیف شد... ولی پولش بیشتره!', 'اگه یه خونه طلایی بسازی، اجاره نمی‌گیرم... شاید!'], th: ['(اجاره رو چطور به کوادریلیون برسونم؟)', '(دلم برای منطق تنگ شده... یه کم)'], opts2: [{ t: 'پرداخت اجاره (یک میلیون سکه) 💸', fn: c => { if (G.econ.spend(1000000n)) { c.say('آفرین! مستأجر خوب یعنی این!'); Events.emit('payRent'); } } }] },
  fruit: { ...H({ opts: { skin: 0xd9a066, hair: 0x222222, mustache: true, shirt: 0x388e3c, pants: 0x4e342e, apron: true, hat: 'cap', hatColor: 0x2e7d32 } }), name: 'عمو هندوانه (میوه‌فروش)', dim: 'earth', at: [72, 0, -29.5], yaw: Math.PI, voice: { pitch: 210, wave: 'triangle', speed: 0.06 }, lines: ['هندوونه داریم، قرمز و شیرین! به شرط چاقو! به شرط جادو!', 'توت‌فرنگی تازه، طالبی عسلی!', 'قابلمه جان، از وقتی تو اومدی هندوونه‌هام سخنگو شدن!'], th: ['(اگه هندوانه‌ها فرار کنن چی؟)'], opts2: [{ t: 'خرید هندوانه 🍉', fn: () => G.econ.buyFruit('watermelon') }, { t: 'خرید توت‌فرنگی 🍓', fn: () => G.econ.buyFruit('strawberry') }, { t: 'خرید طالبی 🍈', fn: () => G.econ.buyFruit('cantaloupe') }] },
  elderPot: { kind: 'pot', opts: { hat: 'wizard', hatColor: 0x4a148c, beard: true, color: 0x8d6e63, enamel: true }, name: 'قابلمه پیر جادوگر', dim: 'earth', at: [150, 0.6, 140], voice: { pitch: 140, wave: 'triangle', speed: 0.1, vib: 4 }, lines: ['پسرم، جادو مثل آشپزیه: باید درست هم بزنی!', 'منطق وقتی مرد، جادو به دنیا اومد.', 'قدرتت رو با مردم تقسیم کن؛ قابلمه پر، دنیا پر!', 'اگه جادوت خاموش شد، سه کریستال رو پیدا کن.'], th: ['(یادش بخیر، اولین باری که یه کتری ظاهر کردم...)'], opts2: [{ t: 'یادم بده (راهنمای جادو) 📖', fn: () => G.ui.help() }] },
  wizPot1: { kind: 'pot', opts: { hat: 'wizard', hatColor: 0x1a237e, color: 0xe53935, enamel: true, dots: true }, name: 'قابلمه خال‌خالی جادوگر', dim: 'earth', at: [135, 0.6, 165], wander: 8, voice: V.pot, lines: ['من فقط بلدم نخود ظاهر کنم... خیلی نخود!', 'بیا مسابقه جادو بدیم!'], cond: () => G.S.flags.wizardPots },
  wizPot2: { kind: 'pot', opts: { hat: 'wizard', hatColor: 0x004d40, color: 0x1e88e5, enamel: true }, name: 'قابلمه آبی جادوگر', dim: 'earth', at: [168, 0.6, 160], wander: 8, voice: { pitch: 300, wave: 'triangle', speed: 0.07 }, lines: ['من رئیس قابلمه‌های آبی‌ام! کلاً یه نفریم.', 'دیروز یه رنگین‌کمون ساختم، رنگاش قاطی شد!'], cond: () => G.S.flags.wizardPots },
  hotelBoss: { ...H({ opts: { skin: 0xf0c8a0, hair: 0x222222, hairStyle: 'short', mustache: true, suit: true, tie: 0xffc107, belly: 1.6, shirt: 0x1a1a1a, pants: 0x1a1a1a, hat: 'top', hatColor: 0x111111, chain: true } }), name: 'رئیس هتل جهانی', dim: 'earth', at: [250, 0.2, 912], yaw: Math.PI, voice: V.deep, lines: ['به هتل جهانی خوش اومدی! اینجا هر اتاق یه کشوره!', 'ما ۹ میلیارد اتاق داریم، و همه پُرن!', 'قابلمه، شریک من شو! سود رو نصف می‌کنیم... ۹۰ به ۱۰!', 'سوئیت VIP طبقه نود، منظره‌ش تا آسمون ۹۰۰۰ پیداست!'], th: ['(این قابلمه از من پولدارتر شده؟! غیرممکنه!)', '(یه هتل روی ماه هم بسازم؟)'], cond: () => G.S.flags.hotelBoss && G.S.flags.hotelBuilt, opts2: [{ t: 'مدیریت هتل 🏨', fn: () => G.econ.panel('hotel') }] },
  nora: { ...H({ opts: { skin: 0xffe0d0, hair: 0x8e24aa, hairStyle: 'long', shirt: 0x00e5ff, pants: 0xff4081, shoes: 0xffffff, glasses: 'round', headScale: 1.05 } }), glitch: true, name: 'نورا (از دنیای منطق صفر)', dim: 'zero', at: [0, 0, 18], voice: V.girl, wander: 5, lines: ['سلام! من نورام. اونجایی که من زندگی می‌کنم، دو تا دو تا می‌شه بنفش!', 'منطق صفر یعنی هر چی فکر کنی برعکسش درسته... یا نه!', 'من دیروز فردا رو دیدم، خیلی شبیه امروز بود.', 'قابلمه، تو تنها کسی هستی که منو می‌فهمه... یا نمی‌فهمه؟', 'بیا بریم سقف رو راه بریم!'], th: ['(اگه منطق صفر باشه، جادو بی‌نهایته!)', '(قابلمه خیلی باحاله... ولی نباید بفهمه!)'], opts2: [{ t: 'یه سؤال بی‌منطق بپرس 🌀', fn: () => G.mini.riddle(true) }] },
  noraCity: { ...H({ opts: { skin: 0xffe0d0, hair: 0x8e24aa, hairStyle: 'long', shirt: 0x00e5ff, pants: 0xff4081, shoes: 0xffffff, glasses: 'round', headScale: 1.05 } }), glitch: true, id2: 'nora', name: 'نورا (در شهر قابلمه)', dim: 'earth', at: [40, 0, -18], voice: V.girl, wander: 6, lines: ['شهرتون عجیبه! همه‌چی منطقیه! ترسناکه!', 'اینجا چرا آسمون آبیه؟ مگه سه‌شنبه‌ست؟', 'بیا یه دروازه به منطق صفر باز کنیم!'], th: ['(اینجا آدم‌ها از جلو راه می‌رن! عجب!)'], cond: () => G.S.flags.noraArrived },
  zorg: { ...H({ type: 'alien', opts: { type: 'alien', skin: 0x7cdd5a, shirt: 0x8e24aa, pants: 0x4a148c } }), name: 'زورگ (سفیر فضایی‌ها)', dim: 'earth', at: [62, 0, -40], voice: V.alien, wander: 5, lines: ['گلیپ گلوپ! یعنی سلام!', 'ما از سیاره زورگ‌ستان اومدیم، شنیدیم اینجا کباب داره!', 'قابلمه‌ی شما در کهکشان مشهوره!', 'بشقاب ما پارک دوبله کرده، جریمه نکنید!'], th: ['(زمینی‌ها خیلی کوچولو و بامزه‌ان)'], cond: () => G.S.flags.aliensArrived },
  ufo: { kind: 'ufo', name: 'بشقاب پرنده', dim: 'earth', at: [50, 40, -50], noTalk: true, cond: () => G.S.flags.aliensArrived },
  alienKing: { ...H({ opts: { type: 'alien', skin: 0x5cd6a8, shirt: 0xffd600, pants: 0x6a1b9a, hat: 'crown', cape: 0x6a1b9a } }), name: 'پادشاه فضایی‌ها', dim: 'alien', at: [0, 0, 30], yaw: Math.PI, voice: { ...V.alien, pitch: 380 }, lines: ['به زورگ‌ستان خوش اومدی، قابلمه‌ی افسانه‌ای!', 'ما ۹ تا خورشید داریم و هنوز سردمونه!', 'می‌خوام یه رستوران جهانی تو سیاره‌مون بسازی!'], th: ['(تاجم یه کم تنگه...)'] },
  martian: { ...H({ opts: { type: 'martian', skin: 0xd84315, shirt: 0xffb300, pants: 0x6d4c41, hat: 'helmet' } }), name: 'رئیس مریخی‌ها', dim: 'mars', at: [0, 0, 25], yaw: Math.PI, voice: V.deep, lines: ['به مریخ خوش اومدی! خاک قرمز، قلب گرم!', 'ما مسابقه مریخ‌نورد داریم، دو کیلومتر رانندگی کن!', 'اینجا جاذبه کمه، مراقب باش تا ماه نپری!'], th: ['(کاش اینجا هم دریا داشتیم)'] },
  robotLeader: { ...H({ opts: { type: 'robot', skin: 0xb0bec5, shirt: 0x37474f, pants: 0x263238, cape: 0x00e5ff } }), name: 'ربات‌بزرگ ۳۰۰۰', dim: 'earth', at: [1050, 0, -976], yaw: Math.PI, voice: V.robot, lines: ['سلام انسان-قابلمه. سطح شادی من: ۹۸٪.', 'ما ربات‌ها از جادو یاد گرفتیم چطور برقصیم.', 'درخواست: یه شارژر غول‌پیکر. لطفاً.'], th: ['(۰۱۰۰۱ = دوستت دارم قابلمه)'], opts2: [{ t: 'رقص ربات! 🤖', fn: c => { c.state = 'dance'; c.stateT = 6; G.magic.cast('danceAll', true); } }] },
  rapperMC: { ...H({ opts: { skin: 0x8d5524, hair: 0x111111, hairStyle: 'spiky', shirt: 0x212121, pants: 0x1a237e, hat: 'capBack', hatColor: 0xff1744, chain: true, glasses: 'sun' } }), name: 'ام‌سی قابلمه‌شکن', dim: 'earth', at: [-100, 1.5, -1004], voice: V.rap, lines: ['یو یو! من رپ می‌خونم سریع‌تر از نور، تو هم قابلمه‌ای ولی من دارم زور!', 'آماده‌ای برای نبرد؟ قافیه‌هام تیزه!', 'جایزه این هفته: یه کوادریلیون و یه هندوانه طلایی!'], th: ['(اگه ببازم چی؟ نه! من نمی‌بازم!)'], opts2: [{ t: 'نبرد رپ! 🎤', fn: () => G.mini.rapBattle() }] },
  dj: { ...H({ opts: { skin: 0xc68642, hair: 0xff4081, hairStyle: 'spiky', shirt: 0x6200ea, pants: 0x111111, hat: 'headphones', hatColor: 0x00e5ff, glasses: 'sun' } }), name: 'دی‌جی بیت‌قابلمه', dim: 'earth', at: [0, 1.6, 1058], yaw: Math.PI, dance: 1, voice: V.rap, lines: ['دستا بالا! جشن جهانی هنوز ادامه داره!', 'آهنگ بعدی: فونک قابلمه‌ای!'], th: ['(اون دکمه قرمز برای چیه؟)'], opts2: [{ t: 'عوض کردن آهنگ 🎵', fn: () => G.ui.musicMenu() }] },
  chef: { kind: 'pot', opts: { hat: 'chef', color: 0xffffff, enamel: true }, name: 'سرآشپز قابلمه‌خان', dim: 'earth', at: [-250, 0.2, 972], voice: V.pot, lines: ['قورمه‌سبزی با روکش طلا، فقط امروز!', 'من خودم قابلمه‌ام ولی توی خودم غذا نمی‌پزم... عجیبه نه؟'], cond: () => G.S.flags.restaurantBuilt, opts2: [{ t: 'منوی غذا 🍲', fn: () => G.econ.foodMenu('restaurant') }] },
  creature1: { kind: 'blob', color: 0x8a5cff, name: 'موجود ناشناخته بنفش', dim: 'earth', at: [-1500, 0, -900], wander: 20, voice: { pitch: 90, wave: 'sine', speed: 0.15, vib: 12 }, lines: ['بلوپ؟ بلوپ بلوپ!', '... (یه صدای عجیب درمیاره و قایم می‌شه)'], th: ['(اون قابلمه خوشمزه به نظر میاد... شوخی کردم!)'] },
  creature2: { kind: 'blob', color: 0x00e5a0, name: 'موجود ناشناخته سبز', dim: 'earth', at: [-1620, 0, -1080], wander: 20, voice: { pitch: 130, wave: 'sine', speed: 0.12, vib: 9 }, lines: ['گلوپ! (ترجمه: من اسم ندارم)'], th: ['(نور ماه رو دوست دارم)'] },
  creature3: { kind: 'blob', color: 0xff9100, name: 'موجود سه‌چشم زمردی', dim: 'zero', at: [-30, 0, -20], wander: 12, voice: { pitch: 160, wave: 'square', speed: 0.1, lp: 900 }, lines: ['من در واقع یه مربعم.'], th: ['(۳ تا چشم، ۰ تا عینک)'] },
  giant1: { ...H({ opts: { skin: 0xffb74d, hair: 0x4e342e, hairStyle: 'curly', shirt: 0x1976d2, pants: 0x5d4037, lollipop: true } }), scale: 30, name: 'غول کارتونی آبنباتی', dim: 'earth', at: [-60, 0, 2050], voice: V.giant, wander: 120, giant: true, lines: ['مــن غــول هــستــم! ولی مهربونم!', 'آبنبات دارم! اندازه خونه!', 'چرا همه از من فرار می‌کنن؟ من فقط بغل می‌خوام!'], th: THOUGHTS.giant, cond: () => G.S.flags.giants },
  giant2: { ...H({ opts: { skin: 0x81c784, hair: 0x1b5e20, hairStyle: 'spiky', shirt: 0xd32f2f, pants: 0x263238 } }), scale: 36, name: 'غول سبز خندان', dim: 'earth', at: [140, 0, 2150], voice: { ...V.giant, pitch: 50 }, wander: 120, giant: true, lines: ['هو هو هو! شهر کوچولو!', 'دنبال یه قابلمه بزرگ می‌گردم... بزرگ‌تر از من!'], th: THOUGHTS.giant, cond: () => G.S.flags.giants },
  heaven1: { kind: 'pot', opts: { color: 0xfff8e1, halo: true, wings: true, enamel: true }, name: 'قابلمه آسمانی (نگهبان آسمان ۹۰۰۰)', dim: 'sky', at: [0, 0, 20], voice: { pitch: 520, wave: 'sine', speed: 0.08, vib: 4 }, lines: ['به آسمان نهم هزارم خوش اومدی!', 'اینجا ابرها از پنبه‌ی طلایی‌ان.', 'ما قابلمه‌های آسمانی هزار ساله غذای ستاره‌ها رو می‌پزیم.'], th: ['(یه کم نمک کم داره، این ستاره)'], skyLayer: 9000 },
  heaven2: { kind: 'pot', opts: { color: 0xffe082, halo: true, wings: true, enamel: true, hat: 'crown' }, name: 'شاه‌قابلمه آسمانی', dim: 'sky', at: [14, 0, 10], voice: { pitch: 400, wave: 'sine', speed: 0.09, vib: 4 }, lines: ['تو قابلمه‌ی زمینی هستی که منطق رو کشتی؟ آفرین!', 'این برکت آسمانی مال تو!'], skyLayer: 9000, opts2: [{ t: 'گرفتن برکت آسمانی ✨', fn: c => { if (!G.S.flags.blessing) { G.S.flags.blessing = 1; G.econ.add(G.econ.scaled(500)); c.say('برکت دادم! حالا جادوت دو برابره!'); G.S.world.magicPower = 2; } else c.say('قبلاً برکت گرفتی، پرخوری نکن!'); } }] },
};
for (let i = 0; i < 5; i++) CHARS['ghost' + i] = { kind: 'ghost', name: ['روح شیطون', 'روح خجالتی', 'روح غرغرو', 'روح خوابالو', 'روح آوازه‌خوان'][i], dim: 'horror', at: [Math.cos(i * 1.3) * 40, 0, Math.sin(i * 1.3) * 40 + 10], voice: V.ghost, lines: ['بوووووو! ... ترسیدی؟ نه؟ اوه...', 'من فقط می‌خواستم دوست پیدا کنم!', 'شب بخیر! آهان اینجا همیشه شبه.'], th: ['(کاش یکی منو بغل کنه، ولی من از پارچه‌ام)'], ghost: true };

export class Characters {
  constructor() { this.list = []; this.followers = []; this.checkT = 0; }
  attach() { this.list.forEach(c => disposeTree(c.root)); this.list = []; this.followers.forEach(f => disposeTree(f.root)); this.followers = []; this.sync(true); }
  sync() {
    const dim = G.dim.id;
    for (const id in CHARS) {
      const d = CHARS[id]; const ok = d.dim === dim && (!d.cond || d.cond()) && (!d.skyLayer || (G.dim.layer && Math.abs(G.dim.layer - d.skyLayer) < 1));
      const ex = this.list.find(c => c.id === id);
      if (ok && !ex) this.list.push(this.make(id, d)); else if (!ok && ex) { disposeTree(ex.root); this.list.splice(this.list.indexOf(ex), 1); }
    }
    // followers
    const wantG = Math.min(6, G.S.player.bodyguards || 0), haveG = this.followers.filter(f => f.type === 'guard').length;
    for (let i = haveG; i < wantG; i++) this.followers.push(this.makeFollower('guard', i));
    if (G.S.flags.dog && !this.followers.find(f => f.type === 'dog')) this.followers.push(this.makeFollower('dog'));
    while (this.followers.filter(f => f.type === 'guard').length > wantG) { const f = this.followers.find(f => f.type === 'guard'); disposeTree(f.root); this.followers.splice(this.followers.indexOf(f), 1); }
  }
  make(id, d) {
    const c = { id, d, name: d.name, pos: new THREE.Vector3(...d.at), home: new THREE.Vector3(...d.at), yaw: d.yaw ?? 0, state: d.dance ? 'dance' : 'idle', stateT: rand(2, 6), bubble: null, bubbleT: 0, scale: d.scale || 1, poofT: 0 };
    if (G.dim.layerBase !== undefined && d.skyLayer) { c.pos.y = G.dim.floorY?.(c.pos.x, c.pos.z) ?? c.pos.y; c.home.copy(c.pos); }
    if (d.kind === 'human') { c.J = buildHumanoid({ ...d.opts, type: d.opts.type }); c.root = c.J.root; c.anim = new Animator(c.J); c.anim.danceStyle = 2; }
    else if (d.kind === 'pot') { c.P = buildPot(d.opts); c.root = c.P.root; }
    else if (d.kind === 'item') { c.I = buildItem(d.item); c.root = c.I.root; }
    else if (d.kind === 'ghost') { c.Gh = buildGhost(); c.root = c.Gh.root; }
    else if (d.kind === 'ufo') { c.U = buildUFO(1.6); c.root = c.U.root; }
    else if (d.kind === 'blob') { c.B = buildBlob(d.color); c.root = c.B.root; }
    c.root.scale.setScalar(c.scale); c.root.position.copy(c.pos); c.root.rotation.y = c.yaw;
    if (d.kind !== 'ufo' && d.kind !== 'item' && !d.skyLayer) c.pos.y = Math.max(c.pos.y, G.dim.heightAt(c.pos.x, c.pos.z));
    c.say = (t, dur = 4) => { c.bubble = t; c.bubbleT = dur; Audio.voice(d.voice || V.pot, Math.min(12, t.length / 3)); };
    G.dim.root.add(c.root); return c;
  }
  makeFollower(type, i = 0) {
    let f;
    if (type === 'guard') { const J = buildHumanoid({ skin: [0xe0ac69, 0x8d5524, 0xf1c27d][i % 3], hair: 0x111111, hairStyle: 'bald', suit: true, tie: 0x111111, shirt: 0x111111, pants: 0x111111, glasses: 'sun', earpiece: true, belly: 1.15 }); f = { type, J, root: J.root, anim: new Animator(J), idx: i, name: 'بادیگارد شماره ' + fa(i + 1), lines: ['امنیت برقراره قربان!', 'کسی نزدیک بشه، با عینکم نگاهش می‌کنم!', 'قابلمه‌ی ما رو کسی اذیت نکنه!'] }; }
    else { const D = buildDog({ armor: 0x40c4ff }); f = { type, D, root: D.root, name: 'سگ زره‌پوش جادویی', lines: ['هاپ! هاپ! (ترجمه: زره‌م می‌درخشه!)', 'واق! من با زره جادوییم پرواز هم می‌کنم!'] }; }
    const p = G.player.pos; f.pos = p.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3))); f.yaw = 0; f.root.position.copy(f.pos); G.dim.root.add(f.root); f.say = t => { f.bubble = t; f.bubbleT = 3; Audio.voice(type === 'dog' ? { pitch: 500, wave: 'square', speed: 0.09, lp: 1500 } : V.deep, 5); };
    return f;
  }
  nearest(p, r) { let b = null, bd = r; for (const c of [...this.list, ...this.followers]) { if (c.d?.noTalk || c.poofT > 0) continue; const s = c.scale || 1; const d = c.pos.distanceTo(p) - (s > 5 ? s * 0.8 : 0); if (d < bd) { bd = d; b = c; } } return b; }
  talk(c) {
    const lines = c.d?.lines || c.lines; const t = pick(lines); c.say?.(t);
    const opts = [{ t: '🧠 خواندن ذهن', fn: () => this.mind(c) }];
    for (const o of (c.d?.opts2 || [])) opts.push({ t: o.t, fn: () => o.fn(c) });
    if (c.type === 'guard') opts.push({ t: 'مرخصی دادن به بادیگارد', fn: () => { G.S.player.bodyguards = Math.max(0, (G.S.player.bodyguards || 1) - 1); this.sync(); } });
    if (c.type === 'dog') opts.push({ t: 'نوازش 🐕', fn: () => { c.say('هاپ هاپ! 💙'); G.particles.emit(c.pos.clone().setY(c.pos.y + 1), 15, { colors: [0xff80ab, 0x40c4ff], speed: 2 }); Events.emit('petDog'); } });
    if (c.d?.giant || c.d?.ghost) opts.push({ t: '✨ تبدیل به ذرات جادویی (دوستانه)', fn: () => this.poof(c) });
    G.ui.dialog({ name: c.name, text: t, options: opts });
    Events.emit('talk', c.d?.id2 || c.id || c.type);
  }
  mind(c) { const pool = c.d?.th || (c.type === 'guard' ? ['(کاش منم بتونم پرواز کنم)', '(این عینک خیلی تاریکه، هیچی نمی‌بینم!)'] : c.type === 'dog' ? ['(استخون... استخون طلایی...)', '(قابلمه بهترین دوست منه!)'] : THOUGHTS.citizen); const t = pick(pool); G.ui.dialog({ name: '🧠 ذهن ' + c.name, text: t, mind: true }); G.magic.fx(c.pos.clone().setY(c.pos.y + 2 * (c.scale || 1)), 0xff80ff, 0.6); Events.emit('mindRead', c.d?.id2 || c.id || c.type); Audio.sfx('teleport'); }
  poof(c) {
    const p = c.pos.clone().setY(c.pos.y + (c.scale || 1)); G.particles.cubesBurst(p, 60, { colors: [0xff4081, 0x7c4dff, 0x18ffff, 0xffeb3b], scale: Math.max(1, (c.scale || 1) * 0.3), speed: 8 });
    G.particles.emit(p, 80, { colors: [0xff80ab, 0xb388ff, 0x84ffff], speed: 10 * Math.sqrt(c.scale || 1), size: 1.5 * Math.sqrt(c.scale || 1), life: 2 }); Audio.sfx('poof');
    c.poofT = 20; c.root.visible = false; Events.emit('poof', c.d?.giant ? 'giant' : c.d?.ghost ? 'ghost' : 'char'); G.ui.toast(c.name + ' به دود رنگی تبدیل شد و بعداً دوستانه برمی‌گرده! 🌈');
  }
  bubbleList(list, pp) { for (const c of [...this.list, ...this.followers]) if (c.bubble && c.root.visible) { const d = c.pos.distanceTo(pp); if (d < 60 * Math.max(1, c.scale || 1)) list.push([d * 0.5, c.pos.x, c.pos.y + ((c.d?.kind === 'item' ? 2.2 : c.d?.kind === 'pot' ? 1.8 : 2.4) * (c.scale || 1)), c.pos.z, c.bubble, false]); } }
  update(dt) {
    this.checkT -= dt; if (this.checkT < 0) { this.checkT = 1; this.sync(); }
    const P = G.player, pp = P.pos, t = G.time;
    for (const c of this.list) {
      const d = c.d; c.bubbleT -= dt; if (c.bubbleT <= 0) c.bubble = null; c.stateT -= dt;
      if (c.poofT > 0) { c.poofT -= dt; if (c.poofT <= 0) { c.root.visible = true; c.pos.copy(c.home); G.particles.emit(c.pos.clone().setY(c.pos.y + 1), 40, { colors: [0xffffff, 0xff80ab], speed: 6 }); } continue; }
      const dist = c.pos.distanceTo(pp); const cs = Math.max(1, c.scale); if (dist > Math.min(400 * cs, (G.scene.fog ? G.scene.fog.far : 1e9) + 30 * cs) && !d.giant) { c.root.visible = false; continue; } c.root.visible = true;
      let moving = false;
      if (d.wander && c.state !== 'dance' && dist > 4) {
        if (!c.tgt || c.pos.distanceTo(c.tgt) < 1 * c.scale) c.tgt = c.home.clone().add(new THREE.Vector3(rand(-d.wander, d.wander), 0, rand(-d.wander, d.wander)));
        const a = Math.atan2(c.tgt.x - c.pos.x, c.tgt.z - c.pos.z); c.yaw += angDiff(c.yaw, a) * Math.min(1, dt * 3); const sp = (d.giant ? 0.8 : 1.2) * c.scale * (G.S.sim.npcSpeed ?? 1);
        if (c.stateT > 0) { c.pos.x += Math.sin(c.yaw) * sp * dt; c.pos.z += Math.cos(c.yaw) * sp * dt; moving = true; } else if (c.stateT < -3) c.stateT = rand(3, 8);
        if (d.kind !== 'ufo' && !d.skyLayer && d.dim !== 'zero') c.pos.y = G.dim.heightAt(c.pos.x, c.pos.z);
        if (d.giant && moving && Math.sin(t * 2.4 + 1) > 0.97 && dist < 300) { G.cam.shake(clamp(0.6 - dist / 600, 0, 0.6) / Math.max(1, P.scale)); Audio.sfx('land', 1.5); }
      }
      if (dist < 6 * Math.max(1, c.scale) && !moving && d.kind !== 'item' && d.kind !== 'ufo') c.yaw += angDiff(c.yaw, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z)) * Math.min(1, dt * 4);
      if (d.ghost) { // playful chase
        const a = Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z); if (dist < 22 && !P.invisible) { c.yaw += angDiff(c.yaw, a) * Math.min(1, dt * 3); c.pos.x += Math.sin(c.yaw) * 2.2 * dt; c.pos.z += Math.cos(c.yaw) * 2.2 * dt; }
        c.pos.y = G.dim.heightAt(c.pos.x, c.pos.z) + 0.3 + Math.sin(t * 2 + c.home.x) * 0.4;
        if (dist < 1.6 && !P.car) { const away = pp.clone().sub(c.pos).setY(0).normalize(); P.vel.addScaledVector(away, 14).setY(8); c.say('بوووووو! 👻'); Audio.sfx('boo'); G.cam.shake(0.4); c.pos.addScaledVector(away, -3); }
        c.Gh.body.rotation.z = Math.sin(t * 3 + c.home.z) * 0.15; c.Gh.arms.forEach((a, i) => a.rotation.x = Math.sin(t * 4 + i) * 0.4);
      }
      // ambient chatter near player
      if (dist < 12 && !c.bubble && Math.random() < dt * 0.08 && !d.noTalk) c.say(pick(d.lines), 4);
      // animate
      if (c.anim) { const st = c.state === 'dance' ? 'dance' : moving ? (d.giant ? 'stomp' : 'walk') : c.bubble ? 'talk' : (P.scale > c.scale * 3 && d.giant ? 'surprised' : 'idle'); c.anim.update(dt, st, 1); if (c.state === 'dance' && c.stateT < 0 && !d.dance) c.state = 'idle'; }
      if (c.P) animatePot(c.P, dt, t + c.home.x, moving, 1, c.bubble ? 'cast' : 'idle');
      if (c.I) { blink(c.I.eyes, t + c.home.x); c.I.mouth.scale.y = c.bubble ? 0.5 + Math.abs(Math.sin(t * 14)) : 1; c.root.rotation.z = c.bubble ? Math.sin(t * 10) * 0.03 : 0; }
      if (c.U) { c.pos.y = c.home.y + Math.sin(t) * 1.5; c.root.rotation.y += dt * 0.6; c.U.beam.material.opacity = 0.12 + Math.sin(t * 3) * 0.06; }
      if (c.B) { c.B.body.scale.set(1 + Math.sin(t * 4) * 0.08, 1 - Math.sin(t * 4) * 0.08, 1 + Math.sin(t * 4) * 0.08); blink(c.B.eyes, t); }
      if (d.glitch && Math.random() < 0.04) { c.root.position.x += rand(-0.15, 0.15); c.root.scale.x = c.scale * rand(0.9, 1.15); } else c.root.scale.x = c.scale;
      c.root.position.set(c.pos.x, c.pos.y, c.pos.z); c.root.rotation.y = c.yaw;
    }
    this.updateFollowers(dt);
  }
  updateFollowers(dt) {
    const P = G.player, pp = P.pos, t = G.time;
    for (const f of this.followers) {
      f.bubbleT -= dt; if (f.bubbleT <= 0) f.bubble = null;
      const off = f.type === 'dog' ? new THREE.Vector3(1.6, 0, -1.2) : new THREE.Vector3(((f.idx % 3) - 1) * 2.2, 0, -2.4 - Math.floor(f.idx / 3) * 2);
      const cy = P.yaw; const target = pp.clone().add(new THREE.Vector3(off.x * Math.cos(cy) + off.z * Math.sin(cy), 0, -off.x * Math.sin(cy) + off.z * Math.cos(cy)).multiplyScalar(Math.min(P.scale, 4)));
      const hidden = !!P.car || P.scale > 20; f.root.visible = !hidden; if (hidden) { f.pos.copy(target); continue; }
      const d = f.pos.distanceTo(target); if (d > 60) f.pos.copy(target);
      let moving = false; if (d > 0.8) { const a = Math.atan2(target.x - f.pos.x, target.z - f.pos.z); f.yaw += angDiff(f.yaw, a) * Math.min(1, dt * 8); const sp = Math.min(d * 3, f.type === 'dog' ? 14 : 11); f.pos.x += Math.sin(f.yaw) * sp * dt; f.pos.z += Math.cos(f.yaw) * sp * dt; moving = true; } else f.yaw += angDiff(f.yaw, P.yaw) * Math.min(1, dt * 3);
      const gy = G.dim.heightAt(f.pos.x, f.pos.z); f.pos.y = P.flying ? damp(f.pos.y, pp.y, 4, dt) : Math.max(gy, damp(f.pos.y, pp.y, 8, dt));
      if (f.anim) f.anim.update(dt, P.flying ? 'fly' : moving ? (d > 4 ? 'run' : 'walk') : (P.emote === 'dance' ? 'dance' : 'idle'), 1.2);
      if (f.D) { animateDog(f.D, t, moving); if (Math.random() < dt * 0.05) { f.say('هاپ! 🐕'); Audio.tone?.('square', 500, 0.08, 0.06); } if (Math.random() < 0.05) G.particles.emit(f.pos.clone().setY(f.pos.y + 0.8), 1, { color: 0x40c4ff, speed: 0.4, life: 0.8, size: 0.3 }); }
      f.root.position.copy(f.pos); f.root.rotation.y = f.yaw;
    }
  }
}
