/**
 * يحوّل تعديل مشرف (قبل/بعد) إلى سطور مفهومة بالعربية للمراجعة والتقارير.
 * لا يكتب شيئاً، قراءة فقط.
 */
import type { PersonRecord } from '../firebase/peopleCodec';
import type { PendingChange } from '../firebase/moderation';
import { formatGregorianAr } from './hijri';

export interface DiffLine {
  label: string;
  before: string;
  after: string;
  danger?: boolean;
}

export interface PersonDiff {
  id: string;
  key: string; // مفتاح الشخص في الشجرة
  name: string;
  kind: 'added' | 'removed' | 'restored' | 'edited';
  lines: DiffLine[];
}

const FIELD_LABELS: Record<string, string> = {
  name: 'الاسم',
  gender: 'الجنس',
  parent: 'الأب',
  year: 'سنة الميلاد',
  birthDate: 'تاريخ الميلاد',
  note: 'الملاحظات',
  isDeceased: 'الوفاة',
  deathYear: 'سنة الوفاة',
  deathDate: 'تاريخ الوفاة',
  deathPlace: 'مكان الوفاة',
  burialPlace: 'المقبرة',
  ageAtDeath: 'العمر عند الوفاة',
  graveImageUrl: 'صورة القبر',
  graveMapUrl: 'موقع القبر',
  motherInfo: 'الأم',
  spouses: 'الأزواج',
  del: 'الحذف'
};
const IGNORED = new Set(['at', 'id']);

function fmt(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '(فارغ)';
  if (field === 'gender') return v === 'f' ? 'أنثى' : 'ذكر';
  if (field === 'isDeceased') return v ? 'متوفى' : 'على قيد الحياة';
  if (field === 'del') return v ? 'محذوف' : 'موجود';
  if (field === 'deathDate' || field === 'birthDate') return formatGregorianAr(String(v)) || String(v);
  if (field === 'graveImageUrl') return 'صورة';
  if (field === 'motherInfo' && typeof v === 'object') return (v as { name?: string }).name || '(بلا اسم)';
  if (field === 'spouses' && Array.isArray(v)) return v.map((s: any) => s?.name).filter(Boolean).join('، ') || '(لا أحد)';
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 80);
  return String(v);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function objectLines(before: Record<string, unknown> | null, after: Record<string, unknown> | null): DiffLine[] {
  const out: DiffLine[] = [];
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (IGNORED.has(k)) continue;
    const a = before?.[k];
    const b = after?.[k];
    if (same(a, b)) continue;
    if ((a === undefined || a === null || a === '') && (b === undefined || b === null || b === '')) continue;
    out.push({ label: FIELD_LABELS[k] || k, before: fmt(k, a), after: fmt(k, b), danger: k === 'del' && !!b });
  }
  return out;
}

/** مفتاح الشخص في الشجرة من معرّف المستند: الأفراد المضافون «a» + المعرّف. */
export function treeKeyFor(id: string, rec: PersonRecord | null): string {
  return rec?.m ? 'a' + rec.k : rec?.k || id;
}

export function diffPerson(
  id: string,
  before: PersonRecord | null,
  after: PersonRecord,
  nameOf: (key: string) => string | null
): PersonDiff {
  const key = treeKeyFor(id, after.m ? after : before);
  const name = after.m?.name || after.ov?.name || before?.m?.name || before?.ov?.name || nameOf(key) || key;
  const lines: DiffLine[] = [];
  let kind: PersonDiff['kind'] = 'edited';

  if (!before?.m && after.m) {
    kind = 'added';
    lines.push({ label: 'إضافة فرد جديد', before: '—', after: `${after.m.name}${after.m.gender === 'f' ? ' (أنثى)' : ''}` });
  } else if (before?.m && !after.m) {
    kind = 'removed';
    lines.push({ label: 'حذف الفرد', before: before.m.name, after: 'محذوف', danger: true });
  } else if (before?.m && after.m) {
    lines.push(...objectLines(before.m as any, after.m as any));
    if (!before.m.del && after.m.del) kind = 'removed';
  }
  if (!before?.rm && after.rm) {
    kind = 'removed';
    lines.push({ label: 'إلغاء الاسم من الشجرة', before: 'موجود', after: 'ملغى', danger: true });
  } else if (before?.rm && !after.rm) {
    kind = 'restored';
    lines.push({ label: 'إعادة الاسم', before: 'ملغى', after: 'موجود' });
  }
  if (!same(before?.ov, after.ov)) lines.push(...objectLines((before?.ov as any) || null, (after.ov as any) || null));
  if (!same(before?.ph, after.ph)) {
    lines.push({
      label: 'الصورة الشخصية',
      before: before?.ph ? 'صورة' : '(لا صورة)',
      after: after.ph ? (before?.ph ? 'صورة جديدة' : 'صورة') : 'حذف الصورة',
      danger: !after.ph && !!before?.ph
    });
  }
  if (!same(before?.sp, after.sp)) lines.push({ label: 'الأزواج', before: fmt('spouses', before?.sp), after: fmt('spouses', after.sp) });
  if (!same(before?.mt, after.mt)) lines.push({ label: 'الأم', before: fmt('motherInfo', before?.mt), after: fmt('motherInfo', after.mt) });
  if (!same(before?.dp, after.dp) && after.dp) lines.push({ label: 'حذف الصورة', before: '', after: 'نعم', danger: true });
  if (lines.length === 0) lines.push({ label: 'تحديث داخلي', before: '', after: '' });
  return { id, key, name, kind, lines };
}

export function describeChange(change: PendingChange, nameOf: (key: string) => string | null): {
  people: PersonDiff[];
  metaLines: string[];
  photos: Array<{ label: string; dataUrl: string | null; key: string }>;
  hasDanger: boolean;
} {
  const people = change.people.map((p) => diffPerson(p.id, p.before, p.after, nameOf));
  const metaLines: string[] = [];
  if (change.meta?.after) {
    const a = change.meta.after as any;
    const b = (change.meta.before || {}) as any;
    if (!same(a.privacyModeEnabled, b.privacyModeEnabled)) metaLines.push(`خصوصية النساء: ${a.privacyModeEnabled ? 'مفعّلة' : 'متوقفة'}`);
    if (!same(a.contactInfo, b.contactInfo)) metaLines.push('بيانات التواصل');
    if (!same(a.archivalPhotos, b.archivalPhotos)) metaLines.push(`صور الأرشيف (${(a.archivalPhotos || []).length})`);
    if (!same(a.notableFigures, b.notableFigures)) metaLines.push(`أعلام العائلة (${(a.notableFigures || []).length})`);
    if (!same(a.deletedArchivalIds, b.deletedArchivalIds)) metaLines.push('حذف من الأرشيف');
  }
  const photos = (change.attachments || []).map((a) => ({
    key: a.key,
    label: a.collection === 'grave_photos' ? 'صورة القبر' : 'الصورة الشخصية',
    dataUrl: a.op === 'set' && typeof a.data?.dataUrl === 'string' && a.data.dataUrl ? (a.data.dataUrl as string) : null
  }));
  const hasDanger = people.some((p) => p.kind === 'removed' || p.lines.some((l) => l.danger)) || photos.some((p) => !p.dataUrl);
  return { people, metaLines, photos, hasDanger };
}
