/**
 * إشعار المشرف العام في تيليغرام حين يرسل مشرف طلب مراجعة.
 * يمر عبر خدمة الصور على Cloudflare (رمز البوت سرّ هناك، لا في الموقع).
 * الطلبات المتتالية تُجمع في رسالة واحدة (انتظار قصير بعد آخر طلب).
 */
import { auth } from './config';
import { getAdminRole } from './role';
import { PHOTOS_SERVICE_URL } from './r2Photos';
import type { PendingPersonChange, PendingAttachment } from './moderation';

let nameOf: (key: string) => string | null = () => null;
/** يضبطه التطبيق ليعرف أسماء الأشخاص من الشجرة. */
export function setNotifyNameResolver(fn: (key: string) => string | null): void {
  nameOf = fn;
}

const SECTION: Record<string, string> = {
  family_videos: 'فيديو',
  notable_figures: 'عَلَم من أعلام العائلة',
  archival_photos: 'وثيقة أو صورة أرشيف',
  settings: 'خبر'
};

function personLabel(p: PendingPersonChange): string {
  const a: any = p.after || {};
  const key = a.m ? 'a' + a.k : a.k || p.id;
  return a.m?.name || a.ov?.name || nameOf(key) || key;
}

/** سطور قصيرة تصف الطلب. */
export function summarizeRequest(people: PendingPersonChange[], attachments: PendingAttachment[] = []): string[] {
  const out: string[] = [];
  for (const p of people) {
    const a: any = p.after || {};
    const b: any = p.before || {};
    const n = personLabel(p);
    if (a.m && !b.m) out.push(`إضافة فرد: ${n}`);
    else if (a.rm && !b.rm) out.push(`إلغاء اسم: ${n}`);
    else {
      const what: string[] = [];
      if (JSON.stringify(a.ph ?? null) !== JSON.stringify(b.ph ?? null)) what.push('صورة شخصية');
      const ga = a.ov?.graveImageUrl ?? a.m?.graveImageUrl;
      const gb = b.ov?.graveImageUrl ?? b.m?.graveImageUrl;
      if (JSON.stringify(ga ?? null) !== JSON.stringify(gb ?? null)) what.push('صورة قبر');
      out.push(`${what.length ? what.join(' و') : 'تعديل'}: ${n}`);
    }
  }
  for (const at of attachments) {
    const s = SECTION[at.collection];
    if (s) out.push(s);
  }
  return out;
}

let queue: { count: number; lines: string[] } = { count: 0, lines: [] };
let timer: ReturnType<typeof setTimeout> | null = null;
const WAIT_MS = 20_000;

async function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!queue.count || !PHOTOS_SERVICE_URL) return;
  const batch = queue;
  queue = { count: 0, lines: [] };
  try {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    await fetch(`${PHOTOS_SERVICE_URL}/notify`, {
      method: 'POST',
      keepalive: true,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: getAdminRole().name || 'مشرف',
        count: batch.count,
        lines: batch.lines.slice(0, 12),
        more: Math.max(0, batch.lines.length - 12)
      })
    });
  } catch {
    /* الإشعار تكميلي: الطلب نفسه محفوظ ويظهر في المراجعات */
  }
}

/** يُستدعى بعد حفظ طلب المشرف بنجاح. */
export function queueModeratorNotification(lines: string[]): void {
  if (getAdminRole().role !== 'moderator') return;
  queue.count += 1;
  queue.lines.push(...(lines.length ? lines : ['تعديل']));
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), WAIT_MS);
}

if (typeof document !== 'undefined') {
  // إن أغلق المشرف الصفحة قبل انتهاء الانتظار: نرسل فوراً
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && queue.count) void flush();
  });
}
