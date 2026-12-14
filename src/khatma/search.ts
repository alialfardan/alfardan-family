/**
 * بحث عربي متسامح للختمات: يتجاهل التشكيل والتطويل، ويوحّد الألف والهمزة والياء والتاء المربوطة،
 * ويضغط المسافات. يطابق الاسم الكامل أو جزءاً منه (الأب، الجد، اللقب). لا يغيّر الأسماء المحفوظة.
 */
export function normalizeArabic(s: string): string {
  return String(s || '')
    .replace(/[ً-ٰٟۖ-ۭ]/g, '') // التشكيل وعلامات المصحف
    .replace(/ـ/g, '') // التطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** كل كلمات البحث موجودة في الاسم (بأي ترتيب)؛ «بن» و«بنت» لا تُشترط */
export function matchesName(name: string, q: string): boolean {
  const n = normalizeArabic(name);
  const words = normalizeArabic(q).split(' ').filter((w) => w && w !== 'بن' && w !== 'بنت' && w !== 'ابن');
  if (!words.length) return true;
  return words.every((w) => n.includes(w));
}
