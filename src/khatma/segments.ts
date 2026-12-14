/**
 * وحدة الختمة الدقيقة: «المقطع».
 *
 * المقطع = أصغر نطاق آيات متصل لا يقطعه حدّ صفحة ولا سورة ولا جزء ولا حزب.
 * فكل مقطع يقع كاملاً داخل صفحة واحدة وسورة واحدة وجزء واحد وحزب واحد، ومجموع المقاطع = المصحف كله
 * (680 مقطعاً، 6236 آية) بلا فجوة ولا تداخل. لذلك:
 *  - الصفحة تكتمل فقط إذا قُرئت كل مقاطعها (قراءة سورة تشاركها صفحة لا تكمل الصفحة).
 *  - السورة تكتمل فقط إذا قُرئت كل مقاطعها في كل الأجزاء.
 *  - اختيار الجزء أو السورة أو الصفحات يحوَّل إلى مقاطع، فلا يُحسب شيء مرتين مهما اختلف طريق اختياره.
 */
import { AYAH_TOTAL, HIZB_FIRST_AYAH, JUZ_FIRST_AYAH, PAGE_FIRST_AYAH, SURAH_AYAH_COUNT, SURAH_FIRST_AYAH } from './quranAyat';

export interface Seg {
  i: number; // رقم المقطع (من 0)
  from: number; // أول آية تسلسلية
  to: number; // آخر آية تسلسلية
  page: number; // 1..604
  surah: number; // 1..114
  juz: number; // 1..30
  hizb: number; // 1..60
}

