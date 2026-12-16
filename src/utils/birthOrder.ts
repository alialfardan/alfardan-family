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
  !!p && typeof p.birthOrder === 'number' && Number.isFinite(p.birthOrder) && p.birthOrder > 0;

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
  const n = children.filter(hasBirthOrder).length;
  if (n === 0) return 'none';
  return n === children.length ? 'complete' : 'partial';
}

/** سنة الميلاد الموثقة إن وُجدت (من التاريخ أو السنة)، وإلا null. */
function birthYear(p: { year?: number | null; birthDate?: string | null }): number | null {
  if (typeof p.birthDate === 'string') {
    const m = p.birthDate.match(/(\d{4})/);
    if (m) return Number(m[1]);
  }
  return typeof p.year === 'number' && p.year > 0 ? p.year : null;
}

/** أزواج متعارضة: رقم ترتيبه أصغر (أكبر سناً) لكن سنة ميلاده الموثقة أحدث. */
export function birthDateConflicts<T extends { key: string; name: string; year?: number | null; birthDate?: string | null }>(
  ordered: readonly (T & { order: number | null })[]
): Array<[T, T]> {
  const withYear = ordered.filter((x) => x.order != null && birthYear(x) != null);
  const out: Array<[T, T]> = [];
  for (let i = 0; i < withYear.length; i++)
    for (let j = 0; j < withYear.length; j++) {
      const a = withYear[i], b = withYear[j];
      if ((a.order as number) < (b.order as number) && (birthYear(a) as number) > (birthYear(b) as number)) out.push([a, b]);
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
