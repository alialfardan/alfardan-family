/**
 * ختمة القرآن لروح متوفى — الإصدار الثاني (V2).
 *
 * البنية:
 *  - khatmas/{id}: المستند الرئيسي (المتوفى، الحالة، رقم الختمة، السجل) + «ملخص» العرض:
 *      sg: نص من 680 حرفاً، لكل مقطع '1' إذا قُرئ في الختمة الحالية (src/khatma/segments.ts).
 *      rs: الحجوزات القائمة { رقم الحجز: { u: هوية القارئ، t: وقت الحجز (الخادم)، s: المقاطع مختصرة } }.
 *  - khatmas/{id}/rounds/{round}/segs/{seg}: «الحقيقة» لكل مقطع في كل ختمة:
 *      { s: 'r' محجوز | 'd' مقروء، u: هوية القارئ، t: وقت الخادم، rid: رقم الحجز }.
 *      القواعد تفرض: لا يُحجز مقطع إلا إن كان متاحاً أو انتهى حجزه، ولا يُتمّه أو يلغيه إلا صاحبه،
 *      والمقروء نهائي لا يُعدَّل ولا يُحذف، ووقت الحجز وانتهاؤه (48 ساعة) من ساعة الخادم.
 *  - khatma_person/{personKey}: فهرس يمنع إنشاء ختمتين لشخص واحد.
 *  - khatma_logs/{auto}: سجل الإجراءات الإدارية.
 *
 * الزائر يشارك بلا كلمة مرور: يُعطى هوية مجهولة من Firebase عند أول حجز (تبقى على جهازه)،
 * ولا تمنحه هذه الهوية أي صلاحية إدارية (App.tsx يتجاهل الحسابات المجهولة).
 *
 * الإصدار الأول (rd لكل صفحة، res بمعرّف جهاز) يُقرأ ويُعرض، ويرقّيه المشرف بزر واحد (upgradeKhatmaV1)
 * دون حذف حقوله القديمة، فيبقى الرجوع ممكناً والروابط القديمة كما هي.
 */
import {
  Timestamp,
  addDoc,
  collection,
  getCountFromServer,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { auth, db } from '../firebase/config';
import { SEG_COUNT, packSegs, pagesOfSegs, sgFromPages, unpackSegs, donePages } from './segments';

export const KHATMA_COL = 'khatmas';
/**
 * الختمة القرآنية الجماعية (V3): مستند واحد ثابت المعرّف لكل الزوار، رابطه العام /k.
 * يستعمل نظام الجولات والمقاطع نفسه؛ رقم الجولة = رقم الختمة. الختمات الفردية السابقة تبقى أرشيفاً.
 */
export const COLLECTIVE_ID = 'collective';
export const RESERVE_MS = 48 * 3600 * 1000;
/** سماح لفرق ساعة الجهاز: حجز وقته أبعد من هذا في المستقبل مزوّر (وقت الخادم لا يسبق) ولا يُعتدّ به */
export const CLOCK_SKEW_MS = 24 * 3600 * 1000;
/** أقصى عدد حجوزات قائمة للقارئ الواحد في الختمة الواحدة */
export const MAX_DEVICE_RESERVATIONS = 3;
/** أقصى عدد صفحات في الحجز الواحد (جزءان تقريباً) */
export const MAX_RESERVE_PAGES = 45;
/** تنبيه قرب انتهاء الحجز */
export const WARN_BEFORE_MS = 3 * 3600 * 1000;

export const ZEROS = '0'.repeat(SEG_COUNT);
export const ONES = '1'.repeat(SEG_COUNT);

export interface Reservation {
  u: string; // هوية القارئ
  t: number; // وقت الحجز (ملّي ثانية)
  s: number[]; // المقاطع مختصرة [من، إلى، ...]
}

export interface KhatmaInfo {
  deathDate?: string | null;
  deathYear?: number | null;
  burialPlace?: string | null;
  mapUrl?: string | null;
  photoUrl?: string | null;
  graveUrl?: string | null;
}

export interface KhatmaRound {
  round: number;
  at: number | null; // تاريخ الاكتمال (null: أُعيد بدؤها قبل الاكتمال)
  readers: number; // مشاركات القراءة في تلك الختمة
}

export interface Khatma {
  id: string;
  v: 1 | 2;
  personKey: string;
  name: string;
  female: boolean;
  status: 'open' | 'done' | 'closed';
  sg: string;
  rs: Record<string, Reservation>;
  readers: number;
  round: number;
  doneCount: number;
  doneAt?: number | null;
  createdAt?: number | null;
  firstReadAt?: number | null;
  lastReadAt?: number | null;
  listed: boolean;
  hist: KhatmaRound[];
  info: KhatmaInfo;
  kind: 'collective' | 'person';
  roundStartedAt?: number | null;
  archived: boolean;
}

export class KhatmaError extends Error {}

const tsMillis = (v: any): number | null => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null);

