/**
 * ختمة القرآن لروح متوفى: مستند واحد لكل ختمة في khatmas/{id}.
 *
 * - يبدؤها المشرف العام أو المشرف فقط، ويشارك فيها أي شخص معه الرابط (يظهر «فاعل خير»).
 * - rd: نص من 604 حرف، لكل صفحة '1' إذا قُرئت و'0' إذا لم تُقرأ.
 * - res: الحجوزات القائمة { معرّف: { t: وقت الحجز, d: معرّف الجهاز, r: [[من، إلى], ...] } }،
 *   (r قائمة مسطّحة: من، إلى، من، إلى... لأن Firestore لا يقبل قوائم داخل قوائم)
 *   والحجز ينتهي بعد 48 ساعة إن لم تُتمّ القراءة، فتعود صفحاته متاحة.
 * - عند اكتمال الصفحات كلها: status = 'done' ويزيد doneCount، ويبدأ المشرف ختمة جديدة بالرابط نفسه.
 *
 * كل عملية تقرأ المستند مرة وتكتبه مرة (معاملة)، والمستند صغير (بضعة كيلوبايت).
 */
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { TOTAL_PAGES, type PageRange } from './quranData';

export const KHATMA_COL = 'khatmas';
export const RESERVE_MS = 48 * 3600 * 1000;
/** أقصى عدد حجوزات قائمة للجهاز الواحد في الختمة الواحدة */
export const MAX_DEVICE_RESERVATIONS = 3;
/** أقصى عدد صفحات في الحجز الواحد (جزءان) */
export const MAX_RESERVE_PAGES = 45;

export interface Reservation {
  t: number;
  d: string;
  r: number[]; // [من، إلى، من، إلى، ...]
}

/** أزواج النطاقات من قائمة الحجز المسطّحة */
export function reservationRanges(v: Pick<Reservation, 'r'>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const r = Array.isArray(v?.r) ? v.r : [];
  for (let i = 0; i + 1 < r.length; i += 2) {
    const a = Number(r[i]), b = Number(r[i + 1]);
    if (a >= 1 && b >= a && b <= TOTAL_PAGES) out.push([a, b]);
  }
  return out;
}

export interface Khatma {
  id: string;
  personKey: string;
  name: string;
  female: boolean;
  status: 'open' | 'done' | 'closed';
  rd: string;
  res: Record<string, Reservation>;
  readers: number;
  round: number;
  doneCount: number;
  doneAt?: number | null;
  createdAt?: number | null;
  /** بيانات البطاقة وقت البدء (احتياط إن لم يكن الشخص في الشجرة، مثل زوج من خارج العائلة) */
  info: KhatmaInfo;
}

export interface KhatmaInfo {
  deathDate?: string | null;
  deathYear?: number | null;
  burialPlace?: string | null;
  mapUrl?: string | null;
  photoUrl?: string | null;
  graveUrl?: string | null;
}

export type PageState = 'free' | 'reserved' | 'mine' | 'read';

const EMPTY = '0'.repeat(TOTAL_PAGES);

// ===== معرّف الجهاز (لا يحمل أي بيانات شخصية) =====
const DEVICE_KEY = 'alfardan_khatma_device';
export function deviceId(): string {
  try {
    let v = localStorage.getItem(DEVICE_KEY);
    if (!v || !/^[a-z0-9]{12}$/.test(v)) {
      v = randomId(12);
      localStorage.setItem(DEVICE_KEY, v);
    }
    return v;
  } catch {
    return 'anon00000000';
  }
}

function randomId(n: number): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

const tsMillis = (v: any): number | null => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null);

