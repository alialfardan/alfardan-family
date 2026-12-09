import { doc, setDoc, onSnapshot, query, collection, where } from 'firebase/firestore';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';
import { loadPhotoManifest, photoUrl } from './photoManifest';
import { isR2Enabled, uploadPhotoToR2 } from './r2Photos';

/**
 * يرفع الصورة الشخصية ويعيد القيمة التي تُحفظ في بيانات الشخص:
 * مع R2 رابط الصورة الدائم، وإلا الطريقة القديمة cloud:key?v=.
 */
export async function uploadAvatarPhoto(key: string, dataUrl: string, v: number): Promise<{ value: string; queued: boolean }> {
  if (isR2Enabled()) {
    const url = await uploadPhotoToR2(key.startsWith('grave_') ? 'graves' : 'avatars', dataUrl);
    // رقم النسخة في الرابط: يميّز الصورة الجديدة عن وقت حذف القديمة
    return { value: `${url}${url.includes('?') ? '&' : '?'}v=${v}`, queued: false };
  }
  const r = await saveAvatarToCloud(key, dataUrl);
  return { value: `cloud:${key}?v=${v}`, queued: r === 'queued' };
}
import { subscribeCollectionDelta } from './deltaSync';
import { isModeratorMode } from './role';
import { stashAttachment } from './moderation';

export function compressAvatarDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxSide = 400;
        let width = img.width || maxSide;
        let height = img.height || maxSide;

        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas-context-failed'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.8);
        resolve(compressed);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('image-load-failed'));
    img.src = dataUrl;
  });
}

const AVATAR_SAVE_WAIT_MS = 20_000;

/**
 * 'ok': وصلت الصورة للخادم. 'queued': الاتصال بطيء، والصورة محفوظة على الجهاز
 * (ذاكرة Firestore المحلية) ويكتمل رفعها في الخلفية تلقائياً.
 * لا ينتظر بلا نهاية حتى لا يبدو زر الحفظ معطّلاً.
 */
export async function saveAvatarToCloud(key: string, rawDataUrl: string): Promise<'ok' | 'queued'> {
  const dataUrl = await compressAvatarDataUrl(rawDataUrl);
  if (dataUrl.length > 250000) {
    const err: any = new Error('Avatar dataUrl exceeds 250000 characters');
    err.code = 'image-too-large';
    throw err;
  }
  if (isModeratorMode()) {
    // المشرف: الصورة تُرفق بطلبه المعلّق وتُنشر عند موافقة المالك
    stashAttachment({ collection: 'member_avatars', key, op: 'set', data: { key, dataUrl, deleted: false } });
    return 'ok';
  }
  const write = setDoc(doc(db, 'member_avatars', key), {
    key,
    dataUrl,
    updatedAt: Date.now()
  });
  // إذا فشلت الكتابة بعد انتهاء المهلة، لا نترك خطأ غير معالج
  write.catch((bgErr) => console.warn('member_avatars background write failed:', bgErr));
  return Promise.race([
    write.then(() => 'ok' as const),
    new Promise<'queued'>((r) => setTimeout(() => r('queued'), AVATAR_SAVE_WAIT_MS))
  ]);
}

export async function deleteAvatarFromCloud(key: string): Promise<void> {
  if (isModeratorMode()) {
    stashAttachment({ collection: 'member_avatars', key, op: 'set', data: { key, dataUrl: '', deleted: true } });
    return;
  }
  // حذف "ناعم": نترك علامة deleted حتى يعرف كل الزوار بالحذف عبر التحميل بالفروقات
  await setDoc(doc(db, 'member_avatars', key), {
    key,
    dataUrl: '',
    deleted: true,
    updatedAt: Date.now()
  });
}

export function subscribeToCloudAvatars(
  onUpdate: (avatars: Record<string, string>) => void
): () => void {
  let stopped = false;
  let unsub: (() => void) | null = null;
  (async () => {
    const manifest = await loadPhotoManifest();
    if (stopped) return;
    if (!manifest) {
      // لا ملفات ثابتة: الطريقة السابقة (التحميل بالفروقات من Firestore)
      unsub = subscribeDeltaAvatars(onUpdate);
      return;
    }
    // الصور من الملفات الثابتة (بلا قراءات)، ثم الأحدث منها فقط من Firestore
    const base: Record<string, string> = {};
    for (const [k, f] of Object.entries(manifest.avatars)) base[k] = photoUrl(f);
    const live: Record<string, string | null> = {};
    const emit = () => {
      const out = { ...base };
      for (const [k, v] of Object.entries(live)) {
        if (v) out[k] = v;
        else delete out[k];
      }
      onUpdate(out);
    };
    emit();
    if (isFirestoreQuotaExhausted()) return;
    try {
      unsub = onSnapshot(
        query(collection(db, 'member_avatars'), where('updatedAt', '>', manifest.since.avatars || 0)),
        (qs) => {
          qs.forEach((d) => {
            const data = d.data();
            const k = data?.key || d.id;
            live[k] = !data?.deleted && typeof data?.dataUrl === 'string' && data.dataUrl ? data.dataUrl : null;
          });
          emit();
        },
        (err) => {
          if (String(err?.code || err?.message || '').toLowerCase().includes('exhausted')) tripFirestoreCircuitBreaker();
        }
      );
    } catch {
      /* تبقى الصور الثابتة */
    }
  })();
  return () => {
    stopped = true;
    unsub?.();
  };
}

function subscribeDeltaAvatars(
  onUpdate: (avatars: Record<string, string>) => void
): () => void {
  // التحميل بالفروقات: الزيارات المتكررة تقرأ الصور المتغيّرة فقط بدل كل الصور
  return subscribeCollectionDelta(
    'member_avatars',
    (docs) => {
      const map: Record<string, string> = {};
      docs.forEach(({ id, data }) => {
        if (data?.deleted) return;
        const k = data?.key || id;
        if (k && typeof data?.dataUrl === 'string' && data.dataUrl) {
          map[k] = data.dataUrl;
        }
      });
      onUpdate(map);
    },
    (err) => {
      console.warn('member_avatars subscription error:', err);
    }
  );
}
