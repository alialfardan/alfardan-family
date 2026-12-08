import { doc, getDoc, getDocFromCache, setDoc, deleteDoc } from 'firebase/firestore';
import { isModeratorMode } from './role';
import { stashAttachment, getGravePreview } from './moderation';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';
import { loadPhotoManifest, photoUrl } from './photoManifest';
import { isR2Enabled, uploadPhotoToR2 } from './r2Photos';

/**
 * صور القبور: كل صورة في وثيقة مستقلة داخل grave_photos/{personKey}.
 * - لا تُحمَّل عند فتح الموقع، بل فقط عندما تظهر بطاقة القبر على الشاشة.
 * - بعد أول تحميل تُقرأ من ذاكرة الجهاز (بدون أي قراءة من Firestore).
 * - رابط الصورة في بيانات الشخص بالشكل: gphoto:<personKey>?v=<رقم النسخة>
 */

export const GRAVE_PHOTO_PREFIX = 'gphoto:';
const COL = 'grave_photos';
const MAX_SIDE = 800;
const TARGET_BYTES = 160_000; // ~160KB لكل صورة
const HARD_LIMIT_CHARS = 700_000; // أقل بكثير من حد الوثيقة (1MB)

export function isLazyGraveUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.startsWith(GRAVE_PHOTO_PREFIX);
}

export function parseGraveUrl(url: string): { key: string; v: number } {
  const rest = url.slice(GRAVE_PHOTO_PREFIX.length);
  const [key, query] = rest.split('?');
  const m = /(?:^|&)v=(\d+)/.exec(query || '');
  return { key, v: m ? Number(m[1]) : 0 };
}

export function buildGraveUrl(key: string, v: number): string {
  return `${GRAVE_PHOTO_PREFIX}${key}?v=${v}`;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return err?.code === 'resource-exhausted' || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image-load-failed'));
    img.src = src;
  });
}

/** تصغير الصورة إلى 800 بكسل كحد أقصى وضغطها إلى حوالي 160KB */
export async function compressGravePhoto(rawDataUrl: string): Promise<string> {
  const img = await loadImage(rawDataUrl);
  let scale = Math.min(1, MAX_SIDE / Math.max(img.width || MAX_SIDE, img.height || MAX_SIDE));
  let result = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const w = Math.max(1, Math.round((img.width || MAX_SIDE) * scale));
    const h = Math.max(1, Math.round((img.height || MAX_SIDE) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas-context-failed');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let q = 0.82;
    result = canvas.toDataURL('image/jpeg', q);
    while (result.length * 0.75 > TARGET_BYTES && q > 0.5) {
      q -= 0.08;
      result = canvas.toDataURL('image/jpeg', q);
    }
    if (result.length * 0.75 <= TARGET_BYTES) break;
    scale *= 0.8;
  }
  return result;
}

// ---- ذاكرة داخل الصفحة + منع تكرار نفس الطلب ----
const memCache = new Map<string, { v: number; dataUrl: string }>();
const inflight = new Map<string, Promise<string | null>>();

const SAVE_WAIT_MS = 25_000;

// صورة واحدة فقط في الطريق: لا تبدأ صورة جديدة قبل أن يؤكد الخادم استلام السابقة.
// (تراكم صور كبيرة في طابور الرفع على اتصال بطيء يجعل Firebase يعيد إرسالها مرات كثيرة فتُستنزف الحصة)
let pendingGraveWrite: Promise<unknown> | null = null;

// حد أقصى لعدد صور القبور في الساعة على هذا الجهاز (لا يُصفَّر بإعادة تحميل الصفحة)
const GRAVE_LOG_KEY = 'alfardan-grave-writes-v1';
const MAX_GRAVE_WRITES_PER_HOUR = 60;
function takeGraveWriteSlot(): boolean {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(GRAVE_LOG_KEY);
    const list: number[] = (raw ? JSON.parse(raw) : []).filter(
      (t: any) => typeof t === 'number' && now - t < 3600000
    );
    if (list.length >= MAX_GRAVE_WRITES_PER_HOUR) return false;
    list.push(now);
    localStorage.setItem(GRAVE_LOG_KEY, JSON.stringify(list));
  } catch {
    /* التخزين غير متاح: نسمح */
  }
  return true;
}

export function isGraveUploadPending(): boolean {
  return pendingGraveWrite !== null;
}

/**
 * يحفظ الصورة ويعيد رابطها.
 * queued = true: الصورة محفوظة على الجهاز وما زالت تُرفع في الخلفية (الاتصال بطيء)،
 * وسيكتمل رفعها تلقائياً حتى لو أُغلقت الصفحة وفُتحت لاحقاً من نفس الجهاز.
 */
