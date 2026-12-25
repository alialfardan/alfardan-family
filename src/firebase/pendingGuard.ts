/**
 * حارس طلبات المشرفين: الموافقة تكتب بصلاحية المدير العام، فلا يُنفَّذ من الطلب إلا ما يحق
 * للمشرف طلبه. بدونه كان يمكن لحساب مشرف مخترق أن يُخفي في الطلب كتابة في قسم آخر
 * (مثل أدوار المشرفين) فتُنفَّذ عند الضغط على «موافقة».
 * ملف مستقل بلا Firebase حتى يُختبر وحده.
 */
const SECTIONS = new Set(['member_avatars', 'grave_photos', 'family_videos', 'notable_figures', 'archival_photos']);

/** معرّف مستند صالح: بلا «/» حتى لا يشير إلى مسار آخر */
function isPlainId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 700 && !id.includes('/') && id !== '.' && id !== '..';
}

export function isAllowedAttachment(a: unknown): boolean {
  if (!a || typeof a !== 'object') return false;
  const { collection, key, op } = a as { collection?: unknown; key?: unknown; op?: unknown };
  if (!isPlainId(key)) return false;
  if (collection === 'settings') return key === 'familyNews' && op === 'set';
  return typeof collection === 'string' && SECTIONS.has(collection) && (op === 'set' || op === 'delete');
}

/** أجزاء الطلب غير المسموحة (وصف قصير لكل منها)؛ قائمة فارغة = الطلب سليم. */
export function blockedParts(
  change: { people?: unknown; attachments?: unknown },
  docIdOf: (treeKey: string) => string
): string[] {
  const out: string[] = [];
  for (const a of Array.isArray(change.attachments) ? change.attachments : []) {
    if (!isAllowedAttachment(a)) out.push(`${String(a?.collection ?? '؟').slice(0, 40)}/${String(a?.key ?? '؟').slice(0, 60)}`);
  }
  for (const p of Array.isArray(change.people) ? change.people : []) {
    const k = p?.after?.k;
    // المستند المكتوب يجب أن يكون مستند الشخص المعروض في المراجعة نفسه
    if (!isPlainId(p?.id) || typeof k !== 'string' || docIdOf(k) !== p.id) out.push(`شخص غير مطابق: ${String(p?.id ?? '؟').slice(0, 60)}`);
  }
  return out;
}