function decode(id: string, data: any): Khatma {
  const rd = typeof data?.rd === 'string' && data.rd.length === TOTAL_PAGES ? data.rd : EMPTY;
  return {
    id,
    personKey: String(data?.personKey || ''),
    name: String(data?.name || ''),
    female: !!data?.female,
    status: data?.status === 'done' || data?.status === 'closed' ? data.status : 'open',
    rd,
    res: data?.res && typeof data.res === 'object' ? data.res : {},
    readers: Number(data?.readers || 0),
    round: Number(data?.round || 1),
    doneCount: Number(data?.doneCount || 0),
    doneAt: tsMillis(data?.doneAt),
    createdAt: tsMillis(data?.createdAt),
    info: data?.info && typeof data.info === 'object' ? data.info : {}
  };
}

/** الحجوزات التي لم تنتهِ مدتها */
export function activeReservations(k: Pick<Khatma, 'res'>, now = Date.now()): Array<[string, Reservation]> {
  return Object.entries(k.res || {}).filter(([, v]) => v && typeof v.t === 'number' && now - v.t < RESERVE_MS && Array.isArray(v.r));
}

/** حالة كل صفحة (المؤشر 0 = الصفحة 1) */
export function pageStates(k: Khatma, me = deviceId(), now = Date.now()): PageState[] {
  const out: PageState[] = Array.from({ length: TOTAL_PAGES }, (_, i) => (k.rd[i] === '1' ? 'read' : 'free'));
  for (const [, v] of activeReservations(k, now)) {
    for (const [a, b] of reservationRanges(v)) {
      for (let p = a; p <= b; p++) if (out[p - 1] === 'free') out[p - 1] = v.d === me ? 'mine' : 'reserved';
    }
  }
  return out;
}

export const readCount = (k: Khatma): number => k.rd.split('').filter((c) => c === '1').length;

/** يقسم نطاقاً إلى أجزاء متصلة من الصفحات المتاحة فقط */
export function freeSubRanges(states: PageState[], range: PageRange): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = -1;
  for (let p = range.from; p <= range.to + 1; p++) {
    const free = p <= range.to && states[p - 1] === 'free';
    if (free && start < 0) start = p;
    if (!free && start >= 0) {
      out.push([start, p - 1]);
      start = -1;
    }
  }
  return out;
}

// ===== القراءة =====
export function subscribeKhatma(id: string, cb: (k: Khatma | null) => void, onError?: (e: unknown) => void): Unsubscribe {
  return onSnapshot(
    doc(db, KHATMA_COL, id),
    (snap) => cb(snap.exists() ? decode(snap.id, snap.data()) : null),
    (e) => onError?.(e)
  );
}

/** للمشرف: ختمة الشخص إن وُجدت (قراءة واحدة عند الضغط على الزر فقط) */
export async function findKhatmaForPerson(personKey: string): Promise<Khatma | null> {
  const snap = await getDocs(query(collection(db, KHATMA_COL), where('personKey', '==', personKey), limit(1)));
  const d = snap.docs[0];
  return d ? decode(d.id, d.data()) : null;
}

// ===== المشرف =====
const shortStr = (v: unknown, max = 600): string | null => (typeof v === 'string' && v && v.length <= max && !v.startsWith('data:') ? v : null);

export async function createKhatma(personKey: string, name: string, female: boolean, uid: string | null, info: KhatmaInfo = {}): Promise<string> {
  const id = randomId(10);
  await setDoc(doc(db, KHATMA_COL, id), {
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
    rd: EMPTY,
    res: {},
    readers: 0,
    round: 1,
    doneCount: 0,
    createdAt: serverTimestamp(),
    createdBy: uid || null,
    updatedAt: serverTimestamp()
  });
  return id;
}

/** ختمة جديدة بالرابط نفسه بعد اكتمال السابقة (أو إعادة البدء) */
export async function startNewRound(id: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, KHATMA_COL, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('not-found');
    const k = decode(id, snap.data());
    tx.update(ref, { status: 'open', rd: EMPTY, res: {}, readers: 0, round: k.round + 1, doneAt: null, updatedAt: serverTimestamp() });
  });
}

export async function setKhatmaClosed(id: string, closed: boolean): Promise<void> {
  await updateDoc(doc(db, KHATMA_COL, id), { status: closed ? 'closed' : 'open', updatedAt: serverTimestamp() });
}

