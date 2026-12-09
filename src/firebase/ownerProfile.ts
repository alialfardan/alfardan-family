/**
 * بطاقة المشرف العام (اسمه المختصر ومفتاحه في الشجرة) في settings/ownerProfile.
 * عامة القراءة (الاسم والصورة موجودان أصلاً في الشجرة)، ويكتبها المالك فقط.
 * تُستعمل في رسالة ترحيب المالك، وبجانب «مهامك من المشرف العام» عند المشرفين.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from './config';

export interface OwnerProfile {
  name: string;
  personKey: string | null;
}

let cache: Promise<OwnerProfile | null> | null = null;

export function loadOwnerProfile(): Promise<OwnerProfile | null> {
  if (!cache) {
    cache = getDoc(doc(db, 'settings', 'ownerProfile'))
      .then((s) => {
        const d = s.exists() ? (s.data() as any) : null;
        return d && typeof d.name === 'string' ? { name: d.name, personKey: typeof d.personKey === 'string' ? d.personKey : null } : null;
      })
      .catch(() => {
        cache = null;
        return null;
      });
  }
  return cache;
}