/** آخر عنصر قيمته <= x في مصفوفة تصاعدية، ورقمه من 1 */
function locate(starts: number[], x: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

export const pageOfAyah = (a: number) => locate(PAGE_FIRST_AYAH, a);
export const surahOfAyah = (a: number) => locate(SURAH_FIRST_AYAH, a);
export const juzOfAyah = (a: number) => locate(JUZ_FIRST_AYAH, a);
export const hizbOfAyah = (a: number) => locate(HIZB_FIRST_AYAH, a);

/** رقم الآية داخل سورتها */
export function ayahRef(a: number): { surah: number; ayah: number } {
  const s = surahOfAyah(a);
  return { surah: s, ayah: a - SURAH_FIRST_AYAH[s - 1] + 1 };
}

const STARTS = Array.from(new Set([...PAGE_FIRST_AYAH, ...SURAH_FIRST_AYAH, ...JUZ_FIRST_AYAH, ...HIZB_FIRST_AYAH])).sort((x, y) => x - y);

export const SEGS: Seg[] = STARTS.map((from, i) => ({
  i,
  from,
  to: (STARTS[i + 1] ?? AYAH_TOTAL + 1) - 1,
  page: pageOfAyah(from),
  surah: surahOfAyah(from),
  juz: juzOfAyah(from),
  hizb: hizbOfAyah(from)
}));
export const SEG_COUNT = SEGS.length;
export const segAyahs = (i: number) => SEGS[i].to - SEGS[i].from + 1;

function indexBy(key: 'page' | 'surah' | 'juz' | 'hizb', n: number): number[][] {
  const out: number[][] = Array.from({ length: n }, () => []);
  for (const s of SEGS) out[s[key] - 1].push(s.i);
  return out;
}
const BY_PAGE = indexBy('page', 604);
const BY_SURAH = indexBy('surah', 114);
const BY_JUZ = indexBy('juz', 30);
const BY_HIZB = indexBy('hizb', 60);

export const segsOfPage = (p: number) => BY_PAGE[p - 1];
export const segsOfSurah = (s: number) => BY_SURAH[s - 1];
export const segsOfJuz = (j: number) => BY_JUZ[j - 1];
export const segsOfHizb = (h: number) => BY_HIZB[h - 1];
export const surahAyahCount = (s: number) => SURAH_AYAH_COUNT[s - 1];

/** صفحات مجموعة مقاطع (تصاعدياً بلا تكرار) */
export function pagesOfSegs(segs: number[]): number[] {
  return Array.from(new Set(segs.map((i) => SEGS[i].page))).sort((a, b) => a - b);
}

/** السور داخل جزء، مع نطاق آياتها في هذا الجزء */
export function surahsInJuz(j: number): Array<{ surah: number; segs: number[]; fromAyah: number; toAyah: number; whole: boolean }> {
  const map = new Map<number, number[]>();
  for (const i of segsOfJuz(j)) {
    const s = SEGS[i].surah;
    if (!map.has(s)) map.set(s, []);
    map.get(s)!.push(i);
  }
  return Array.from(map.entries()).map(([surah, segs]) => {
    const fromAyah = ayahRef(SEGS[segs[0]].from).ayah;
    const toAyah = ayahRef(SEGS[segs[segs.length - 1]].to).ayah;
    return { surah, segs, fromAyah, toAyah, whole: fromAyah === 1 && toAyah === surahAyahCount(surah) };
  });
}

// ===== الحالات =====
export type SegMark = 'free' | 'read' | 'mine' | 'other';
export type GroupState = 'free' | 'partial' | 'done' | 'mine' | 'other';

export interface GroupCount {
  total: number;
  read: number;
  free: number;
  mine: number;
  other: number;
}

export function countSegs(marks: SegMark[], segs: number[]): GroupCount {
  const c: GroupCount = { total: segs.length, read: 0, free: 0, mine: 0, other: 0 };
  for (const i of segs) c[marks[i]]++;
  return c;
}

/**
 * حالة موحّدة لجزء أو سورة أو صفحة أو أي مجموعة مقاطع.
 * done: قُرئ كله. free: متاح كله. mine/other: محجوز كله (لي / لغيري). partial: بعضه مقروء أو محجوز.
 * الإتاحة للاختيار تُعرف من c.free > 0 (المتاح فقط يُحجز).
 */
export function groupState(c: GroupCount): GroupState {
  if (c.total > 0 && c.read === c.total) return 'done';
  if (c.free === c.total) return 'free';
  if (c.free === 0 && c.read === 0) return c.mine >= c.other ? 'mine' : 'other';
  return 'partial';
}

/** آيات مقروءة من نص الملخص (لنسبة الإنجاز الدقيقة) */
export function readAyahs(sg: string): number {
  let n = 0;
  for (let i = 0; i < SEG_COUNT; i++) if (sg[i] === '1') n += segAyahs(i);
  return n;
}

/** عدد الصفحات المكتملة (كل مقاطعها مقروءة) */
export function donePages(sg: string): number {
  let n = 0;
  for (let p = 1; p <= 604; p++) if (segsOfPage(p).every((i) => sg[i] === '1')) n++;
  return n;
}

/** عدد الأجزاء المكتملة */
export function doneJuz(sg: string): number {
  let n = 0;
  for (let j = 1; j <= 30; j++) if (segsOfJuz(j).every((i) => sg[i] === '1')) n++;
  return n;
}

/** ملخص الإصدار الأول (صفحات '0'/'1') إلى مقاطع: الصفحة المقروءة كاملةً تعني كل مقاطعها */
export function sgFromPages(rd: string): string {
  const out = new Array(SEG_COUNT).fill('0');
  for (let p = 1; p <= 604; p++) if (rd[p - 1] === '1') for (const i of segsOfPage(p)) out[i] = '1';
  return out.join('');
}

/** نطاقات متصلة من قائمة مقاطع (لحفظ الحجز مختصراً: [من، إلى، من، إلى...]) */
export function packSegs(segs: number[]): number[] {
  const s = Array.from(new Set(segs)).sort((a, b) => a - b);
  const out: number[] = [];
  for (let k = 0; k < s.length; k++) {
    if (k === 0 || s[k] !== s[k - 1] + 1) out.push(s[k], s[k]);
    else out[out.length - 1] = s[k];
  }
  return out;
}

export function unpackSegs(r: number[] | undefined | null): number[] {
  const out: number[] = [];
  const a = Array.isArray(r) ? r : [];
  for (let k = 0; k + 1 < a.length; k += 2) {
    const x = Number(a[k]);
    const y = Number(a[k + 1]);
    if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= x && y < SEG_COUNT) for (let i = x; i <= y; i++) out.push(i);
  }
  return out;
}

/** وصف عربي لنطاق آيات: «البقرة من الآية 142 إلى 252» */
export function describeAyahRange(fromAyah: number, toAyah: number, names: ReadonlyArray<readonly [string, number, number]>): string {
  const a = ayahRef(fromAyah);
  const b = ayahRef(toAyah);
  const name = (s: number) => names[s - 1][0];
  if (a.surah === b.surah) {
    if (a.ayah === 1 && b.ayah === surahAyahCount(a.surah)) return `سورة ${name(a.surah)} كاملة`;
    return a.ayah === b.ayah ? `سورة ${name(a.surah)} الآية ${a.ayah}` : `سورة ${name(a.surah)} من الآية ${a.ayah} إلى ${b.ayah}`;
  }
  return `من ${name(a.surah)} ${a.ayah} إلى ${name(b.surah)} ${b.ayah}`;
}