function decodeRes(raw: any, v: 1 | 2): Record<string, Reservation> {
  const out: Record<string, Reservation> = {};
  if (v !== 2 || !raw || typeof raw !== 'object') return out; // حجوزات الإصدار الأول مؤقتة بمعرّف جهاز: لا تُنقل
  for (const [k, x] of Object.entries<any>(raw)) {
    // وقت الحجز الجديد يصل من الخادم بعد لحظة؛ نعدّه «الآن» حتى يصل
    const t = tsMillis(x?.t) ?? (x && x.t === null ? Date.now() : null);
    if (x && typeof x.u === 'string' && t && Array.isArray(x.s)) out[k] = { u: x.u, t, s: x.s.map(Number) };
  }
  return out;
}

export function decodeKhatma(id: string, data: any): Khatma {
  const v: 1 | 2 = data?.v === 2 ? 2 : 1;
  let sg = typeof data?.sg === 'string' && data.sg.length === SEG_COUNT ? data.sg : null;
  if (!sg) sg = typeof data?.rd === 'string' && data.rd.length === 604 ? sgFromPages(data.rd) : ZEROS;
  const hist: KhatmaRound[] = Array.isArray(data?.hist)
    ? data.hist.map((h: any) => ({ round: Number(h?.round || 0), at: tsMillis(h?.at), readers: Number(h?.readers || 0) })).filter((h: KhatmaRound) => h.round > 0)
    : [];
  return {
    id,
    v,
    personKey: String(data?.personKey || ''),
    name: String(data?.name || ''),
    female: !!data?.female,
    status: data?.status === 'done' || data?.status === 'closed' ? data.status : 'open',
    sg,
    rs: decodeRes(data?.rs, v),
    readers: Number(data?.readers || 0),
    round: Number(data?.round || 1),
    doneCount: Number(data?.doneCount || 0),
    doneAt: tsMillis(data?.doneAt),
    createdAt: tsMillis(data?.createdAt),
    firstReadAt: tsMillis(data?.firstReadAt),
    lastReadAt: tsMillis(data?.lastReadAt) ?? tsMillis(data?.updatedAt),
    // الإصدار الأول: يظهر في صفحة المتابعة إن كانت فيه قراءة فعلية
    listed: data?.listed === true || (v === 1 && sg.includes('1')),
    hist,
    info: data?.info && typeof data.info === 'object' ? data.info : {},
    kind: data?.kind === 'collective' || id === COLLECTIVE_ID ? 'collective' : 'person',
    roundStartedAt: tsMillis(data?.roundStartedAt) ?? tsMillis(data?.createdAt),
    archived: data?.archived === true
  };
}

// ===== الهوية =====
/** هوية القارئ الحالية إن وُجدت (دون إنشاء هوية جديدة) */
export function currentUid(): string | null {
  return auth.currentUser?.uid || null;
}

/** هوية القارئ: الحساب المسجَّل (مشرف) أو هوية مجهولة تُنشأ عند أول مشاركة وتبقى على الجهاز */
export async function ensureReaderUid(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid;
  try {
    const cred = await signInAnonymously(auth);
    return cred.user.uid;
  } catch {
    throw new KhatmaError('تعذّر تجهيز المشاركة الآن. تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.');
  }
}

