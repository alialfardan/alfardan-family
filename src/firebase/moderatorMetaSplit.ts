/**
 * فصل تعديل المشرف على المستند العام (family_tree/meta) بين ما يُنشر مباشرة وما يمر بالمراجعة.
 * دالة صافية بلا اتصال بـ Firebase (تُختبر وحدها).
 */
import type { MetaRecord, PersonRecord } from './peopleCodec';
import { metaSignature } from './peopleCodec';
import { isMemoryPhoto } from '../utils/memories';

/**
 * يفصل تعديل المشرف على المستند العام إلى:
 *  - direct: الأعلام وصور «الصور والذكريات» (تُنشر مباشرة، قرار المالك 9 ديسمبر 2026)
 *  - pending: الباقي (وثائق الأرشيف، التواصل...) للمراجعة
 * كلاهما مستند كامل؛ القسم الآخر فيه يبقى كما كان قبل التعديل.
 */
export function splitModeratorMeta(before: MetaRecord | null, after: MetaRecord): { direct: MetaRecord | null; pending: MetaRecord | null } {
  const b = before || ({ archivalPhotos: [], notableFigures: [], contactInfo: null, privacyModeEnabled: true, deletedArchivalIds: {} } as MetaRecord);
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  const bA = new Map((b.archivalPhotos || []).map((p) => [p.id, p]));
  const aA = new Map((after.archivalPhotos || []).map((p) => [p.id, p]));
  const memIds = new Set<string>();
  for (const id of new Set([...bA.keys(), ...aA.keys()])) {
    const x = bA.get(id);
    const y = aA.get(id);
    // صورة قائمة: يحكم تصنيفها السابق (فلا تُنقل وثيقة إلى الذكريات بلا مراجعة)؛ والجديدة: تصنيفها
    if (!same(x, y) && (x ? isMemoryPhoto(x) : !!y && isMemoryPhoto(y))) memIds.add(id);
  }
  // حذف صورة ذكريات يظهر أيضاً في deletedArchivalIds
  const bDel = b.deletedArchivalIds || {};
  const aDel = after.deletedArchivalIds || {};
  for (const id of Object.keys(aDel)) if (!(id in bDel) && bA.get(id) && isMemoryPhoto(bA.get(id)!)) memIds.add(id);

  const notablesChanged = !same(b.notableFigures, after.notableFigures);
  if (!memIds.size && !notablesChanged) return { direct: null, pending: after };

  const pick = (list: MetaRecord['archivalPhotos'], useAfter: boolean) => {
    // نأخذ عناصر الذكريات من «بعد» أو «قبل»، وباقي العناصر من الطرف الآخر
    const memSrc = useAfter ? aA : bA;
    const restSrc = useAfter ? bA : aA;
    const order = [...(after.archivalPhotos || []).map((p) => p.id), ...(b.archivalPhotos || []).map((p) => p.id)];
    const seen = new Set<string>();
    const out: MetaRecord['archivalPhotos'] = [];
    for (const id of order) {
      if (seen.has(id)) continue;
      seen.add(id);
      const item = memIds.has(id) ? memSrc.get(id) : restSrc.get(id);
      if (item) out.push(item);
    }
    void list;
    return out;
  };
  const splitDel = (useAfter: boolean) => {
    const out: Record<string, number> = {};
    for (const [id, t] of Object.entries(bDel)) out[id] = t;
    for (const [id, t] of Object.entries(aDel)) if (memIds.has(id) === useAfter) out[id] = t;
    return out;
  };
  const direct: MetaRecord = {
    ...b,
    archivalPhotos: pick(b.archivalPhotos, true),
    notableFigures: after.notableFigures,
    deletedArchivalIds: splitDel(true)
  };
  const pendingFull: MetaRecord = {
    ...after,
    archivalPhotos: pick(after.archivalPhotos, false),
    notableFigures: b.notableFigures,
    deletedArchivalIds: splitDel(false)
  };
  const pending = metaSignature(pendingFull) === metaSignature(b) ? null : pendingFull;
  return { direct: metaSignature(direct) === metaSignature(b) ? null : direct, pending };
}

// ===== سجل الراحلين: تعديل بيانات الوفاة والقبر يُنشر مباشرة (قرار المالك 9 ديسمبر 2026) =====

/** حقول سجل الراحلين التي يعدّلها المشرف مباشرة (يجب أن تطابق القائمة في firestore.rules). */
export const GRAVE_FIELDS = ['isDeceased', 'deathDate', 'deathYear', 'deathPlace', 'burialPlace', 'ageAtDeath', 'graveMapUrl', 'graveImageUrl'] as const;
// ترتيب الولادة (birthOrder) يحفظه المشرفون مباشرة أيضاً دون موافقة (قرار المالك 17 ديسمبر 2026):
// رقم عرض فقط، لا يغيّر أي علاقة. يطابق directFields() في firestore.rules
export const DIRECT_EXTRA_FIELDS = ['birthOrder'] as const;
const GRAVE_SET = new Set<string>([...GRAVE_FIELDS, ...DIRECT_EXTRA_FIELDS, 'at']);

function changedKeys(a: Record<string, unknown> | null | undefined, b: Record<string, unknown> | null | undefined): string[] {
  const x = a || {};
  const y = b || {};
  const out: string[] = [];
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (JSON.stringify(x[k] ?? null) !== JSON.stringify(y[k] ?? null)) out.push(k);
  }
  return out;
}

/**
 * هل التعديل على هذا الشخص محصور في بيانات الوفاة والقبر؟
 * (شخص موجود، ولم يتغير إلا حقول سجل الراحلين في التعديلات ov أو في سجل الفرد المضاف m)
 */
export function isGraveOnlyChange(before: PersonRecord | null | undefined, after: PersonRecord): boolean {
  if (!before) return false;
  const same = (p: unknown, q: unknown) => JSON.stringify(p ?? null) === JSON.stringify(q ?? null);
  if (before.k !== after.k || !same(before.ph, after.ph) || !same(before.sp, after.sp) || !same(before.mt, after.mt)) return false;
  if (before.rm !== after.rm || !same(before.dp, after.dp) || !same(before.mo, after.mo)) return false;
  if ((before.ov === null) !== (after.ov === null) && after.ov === null) return false;
  if ((before.m === null) !== (after.m === null)) return false;
  const ovKeys = changedKeys(before.ov as any, after.ov as any);
  const mKeys = changedKeys(before.m as any, after.m as any);
  if (!ovKeys.every((k) => GRAVE_SET.has(k)) || !mKeys.every((k) => GRAVE_SET.has(k))) return false;
  return [...ovKeys, ...mKeys].some((k) => k !== 'at');
}

/** يطبّق تغييرات سجل الراحلين وحدها فوق نسخة السحابة الحالية (فلا يضيع ما عدّله غيره). */
export function applyGraveChange(cloud: PersonRecord, before: PersonRecord, after: PersonRecord): PersonRecord {
  const pick = (cur: any, b: any, a: any) => {
    if (!a) return cur;
    const out = { ...(cur || {}) };
    for (const k of changedKeys(b, a)) {
      if (!GRAVE_SET.has(k)) continue;
      if (a[k] === undefined) delete out[k];
      else out[k] = a[k];
    }
    return out;
  };
  return { ...cloud, ov: after.ov ? pick(cloud.ov, before.ov, after.ov) : cloud.ov, m: after.m ? pick(cloud.m, before.m, after.m) : cloud.m };
}
