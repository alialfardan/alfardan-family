# Al Fardan Heritage Design System V1.0 — نظام الهوية الرسمي

> **الحالة:** معتمد من مالك الموقع (14 ديسمبر 2026). هذا الملف ملزم لكل من يطوّر الموقع: البشر، وClaude، وChatGPT/Codex، وأي وكيل آلي.
> **المرجع البصري:** الصفحة الرئيسية في commit `0f3bfce` (الفرع الاحتياطي `ai/heritage-v3-reference-backup`)، والصور الست في `design-system/reference/`.

---

## 1. القواعد الدائمة (لا تُكسر دون موافقة صريحة مكتوبة من المالك)

1. **أي صفحة جديدة ترث الهوية تلقائياً:** تُلفّ حاويتها في `App.tsx` بالفئة `PAGE_CLASS` (`hds-skin hds-page`)، وأي نافذة منبثقة تبدأ حاويتها الخارجية بـ `OVERLAY_CLASS` (`hds-overlay`) أو تُبنى بـ `HeritageModal`.
2. **أي ميزة جديدة تستعمل المكوّنات المركزية** من `src/design-system` (الترويسة، الأزرار، البطاقات، الحقول، الجداول، التنبيهات، النوافذ).
3. **يُمنع إنشاء تصميم مستقل لأي صفحة:** لا ترويسات مخصصة، ولا تدرّجات جديدة، ولا نقوش أو زخارف مرسومة بالكود.
4. **يُمنع استخدام ألوان أو أزرار أو خطوط خارج النظام** دون موافقة المالك. الألوان كلها في `src/design-system/tokens.css`.
5. **يُمنع تعديل الشعار أو الأصول الفنية المعتمدة** أو إعادة توليدها أو استبدالها (`public/heritage/`، `design-system/`). يتحقق من ذلك `node scripts/check-design-assets.mjs`.
6. **يجب دعم الوضعين النهاري والليلي وكل المقاسات** (360 و390 و768 و1440 و1920 على الأقل)، مع RTL وPWA، وبلا تمرير أفقي.
7. **يجب إجراء الاختبارات الآلية والمراجعة البصرية قبل اعتماد أي تطوير** (القسم 6).
8. **لا يجوز تغيير الهوية الرسمية دون موافقة صريحة من مالك الموقع.**
9. **الصفحة الرئيسية محمية:** `src/heritage-v3.css` ومكوّنات الرئيسية لا تُعدَّل، وأي تغيير يجب أن يجتاز `tools/preview/home-diff.mjs` (مطابقة بكسلاً ببكسل) أو يحصل على موافقة المالك.

---

## 2. البنية

| الملف | الدور |
|---|---|
| `src/design-system/tokens.css` | **المصدر الوحيد** للألوان والخطوط والزوايا والظلال والأصول (`--hds-*`)، مبني على قيم حزمة المالك (`--heritage-*`). |
| `src/design-system/components.css` | فئات المكوّنات `hds-*` في طبقة `@layer components` (فئات Tailwind للمسافات تبقى قادرة على ضبط المكان). |
| `src/design-system/skin.css` | **طبقة الوراثة التلقائية**: داخل `.hds-skin`/`.hds-overlay` تُعاد تعريف ألوان Tailwind (`--color-*`) نهاراً، ومتغيرات `--dk-*` ليلاً، فترث الصفحات القديمة والجديدة الهوية دون تعديل كل عنصر. |
| `scripts/gen-dark-theme.mjs` → `src/dark-theme.css` | الوضع الليلي المولّد؛ كل لون فيه `var(--dk-…, القيمة الأصلية)` فيبقى ما خارج النطاق (الرئيسية) مطابقاً حرفياً. |
| `src/design-system/components/*.tsx` + `index.ts` | مكوّنات React المشتركة؛ الاستيراد دائماً من `'../design-system'`. |
| `src/heritage-v3.css` | تنسيقات الرئيسية المعتمدة (محمية). |
| `public/heritage/` | الشعار وزخارف الأغصان المعتمدة (محمية، مطابقة لـ `design-system/original-assets/approved-logo/`). |
| `design-system/` | الأرشيف المرجعي: الصور الست، حزمة المالك kit-v2، ملف الشعار الأصلي، والبصمات. |

---

## 3. الرموز (Tokens)

