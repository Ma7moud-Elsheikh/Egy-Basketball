# أمان داشبورد الإدارة (بوابة الديمو)

الداشبورد (`/admin`) وAPI الإدارة (`/api/admin/*`) محميين ببوابة دخول
بكلمة مرور واحدة مشتركة. دي **بوابة ديمو** مناسبة لمرحلة العرض،
ومش نظام حسابات كامل — الحماية الكاملة (حسابات وصلاحيات لكل مستخدم)
تيجي بعد قبول العميل مع **Auth.js + Postgres**، وساعتها البوابة دي
تتشال وتتبدل.

## إعداد متغيرات البيئة (لازم قبل النشر)

متغيرين، والاتنين إجباريين:

| المتغير | معناه | الحد الأدنى |
| --- | --- | --- |
| `ADMIN_PASSWORD` | كلمة مرور دخول الداشبورد (واحدة مشتركة) | 8 حروف — استخدم كلمة طويلة وفريدة |
| `ADMIN_SESSION_SECRET` | سر توقيع كوكي الجلسة (HMAC) | 16 حرف — الأفضل قيمة عشوائية طويلة |

توليد سر قوي: `openssl rand -base64 32`

### على Vercel (قبل أي نشر فيه الداشبورد)

1. افتح المشروع على Vercel ← **Settings** ← **Environment Variables**.
2. ضيف `ADMIN_PASSWORD` و`ADMIN_SESSION_SECRET` بقيم حقيقية قوية،
   وفعّلهم على **Production** (وPreview لو عايز الداشبورد يشتغل هناك).
3. اعمل **Redeploy** بعد الإضافة — المتغيرات الجديدة مش بتتطبق على
   نشر قديم شغال.
4. متكتبش القيم الحقيقية في الكود أو الريبو أو الشات أبدًا،
   ومتستخدمش بادئة `NEXT_PUBLIC_` (دي بتكشف القيمة للمتصفح).

### محليًا

انسخ `.env.example` إلى `.env.local` وحط القيم هناك (الملف متجاهل
من Git)، وبعدين شغّل `npm run dev` من جديد.

## سلوك القفل (Fail closed)

- لو أي متغير ناقص أو قصير عن الحد الأدنى: الداشبورد وseed API
  **مقفولين** في التطوير والإنتاج على حد سواء — مفيش استثناء تطوير.
  صفحات `/admin` بتحوّل لصفحة الدخول اللي بتعرض رسالة عربية واضحة
  بأسماء المتغيرات الناقصة، و`/api/admin/*` بترد `503`.
- الدخول من `/admin/login`؛ كلمة المرور بتتقارن بزمن ثابت
  (hash + `timingSafeEqual`)، والجلسة كوكي `httpOnly` +
  `SameSite=Lax` + `Secure` في الإنتاج، موقعة HMAC وبتنتهي بعد
  12 ساعة. الكوكي على `Path=/` لأن API الإدارة تحت `/api/admin/*`
  والمتصفح مش هيبعت كوكي `Path=/admin` لهناك.
- الحماية مزدوجة: `src/proxy.ts` (اتفاقية Next 16 بدل middleware)
  بيحمي `/admin/*` ما عدا صفحة الدخول و`/api/admin/*` كلها ما عدا
  الدخول/الخروج، وكل route handler (زي seed) بيتحقق من الجلسة
  بنفسه كمان. التحويل بعد الدخول (`next`) مقيد بمسارات الداشبورد
  بس، فمفيش open redirect.
- حد المحاولات: 5 محاولات غلط من نفس الـIP خلال 15 دقيقة وبعدها
  رفض `429` لحد ما النافذة تخلص، والدخول الصح بيصفّر العداد.

## حدود لازم تبقى معروفة

- **كلمة مرور واحدة مشتركة**: مفيش حسابات ولا صلاحيات ولا سجل
  مين عمل إيه. أي حد معاه الكلمة يدخل. تغيير الكلمة أو السر من
  متغيرات البيئة + Redeploy؛ تغيير `ADMIN_SESSION_SECRET` بيلغي
  كل الجلسات الحالية فورًا.
- **الجلسة stateless**: تسجيل الخروج بيمسح الكوكي من المتصفح، لكن
  توكن جلسة اتنسخ قبل الخروج يفضل صالح لحد انتهائه (12 ساعة) لأنه
  مفيش قائمة إلغاء على الخادم. إلغاء فوري لكل الجلسات = تغيير
  `ADMIN_SESSION_SECRET` وإعادة النشر.
- **حد المحاولات بالذاكرة**: على serverless (Vercel) كل instance
  ليها عدّادها والـcold start بيصفّره، فهو بيبطّأ التخمين العشوائي
  بس مش ضمان صلب. الحل الحقيقي عند وجود كتابة فعلية: مخزن مشترك
  (زي Upstash Redis) أو قواعد Firewall على المنصة.
- **CSP حذرة**: سياسة ثابتة في `next.config.ts` مقيدة بـ`'self'`
  (ما عدا بلاطات خرائط OpenStreetMap)، لكن `script-src`/`style-src`
  فيهم `'unsafe-inline'` لأن Next بيحقن سكربتات وستايلات inline
  للـhydration؛ CSP صارمة بـnonce هتفرض rendering ديناميكي على كل
  صفحة وتتعارض مع الـstatic shell بتاع cacheComponents. باقي
  الهيدرز: `nosniff`، `Referrer-Policy`، منع الـframing
  (`X-Frame-Options: DENY` + `frame-ancestors 'none'`)،
  `Permissions-Policy` محافظة، وHSTS في الإنتاج بس.
- صفحات الأدمن والدخول `noindex` (metadata + `X-Robots-Tag`)،
  و`robots.txt` بيمنع `/admin`، وردود الأدمن `Cache-Control: no-store`.
- التعديلات لسه محلية على جهاز المتصفح (وضع العرض) ومش بتتنشر
  على الموقع العام؛ البوابة بتحمي الوصول للداشبورد والبيانات،
  مش بتحولها لنظام إدارة حقيقي.

## بعد قبول العميل

الخطوة الجاية المخططة: حسابات حقيقية وصلاحيات بـ**Auth.js +
Postgres**، مع نقل التعديلات لقاعدة بيانات، وساعتها تتشال بوابة
كلمة المرور الواحدة دي.

## Remember this device + image uploads (2026-12-25)

- Login checkbox «حفظ تسجيل هذا الجهاز»: signed httpOnly cookie with a
  sliding 3-day inactivity window; every dashboard visit re-issues it
  (proxy), so daily use never expires and 3 days away asks again.
  Password is never stored. Without the checkbox: 12-hour session.
- Dashboard image upload (news/clubs/teams/competitions, zone/service
  banners): validated type/size, downscaled in-browser, stored as a
  data URL on this device (demo storage). It shows in the dashboard and
  on this device's public pages; global publishing needs the planned
  backend + object storage. No women/girls images — uploader's duty,
  warned in the UI.
