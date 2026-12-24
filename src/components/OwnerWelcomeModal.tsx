/**
 * رسالة ترحيب المشرف العام عند الدخول: صورته واسمه، وتاريخ اليوم، وملخص سريع:
 * الطلبات التي تنتظر مراجعته، وحالة مهام كل مشرف.
 * إن لم يكن هناك ما ينتظره: تختفي وحدها بعد ثوانٍ.
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Crown, X } from 'lucide-react';
import { getDocs, collection } from 'firebase/firestore';
import { db } from '../firebase/config';
import { loadOwnerProfile, type OwnerProfile } from '../firebase/ownerProfile';
import { loadModeratorNotes, noteStatus, EMPTY_NOTES, type ModeratorNotesDoc } from '../firebase/moderatorNotes';
import ModeratorTaskList from './ModeratorTaskList';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';
import { MemberAvatar } from './MemberAvatar';

interface Props {
  /** المشرف العام الثاني (محمد): رسالته باسمه وصورته، ومهامه من المدير العام بدل مهام المشرفين */
  self?: { uid: string; name: string; personKey: string | null } | null;
  pendingCount: number;
  photoOf: (key: string) => string | null;
  onOpenReviews: () => void;
  onClose: () => void;
}

interface ModSummary {
  uid: string;
  name: string;
  personKey: string | null;
  open: number;
  progress: number;
  done: number;
}

