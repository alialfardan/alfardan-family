/**
 * ملف الإعدادات المركزي لقسم «الفردان 3D» (Feature Flags).
 * اجعل القيمة false لإيقاف الميزة: لا تُبنى في المشهد، ويختفي زرّها من الواجهة.
 * كل القيم true = التصميم المعتمد كاملاً. ميزة جديدة = سطر هنا + وحدة في مجلدها + سطر في scenes/familyGarden.ts
 */
export const FEATURES = {
  // القسم كله (بطاقته في «سجل العائلة» وصفحته)
  section: true,
  homeButton: true, // زر «الفردان 3D» في الصفحة الرئيسية

  // الرحلات (رحلة «أجدادي» أساسية ولا تُوقف)
  descendantsJourney: true, // ذريتي
  kinshipJourney: true, // صلة القرابة بين شخصين
  openingShot: true, // المقدمة السينمائية قبل رحلة الأجداد
  fullscreen: true, // العرض بملء الشاشة

  // الصور: تحميل صورة من تصل إليه الرحلة أو يختاره الزائر (بإذن المالك 24 ديسمبر 2026). القوائم لا تُحمّل صوراً
  loadPortraits: true,

  // زهور العائلة: وردة ثلاثية الأبعاد لكل امرأة، في وضع «أنا من العائلة» فقط. مستقلة عن زهور البركة (flowers).
  // عند الإيقاف تعود النساء أوراقاً بأسمائهن في وضع العائلة، وبلا صور دائماً
  familyRoses: true,

  // الإضاءة
  dayCycle: true, // اختيار النهار والغروب والليل
  shadows: true,

  // المؤثرات
  sunRays: true, // أشعة الشمس وتوهج العدسة
  fallingLeaves: true,
  dust: true, // ذرات الضوء العائمة

  // البيئة الطبيعية
  grass: true,
  plants: true, // الصخور والنباتات
  crest: true, // شعار العائلة الرسمي على قاعدته
  pond: true, // البركة والانعكاس والتموجات
  flowers: true,
  haze: true, // ضباب النهار الخفيف
  birds: true,
  butterflies: true,
  fireflies: true, // يراعات الغروب والليل

  // الأداء
  adaptiveQuality: true // خفض دقة العرض تدريجياً على الأجهزة الضعيفة
};

export type Features = typeof FEATURES;
export type FeatureName = keyof Features;