// ===== الحالات =====
/** الحجوزات التي لم تنتهِ مدتها */
export function activeReservations(k: Pick<Khatma, 'rs'>, now = Date.now()): Array<[string, Reservation]> {
  return Object.entries(k.rs || {}).filter(([, r]) => now - r.t < RESERVE_MS && r.t - now < CLOCK_SKEW_MS);
}

export type SegMarkV = 'free' | 'read' | 'mine' | 'other';

/** حالة كل مقطع للعرض */
export function segMarks(k: Khatma, me: string | null, now = Date.now()): SegMarkV[] {
  const out: SegMarkV[] = Array.from({ length: SEG_COUNT }, (_, i) => (k.sg[i] === '1' ? 'read' : 'free'));
  for (const [, r] of activeReservations(k, now)) {
    const mine = !!me && r.u === me;
    for (const i of unpackSegs(r.s)) if (out[i] === 'free') out[i] = mine ? 'mine' : 'other';
  }
  return out;
}

export const readSegCount = (k: Pick<Khatma, 'sg'>) => {
  let n = 0;
  for (let i = 0; i < SEG_COUNT; i++) if (k.sg[i] === '1') n++;
  return n;
};
/** عدد الصفحات المكتملة (كل مقاطعها مقروءة) */
export const readCount = (k: Pick<Khatma, 'sg'>) => donePages(k.sg);

// ===== القراءة =====
const mainRef = (id: string) => doc(db, KHATMA_COL, id);
const segRef = (id: string, round: number, seg: number) => doc(db, KHATMA_COL, id, 'rounds', String(round), 'segs', String(seg));

export function subscribeKhatma(id: string, cb: (k: Khatma | null) => void, onError?: (e: unknown) => void): Unsubscribe {
  return onSnapshot(
    mainRef(id),
    (snap) => cb(snap.exists() ? decodeKhatma(snap.id, snap.data()) : null),
    (e) => onError?.(e)
  );
}

/**
 * الختمات التي فيها قراءة مؤكدة (لصفحة المتابعة العامة):
 * listed == true (الإصدار الثاني بعد أول قراءة) + readers > 0 (يشمل ختمات الإصدار الأول التي فيها قراءات).
 */
