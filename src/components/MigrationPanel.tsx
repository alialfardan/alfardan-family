import React, { useState } from 'react';
import { DatabaseZap, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { migrateLegacyStateToPeople, MigrationResult } from '../firebase/peopleTreeService';

/**
 * زر الترحيل لمرة واحدة: ينسخ الشجرة من المستند القديم إلى «مستند لكل شخص».
 * لا يحذف ولا يعدّل المستند القديم، ويرفض التكرار إن كانت المجموعة الجديدة فيها بيانات.
 * يظهر للمشرف فقط وما دام الموقع على النظام القديم.
 */
export const MigrationPanel: React.FC = () => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    const ok = window.confirm(
      'ترحيل الشجرة إلى النظام الجديد (مرة واحدة):\n\n' +
        '• يُنسخ كل شخص إلى مستند مستقل (حوالي 1,900 كتابة من حصة اليوم).\n' +
        '• المستند القديم لا يُحذف ولا يُعدّل.\n' +
        '• لا تعدّل أي شيء في الشجرة بعد الترحيل حتى يكتمل التحويل.\n\n' +
        'هل أخذت نسخة احتياطية (JSON) وتريد البدء؟'
    );
    if (!ok) return;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await migrateLegacyStateToPeople((done, total) => setProgress({ done, total }));
      setResult(res);
    } catch (err: any) {
      const code = err?.code || '';
      setError(
        code === 'permission-denied'
          ? 'لا توجد صلاحية: تأكد من تحديث قواعد Firestore ومن تسجيل دخولك كمشرف'
          : code === 'resource-exhausted'
          ? 'انتهت حصة Firebase اليومية، حاول بعد الساعة 11 صباحاً'
          : err?.message || 'حدث خطأ غير معروف'
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-950 leading-relaxed space-y-2.5">
      <div className="flex items-center gap-2 font-bold font-['Alexandria'] text-sm text-amber-900">
        <DatabaseZap className="w-4 h-4 text-amber-600" />
        <span>ترحيل الشجرة إلى النظام الجديد</span>
      </div>
      <p>خطوة لمرة واحدة: حفظ كل شخص في مستند مستقل بدل مستند واحد كبير. اضغطها فقط في الموعد المتفق عليه.</p>

      {result ? (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold flex items-start gap-1.5">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-600" />
          <span>
            {result.alreadyMigrated
              ? 'تم الترحيل سابقاً، لم يُكتب شيء.'
              : `تم الترحيل: ${result.people.toLocaleString('ar')} شخصاً (منهم ${result.members.toLocaleString('ar')} فرداً مضافاً). أبلغ Claude ليتحقق من الأعداد قبل التحويل.`}
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={running}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <DatabaseZap className="w-4 h-4" />}
          <span>
            {running
              ? progress
                ? `جارٍ الترحيل... ${progress.done.toLocaleString('ar')} / ${progress.total.toLocaleString('ar')}`
                : 'جارٍ القراءة...'
              : 'بدء الترحيل'}
          </span>
        </button>
      )}

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-start gap-1.5">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
