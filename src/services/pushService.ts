/**
 * الإشعارات الحقيقية (Firebase Cloud Messaging): تصل إلى الهاتف والموقع مغلق.
 *
 * الاشتراك: إذن الجهاز ← رقم الجهاز من Firebase ← يُحفظ في push_tokens/<بصمة الرقم>
 *   (كتابة واحدة، وتجديد أسبوعي فقط). لا اسم ولا رقم هاتف.
 * الإرسال: المالك يحفظ الإشعار في notifications ثم يطلب من خدمة الصور تشغيل الإرسال
 *   (push-notify.yml)، فيصل لكل الأجهزة المشتركة خلال دقيقة تقريباً.
 * آيفون: يعمل فقط بعد «إضافة الموقع إلى الشاشة الرئيسية» وفتحه من الأيقونة.
 */
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { app, auth, db } from '../firebase/config';
import { PHOTOS_SERVICE_URL } from '../firebase/r2Photos';

const LS_HASH = 'fardan_push_hash';
const LS_AT = 'fardan_push_at';
const REFRESH_MS = 7 * 86400_000;

export type PushSupport = 'ok' | 'ios-install' | 'unsupported';

function isIOS(): boolean {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

/** هل يمكن تفعيل الإشعارات الحقيقية على هذا الجهاز؟ */
export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  const base = 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
  if (isIOS() && !isStandalone()) return 'ios-install';
  return base ? 'ok' : 'unsupported';
}

/** بصمة رقم الجهاز المحفوظة (للإشعار التجريبي)، أو null إن لم يشترك الجهاز */
export function pushHash(): string | null {
  try {
    return localStorage.getItem(LS_HASH);
  } catch {
    return null;
  }
}

export function isPushEnabled(): boolean {
  return !!pushHash() && typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

async function sha1Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function platform(): string {
  if (isIOS()) return 'ios';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return 'desktop';
}

/** يسجّل الجهاز (أو يجدّده) ويعيد البصمة. يفترض أن إذن الإشعارات مُنح. */
async function registerDevice(): Promise<string> {
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) throw new Error('unsupported');
  const reg = (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
  if (!token) throw new Error('no-token');
  if (!auth.currentUser) await signInAnonymously(auth);
  const hash = await sha1Hex(token);
  await setDoc(doc(db, 'push_tokens', hash), { t: token, at: serverTimestamp(), p: platform() });
  try {
    localStorage.setItem(LS_HASH, hash);
    localStorage.setItem(LS_AT, String(Date.now()));
  } catch {}
  return hash;
}

/**
 * زر «تفعيل الإشعارات»: يطلب الإذن ثم يسجّل الجهاز.
 * يعيد نصاً عربياً واضحاً للنتيجة.
 */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const sup = pushSupport();
  if (sup === 'ios-install') {
    return { ok: false, message: 'على الآيفون: اضغط زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»، وافتح الموقع من الأيقونة الجديدة، ثم فعّل الإشعارات.' };
  }
  if (sup === 'unsupported') return { ok: false, message: 'هذا المتصفح لا يدعم الإشعارات. جرّب Chrome أو Safari بعد تحديثه.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'لم يُسمح بالإشعارات. يمكنك السماح بها من إعدادات المتصفح أو الهاتف.' };
  try {
    await registerDevice();
    return { ok: true, message: 'تم تفعيل الإشعارات ✓ ستصلك أخبار العائلة على هذا الجهاز حتى والموقع مغلق.' };
  } catch {
    return { ok: false, message: 'تعذّر تفعيل الإشعارات الآن. تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.' };
  }
}

/** عند فتح الموقع: يجدّد رقم الجهاز مرة في الأسبوع فقط (كتابة واحدة) حتى لا يُعدّ جهازاً متروكاً. */
export async function refreshPushIfDue(): Promise<void> {
  try {
    if (!isPushEnabled() || pushSupport() !== 'ok') return;
    const at = Number(localStorage.getItem(LS_AT) || 0);
    if (Date.now() - at < REFRESH_MS) return;
    await registerDevice();
  } catch {
    // صامت: يُعاد في الزيارة التالية
  }
}

/** المالك: يطلب الإرسال الحقيقي (للجميع بمعرّف الإشعار، أو تجربة على جهازه). */
export async function requestPush(payload: { id: string } | { test: string }): Promise<{ ok: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return { ok: false, message: 'سجّل الدخول كمشرف عام أولاً.' };
  try {
    const token = await user.getIdToken();
    const r = await fetch(`${PHOTOS_SERVICE_URL}/push`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (r.ok) return { ok: true };
    if (r.status === 403) return { ok: false, message: 'الإرسال للهواتف خاص بالمشرف العام.' };
    if (r.status === 429) return { ok: false, message: 'أُرسلت إشعارات كثيرة خلال ساعة. حاول بعد قليل.' };
    return { ok: false, message: 'تعذّر طلب الإرسال للهواتف الآن.' };
  } catch {
    return { ok: false, message: 'تعذّر الاتصال بخدمة الإرسال. تأكد من الإنترنت.' };
  }
}
