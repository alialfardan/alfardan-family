/**
 * رفع الصور إلى Cloudflare R2 عبر خدمة alfardan-photos (cloudflare/photos-worker).
 * يُحفظ في Firebase رابط الصورة فقط، فلا تستهلك الصور من حصة القراءة.
 *
 * التفعيل: يكفي وضع عنوان الخدمة في PHOTOS_SERVICE_URL بعد نشرها. فارغ = معطّل (الطريقة القديمة).
 */
import { auth } from './config';

export const PHOTOS_SERVICE_URL = 'https://alfardan-photos.alward753.workers.dev';

export type R2PhotoKind = 'avatars' | 'graves' | 'archive' | 'notables';

function serviceUrl(): string {
  // للاختبار المحلي فقط: عنوان خدمة تجريبية من ذاكرة المتصفح على localhost
  try {
    if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      const dev = localStorage.getItem('alfardan_photos_service_dev');
      if (dev) return dev;
    }
  } catch {
    /* تجاهل */
  }
  return PHOTOS_SERVICE_URL;
}

export function isR2Enabled(): boolean {
  return !!serviceUrl();
}

/** هل الرابط صورة على خدمة R2؟ */
export function isR2PhotoUrl(url?: string | null): boolean {
  const base = serviceUrl();
  return !!base && typeof url === 'string' && url.startsWith(base.replace(/\/$/, '') + '/p/');
}

const UPLOAD_TIMEOUT_MS = 45_000;

/** يرفع صورة (data URL أو Blob) ويعيد رابطها الدائم. يرمي خطأ برمز واضح عند الفشل. */
export async function uploadPhotoToR2(kind: R2PhotoKind, image: string | Blob): Promise<string> {
  const base = serviceUrl().replace(/\/$/, '');
  if (!base) throw Object.assign(new Error('خدمة الصور غير مفعّلة'), { code: 'r2-disabled' });
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('سجّل دخولك كمشرف أولاً'), { code: 'permission-denied' });
  const token = await user.getIdToken();
  const blob = typeof image === 'string' ? await (await fetch(image)).blob() : image;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': blob.type || 'image/jpeg', 'X-Photo-Kind': kind },
      body: blob,
      signal: ctrl.signal
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok || typeof j.url !== 'string') {
      const code =
        j.message === 'not-admin' || res.status === 401 || res.status === 403
          ? 'permission-denied'
          : j.message === 'too-large'
            ? 'image-too-large'
            : `r2-${j.message || res.status}`;
      throw Object.assign(new Error(code), { code });
    }
    return j.url;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw Object.assign(new Error('انتهت مهلة رفع الصورة'), { code: 'r2-timeout' });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
