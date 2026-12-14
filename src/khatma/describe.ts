/** أوصاف عربية واضحة للاختيارات والحجوزات (بلا مصطلحات تقنية) */
import { SURAHS } from './quranData';
import { SEGS, ayahRef, describeAyahRange, pagesOfSegs, segsOfHizb, segsOfJuz, segsOfPage, segsOfSurah } from './segments';

/** «صفحة واحدة»، «صفحتان»، «3 صفحات»، «11 صفحة» */
export function pagesWord(n: number): string {
  if (n === 1) return 'صفحة واحدة';
  if (n === 2) return 'صفحتان';
  if (n >= 3 && n <= 10) return `${n} صفحات`;
  return `${n} صفحة`;
}

/** «الصفحة 5» أو «الصفحات من 22 إلى 24» (بالكلمات حتى لا تنقلب الأرقام في الاتجاه العربي) */
export function spanLabel(a: number, b: number): string {
  return a === b ? `الصفحة ${a}` : `الصفحات من ${a} إلى ${b}`;
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** وصف مجموعة مقاطع: «الجزء 3»، «سورة يس»، «سورة البقرة من الآية 142 إلى 252»، «الصفحات من 10 إلى 12» */
export function describeSegs(segsIn: number[]): string {
  const segs = Array.from(new Set(segsIn)).sort((a, b) => a - b);
  if (!segs.length) return '';
  const j = SEGS[segs[0]].juz;
  if (same(segs, segsOfJuz(j))) return `الجزء ${j}`;
  const s = SEGS[segs[0]].surah;
  if (same(segs, segsOfSurah(s))) return `سورة ${SURAHS[s - 1][0]}`;
  const h = SEGS[segs[0]].hizb;
  if (same(segs, segsOfHizb(h))) return `الحزب ${h}`;
  const contiguous = segs.every((x, i) => i === 0 || x === segs[i - 1] + 1);
  const pages = pagesOfSegs(segs);
  const wholePages = segs.length === pages.reduce((n, p) => n + segsOfPage(p).length, 0);
  if (wholePages) {
    const run = pages.every((p, i) => i === 0 || p === pages[i - 1] + 1);
    return run ? spanLabel(pages[0], pages[pages.length - 1]) : `${pagesWord(pages.length)}: ${pages.join('، ')}`;
  }
  if (contiguous) return describeAyahRange(SEGS[segs[0]].from, SEGS[segs[segs.length - 1]].to, SURAHS);
  return `${pagesWord(pages.length)} (أجزاء من صفحات)`;
}

/** إن كان المطلوب في صفحة جزءاً منها فقط: ماذا يقرأ فيها؟ (null إن كانت الصفحة كلها) */
export function pageHint(page: number, segs: number[]): string | null {
  const onPage = segsOfPage(page);
  const mine = onPage.filter((i) => segs.includes(i));
  if (!mine.length || mine.length === onPage.length) return null;
  const a = ayahRef(SEGS[mine[0]].from);
  const b = ayahRef(SEGS[mine[mine.length - 1]].to);
  const name = (x: number) => SURAHS[x - 1][0];
  if (a.surah === b.surah) return `في هذه الصفحة اقرأ: سورة ${name(a.surah)} من الآية ${a.ayah} إلى ${b.ayah}`;
  return `في هذه الصفحة اقرأ: من ${name(a.surah)} ${a.ayah} إلى ${name(b.surah)} ${b.ayah}`;
}

export function timeLeft(ms: number): string {
  const h = Math.max(0, Math.floor(ms / 3600000));
  if (h >= 1) return `${h} ساعة`;
  const m = Math.max(1, Math.floor(ms / 60000));
  return `${m} دقيقة`;
}
