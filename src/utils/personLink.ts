/**
 * رابط خاص لكل شخص: https://alfardanfamily.com/p/<مفتاح الشخص>
 * - يفتح الموقع على بطاقة الشخص مباشرة.
 * - صفحات /p/<المفتاح>/ تُبنى عند النشر (scripts/build-person-pages.mjs) حتى تظهر
 *   معاينة الرابط في الواتساب باسم الشخص (للرجال فقط؛ النساء بمعاينة عامة للخصوصية).
 */
export const SITE_ORIGIN = 'https://alfardanfamily.com';

/** رابط بطاقة الشخص. يستخدم عنوان الموقع الرسمي دائماً حتى من المعاينة. */
export function buildPersonUrl(key: string): string {
  return `${SITE_ORIGIN}/p/${encodeURIComponent(key)}`;
}

/** يستخرج مفتاح الشخص من مسار مثل /p/o70 أو /p/o70/ */
export function parsePersonPath(pathname: string): string | null {
  const m = pathname.match(/^\/p\/([^/?#]+)\/?$/);
  if (!m) return null;
  try {
    const key = decodeURIComponent(m[1]).trim();
    return key && key.length <= 200 ? key : null;
  } catch {
    return null;
  }
}

/**
 * مشاركة الرابط: قائمة المشاركة في الهاتف (واتساب وغيره)، وإلا نسخ الرابط.
 * يعيد 'shared' أو 'copied' أو 'cancelled' أو 'failed'.
 */
export async function sharePersonLink(title: string, text: string, url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: ShareData) => Promise<void> }) : null;
  if (nav?.share) {
    try {
      await nav.share({ title, text, url });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
      // نكمل إلى النسخ
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = `${text}\n${url}`;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok ? 'copied' : 'failed';
    } catch {
      return 'failed';
    }
  }
}