### الألوان — النهاري / الليلي
| الرمز | النهاري | الليلي | الاستعمال |
|---|---|---|---|
| `--hds-canvas` | `#FAF7F0` | `#0D1F16` | خلفية الصفحات |
| `--hds-surface` | `#FFFFFF` | `#142E21` | البطاقات والحقول |
| `--hds-surface-warm` | `#F6F1E6` | `#11281D` | رؤوس الجداول، التبويب غير النشط |
| `--hds-emerald` | `#144532` | `#164E38` | العناوين والأزرار الأساسية |
| `--hds-emerald-from → to` | `#17503A → #113B2A` | `#1A5940 → #113D2B` | تدرّج الأزرار واللافتات |
| `--hds-gold` | `#C5A059` | `#D4AF37` | الإطارات والزخارف |
| `--hds-gold-border` | `#E6D5B8` | `rgba(212,175,55,.28)` | حدود البطاقات |
| `--hds-gold-soft` / `-text` | `#FBF3DE` / `#8B691E` | `rgba(212,175,55,.16)` / `#F3D98B` | الشارات الذهبية |
| `--hds-text` / `-secondary` / `-muted` | `#1E293B` / `#475569` / `#64748B` | `#F1E9D2` / `#CBD5C9` / `#94A89B` | النصوص |
| `--hds-icon-on-emerald` | `#E6CC8C` | `#E8CE86` | الأيقونات فوق الزمردي |
| `--hds-danger*` | أحمر | أحمر فاتح | الحذف والأخطاء فقط |

ألوان المعنى في البيانات (ألوان الفروع في الشجرة، الأزرق/الوردي في إحصاء الرجال والنساء) تبقى كما هي لأنها تحمل معلومة.

### الخطوط
- العناوين: **Alexandria** (`--hds-font-display`).
- النص: **Readex Pro** (`--hds-font-body`).
- الآيات والأدعية: **Amiri** (`--hds-font-quran`).

### الزوايا والظلال والأحجام
- الزوايا: `--hds-radius-sm` 12px، `md` 16px، `lg` 18px، `xl` 24px (البطاقات والترويسات)، `pill`.
- الظلال: `--hds-shadow-card`، `-card-hover`، `-btn`، `-gold`، `-modal`، و`--hds-ring-focus` (حلقة التركيز الذهبية).
- أدنى حجم لأي زر: `--hds-touch` = 44px.

---

## 4. المكوّنات

| المكوّن | متى يُستعمل |
|---|---|
| `HeritageLogo` | الشعار الرسمي فقط (لا صورة أخرى للشعار). |
| `PageHeader` (`tone="ivory"`) | ترويسة كل صفحة بوابة أو قائمة: عنوان، فاصل ذهبي، وصف، أيقونة وأزرار اختيارية. |
| `PageHeader` / `HeritageBanner` (`emerald`) | الصفحات الرسمية والأرشيفية والأدعية (الوثائق، الصور الأرشيفية، الأعلام، الراحلين، خريطة المقابر). |
| `OrnamentDivider` | الفاصل الذهبي (خطّان ومعيّن). |
| `IconTile` | أيقونة القسم بإطار ذهبي مزدوج وزوايا مقطوعة (sm 44، md 56، lg 68). |
| `NavCard` | بطاقات البوابات (سجل العائلة، أعلام العائلة). |
| `HeritageCard` (`warm`, `framed`) | أي بطاقة؛ `framed` يضيف زخرفة الزوايا الذهبية لصناديق التنبيه المهمة. |
| `HeritageButton` | `primary` (الأساسي)، `gold` (المميّز/الإضافة)، `secondary`، `ghost`، `danger` (الحذف فقط)، `heritage` (إطار أزرار الرئيسية). الأحجام `sm`/`md`/`lg`، و`block`. |
| `BackButton` | زر الرجوع أعلى الصفحات الفرعية (موحّد). |
| `HeritageInput` / `HeritageTextarea` / `HeritageSelect` / `HeritageField` | الحقول والنماذج. |
| `HeritageSearch` | البحث (كبسولة بدائرة ذهبية مثل بحث الرئيسية). |
| `HeritageBadge` | `gold`، `emerald`، `onEmerald`. |
| `StatCard` | الأرقام الإحصائية. |
| `HeritageTable` | الجداول (تمرير أفقي داخلي على الهاتف). |
| `HeritageTabs` | التبويبات. |
| `HeritageAlert` | `info`، `gold`، `danger`. |
| `HeritageModal` | النوافذ المنبثقة الجديدة (تلتصق بأسفل الهاتف، Escape للإغلاق). |
| `MushafIcon` (`src/khatma/ui/MushafIcon.tsx`) | الأيقونة الرسمية لكل ما يخص الختمات القرآنية: مصحف مفتوح ذهبي (SVG بألوان الرموز). لا رموز تعبيرية بدلها. |
| `StatusBadge` / `TILE_TONE` (`src/khatma/ui/StatusBadge.tsx`) | حالات القراءة الموحّدة: متاح، جزئي، قُرئ، محجوز لغيرك، محجوز لك — لون + علامة + نص. |

