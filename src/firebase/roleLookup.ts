/**
 * معرفة دور الداخل بأمان: لا يُفترض أبداً أن الداخل هو المدير العام لأن القراءة تعثّرت.
 * (كان فشل القراءة لحظة ضعف الاتصال يُظهر للمشرف العام محمد اسم المدير العام علي وصورته.)
 *   1) الدور من قاعدة البيانات.  2) عند التعثّر: آخر دور مؤكد لهذا الحساب على هذا الجهاز.
 *   3) بلا دور مؤكد: تُعاد المحاولة حتى تنجح، ويبقى الداخل كزائر إلى أن يُعرف دوره.
 * ملف بلا اعتماديات حتى يُختبر وحده. الصلاحيات الفعلية تحميها قواعد Firestore دائماً.
 */
export interface LoadedRole {
  role: 'owner' | 'moderator';
  /** null مع owner: المدير العام · null مع moderator: حساب موقوف */
  name: string | null;
  personKey?: string | null;
  treeFull?: boolean;
  coOwner?: boolean;
}

/** نتيجة قراءة admin_roles/{uid} */
export interface RoleSnap {
  exists: boolean;
  fromCache: boolean;
  data: Record<string, any> | null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const keyOf = (uid: string) => `alfardan_role_${uid}`;

export function parseRole(snap: RoleSnap): LoadedRole | null {
  if (!snap.exists) {
    // «لا مستند» من ذاكرة الجهاز قد تكون قديمة (قبل تعيينه مشرفاً): لا تكفي لاعتباره المدير العام
    return snap.fromCache ? null : { role: 'owner', name: null };
  }
  const d = snap.data || {};
  if (d.role !== 'owner' && d.role !== 'moderator') return { role: 'moderator', name: null };
  if (d.active === false) return { role: 'moderator', name: null };
  const personKey = typeof d.personKey === 'string' ? d.personKey : null;
  return d.role === 'owner'
    ? { role: 'owner', name: d.name || 'المشرف العام', personKey, coOwner: true }
    : { role: 'moderator', name: d.name || 'مشرف', personKey, treeFull: d.treeFull === true };
}

function lastKnown(uid: string, store: Store | null): LoadedRole | null {
  try {
    const r = JSON.parse(store?.getItem(keyOf(uid)) || 'null');
    return r && (r.role === 'owner' || r.role === 'moderator') ? r : null;
  } catch {
    return null;
  }
}

export async function resolveRole(
  uid: string,
  read: () => Promise<RoleSnap>,
  opts: { store: Store | null; cancelled: () => boolean; onRetry?: () => void; wait?: (ms: number) => Promise<void> }
): Promise<LoadedRole | null> {
  const wait = opts.wait || ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; !opts.cancelled(); i++) {
    const r = await read().then(parseRole, () => null);
    if (r) {
      try {
        opts.store?.setItem(keyOf(uid), JSON.stringify(r));
      } catch {
        /* تجاهل */
      }
      return r;
    }
    const known = lastKnown(uid, opts.store);
    if (known) return known;
    if (i === 0) opts.onRetry?.();
    await wait(Math.min(1500 * 2 ** i, 20000));
  }
  return null;
}
