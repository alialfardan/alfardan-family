/**
 * دور الداخل الحالي: المالك (المشرف العام) أو مشرف تحتاج تعديلاته موافقة المالك.
 * ملف صغير بلا اعتماديات حتى يستطيع أي جزء من الموقع معرفة الدور دون حلقات استيراد.
 */
export type AdminRole = 'owner' | 'moderator' | null;

export interface AdminRoleState {
  role: AdminRole;
  uid: string | null;
  name: string | null;
  /** مشرف بصلاحية كاملة في الشجرة: إضافاته وتعديلاته وحذفه تُنشر مباشرة (قرار المالك 20 ديسمبر 2026) */
  treeFull?: boolean;
  /** مشرف عام ثانٍ (محمد): صلاحيات المالك كاملة، لكن توزيع المهام للمدير العام وحده */
  coOwner?: boolean;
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

/** المدير العام (المالك الأصلي الثابت): وحده يوزّع المهام على المشرفين */
export function isPrimaryOwner(): boolean {
  return current.role === 'owner' && current.coOwner !== true;
}

/** هل الداخل مشرف بصلاحية كاملة في الشجرة (يكتب الأسماء مباشرة بلا مراجعة)؟ */
export function isTreeFullEditor(): boolean {
  return current.role === 'moderator' && current.treeFull === true;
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