مثال صفحة جديدة:
```tsx
import { PageHeader, HeritageCard, HeritageButton } from '../design-system';

export const NewSectionView = () => (
  <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8">
    <PageHeader title="عنوان القسم" subtitle="وصف قصير" actions={<HeritageButton variant="gold">إضافة</HeritageButton>} />
    <HeritageCard className="p-5">…</HeritageCard>
  </div>
);
// وفي App.tsx: <div className={`${PAGE_CLASS} w-full h-full overflow-y-auto`}>…</div>
```

---

## 5. استعمال الزخارف
- **الأغصان الذهبية** (`public/heritage/bg-botanical-*`): في زاويتي أعلى كل صفحة داخلية (`hds-page`، 150/230/300px حسب العرض) وفي زاويتي اللافتات الزمردية بشفافية 0.42. لا تُستعمل داخل الجداول أو النماذج أو فوق النصوص.
- **الإطار الذهبي المزدوج**: للترويسات واللافتات، وللأزرار التراثية ومربعات الأيقونات.
- **زخرفة الزوايا** (`framed`): لصندوق تنبيه واحد مهم في الصفحة على الأكثر.
- **الشعار**: في الرأس والرئيسية والشهادات فقط؛ لا يوضع خلف المحتوى ولا يُكبَّر فوق 528px.
- القاعدة: زخرفة واحدة بارزة في كل شاشة؛ سهولة القراءة والاستعمال تتقدّم على الزينة.

---

## 6. الاختبار قبل أي اعتماد
1. `npx tsc --noEmit` و `npx vite build --base=/`.
2. `npm run check:design` = `node scripts/check-design-assets.mjs` (الأصول المعتمدة سليمة) + `node scripts/check-design-identity.mjs` (حارس الهوية):
   - ملفات الهوية المقفلة (`src/heritage-v3.css` تنسيقات الرئيسية، `src/design-system/tokens.css` الألوان، بصمات الأرشيف وسكربته) مطابقة لبصماتها في `design-system/LOCKED-SOURCES`.
   - كل `fixed inset-0` يحمل `hds-overlay`/`OVERLAY_CLASS`.
   - لا خطوط خارج Alexandria وReadex Pro وAmiri (والخط النسخي القائم لأسماء الشجرة).
   - لا ألوان hex جديدة خارج `tokens.css`: خط الأساس `design-system/hex-baseline.json` يمكن أن ينقص ولا يزيد.
   - يُشغَّلان آلياً مجاناً في GitHub Actions (`.github/workflows/design-guard.yml`) عند كل دفع وطلب دمج، مع فحص الأنواع والبناء (الفحصان `identity` و`build`). بلا أسرار ولا Firebase ولا نشر.
   - `--approve-owner-change` يعيد تسجيل البصمات وخط الأساس، **ولا يُستعمل إلا بعد موافقة صريحة من المالك**.
3. `bash tools/preview/run.sh 4300` ثم `node tools/preview/pages.mjs http://127.0.0.1:4300/ /tmp/pages` — كل الصفحات على 360/390/768/1440/1920 بالوضعين؛ التقرير `report.json` يجب أن يكون بلا تمرير أفقي ولا عناصر خارج الشاشة ولا أخطاء.
4. واجهة المالك: `ADMIN_UI=1 bash tools/preview/run.sh 4302` ثم `PAGES=admin-home,moderation,backup,add-member,admin-auth node tools/preview/pages.mjs http://127.0.0.1:4302/ /tmp/admin` (بلا Firebase).
5. الرئيسية: `node tools/preview/home-diff.mjs <المرجع> <الفرع> /tmp/home` — يجب أن تكون 10/10 متطابقة ما لم يوافق المالك على تغييرها.
6. مراجعة بصرية للصور من المالك قبل الدمج. لا دمج إلى `main` ولا نشر دون موافقته.

---

## 7. سجل الإصدارات
| الإصدار | التاريخ | الوصف |
|---|---|---|
| V1.0 | 14 ديسمبر 2026 | اعتماد الرئيسية (0f3bfce) مرجعاً، إنشاء النظام المركزي، وتعميمه على كل الصفحات. الفرع `ai/heritage-design-system-v1`. |
| V1.0 + الختمة V2 | 15 ديسمبر 2026 | أيقونة المصحف الذهبية الرسمية وحالات القراءة الموحّدة؛ تصميم صفحة الختمة المعتمد مرجع ثابت (`docs/QURAN-KHATMA.md`). |
| V1.0 (تحقق نهائي) | 14 ديسمبر 2026 | ترويسة الوثائق (عمودان من 1024، هوامش 20 على الهاتف، أداة الرفع للمالك والمشرف فقط، توسيط الشارات، «المزيد»)، وحارس الهوية الآلي. |