export function subscribeListedKhatmas(cb: (list: Khatma[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  const a = new Map<string, Khatma>();
  const b = new Map<string, Khatma>();
  let ready = 0;
  const emit = () => {
    if (ready !== 3) return;
    const all = new Map([...b, ...a]);
    cb(Array.from(all.values()).filter((k) => k.listed));
  };
  const u1 = onSnapshot(
    query(collection(db, KHATMA_COL), where('listed', '==', true)),
    (qs) => {
      a.clear();
      qs.docs.forEach((d) => a.set(d.id, decodeKhatma(d.id, d.data())));
      ready |= 1;
      emit();
    },
    (e) => onError?.(e)
  );
  const u2 = onSnapshot(
    query(collection(db, KHATMA_COL), where('readers', '>', 0)),
    (qs) => {
      b.clear();
      qs.docs.forEach((d) => b.set(d.id, decodeKhatma(d.id, d.data())));
      ready |= 2;
      emit();
    },
    (e) => onError?.(e)
  );
  return () => {
    u1();
    u2();
  };
}

/** للمشرف: كل الختمات (بما فيها التي لم تبدأ قراءتها، والإصدار الأول) */
export async function listAllKhatmas(): Promise<Khatma[]> {
  const qs = await getDocs(query(collection(db, KHATMA_COL), limit(300)));
  return qs.docs.map((d) => decodeKhatma(d.id, d.data()));
}

/** للمشرف: ختمة الشخص إن وُجدت (قراءة واحدة عند الضغط على الزر فقط) */
export async function findKhatmaForPerson(personKey: string): Promise<Khatma | null> {
  const snap = await getDocs(query(collection(db, KHATMA_COL), where('personKey', '==', personKey), limit(1)));
  const d = snap.docs[0];
  return d ? decodeKhatma(d.id, d.data()) : null;
}

function randomId(n: number): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

const shortStr = (v: unknown, max = 600): string | null => (typeof v === 'string' && v && v.length <= max && !v.startsWith('data:') ? v : null);
const resOut = (r: Reservation) => ({ u: r.u, t: Timestamp.fromMillis(r.t), s: r.s });

// ===== الزائر: الحجز والإتمام والإلغاء =====

/**
 * يحجز المقاطع المتاحة من المطلوبة (معاملة ذرية): يقرأ مستند كل مقطع، ويحجز المتاح أو المنتهي حجزه فقط.
 * إن سبق غيرُه إلى مقطع في اللحظة نفسها أُعيدت المعاملة أو رُفضت كلها، فلا يُحجز مقطع لقارئين.
 */
export async function reserveSegs(id: string, wanted: number[]): Promise<{ rid: string; segs: number[] }> {
  const uid = await ensureReaderUid();
  const rid = randomId(10);
  let taken: number[] = [];
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(id));
    if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
    const k = decodeKhatma(id, snap.data());
    if (k.v !== 2) throw new KhatmaError('هذه الختمة قيد التحديث. حاول بعد قليل.');
    if (k.status !== 'open') throw new KhatmaError(k.status === 'done' ? 'اكتملت هذه الختمة، جزاكم الله خيراً.' : 'هذه الختمة موقوفة مؤقتاً.');
    const now = Date.now();
    const active = activeReservations(k, now);
    if (active.filter(([, r]) => r.u === uid).length >= MAX_DEVICE_RESERVATIONS) {
      throw new KhatmaError(`لديك ${MAX_DEVICE_RESERVATIONS} قراءات محجوزة لم تُتمّ بعد. أتمّ إحداها أو ألغِها أولاً.`);
    }
    const marks = segMarks(k, uid, now);
    const candidates = Array.from(new Set(wanted)).filter((i) => Number.isInteger(i) && i >= 0 && i < SEG_COUNT && marks[i] === 'free').sort((a, b) => a - b);
    if (!candidates.length) throw new KhatmaError('سبقك غيرك إلى هذا الاختيار، أو قُرئ من قبل. اختر غيره.');
    if (pagesOfSegs(candidates).length > MAX_RESERVE_PAGES) throw new KhatmaError(`الحد في الحجز الواحد ${MAX_RESERVE_PAGES} صفحة (جزءان تقريباً).`);
    // الحقيقة: مستند كل مقطع
    const refs = candidates.map((i) => segRef(id, k.round, i));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const ok: number[] = [];
    snaps.forEach((s, x) => {
      if (!s.exists()) return void ok.push(candidates[x]);
      const d = s.data();
      const t = tsMillis(d?.t) || 0;
      if (d?.s === 'r' && now - t >= RESERVE_MS) ok.push(candidates[x]);
    });
    if (ok.length !== candidates.length) throw new KhatmaError('سبقك غيرك إلى بعض هذا الاختيار قبل لحظات. اختر مرة أخرى.');
    ok.forEach((i, x) => tx.set(refs[x], { s: 'r', u: uid, t: serverTimestamp(), rid }));
    // الملخص: إضافة الحجز وتنظيف المنتهي
    const rs: Record<string, any> = {};
    for (const [key, r] of active) rs[key] = resOut(r);
    rs[rid] = { u: uid, t: serverTimestamp(), s: packSegs(ok) };
    tx.update(mainRef(id), { rs, updatedAt: serverTimestamp() });
    taken = ok;
  });
  return { rid, segs: taken };
}

export interface CompleteResult {
  finished: boolean; // اكتملت الختمة بهذه القراءة
  recorded: number; // عدد المقاطع المسجَّلة الآن
  already: boolean; // سُجّلت من قبل (إعادة إرسال)
}

/**
 * أتممتُ القراءة: تُسجَّل المقاطع المقروءة (كلها أو بعضها) ويُلغى الباقي من الحجز فيعود متاحاً.
 * آمنة عند إعادة الإرسال: ما سُجّل لا يُسجَّل مرتين.
 */
