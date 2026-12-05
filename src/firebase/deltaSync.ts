import {
  collection,
  onSnapshot,
  query,
  where,
  getDocsFromCache,
  QuerySnapshot,
  DocumentData
} from 'firebase/firestore';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';

/**
 * التحميل بالفروقات (Delta sync) لتقليل قراءات Firestore:
 *
 * - أول زيارة (أو مرة كل 7 أيام): تُقرأ المجموعة كاملة كما كانت سابقاً.
 * - الزيارات التالية: تُؤخذ الوثائق من ذاكرة جهاز الزائر (مجاناً)، ثم يُسأل الخادم
 *   فقط عن الوثائق التي تغيّرت (updatedAt أحدث من آخر مزامنة)، فتكون القراءات قليلة جداً.
 * - إذا كانت ذاكرة الجهاز ناقصة أو حدث أي خطأ: نرجع تلقائياً للقراءة الكاملة.
 *
 * يشترط أن كل كتابة على المجموعة تضع الحقل updatedAt (رقم)، وأن الحذف يكون
 * بوضع deleted: true بدل حذف الوثيقة (وإلا يُلتقط الحذف في المزامنة الكاملة الأسبوعية).
 */

export interface DeltaDoc {
  id: string;
  data: DocumentData;
}

interface DeltaMeta {
  lastSync: number; // أكبر updatedAt شوهد
  lastFull: number; // وقت آخر قراءة كاملة
  count: number; // عدد الوثائق في آخر قراءة كاملة
}

const META_PREFIX = 'alfardan-delta-v1:';
const FULL_EVERY_MS = 7 * 24 * 60 * 60 * 1000; // قراءة كاملة مرة أسبوعياً لتنظيف أي حذف قديم
const CLOCK_MARGIN_MS = 10 * 60 * 1000; // هامش أمان لفروق الساعة

function readMeta(col: string): DeltaMeta | null {
  try {
    const raw = localStorage.getItem(META_PREFIX + col);
    if (!raw) return null;
    const m = JSON.parse(raw);
    if (typeof m?.lastSync !== 'number' || typeof m?.lastFull !== 'number' || typeof m?.count !== 'number') return null;
    return m;
  } catch {
    return null;
  }
}

function writeMeta(col: string, meta: DeltaMeta) {
  try {
    localStorage.setItem(META_PREFIX + col, JSON.stringify(meta));
  } catch {
    /* التخزين غير متاح: لا مشكلة، ستكون القراءة كاملة كالسابق */
  }
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return err?.code === 'resource-exhausted' || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

function maxUpdatedAt(docs: Iterable<DeltaDoc>, start: number): number {
  let max = start;
  for (const d of docs) {
    const u = d.data?.updatedAt;
    if (typeof u === 'number' && u > max && u < Date.now() + 24 * 3600 * 1000) max = u;
  }
  return max;
}

/**
 * يشترك في مجموعة مع التحميل بالفروقات. يستدعي onDocs بالقائمة الكاملة للوثائق
 * (من الذاكرة + التغييرات) في كل مرة يتغيّر فيها شيء، تماماً مثل onSnapshot العادي.
 */
export function subscribeCollectionDelta(
  colName: string,
  onDocs: (docs: DeltaDoc[]) => void,
  onError?: (err: any) => void
): () => void {
  const colRef = collection(db, colName);
  let stopped = false;
  let unsub: (() => void) | null = null;
  const current = new Map<string, DocumentData>();

  const emit = () => {
    if (stopped) return;
    onDocs(Array.from(current, ([id, data]) => ({ id, data })));
  };

  const handleError = (err: any) => {
    if (isQuotaError(err)) tripFirestoreCircuitBreaker();
    if (onError) onError(err);
  };

  // القراءة الكاملة (الطريقة القديمة نفسها) + حفظ معلومات المزامنة
  const startFull = () => {
    if (stopped) return;
    try {
      unsub = onSnapshot(
        colRef,
        (snap: QuerySnapshot<DocumentData>) => {
          current.clear();
          snap.forEach(d => {
            current.set(d.id, d.data());
          });
          if (!snap.metadata.fromCache) {
            const docs = Array.from(current, ([id, data]) => ({ id, data }));
            writeMeta(colName, {
              lastSync: maxUpdatedAt(docs, 0),
              lastFull: Date.now(),
              count: current.size
            });
          }
          emit();
        },
        handleError
      );
    } catch (err) {
      handleError(err);
    }
  };

  const startDelta = async (meta: DeltaMeta) => {
    try {
      const cached = await getDocsFromCache(colRef);
      if (stopped) return;
      // ذاكرة الجهاز ناقصة (مثلاً حُذفت بسبب امتلاء المساحة): نقرأ كاملاً
      if (cached.size < Math.floor(meta.count * 0.95)) {
        startFull();
        return;
      }
      cached.forEach(d => {
        current.set(d.id, d.data());
      });
      emit();

      const since = Math.max(0, meta.lastSync - CLOCK_MARGIN_MS);
      unsub = onSnapshot(
        query(colRef, where('updatedAt', '>', since)),
        snap => {
          let changed = false;
          snap.docChanges().forEach(ch => {
            if (ch.type === 'added' || ch.type === 'modified') {
              current.set(ch.doc.id, ch.doc.data());
              changed = true;
            }
          });
          if (!snap.metadata.fromCache) {
            const latest = maxUpdatedAt(
              snap.docs.map(d => ({ id: d.id, data: d.data() })),
              meta.lastSync
            );
            if (latest > meta.lastSync) {
              meta = { ...meta, lastSync: latest, count: Math.max(meta.count, current.size) };
              writeMeta(colName, meta);
            }
          }
          if (changed) emit();
        },
        err => {
          // مثلاً فهرس غير متوفر أو خطأ آخر: نرجع للقراءة الكاملة
          if (isQuotaError(err)) {
            handleError(err);
            return;
          }
          console.warn(`[delta] ${colName} falling back to full read:`, err?.code || err?.message);
          if (!stopped) startFull();
        }
      );
    } catch {
      // لا توجد ذاكرة محلية (متصفح لا يدعمها أو أول مرة): قراءة كاملة
      if (!stopped) startFull();
    }
  };

  const meta = readMeta(colName);
  const fresh = meta && Date.now() - meta.lastFull < FULL_EVERY_MS && meta.count > 0;
  if (fresh && !isFirestoreQuotaExhausted()) {
    startDelta(meta!);
  } else {
    startFull();
  }

  return () => {
    stopped = true;
    if (unsub) {
      try {
        unsub();
      } catch {
        /* ignore */
      }
    }
  };
}
