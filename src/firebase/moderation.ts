/**
 * نظام المشرفين: تعديلات المشرفين لا تُنشر مباشرة، بل تُحفظ «طلبات معلّقة» في
 * مجموعة pending_changes حتى يوافق المالك (المشرف العام) أو يرفض.
 *
 * - admin_roles/{uid}: { uid, name, role: 'moderator', active } يضيفه المالك من «إدارة المشرفين».
 * - pending_changes/{id}: طلب واحد لكل حفظ من المشرف، فيه الأشخاص قبل/بعد، والمستند العام
 *   إن تغيّر، ومرفقات (صور الأشخاص والقبور) تُكتب عند الموافقة فقط.
 * - قواعد Firestore تمنع المشرف من الكتابة المباشرة، فلا يُنشر شيء دون موافقة.
 */
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from './config';
import { getAdminRole } from './role';
import { queueModeratorNotification, summarizeRequest } from './moderatorNotify';
import type { PersonDoc, PersonRecord, MetaDoc, MetaRecord } from './peopleCodec';

export const PENDING_COLLECTION = 'pending_changes';
export const ROLES_COLLECTION = 'admin_roles';
const PENDING_COL = collection(db, PENDING_COLLECTION);
const ROLES_COL = collection(db, ROLES_COLLECTION);

export type PendingStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

/** أقسام تُكتب عند الموافقة: الصور، والأخبار، والفيديوهات، والأعلام، والوثائق. */
export type PendingCollection =
  | 'member_avatars'
  | 'grave_photos'
  | 'settings' // settings/familyNews فقط
  | 'family_videos'
  | 'notable_figures'
  | 'archival_photos';

export interface PendingAttachment {
  collection: PendingCollection;
  key: string;
  op: 'set' | 'delete';
  data?: Record<string, unknown>;
  /** دمج مع المستند الحالي بدل استبداله */
  merge?: boolean;
  /** للأخبار: القائمة كما رآها المشرف، لدمج تعديله وحده عند الموافقة */
  before?: unknown;
}

export interface PendingPersonChange {
  id: string; // معرّف مستند tree_people
  before: PersonDoc | null;
  after: PersonRecord;
}

export interface PendingChange {
  id: string;
  by: string;
  byName: string;
  createdAt: number;
  status: PendingStatus;
  people: PendingPersonChange[];
  meta?: { before: MetaDoc | null; after: MetaRecord } | null;
  attachments?: PendingAttachment[];
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface ModeratorRole {
  uid: string;
  name: string;
  /** moderator: مشرف · owner: مشرف عام ثانٍ بصلاحيات المالك كاملة */
  role: 'moderator' | 'owner';
  active: boolean;
  createdAt?: number;
  /** مفتاح المشرف في الشجرة (لصورته في الترحيب وقائمة المشرفين) */
  personKey?: string;
  /** صلاحية كاملة في الشجرة: يعدّل ويضيف ويحذف الأسماء مباشرة بلا مراجعة */
  treeFull?: boolean;
}

// ===== المرفقات: صورة يرفعها المشرف تنتظر الحفظ التالي لتُرسل معه في الطلب نفسه =====
let stashed: PendingAttachment[] = [];

let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function stashAttachment(att: PendingAttachment): void {
  stashed = stashed.filter((a) => !(a.collection === att.collection && a.key === att.key));
  stashed.push(att);
  // معاينة فورية عند المشرف
  if (att.collection === 'member_avatars' || att.collection === 'grave_photos') {
    if (att.op === 'set' && typeof att.data?.dataUrl === 'string') setPreview(att.collection, att.key, att.data.dataUrl as string);
    if (att.op === 'delete') setPreview(att.collection, att.key, '');
  }
  // إن لم يأتِ حفظ للشجرة يأخذها معه خلال ثانيتين، تُرسل وحدها في طلب
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!stashed.length) return;
    const attachments = takeAttachments();
    submitPendingChange({ people: [], attachments }).catch((e) => {
      console.warn('moderator flush failed', e?.code || e?.message);
      flushErrorListeners.forEach((fn) => fn(e));
    });
  }, 2000);
}