export async function completeReservation(id: string, rid: string, onlySegs?: number[], expectedRound?: number): Promise<CompleteResult> {
  const uid = await ensureReaderUid();
  let result: CompleteResult = { finished: false, recorded: 0, already: false };
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(id));
    if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
    const raw = snap.data();
    const k = decodeKhatma(id, raw);
    // حجز من ختمة سابقة لا يُؤكَّد في الختمة الجديدة
    if (expectedRound !== undefined && expectedRound !== k.round) throw new KhatmaError('بدأت ختمة جديدة بعد حجزك، فلم يُسجَّل هذا الحجز. اختر من الختمة الحالية.');
    const r = k.rs[rid];
    if (!r) {
      result = { finished: k.status === 'done', recorded: 0, already: true };
      return;
    }
    if (r.u !== uid) throw new KhatmaError('هذه القراءة محجوزة لقارئ آخر.');
    if (k.status !== 'open') throw new KhatmaError('هذه الختمة لم تعد مفتوحة.');
    const segs = unpackSegs(r.s);
    const want = new Set(onlySegs && onlySegs.length ? onlySegs : segs);
    const refs = segs.map((i) => segRef(id, k.round, i));
    const snaps = await Promise.all(refs.map((x) => tx.get(x)));
    const chars = k.sg.split('');
    let recorded = 0;
    snaps.forEach((s, x) => {
      const d = s.exists() ? s.data() : null;
      const i = segs[x];
      if (!d || d.s !== 'r' || d.u !== uid) return; // أخذه غيره بعد انتهاء المدة، أو سُجّل من قبل
      if (want.has(i)) {
        tx.update(refs[x], { s: 'd', u: uid, t: serverTimestamp(), rid: d.rid });
        chars[i] = '1';
        recorded++;
      } else tx.delete(refs[x]); // غير المقروء يعود متاحاً
    });
    const sg = chars.join('');
    const rs: Record<string, any> = {};
    for (const [key, x] of activeReservations(k)) if (key !== rid) rs[key] = resOut(x);
    const patch: Record<string, unknown> = { sg, rs, updatedAt: serverTimestamp() };
    if (recorded > 0) {
      patch.readers = k.readers + 1;
      patch.lastReadAt = serverTimestamp();
      if (raw?.listed !== true) patch.listed = true;
      if (!raw?.firstReadAt) patch.firstReadAt = serverTimestamp();
    }
    const finished = sg === ONES;
    if (finished) {
      patch.status = 'done';
      patch.doneCount = k.doneCount + 1;
      patch.doneAt = serverTimestamp();
      patch.hist = [...k.hist.map((h) => ({ round: h.round, at: h.at ? Timestamp.fromMillis(h.at) : null, readers: h.readers })), { round: k.round, at: Timestamp.now(), readers: k.readers + 1 }];
    }
    tx.update(mainRef(id), patch);
    result = { finished, recorded, already: false };
  });
  return result;
}

/** إلغاء حجزي: تعود صفحاته متاحة لغيري */
export async function cancelReservation(id: string, rid: string): Promise<void> {
  const uid = await ensureReaderUid();
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(id));
    if (!snap.exists()) return;
    const k = decodeKhatma(id, snap.data());
    const r = k.rs[rid];
    if (!r) return;
    if (r.u !== uid) throw new KhatmaError('لا يمكن إلغاء حجز قارئ آخر.');
    const segs = unpackSegs(r.s);
    const refs = segs.map((i) => segRef(id, k.round, i));
    const snaps = await Promise.all(refs.map((x) => tx.get(x)));
    snaps.forEach((s, x) => {
      const d = s.exists() ? s.data() : null;
      if (d && d.s === 'r' && d.u === uid) tx.delete(refs[x]);
    });
    const rs: Record<string, any> = {};
    for (const [key, x] of activeReservations(k)) if (key !== rid) rs[key] = resOut(x);
    tx.update(mainRef(id), { rs, updatedAt: serverTimestamp() });
  });
}

// ===== المشرف =====
async function logAdmin(action: string, khatmaId: string, details: Record<string, unknown> = {}): Promise<void> {
  try {
    await addDoc(collection(db, 'khatma_logs'), { by: auth.currentUser?.uid || null, action, khatma: khatmaId, details, at: serverTimestamp() });
  } catch {
    /* السجل لا يوقف الإجراء */
  }
}

