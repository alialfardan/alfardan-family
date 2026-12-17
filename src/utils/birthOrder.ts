/**
 * ترتيب الولادة (من الأكبر إلى الأصغر) بين جميع أبناء وبنات الأب من كل زوجاته.
 * - حقل اختياري birthOrder (1 = الأكبر) يضعه المشرف يدوياً؛ لا يُخمَّن ولا يُستنتج من تواريخ الميلاد.
 * - المرتَّبون أولاً حسب الرقم، ثم غير المرتَّبين بترتيب العرض السابق نفسه (مستقر، وليس ترتيب ولادة مؤكداً).
 * - عرض فقط: لا يغيّر أي علاقة (الأب، الأم، الزوجات) ولا المعرّفات.
 */
export interface HasBirthOrder {
  key: string;
  birthOrder?: number | null;
}

export const hasBirthOrder = (p: { birthOrder?: number | null } | null | undefined): boolean =>
  !!p && typeof p.birthOrder === 'number' && Number.isInteger(p.birthOrder) && p.birthOrder > 0;

/** الدالة المركزية الوحيدة لترتيب الأبناء: تعيد نسخة مرتبة دون تغيير الأصل. */
export function sortByBirthOrder<T extends { birthOrder?: number | null }>(list: readonly T[]): T[] {
  return list
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const ao = hasBirthOrder(a.item) ? (a.item.birthOrder as number) : Infinity;
      const bo = hasBirthOrder(b.item) ? (b.item.birthOrder as number) : Infinity;
      if (ao !== bo) return ao - bo;
      return a.index - b.index; // مستقر لغير المرتَّبين ولأي تساوٍ
    })
    .map((x) => x.item);
}

export type BirthOrderStatus = 'complete' | 'partial' | 'none';

/** حالة ترتيب عائلة: مكتمل إذا رُتّب كل الأبناء (اثنان فأكثر)، وجزئي إذا رُتّب بعضهم. */
export function birthOrderStatus(children: readonly { birthOrder?: number | null }[]): BirthOrderStatus {
  const nums = children.filter(hasBirthOrder).map((c) => c.birthOrder as number);
  if (nums.length === 0) return 'none';
  // الأرقام المكررة لا تُعدّ ترتيباً مكتملاً
  if (new Set(nums).size !== nums.length) return 'partial';
  return nums.length === children.length ? 'complete' : 'partial';
}

/** تاريخ الميلاد الموثق بأدق ما يتوفر: [سنة، شهر، يوم] (الشهر واليوم null إن لم يُوثَّقا)، وإلا null. */
function birthParts(p: { year?: number | null; birthDate?: string | null }): [number, number | null, number | null] | null {
  if (typeof p.birthDate === 'string') {
    const full = p.birthDate.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (full) return [Number(full[1]), Number(full[2]), Number(full[3])];
    const m = p.birthDate.match(/(\d{4})/);
    if (m) return [Number(m[1]), null, null];
  }
  return typeof p.year === 'number' && p.year > 0 ? [p.year, null, null] : null;
}
const birthYear = (p: { year?: number | null; birthDate?: string | null }): number | null => birthParts(p)?.[0] ?? null;
/** هل a أصغر من b بالتأكيد؟ يقارن التاريخ الكامل عند توثيقه لكليهما، وإلا السنة فقط. */
function isYounger(a: { year?: number | null; birthDate?: string | null }, b: { year?: number | null; birthDate?: string | null }): boolean {
  const x = birthParts(a), y = birthParts(b);
  if (!x || !y) return false;
  if (x[0] !== y[0]) return x[0] > y[0];
  if (x[1] == null || y[1] == null) return false;
  if (x[1] !== y[1]) return x[1] > y[1];
  if (x[2] == null || y[2] == null) return false;
  return x[2] > y[2];
}

/** أزواج متعارضة: رقم ترتيبه أصغر (أكبر سناً) لكن تاريخ ميلاده الموثق أحدث. */
export function birthDateConflicts<T extends { key: string; name: string; year?: number | null; birthDate?: string | null }>(
  ordered: readonly (T & { order: number | null })[]
): Array<[T, T]> {
  const withYear = ordered.filter((x) => x.order != null && birthYear(x) != null);
  const out: Array<[T, T]> = [];
  for (let i = 0; i < withYear.length; i++)
    for (let j = 0; j < withYear.length; j++) {
      const a = withYear[i], b = withYear[j];
      if ((a.order as number) < (b.order as number) && isYounger(a, b)) out.push([a, b]);
    }
  return out;
}

/** يتحقق من الأرقام قبل الحفظ: أعداد صحيحة موجبة بلا تكرار. يعيد رسالة الخطأ أو null. */
export function validateBirthOrders(orders: readonly (number | null)[]): string | null {
  const used = new Set<number>();
  for (const o of orders) {
    if (o == null) continue;
    if (!Number.isInteger(o) || o < 1) return 'رقم الترتيب يجب أن يكون عدداً صحيحاً من 1 فأكثر';
    if (used.has(o)) return `رقم الترتيب ${o} مكرر — لكل فرد رقم مختلف`;
    used.add(o);
  }
  return null;
}

/** ترتيب الزوجات حسب أسبقية الزواج المعتمدة (spouseOrder)؛ غير المرتَّبات بترتيب العرض السابق نفسه. */
export function sortBySpouseOrder<T extends { spouseOrder?: number | null }>(list: readonly T[]): T[] {
  return sortByBirthOrder(list.map((x) => ({ x, birthOrder: x.spouseOrder ?? null }))).map((y) => y.x);
}

export const hasSpouseOrder = (s: { spouseOrder?: number | null } | null | undefined): boolean => hasBirthOrder(s ? { birthOrder: s.spouseOrder } : null);

/** حالة ترتيب الزوجات (اثنتان فأكثر): مكتمل / جزئي / غير مرتب. */
export function spouseOrderStatus(spouses: readonly { spouseOrder?: number | null }[]): BirthOrderStatus {
  return birthOrderStatus(spouses.map((s) => ({ birthOrder: s.spouseOrder ?? null })));
}
