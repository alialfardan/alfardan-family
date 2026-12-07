# شجرة عائلة الفردان — قواعد العمل

> المستودع **عام**: لا تكتب هنا ولا في أي ملف أسراراً (كود العائلة، معرّفات المشرفين، مفاتيح، كلمات سر).

## اللغة
- تحدّث مع المستخدم **بالعربية دائماً**.

## قواعد البيانات (إلزامية)
- ملفات البيانات JSON مقدّسة: `src/data/initialTreeData.json`، `src/data/initialTreeData.backup.json`، `public/fardan_family_tree_backup.json`، `public/avatars-manifest.json`، `backups/`. لا تُعدَّل، ولا يُحذف أو يُنقل أو يُدمج أي شخص، إلا بطلب صريح من المستخدم.
- لا يُغيَّر «عبدالله بن عبدالكريم بن حسين الفردان» ولا يُدمج. وعبدالله (o13) = عبدالله بن فردان (oF) بن أيوب شخص حقيقي لا يُحذف ولا يُدمج.
- كاشف القرابة (`src/data/kinshipEngine.ts`) يقرأ الشجرة فقط ولا يكتب أي بيانات.
- لا تغيّر كود العائلة الموجود في الكود.

## Firebase
- لا ترقية للخطة ولا تفعيل للدفع إلا بقرار صريح من المستخدم ومع تنبيه ميزانية.
- الحصة المجانية يومياً: 50 ألف قراءة، 20 ألف كتابة.
- منذ 7 ديسمبر 2026 الشجرة **مستند لكل شخص** في `tree_people` + `family_tree/meta` (`TREE_STORAGE_MODE = 'people'` في `src/firebase/treeStorageMode.ts`). الزوار يحمّلون `public/tree-snapshot.json` (يُبنى يومياً) ثم يقرؤون من تغيّر بعده فقط (حقل `sv` بوقت الخادم). المستند القديم `family_tree/state` مجمّد للرجوع، لا يُحذف قبل 6 يناير 2027.
- لا تُزل حدود الكتابة في `src/firebase/realtimeTreeService.ts` و `gravePhotoStore.ts`.
- لا تطلب من المستخدم لصق مفاتيح أو كلمات سر في المحادثة. الأسرار تُوضع في إعدادات GitHub/Cloudflare مباشرة.

## المستودع والنشر
- `main` يُنشر تلقائياً إلى alfardanfamily.com عبر `.github/workflows/deploy.yml`. اعمل على فرع جانبي، ولا تدمج إلى `main` إلا بموافقة المستخدم.
- لا تجعل المستودع خاصاً (يتوقف GitHub Pages على الخطة المجانية).
- نسخة احتياطية يومية من Firestore: `.github/workflows/backup-firestore.yml` ← `backups/firestore/family_tree_state.json` (قراءة واحدة يومياً، بلا أسرار).
- `server.ts` خاص بنسخة AI Studio القديمة فقط؛ الموقع الرسمي لا يملك خادماً (`isStaticProductionHost()` في `src/utils/apiClient.ts`).
- لا تطلب من المستخدم مسح بيانات الموقع في المتصفح (قد تكون فيها تعديلات معلّقة).

## قبل كل دفع
1. `npx tsc --noEmit`
2. `npx vite build --base=/`
3. فحص بـ Playwright على عرض 360 بكسل: لا أخطاء، ولا تمرير أفقي.
   - **امنع اتصال المعاينة بـ Firebase** (مثلاً `context.route(/firestore\.googleapis\.com|identitytoolkit|securetoken/, r => r.abort())`): كل تحميل للموقع يقرأ مئات المستندات، وعشرات المعاينات استهلكت آلاف القراءات من الحصة اليومية في 7 ديسمبر 2026.
- التثبيت: `npm install --legacy-peer-deps` (ملف القفل غير متزامن؛ لا تُرفع تغييرات `package-lock.json` دون سبب).

## التصميم
- الجوال أولاً: كل زر 44 بكسل على الأقل، لا تمرير أفقي على 360 بكسل، اتجاه RTL، ويعمل داخل التطبيق المثبّت (PWA).
- الألوان: أخضر زمردي داكن (emerald-800/900) + ذهبي (amber-300 إلى amber-600)، ولا ألوان جديدة.
- الرؤوس: `from-emerald-900 via-emerald-800 to-slate-900` + نقاط خفيفة + `rounded-3xl`.
- الخطوط: Alexandria للعناوين، Readex Pro للنص، Amiri للآيات والأدعية.
- البطاقات: بيضاء، `rounded-3xl`، إطار slate-200، ظل ناعم.
- الوضع الليلي: `src/dark-theme.css` مولَّد من `scripts/gen-dark-theme.mjs`. بعد إضافة فئات ألوان فاتحة جديدة شغّل `node scripts/gen-dark-theme.mjs`، والعناصر الملوّنة بـ `style` تُعالج يدوياً في `src/index.css`. افحص كل صفحة جديدة بالوضعين.
- التواريخ: الهجري (أم القرى) بجانب الميلادي عبر `src/utils/hijri.ts`.