/** إنشاء ختمة لشخص (مرة واحدة لكل شخص: فهرس khatma_person يمنع التكرار المتزامن) */
export async function createKhatma(personKey: string, name: string, female: boolean, uid: string | null, info: KhatmaInfo = {}): Promise<string> {
  const existing = await findKhatmaForPerson(personKey).catch(() => null);
  if (existing) return existing.id;
  const newId = randomId(10);
  let id = newId;
  // معاملة على فهرس الشخص: لو ضغط مشرفان معاً تُعاد معاملة الثاني فيجد ختمة الأول
  await runTransaction(db, async (tx) => {
    const idxRef = doc(db, 'khatma_person', personKey);
    const idx = await tx.get(idxRef);
    const other = idx.exists() ? String(idx.data()?.id || '') : '';
    if (other) {
      id = other;
      return;
    }
    id = newId;
    tx.set(idxRef, { id: newId, at: serverTimestamp() });
    tx.set(mainRef(newId), {
      v: 2,
      personKey,
      name,
      female,
      info: {
        deathDate: shortStr(info.deathDate, 40),
        deathYear: typeof info.deathYear === 'number' ? info.deathYear : null,
        burialPlace: shortStr(info.burialPlace, 200),
        mapUrl: shortStr(info.mapUrl),
        photoUrl: shortStr(info.photoUrl),
        graveUrl: shortStr(info.graveUrl)
      },
      status: 'open',
      sg: ZEROS,
      rs: {},
      readers: 0,
      round: 1,
      doneCount: 0,
      hist: [],
      listed: false,
      createdAt: serverTimestamp(),
      createdBy: uid || null,
      updatedAt: serverTimestamp()
    });
  });
  if (id === newId) void logAdmin('create', id, { personKey });
  return id;
}

/** ختمة جديدة بالرابط نفسه بعد الاكتمال (أو إعادة البدء بتأكيد). السابقة تبقى في السجل ومستنداتها محفوظة. */
export async function startNewRound(id: string, force = false): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(id));
    if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
    const k = decodeKhatma(id, snap.data());
    if (k.status !== 'done' && !force) throw new KhatmaError('الختمة الحالية لم تكتمل بعد، أو بدأ غيرك ختمة جديدة قبل لحظات.');
    const hist = k.hist.map((h) => ({ round: h.round, at: h.at ? Timestamp.fromMillis(h.at) : null, readers: h.readers }));
    if (k.status !== 'done' && readSegCount(k) > 0) hist.push({ round: k.round, at: null, readers: k.readers }); // أُعيد بدؤها: تُحفظ في السجل غير مكتملة
    tx.update(mainRef(id), { v: 2, status: 'open', sg: ZEROS, rs: {}, readers: 0, round: k.round + 1, doneAt: null, hist, roundStartedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  void logAdmin(force ? 'reset' : 'new-round', id);
}

export async function setKhatmaClosed(id: string, closed: boolean): Promise<void> {
  await runTransaction(db, async (tx) => {
    tx.update(mainRef(id), { status: closed ? 'closed' : 'open', updatedAt: serverTimestamp() });
  });
  void logAdmin(closed ? 'close' : 'open', id);
}

/** المشرف: إلغاء حجز عالق لقارئ (تعود صفحاته متاحة) */
export async function adminReleaseReservation(id: string, rid: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(id));
    if (!snap.exists()) return;
    const k = decodeKhatma(id, snap.data());
    const r = k.rs[rid];
    if (r) {
      const segs = unpackSegs(r.s);
      const refs = segs.map((i) => segRef(id, k.round, i));
      const snaps = await Promise.all(refs.map((x) => tx.get(x)));
      snaps.forEach((s, x) => {
        if (s.exists() && s.data()?.s === 'r' && s.data()?.rid === rid) tx.delete(refs[x]);
      });
    }
    const rs: Record<string, any> = {};
    for (const [key, x] of Object.entries(k.rs)) if (key !== rid) rs[key] = resOut(x);
    tx.update(mainRef(id), { rs, updatedAt: serverTimestamp() });
  });
  void logAdmin('release', id, { rid });
}

/**
 * المشرف: مطابقة الملخص مع الحقيقة (يقرأ مستندات مقاطع الختمة الحالية، حتى 680 قراءة) ويصلح أي فرق.
 */
