/**
 * حفظ الشجرة «مستند لكل شخص» في مجموعة tree_people + مستند عام family_tree/meta.
 *
 * القراءة: الزائر يحمّل الملف الجاهز /tree-snapshot.json من الموقع نفسه (مجاناً، بلا قراءات
 * Firestore)، ثم يشترك في الأشخاص الذين تغيّروا بعد تاريخ الملف فقط.
 * الكتابة: يُكتب فقط من تغيّر فعلاً (عادةً مستند واحد أقل من 1 كيلوبايت)، مع حمايات:
 *  - لا كتابة قبل وصول نسخة السحابة (حتى لا تُمسح بيانات بنسخة محلية قديمة).
 *  - حد أقصى للمستندات في الحفظ الواحد، وحد للكتابات في الساعة.
 *  - كتابة واحدة في الطريق، وآخر نسخة تُرسل بعد انتهائها.
 * الترحيل: نسخ المستند القديم family_tree/state إلى المستندات الجديدة مرة واحدة (للمشرف).
 */
import { mergeNewsEdit } from './newsService';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  where,
  writeBatch,
  setDoc,
  getDoc,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';
import { db } from './config';
import type { FamilyState } from '../types/family';
import {
  PEOPLE_COLLECTION,
  PersonDoc,
  PersonRecord,
  MetaDoc,
  MetaRecord,
  encodeState,
  decodeState,
  personDocId,
  recordSignature,
  metaSignature,
  isEmptyRecord
} from './peopleCodec';
import { isModeratorMode, isTreeFullEditor, getAdminRole, notifyModeratorDirectSave } from './role';
import { splitModeratorMeta, isGraveOnlyChange, applyGraveChange } from './moderatorMetaSplit';
import { blockedParts } from './pendingGuard';
import {
  submitPendingChange,
  takeAttachments,
  hasStashedAttachments,
  stripAttachmentImages,
  PendingChange,
  PENDING_COLLECTION
} from './moderation';

const PEOPLE_COL = collection(db, PEOPLE_COLLECTION);
const META_REF = doc(db, 'family_tree', 'meta');
const LEGACY_STATE_REF = doc(db, 'family_tree', 'state');

export const SNAPSHOT_URL = '/tree-snapshot.json';
export const MAX_DOCS_PER_SYNC = 60; // أكثر من هذا في حفظ واحد = خطأ محتمل، يُرفض
const MAX_DOC_WRITES_PER_HOUR = 600;
const WRITE_LOG_KEY = 'alfardan-people-writes-v1';
const WRITE_TIMEOUT_MS = 30000;

export interface TreeSnapshotFile {
  version: 1;
  generatedAt: string;
  maxUpdatedAt: number;
  /** أحدث وقت خادم (sv) في الملف: يُطلب من Firestore فقط ما بعده */
  maxServerTime: string | null;
  people: PersonDoc[];
  meta: MetaDoc | null;
}

// ===== نسخة السحابة المعروفة (الأساس للمقارنة) =====
const baseline = new Map<string, PersonDoc>(); // docId -> آخر نسخة معروفة
let baselineMeta: MetaDoc | null = null;
// تعديلات المشرف المعلّقة: تُعرض عنده فوق نسخة السحابة، وتُقارن بها تعديلاته التالية
const overlay = new Map<string, PersonRecord>();
let overlayMeta: MetaRecord | null = null;
let reEmit: (() => void) | null = null;
let peopleLoaded = false; // وصل رد الخادم على اشتراك الأشخاص
let metaLoaded = false;
const loadedWaiters: Array<() => void> = [];
let inFlight: Promise<unknown> | null = null;
let rerunState: { state: FamilyState; deleted: string[] } | null = null;

function isBaselineReady() {
  return peopleLoaded && metaLoaded;
}
function markLoaded() {
  if (!isBaselineReady()) return;
  while (loadedWaiters.length) loadedWaiters.shift()!();
  // حفظ أُجّل لأن نسخة السحابة لم تكن جاهزة: يُرسل الآن تلقائياً
  if (rerunState && !inFlight) {
    const next = rerunState;
    rerunState = null;
    syncPeopleStateToCloud(next.state, next.deleted).catch((err) => console.warn('deferred tree save failed:', err?.code || err));
  }
}
function waitForBaseline(ms: number): Promise<boolean> {
  if (isBaselineReady()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), ms);
    loadedWaiters.push(() => {
      clearTimeout(t);
      resolve(true);
    });
  });
}

