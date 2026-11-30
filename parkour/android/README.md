# اپ اندروید «پارکور اوج»

این پوشه یک پروژهٔ اندروید سادهٔ جاوا است: یک Activity با یک WebView تمام‌صفحه که فایل
`parkour/dist/index.html` را از داخل APK اجرا می‌کند. صفحه از طریق `WebViewAssetLoader` در آدرس
`https://appassets.androidplatform.net/assets/index.html` باز می‌شود، پس origin واقعی https دارد:
`localStorage` ماندگار است و `fetch()` به `https://api.anthropic.com` با CORS عادی کار می‌کند.

- شناسهٔ بسته: `com.oujparkour.game` — نسخه: `1.0.0` (versionCode 1)
- اندروید ۷ (API 24) به بالا، target/compile SDK 35، فقط افقی (`sensorLandscape`)، تمام‌صفحهٔ immersive
- مجوزها: `INTERNET`، `VIBRATE` و `WRITE_EXTERNAL_STORAGE` (فقط اندروید ۷ تا ۹، برای ذخیرهٔ عکس؛
  اندروید ۱۰ به بالا بدون مجوز از MediaStore استفاده می‌کند)
- اسپلش: navy با آیکون بازی تا وقتی صفحهٔ بازی کامل بار شود (حداکثر ۱۰ ثانیه)

## ساخت دوباره

اول بازی را بسازید، بعد APK و AAB را:

```bash
cd parkour && npm ci && npm run build && cd ..
PARKOUR_REQUIRE_DIST=1 bash parkour/android/build-apk.sh
```

خروجی‌ها (هر دو با **همان کلید** امضا می‌شوند):

| فایل | کاربرد |
|---|---|
| `parkour/release/OujParkour.apk` | نصب مستقیم، کافه‌بازار |
| `parkour/release/OujParkour.aab` | گوگل‌پلی (Android App Bundle) |

اسکریپت تکرارپذیر است و در یک کانتینر لینوکس تازه این کارها را می‌کند:

1. اگر Android SDK نباشد، cmdline-tools را از dl.google.com در `$HOME/android-sdk` نصب می‌کند
   (اگر `ANDROID_HOME` یا `ANDROID_SDK_ROOT` تنظیم شده باشد از همان استفاده می‌کند)، مجوزها را
   می‌پذیرد و `platforms;android-35`، `build-tools;35.0.0` و `platform-tools` را نصب می‌کند.
2. `parkour/dist/index.html` را در `app/src/main/assets/` کپی می‌کند. اگر وجود نداشته باشد با یک
   هشدار بزرگ قرمز، صفحهٔ آزمایشی `test-placeholder.html` (مثلث چرخان WebGL + شمارندهٔ localStorage)
   را بسته‌بندی می‌کند.
3. بار اول یک کلید امضا در `parkour/android/keystore/` می‌سازد (در git نیست).
4. در یک اجرای Gradle هم `assembleRelease` و هم `bundleRelease` را می‌سازد (AAB فقط چند ثانیه بیشتر
   طول می‌کشد). امضای APK (v1 و v2) با `apksigner` بررسی می‌شود، امضای AAB با `jarsigner`، و اگر
   گواهی AAB با APK یکی نباشد ساخت شکست می‌خورد. در پایان اثر انگشت SHA-256 گواهی چاپ می‌شود.

R8 فقط کد بلااستفاده را حذف می‌کند (بیشتر kotlin-stdlib که `core-splashscreen` می‌آورد)؛ نام کلاس‌ها
مبهم نمی‌شود تا گزارش خطا خوانا بماند (`app/proguard-rules.pro`).

متغیرهای اختیاری:

