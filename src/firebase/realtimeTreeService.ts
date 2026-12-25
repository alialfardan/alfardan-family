import { doc, collection, onSnapshot, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { isModeratorMode, notifyModeratorDirectSave } from './role';
import { isMemoryPhoto } from '../utils/memories';
import { stashAttachment } from './moderation';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';
import { subscribeCollectionDelta } from './deltaSync';
import { FamilyState, ContactInfo, ArchivalPhoto, NotableFigure } from '../types/family';
import { deduplicateMembers, resolveContactInfo, resolveNotableFigures, normalizeTimestamp, LEGACY_REMOVED_NOTABLE_IDS, DEFAULT_FAMILY_DATA } from '../data/treeManager';
import { TREE_STORAGE_MODE } from './treeStorageMode';
import { subscribeToPeopleState, syncPeopleStateToCloud } from './peopleTreeService';

const STATE_DOC_REF = doc(db, 'family_tree', 'state');
const SETTINGS_CONTACT_REF = doc(db, 'settings', 'contactInfo');
const ARCHIVAL_PHOTOS_COL = collection(db, 'archival_photos');
const NOTABLE_FIGURES_COL = collection(db, 'notable_figures');

export function markQuotaExhausted() {
  tripFirestoreCircuitBreaker();
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return (
    err?.code === 'resource-exhausted' ||
    err?.code === 8 ||
    msg.includes('resource-exhausted') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota') ||
    msg.includes('quota')
  );
}

// Remove any undefined values so Firestore does not throw errors
function sanitizeForFirestore(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForFirestore);
  }
  if (typeof obj === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        clean[k] = sanitizeForFirestore(v);
      }
    }
    return clean;
  }
  return obj;
}

/**
 * Subscribe to real-time updates from Firestore.
 * Fires whenever any admin adds, edits, or deletes an individual, marriage, or mother.
 */
export function subscribeToFamilyState(
  onUpdate: (cloudState: Partial<FamilyState>) => void,
  onError?: (err: any) => void
): () => void {
  if (TREE_STORAGE_MODE === 'people') {
    return subscribeToPeopleState((data) => {
      onUpdate({
        ...data,
        members: Array.isArray(data.members) ? deduplicateMembers(data.members) : undefined,
        notableFigures: Array.isArray(data.notableFigures) ? resolveNotableFigures(data.notableFigures) : undefined,
        contactInfo: data.contactInfo ? resolveContactInfo(data.contactInfo) : undefined,
        updatedAt: typeof data.updatedAt === 'number' ? normalizeTimestamp(data.updatedAt) : undefined
      });
    }, (err) => {
      if (isQuotaError(err)) tripFirestoreCircuitBreaker();
      if (onError) onError(err);
    });
  }
  let unsub: (() => void) | null = null;
  try {
    unsub = onSnapshot(
      STATE_DOC_REF,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          lastStateSignature = computeStateSignature(data);
          onUpdate({
            members: Array.isArray(data.members) ? deduplicateMembers(data.members) : undefined,
            photos: data.photos || undefined,
            over: data.over || undefined,
            removed: Array.isArray(data.removed) ? data.removed : undefined,
            spouses: data.spouses || undefined,
            mothers: data.mothers || undefined,
            archivalPhotos: Array.isArray(data.archivalPhotos) ? data.archivalPhotos : undefined,
            notableFigures: Array.isArray(data.notableFigures) ? resolveNotableFigures(data.notableFigures) : undefined,
            contactInfo: data.contactInfo ? resolveContactInfo(data.contactInfo) : undefined,
            privacyModeEnabled: typeof data.privacyModeEnabled === 'boolean' ? data.privacyModeEnabled : undefined,
            deletedPhotos: data.deletedPhotos || undefined,
            deletedArchivalIds: data.deletedArchivalIds || undefined,
            updatedAt: typeof data.updatedAt === 'number' ? normalizeTimestamp(data.updatedAt) : undefined
          });
        }
      },
      (err) => {
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        if (onError) onError(err);
      }
    );
    return () => {
      if (unsub) {
        try { unsub(); } catch {}
      }
    };
  } catch {
    return () => {};
  }
}