async function fetchSnapshotFile(): Promise<TreeSnapshotFile | null> {
  try {
    // no-cache: يتحقق من الموقع في كل زيارة (لا نسخة قديمة)، لكن إن لم يتغيّر الملف يرد الموقع «لم يتغيّر» (304) بدل تنزيله كاملاً
    const res = await fetch(SNAPSHOT_URL, { cache: 'no-cache' });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.version !== 1 || !Array.isArray(data.people)) return null;
    return data as TreeSnapshotFile;
  } catch {
    return null;
  }
}

/**
 * يشترك في الشجرة بالنظام الجديد. onUpdate يستقبل نفس شكل الاشتراك القديم.
 */
export function subscribeToPeopleState(
  onUpdate: (state: Partial<FamilyState>) => void,
  onError?: (err: any) => void
): () => void {
  let stopped = false;
  const unsubs: Array<() => void> = [];

  const emit = () => {
    if (stopped || baseline.size === 0) return;
    if (overlay.size === 0 && !overlayMeta) {
      onUpdate(decodeState(baseline.values(), baselineMeta));
      return;
    }
    const merged = new Map<string, PersonRecord>(baseline);
    for (const [id, rec] of overlay) merged.set(id, rec);
    onUpdate(decodeState(merged.values(), (overlayMeta as MetaDoc | null) || baselineMeta));
  };
  reEmit = emit;

  (async () => {
    const snap = await fetchSnapshotFile();
    if (stopped) return;
    let since = 0;
    if (snap) {
      for (const p of snap.people) {
        if (p && typeof p.k === 'string') baseline.set(personDocId(p.k), p);
      }
      if (snap.meta) baselineMeta = snap.meta;
      const t = snap.maxServerTime ? Date.parse(snap.maxServerTime) : NaN;
      if (Number.isFinite(t)) since = t;
      emit();
    }

    // الأشخاص الذين تغيّروا بعد الملف فقط، بوقت خادم Firebase (sv) لا بساعة الجهاز.
    // بدون ملف: الكل مرة واحدة.
    const q = since > 0 ? query(PEOPLE_COL, where('sv', '>', Timestamp.fromMillis(since))) : PEOPLE_COL;
    unsubs.push(
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (qs) => {
          for (const change of qs.docChanges()) {
            if (change.type === 'removed') continue; // لا نحذف مستندات؛ الحذف = سجل فارغ
            const data = change.doc.data() as PersonDoc;
            if (data && typeof data.k === 'string') baseline.set(change.doc.id, data);
          }
          if (!qs.metadata.fromCache && !peopleLoaded) {
            peopleLoaded = true;
            markLoaded();
          }
          emit();
        },
        (err) => onError?.(err)
      )
    );

    unsubs.push(
      onSnapshot(
        META_REF,
        { includeMetadataChanges: true },
        (ds) => {
          if (ds.exists()) baselineMeta = ds.data() as MetaDoc;
          if (!ds.metadata.fromCache && !metaLoaded) {
            metaLoaded = true;
            markLoaded();
          }
          emit();
        },
        (err) => onError?.(err)
      )
    );
  })();

  return () => {
    stopped = true;
    unsubs.forEach((u) => {
      try {
        u();
      } catch {
        /* تجاهل */
      }
    });
  };
}

