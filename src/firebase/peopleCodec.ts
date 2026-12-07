/**
 * تحويل حالة الشجرة (FamilyState) إلى «مستند لكل شخص» والعكس.
 *
 * كل مفتاح شخص (o4، am_xxx، ...) له مستند واحد في مجموعة tree_people فيه كل ما يخصّه:
 * سجلّه إن كان فرداً مضافاً، تعديلاته، صورته، زوجاته، أمه، علامة الإلغاء وعلامة حذف الصورة.
 * والأشياء العامة (الأرشيف، الأعلام، التواصل، الخصوصية) في مستند صغير family_tree/meta.
 *
 * القاعدة: decode(encode(state)) يعيد نفس الحالة تماماً (مع ترتيب الأفراد).
 * لا منطق Firestore هنا، فقط تحويل بيانات، حتى يمكن اختباره وحده.
 */
import type {
  FamilyState,
  AddedMember,
  MemberOverrides,
  SpouseInfo,
  MotherInfo,
  ArchivalPhoto,
  NotableFigure,
  ContactInfo
} from '../types/family';

export const PEOPLE_COLLECTION = 'tree_people';
export const META_DOC_PATH = ['family_tree', 'meta'] as const;

/** محتوى مستند الشخص (بدون updatedAt). كل الحقول موجودة دائماً: null تعني «لا شيء». */
export interface PersonRecord {
  k: string; // مفتاح الشخص الأصلي
  m: AddedMember | null; // سجل الفرد المضاف
  mo: number | null; // ترتيب الفرد المضاف في القائمة
  ph: string | null; // الصورة ('' = أُفرغت صراحة)
  ov: MemberOverrides | null; // التعديلات
  sp: SpouseInfo[] | null; // الأزواج/الزوجات
  mt: MotherInfo | null; // الأم
  rm: boolean; // في قائمة الإلغاء (removed)
  dp: number | null; // وقت حذف الصورة (deletedPhotos)
}

export interface PersonDoc extends PersonRecord {
  updatedAt: number;
}

export interface MetaRecord {
  archivalPhotos: ArchivalPhoto[];
  notableFigures: NotableFigure[];
  contactInfo: ContactInfo | null;
  privacyModeEnabled: boolean;
  deletedArchivalIds: Record<string, number>;
}

export interface MetaDoc extends MetaRecord {
  updatedAt: number;
}

/** الصور المسموح حفظها في السحابة (نفس قاعدة النظام القديم: لا Base64 أبداً). */
export function isCloudSafePhoto(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    (v === '' || v.startsWith('/avatars/') || v.startsWith('http://') || v.startsWith('https://') || v.startsWith('cloud:'))
  );
}

/** إزالة undefined (Firestore يرفضها) مع الإبقاء على null. */
export function sanitize<T>(obj: T): T {
  if (obj === undefined) return null as unknown as T;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((x) => sanitize(x)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) out[k] = sanitize(v);
  }
  return out as T;
}

/** نص ثابت الترتيب للمقارنة (لمعرفة هل تغيّر مستند). */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(rec[k])).join(',') + '}';
}

/** بصمة سريعة (FNV-1a) لمعرّف المستند عند المفاتيح غير الصالحة. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** معرّف مستند Firestore لمفتاح الشخص: المفتاح نفسه إن كان صالحاً، وإلا بصمة ثابتة. */
export function personDocId(key: string): string {
  const bytes = new TextEncoder().encode(key).length;
  const valid =
    key.length > 0 &&
    bytes <= 700 &&
    !key.includes('/') &&
    key !== '.' &&
    key !== '..' &&
    !/^__.*__$/.test(key);
  return valid ? key : `x_${fnv1a(key)}_${bytes}`;
}

const emptyRecord = (k: string): PersonRecord => ({
  k,
  m: null,
  mo: null,
  ph: null,
  ov: null,
  sp: null,
  mt: null,
  rm: false,
  dp: null
});

/** هل المستند فارغ تماماً (شاهد حذف)؟ */
export function isEmptyRecord(r: PersonRecord): boolean {
  return r.m === null && r.ph === null && r.ov === null && r.sp === null && r.mt === null && !r.rm && r.dp === null;
}

export interface EncodeOptions {
  /** ترتيب الفرد المضاف إن كان معروفاً سابقاً (حتى لا يتغيّر ترتيب الجميع عند حذف واحد). */
  previousOrder?: (docId: string) => number | null | undefined;
  /** مفاتيح صور حُذفت للتو: تُكتب '' إن لم تعد في الحالة. */
  recentlyDeletedPhotoKeys?: Iterable<string>;
}