const flushErrorListeners = new Set<(e: any) => void>();
/** خطأ في إرسال طلب قسم (خبر، فيديو، علم، وثيقة) دون حفظ للشجرة. */
export function onFlushError(fn: (e: any) => void): () => void {
  flushErrorListeners.add(fn);
  return () => flushErrorListeners.delete(fn);
}

export function takeAttachments(): PendingAttachment[] {
  const out = stashed;
  stashed = [];
  return out;
}

export function hasStashedAttachments(): boolean {
  return stashed.length > 0;
}

// ===== معاينات صور المشرف (من المرفقات المعلّقة) =====
const previews: Record<string, Record<string, string>> = { member_avatars: {}, grave_photos: {} };
const previewListeners = new Set<() => void>();
function setPreview(col: string, key: string, dataUrl: string) {
  previews[col] = { ...(previews[col] || {}), [key]: dataUrl };
  previewListeners.forEach((fn) => fn());
}
export function getAvatarPreviews(): Record<string, string> {
  return previews.member_avatars;
}
export function getGravePreview(key: string): string | null {
  const v = previews.grave_photos[key];
  return v ? v : null;
}
export function onPreviewsChange(fn: () => void): () => void {
  previewListeners.add(fn);
  return () => previewListeners.delete(fn);
}

/** يعيد بناء المعاينات من طلبات المشرف المعلّقة (بعد إعادة تحميل الصفحة). */
export function rebuildPreviewsFrom(changes: PendingChange[]): void {
  previews.member_avatars = {};
  previews.grave_photos = {};
  for (const ch of changes) {
    if (ch.status !== 'pending') continue;
    for (const a of ch.attachments || []) {
      if (a.collection !== 'member_avatars' && a.collection !== 'grave_photos') continue;
      previews[a.collection][a.key] = a.op === 'set' && typeof a.data?.dataUrl === 'string' ? (a.data.dataUrl as string) : '';
    }
  }
  for (const a of stashed) {
    if (a.collection !== 'member_avatars' && a.collection !== 'grave_photos') continue;
    previews[a.collection][a.key] = a.op === 'set' && typeof a.data?.dataUrl === 'string' ? (a.data.dataUrl as string) : '';
  }
  previewListeners.forEach((fn) => fn());
}

// ===== إنشاء الطلب =====
const MAX_PENDING_BYTES = 900_000;

export async function submitPendingChange(input: {
  people: PendingPersonChange[];
  meta?: { before: MetaDoc | null; after: MetaRecord } | null;
  attachments?: PendingAttachment[];
}): Promise<string> {
  const role = getAdminRole();
  if (role.role !== 'moderator' || !role.uid) throw new Error('ليس مشرفاً');
  const payload = {
    by: role.uid,
    byName: role.name || 'مشرف',
    createdAt: Date.now(),
    sv: serverTimestamp(),
    status: 'pending' as PendingStatus,
    people: input.people,
    meta: input.meta || null,
    attachments: input.attachments || []
  };
  const size = new Blob([JSON.stringify(payload)]).size;
  if (size > MAX_PENDING_BYTES) {
    const err: any = new Error('التعديل كبير جداً لطلب واحد (صور كثيرة معاً). ارفع الصور واحدة تلو الأخرى.');
    err.code = 'pending-too-large';
    throw err;
  }
  const ref = await addDoc(PENDING_COL, stripUndefined(payload));
  try {
    queueModeratorNotification(summarizeRequest(input.people, input.attachments || []));
  } catch {
    /* الإشعار تكميلي */
  }
  submittedListeners.forEach((fn) => {
    try {
      fn(ref.id);
    } catch {
      /* تجاهل */
    }
  });
  return ref.id;
}

const submittedListeners = new Set<(id: string) => void>();
/** يُبلَّغ بعد وصول طلب المشرف إلى السحابة (لإظهار «أُرسل للمراجعة»). */
export function onChangeSubmitted(fn: (id: string) => void): () => void {
  submittedListeners.add(fn);
  return () => submittedListeners.delete(fn);
}

function stripUndefined<T>(v: T): T {
  if (v === undefined) return null as unknown as T;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(stripUndefined) as unknown as T;
  // لا نلمس قيم Firestore الخاصة مثل serverTimestamp
  const proto = Object.getPrototypeOf(v);
  if (proto && proto !== Object.prototype) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== undefined) out[k] = stripUndefined(x);
  return out as T;
}

