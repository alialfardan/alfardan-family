/**
 * رسالة ترحيب للمشرف عند فتح الموقع: اسمه الكامل، وتاريخ اليوم (هجري وميلادي)،
 * ومهامه التي كتبها المشرف العام.
 *  - لكل مهمة زران: «جاري الإنجاز» و«أُنجز العمل». المنجزة تختفي من القائمة.
 *  - إن لم تكن عنده مهام: ترحيب قصير يختفي وحده بعد ثوانٍ.
 *  - إن كانت عنده مهام: تبقى الرسالة مفتوحة حتى يضغط «ابدأ العمل».
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Hourglass, NotebookPen, ShieldCheck, X } from 'lucide-react';
import { loadModeratorNotes, setModeratorNoteStatus, noteStatus, EMPTY_NOTES, type ModeratorNotesDoc, type NoteStatus } from '../firebase/moderatorNotes';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';
import { MemberAvatar } from './MemberAvatar';
import { loadOwnerProfile, type OwnerProfile } from '../firebase/ownerProfile';

interface Props {
  uid: string;
  name: string;
  personKey?: string | null;
  photo?: string | null;
  gender?: string;
  /** صورة شخص في الشجرة بمفتاحه (لصورة المشرف العام) */
  photoOf?: (key: string) => string | null;
  pendingCount: number;
  onClose: () => void;
}

