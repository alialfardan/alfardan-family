---
name: react-bits
description: إضافة وتخصيص مكونات React Bits المتحركة والتفاعلية في مشاريع React و Next.js مع دعم اللغة العربية (RTL).
---

# تعليمات استخدام مكتبة React Bits

عندما يطلب المستخدم إضافة حركات (Animations)، خلفيات تفاعلية، بطاقات، أو تأثيرات نصوص من مكتبة **React Bits**:

## 1. طريقة التثبيت والدمج
- استخدم أداة تثبيت `shadcn` لإضافة أي مكون مطلوب مباشرة إلى المشروع بالصيغة التالية (مع استبدال `ComponentName` باسم المكون الفعلي):
  `npx shadcn@latest add @react-bits/ComponentName-TS-TW`
- إذا كان المشروع يستخدم JavaScript العادي بدلاً من TypeScript، استخدم اللاحقة `-JS-TW`.
- تأكد من تثبيت أي مكتبات تابعة يطلبها المكون تلقائياً (مثل `motion` أو `gsap` أو `ogl` أو `lucide-react`).

## 2. قواعد مهمة لدعم اللغة العربية (RTL)
- **حركات النصوص (Text Animations):** عند تطبيق مكونات مثل `BlurText` أو `SplitText` أو `ShinyText` على نصوص عربية، يجب ضبط خاصية التقسيم على **الكلمات (`animateBy="words"`)** وليس الأحرف (`chars`) حتى لا تتقطع الحروف العربية المتصلة.
- **الاتجاهات:** حافظ على اتجاه العناصر من اليمين إلى اليسار (`dir="rtl"`) في القوائم والأشرطة المتحركة.

## 3. أشهر المكونات المقترحة حسب الحاجة
- **للخلفيات التفاعلية:** `Aurora`, `Particles`, `Squares`, `GridDistortion`, `Waves`.
- **لحركات النصوص والعناوين:** `BlurText`, `SplitText`, `GradientText`, `ShinyText`, `DecryptedText`.
- **للبطاقات والعناصر التفاعلية:** `SpotlightCard`, `TiltedCard`, `BounceCards`, `Dock`, `MagicBento`.
