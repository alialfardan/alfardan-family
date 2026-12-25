/**
 * التاريخ الميلادي هو الرسمي في الموقع، والهجري (تقويم أم القرى) ثانوي بجانبه، وحساب ذكرى الوفاة السنوية.
 * يعتمد على Intl في المتصفح (لا مكتبات إضافية). يقرأ التواريخ فقط ولا يكتب أي بيانات.
 */

const HIJRI_PARTS = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
});
const HIJRI_MONTH_NAME = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
  month: 'long',
  timeZone: 'UTC'
});

const GREGORIAN_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

export interface YMD {
  y: number;
  m: number;
  d: number;
}

/** يقرأ تاريخاً بصيغة YYYY-MM-DD. يعيد null لأي صيغة أخرى (مثل السنة وحدها). */
export function parseIsoDate(s?: string | null): YMD | null {
  if (!s) return null;
  const m = s.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null; // مثل 31 فبراير
  return { y, m: mo, d };
}

function utcDate(g: YMD): Date {
  return new Date(Date.UTC(g.y, g.m - 1, g.d, 12));
}

/** التاريخ الهجري لتاريخ ميلادي. */
export function toHijri(g: YMD): YMD & { monthName: string } {
  const date = utcDate(g);
  const parts = HIJRI_PARTS.formatToParts(date);
  const get = (t: string) => +(parts.find((p) => p.type === t)?.value || 0);
  return { y: get('year'), m: get('month'), d: get('day'), monthName: HIJRI_MONTH_NAME.format(date) };
}

/** «24 ديسمبر 2016» */
export function formatGregorianAr(s?: string | null): string | null {
  const g = parseIsoDate(s);
  if (!g) return null;
  return `${g.d} ${GREGORIAN_MONTHS[g.m - 1]} ${g.y}`;
}

/** «25 ربيع الأول 1438 هـ» */
export function formatHijriAr(s?: string | null): string | null {
  const g = parseIsoDate(s);
  if (!g) return null;
  try {
    const h = toHijri(g);
    if (!h.y) return null;
    return `${h.d} ${h.monthName} ${h.y} هـ`;
  } catch {
    return null;
  }
}

/** التاريخان في سطر واحد، الميلادي أولاً: «26 ديسمبر 1973 · 1 ذو الحجة 1393 هـ» */
export function formatBothAr(s?: string | null): string {
  // مسافات غير قابلة للكسر داخل كل تاريخ: ينتقل التاريخ كاملاً إلى السطر التالي
  return [formatGregorianAr(s), formatHijriAr(s)].filter(Boolean).map((d) => d!.replace(/ /g, '\u00a0')).join(' · ');
}

/** للسنة الميلادية وحدها: السنة الهجرية المقابلة تقريبياً «1437–1438 هـ». */
export function hijriYearRangeAr(gYear?: number | null): string | null {
  if (!gYear || gYear < 622 || gYear > 2200) return null;
  try {
    const a = toHijri({ y: gYear, m: 1, d: 1 }).y;
    const b = toHijri({ y: gYear, m: 12, d: 31 }).y;
    if (!a || !b) return null;
    return a === b ? `${a} هـ` : `${a}–${b} هـ`;
  } catch {
    return null;
  }
}

// ===== ذكرى الوفاة =====

export interface AnniversaryInfo {
  /** بعد كم يوم (0 = اليوم) */
  daysUntil: number;
  /** تاريخ الذكرى القادمة بالميلادي */
  date: YMD;
  calendar: 'hijri' | 'gregorian';
  /** كم سنة مضت على الوفاة في هذه الذكرى (بالتقويم نفسه) */
  years: number;
}

function addDays(base: Date, n: number): Date {
  return new Date(base.getTime() + n * 86400000);
}
function toYMD(d: Date): YMD {
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

/** «اليوم» بتوقيت الجهاز، مثبتاً على منتصف النهار UTC لتفادي فروق المناطق. */
export function todayYMD(now: Date = new Date()): YMD {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/**
 * جدول الأيام القادمة بالهجري، يُحسب مرة واحدة ثم يُستخدم لكل الراحلين
 * (بدل مئات النداءات لكل شخص).
 */
export function buildHijriLookahead(today: YMD, days: number) {
  const base = utcDate(today);
  const rows: Array<{ offset: number; g: YMD; h: YMD; monthLength: number }> = [];
  for (let i = 0; i <= days + 31; i++) {
    const dt = addDays(base, i);
    const g = toYMD(dt);
    const h = toHijri(g);
    rows.push({ offset: i, g, h, monthLength: 0 });
  }
  // طول الشهر الهجري (29 أو 30) لمعرفة متى يغيب اليوم 30
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.h.d === 1) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1].h.d !== 1) j++;
      const len = rows[j].h.d;
      for (let k = i; k <= j; k++) rows[k].monthLength = j + 1 < rows.length ? len : 0;
    }
  }
  return { rows: rows.filter((r) => r.offset <= days), all: rows };
}

