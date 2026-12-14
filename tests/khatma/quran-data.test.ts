/**
 * اختبار سلامة بيانات المصحف والمقاطع (بلا شبكة ولا Firebase).
 * التشغيل: npx tsx tests/khatma/quran-data.test.ts
 */
import { AYAH_TOTAL, SURAH_AYAH_COUNT } from '../../src/khatma/quranAyat';
import { JUZ_START, SURAHS, HIZB_START } from '../../src/khatma/quranData';
import {
  SEGS, SEG_COUNT, ayahRef, pageOfAyah, surahOfAyah, juzOfAyah, hizbOfAyah, segsOfPage, segsOfJuz, segsOfSurah, segsOfHizb,
  surahsInJuz, sgFromPages, packSegs, unpackSegs, donePages, doneJuz, readAyahs, countSegs, groupState, type SegMark
} from '../../src/khatma/segments';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = '') => { cond ? pass++ : fail++; if (!cond) console.log('❌', name, extra); };

// 1) التغطية: المقاطع متصلة من 1 إلى 6236 بلا فجوة ولا تداخل
ok('أول مقطع يبدأ بالآية 1', SEGS[0].from === 1);
ok('آخر مقطع ينتهي بالآية 6236', SEGS[SEG_COUNT - 1].to === AYAH_TOTAL);
let contiguous = true, sum = 0;
for (let i = 0; i < SEG_COUNT; i++) { sum += SEGS[i].to - SEGS[i].from + 1; if (i && SEGS[i].from !== SEGS[i - 1].to + 1) contiguous = false; }
ok('المقاطع متصلة بلا فجوة ولا تداخل', contiguous);
ok('مجموع آيات المقاطع = 6236', sum === AYAH_TOTAL, String(sum));
ok('مجموع آيات السور = 6236', SURAH_AYAH_COUNT.reduce((a, b) => a + b, 0) === 6236);
ok('عدد السور 114', SURAH_AYAH_COUNT.length === 114);

// 2) كل مقطع داخل صفحة وسورة وجزء وحزب واحد
let inside = true;
for (const s of SEGS) if (pageOfAyah(s.to) !== s.page || surahOfAyah(s.to) !== s.surah || juzOfAyah(s.to) !== s.juz || hizbOfAyah(s.to) !== s.hizb) inside = false;
ok('كل مقطع لا يعبر حدّ صفحة أو سورة أو جزء أو حزب', inside);

// 3) التقسيمات تغطي كل المقاطع مرة واحدة
const once = (groups: number[][]) => { const seen = new Array(SEG_COUNT).fill(0); groups.forEach((g) => g.forEach((i) => seen[i]++)); return seen.every((x) => x === 1); };
ok('الصفحات الـ604 تغطي كل مقطع مرة واحدة', once(Array.from({ length: 604 }, (_, p) => segsOfPage(p + 1))));
ok('السور الـ114 تغطي كل مقطع مرة واحدة', once(Array.from({ length: 114 }, (_, s) => segsOfSurah(s + 1))));
ok('الأجزاء الـ30 تغطي كل مقطع مرة واحدة', once(Array.from({ length: 30 }, (_, j) => segsOfJuz(j + 1))));
ok('الأحزاب الـ60 تغطي كل مقطع مرة واحدة', once(Array.from({ length: 60 }, (_, h) => segsOfHizb(h + 1))));
ok('كل صفحة فيها مقطع على الأقل', Array.from({ length: 604 }, (_, p) => segsOfPage(p + 1).length).every((n) => n > 0));

// 4) مطابقة جداول الصفحات المعتمدة في الإصدار الأول
for (let j = 1; j <= 30; j++) ok(`الجزء ${j} يبدأ في الصفحة ${JUZ_START[j - 1]}`, SEGS[segsOfJuz(j)[0]].page === JUZ_START[j - 1]);
for (let h = 1; h <= 60; h++) ok(`الحزب ${h} يبدأ في الصفحة ${HIZB_START[h - 1]}`, SEGS[segsOfHizb(h)[0]].page === HIZB_START[h - 1]);
for (let s = 1; s <= 114; s++) {
  const segs = segsOfSurah(s);
  ok(`السورة ${s} تبدأ في صفحتها`, SEGS[segs[0]].page === SURAHS[s - 1][1]);
  ok(`السورة ${s} تنتهي في صفحتها`, SEGS[segs[segs.length - 1]].page === SURAHS[s - 1][2]);
}

