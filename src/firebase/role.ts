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