/** مدة مرحلة الترحيب وحدها قبل ظهور المهام (أو الإغلاق إن لم توجد مهام) */
const GREET_MS = 5000;

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const greeting = () => (new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير');

export default function ModeratorWelcomeModal({ uid, name, personKey, photo, gender, photoOf, pendingCount, onClose }: Props) {
  const [notes, setNotes] = useState<ModeratorNotesDoc | null>(null);
  const [justDone, setJustDone] = useState(0);
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  useEffect(() => {
    loadOwnerProfile().then(setOwner);
  }, []);

  useEffect(() => {
    let alive = true;
    loadModeratorNotes(uid)
      .then((d) => alive && setNotes(d))
      .catch(() => alive && setNotes(EMPTY_NOTES));
    return () => {
      alive = false;
    };
  }, [uid]);

  const open = notes ? notes.items.filter((n) => noteStatus(notes, n.id) !== 'done') : [];
  const hasTasks = open.length > 0;
  // المرحلة الأولى: الترحيب وحده 5 ثوانٍ؛ ثم تظهر المهام، أو تُغلق الرسالة إن لم توجد مهام
  const [greetDone, setGreetDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGreetDone(true), GREET_MS);
    return () => clearTimeout(t);
  }, []);
  const greeting_ = !greetDone || notes === null;
  const noTasksAtAll = notes !== null && !hasTasks && justDone === 0;
  useEffect(() => {
    if (greetDone && noTasksAtAll) onClose();
  }, [greetDone, noTasksAtAll, onClose]);

  const setStatus = async (id: string, status: NoteStatus) => {
    if (!notes) return;
    const now = Date.now();
    const done = { ...notes.done };
    const progress = { ...notes.progress };
    delete done[id];
    delete progress[id];
    if (status === 'done') done[id] = now;
    if (status === 'progress') progress[id] = now;
    setNotes({ ...notes, done, progress });
    if (status === 'done') setJustDone((n) => n + 1);
    try {
      await setModeratorNoteStatus(uid, id, status);
    } catch {
      /* تبقى الحالة محلياً؛ تُصحح عند الفتح القادم */
    }
  };

  const iso = todayIso();
  const canDismiss = greeting_ || !hasTasks;
  // أثناء الترحيب: الإغلاق مع وجود مهام ينقل إلى المهام بدل إخفائها
  const dismiss = () => (greeting_ && notes && hasTasks ? setGreetDone(true) : onClose());

  return createPortal(
    <div
      className="hds-overlay fixed inset-0 sa-overlay z-[200000] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={canDismiss ? dismiss : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`أهلاً ${name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className={`relative bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 overflow-hidden ${greeting_ ? 'rounded-3xl' : 'rounded-t-3xl'}`}>
          <div aria-hidden className="absolute inset-0 opacity-[0.08] bg-[radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] bg-[length:14px_14px]" />
          {canDismiss && (
            <button
              type="button"
              onClick={dismiss}
              className="absolute top-3 left-3 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer z-10"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          )}
          <div className="relative flex items-center gap-3">
            {personKey ? (
              <div className="relative w-16 h-16 flex-shrink-0">
                <div className="w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-amber-300 shadow-lg bg-white/10">
                  <MemberAvatar src={photo || undefined} personKey={personKey} name={name} gender={(gender as any) || 'm'} imgClassName="w-full h-full object-cover" />
                </div>
                <span className="absolute -bottom-1.5 -left-1.5 w-7 h-7 rounded-full bg-emerald-900 ring-2 ring-amber-300 flex items-center justify-center" title="مشرف">
                  <ShieldCheck className="w-4 h-4 text-amber-300" />
                </span>
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-amber-400/15 ring-2 ring-amber-300/60 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-7 h-7 text-amber-300" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-amber-200 text-sm font-bold">{greeting()} 🌿</p>
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Alexandria'] leading-snug">أهلاً بك يا {name}</h2>
            </div>
          </div>
          <p className="relative text-xs text-emerald-100/90 mt-3">
            {formatGregorianAr(iso)} · {formatHijriAr(iso)}
          </p>
          {greeting_ && (
            <>
              <p className="relative text-sm text-emerald-50 mt-3">
                {notes && hasTasks ? `لديك ${open.length} من المهام — تظهر بعد لحظات…` : 'نسأل الله لك التوفيق في خدمة شجرة العائلة.'}
              </p>
              <div className="relative h-1 mt-4 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full bg-amber-300 mod-welcome-timer" style={{ animationDuration: `${GREET_MS}ms` }} />
              </div>
            </>
          )}
        </div>

        {!greeting_ && !noTasksAtAll && (
          <div className="p-5 sm:p-6 space-y-4">
            <section className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                {owner?.personKey ? (
                  <span className="w-11 h-11 rounded-xl overflow-hidden ring-2 ring-amber-300 flex-shrink-0 shadow-sm">
                    <MemberAvatar src={photoOf?.(owner.personKey) || undefined} personKey={owner.personKey} name={owner.name} gender="m" imgClassName="w-full h-full object-cover" />
                  </span>
                ) : (
                  <NotebookPen className="w-5 h-5 text-amber-600 flex-shrink-0" />
                )}
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 font-['Alexandria'] leading-snug">
                    مهامك من المشرف العام {hasTasks && <span className="text-xs font-bold text-amber-800">({open.length})</span>}
                  </h3>
                  {owner?.name && <p className="text-xs text-emerald-800 font-semibold">{owner.name}</p>}
                </div>
              </div>
              {notes === null ? (
                <p className="text-sm text-slate-500">جارٍ التحميل…</p>
              ) : !hasTasks ? (
                <p className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 font-bold">
                  ✓ أنجزت كل المهام، بارك الله فيك.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {open.map((n) => {
                    const st = noteStatus(notes, n.id);
                    return (
                      <li
                        key={n.id}
                        className={`rounded-2xl border p-3 space-y-2.5 ${st === 'progress' ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-white'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap break-words flex-1">{n.text}</p>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-bold flex-shrink-0 ${
                              st === 'progress' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {st === 'progress' ? '⏳ جاري الإنجاز' : 'جديدة'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setStatus(n.id, st === 'progress' ? 'open' : 'progress')}
                            className={`min-h-[44px] px-1.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                              st === 'progress' ? 'bg-amber-500 text-emerald-950 border-amber-500' : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                            }`}
                          >
                            <Hourglass className="w-4 h-4 flex-shrink-0" />
                <span><span className="hidden min-[360px]:inline">العمل </span>تحت الإنجاز</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatus(n.id, 'done')}
                            className="min-h-[44px] rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> أُنجز العمل
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed space-y-1">
              <p className="font-bold text-slate-900 text-sm">تذكير بصلاحياتك</p>
              <p>✓ تنشر مباشرة: سجل الراحلين (الوفاة والقبور)، وأعلام العائلة، ومرئيات العائلة، والصور والذكريات، والأخبار، وريلز إنستغرام.</p>
              <p>⏳ تُرسل للمراجعة: باقي تعديلات الأشخاص في الشجرة (الأسماء والإضافة والحذف)، والوثائق.</p>
              {pendingCount > 0 && <p className="text-amber-800 font-bold">لديك {pendingCount} طلب ينتظر موافقة المشرف العام.</p>}
            </section>

            {hasTasks && <p className="text-xs text-slate-500 text-center">📌 تبقى مهامك في قسم «تعديلاتي» حتى تنجزها.</p>}
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold font-['Alexandria'] cursor-pointer"
            >
              ابدأ العمل
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