| متغیر | کار |
|---|---|
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` | مسیر SDK |
| `PARKOUR_REQUIRE_DIST=1` | اگر `dist/index.html` نبود، شکست بخورد (در CI روشن است) |
| `PARKOUR_USE_PLACEHOLDER=1` | حتی اگر بازی ساخته شده باشد، صفحهٔ آزمایشی را بسته‌بندی کند |
| `PARKOUR_BUILD_AAB=0` | AAB را نسازد (پیش‌فرض `1`) |
| `BUNDLETOOL` | مسیر `bundletool-all.jar`؛ اگر باشد `bundletool validate` هم روی AAB اجرا می‌شود |
| `PARKOUR_VERSION_CODE` / `PARKOUR_VERSION_NAME` | تغییر versionCode / versionName برای نسخه‌های بعدی |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | امضا با کلید خودتان (CI) |
| `GRADLE` | دستور Gradle دلخواه (پیش‌فرض: Gradle محلی 8.13+ و در غیر این صورت `./gradlew`) |

## آیکون، اسپلش و تصاویر فروشگاه

همه با `art/make_art.py` از روی هندسهٔ خود اسکریپت کشیده می‌شوند (بدون عکس منبع): آسمان navy،
قلهٔ نارنجی→سرخابی، دوندهٔ کوچکی که از روی قله می‌پرد و خورشید فیروزه‌ای. لایه‌ها با ۳ برابر
supersampling روی بوم ۱۰۸dp در ۱۵۳۶ پیکسل (یعنی ۱۰۲۴ پیکسل برای ۷۲dp قابل دیدن آیکون) رسم و با
Lanczos کوچک می‌شوند. برای ساختن دوباره (Pillow با libraqm برای شکل‌دهی درست متن فارسی، numpy و
فونت Vazirmatn از `parkour/node_modules`):

```bash
python3 parkour/android/art/make_art.py
```

| خروجی | توضیح |
|---|---|
| `app/src/main/res/mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png`، `ic_launcher_round.png` | آیکون اندروید ۷ (۴۸ تا ۱۹۲ پیکسل) |
| `…/ic_launcher_background.png`، `ic_launcher_foreground.png` | لایه‌های آیکون تطبیقی اندروید ۸+ (۱۰۸ تا ۴۳۲ پیکسل)؛ دونده، قله و خورشید داخل دایرهٔ امن ۶۶dp |
| `…/ic_launcher_monochrome.png` | آیکون themed اندروید ۱۳+ |
| `mipmap-anydpi-v26/ic_launcher*.xml` | تعریف آیکون تطبیقی از روی همین سه لایه |
| `app/src/main/res/drawable-xxxhdpi/splash_icon.webp` | آیکون اسپلش (جعبهٔ ۲۸۸dp، تصویر داخل دایرهٔ ۱۹۲dp) |
| `store/icon-512.png` | آیکون فروشگاه ۵۱۲×۵۱۲ (مربع کامل؛ فروشگاه خودش گوشه‌ها را گرد می‌کند) |
| `store/feature-1024x500.png` | تصویر معرفی (feature graphic) با عنوان «پارکور اوج» در فونت Vazirmatn |

اسپلش با `androidx.core:core-splashscreen`: اندروید ۱۲+ اسپلش سیستمی (پس‌زمینهٔ `@color/ouj_navy` و
`splash_icon`)، اندروید ۷ تا ۱۱ همان ظاهر را با `drawable/splash_window.xml` (layer-list در
`windowBackground`) می‌گیرد. `MainActivity` اسپلش را تا `onPageFinished` صفحهٔ اول نگه می‌دارد (اگر
صفحه خطا بدهد یا ۱۰ ثانیه بگذرد رها می‌شود). پنجره، ریشه و WebView همه همان navy هستند، پس فلش
سفید یا سیاه دیده نمی‌شود.

## کلید امضا — مهم

### چرا این‌قدر مهم است؟

اندروید فقط وقتی یک به‌روزرسانی را روی نسخهٔ نصب‌شده می‌نشاند که **دقیقاً با همان کلید** امضا شده
باشد. اگر `keystore/release.jks` یا رمزش گم شود:

- هیچ نسخهٔ بعدی روی گوشی کسانی که بازی را نصب کرده‌اند نصب نمی‌شود؛ باید اپ قبلی را حذف کنند و
  با حذف اپ، **پیشرفت بازی‌شان (localStorage) پاک می‌شود**؛
- در کافه‌بازار نمی‌توانید برای همان بسته (`com.oujparkour.game`) نسخهٔ جدید بفرستید و عملاً باید با
  شناسهٔ تازه از صفر شروع کنید.

اگر کسی کلید را بدزدد، می‌تواند نسخهٔ جعلی‌ای بسازد که روی اپ واقعی به‌روزرسانی شود. پس کلید هم
باید **گم نشود** و هم **لو نرود**.

### از چه چیزهایی پشتیبان بگیرید

هر دو فایل با هم، چون یکی بدون دیگری به کار نمی‌آید:

- `parkour/android/keystore/release.jks` — خود کلید (PKCS12، الیاس `oujparkour`، RSA 2048، معتبر تا ۲۰۵۴)
- `parkour/android/keystore/keystore.properties` — رمز فایل و رمز کلید (به‌صورت متن ساده)

### چطور پشتیبان بگیرید

1. **مدیر رمز عبور** (Bitwarden، 1Password، KeePassXC و…): یک مدخل «پارکور اوج — کلید امضای اندروید»
   بسازید، دو فایل را پیوست کنید و `storePassword` و `keyPassword` را در فیلدهای رمز آن بنویسید.
2. **نسخهٔ آفلاین روی USB**: هر دو فایل را روی یک فلش (ترجیحاً رمزگذاری‌شده، مثلاً با VeraCrypt یا
   `gpg -c`) بریزید و آن را جای امنی جدا از لپ‌تاپ نگه دارید. بهتر است دو نسخه در دو مکان باشد.
3. بعد از کپی، سالم بودن نسخه‌ها را با مقایسهٔ هش بررسی کنید:
   ```bash
   sha256sum parkour/android/keystore/release.jks   # باید با هش نسخهٔ پشتیبان یکی باشد
   ```
4. یک بار بازگردانی را امتحان کنید: فایل‌ها را در `keystore/` یک کلون تازه بگذارید، اسکریپت را اجرا
   کنید و ببینید اثر انگشت چاپ‌شده با اثر انگشت پایین همین صفحه یکی است.

هرگز:

- این فایل‌ها را commit نکنید (`keystore/` و `*.jks` در `.gitignore` هستند؛ قبل از هر commit
  `git status` را نگاه کنید)؛
- آن‌ها را بی‌رمزگذاری در ایمیل، پیام‌رسان، چت یا فضای ابری عمومی نفرستید؛
- اسکریپت را بدون این فایل‌ها اجرا نکنید و خروجی‌اش را منتشر نکنید: اسکریپت در نبود کلید، کلید
  **تازه‌ای** می‌سازد که با نسخهٔ منتشرشده جور نیست.

### کلید در GitHub Actions

برای این‌که CI هم با همین کلید امضا کند، در تنظیمات مخزن (Settings → Secrets and variables → Actions)
این secretها را بسازید:

| secret | مقدار |
|---|---|
| `PARKOUR_KEYSTORE_BASE64` | خروجی `base64 -w0 parkour/android/keystore/release.jks` (یک خط بدون شکستگی) |
| `PARKOUR_KEYSTORE_PASSWORD` | مقدار `storePassword` در `keystore.properties` |
| `PARKOUR_KEY_ALIAS` | `oujparkour` (اختیاری؛ پیش‌فرض همین است) |
| `PARKOUR_KEY_PASSWORD` | مقدار `keyPassword` (اختیاری؛ پیش‌فرض همان رمز فایل) |

با GitHub CLI، بدون این‌که رمزها روی صفحه یا در تاریخچهٔ shell بمانند:

```bash
cd parkour/android/keystore
base64 -w0 release.jks | gh secret set PARKOUR_KEYSTORE_BASE64
sed -n 's/^storePassword=//p' keystore.properties | tr -d '\n' | gh secret set PARKOUR_KEYSTORE_PASSWORD
sed -n 's/^keyPassword=//p'   keystore.properties | tr -d '\n' | gh secret set PARKOUR_KEY_PASSWORD
gh secret set PARKOUR_KEY_ALIAS --body oujparkour
```

بدون این secretها هر اجرای CI یک کلید یک‌بارمصرف می‌سازد؛ خروجی چنین اجرایی فقط برای آزمایش است و
نباید منتشر شود. در خلاصهٔ لاگ CI، خط `Signing certificate SHA-256` باید با اثر انگشت زیر یکی باشد.

### اثر انگشت گواهی فعلی

```
Owner:   CN=OUJ Parkour, O=OUJ Parkour
SHA-256: 0A:00:E3:26:2C:F1:1E:B7:D0:4A:F7:0F:1E:66:ED:65:13:FF:EF:F9:98:04:BA:B7:AD:EA:98:E6:E8:61:FE:95
SHA-1:   BA:3F:5F:87:E1:31:AB:71:9E:F6:9B:62:6D:28:95:EA:DE:9D:D1:75
معتبر:   2026-11-28 تا 2054-04-15
```

بررسی دوباره:

```bash
keytool -list -v -keystore parkour/android/keystore/release.jks -alias oujparkour   # رمز را می‌پرسد
~/android-sdk/build-tools/35.0.0/apksigner verify --print-certs parkour/release/OujParkour.apk
keytool -printcert -jarfile parkour/release/OujParkour.aab
```

## چک‌لیست انتشار: کافه‌بازار و گوگل‌پلی

### پیش از هر نسخه

- [ ] `versionCode` را یکی بالا ببرید (هر دو فروشگاه نسخهٔ تکراری را رد می‌کنند) و `versionName` را عوض کنید:
  `PARKOUR_VERSION_CODE=2 PARKOUR_VERSION_NAME=1.0.1 PARKOUR_REQUIRE_DIST=1 bash parkour/android/build-apk.sh`
- [ ] اثر انگشت چاپ‌شده در پایان ساخت با «اثر انگشت گواهی فعلی» بالا یکی باشد.
- [ ] روی دست‌کم یک گوشی اندروید ۷–۱۱ و یک گوشی ۱۲+ امتحان کنید: اسپلش، Back، ذخیرهٔ عکس، اشتراک‌گذاری،
  ادامهٔ پیشرفت بعد از نصب نسخهٔ جدید روی نسخهٔ قبلی (`adb install -r`).

### فایل‌ها و تصاویر (پوشهٔ `store/`)

- [ ] آیکون: `store/icon-512.png` (۵۱۲×۵۱۲، PNG، بدون شفافیت)
- [ ] تصویر معرفی گوگل‌پلی: `store/feature-1024x500.png` (۱۰۲۴×۵۰۰). اگر کافه‌بازار ابعاد دیگری خواست،
  اندازه را در `feature_graphic()` در `art/make_art.py` عوض کنید و دوباره بسازید.
- [ ] اسکرین‌شات: ساخته نمی‌شوند؛ از خود بازی روی گوشی بگیرید (افقی، دست‌کم ۲ تا ۸ عدد):
  `~/android-sdk/platform-tools/adb exec-out screencap -p > store/screenshot-1.png`
- [ ] متن کوتاه پیشنهادی: «پارکور سه‌بعدی با ۱۰۰۰ مرحله، سه حالت، رقبای زنده و چت»

### کافه‌بازار

- [ ] فایل `parkour/release/OujParkour.apk` را بارگذاری کنید (همین APK برای نصب مستقیم هم هست).
- [ ] حداقل target SDK مورد نیاز بازار را در پنل توسعه‌دهندگان بررسی کنید (این نسخه: target 35، min 24).
- [ ] ردهٔ سنی، دسته‌بندی «بازی ← اکشن/ماجرایی»، رایگان و بدون پرداخت درون‌برنامه‌ای.

### گوگل‌پلی

- [ ] فایل `parkour/release/OujParkour.aab` را بارگذاری کنید (Play فقط AAB می‌پذیرد).
- [ ] **امضای اپ در Play (Play App Signing):** در اولین بارگذاری گزینهٔ استفاده از کلید موجود
  (Use existing app signing key / Export and upload a key from Java keystore) را انتخاب کنید و
  `release.jks` را با ابزار PEPK که خود Play Console دستور دقیقش را نشان می‌دهد بفرستید. اگر Google
  کلید تازه‌ای بسازد، نسخه‌ای که از Play نصب شده با APK کافه‌بازار/نصب مستقیم امضای متفاوت دارد و کاربر
  نمی‌تواند بین این دو منبع به‌روزرسانی کند.
- [ ] **Target SDK:** گوگل‌پلی هر سال تا ۳۱ اوت حداقل API هدف را یک نسخه بالا می‌برد؛ از ۳۱ اوت ۲۰۲۶
  برنامه‌های جدید و به‌روزرسانی‌ها باید API 36 (اندروید ۱۶) را هدف بگیرند، ولی این پروژه هنوز 35 است.
  پیش از بارگذاری، صفحهٔ «Target API level requirements» را چک کنید و در صورت نیاز `compileSdk` و
  `targetSdk` را در `app/build.gradle` و `COMPILE_SDK` را در `build-apk.sh` به 36 ببرید (اسکریپت
  `platforms;android-36` را خودش نصب می‌کند). اپ برای رفتارهای تازهٔ اندروید ۱۶ آماده است: تمام‌صفحه و
  edge-to-edge است، Back از `OnBackInvokedCallback` می‌آید و `android:appCategory="game"` آن را از نادیده
  گرفتن قفل جهت افقی روی تبلت‌ها معاف می‌کند. بعد از تغییر روی یک دستگاه اندروید ۱۶ امتحان کنید.
- [ ] نشانی سیاست حریم خصوصی (Play برای همهٔ اپ‌ها می‌خواهد) و فرم Data safety؛ متن زیر را مبنا بگیرید.
- [ ] پرسش‌نامهٔ ردهٔ سنی (IARC)، «Contains ads: No»، گروه سنی مخاطب.

### یادداشت حریم خصوصی (برای هر دو فروشگاه)

> «پارکور اوج» حساب کاربری، تبلیغ، ابزار آمار یا سرور اختصاصی ندارد و هیچ دادهٔ شخصی‌ای برای
> سازنده فرستاده نمی‌شود. پیشرفت بازی و تنظیمات فقط در حافظهٔ محلی خود اپ روی همان دستگاه ذخیره
> می‌شود. **کلید API Anthropic** (اختیاری، برای «چت هوشمند») فقط روی دستگاه بازیکن می‌ماند، در پشتیبان
> ابری اندروید گنجانده نمی‌شود و در فایل خروجیِ ذخیرهٔ بازی هم نیست. فقط وقتی بازیکن کلید خودش را وارد
> کند، متن پیام‌های چت برای ساختن جواب رقبا مستقیم و با HTTPS به `api.anthropic.com` فرستاده می‌شود
> (طبق سیاست حریم خصوصی Anthropic). اپ فقط برای ذخیرهٔ عکس در گالری (اندروید ۷ تا ۹) اجازهٔ حافظه
> می‌خواهد.

در فرم Data safety گوگل‌پلی این یعنی: سازنده دادهٔ کاربر را جمع یا به اشتراک نمی‌گذارد؛ پیام‌های چت فقط
به درخواست خود کاربر و با کلید خودش مستقیم به Anthropic می‌رود (در حال انتقال رمزگذاری‌شده). پیش از
ارسال، پاسخ‌ها را با تعریف‌های فعلی Play مقایسه کنید.

پشتیبان‌گیری اندروید: `xml/backup_rules.xml` و `xml/data_extraction_rules.xml` پوشهٔ داده‌های WebView
(`app_webview/`، جایی که localStorage و کلید هستند) را از پشتیبان ابری حذف می‌کنند. انتقال مستقیم
گوشی‌به‌گوشی در اندروید ۱۲+ همه چیز را منتقل می‌کند؛ برای جابه‌جایی پیشرفت روی نسخه‌های قدیمی‌تر از
«خروجی/ورودی ذخیره» خود بازی استفاده کنید.

## نصب روی گوشی

با کابل USB و «USB debugging» روشن:

```bash
~/android-sdk/platform-tools/adb install -r parkour/release/OujParkour.apk
```

یا فایل APK را به گوشی بفرستید، بازش کنید و «نصب از منابع ناشناس» را برای همان برنامه اجازه دهید.

برای دیدن لاگ‌های کنسول جاوااسکریپت:

```bash
~/android-sdk/platform-tools/adb logcat -s OujParkour
```

## قرارداد بین بازی و اپ

متدهای `window.AndroidBridge` همگام (synchronous) هستند: جاوااسکریپت تا برگشتن جواب صبر می‌کند.

| متد | برمی‌گرداند | کار |
|---|---|---|
| `isAndroid()` | `true` | تشخیص اجرا داخل اپ |
| `vibrate(ms)` | — | لرزش ۱ تا ۵۰۰۰ میلی‌ثانیه |
| `vibratePattern(csv)` | `boolean` | الگوی لرزش اندروید: «مکث,لرزش,مکث,لرزش…» به میلی‌ثانیه، مثلاً `"0,30,40,60"`؛ برای لرزش می‌شود شدت ۱ تا ۲۵۵ داد: `"0,30:255,40,60:90"` (اگر موتور گوشی پشتیبانی کند). حداکثر ۶۴ عدد و ۱۵ ثانیه؛ `false` یعنی الگوی خالی/نامعتبر یا گوشی بدون لرزش |
| `saveImage(dataUrl, fileName)` | `boolean` | ذخیرهٔ `data:image/png;base64,…` یا `data:image/jpeg;base64,…` در `Pictures/ParkourOuj` با پیام «عکس ذخیره شد» / «ذخیره نشد». در اندروید ۷ تا ۹ بار اول اجازه می‌خواهد و تا جواب کاربر صبر می‌کند. پسوند از نوع واقعی تصویر می‌آید و نام خالی می‌شود `ParkourOuj-<زمان>` |
| `shareText(text)` | `boolean` | باز کردن پنجرهٔ اشتراک‌گذاری اندروید؛ `false` برای متن خالی |
| `copyText(text)` | `boolean` | کپی در کلیپ‌بورد؛ `true` در صورت موفقیت |
| `getVersion()` | `string` | versionName، مثلاً `"1.0.0"` |
| `readCrashLog()` | `string` | خطاهای ثبت‌شدهٔ سمت اندروید (استثناهای جاوا و از کار افتادن رندرر WebView)، قدیمی‌ترین اول؛ `""` اگر خالی است. حدود ۳۲ کیلوبایت آخر نگه داشته می‌شود |
| `clearCrashLog()` | `boolean` | پاک کردن گزارش؛ `true` اگر بعدش خالی است |
| `exitApp()` | — | بستن اپ |

```js
const A = window.AndroidBridge;
if (A && A.isAndroid()) {
  A.vibratePattern('0,30,40,60');
  const ok = A.saveImage(canvas.toDataURL('image/png'), 'parkour-ouj');   // WebGL: preserveDrawingBuffer یا گرفتن عکس درست بعد از render
  A.shareText('رکورد من در پارکور اوج: مرحلهٔ ۴۲!');
  if (A.copyText(code)) showToast('کپی شد');
  versionLabel.textContent = A.getVersion();
  crashBox.textContent = A.readCrashLog() || 'خطایی ثبت نشده';   // صفحهٔ «گزارش خطا»
}