/** مدة مرحلة الترحيب وحدها قبل ظهور ملخص الطلبات ومهام المشرفين */
const GREET_MS = 5000;

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export default function OwnerWelcomeModal({ self = null, pendingCount, photoOf, onOpenReviews, onClose }: Props) {
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  const [mods, setMods] = useState<ModSummary[] | null>(null);
  const [myNotes, setMyNotes] = useState<ModeratorNotesDoc | null>(null);

  useEffect(() => {
    loadOwnerProfile().then(setOwner);
    if (self) {
      loadModeratorNotes(self.uid)
        .then(setMyNotes)
        .catch(() => setMyNotes(EMPTY_NOTES));
      return;
    }
    (async () => {
      try {
        const qs = await getDocs(collection(db, 'admin_roles'));
        const list = qs.docs.map((d) => ({ uid: d.id, ...(d.data() as any) })).filter((m) => (m.role === 'moderator' || m.role === 'owner') && m.active !== false);
        const out: ModSummary[] = [];
        for (const m of list) {
          const n = await loadModeratorNotes(m.uid).catch(() => null);
          const counts = { open: 0, progress: 0, done: 0 };
          for (const it of n?.items || []) counts[noteStatus(n!, it.id)]++;
          out.push({ uid: m.uid, name: m.name || 'مشرف', personKey: typeof m.personKey === 'string' ? m.personKey : null, ...counts });
        }
        setMods(out);
      } catch {
        setMods([]);
      }
    })();
  }, []);

  const waiting = pendingCount > 0;
  const [greeting_, setGreeting] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setGreeting(false), GREET_MS);
    return () => clearTimeout(t);
  }, []);

  const iso = todayIso();
  // علي: المدير العام · محمد: المشرف العام (الصلاحيات نفسها، وكلٌّ باسمه وصورته)
  const me = self ? { name: self.name, personKey: self.personKey } : owner;
  const name = me?.name || 'المدير العام';
  const title = self ? 'المشرف العام' : 'المدير العام';
  const h = new Date().getHours();

  return createPortal(
    <div className="hds-overlay fixed inset-0 sa-overlay z-[200000] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => (greeting_ ? setGreeting(false) : onClose())}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`أهلاً ${name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className={`relative bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 overflow-hidden ${greeting_ ? 'rounded-3xl' : 'rounded-t-3xl'}`}>
          <div aria-hidden className="absolute inset-0 opacity-[0.08] bg-[radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] bg-[length:14px_14px]" />
          <button
            type="button"
            onClick={() => (greeting_ ? setGreeting(false) : onClose())}
            className="absolute top-3 left-3 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer z-10"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="relative flex items-center gap-3">
            <div className="relative w-16 h-16 flex-shrink-0">
              <div className="w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-amber-300 shadow-lg bg-white/10">
                {me?.personKey ? (
                  <MemberAvatar src={photoOf(me.personKey) || undefined} personKey={me.personKey} name={name} gender="m" imgClassName="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Crown className="w-7 h-7 text-amber-300" />
                  </div>
                )}
              </div>
              <span className="absolute -bottom-1.5 -left-1.5 w-7 h-7 rounded-full bg-emerald-900 ring-2 ring-amber-300 flex items-center justify-center" title={title}>
                <Crown className="w-4 h-4 text-amber-300" />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-amber-200 text-sm font-bold">{h < 12 ? 'صباح الخير' : 'مساء الخير'} 🌿</p>
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Alexandria'] leading-snug">أهلاً بك يا {name}</h2>
              <p className="text-[11px] text-emerald-100/80 font-bold mt-0.5">{title}</p>
            </div>
          </div>
          <p className="relative text-xs text-emerald-100/90 mt-3">
            {formatGregorianAr(iso)} · {formatHijriAr(iso)}
          </p>
          {greeting_ && (
            <>
              <p className="relative text-sm text-emerald-50 mt-3">{self ? 'جارٍ تجهيز ملخص اليوم: الطلبات ومهامك…' : 'جارٍ تجهيز ملخص اليوم: الطلبات ومهام المشرفين…'}</p>
              <div className="relative h-1 mt-4 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full bg-amber-300 mod-welcome-timer" style={{ animationDuration: `${GREET_MS}ms` }} />
              </div>
            </>
          )}
        </div>

        {!greeting_ && (
        <div className="p-5 sm:p-6 space-y-3">
          <div className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${waiting ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardList className={`w-5 h-5 flex-shrink-0 ${waiting ? 'text-amber-700' : 'text-emerald-700'}`} />
              <p className={`text-sm font-bold ${waiting ? 'text-amber-900' : 'text-emerald-900'}`}>
                {waiting ? `${pendingCount} طلب ينتظر مراجعتك` : '✓ لا طلبات تنتظر مراجعتك'}
              </p>
            </div>
            {waiting && (
              <button
                type="button"
                onClick={onOpenReviews}
                className="min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-emerald-950 text-xs font-bold cursor-pointer flex-shrink-0"
              >
                فتح المراجعات
              </button>
            )}
          </div>

          {self && (
            <section className="space-y-2">
              <h3 className="font-bold text-slate-900 text-sm font-['Alexandria']">
                مهامك من المدير العام{owner?.name ? ` — ${owner.name}` : ''}
              </h3>
              {myNotes === null ? (
                <p className="text-xs text-slate-500">جارٍ التحميل…</p>
              ) : myNotes.items.filter((n) => noteStatus(myNotes, n.id) !== 'done').length === 0 ? (
                <p className="text-xs text-emerald-800 font-bold">✓ لا مهام مفتوحة</p>
              ) : (
                <ModeratorTaskList uid={self.uid} notes={myNotes} onLocalChange={setMyNotes} showDone={false} />
              )}
            </section>
          )}
          {!self && (
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm font-['Alexandria']">مهام المشرفين</h3>
            {mods === null ? (
              <p className="text-xs text-slate-500">جارٍ التحميل…</p>
            ) : mods.length === 0 ? (
              <p className="text-xs text-slate-500">لا يوجد مشرفون مفعّلون.</p>
            ) : (
              mods.map((m) => (
                <div key={m.uid} className="rounded-2xl border border-slate-200 p-2.5 flex items-center gap-3">
                  <span className="w-11 h-11 rounded-xl overflow-hidden ring-2 ring-amber-300/70 flex-shrink-0 bg-slate-100">
                    {m.personKey && <MemberAvatar src={photoOf(m.personKey) || undefined} personKey={m.personKey} name={m.name} gender="m" imgClassName="w-full h-full object-cover" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{m.name}</p>
                    <p className="text-[11px] text-slate-600 flex flex-wrap gap-x-2">
                      {m.open + m.progress + m.done === 0 ? (
                        <span>لا مهام</span>
                      ) : (
                        <>
                          {m.open > 0 && <span>لم تبدأ {m.open}</span>}
                          {m.progress > 0 && <span className="text-amber-800 font-bold">⏳ تحت الإنجاز {m.progress}</span>}
                          {m.done > 0 && <span className="text-emerald-700 font-bold">✓ أُنجز {m.done}</span>}
                        </>
                      )}
                    </p>
                  </div>
                </div>
              ))
            )}
          </section>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold font-['Alexandria'] cursor-pointer"
          >
            متابعة
          </button>
        </div>
        )}
      </div>
    </div>,
    document.body
  );
}
