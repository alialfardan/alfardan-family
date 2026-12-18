import React from 'react';
import { X, ShieldCheck } from 'lucide-react';

interface TermsOfUseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TermsOfUseModal: React.FC<TermsOfUseModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="hds-overlay fixed inset-0 sa-overlay z-[70] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/75 backdrop-blur-md overflow-y-auto overflow-x-hidden animate-in fade-in duration-200 font-['Readex_Pro',sans-serif]"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-of-use-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[560px] mx-auto bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col box-border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="relative bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 text-white px-4 sm:px-6 py-4 sm:py-5 flex-shrink-0">
          <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

          <div className="relative flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 shadow-lg flex-shrink-0">
                <div className="w-full h-full rounded-[14px] bg-slate-900 flex items-center justify-center text-amber-300">
                  <ShieldCheck className="w-5 h-5 sm:w-5 sm:h-5" />
                </div>
              </div>
              <div className="min-w-0">
                <h2
                  id="terms-of-use-title"
                  className="text-base sm:text-lg font-bold font-['Alexandria'] text-white truncate"
                >
                  شروط الاستخدام وحقوق الملكية
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
              title="إغلاق"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
          <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="font-bold font-['Alexandria'] text-slate-900 text-sm sm:text-base">
                أولاً: الملكية
              </h3>
              <p>
                موقع «شجرة عائلة الفردان» بتصميمه ومحتواه، ومنه الشجرة وترتيبها وتوثيقها والنصوص والصور والوثائق، مملوك لعائلة الفردان، وجميع الحقوق محفوظة.
              </p>
            </div>

            <div className="space-y-1">
              <h3 className="font-bold font-['Alexandria'] text-slate-900 text-sm sm:text-base">
                ثانياً: المسموح
              </h3>
              <p className="whitespace-pre-line">
                {`- تصفح الموقع للاستخدام الشخصي.
- مشاركة رابط الموقع مع الآخرين.`}
              </p>
            </div>

            <div className="space-y-1">
              <h3 className="font-bold font-['Alexandria'] text-slate-900 text-sm sm:text-base">
                ثالثاً: الممنوع
              </h3>
              <p className="whitespace-pre-line">
                {`- نسخ بيانات الشجرة أو صورها أو وثائقها أو تصميم الموقع، أو إعادة نشرها في أي مكان آخر، دون إذن كتابي من عائلة الفردان.
- استخدام أي جزء من الموقع لأغراض تجارية.
- استخراج البيانات بشكل آلي.`}
              </p>
            </div>

            <div className="space-y-1">
              <h3 className="font-bold font-['Alexandria'] text-slate-900 text-sm sm:text-base">
                رابعاً: الخصوصية
              </h3>
              <p>
                البيانات المنشورة تخص أفراد عائلة الفردان، ويُمنع نشر أسماء النساء أو أي بيانات شخصية لأفراد العائلة خارج نطاق العائلة.
              </p>
            </div>

            <div className="space-y-1">
              <h3 className="font-bold font-['Alexandria'] text-slate-900 text-sm sm:text-base">
                خامساً: التصحيح والحذف
              </h3>
              <p>
                المعلومات موثّقة بجهد فريق العمل وقد تحتمل الخطأ. لطلب تصحيح أي معلومة أو حذف بيانات شخصية، يُرجى التواصل عبر صفحة التواصل.
              </p>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3 sm:py-3.5 flex items-center justify-end flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 active:scale-95 text-white font-bold text-xs transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