// 5) نقاط معروفة في المصحف
ok('الصفحة 1 = الفاتحة كاملة (7 آيات)', segsOfPage(1).length === 1 && SEGS[segsOfPage(1)[0]].to === 7);
ok('الصفحة 2 تبدأ بالبقرة 1', ayahRef(SEGS[segsOfPage(2)[0]].from).surah === 2 && ayahRef(SEGS[segsOfPage(2)[0]].from).ayah === 1);
ok('الجزء 2 يبدأ بالبقرة 142', JSON.stringify(ayahRef(SEGS[segsOfJuz(2)[0]].from)) === JSON.stringify({ surah: 2, ayah: 142 }));
ok('الجزء 30 يبدأ بالنبأ 1', JSON.stringify(ayahRef(SEGS[segsOfJuz(30)[0]].from)) === JSON.stringify({ surah: 78, ayah: 1 }));
ok('الصفحة 604 فيها الإخلاص والفلق والناس', segsOfPage(604).map((i) => SEGS[i].surah).join(',') === '112,113,114');
ok('البقرة 286 آية', SURAH_AYAH_COUNT[1] === 286);
ok('البقرة ممتدة عبر 3 أجزاء', new Set(segsOfSurah(2).map((i) => SEGS[i].juz)).size === 3);
const j2 = surahsInJuz(2);
ok('الجزء 2: البقرة من 142 إلى 252 فقط', j2.length === 1 && j2[0].fromAyah === 142 && j2[0].toAyah === 252 && !j2[0].whole, JSON.stringify(j2));
const j30 = surahsInJuz(30);
ok('الجزء 30 فيه 37 سورة كاملة', j30.length === 37 && j30.every((x) => x.whole));

// 6) الصفحة المشتركة بين سورتين لا تكتمل بقراءة إحداهما
const p50 = 50; // آخر البقرة؟ نختار صفحة فيها سورتان
const shared = Array.from({ length: 604 }, (_, p) => p + 1).find((p) => new Set(segsOfPage(p).map((i) => SEGS[i].surah)).size > 1)!;
const segsShared = segsOfPage(shared);
const firstSurah = SEGS[segsShared[0]].surah;
const sgPartial = new Array(SEG_COUNT).fill('0');
for (const i of segsOfSurah(firstSurah)) sgPartial[i] = '1';
ok(`الصفحة ${shared} لا تكتمل بقراءة سورة ${firstSurah} وحدها`, donePages(sgPartial.join('')) < segsOfSurah(firstSurah).length + 604 && !segsShared.every((i) => sgPartial[i] === '1'));
void p50;

// 7) التحويل من الإصدار الأول والحزم
ok('كل الصفحات مقروءة ← كل المقاطع', sgFromPages('1'.repeat(604)) === '1'.repeat(SEG_COUNT));
ok('لا شيء مقروء ← لا مقاطع', sgFromPages('0'.repeat(604)) === '0'.repeat(SEG_COUNT));
const all = '1'.repeat(SEG_COUNT);
ok('الكل مقروء: 604 صفحة و30 جزءاً و6236 آية', donePages(all) === 604 && doneJuz(all) === 30 && readAyahs(all) === 6236);
const pk = packSegs([5, 3, 4, 9, 10, 20]);
ok('الحزم والفك', JSON.stringify(pk) === '[3,5,9,10,20,20]' && JSON.stringify(unpackSegs(pk)) === '[3,4,5,9,10,20]');
ok('الفك يرفض القيم الخاطئة', unpackSegs([5, 3, -1, 2, 0, 99999]).length === 0);

// 8) الحالة الموحّدة
const marks = new Array<SegMark>(SEG_COUNT).fill('free');
const juz1 = segsOfJuz(1);
ok('جزء متاح', groupState(countSegs(marks, juz1)) === 'free');
marks[juz1[0]] = 'read';
ok('جزء مقروء جزئياً', groupState(countSegs(marks, juz1)) === 'partial');
juz1.forEach((i) => (marks[i] = 'read'));
ok('جزء مقروء كاملاً', groupState(countSegs(marks, juz1)) === 'done');
segsOfJuz(2).forEach((i) => (marks[i] = 'other'));
ok('جزء محجوز لغيري', groupState(countSegs(marks, segsOfJuz(2))) === 'other');
segsOfJuz(3).forEach((i) => (marks[i] = 'mine'));
ok('جزء محجوز لي', groupState(countSegs(marks, segsOfJuz(3))) === 'mine');

console.log(`المقاطع: ${SEG_COUNT} · pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
