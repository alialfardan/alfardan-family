/**
 * نافذة المشرف من سجل الراحلين: يبدأ ختمة القرآن لروح المتوفى، أو يفتح الختمة القائمة ويشاركها.
 * قراءة واحدة عند الفتح (بحث عن ختمة الشخص)، وكتابة واحدة عند البدء.
 */
import React, { useEffect, useState } from 'react';
import { BookOpen, Share2, X } from 'lucide-react';
import { auth } from '../firebase/config';
import { createKhatma, findKhatmaForPerson, readCount, type Khatma, type KhatmaInfo } from './khatmaService';
import { buildKhatmaShareText } from './share';
import { openKhatmaPage } from './nav';
import { TOTAL_PAGES } from './quranData';

interface Props {
  personKey: string;
  fullName: string;
  female: boolean;
  info: KhatmaInfo;
  onClose: () => void;
}

const KhatmaStartModal: React.FC<Props> = ({ personKey, fullName, female, info, onClose }) => {
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const honor = female ? 'المرحومة' : 'المرحوم';

  useEffect(() => {
    let alive = true;
    findKhatmaForPerson(personKey)
      .then((x) => alive && setK(x))
      .catch(() => alive && (setK(null), setErr('تعذّر التحقق من وجود ختمة سابقة. تأكد من الاتصال.')));
    return () => {
      alive = false;
    };
  }, [personKey]);

  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      const id = await createKhatma(personKey, fullName, female, auth.currentUser?.uid || null, info);
      onClose();
      openKhatmaPage(id);
    } catch {
      setErr('تعذّر بدء الختمة. تأكد من الدخول كمشرف ومن الاتصال.');
    } finally {
      setBusy(false);
    }
  };

  const share = (x: Khatma) => {
    const text = buildKhatmaShareText(x);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4" dir="rtl" onClick={() => !busy && onClose()}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">ختمة القرآن الكريم</h3>
            <p className="text-sm text-slate-600 mt-1 break-words">
              لروح {honor} {fullName}
            </p>
          </div>
          <button type="button" onClick={onClose} className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-slate-100 cursor-pointer" aria-label="إغلاق">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {k === undefined && <div className="py-6 text-center text-sm text-slate-500 animate-pulse">جارٍ التحقق…</div>}

        {k === null && (
          <>
            <p className="text-sm text-slate-700 leading-relaxed">
              تُنشأ صفحة فيها المصحف كاملاً ({TOTAL_PAGES} صفحة)، ويختار كل من معه الرابط جزءاً أو سورة أو صفحات ليقرأها، ويظهر «فاعل خير». بعدها شارك الرابط في واتساب.
            </p>
            <button type="button" disabled={busy} onClick={start} className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
              <BookOpen className="w-4 h-4" />
              {busy ? 'جارٍ البدء…' : 'بدء الختمة'}
            </button>
          </>
        )}

        {k && (
          <>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900">
              {k.status === 'done'
                ? `اكتملت الختمة رقم ${k.round}. يمكنك بدء ختمة جديدة من صفحتها.`
                : k.status === 'closed'
                  ? 'الختمة موقوفة مؤقتاً.'
                  : `الختمة رقم ${k.round} قائمة: قُرئ ${readCount(k)} من ${TOTAL_PAGES} صفحة.`}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openKhatmaPage(k.id);
                }}
                className="min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                فتح صفحة الختمة
              </button>
              <button type="button" onClick={() => share(k)} className="min-h-[44px] rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer">
                <Share2 className="w-4 h-4" />
                مشاركة في واتساب
              </button>
            </div>
          </>
        )}

        {err && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{err}</p>}
      </div>
    </div>
  );
};

export default KhatmaStartModal;