export async function saveGravePhoto(personKey: string, rawDataUrl: string): Promise<{ url: string; queued: boolean }> {
  if (!isR2Enabled() && isFirestoreQuotaExhausted()) throw new Error('تم تجاوز الحصة اليومية، حاول لاحقاً');
  if (pendingGraveWrite) {
    const err: any = new Error('الصورة السابقة ما زالت تُرفع (الاتصال بطيء). انتظر قليلاً ثم حاول مرة أخرى.');
    err.code = 'previous-upload-pending';
    throw err;
  }
  const dataUrl = await compressGravePhoto(rawDataUrl);
  if (dataUrl.length > HARD_LIMIT_CHARS) {
    const err: any = new Error('الصورة كبيرة جداً بعد الضغط');
    err.code = 'image-too-large';
    throw err;
  }
  if (isR2Enabled()) {
    // R2: الصورة ملف دائم على Cloudflare، ويُحفظ رابطها فقط في بيانات الشخص
    // (للمشرف أيضاً: الرابط يدخل في طلبه المعلّق ولا يظهر للزوار قبل الموافقة)
    const url = await uploadPhotoToR2('graves', dataUrl);
    return { url, queued: false };
  }
  if (isModeratorMode()) {
    // المشرف: صورة القبر تُرفق بطلبه المعلّق وتُنشر عند موافقة المالك
    const mv = Date.now();
    stashAttachment({ collection: 'grave_photos', key: personKey, op: 'set', data: { key: personKey, dataUrl, v: mv } });
    memCache.set(personKey, { v: mv, dataUrl });
    return { url: buildGraveUrl(personKey, mv), queued: false };
  }
  if (!takeGraveWriteSlot()) {
    const err: any = new Error('وصلت إلى الحد الأقصى (60 صورة في الساعة) حمايةً لحصة قاعدة البيانات. أكمل بعد ساعة.');
    err.code = 'grave-hourly-cap';
    throw err;
  }
  const v = Date.now();
  const write = setDoc(doc(db, COL, personKey), { key: personKey, dataUrl, v, updatedAt: v });
  write.catch((err: any) => {
    if (isQuotaError(err)) tripFirestoreCircuitBreaker();
  });
  const tracked = write.catch(() => {}).finally(() => {
    if (pendingGraveWrite === tracked) pendingGraveWrite = null;
  });
  pendingGraveWrite = tracked;
  let queued = false;
  try {
    const res = await Promise.race([
      write.then(() => 'ok' as const),
      new Promise<'slow'>(r => setTimeout(() => r('slow'), SAVE_WAIT_MS))
    ]);
    queued = res === 'slow';
  } catch (err: any) {
    throw err;
  }
  memCache.set(personKey, { v, dataUrl });
  return { url: buildGraveUrl(personKey, v), queued };
}

export async function deleteGravePhoto(personKey: string): Promise<void> {
  memCache.delete(personKey);
  if (isModeratorMode()) {
    stashAttachment({ collection: 'grave_photos', key: personKey, op: 'delete' });
    return;
  }
  await deleteDoc(doc(db, COL, personKey));
}

/** يجلب الصورة: من ذاكرة الصفحة، ثم من ذاكرة الجهاز، ثم من الخادم (قراءة واحدة) */
export function loadGravePhoto(url: string): Promise<string | null> {
  const { key, v } = parseGraveUrl(url);
  if (!key) return Promise.resolve(null);
  const preview = getGravePreview(key);
  if (preview) return Promise.resolve(preview);
  const mem = memCache.get(key);
  if (mem && mem.v >= v) return Promise.resolve(mem.dataUrl);

  const flightKey = `${key}@${v}`;
  const existing = inflight.get(flightKey);
  if (existing) return existing;

  const p = (async (): Promise<string | null> => {
    // ملف ثابت منشور مع الموقع (بلا قراءة من Firestore) إن كان بنفس النسخة أو أحدث
    const manifest = await loadPhotoManifest();
    const st = manifest?.graves[key];
    if (st && st.v >= v) return photoUrl(st.f);
    const ref = doc(db, COL, key);
    try {
      const cached = await getDocFromCache(ref);
      const d = cached.exists() ? cached.data() : null;
      if (d && typeof d.dataUrl === 'string' && (Number(d.v) || 0) >= v) {
        memCache.set(key, { v: Number(d.v) || v, dataUrl: d.dataUrl });
        return d.dataUrl;
      }
    } catch {
      /* غير موجودة في ذاكرة الجهاز */
    }
    if (isFirestoreQuotaExhausted()) return null;
    try {
      const snap = await getDoc(ref);
      const d = snap.exists() ? snap.data() : null;
      if (d && typeof d.dataUrl === 'string') {
        memCache.set(key, { v: Number(d.v) || v, dataUrl: d.dataUrl });
        return d.dataUrl;
      }
      return null;
    } catch (err: any) {
      if (isQuotaError(err)) tripFirestoreCircuitBreaker();
      return null;
    }
  })();

  inflight.set(flightKey, p);
  p.finally(() => inflight.delete(flightKey));
  return p;
}
