import { collection, query, orderBy, limit, onSnapshot, addDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { isModeratorMode } from '../firebase/role';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from '../firebase/config';
import { isPushEnabled, requestPush } from './pushService';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

const NOTIFICATIONS_COLLECTION = collection(db, 'notifications');

/**
 * Check if browser supports Web Notifications
 */
export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Get current notification permission
 */
export function getNotificationPermission(): NotificationPermissionState {
  if (!isNotificationSupported()) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * إشعار في شريط إشعارات الجهاز. على الهاتف (أندرويد/آيفون المثبَّت) لا يعمل `new Notification`،
 * فيُعرض عبر عامل الخدمة (sw.js)، ثم الطريقة المباشرة على الكمبيوتر احتياطاً.
 */
export async function showSystemNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const options: NotificationOptions = { body, icon: '/notification-icon.png', badge: '/notification-badge.png', dir: 'rtl', lang: 'ar' };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((r) => setTimeout(() => r(null), 3000))
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch (err) {
    console.warn('Service worker notification failed:', err);
  }

  try {
    new Notification(title, options);
    return true;
  } catch (err) {
    console.warn('Could not display system notification:', err);
    return false;
  }
}

/**
 * Request notification permission from the user
 */
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNotificationSupported()) {
    return 'unsupported';
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      try {
        localStorage.setItem('fardan_notifications_enabled', 'true');
      } catch {}

      // Send initial welcome notification to confirm setup
      await showSystemNotification(
        'شجرة عائلة الفردان',
        'تم تفعيل الإشعارات. ستظهر لك الإشعارات العائلية على هذا الجهاز أثناء فتح الموقع.'
      );
    }
    return permission;
  } catch (err) {
    console.warn('Error requesting notification permission:', err);
    return Notification.permission;
  }
}

const LAST_SEEN_NOTIFICATION_KEY = 'fardan_last_seen_notification_id';

export function getLastSeenNotificationId(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_NOTIFICATION_KEY);
  } catch {
    return null;
  }
}

export function setLastSeenNotificationId(id: string): void {
  try {
    localStorage.setItem(LAST_SEEN_NOTIFICATION_KEY, id);
  } catch {}
}

/**
 * Subscribe to new notifications added in Firestore (with server/local fallback if quota is exhausted)
 * Uses dual-path dispatch: System notification via Service Worker & In-App Toast banner
 * Tracks lastSeenNotificationId in localStorage to prevent duplicate alerts
 */
export function listenToCloudNotifications(
  onNewNotification?: (notif: { id: string; title: string; body: string; createdAt: number }) => void
): () => void {
  const sessionStartTime = Date.now() - 3000;
  const processedDocIds = new Set<string>();
  let isFirstLoad = true;
  let unsubFirestore: (() => void) | null = null;

  const dispatchNotificationItem = (docId: string, title: string, body: string, createdAt: number) => {
    const lastSeenId = getLastSeenNotificationId();
    const isNewDoc = docId !== lastSeenId && !processedDocIds.has(docId);
    if (isNewDoc && createdAt > sessionStartTime) {
      processedDocIds.add(docId);
      setLastSeenNotificationId(docId);

      // 1. شريط إشعارات الجهاز — إلا إذا كان الجهاز مشتركاً في الإشعارات الحقيقية (تصله منها، فلا تكرار)
      if (!isPushEnabled()) showSystemNotification(title, body).catch(() => {});

      // 2. Dual-path path B: In-App Toast Banner
      if (onNewNotification) {
        onNewNotification({
          id: docId,
          title,
          body,
          createdAt
        });
      }
    }
  };

  // Listen to custom in-app/local broadcast events (works instantaneously even if Firestore quota is reached)
  const handleLocalBroadcast = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && detail.id) {
      dispatchNotificationItem(
        detail.id,
        detail.title || 'إشعار عائلي جديد',
        detail.body || '',
        detail.createdAt || Date.now()
      );
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('fardan-local-notification', handleLocalBroadcast);
  }

  if (!isFirestoreQuotaExhausted()) {
    try {
      const q = query(NOTIFICATIONS_COLLECTION, orderBy('createdAt', 'desc'), limit(1)) // آخر إشعار فقط: قراءة واحدة لكل زائر;

      unsubFirestore = onSnapshot(
        q,
        (snapshot) => {
          const lastSeenId = getLastSeenNotificationId();

          if (isFirstLoad) {
            isFirstLoad = false;
            if (!lastSeenId && !snapshot.empty) {
              const newest = snapshot.docs[0];
              setLastSeenNotificationId(newest.id);
            }
          }

          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const data = change.doc.data();
              const docId = change.doc.id;
              const createdAt = data.createdAt || 0;
              dispatchNotificationItem(
                docId,
                data.title || 'إشعار عائلي جديد',
                data.body || '',
                createdAt
              );
            }
          });
        },
        (err: any) => {
          const msg = String(err?.message || err || '');
          if (
            err?.code === 'resource-exhausted' ||
            msg.includes('resource-exhausted') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('Quota')
          ) {
            if (unsubFirestore) {
              try { unsubFirestore(); } catch {}
              unsubFirestore = null;
            }
            tripFirestoreCircuitBreaker();
          }
        }
      );
    } catch {
      unsubFirestore = null;
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('fardan-local-notification', handleLocalBroadcast);
    }
    if (unsubFirestore) {
      try { unsubFirestore(); } catch {}
    }
  };
}

