/**
 * تنبيه في وسط الشاشة عندما يضيف المشرف العام مهمة جديدة والموقع مفتوح عند المشرف.
 * بعد «حسناً» تبقى المهمة في قسم «تعديلاتي».
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing } from 'lucide-react';
import type { ModeratorNote, ModeratorNotesDoc } from '../firebase/moderatorNotes';
import { loadOwnerProfile, type OwnerProfile } from '../firebase/ownerProfile';
import { MemberAvatar } from './MemberAvatar';
import ModeratorTaskList from './ModeratorTaskList';

interface Props {
  uid: string;
  notes: ModeratorNotesDoc;
  items: ModeratorNote[];
  photoOf: (key: string) => string | null;
  onLocalChange: (next: ModeratorNotesDoc) => void;
  onOpenMine: () => void;
  onClose: () => void;
}

export default function NewTaskAlert({ uid, notes, items, photoOf, onLocalChange, onOpenMine, onClose }: Props) {
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  useEffect(() => {
    loadOwnerProfile().then(setOwner);
  }, []);

  return createPortal(
    <div className="hds-overlay fixed inset-0 sa-overlay z-[200001] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div role="alertdialog" aria-modal="true" aria-label="مهمة جديدة" className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white rounded-3xl shadow-2xl">
        <div className="relative bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white p-5 rounded-t-3xl overflow-hidden">
          <div aria-hidden className="absolute inset-0 opacity-[0.08] bg-[radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] bg-[length:14px_14px]" />
          <div className="relative flex items-center gap-3">
            <div className="relative w-14 h-14 flex-shrink-0">
              <div className="w-14 h-14 rounded-2xl overflow-hidden ring-2 ring-amber-300 bg-white/10">
                {owner?.personKey && (
                  <MemberAvatar src={photoOf(owner.personKey) || undefined} personKey={owner.personKey} name={owner.name} gender="m" imgClassName="w-full h-full object-cover" />
                )}
              </div>
              <span className="absolute -bottom-1.5 -left-1.5 w-7 h-7 rounded-full bg-amber-400 ring-2 ring-emerald-900 flex items-center justify-center animate-pulse motion-reduce:animate-none">
                <BellRing className="w-4 h-4 text-emerald-950" />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-amber-200 text-sm font-bold">{items.length > 1 ? `${items.length} مهام جديدة` : 'مهمة جديدة'}</p>
              <h2 className="text-lg font-extrabold font-['Alexandria'] leading-snug">من المشرف العام{owner?.name ? ` — ${owner.name}` : ''}</h2>
            </div>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <ModeratorTaskList uid={uid} notes={notes} items={items} onLocalChange={onLocalChange} showDone={false} />
          <p className="text-xs text-slate-500 text-center">تبقى مهامك محفوظة في قسم «تعديلاتي» حتى تنجزها.</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenMine}
              className="min-h-[48px] rounded-2xl border-2 border-emerald-700 text-emerald-800 font-bold text-sm cursor-pointer hover:bg-emerald-50"
            >
              فتح تعديلاتي
            </button>
            <button type="button" onClick={onClose} className="min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm cursor-pointer">
              حسناً
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
