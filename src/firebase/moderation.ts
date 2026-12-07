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
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from './config';
import { getAdminRole } from './role';
import type { PersonDoc, PersonRecord, MetaDoc, MetaRecord } from './peopleCodec';

export const PENDING_COLLECTION = 'pending_changes';
export const ROLES_COLLECTION = 'admin_roles';
const PENDING_COL = collection(db, PENDING_COLLECTION);
const ROLES_COL = collection(db, ROLES_COLLECTION);

export type PendingStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface PendingAttachment {
  collection: 'member_avatars' | 'grave_photos';
  key: string;
  op: 'set' | 'delete';
  data?: Record<string, unknown>;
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
  role: 'moderator';
  active: boolean;
  createdAt?: number;
}

// ===== المرفقات: صورة يرفعها المشرف تنتظر الحفظ التالي لتُرسل معه في الطلب نفسه =====
let stashed: PendingAttachment[] = [];

export function stashAttachment(att: PendingAttachment): void {
  stashed = stashed.filter((a) => !(a.collection === att.collection && a.key === att.key));
  stashed.push(att);
  // معاينة فورية عند المشرف
  if (att.op === 'set' && typeof att.data?.dataUrl === 'string') setPreview(att.collection, att.key, att.data.dataUrl as string);
  if (att.op === 'delete') setPreview(att.collection, att.key, '');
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
      previews[a.collection][a.key] = a.op === 'set' && typeof a.data?.dataUrl === 'string' ? (a.data.dataUrl as string) : '';
    }
  }
  for (const a of stashed) {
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
    reviewedByName: role.name || 'المشرف العام',
    reviewedAt: Date.now(),
    reviewNote: note.trim() || null
  });
}

export async function withdrawChange(change: PendingChange): Promise<void> {
  await updateDoc(doc(PENDING_COL, change.id), { status: 'withdrawn', withdrawnAt: Date.now() });
}

// ===== الأدوار =====
/** دور الداخل: مشرف إن وُجد له مستند فعّال في admin_roles، وإلا فهو المالك. */
export async function loadRoleFor(uid: string): Promise<{ role: 'owner' | 'moderator'; name: string | null }> {
  try {
    const snap = await getDoc(doc(ROLES_COL, uid));
    if (snap.exists()) {
      const d = snap.data() as ModeratorRole;
      if (d.role === 'moderator') {
        return d.active === false ? { role: 'moderator', name: null } : { role: 'moderator', name: d.name || 'مشرف' };
      }
    }
  } catch {
    /* المالك يقرأ، وغير ذلك يُعامل كمالك والقواعد تحمي */
  }
  return { role: 'owner', name: null };
}

export function subscribeModerators(cb: (list: ModeratorRole[]) => void, onError?: (e: any) => void): () => void {
  return onSnapshot(
    ROLES_COL,
    (qs) => cb(qs.docs.map((d) => ({ ...(d.data() as ModeratorRole), uid: d.id })).sort((a, b) => a.name.localeCompare(b.name, 'ar'))),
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