/** الحصة منتهية: يصل الخطأ إلى الواجهة بدل أن يظن المشرف أن الحفظ تم */
function assertQuotaAvailable(): void {
  if (!isFirestoreQuotaExhausted()) return;
  throw Object.assign(new Error('Firestore quota exhausted'), { code: 'resource-exhausted' });
}

/**
 * Subscribe directly to the dedicated archival_photos collection so newly uploaded
 * archival photos and documents sync instantaneously across all websites (<300ms)
 * without ever hitting the 1MB single-document limit.
 */
export function subscribeToArchivalPhotos(
  onUpdate: (cloudPhotos: ArchivalPhoto[], deletedIds: string[]) => void,
  onError?: (err: any) => void
): () => void {
  let unsub: (() => void) | null = null;
  try {
    unsub = subscribeCollectionDelta(
      'archival_photos',
      (deltaDocs) => {
        // التحميل بالفروقات: نفس شكل الوثائق السابق (id + data())
        const snapshot = {
          forEach: (fn: (d: { id: string; data: () => any }) => void) =>
            deltaDocs.forEach((d) => fn({ id: d.id, data: () => d.data }))
        };
        const photos: ArchivalPhoto[] = [];
        const deletedIds: string[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data?.deleted) {
            deletedIds.push(docSnap.id);
          } else if (data && data.id && data.title && data.url) {
            photos.push({
              id: data.id,
              title: data.title,
              url: data.url,
              notes: data.notes || '',
              era: data.era || undefined,
              location: data.location || undefined,
              category: data.category || 'documents',
              taggedPersonKeys: Array.isArray(data.taggedPersonKeys) ? data.taggedPersonKeys : [],
              createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
              addedBy: data.addedBy || 'إدارة الأرشيف'
            });
          }
        });
        onUpdate(photos, deletedIds);
      },
      (err) => {
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        if (onError) onError(err);
      }
    );
    return () => {
      if (unsub) {
        try { unsub(); } catch {}
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Save a single archival photo or document directly to Firestore archival_photos/{id}
 * so even high-resolution compressed images sync immediately across all websites.
 */
export async function syncArchivalPhotoToCloud(photo: ArchivalPhoto): Promise<void> {
  if (!photo?.id) return;
  assertQuotaAvailable();
  try {
    // Firestore single document limit is 1MB; ensure url is within safe bounds (<750KB)
    if (photo.url && photo.url.length > 780000) {
      console.warn('Archival photo URL exceeds safe Firestore single-doc size:', photo.id);
      throw Object.assign(new Error('image too large'), { code: 'image-too-large' });
    }
    const payload = sanitizeForFirestore({
      ...photo,
      deleted: false,
      updatedAt: Date.now()
    });
    // المشرف: صور «الصور والذكريات» تُنشر مباشرة، والوثائق تمر بالمراجعة
    if (isModeratorMode() && !isMemoryPhoto(photo)) {
      stashAttachment({ collection: 'archival_photos', key: photo.id, op: 'set', merge: true, data: payload });
      return;
    }
    const writePromise = setDoc(doc(db, 'archival_photos', photo.id), payload, { merge: true });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT_OR_BACKOFF')), 6000)
    );
    await Promise.race([writePromise, timeoutPromise]);
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

/**
 * Delete or mark an archival photo as deleted in Firestore archival_photos/{id}.
 */
export async function deleteArchivalPhotoFromCloud(photoId: string, photo?: ArchivalPhoto | null): Promise<void> {
  if (!photoId) return;
  assertQuotaAvailable();
  if (isModeratorMode() && !(photo && isMemoryPhoto(photo))) {
    stashAttachment({ collection: 'archival_photos', key: photoId, op: 'set', data: { id: photoId, deleted: true, updatedAt: Date.now() } });
    return;
  }
  try {
    await setDoc(doc(db, 'archival_photos', photoId), {
      id: photoId,
      deleted: true,
      updatedAt: Date.now()
    });
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

/**
 * Subscribe directly to the dedicated notable_figures collection so admin additions/edits/deletions
 * in "أعلام العائلة" sync instantaneously across all websites (<300ms).
 */
export function subscribeToNotableFigures(
  onUpdate: (cloudNotables: NotableFigure[], deletedIds: string[]) => void,
  onError?: (err: any) => void
): () => void {
  let unsub: (() => void) | null = null;
  try {
    unsub = subscribeCollectionDelta(
      'notable_figures',
      (deltaDocs) => {
        // التحميل بالفروقات: نفس شكل الوثائق السابق (id + data())
        const snapshot = {
          forEach: (fn: (d: { id: string; data: () => any }) => void) =>
            deltaDocs.forEach((d) => fn({ id: d.id, data: () => d.data }))
        };
        const figures: NotableFigure[] = [];
        const deletedIds: string[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const docTs = typeof data?.updatedAt === 'number' ? data.updatedAt : (data?.createdAt || 0);
          if (data?.deleted || (LEGACY_REMOVED_NOTABLE_IDS.has(docSnap.id) && docTs <= 1704067300000)) {
            deletedIds.push(docSnap.id);
          } else if (data && data.id && data.name) {
            figures.push({
              id: data.id,
              personKey: data.personKey || 'oF',
              name: data.name,
              title: data.title || '',
              branch: data.branch || 'عائلة الفردان',
              birthDeath: data.birthDeath || '',
              era: data.era || undefined,
              biography: data.biography || '',
              achievements: Array.isArray(data.achievements) ? data.achievements : [],
              photo: data.photo || undefined,
              manuscripts: Array.isArray(data.manuscripts) ? data.manuscripts : [],
              createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
              updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
              deleted: false
            });
          }
        });
        if (figures.length > 0 || deletedIds.length > 0) {
          onUpdate(figures, deletedIds);
        }
      },
      (err) => {
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        if (onError) onError(err);
      }
    );
    return () => {
      if (unsub) {
        try { unsub(); } catch {}
      }
    };
  } catch {
    return () => {};
  }
}

export async function syncNotableFigureToCloud(figure: NotableFigure): Promise<void> {
  if (!figure?.id) return;
  assertQuotaAvailable();
  try {
    const payload = sanitizeForFirestore({
      ...figure,
      deleted: figure.deleted === true,
      updatedAt: figure.updatedAt || Date.now()
    });
    const writePromise = setDoc(doc(db, 'notable_figures', figure.id), payload, { merge: true });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT_OR_BACKOFF')), 6000)
    );
    await Promise.race([writePromise, timeoutPromise]);
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

export async function deleteNotableFigureFromCloud(figureId: string, deletedAt?: number): Promise<void> {
  if (!figureId) return;
  assertQuotaAvailable();
  try {
    const writePromise = setDoc(
      doc(db, 'notable_figures', figureId),
      {
        id: figureId,
        deleted: true,
        updatedAt: deletedAt || Date.now()
      },
      { merge: true }
    );
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT_OR_BACKOFF')), 6000)
    );
    await Promise.race([writePromise, timeoutPromise]);
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

/**
 * Subscribe directly to the dedicated settings/contactInfo Firestore document.
 */
export function subscribeToContactInfo(
  onUpdate: (info: ContactInfo) => void,
  onError?: (err: any) => void
): () => void {
  let unsub: (() => void) | null = null;
  try {
    unsub = onSnapshot(
      SETTINGS_CONTACT_REF,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as ContactInfo;
          if (data) {
            onUpdate(resolveContactInfo(data));
          }
        }
      },
      (err) => {
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        if (onError) onError(err);
      }
    );
    return () => {
      if (unsub) {
        try { unsub(); } catch {}
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Fetch dedicated contactInfo from settings/contactInfo Firestore document.
 */
export async function getCloudContactInfo(): Promise<ContactInfo | null> {
  if (isFirestoreQuotaExhausted()) return null;
  try {
    const snap = await getDoc(SETTINGS_CONTACT_REF);
    if (snap.exists()) {
      return resolveContactInfo(snap.data() as ContactInfo);
    }
  } catch (e: any) {
    if (isQuotaError(e)) {
      tripFirestoreCircuitBreaker();
    }
  }
  return null;
}

/**
 * Save dedicated contact info to settings/contactInfo in Firestore.
 */
export async function syncContactInfoToCloud(info: ContactInfo): Promise<void> {
  // المشرف: بيانات التواصل تمر بالمراجعة وتُكتب عند الموافقة (applyPendingChange)
  if (isModeratorMode()) return;
  assertQuotaAvailable();
  try {
    const payload = sanitizeForFirestore({
      ...resolveContactInfo(info),
      updatedAt: Date.now()
    });

    const writePromise = setDoc(SETTINGS_CONTACT_REF, payload, { merge: true });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT_OR_BACKOFF')), 5000)
    );

    await Promise.race([writePromise, timeoutPromise]);
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

let pendingCloudWriteTimer: ReturnType<typeof setTimeout> | null = null;
let latestPendingState: FamilyState | null = null;
// كتابة واحدة فقط في الطريق: إذا جاءت تعديلات أثناءها تُدمج وتُرسل آخر نسخة بعد انتهائها
// (يمنع تراكم عشرات النسخ الكاملة من الشجرة في طابور الرفع عند رفع صور كثيرة متتالية)
let cloudWriteInFlight: Promise<unknown> | null = null;
let cloudRerunAfterFlight = false;
const STATE_PAYLOAD_KEYS = [
  'members', 'photos', 'over', 'removed', 'spouses', 'mothers',
  'archivalPhotos', 'notableFigures', 'contactInfo', 'privacyModeEnabled',
  'deletedPhotos', 'deletedArchivalIds'
];
const MIN_CLOUD_WRITE_INTERVAL_MS = 2000;
const MAX_CLOUD_WRITES_PER_HOUR = 120;
let lastStateSignature: string | null = null;
let lastCloudWriteAt = 0;

// عدّاد الكتابات محفوظ في المتصفح (لا يُصفَّر عند إعادة تحميل الصفحة)،
// ومشترك بين كل نوافذ الموقع المفتوحة على نفس الجهاز: حماية من استنزاف حصة Firebase اليومية.
const WRITE_LOG_KEY = 'alfardan-cloud-writes-v1';
function readWriteLog(now: number): number[] {
  try {
    const raw = localStorage.getItem(WRITE_LOG_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((t: any) => typeof t === 'number' && now - t < 3600000) : [];
  } catch {
    return [];
  }
}
function writeWriteLog(list: number[]) {
  try {
    localStorage.setItem(WRITE_LOG_KEY, JSON.stringify(list.slice(-MAX_CLOUD_WRITES_PER_HOUR - 5)));
  } catch {
    /* التخزين غير متاح */
  }
}

function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function computeStateSignature(data: any): string {
  const picked: Record<string, any> = {};
  for (const k of STATE_PAYLOAD_KEYS) {
    if (data && data[k] !== undefined) picked[k] = data[k];
  }
  return stableStringify(picked);
}
const recentlyDeletedPhotoKeys = new Set<string>();

export function markPhotoDeletedForCloud(key: string): void {
  if (key) {
    recentlyDeletedPhotoKeys.add(key);
  }
}

export function clearPhotoDeletedForCloud(key: string): void {
  if (key) {
    recentlyDeletedPhotoKeys.delete(key);
  }
}

/**
 * Save current state to Firestore so all connected devices update in real-time.
 * Coalesces rapid back-to-back calls within 200ms to prevent duplicate write bursts.
 */
export async function syncFamilyStateToCloud(state: FamilyState): Promise<void | 'TIMEOUT_OR_BACKOFF'> {
  if (TREE_STORAGE_MODE === 'people') {
    if (isFirestoreQuotaExhausted()) {
      const quotaErr: any = new Error('Firestore quota exhausted');
      quotaErr.code = 'resource-exhausted';
      throw quotaErr;
    }
    try {
      return await syncPeopleStateToCloud(state, recentlyDeletedPhotoKeys);
    } catch (err: any) {
      if (isQuotaError(err)) tripFirestoreCircuitBreaker();
      throw err;
    }
  }
  latestPendingState = state;
  if (pendingCloudWriteTimer) {
    clearTimeout(pendingCloudWriteTimer);
  }

  const writeDelay = Math.max(25, MIN_CLOUD_WRITE_INTERVAL_MS - (Date.now() - lastCloudWriteAt));
  return new Promise((resolve, reject) => {
    pendingCloudWriteTimer = setTimeout(async () => {
      pendingCloudWriteTimer = null;
      const targetState = latestPendingState;
      if (!targetState) {
        resolve();
        return;
      }
      if (cloudWriteInFlight) {
        // سيتم إرسال آخر نسخة تلقائياً بعد انتهاء الكتابة الحالية
        cloudRerunAfterFlight = true;
        resolve();
        return;
      }
      if (isFirestoreQuotaExhausted()) {
        const quotaErr: any = new Error('Firestore quota exhausted');
        quotaErr.code = 'resource-exhausted';
        console.error('Firestore sync error:', quotaErr.code, quotaErr.message);
        reject(quotaErr);
        return;
      }

      try {
        const safeContact = resolveContactInfo(targetState.contactInfo);
        // Photos are saved to public/avatars/[id].jpg and referenced as /avatars/[id].jpg?v=[timestamp].
        // Never store Base64 images in Firebase; only store clean /avatars/ or http(s) paths.
        const compactPhotos: Record<string, string> = {};
        for (const [k, v] of Object.entries(targetState.photos || {})) {
          if (typeof v !== 'string') continue;
          if (v === '' || v.startsWith('/avatars/') || v.startsWith('http://') || v.startsWith('https://') || v.startsWith('cloud:')) {
            compactPhotos[k] = v;
          }
        }
        for (const delKey of recentlyDeletedPhotoKeys) {
          if (!targetState.photos?.[delKey]) {
            compactPhotos[delKey] = '';
          }
        }

        // Keep archivalPhotos in family_tree/state compact (<90KB per item) while syncing full items to archival_photos/{id}
        const compactArchivalPhotos: ArchivalPhoto[] = [];
        for (const ap of targetState.archivalPhotos || []) {
          if (!ap || !ap.id) continue;
          if (typeof ap.url === 'string' && ap.url.startsWith('data:image/')) {
            if (ap.url.length < 90000) {
              compactArchivalPhotos.push(ap);
            }
          } else {
            compactArchivalPhotos.push(ap);
          }
        }

        // Keep notableFigures in family_tree/state compact while syncing full items to notable_figures/{id}
        const compactNotableFigures: NotableFigure[] = [];
        for (const nf of targetState.notableFigures || []) {
          if (!nf || !nf.id) continue;
          const sanitizedManuscripts = (nf.manuscripts || []).filter((ms) => {
            return ms && typeof ms.url === 'string' && ms.url.length < 90000;
          });
          const sanitizedPhoto =
            nf.photo && nf.photo.startsWith('data:image/') && nf.photo.length >= 90000
              ? undefined
              : nf.photo;
          compactNotableFigures.push({
            ...nf,
            photo: sanitizedPhoto,
            manuscripts: sanitizedManuscripts
          });
        }

        const payload = sanitizeForFirestore({
          members: deduplicateMembers(targetState.members || []),
          photos: compactPhotos,
          over: targetState.over || {},
          removed: targetState.removed || [],
          spouses: targetState.spouses || {},
          mothers: targetState.mothers || {},
          archivalPhotos: compactArchivalPhotos,
          notableFigures: compactNotableFigures,
          contactInfo: safeContact,
          privacyModeEnabled: typeof targetState.privacyModeEnabled === 'boolean' ? targetState.privacyModeEnabled : true,
          deletedPhotos: targetState.deletedPhotos || {},
          deletedArchivalIds: targetState.deletedArchivalIds || {},
          updatedAt: normalizeTimestamp(targetState.updatedAt) || normalizeTimestamp(Date.now())
        });

        const signature = computeStateSignature(payload);
        if (signature === lastStateSignature) {
          resolve();
          return;
        }
        const nowTs = Date.now();
        const cloudWriteTimestamps = readWriteLog(nowTs);
        if (cloudWriteTimestamps.length >= MAX_CLOUD_WRITES_PER_HOUR) {
          const capErr: any = new Error('Local Firestore write cap reached');
          capErr.code = 'local-write-cap';
          console.error('⛔ Firestore write cap reached:', cloudWriteTimestamps.length);
          reject(capErr);
          return;
        }
        cloudWriteTimestamps.push(nowTs);
        writeWriteLog(cloudWriteTimestamps);
        lastCloudWriteAt = nowTs;
        lastStateSignature = signature;
        console.info(`☁️ Firestore write #${cloudWriteTimestamps.length} (last hour)`);

        const writePromise = setDoc(STATE_DOC_REF, payload, { merge: true });
        writePromise.catch((bgErr: any) => {
          lastStateSignature = null;
          if (isQuotaError(bgErr)) {
            tripFirestoreCircuitBreaker();
          }
        });
        const flight = writePromise
          .catch(() => {})
          .finally(() => {
            if (cloudWriteInFlight === flight) cloudWriteInFlight = null;
            if (cloudRerunAfterFlight) {
              cloudRerunAfterFlight = false;
              if (latestPendingState) syncFamilyStateToCloud(latestPendingState).catch(() => {});
            }
          });
        cloudWriteInFlight = flight;
        const timeoutPromise = new Promise<'TIMEOUT_OR_BACKOFF'>((resolveTimeout) =>
          setTimeout(() => resolveTimeout('TIMEOUT_OR_BACKOFF'), 30000)
        );

        const raceResult = await Promise.race([writePromise, timeoutPromise]);
        if (raceResult === 'TIMEOUT_OR_BACKOFF') {
          resolve('TIMEOUT_OR_BACKOFF');
          return;
        }
        resolve();
      } catch (err: any) {
        if (err?.message === 'TIMEOUT_OR_BACKOFF' || err?.code === 'TIMEOUT_OR_BACKOFF') {
          resolve('TIMEOUT_OR_BACKOFF');
          return;
        }
        lastStateSignature = null;
        console.error('Firestore sync error:', err?.code, err?.message);
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        reject(err);
      }
    }, writeDelay);
  });
}

/**
 * Check if initial Firestore state exists or if local state has newer members (e.g. 1307 names).
 */
export async function ensureCloudInitialized(localState: FamilyState): Promise<void> {
  // في النظام الجديد لا تهيئة تلقائية أبداً: البيانات تأتي من الترحيل فقط
  if (TREE_STORAGE_MODE === 'people') return;
  if (isFirestoreQuotaExhausted()) return;
  try {
    const snap = await getDoc(STATE_DOC_REF);
    if (!snap.exists()) {
      await syncFamilyStateToCloud(localState);
    } else {
      const data = snap.data();
      const cloudTs = typeof data?.updatedAt === 'number' ? normalizeTimestamp(data.updatedAt) : 0;
      const localTs = typeof localState?.updatedAt === 'number' ? normalizeTimestamp(localState.updatedAt) : 0;
      const cloudMembersCount = Array.isArray(data?.members) ? data.members.length : 0;
      const localMembersCount = Array.isArray(localState?.members) ? localState.members.length : 0;
      if (localTs > cloudTs || localMembersCount > cloudMembersCount) {
        await syncFamilyStateToCloud(localState);
      }
    }
  } catch (e: any) {
    if (isQuotaError(e)) {
      tripFirestoreCircuitBreaker();
    }
  }
}