export async function adminVerifyKhatma(id: string): Promise<{ diff: number; read: number; reserved: number }> {
  const snap = await getDoc(mainRef(id));
  if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
  const k = decodeKhatma(id, snap.data());
  const qs = await getDocs(collection(db, KHATMA_COL, id, 'rounds', String(k.round), 'segs'));
  const chars = ZEROS.split('');
  const byRid = new Map<string, { u: string; t: number; segs: number[] }>();
  const now = Date.now();
  qs.forEach((d) => {
    const i = Number(d.id);
    const x = d.data();
    if (!(i >= 0 && i < SEG_COUNT)) return;
    if (x.s === 'd') chars[i] = '1';
    else if (x.s === 'r') {
      const t = tsMillis(x.t) || 0;
      if (now - t >= RESERVE_MS) return;
      const e = byRid.get(x.rid) || { u: x.u, t, segs: [] };
      e.segs.push(i);
      byRid.set(x.rid, e);
    }
  });
  const sg = chars.join('');
  let diff = 0;
  for (let i = 0; i < SEG_COUNT; i++) if (sg[i] !== k.sg[i]) diff++;
  const rs: Record<string, any> = {};
  byRid.forEach((e, rid) => (rs[rid] = { u: e.u, t: Timestamp.fromMillis(e.t), s: packSegs(e.segs) }));
  const patch: Record<string, unknown> = { sg, rs, updatedAt: serverTimestamp() };
  if (sg.includes('1')) patch.listed = true;
  // اكتمال مُعلن دون اكتمال حقيقي (تلاعب بالملخص): تُعاد الختمة مفتوحة ويُصحَّح العدّاد والسجل
  if (k.status === 'done' && sg !== ONES) {
    patch.status = 'open';
    patch.doneAt = null;
    patch.doneCount = Math.max(0, k.doneCount - 1);
    patch.hist = k.hist.filter((h) => h.round !== k.round).map((h) => ({ round: h.round, at: h.at ? Timestamp.fromMillis(h.at) : null, readers: h.readers }));
  }
  await runTransaction(db, async (tx) => tx.update(mainRef(id), patch));
  void logAdmin('verify', id, { diff, reopened: patch.status === 'open' });
  return { diff, read: sg.split('').filter((c) => c === '1').length, reserved: byRid.size };
}

/**
 * المشرف: ترقية ختمة من الإصدار الأول. الصفحات المقروءة تصبح مقاطعها مقروءة (مستند لكل مقطع)،
 * والحقول القديمة (rd و res) تبقى كما هي للرجوع. الحجوزات المؤقتة القديمة لا تُنقل.
 */