/** يحوّل الحالة إلى سجل لكل شخص + المستند العام. */
export function encodeState(
  state: Partial<FamilyState>,
  opts: EncodeOptions = {}
): { people: Map<string, PersonRecord>; meta: MetaRecord } {
  const people = new Map<string, PersonRecord>();
  const get = (key: string): PersonRecord => {
    const id = personDocId(key);
    let r = people.get(id);
    if (!r) {
      r = emptyRecord(key);
      people.set(id, r);
    }
    return r;
  };

  // الأفراد المضافون مع ترتيبهم
  const members = Array.isArray(state.members) ? state.members : [];
  let maxOrder = -1;
  const pending: Array<{ r: PersonRecord; index: number }> = [];
  members.forEach((m, index) => {
    if (!m || typeof m.id !== 'string' || !m.id) return;
    const r = get(m.id);
    r.m = sanitize(m);
    const prev = opts.previousOrder ? opts.previousOrder(personDocId(m.id)) : null;
    if (typeof prev === 'number') {
      r.mo = prev;
      if (prev > maxOrder) maxOrder = prev;
    } else {
      pending.push({ r, index });
    }
  });
  // من ليس له ترتيب سابق: بترتيبه في القائمة بعد آخر ترتيب معروف
  for (const { r, index } of pending) {
    r.mo = opts.previousOrder ? maxOrder + 1 + index : index;
  }

  for (const [k, v] of Object.entries(state.photos || {})) {
    if (isCloudSafePhoto(v)) get(k).ph = v;
  }
  for (const k of opts.recentlyDeletedPhotoKeys || []) {
    const v = state.photos?.[k];
    if (!v) get(k).ph = '';
  }
  for (const [k, v] of Object.entries(state.over || {})) {
    if (v && typeof v === 'object') get(k).ov = sanitize(v);
  }
  for (const [k, v] of Object.entries(state.spouses || {})) {
    if (Array.isArray(v)) get(k).sp = sanitize(v);
  }
  for (const [k, v] of Object.entries(state.mothers || {})) {
    if (v && typeof v === 'object') get(k).mt = sanitize(v);
  }
  for (const k of Array.isArray(state.removed) ? state.removed : []) {
    if (typeof k === 'string' && k) get(k).rm = true;
  }
  for (const [k, v] of Object.entries(state.deletedPhotos || {})) {
    if (typeof v === 'number') get(k).dp = v;
  }

  const meta: MetaRecord = sanitize({
    archivalPhotos: compactArchival(state.archivalPhotos || []),
    notableFigures: compactNotables(state.notableFigures || []),
    contactInfo: state.contactInfo || null,
    privacyModeEnabled: typeof state.privacyModeEnabled === 'boolean' ? state.privacyModeEnabled : true,
    deletedArchivalIds: state.deletedArchivalIds || {}
  });

  return { people, meta };
}

// نفس قواعد التصغير في النظام القديم (لا صور Base64 كبيرة داخل المستند)
function compactArchival(list: ArchivalPhoto[]): ArchivalPhoto[] {
  const out: ArchivalPhoto[] = [];
  for (const ap of list) {
    if (!ap || !ap.id) continue;
    if (typeof ap.url === 'string' && ap.url.startsWith('data:image/') && ap.url.length >= 90000) continue;
    out.push(ap);
  }
  return out;
}

function compactNotables(list: NotableFigure[]): NotableFigure[] {
  const out: NotableFigure[] = [];
  for (const nf of list) {
    if (!nf || !nf.id) continue;
    out.push({
      ...nf,
      photo: nf.photo && nf.photo.startsWith('data:image/') && nf.photo.length >= 90000 ? undefined : nf.photo,
      manuscripts: (nf.manuscripts || []).filter((ms) => ms && typeof ms.url === 'string' && ms.url.length < 90000)
    });
  }
  return out;
}

/** يعيد بناء الحالة (بنفس شكل الاشتراك القديم) من مستندات الأشخاص والمستند العام. */
export function decodeState(
  docs: Iterable<PersonRecord & { updatedAt?: number }>,
  meta: (MetaRecord & { updatedAt?: number }) | null
): Partial<FamilyState> {
  const withMember: Array<{ m: AddedMember; mo: number }> = [];
  const photos: Record<string, string> = {};
  const over: Record<string, MemberOverrides> = {};
  const spouses: Record<string, SpouseInfo[]> = {};
  const mothers: Record<string, MotherInfo> = {};
  const removed: string[] = [];
  const deletedPhotos: Record<string, number> = {};
  let updatedAt = typeof meta?.updatedAt === 'number' ? meta.updatedAt : 0;

  for (const d of docs) {
    if (!d || typeof d.k !== 'string') continue;
    const k = d.k;
    if (d.m) withMember.push({ m: d.m, mo: typeof d.mo === 'number' ? d.mo : Number.MAX_SAFE_INTEGER });
    if (typeof d.ph === 'string') photos[k] = d.ph;
    if (d.ov) over[k] = d.ov;
    if (Array.isArray(d.sp)) spouses[k] = d.sp;
    if (d.mt) mothers[k] = d.mt;
    if (d.rm) removed.push(k);
    if (typeof d.dp === 'number') deletedPhotos[k] = d.dp;
    if (typeof d.updatedAt === 'number' && d.updatedAt > updatedAt) updatedAt = d.updatedAt;
  }
  withMember.sort((a, b) => a.mo - b.mo || String(a.m.id).localeCompare(String(b.m.id)));

  const out: Partial<FamilyState> = {
    members: withMember.map((x) => x.m),
    photos,
    over,
    removed,
    spouses,
    mothers,
    deletedPhotos
  };
  if (meta) {
    out.archivalPhotos = meta.archivalPhotos || [];
    out.notableFigures = meta.notableFigures || [];
    if (meta.contactInfo) out.contactInfo = meta.contactInfo;
    out.privacyModeEnabled = meta.privacyModeEnabled;
    out.deletedArchivalIds = meta.deletedArchivalIds || {};
  }
  if (updatedAt) out.updatedAt = updatedAt;
  return out;
}

/** بصمة سجل الشخص للمقارنة (بدون updatedAt). */
export function recordSignature(r: PersonRecord): string {
  return stableStringify({ k: r.k, m: r.m, mo: r.mo, ph: r.ph, ov: r.ov, sp: r.sp, mt: r.mt, rm: !!r.rm, dp: r.dp });
}

export function metaSignature(m: MetaRecord): string {
  return stableStringify({
    archivalPhotos: m.archivalPhotos,
    notableFigures: m.notableFigures,
    contactInfo: m.contactInfo,
    privacyModeEnabled: m.privacyModeEnabled,
    deletedArchivalIds: m.deletedArchivalIds
  });
}