// ===== الاشتراكات =====
function toChange(id: string, d: any): PendingChange {
  return {
    id,
    by: d.by,
    byName: d.byName || 'مشرف',
    createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
    status: d.status || 'pending',
    people: Array.isArray(d.people) ? d.people : [],
    meta: d.meta || null,
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
    reviewedBy: d.reviewedBy,
    reviewedByName: d.reviewedByName,
    reviewedAt: d.reviewedAt,
    reviewNote: d.reviewNote
  };
}

/**
 * الطلبات المنتظرة فقط (للرقم على زر المراجعات وطبقة المعاينة عند المشرف).
 * uid = طلبات مشرف واحد، أو null = كل المنتظر (للمالك). السجل لا يُقرأ هنا: يُحمَّل عند فتح المراجعات.
 * onReviewed: يُستدعى لطلب خرج من الانتظار (قُبل أو رُفض أو سُحب)، بقراءة واحدة صغيرة له.
 */
export function subscribePendingChanges(
  uid: string | null,
  cb: (list: PendingChange[]) => void,
  onReviewed?: (change: PendingChange) => void,
  onError?: (e: any) => void
): () => void {
  const q = uid
    ? query(PENDING_COL, where('by', '==', uid), where('status', '==', 'pending'))
    : query(PENDING_COL, where('status', '==', 'pending'));
  let first = true;
  return onSnapshot(
    q,
    (qs) => {
      if (!first && onReviewed) {
        for (const ch of qs.docChanges()) {
          if (ch.type !== 'removed') continue;
          getDoc(ch.doc.ref)
            .then((s) => s.exists() && onReviewed(toChange(s.id, s.data())))
            .catch(() => {});
        }
      }
      first = false;
      cb(qs.docs.map((d) => toChange(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt));
    },
    (e) => onError?.(e)
  );
}

function hasImageCopy(list: PendingAttachment[] | undefined): boolean {
  return (list || []).some((a) => Object.values(a.data || {}).some((v) => typeof v === 'string' && v.startsWith('data:') && v.length > 2000));
}

/**
 * سجل الطلبات كاملاً (عند فتح المراجعات أو «تعديلاتي» فقط، لا عند كل فتح للموقع).
 * المالك: ينظّف مرة واحدة نسخ الصور الباقية في الطلبات القديمة المبتوت فيها (الصور نفسها في مكانها).
 */
export async function loadChangeHistory(uid: string | null): Promise<PendingChange[]> {
  const qs = await getDocs(uid ? query(PENDING_COL, where('by', '==', uid)) : PENDING_COL);
  const list = qs.docs.map((d) => toChange(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt);
  if (!uid && getAdminRole().role === 'owner') {
    let n = 0;
    for (const c of list) {
      if (c.status === 'pending' || !hasImageCopy(c.attachments) || n >= 60) continue;
      n++;
      updateDoc(doc(PENDING_COL, c.id), { attachments: stripAttachmentImages(c.attachments) }).catch(() => {});
    }
    if (n) console.info(`🧹 حُذفت نسخ الصور من ${n} طلباً قديماً`);
  }
  return list;
}

/** طلبات مشرف واحد (له أو للمالك). */
export function subscribeChangesBy(uid: string, cb: (list: PendingChange[]) => void, onError?: (e: any) => void): () => void {
  return onSnapshot(
    query(PENDING_COL, where('by', '==', uid)),
    (qs) => cb(qs.docs.map((d) => toChange(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt)),
    (e) => onError?.(e)
  );
}

/** كل الطلبات (للمالك: المراجعة والتقارير). */
export function subscribeAllChanges(cb: (list: PendingChange[]) => void, onError?: (e: any) => void): () => void {
  return onSnapshot(
    PENDING_COL,
    (qs) => cb(qs.docs.map((d) => toChange(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt)),
    (e) => onError?.(e)
  );
}

// ===== المراجعة =====
export async function rejectChange(change: PendingChange, note: string): Promise<void> {
  const role = getAdminRole();
  await updateDoc(doc(PENDING_COL, change.id), {
    status: 'rejected',
    reviewedBy: role.uid,
    reviewedByName: role.name || 'المدير العام',
    reviewedAt: Date.now(),
    reviewNote: note.trim() || null,
    attachments: stripAttachmentImages(change.attachments)
  });
}

/**
 * بعد البت في الطلب: تُحذف نسخ الصور الكبيرة من السجل (الصورة المقبولة صارت في مكانها،
 * والمرفوضة لا حاجة لها)، ويبقى في السجل الاسم والتاريخ والحالة. يخفّف فتح «المراجعات».
 */
export function stripAttachmentImages(list: PendingAttachment[] | undefined): PendingAttachment[] {
  return (list || []).map((a) => {
    if (!a.data) return a;
    let stripped = false;
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(a.data)) {
      if (typeof v === 'string' && v.startsWith('data:') && v.length > 2000) {
        data[k] = '';
        stripped = true;
      } else data[k] = v;
    }
    return stripped ? { ...a, data: { ...data, imageStripped: true } } : a;
  });
}

export async function withdrawChange(change: PendingChange): Promise<void> {
  await updateDoc(doc(PENDING_COL, change.id), { status: 'withdrawn', withdrawnAt: Date.now() });
}

// ===== الأدوار =====
/** دور الداخل: مشرف إن وُجد له مستند فعّال في admin_roles، وإلا فهو المالك. */
export async function loadRoleFor(uid: string): Promise<{ role: 'owner' | 'moderator'; name: string | null; personKey?: string | null; treeFull?: boolean; coOwner?: boolean }> {
  try {
    const snap = await getDoc(doc(ROLES_COL, uid));
    if (snap.exists()) {
      const d = snap.data() as ModeratorRole;
      if (d.role === 'owner') {
        // مشرف عام ثانٍ: صلاحيات المالك كاملة ما دام مفعّلاً
        return d.active === false
          ? { role: 'moderator', name: null }
          : { role: 'owner', name: d.name || 'المشرف العام', personKey: typeof d.personKey === 'string' ? d.personKey : null, coOwner: true };
      }
      if (d.role === 'moderator') {
        return d.active === false
          ? { role: 'moderator', name: null }
          : { role: 'moderator', name: d.name || 'مشرف', personKey: typeof d.personKey === 'string' ? d.personKey : null, treeFull: d.treeFull === true };
      }
    }
  } catch {
    /* المالك يقرأ، وغير ذلك يُعامل كمالك والقواعد تحمي */
  }
  return { role: 'owner', name: null };
}

/** المالك: إيقاف المشرف أو تفعيله دون تغيير دوره */
export async function setModeratorActive(uid: string, active: boolean): Promise<void> {
  await setDoc(doc(ROLES_COL, uid), { active }, { merge: true });
}

/** المالك: ترقية المشرف إلى مشرف عام (صلاحيات المالك كاملة) أو إرجاعه مشرفاً */
export async function setModeratorOwner(uid: string, on: boolean): Promise<void> {
  await setDoc(doc(ROLES_COL, uid), { role: on ? 'owner' : 'moderator' }, { merge: true });
}

/** المالك: منح المشرف صلاحية كاملة في الشجرة أو سحبها */
export async function setModeratorTreeFull(uid: string, on: boolean): Promise<void> {
  await setDoc(doc(ROLES_COL, uid), { treeFull: on }, { merge: true });
}

export function subscribeModerators(cb: (list: ModeratorRole[]) => void, onError?: (e: any) => void): () => void {
  return onSnapshot(
    ROLES_COL,
    (qs) =>
      cb(
        qs.docs
          .map((d) => ({ ...(d.data() as ModeratorRole), uid: d.id }))
          .filter((m) => m.role === 'moderator' || m.role === 'owner')
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'))
      ),
    (e) => onError?.(e)
  );
}

export async function saveModerator(uid: string, name: string, active = true): Promise<void> {
  const clean = uid.trim();
  if (!/^[A-Za-z0-9]{20,40}$/.test(clean)) {
    const err: any = new Error('المعرّف (UID) غير صحيح. انسخه كما هو من Firebase Console ← Authentication.');
    err.code = 'bad-uid';
    throw err;
  }
  await setDoc(doc(ROLES_COL, clean), { uid: clean, name: name.trim(), role: 'moderator', active, createdAt: Date.now() }, { merge: true });
}