// ===== الزائر =====
export class KhatmaError extends Error {}

/** يحجز الصفحات المتاحة من النطاقات المطلوبة. يعيد معرّف الحجز والنطاقات المحجوزة فعلاً. */
export async function reservePages(id: string, ranges: Array<[number, number]>): Promise<{ rid: string; ranges: Array<[number, number]> }> {
  const me = deviceId();
  const rid = randomId(8);
  let result: Array<[number, number]> = [];
  await runTransaction(db, async (tx) => {
    const ref = doc(db, KHATMA_COL, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
    const k = decode(id, snap.data());
    if (k.status !== 'open') throw new KhatmaError(k.status === 'done' ? 'اكتملت هذه الختمة، جزاكم الله خيراً.' : 'هذه الختمة مغلقة حالياً.');
    const now = Date.now();
    const active = activeReservations(k, now);
    if (active.filter(([, v]) => v.d === me).length >= MAX_DEVICE_RESERVATIONS) {
      throw new KhatmaError(`لديك ${MAX_DEVICE_RESERVATIONS} حجوزات لم تُتمّ بعد. أتمّ أحدها أو ألغِه أولاً.`);
    }
    const states = pageStates(k, me, now);
    const taken: Array<[number, number]> = [];
    for (const [a, b] of ranges) for (const r of freeSubRanges(states, { from: a, to: b })) taken.push(r);
    const pages = taken.reduce((s, [a, b]) => s + b - a + 1, 0);
    if (!pages) throw new KhatmaError('سبقك غيرك إلى هذه الصفحات. اختر غيرها.');
    if (pages > MAX_RESERVE_PAGES) throw new KhatmaError(`الحد الأقصى في الحجز الواحد ${MAX_RESERVE_PAGES} صفحة (جزءان تقريباً).`);
    // تنظيف الحجوزات المنتهية حتى يبقى المستند صغيراً
    const res: Record<string, Reservation> = {};
    for (const [key, v] of active) res[key] = v;
    res[rid] = { t: now, d: me, r: taken.flat() };
    tx.update(ref, { res, updatedAt: serverTimestamp() });
    result = taken;
  });
  return { rid, ranges: result };
}

/** أتممتُ القراءة: تُعلَّم صفحات الحجز مقروءة. يعيد true إذا اكتملت الختمة بها. */
export async function completeReservation(id: string, rid: string): Promise<boolean> {
  let finished = false;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, KHATMA_COL, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new KhatmaError('هذه الختمة غير موجودة.');
    const k = decode(id, snap.data());
    if (k.status !== 'open') throw new KhatmaError('هذه الختمة لم تعد مفتوحة.');
    const mine = k.res[rid];
    if (!mine || !reservationRanges(mine).length) throw new KhatmaError('لم يُعثر على هذا الحجز.');
    const chars = k.rd.split('');
    for (const [a, b] of reservationRanges(mine)) for (let p = a; p <= b; p++) chars[p - 1] = '1';
    const rd = chars.join('');
    const res: Record<string, Reservation> = {};
    for (const [key, v] of activeReservations(k)) if (key !== rid) res[key] = v;
    finished = !rd.includes('0');
    const patch: Record<string, unknown> = { rd, res, readers: k.readers + 1, updatedAt: serverTimestamp() };
    if (finished) {
      patch.status = 'done';
      patch.doneCount = k.doneCount + 1;
      patch.doneAt = serverTimestamp();
    }
    tx.update(ref, patch);
  });
  return finished;
}

export async function cancelReservation(id: string, rid: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, KHATMA_COL, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const k = decode(id, snap.data());
    if (k.status !== 'open' || !k.res[rid]) return;
    const res: Record<string, Reservation> = {};
    for (const [key, v] of activeReservations(k)) if (key !== rid) res[key] = v;
    tx.update(ref, { res, updatedAt: serverTimestamp() });
  });
}