// دکمهٔ Back: اگر بازی آن را مصرف کرد (بستن منو، توقف بازی...) باید همزمان true برگرداند.
// هر چیز دیگری (یا خطا، یا جواب ندادن در ۲ ثانیه) اپ را به پس‌زمینه می‌فرستد.
window.__onAndroidBack = () => { if (menuOpen) { closeMenu(); return true; } return false; };

// وقتی اپ به پس‌زمینه می‌رود / برمی‌گردد
window.addEventListener('androidpause',  () => { pauseGame(); audioCtx.suspend(); });
window.addEventListener('androidresume', () => { audioCtx.resume(); });
```

هر گزارش خطا این شکل را دارد (خطاهای جاوااسکریپت را خود بازی ثبت می‌کند):

```
=== 2026-11-30 21:04:05 +0330 · WebView renderer crash
App 1.0.0 (1) · Android 14 (API 34) · samsung SM-A515F
rendererPriorityAtExit=2
WebView: com.google.android.webview 131.0.6778.135
URL: https://appassets.androidplatform.net/assets/index.html
```

## ساختار

```
parkour/android/
├── build-apk.sh              اسکریپت ساخت (APK + AAB)
├── test-placeholder.html     صفحهٔ آزمایشی
├── art/make_art.py           سازندهٔ آیکون‌ها، اسپلش و تصاویر فروشگاه
├── store/                    icon-512.png، feature-1024x500.png
├── app/build.gradle          تنظیمات اپ (AGP 8.13، Java 17، R8 فقط برای حذف کد بلااستفاده)
├── app/proguard-rules.pro
├── app/src/main/AndroidManifest.xml
├── app/src/main/java/com/oujparkour/game/MainActivity.java   WebView، اسپلش، تمام‌صفحه، Back، چرخهٔ عمر
├── app/src/main/java/com/oujparkour/game/AndroidBridge.java  window.AndroidBridge
├── app/src/main/java/com/oujparkour/game/CrashLog.java       فایل گزارش خطا (files/crash-log.txt)
├── app/src/main/java/com/oujparkour/game/ParkourApp.java     نصب ثبت‌کنندهٔ خطا هنگام شروع
├── app/src/main/res/          آیکون‌های PNG، اسپلش، تم navy، رشته‌ها، قواعد پشتیبان‌گیری
├── keystore/                 کلید امضا (در git نیست — بالا را بخوانید)
└── gradlew, gradle/wrapper/   Gradle 8.14.3
```
