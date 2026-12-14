/**
 * تأكيد الإتمام: القارئ يؤكد بنفسه ما قرأه (لا يُعدّ فتح الصفحات إتماماً):
 *  - قرأت كل ما حجزته.
 *  - قرأت جزءاً فقط: «قرأت حتى الصفحة …» فيُسجَّل ما قبلها، ويعود الباقي متاحاً لغيره.
 *  - لم أقرأ: إلغاء الحجز.
 */
import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { HeritageButton, HeritageModal } from '../../design-system';
import { SEGS, pagesOfSegs } from '../segments';
import { pagesWord } from '../describe';

export const FinishSheet: React.FC<{
  title: string;
  segs: number[];
  busy: boolean;
  onComplete: (onlySegs?: number[]) => void;
  onCancelReservation: () => void;
  onClose: () => void;
}> = ({ title, segs, busy, onComplete, onCancelReservation, onClose }) => {
  const pages = useMemo(() => pagesOfSegs(segs), [segs]);
  const [partial, setPartial] = useState(false);
  const [upTo, setUpTo] = useState<number | null>(null);
  const upToSegs = upTo ? segs.filter((i) => SEGS[i].page <= upTo) : [];

  return (
    <HeritageModal open size="sm" icon={Check} title="تأكيد القراءة" onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <p className="text-base text-slate-800">
          <span className="font-bold">{title}</span> · {pagesWord(pages.length)}
        </p>
        {!partial ? (
          <div className="grid grid-cols-1 gap-2">
            <HeritageButton variant="gold" size="lg" block disabled={busy} onClick={() => onComplete()}>
              <Check className="w-5 h-5" />
              {busy ? 'جارٍ التسجيل…' : 'نعم، قرأت كل ما حجزته'}
            </HeritageButton>
            {pages.length > 1 && (
              <HeritageButton variant="secondary" size="lg" block disabled={busy} onClick={() => setPartial(true)}>
                قرأت جزءاً منه فقط
              </HeritageButton>
            )}
            <HeritageButton variant="ghost" block disabled={busy} onClick={onCancelReservation}>
              لم أقرأ — ألغِ الحجز ليقرأه غيري
            </HeritageButton>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-base font-bold text-slate-800">قرأت حتى الصفحة:</p>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="آخر صفحة قرأتها">
              {pages.slice(0, -1).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={upTo === p}
                  onClick={() => setUpTo(p)}
                  className={`min-h-[52px] rounded-xl border-2 text-base font-bold cursor-pointer ${upTo === p ? 'bg-emerald-700 border-emerald-700 text-white' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-500'}`}
                >
                  {p}
                </button>
              ))}
            </div>
            {upTo && (
              <p className="text-sm text-slate-600">
                يُسجَّل لك {pagesWord(pages.filter((p) => p <= upTo).length)}، ويعود الباقي ({pagesWord(pages.filter((p) => p > upTo).length)}) متاحاً لغيرك.
              </p>
            )}
            <HeritageButton variant="gold" size="lg" block disabled={busy || !upTo} onClick={() => onComplete(upToSegs)}>
              <Check className="w-5 h-5" />
              {busy ? 'جارٍ التسجيل…' : 'سجّل ما قرأته'}
            </HeritageButton>
            <HeritageButton variant="ghost" block disabled={busy} onClick={() => setPartial(false)}>
              رجوع
            </HeritageButton>
          </div>
        )}
      </div>
    </HeritageModal>
  );
};

export default FinishSheet;