/**
 * Send a new notification to all family members' devices (Admin only)
 */
export async function sendCloudNotification(
  title: string,
  body: string
): Promise<{ success: boolean; error?: string; warning?: string }> {
  if (isModeratorMode()) {
    return { success: false, error: 'إرسال الإشعارات للجميع خاص بالمشرف العام' };
  }
  const cleanTitle = title.trim();
  const cleanBody = body.trim();

  if (!cleanTitle || !cleanBody) {
    return { success: false, error: 'يرجى كتابة عنوان الإشعار ونص الرسالة' };
  }

  if (isFirestoreQuotaExhausted()) {
    return { success: false, error: 'تعذّر الإرسال الآن: انتهت حصة Firebase اليومية (تتجدد 11:00 صباحاً بتوقيت البحرين).' };
  }
  try {
    const writePromise = addDoc(NOTIFICATIONS_COLLECTION, {
      title: cleanTitle,
      body: cleanBody,
      createdAt: Date.now(),
      createdBy: 'المشرف المعتمد',
      source: 'web_admin'
    });
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_OR_BACKOFF')), 8000));
    const ref: any = await Promise.race([writePromise, timeoutPromise]);
    // الإرسال الحقيقي للهواتف (والموقع مغلق)
    const push = await requestPush({ id: ref.id });
    if (!push.ok) {
      return { success: true, warning: `حُفظ الإشعار ويظهر لمن يفتح الموقع، لكن لم يُرسل للهواتف: ${push.message || ''}` };
    }
    return { success: true };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (err?.code === 'resource-exhausted' || msg.includes('resource-exhausted') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota')) {
      tripFirestoreCircuitBreaker();
      return { success: false, error: 'تعذّر الإرسال: انتهت حصة Firebase اليومية (تتجدد 11:00 صباحاً بتوقيت البحرين).' };
    }
    if (msg === 'TIMEOUT_OR_BACKOFF') {
      return { success: false, error: 'لم يتأكد الإرسال بسبب بطء الاتصال. تحقّق بعد قليل قبل إعادة الإرسال حتى لا يتكرر.' };
    }
    return { success: false, error: 'تعذّر إرسال الإشعار. تأكد من الاتصال ومن تسجيل الدخول كمشرف عام.' };
  }
}

/**
 * إعلان للعائلة مرة واحدة فقط (المالك): يُحفظ في notifications/<id> الثابت ثم يُرسل للهواتف.
 * المعرّف الثابت (مثل khatma-start-3) يمنع التكرار مهما ضُغط الزر.
 */
export async function wasAnnounced(id: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'notifications', id))).exists();
  } catch {
    return false;
  }
}

export async function announceOnce(
  id: string,
  title: string,
  body: string,
  url = '/'
): Promise<{ ok: boolean; message: string }> {
  if (isModeratorMode()) return { ok: false, message: 'الإعلان للعائلة خاص بالمشرف العام.' };
  try {
    if (await wasAnnounced(id)) return { ok: true, message: 'أُرسل هذا الإعلان من قبل ✓' };
    await setDoc(doc(db, 'notifications', id), { title, body, url, createdAt: Date.now(), createdBy: 'المشرف المعتمد', source: 'web_admin' });
  } catch {
    return { ok: false, message: 'تعذّر حفظ الإعلان. تأكد من الدخول كمشرف عام ومن الاتصال.' };
  }
  const push = await requestPush({ id });
  return push.ok
    ? { ok: true, message: 'أُرسل الإعلان ✓ يصل لهواتف العائلة المشتركة خلال دقيقة تقريباً.' }
    : { ok: false, message: `حُفظ الإعلان ويظهر لمن يفتح الموقع، لكن لم يُرسل للهواتف: ${push.message || ''}` };
}