export type HijriLookahead = ReturnType<typeof buildHijriLookahead>;

/** الذكرى الهجرية القادمة خلال المدة (إن كان اليوم 30 غير موجود في الشهر تُعتمد آخر أيامه). */
export function nextHijriAnniversary(
  deathIso: string | null | undefined,
  lookahead: HijriLookahead
): AnniversaryInfo | null {
  const g = parseIsoDate(deathIso);
  if (!g) return null;
  const h = toHijri(g);
  for (const r of lookahead.rows) {
    if (r.h.m !== h.m) continue;
    const sameDay = r.h.d === h.d;
    const lastDayFallback = h.d === 30 && r.monthLength === 29 && r.h.d === 29;
    if ((sameDay || lastDayFallback) && r.h.y > h.y) {
      return { daysUntil: r.offset, date: r.g, calendar: 'hijri', years: r.h.y - h.y };
    }
  }
  return null;
}

/** الذكرى الميلادية القادمة خلال المدة (29 فبراير تُحتفل في 28 فبراير في السنوات العادية). */
export function nextGregorianAnniversary(
  deathIso: string | null | undefined,
  today: YMD,
  days: number
): AnniversaryInfo | null {
  const g = parseIsoDate(deathIso);
  if (!g) return null;
  const base = utcDate(today);
  for (const y of [today.y, today.y + 1]) {
    if (y <= g.y) continue;
    let d = g.d;
    if (g.m === 2 && g.d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1) d = 28;
    const target = new Date(Date.UTC(y, g.m - 1, d, 12));
    const diff = Math.round((target.getTime() - base.getTime()) / 86400000);
    if (diff >= 0 && diff <= days) {
      return { daysUntil: diff, date: { y, m: g.m, d }, calendar: 'gregorian', years: y - g.y };
    }
  }
  return null;
}

/** «سنة واحدة» / «سنتان» / «5 سنوات» / «53 سنة» */
export function yearsCountAr(n: number): string {
  if (n === 1) return 'سنة واحدة';
  if (n === 2) return 'سنتان';
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? 'سنوات' : 'سنة'}`;
}

/**
 * كم سنة ميلادية على الوفاة، لبطاقة الذكرى ونصها. قبل الذكرى بأسبوع أو أقل يُذكر رقم الذكرى نفسها
 * («53 سنة على وفاته») لأن البطاقة تُنشر لأجلها، وإلا السنوات المكتملة فقط («مضت على وفاته 52 سنة»).
 */
export function yearsSinceDeathAr(
  deathIso: string | null | undefined,
  deathYear: number | null | undefined,
  female: boolean,
  today: YMD = todayYMD()
): string | null {
  const his = female ? 'وفاتها' : 'وفاته';
  const next = nextGregorianAnniversary(deathIso, today, 366);
  if (next) {
    if (next.daysUntil <= 7) return `${yearsCountAr(next.years)} على ${his}`;
    return next.years > 1 ? `مضت على ${his} ${yearsCountAr(next.years - 1)}` : null;
  }
  // السنة وحدها مسجلة: العدد تقريبي
  if (parseIsoDate(deathIso) || !deathYear || deathYear >= today.y) return null;
  return `مضت على ${his} ${yearsCountAr(today.y - deathYear)} تقريباً`;
}

/** «اليوم» / «غداً» / «بعد 3 أيام» */
export function daysUntilLabel(n: number): string {
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غداً';
  if (n === 2) return 'بعد يومين';
  if (n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يوماً`;
}

/** «الذكرى الأولى» / «الذكرى الثانية» ... أو «الذكرى 12» */
export function anniversaryOrdinal(years: number): string {
  const ord = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
  return years >= 1 && years <= 10 ? `الذكرى ${ord[years]}` : `الذكرى ${years}`;
}
