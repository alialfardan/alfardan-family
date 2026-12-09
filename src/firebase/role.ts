/**
 * دور الداخل الحالي: المالك (المشرف العام) أو مشرف تحتاج تعديلاته موافقة المالك.
 * ملف صغير بلا اعتماديات حتى يستطيع أي جزء من الموقع معرفة الدور دون حلقات استيراد.
 */
export type AdminRole = 'owner' | 'moderator' | null;

export interface AdminRoleState {
  role: AdminRole;
  uid: string | null;
  name: string | null;
}

let current: AdminRoleState = { role: null, uid: null, name: null };
const listeners = new Set<(s: AdminRoleState) => void>();

export function getAdminRole(): AdminRoleState {
  return current;
}

export function setAdminRole(next: AdminRoleState): void {
  current = next;
  listeners.forEach((fn) => {
    try {
      fn(current);
    } catch {
      /* تجاهل */
    }
  });
}

/** هل الداخل مشرف تُرسل تعديلاته للمراجعة بدل نشرها؟ */
export function isModeratorMode(): boolean {
  return current.role === 'moderator';
}

export function onAdminRoleChange(fn: (s: AdminRoleState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ===== نشر مباشر للمشرف (أعلام العائلة ومرئياتها وصورها، والأخبار): يُظهر «نُشر للجميع» بدل «أُرسل للمراجعة» =====
const directListeners = new Set<() => void>();
let lastDirectSave = 0;

export function notifyModeratorDirectSave(): void {
  lastDirectSave = Date.now();
  directListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* تجاهل */
    }
  });
}

/** هل نشر المشرف شيئاً مباشرة خلال الثواني القليلة الماضية؟ */
export function recentModeratorDirectSave(ms = 4000): boolean {
  return Date.now() - lastDirectSave < ms;
}

export function onModeratorDirectSave(fn: () => void): () => void {
  directListeners.add(fn);
  return () => directListeners.delete(fn);
}