// ===== الكتابة =====
function readWriteLog(now: number): number[] {
  try {
    const arr = JSON.parse(localStorage.getItem(WRITE_LOG_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((t: any) => typeof t === 'number' && now - t < 3600000) : [];
  } catch {
    return [];
  }
}
function appendWriteLog(now: number, count: number) {
  try {
    const list = readWriteLog(now);
    for (let i = 0; i < count; i++) list.push(now);
    localStorage.setItem(WRITE_LOG_KEY, JSON.stringify(list.slice(-MAX_DOC_WRITES_PER_HOUR - 5)));
  } catch {
    /* التخزين غير متاح */
  }
}

export interface PeopleDiff {
  changed: Array<{ id: string; record: PersonRecord }>;
  metaChanged: MetaRecord | null;
}

/** يحسب ما تغيّر بين الحالة المحلية ونسخة السحابة المعروفة. */
export function diffAgainstBaseline(
  state: FamilyState,
  recentlyDeletedPhotoKeys: Iterable<string>,
  known: Map<string, PersonRecord> = baseline,
  knownMeta: MetaRecord | null = baselineMeta
): PeopleDiff {
  const { people, meta } = encodeState(state, {
    previousOrder: (id) => known.get(id)?.mo ?? null,
    recentlyDeletedPhotoKeys
  });
  // نفس سلوك النظام القديم (setDoc مع merge):
  // - الصورة والتعديلات والأزواج والأم ووقت حذف الصورة: غيابها محلياً لا يحذفها من السحابة
  //   (الحذف الصريح للصورة يأتي من recentlyDeletedPhotoKeys بقيمة '').
  // - قائمة الأفراد المضافين وقائمة الإلغاء: كانت تُستبدل كاملة، فغياب الفرد = حذفه.
  const withCloudFallback = (rec: PersonRecord, prev: PersonRecord | undefined): PersonRecord =>
    prev
      ? {
          ...rec,
          ph: rec.ph ?? prev.ph,
          ov: rec.ov ?? prev.ov,
          sp: rec.sp ?? prev.sp,
          mt: rec.mt ?? prev.mt,
          dp: rec.dp ?? prev.dp,
          mo: rec.m ? rec.mo : null
        }
      : rec;

  const changed: PeopleDiff['changed'] = [];
  for (const [id, raw] of people) {
    const prev = known.get(id);
    const rec = withCloudFallback(raw, prev);
    if (!prev || recordSignature(prev) !== recordSignature(rec)) changed.push({ id, record: rec });
  }
  // من اختفى محلياً بالكامل: يُحذف سجل الفرد المضاف وعلامة الإلغاء فقط، ويبقى الباقي
  for (const [id, prev] of known) {
    if (people.has(id) || isEmptyRecord(prev) || (!prev.m && !prev.rm)) continue;
    changed.push({ id, record: { ...prev, m: null, mo: null, rm: false } });
  }
  const metaChanged = !knownMeta || metaSignature(knownMeta) !== metaSignature(meta) ? meta : null;
  return { changed, metaChanged };
}


/**
 * يحفظ التغييرات فقط. يعيد 'TIMEOUT_OR_BACKOFF' إن كان الاتصال بطيئاً (يكتمل في الخلفية).
 */
export async function syncPeopleStateToCloud(
  state: FamilyState,
  recentlyDeletedPhotoKeys: Iterable<string>
): Promise<void | 'TIMEOUT_OR_BACKOFF'> {
  const deleted = Array.from(recentlyDeletedPhotoKeys);
  if (!isBaselineReady()) {
    // لا نكتب قبل معرفة نسخة السحابة: ننتظر قليلاً ثم نؤجل
    rerunState = { state, deleted };
    const ready = await waitForBaseline(15000);
    if (!ready) return 'TIMEOUT_OR_BACKOFF';
    if (rerunState?.state !== state) return; // جاءت نسخة أحدث، ستُرسل هي
  }
  if (inFlight) {
    rerunState = { state, deleted };
    return;
  }
  rerunState = null;

  if (isModeratorMode() && !isTreeFullEditor()) {
    return submitModeratorChange(state, deleted);
  }

  // مشرف بصلاحية كاملة في الشجرة: الأشخاص يُكتبون مباشرة مثل المالك،
  // والمستند العام (الأرشيف، التواصل...) والصور المرفقة تبقى كما هي للمشرفين
  const treeEditor = isModeratorMode();
  const diff = treeEditor
    ? diffAgainstBaseline(state, deleted, baseline, overlayMeta || baselineMeta)
    : diffAgainstBaseline(state, deleted);
  const changed = diff.changed;
  let metaChanged = diff.metaChanged;
  if (treeEditor && (metaChanged || hasStashedAttachments())) {
    await submitTreeEditorExtras(metaChanged);
    metaChanged = null;
  }
  const total = changed.length + (metaChanged ? 1 : 0);
  if (total === 0) return;

  if (changed.length > MAX_DOCS_PER_SYNC) {
    const err: any = new Error(`Refusing to write ${changed.length} people in one save`);
    err.code = 'mass-change-guard';
    console.error('⛔ mass-change-guard:', changed.slice(0, 20).map((c) => c.record.k));
    throw err;
  }
  const now = Date.now();
  if (readWriteLog(now).length + total > MAX_DOC_WRITES_PER_HOUR) {
    const err: any = new Error('Local Firestore write cap reached');
    err.code = 'local-write-cap';
    throw err;
  }
  appendWriteLog(now, total);

  const batch = writeBatch(db);
  const previous = new Map<string, PersonDoc | undefined>();
  for (const { id, record } of changed) {
    const docData: PersonDoc = { ...record, updatedAt: now };
    previous.set(id, baseline.get(id));
    baseline.set(id, docData); // متفائل؛ يُعاد عند الفشل
    batch.set(doc(PEOPLE_COL, id), { ...docData, sv: serverTimestamp() });
  }
  const prevMeta = baselineMeta;
  if (metaChanged) {
    const metaData: MetaDoc = { ...metaChanged, updatedAt: now };
    baselineMeta = metaData;
    batch.set(META_REF, { ...metaData, sv: serverTimestamp() });
  }
  console.info(`☁️ tree_people write: ${changed.length} people${metaChanged ? ' + meta' : ''}`);

  const write = batch.commit();
  if (treeEditor) write.then(() => notifyModeratorDirectSave()).catch(() => {});
  const flight = write
    .catch((err) => {
      // فشل: نرجع الأساس حتى يُعاد الإرسال في الحفظ التالي
      for (const [id, prev] of previous) {
        if (prev) baseline.set(id, prev);
        else baseline.delete(id);
      }
      if (metaChanged) baselineMeta = prevMeta;
      console.warn('tree_people write failed:', err?.code || err);
    })
    .finally(() => {
      if (inFlight === flight) inFlight = null;
      if (rerunState) {
        const next = rerunState;
        rerunState = null;
        syncPeopleStateToCloud(next.state, next.deleted).catch(() => {});
      }
    });
  inFlight = flight;

  const result = await Promise.race([
    write.then(() => 'ok' as const),
    new Promise<'TIMEOUT_OR_BACKOFF'>((r) => setTimeout(() => r('TIMEOUT_OR_BACKOFF'), WRITE_TIMEOUT_MS))
  ]);
  if (result === 'TIMEOUT_OR_BACKOFF') return 'TIMEOUT_OR_BACKOFF';
}


// ===== المشرفون: الحفظ يصير «طلباً معلّقاً» بدل الكتابة في الشجرة =====
async function submitModeratorChange(state: FamilyState, deleted: string[]): Promise<void> {
  const known = new Map<string, PersonRecord>(baseline);
  for (const [id, rec] of overlay) known.set(id, rec);
  const knownMeta = overlayMeta || baselineMeta;
  const diff = diffAgainstBaseline(state, deleted, known, knownMeta);
  let changed = diff.changed;
  const metaChanged = diff.metaChanged;
  if (changed.length === 0 && !metaChanged && !hasStashedAttachments()) return;
  if (changed.length > MAX_DOCS_PER_SYNC) {
    const err: any = new Error(`Refusing to submit ${changed.length} people in one save`);
    err.code = 'mass-change-guard';
    throw err;
  }
  // «أعلام العائلة» (الأعلام وصور الذكريات) تُنشر مباشرة، وباقي المستند العام يمر بالمراجعة
  let pendingMeta: MetaRecord | null = metaChanged;
  if (metaChanged) {
    const split = splitModeratorMeta(knownMeta, metaChanged);
    pendingMeta = split.pending;
    if (split.direct) await writeModeratorDirectMeta(knownMeta, split.direct);
  }
  // سجل الراحلين (بيانات الوفاة والقبر فقط) يُنشر مباشرة، وباقي تعديلات الأشخاص للمراجعة
  const graveOnly = changed.filter(({ id, record }) => isGraveOnlyChange(known.get(id), record) && baseline.has(id));
  if (graveOnly.length) {
    await writeModeratorGraveRecords(graveOnly.map(({ id, record }) => ({ id, before: known.get(id)!, after: record })));
    const direct = new Set(graveOnly.map((g) => g.id));
    changed = changed.filter((c) => !direct.has(c.id));
  }
  if (changed.length === 0 && !pendingMeta && !hasStashedAttachments()) return;
  const people = changed.map(({ id, record }) => ({ id, before: baseline.get(id) || null, after: record }));
  const meta = pendingMeta ? { before: baselineMeta, after: pendingMeta } : null;
  const attachments = takeAttachments();
  // نسجّلها فوراً عند المشرف حتى لا تتكرر في الحفظ التالي
  for (const { id, record } of changed) overlay.set(id, record);
  if (pendingMeta) overlayMeta = pendingMeta;
  await submitPendingChange({ people, meta, attachments });
}

/** المشرف بصلاحية الشجرة: المستند العام والصور المرفقة تسلك طريق المشرفين المعتاد */
async function submitTreeEditorExtras(metaChanged: MetaRecord | null): Promise<void> {
  const knownMeta = overlayMeta || baselineMeta;
  let pendingMeta: MetaRecord | null = metaChanged;
  if (metaChanged) {
    const split = splitModeratorMeta(knownMeta, metaChanged);
    pendingMeta = split.pending;
    if (split.direct) await writeModeratorDirectMeta(knownMeta, split.direct);
  }
  if (!pendingMeta && !hasStashedAttachments()) return;
  const attachments = takeAttachments();
  if (pendingMeta) overlayMeta = pendingMeta;
  await submitPendingChange({ people: [], meta: pendingMeta ? { before: baselineMeta, after: pendingMeta } : null, attachments });
}

/** المشرف: يكتب تعديلات سجل الراحلين مباشرة فوق نسخة السحابة الحالية لكل شخص. */
async function writeModeratorGraveRecords(items: Array<{ id: string; before: PersonRecord; after: PersonRecord }>): Promise<void> {
  const now = Date.now();
  const batch = writeBatch(db);
  const prev = new Map<string, PersonDoc | undefined>();
  for (const { id, before, after } of items) {
    const cloud = baseline.get(id);
    if (!cloud) continue;
    const merged = applyGraveChange(cloud, before, after);
    const docData: PersonDoc = { ...merged, updatedAt: now };
    prev.set(id, cloud);
    baseline.set(id, docData);
    if (overlay.has(id)) overlay.set(id, applyGraveChange(overlay.get(id)!, before, after));
    batch.set(doc(PEOPLE_COL, id), { ...docData, sv: serverTimestamp() });
  }
  try {
    await batch.commit();
    notifyModeratorDirectSave();
  } catch (err) {
    for (const [id, d] of prev) if (d) baseline.set(id, d);
    throw err;
  }
}

/** يكتب الجزء المباشر فوق نسخة السحابة الحالية (دمج ثلاثي، فلا يضيع ما عدّله غيره). */
async function writeModeratorDirectMeta(before: MetaRecord | null, direct: MetaRecord): Promise<void> {
  const now = Date.now();
  const merged = mergeMetaEdit(baselineMeta, before, direct);
  const metaData: MetaDoc = { ...merged, updatedAt: now };
  const prev = baselineMeta;
  baselineMeta = metaData;
  if (overlayMeta) overlayMeta = mergeMetaEdit(overlayMeta, before, direct);
  try {
    await setDoc(META_REF, { ...metaData, sv: serverTimestamp() });
    notifyModeratorDirectSave();
  } catch (err) {
    baselineMeta = prev;
    throw err;
  }
}

/** طلبات المشرف المعلّقة (من اشتراكه) تُعرض فوق نسخة السحابة. المقبولة والمرفوضة تُزال. */
export function setModeratorPending(changes: PendingChange[]): void {
  overlay.clear();
  overlayMeta = null;
  const pending = changes.filter((c) => c.status === 'pending').sort((a, b) => a.createdAt - b.createdAt);
  for (const ch of pending) {
    for (const p of ch.people) overlay.set(p.id, p.after);
    if (ch.meta?.after) overlayMeta = ch.meta.after;
  }
  reEmit?.();
}

export function clearModeratorOverlay(): void {
  overlay.clear();
  overlayMeta = null;
  reEmit?.();
}

// ===== المالك: الموافقة على طلب =====
export interface ApplyResult {
  applied: boolean;
  conflicts: Array<{ id: string; k: string }>;
}

const EMPTY_RECORD_SIG = (k: string) =>
  recordSignature({ k, m: null, mo: null, ph: null, ov: null, sp: null, mt: null, rm: false, dp: null });

/** يكشف التعارض: هل تغيّر الشخص في السحابة بعد أن عدّله المشرف؟ */
export function findConflicts(change: PendingChange): Array<{ id: string; k: string }> {
  const out: Array<{ id: string; k: string }> = [];
  for (const p of change.people) {
    const now = baseline.get(p.id);
    const nowSig = now ? recordSignature(now) : EMPTY_RECORD_SIG(p.after.k);
    const beforeSig = p.before ? recordSignature(p.before) : EMPTY_RECORD_SIG(p.after.k);
    if (nowSig !== beforeSig) out.push({ id: p.id, k: p.after.k });
  }
  return out;
}

/** ينشر طلب المشرف: الأشخاص والمستند العام والمرفقات وتحديث حالة الطلب، في دفعة واحدة. */
export async function applyPendingChange(change: PendingChange, force = false): Promise<ApplyResult> {
  const blocked = blockedParts(change, personDocId);
  if (blocked.length) {
    const err: any = new Error(`الطلب يحوي أجزاء لا يحق للمشرف طلبها، فلم يُنفَّذ شيء منه: ${blocked.slice(0, 3).join('، ')}`);
    err.code = 'blocked-parts';
    throw err;
  }
  if (!isBaselineReady()) {
    const ready = await waitForBaseline(15000);
    if (!ready) throw new Error('لم تكتمل قراءة الشجرة بعد، حاول بعد لحظات');
  }
  const conflicts = findConflicts(change);
  if (conflicts.length && !force) return { applied: false, conflicts };
  const role = getAdminRole();
  const now = Date.now();
  const batch = writeBatch(db);
  for (const p of change.people) {
    const docData: PersonDoc = { ...p.after, updatedAt: now };
    baseline.set(p.id, docData);
    batch.set(doc(PEOPLE_COL, p.id), { ...docData, sv: serverTimestamp() });
  }
  if (change.meta?.after) {
    // ندمج ما غيّره المشرف وحده فوق المستند الحالي، حتى لا يرجع ما عُدّل بعد طلبه
    const merged = mergeMetaEdit(baselineMeta, change.meta.before, change.meta.after);
    const metaData: MetaDoc = { ...merged, updatedAt: now };
    baselineMeta = metaData;
    batch.set(META_REF, { ...metaData, sv: serverTimestamp() });
    // بيانات التواصل تُقرأ في الموقع من مستندها الخاص، فيُحدَّث معه وإلا بقي القديم ظاهراً
    if (JSON.stringify(change.meta.before?.contactInfo ?? null) !== JSON.stringify(change.meta.after.contactInfo ?? null) && merged.contactInfo) {
      batch.set(doc(db, 'settings', 'contactInfo'), { ...merged.contactInfo, updatedAt: now }, { merge: true });
    }
  }
  for (const a of change.attachments || []) {
    const ref = doc(db, a.collection, a.key);
    if (a.op === 'delete') {
      batch.delete(ref);
    } else if (a.collection === 'settings' && a.key === 'familyNews') {
      const snap = await getDoc(ref);
      const current = snap.exists() && Array.isArray(snap.data().items) ? snap.data().items : [];
      const before = Array.isArray(a.before) ? a.before : [];
      const after = Array.isArray(a.data?.items) ? (a.data!.items as unknown[]) : [];
      batch.set(ref, { items: mergeNewsEdit(current, before, after), updatedAt: now });
    } else {
      batch.set(ref, { ...(a.data || {}), updatedAt: now }, { merge: !!a.merge });
    }
  }
  batch.update(doc(db, PENDING_COLLECTION, change.id), {
    status: 'approved',
    reviewedBy: role.uid,
    reviewedByName: role.name || 'المدير العام',
    reviewedAt: now,
    reviewNote: null,
    attachments: stripAttachmentImages(change.attachments)
  });
  await batch.commit();
  return { applied: true, conflicts };
}

/** دمج ثلاثي لعناصر لها id: ما أضافه/عدّله المشرف يُكتب، وما حذفه يُحذف، والباقي من الحالي. */
function mergeById<T extends { id: string }>(current: T[] | undefined, before: T[] | undefined, after: T[] | undefined): T[] {
  const cur = Array.isArray(current) ? current : [];
  const b = new Map((Array.isArray(before) ? before : []).map((i) => [i.id, i]));
  const a = Array.isArray(after) ? after : [];
  const aIds = new Set(a.map((i) => i.id));
  const out = new Map(cur.map((i) => [i.id, i]));
  for (const item of a) if (JSON.stringify(b.get(item.id)) !== JSON.stringify(item)) out.set(item.id, item);
  for (const id of b.keys()) if (!aIds.has(id)) out.delete(id);
  // الترتيب: ترتيب الحالي ثم الجديد
  const order = [...cur.map((i) => i.id), ...a.map((i) => i.id)];
  const seen = new Set<string>();
  const list: T[] = [];
  for (const id of order) if (!seen.has(id) && out.has(id)) { seen.add(id); list.push(out.get(id)!); }
  return list;
}

function mergeMetaEdit(current: MetaRecord | null, before: MetaRecord | null, after: MetaRecord): MetaRecord {
  if (!current) return after;
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  const out: MetaRecord = { ...current };
  if (!same(before?.archivalPhotos, after.archivalPhotos))
    out.archivalPhotos = mergeById(current.archivalPhotos, before?.archivalPhotos, after.archivalPhotos);
  if (!same(before?.notableFigures, after.notableFigures))
    out.notableFigures = mergeById(current.notableFigures, before?.notableFigures, after.notableFigures);
  if (!same(before?.deletedArchivalIds, after.deletedArchivalIds))
    out.deletedArchivalIds = { ...(current.deletedArchivalIds || {}), ...(after.deletedArchivalIds || {}) };
  if (!same(before?.contactInfo, after.contactInfo)) out.contactInfo = after.contactInfo;
  // خصوصية النساء لا يغيّرها إلا المشرف العام
  return out;
}

/** نسخة السحابة الحالية لشخص (للمراجعة). */
export function getCloudRecord(id: string): PersonRecord | null {
  return baseline.get(id) || null;
}

// ===== الترحيل (مرة واحدة، للمشرف) =====
export interface MigrationResult {
  people: number;
  members: number;
  batches: number;
  alreadyMigrated: boolean;
}

/** هل في المجموعة الجديدة بيانات؟ (قراءة واحدة) */
export async function isPeopleCollectionPopulated(): Promise<boolean> {
  const qs = await getDocsFromServer(query(PEOPLE_COL, limit(1)));
  return !qs.empty;
}

/**
 * ينسخ المستند القديم family_tree/state كما هو في الخادم (وليس النسخة المحلية) إلى
 * tree_people + family_tree/meta. لا يحذف ولا يعدّل المستند القديم.
 */
export async function migrateLegacyStateToPeople(
  onProgress?: (done: number, total: number) => void
): Promise<MigrationResult> {
  if (await isPeopleCollectionPopulated()) {
    return { people: 0, members: 0, batches: 0, alreadyMigrated: true };
  }
  const snap = await getDocFromServer(LEGACY_STATE_REF);
  if (!snap.exists()) throw new Error('المستند القديم family_tree/state غير موجود');
  const legacy = snap.data() as FamilyState;
  const members = Array.isArray(legacy.members) ? legacy.members : [];
  if (members.length < 100) throw new Error(`عدد الأفراد في المستند القديم ${members.length} فقط، أُلغي الترحيل`);

  const { people, meta } = encodeState(legacy);
  const now = Date.now();
  const entries = Array.from(people.entries());
  const BATCH = 400;
  let batches = 0;
  for (let i = 0; i < entries.length; i += BATCH) {
    const batch = writeBatch(db);
    for (const [id, rec] of entries.slice(i, i + BATCH)) {
      batch.set(doc(PEOPLE_COL, id), { ...rec, updatedAt: now, sv: serverTimestamp() });
    }
    await batch.commit();
    batches++;
    onProgress?.(Math.min(i + BATCH, entries.length), entries.length);
  }
  await setDoc(META_REF, { ...meta, updatedAt: now, sv: serverTimestamp() });
  // لا يُحسب الترحيل ضمن حد الساعة، وإلا مُنع المشرف من الحفظ ساعة كاملة بعده
  return { people: entries.length, members: members.length, batches, alreadyMigrated: false };
}