export async function upgradeKhatmaV1(id: string): Promise<{ segs: number }> {
  const snap = await getDoc(mainRef(id));
  if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
  const raw = snap.data();
  if (raw?.v === 2) return { segs: 0 };
  const k = decodeKhatma(id, raw);
  const read: number[] = [];
  for (let i = 0; i < SEG_COUNT; i++) if (k.sg[i] === '1') read.push(i);
  for (let x = 0; x < read.length; x += 400) {
    const b = writeBatch(db);
    for (const i of read.slice(x, x + 400)) b.set(segRef(id, k.round, i), { s: 'd', u: 'v1', t: serverTimestamp(), rid: 'v1' });
    await b.commit();
  }
  const b = writeBatch(db);
  b.update(mainRef(id), {
    v: 2,
    sg: k.sg,
    rs: {},
    hist: [],
    listed: k.sg.includes('1'),
    ...(k.sg.includes('1') && !raw?.firstReadAt ? { firstReadAt: serverTimestamp(), lastReadAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp()
  });
  b.set(doc(db, 'khatma_person', k.personKey), { id, at: serverTimestamp() });
  await b.commit();
  void logAdmin('upgrade-v1', id, { segs: read.length });
  return { segs: read.length };
}

/** مقاطع حجز */
export function segsOfReservation(r: Reservation): number[] {
  return unpackSegs(r.s);
}

// ===== الختمة الجماعية (V3) =====

/**
 * المشرف وحده يبدأ الختمة الجماعية: الأولى (إن لم توجد) أو التالية بعد اكتمال الحالية.
 * معاملة واحدة: لو ضغط مشرفان معاً تبدأ ختمة واحدة فقط، ولا تبدأ ختمة والحالية لم تكتمل.
 */
export async function startCollectiveKhatma(): Promise<number> {
  let round = 1;
  // الختمة التالية لا تبدأ إلا إذا اكتملت الحالية فعلاً في مستندات الحقيقة (لا في الملخص)
  const cur = await getDoc(mainRef(COLLECTIVE_ID));
  const truthOk = !cur.exists() || (await isTrulyComplete(COLLECTIVE_ID, decodeKhatma(COLLECTIVE_ID, cur.data()).round));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainRef(COLLECTIVE_ID));
    if (!snap.exists()) {
      tx.set(mainRef(COLLECTIVE_ID), {
        v: 2,
        kind: 'collective',
        personKey: '',
        name: 'الختمة القرآنية الجماعية',
        female: false,
        info: {},
        status: 'open',
        sg: ZEROS,
        rs: {},
        readers: 0,
        round: 1,
        doneCount: 0,
        hist: [],
        listed: true,
        createdAt: serverTimestamp(),
        roundStartedAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid || null,
        updatedAt: serverTimestamp()
      });
      round = 1;
      return;
    }
    const k = decodeKhatma(COLLECTIVE_ID, snap.data());
    if (k.status !== 'done') throw new KhatmaError('الختمة الجماعية الحالية لم تكتمل بعد، أو بدأها مشرف آخر قبل لحظات.');
    if (!truthOk) throw new KhatmaError('الاكتمال في الملخص لا يطابق القراءات المسجلة. اضغط «مطابقة التقدّم مع القراءات» أولاً.');
    const hist = k.hist.map((h) => ({ round: h.round, at: h.at ? Timestamp.fromMillis(h.at) : null, readers: h.readers }));
    round = k.round + 1;
    tx.update(mainRef(COLLECTIVE_ID), { status: 'open', sg: ZEROS, rs: {}, readers: 0, round, doneAt: null, hist, roundStartedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  void logAdmin(round === 1 ? 'collective-start' : 'collective-new-round', COLLECTIVE_ID, { round });
  return round;
}

/**
 * الحقيقة من الخادم: عدد المقاطع المقروءة فعلاً في ختمة (عدّ تجميعي: قراءة واحدة لكل 1000 مستند).
 * مستندات المقاطع محمية بالقواعد، فلا يُزوَّر هذا العدد من المتصفح.
 */
export async function countReadSegs(id: string, round: number): Promise<number> {
  const q = query(collection(db, KHATMA_COL, id, 'rounds', String(round), 'segs'), where('s', '==', 'd'));
  const snap = await getCountFromServer(q);
  return snap.data().count;
}

/** اكتمال حقيقي: المقاطع الـ680 كلها مقروءة في مستندات الحقيقة (لا في الملخص) */
export async function isTrulyComplete(id: string, round: number): Promise<boolean> {
  return (await countReadSegs(id, round)) >= SEG_COUNT;
}

/** المشرف: أرشفة الختمات الفردية (إيقافها دون حذف شيء من بياناتها) */
export async function archiveIndividualKhatmas(): Promise<number> {
  const all = await listAllKhatmas();
  let n = 0;
  for (const k of all) {
    if (k.kind === 'collective' || k.archived) continue;
    await runTransaction(db, async (tx) => tx.update(mainRef(k.id), { status: 'closed', archived: true, updatedAt: serverTimestamp() }));
    n++;
  }
  void logAdmin('archive-individual', COLLECTIVE_ID, { count: n });
  return n;
}

/** للروابط القديمة /k/<id>: المتوفى المهدى إليه (قراءة واحدة) */
export async function dedicationOf(id: string): Promise<{ personKey: string; name: string; female: boolean } | null> {
  if (!id || id === COLLECTIVE_ID) return null;
  try {
    const snap = await getDoc(mainRef(id));
    if (!snap.exists()) return null;
    const k = decodeKhatma(id, snap.data());
    return k.personKey ? { personKey: k.personKey, name: k.name, female: k.female } : null;
  } catch {
    return null;
  }
}

