/**
 * رسالة ترحيب للمشرف عند فتح الموقع: اسمه الكامل، وتاريخ اليوم (هجري وميلادي)،
 * ومهامه ومذكراته التي كتبها المشرف العام، مع زر «تم» لكل مهمة.
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, NotebookPen, ShieldCheck, X } from 'lucide-react';
import { loadModeratorNotes, setModeratorNoteDone, type ModeratorNotesDoc } from '../firebase/moderatorNotes';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';

interface Props {
  uid: string;
  name: string;
  pendingCount: number;
  onClose: () => void;
}

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'صباح الخير' : 'مساء الخير';
}

export default function ModeratorWelcomeModal({ uid, name, pendingCount, onClose }: Props) {
  const [notes, setNotes] = useState<ModeratorNotesDoc | null>(null);

  useEffect(() => {
    let alive = true;
    loadModeratorNotes(uid)
      .then((d) => alive && setNotes(d))
      .catch(() => alive && setNotes({ items: [], done: {} }));
    return () => {
      alive = false;
    };
  }, [uid]);

  const toggle = async (id: string) => {
    if (!notes) return;
    const done = !notes.done[id];
    const next = { ...notes.done };
    if (done) next[id] = Date.now();
    else delete next[id];
    setNotes({ ...notes, done: next });
    try {
      await setModeratorNoteDone(uid, id, done);
    } catch {
      /* تبقى الحالة محلياً؛ تُصحح عند الفتح القادم */
    }
  };

  const iso = todayIso();
  const open = notes ? notes.items.filter((n) => !notes.done[n.id]) : [];
  const finished = notes ? notes.items.filter((n) => notes.done[n.id]) : [];

  return createPortal(
    <div className="fixed inset-0 z-[200000] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`أهلاً ${name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className="relative bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 rounded-t-3xl overflow-hidden">
          <div aria-hidden className="absolute inset-0 opacity-[0.08] bg-[radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] bg-[length:14px_14px]" />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 left-3 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="relative flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-400/15 ring-2 ring-amber-300/60 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-7 h-7 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-amber-200 text-sm font-bold">{greeting()} 🌿</p>
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Alexandria'] leading-snug">أهلاً بك يا {name}</h2>
            </div>
          </div>
          <p className="relative text-xs text-emerald-100/90 mt-3">
            {formatGregorianAr(iso)} · {formatHijriAr(iso)}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <section className="space-y-2.5">
            <h3 className="font-bold text-slate-900 flex items-center gap-1.5 font-['Alexandria']">
              <NotebookPen className="w-4 h-4 text-amber-600" /> مهامك اليوم
            </h3>
            {notes === null ? (
              <p className="text-sm text-slate-500">جارٍ التحميل…</p>
            ) : open.length === 0 ? (
              <p className="text-sm text-slate-600 bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                {notes.items.length ? '✓ أنجزت كل المهام، بارك الله فيك.' : 'لا توجد مهام جديدة من المشرف العام اليوم.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {open.map((n) => (
                  <li key={n.id} className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggle(n.id)}
                      className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center cursor-pointer flex-shrink-0"
                      title="تعليم «تم»"
                    >
                      <CheckCircle2 className="w-6 h-6 text-slate-300 hover:text-emerald-600" />
                    </button>
                    <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap break-words flex-1">{n.text}</p>
                  </li>
                ))}
              </ul>
            )}
            {finished.length > 0 && (
              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer min-h-[32px] flex items-center">المهام المنجزة ({finished.length})</summary>
                <ul className="space-y-1.5 mt-1.5">
                  {finished.map((n) => (
                    <li key={n.id} className="flex items-start gap-2">
                      <button type="button" onClick={() => toggle(n.id)} className="flex-shrink-0 cursor-pointer" title="إلغاء «تم»">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5" />
                      </button>
                      <span className="line-through whitespace-pre-wrap break-words">{n.text}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed space-y-1">
            <p className="font-bold text-slate-900 text-sm">تذكير بصلاحياتك</p>
            <p>✓ تنشر مباشرة: أعلام العائلة، ومرئيات العائلة، والصور والذكريات، والأخبار، وريلز إنستغرام.</p>
            <p>⏳ تُرسل للمراجعة: تعديل الأشخاص في الشجرة والوثائق.</p>
            {pendingCount > 0 && <p className="text-amber-800 font-bold">لديك {pendingCount} طلب ينتظر موافقة المشرف العام.</p>}
          </section>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold font-['Alexandria'] cursor-pointer"
          >
            ابدأ العمل
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
