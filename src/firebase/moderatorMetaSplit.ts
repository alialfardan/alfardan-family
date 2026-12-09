/**
 * فصل تعديل المشرف على المستند العام (family_tree/meta) بين ما يُنشر مباشرة وما يمر بالمراجعة.
 * دالة صافية بلا اتصال بـ Firebase (تُختبر وحدها).
 */
import type { MetaRecord } from './peopleCodec';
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
