/**
 * مركز المراجعة:
 * - المشرف العام: الطلبات بانتظار الموافقة، تقرير كل مشرف، إدارة المشرفين.
 * - المشرف: «تعديلاتي» بحالاتها وأسباب الرفض، وتقريره.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Check,
  XCircle,
  Clock,
  Undo2,
  AlertTriangle,
  UserPlus,
  Users,
  ClipboardList,
  BarChart3,
  Loader2,
  Eye,
  Trash2,
  ChevronDown,
  NotebookPen,
  CheckCircle2,
  ListOrdered
} from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import type { PendingChange, ModeratorRole } from '../firebase/moderation';
import { rejectChange, withdrawChange, subscribeModerators, saveModerator, setModeratorTreeFull, setModeratorActive, setModeratorOwner, loadChangeHistory } from '../firebase/moderation';
import { applyPendingChange, findConflicts, getCloudRecord } from '../firebase/peopleTreeService';
import { isPrimaryOwner } from '../firebase/role';

/** توقيع ثابت لسجل شخص (بلا وقت التحديث) لمقارنة النسخ. */
function stableSig(r: any): string {
  const norm = (v: any): any =>
    v && typeof v === 'object'
      ? Array.isArray(v)
        ? v.map(norm)
        : Object.fromEntries(Object.keys(v).sort().filter((k) => k !== 'updatedAt' && k !== 'sv').map((k) => [k, norm(v[k])]))
      : v ?? null;
  return JSON.stringify(norm({ k: r.k, m: r.m, mo: r.mo, ph: r.ph, ov: r.ov, sp: r.sp, mt: r.mt, rm: !!r.rm, dp: r.dp }));
}
import { describeChange } from '../utils/changeDiff';
import { MemberAvatar } from './MemberAvatar';
import ModeratorTaskList from './ModeratorTaskList';
import { BirthOrderCenter } from './BirthOrderCenter';
import { subscribeModeratorNotes, addModeratorNote, deleteModeratorNote, setModeratorNoteDone, noteStatus, EMPTY_NOTES, type ModeratorNotesDoc, type ModeratorNote } from '../firebase/moderatorNotes';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';

type Tab = 'pending' | 'mine' | 'reports' | 'moderators' | 'birthOrder';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  role: 'owner' | 'moderator';
  myName?: string | null;
  /** الطلبات المنتظرة (حيّة). السجل يُحمَّل هنا عند فتح النافذة فقط. */
  changes: PendingChange[];
  myUid?: string | null;
  registry: FamilyTreeProcessed;
  onSelectPerson: (key: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  /** حفظ ترتيب الأبناء حسب العمر (قسم «ترتيب أبناء العائلات») */
  onSaveBirthOrder?: (parentKey: string, orders: Record<string, number | null>) => void;
  onSaveSpouseOrder?: (personKey: string, orders: Record<string, number | null>) => void;
}

const STATUS: Record<PendingChange['status'], { label: string; cls: string }> = {
  pending: { label: 'بانتظار المراجعة', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  approved: { label: 'مقبول ومنشور', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  rejected: { label: 'مرفوض', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  withdrawn: { label: 'مسحوب', cls: 'bg-slate-100 text-slate-600 border-slate-300' }
};

function isoOf(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function when(ts?: number): string {
  if (!ts) return '';
  const iso = isoOf(ts);
  const t = new Date(ts).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });
  return `${formatGregorianAr(iso)} · ${formatHijriAr(iso) || ''} · ${t}`;
}

function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

// ===== بطاقة طلب واحد =====
const ChangeCard: React.FC<{
  change: PendingChange;
  role: 'owner' | 'moderator';
  registry: FamilyTreeProcessed;
  onSelectPerson: (key: string) => void;
  onShowToast: Props['onShowToast'];
  showAuthor?: boolean;
}> = ({ change, role, registry, onSelectPerson, onShowToast, showAuthor }) => {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [conflicts, setConflicts] = useState<Array<{ id: string; k: string }> | null>(null);
  const nameOf = (k: string) => registry.people.get(k)?.name || null;
  const d = useMemo(() => describeChange(change, nameOf), [change, registry]);
  const st = STATUS[change.status];

  // تحذير مبكر: هل تغيّر أحد هؤلاء في الشجرة بعد إرسال الطلب؟
  useEffect(() => {
    if (role === 'owner' && change.status === 'pending') setConflicts(findConflicts(change));
  }, [change, role]);

  const approve = async (force: boolean) => {
    setBusy(true);
    try {
      const res = await applyPendingChange(change, force);
      if (!res.applied) {
        setConflicts(res.conflicts);
        onShowToast('⚠️ تغيّرت بعض الأسماء منذ إرسال الطلب — راجعها ثم اختر «موافقة رغم ذلك»', 'warning');
      } else {
        onShowToast(`✓ تمت الموافقة على تعديل ${change.byName} ونُشر للجميع`);
      }
    } catch (e: any) {
      onShowToast(`تعذّرت الموافقة: ${(e?.code !== 'blocked-parts' && e?.code) || e?.message || 'خطأ'}`, 'warning');
    } finally {
      setBusy(false);
    }
  };
  const reject = async () => {
    setBusy(true);
    try {
      await rejectChange(change, note.trim());
      onShowToast('تم رفض الطلب وإبلاغ المشرف بالسبب', 'info');
      setRejecting(false);
    } catch (e: any) {
      onShowToast(`تعذّر الرفض: ${e?.code || e?.message || 'خطأ'}`, 'warning');
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    try {
      await withdrawChange(change);
      onShowToast('تم سحب الطلب. أعد فتح الموقع لتختفي آثاره من شاشتك.', 'info');
    } catch (e: any) {
      onShowToast(`تعذّر السحب: ${e?.code || e?.message || 'خطأ'}`, 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`bg-white rounded-3xl border shadow-sm p-4 space-y-3 ${d.hasDanger ? 'border-rose-300' : 'border-slate-200'}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showAuthor && <p className="font-bold text-slate-900 font-['Alexandria'] text-sm">{change.byName}</p>}
          <p className="text-[11px] text-slate-500 leading-relaxed">{when(change.createdAt)}</p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${st.cls}`}>{st.label}</span>
      </header>

      <div className="space-y-2.5">
        {d.people.map((p) => (
          <div key={p.id} className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="font-bold text-sm text-slate-900 min-w-0 truncate">
                {p.kind === 'added' && <span className="text-emerald-700">＋ </span>}
                {p.kind === 'removed' && <Trash2 className="inline w-3.5 h-3.5 text-rose-600 ml-1" />}
                {p.name}
              </p>
              {registry.people.has(p.key) && (
                <button
                  type="button"
                  onClick={() => onSelectPerson(p.key)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1 px-2 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 rounded-xl cursor-pointer flex-shrink-0"
                  title="عرض في الشجرة"
                >
                  <Eye className="w-4 h-4" />
                  <span className="hidden sm:inline">عرض</span>
                </button>
              )}
            </div>
            <ul className="space-y-1">
              {p.lines.map((l, i) => {
                const hasBefore = !!l.before && !['—', '(فارغ)', '(لا صورة)'].includes(l.before);
                return (
                <li key={i} className={`text-xs leading-relaxed ${l.danger ? 'text-rose-700 font-bold' : 'text-slate-700'}`}>
                  <span className="font-bold">{l.label}</span>
                  {(l.before || l.after) && (
                    <>
                      {': '}
                      {hasBefore && <span className="line-through text-slate-400 break-words">{l.before}</span>}
                      {hasBefore && ' ← '}
                      <span className="break-words">{l.after}</span>
                    </>
                  )}
                </li>
                );
              })}
            </ul>
          </div>
        ))}
        {d.sections.map((it, i) => (
          <div key={'s' + i} className={`rounded-2xl border p-3 flex gap-3 ${it.danger ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
            {it.image && <img src={it.image} alt="" className="w-16 h-16 object-cover rounded-xl border border-slate-200 flex-shrink-0" />}
            <div className="min-w-0 text-xs leading-relaxed">
              <p className="text-[11px] font-bold text-slate-500">
                {it.section} · <span className={it.danger ? 'text-rose-700' : it.action === 'إضافة' ? 'text-emerald-700' : 'text-amber-700'}>{it.action}</span>
              </p>
              <p className={`font-bold text-sm break-words ${it.danger ? 'text-rose-800' : 'text-slate-900'}`}>{it.title}</p>
              {it.detail && <p className="text-slate-600 break-words line-clamp-3">{it.detail}</p>}
            </div>
          </div>
        ))}
        {d.metaLines.length > 0 && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            <span className="font-bold">إعدادات عامة: </span>
            {d.metaLines.join('، ')}
          </div>
        )}
        {d.photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {d.photos.map((ph, i) => (
              <figure key={i} className="w-24 text-center">
                {ph.dataUrl ? (
                  <img src={ph.dataUrl} alt={ph.label} className="w-24 h-24 object-cover rounded-2xl border border-slate-200" />
                ) : ph.archived ? (
                  <div className="w-24 h-24 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-500 text-[11px] font-bold p-1 leading-snug">
                    صورة (في مكانها)
                  </div>
                ) : (
                  <div className="w-24 h-24 rounded-2xl border border-rose-300 bg-rose-50 flex items-center justify-center text-rose-700 text-[11px] font-bold">
                    حذف صورة
                  </div>
                )}
                <figcaption className="text-[10px] text-slate-500 mt-1">{ph.label}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>

      {change.status === 'rejected' && change.reviewNote && (
        <p className="text-xs rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 p-2.5">
          <span className="font-bold">سبب الرفض: </span>
          {change.reviewNote}
        </p>
      )}
      {change.reviewedAt && change.status !== 'pending' && (
        <p className="text-[11px] text-slate-500">روجع في {when(change.reviewedAt)}</p>
      )}

      {role === 'owner' && change.status === 'pending' && conflicts && conflicts.length > 0 && (
        <p className="text-xs rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 p-2.5 flex gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600" />
          <span>
            تغيّر {conflicts.length === 1 ? 'اسم' : `${conflicts.length} أسماء`} في الشجرة بعد إرسال هذا الطلب (
            {conflicts.map((c) => nameOf(c.k) || c.k).join('، ')}). الموافقة تكتب فوق التغيير الأحدث.
          </span>
        </p>
      )}

      {role === 'owner' && change.status === 'pending' && !rejecting && (
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => approve(!!conflicts && conflicts.length > 0)}
            className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 px-4 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {conflicts && conflicts.length > 0 ? 'موافقة رغم ذلك' : 'موافقة ونشر'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setRejecting(true)}
            className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 rounded-2xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            <XCircle className="w-4 h-4" />
            رفض
          </button>
        </div>
      )}
      {role === 'owner' && rejecting && (
        <div className="space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="سبب الرفض (يظهر للمشرف)"
            className="w-full rounded-2xl border border-slate-300 p-2.5 text-sm bg-white text-slate-900"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={reject}
              className="min-h-[44px] flex-1 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              تأكيد الرفض
            </button>
            <button
              type="button"
              onClick={() => setRejecting(false)}
              className="min-h-[44px] px-4 rounded-2xl border border-slate-300 text-slate-700 text-sm font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
      {role === 'moderator' && change.status === 'pending' && (
        <button
          type="button"
          disabled={busy}
          onClick={withdraw}
          className="min-h-[44px] w-full flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          <Undo2 className="w-4 h-4" />
          سحب الطلب
        </button>
      )}
    </article>
  );
};

// ===== تقرير مشرف =====
const ModeratorReport: React.FC<{ name: string; list: PendingChange[]; inactive?: boolean }> = ({ name, list, inactive }) => {
  const count = (s: PendingChange['status']) => list.filter((c) => c.status === s).length;
  const people = new Set(list.filter((c) => c.status === 'approved').flatMap((c) => c.people.map((p) => p.id))).size;
  const approvedAtt = list.filter((c) => c.status === 'approved').flatMap((c) => c.attachments || []);
  const photos = approvedAtt.filter((a) => a.collection === 'member_avatars' || a.collection === 'grave_photos').length;
  const sectionsCount = approvedAtt.length - photos;
  const months = useMemo(() => {
    const m = new Map<string, { total: number; approved: number; rejected: number }>();
    for (const c of list) {
      const k = monthKey(c.createdAt);
      const e = m.get(k) || { total: 0, approved: 0, rejected: 0 };
      e.total++;
      if (c.status === 'approved') e.approved++;
      if (c.status === 'rejected') e.rejected++;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [list]);
  const last = list[0]?.createdAt;

  return (
    <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold font-['Alexandria'] text-slate-900">{name}</h3>
        {inactive && <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-300">موقوف</span>}
      </div>
      <div className="grid grid-cols-4 gap-1.5 text-center">
        {(['approved', 'pending', 'rejected', 'withdrawn'] as const).map((s) => (
          <div key={s} className={`rounded-2xl border py-2 ${STATUS[s].cls}`}>
            <p className="text-lg font-bold leading-none">{count(s)}</p>
            <p className="text-[10px] mt-1 leading-tight">{STATUS[s].label}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-600">
        أسماء عُدّلت ونُشرت: <b>{people}</b> · صور مقبولة: <b>{photos}</b> · أخبار وفيديوهات وأعلام ووثائق: <b>{sectionsCount}</b>
        {last ? (
          <>
            {' '}
            · آخر نشاط: <b>{formatGregorianAr(isoOf(last))}</b>
          </>
        ) : null}
      </p>
      {months.length > 0 && (
        <table className="w-full text-xs text-slate-700">
          <thead>
            <tr className="text-slate-500">
              <th className="text-right font-bold py-1">الشهر</th>
              <th className="font-bold">الطلبات</th>
              <th className="font-bold">المقبول</th>
              <th className="font-bold">المرفوض</th>
            </tr>
          </thead>
          <tbody>
            {months.map(([k, e]) => (
              <tr key={k} className="border-t border-slate-100">
                <td className="py-1.5">{monthLabel(k)}</td>
                <td className="text-center">{e.total}</td>
                <td className="text-center text-emerald-700">{e.approved}</td>
                <td className="text-center text-rose-700">{e.rejected}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};


// ===== مهام ومذكرات المشرف (يكتبها المشرف العام، وتظهر للمشرف عند فتح الموقع) =====
const ModeratorTasks: React.FC<{ mod: ModeratorRole; onShowToast: Props['onShowToast'] }> = ({ mod, onShowToast }) => {
  const [notes, setNotes] = useState<ModeratorNotesDoc | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeModeratorNotes(mod.uid, setNotes, () => setNotes(EMPTY_NOTES)), [mod.uid]);

  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await addModeratorNote(mod.uid, text);
      setText('');
      onShowToast(`✓ أُضيفت المذكرة، وستظهر لـ«${mod.name}» عند فتحه الموقع`);
    } catch (e: any) {
      onShowToast(`تعذّرت الإضافة: ${e?.code || e?.message}`, 'warning');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (n: ModeratorNote) => {
    try {
      await deleteModeratorNote(mod.uid, n);
    } catch (e: any) {
      onShowToast(`تعذّر الحذف: ${e?.code || e?.message}`, 'warning');
    }
  };
  const toggle = async (n: ModeratorNote) => {
    try {
      await setModeratorNoteDone(mod.uid, n.id, !notes?.done[n.id]);
    } catch (e: any) {
      onShowToast(`تعذّر التحديث: ${e?.code || e?.message}`, 'warning');
    }
  };

  const items = notes?.items || [];
  const open = items.filter((n) => !notes?.done[n.id]).length;

  return (
    <div className="mt-3 pt-3 border-t border-slate-200 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5 font-['Alexandria']">
          <NotebookPen className="w-4 h-4 text-amber-600" /> مهام ومذكرات {mod.name}
        </h4>
        {items.length > 0 && (
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-bold">
            {open} لم تُنجز من {items.length}
          </span>
        )}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={1000}
        placeholder={`اكتب مذكرة أو مهمة لـ${mod.name}… تظهر له في رسالة الترحيب عند فتح الموقع`}
        className="w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 leading-relaxed"
      />
      <button
        type="button"
        disabled={busy || !text.trim()}
        onClick={add}
        className="min-h-[44px] w-full rounded-2xl bg-amber-500 hover:bg-amber-600 text-emerald-950 text-sm font-bold cursor-pointer disabled:opacity-50"
      >
        {busy ? 'جارٍ الحفظ…' : 'إضافة المذكرة'}
      </button>
      {notes === null ? (
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> جارٍ التحميل…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-slate-500">لا توجد مذكرات بعد.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => {
            const doneAt = notes.done[n.id];
            return (
              <li key={n.id} className={`rounded-2xl border p-3 flex items-start gap-2.5 ${doneAt ? 'bg-emerald-50/60 border-emerald-200' : 'bg-amber-50/50 border-amber-200'}`}>
                <button
                  type="button"
                  onClick={() => toggle(n)}
                  className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center cursor-pointer flex-shrink-0"
                  title={doneAt ? 'إلغاء «تم»' : 'تعليم «تم»'}
                >
                  <CheckCircle2 className={`w-5 h-5 ${doneAt ? 'text-emerald-600' : 'text-slate-300'}`} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${doneAt ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{n.text}</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {when(n.createdAt)}
                    {doneAt ? ` · ✓ أنجزها ${when(doneAt)}` : ''}
                  </p>
                  <span
                    className={`inline-block mt-1.5 text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                      noteStatus(notes, n.id) === 'done'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : noteStatus(notes, n.id) === 'progress'
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {noteStatus(notes, n.id) === 'done' ? '✓ أُنجز العمل' : noteStatus(notes, n.id) === 'progress' ? '⏳ العمل تحت الإنجاز' : 'لم يبدأ بعد'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => remove(n)}
                  className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center text-rose-500 hover:text-rose-700 cursor-pointer flex-shrink-0"
                  title="حذف المذكرة"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};


// ===== المشرف العام الثاني يطّلع على مهام المشرفين دون تعديلها (التوزيع للمدير العام وحده) =====
const ModeratorTasksView: React.FC<{ uid: string }> = ({ uid }) => {
  const [notes, setNotes] = useState<ModeratorNotesDoc | null>(null);
  useEffect(() => subscribeModeratorNotes(uid, setNotes, () => setNotes(EMPTY_NOTES)), [uid]);
  if (!notes) return <p className="text-xs text-slate-500 mt-2">جارٍ التحميل…</p>;
  if (notes.items.length === 0) return <p className="text-xs text-slate-500 mt-2">لا مهام. توزيع المهام للمدير العام.</p>;
  return (
    <ul className="mt-2 space-y-1.5">
      {notes.items.map((n) => {
        const st = noteStatus(notes, n.id);
        return (
          <li key={n.id} className="rounded-xl border border-slate-200 p-2 text-xs text-slate-800 flex items-start justify-between gap-2">
            <span className="whitespace-pre-wrap break-words flex-1">{n.text}</span>
            <span className="font-bold flex-shrink-0">{st === 'done' ? '✓ أُنجز' : st === 'progress' ? '⏳ تحت الإنجاز' : 'لم تبدأ'}</span>
          </li>
        );
      })}
    </ul>
  );
};

// ===== مهام المشرف في «تعديلاتي»: تبقى ظاهرة حتى ينجزها =====
const MyTasks: React.FC<{ uid: string }> = ({ uid }) => {
  const [notes, setNotes] = useState<ModeratorNotesDoc | null>(null);
  useEffect(() => subscribeModeratorNotes(uid, setNotes, () => setNotes(EMPTY_NOTES)), [uid]);
  if (!notes || notes.items.length === 0) return null;
  const open = notes.items.filter((n) => noteStatus(notes, n.id) !== 'done').length;
  return (
    <section className="bg-white rounded-3xl border-2 border-amber-300 shadow-sm p-4 space-y-3">
      <h3 className="font-bold font-['Alexandria'] text-slate-900 flex items-center gap-1.5">
        <NotebookPen className="w-4 h-4 text-amber-600" /> مهامي من المدير العام
        <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${open ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
          {open ? `${open} لم تُنجز` : '✓ كلها منجزة'}
        </span>
      </h3>
      <ModeratorTaskList uid={uid} notes={notes} onLocalChange={setNotes} />
    </section>
  );
};

// ===== إدارة المشرفين =====
const ModeratorsAdmin: React.FC<{ onShowToast: Props['onShowToast']; mods: ModeratorRole[]; registry?: FamilyTreeProcessed }> = ({ onShowToast, mods, registry }) => {
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [openUid, setOpenUid] = useState<string | null>(null);

  const add = async () => {
    if (!name.trim()) {
      onShowToast('اكتب اسم المشرف', 'info');
      return;
    }
    setBusy(true);
    try {
      await saveModerator(uid, name, true);
      onShowToast(`✓ أُضيف «${name.trim()}» مشرفاً`);
      setUid('');
      setName('');
    } catch (e: any) {
      onShowToast(e?.code === 'bad-uid' ? e.message : `تعذّرت الإضافة: ${e?.code || e?.message}`, 'warning');
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (m: ModeratorRole) => {
    try {
      await setModeratorActive(m.uid, !m.active);
      onShowToast(m.active ? `أُوقف «${m.name}»` : `أُعيد تفعيل «${m.name}»`, 'info');
    } catch (e: any) {
      onShowToast(`تعذّر التغيير: ${e?.code || e?.message}`, 'warning');
    }
  };

  const toggleOwner = async (m: ModeratorRole) => {
    const on = m.role !== 'owner';
    if (on && !window.confirm(`ترقية «${m.name}» إلى مشرف عام؟\nستكون له صلاحياتك كاملة: الشجرة والصور والوثائق والإعدادات والمراجعات وإدارة المشرفين والإعلانات.`)) return;
    try {
      await setModeratorOwner(m.uid, on);
      onShowToast(on ? `✓ «${m.name}» مشرف عام الآن (يسري عند دخوله التالي)` : `أُعيد «${m.name}» مشرفاً`, 'info');
    } catch (e: any) {
      onShowToast(`تعذّر التغيير: ${e?.code || e?.message}`, 'warning');
    }
  };

  const toggleTree = async (m: ModeratorRole) => {
    const on = !m.treeFull;
    if (on && !window.confirm(`منح «${m.name}» صلاحية كاملة في الشجرة؟\nإضافاته وتعديلاته وحذفه للأسماء تُنشر مباشرة بلا مراجعتك.`)) return;
    try {
      await setModeratorTreeFull(m.uid, on);
      onShowToast(on ? `✓ «${m.name}» يعدّل الشجرة مباشرة الآن (يسري عند دخوله التالي)` : `أُعيدت تعديلات «${m.name}» للمراجعة`, 'info');
    } catch (e: any) {
      onShowToast(`تعذّر التغيير: ${e?.code || e?.message}`, 'warning');
    }
  };

  return (
    <div className="space-y-3">
      <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-2.5">
        <h3 className="font-bold font-['Alexandria'] text-slate-900 flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-emerald-700" /> إضافة مشرف
        </h3>
        <ol className="text-xs text-slate-600 leading-relaxed list-decimal pr-4 space-y-0.5">
          <li>في Firebase Console ← Authentication ← Add user: أنشئ له بريداً وكلمة سر.</li>
          <li>انسخ «User UID» من الجدول والصقه هنا مع اسمه.</li>
          <li>أعطه البريد وكلمة السر ليدخل من «دخول المشرف».</li>
        </ol>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم المشرف"
          className="w-full min-h-[44px] rounded-2xl border border-slate-300 px-3 text-sm bg-white text-slate-900"
        />
        <input
          value={uid}
          onChange={(e) => setUid(e.target.value)}
          placeholder="User UID"
          dir="ltr"
          className="w-full min-h-[44px] rounded-2xl border border-slate-300 px-3 text-sm bg-white text-slate-900 font-mono"
        />
        <button
          type="button"
          disabled={busy}
          onClick={add}
          className="min-h-[44px] w-full rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {busy ? 'جارٍ الحفظ…' : 'إضافة'}
        </button>
      </section>
      {mods.map((m) => (
        <section key={m.uid} className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setOpenUid(openUid === m.uid ? null : m.uid)}
              className="min-w-0 flex-1 text-right min-h-[44px] flex items-center gap-2 cursor-pointer group"
              title="صفحة المهام والمذكرات"
            >
              {m.personKey && registry?.people.get(m.personKey) && (
                <span className="w-11 h-11 rounded-xl overflow-hidden ring-2 ring-amber-300 flex-shrink-0">
                  <MemberAvatar
                    src={registry.people.get(m.personKey)!.photo}
                    personKey={m.personKey}
                    name={m.name}
                    gender={registry.people.get(m.personKey)!.gender}
                    imgClassName="w-full h-full object-cover"
                  />
                </span>
              )}
              <ChevronDown className={`w-4 h-4 text-emerald-700 flex-shrink-0 transition-transform ${openUid === m.uid ? 'rotate-180' : ''}`} />
              <span className="min-w-0">
                <span className="block font-bold text-slate-900 text-sm group-hover:text-emerald-800">{m.name}</span>
                <span className="block text-[11px] text-emerald-700 font-semibold">المهام والمذكرات ←</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => toggle(m)}
              className={`min-h-[44px] px-3 rounded-2xl text-xs font-bold border cursor-pointer flex-shrink-0 ${
                m.active ? 'border-rose-300 text-rose-700 hover:bg-rose-50' : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50'
              }`}
            >
              {m.active ? 'إيقاف' : 'تفعيل'}
            </button>
          </div>
          {m.active && (
            <button
              type="button"
              onClick={() => toggleOwner(m)}
              aria-pressed={m.role === 'owner'}
              className={`mt-2 w-full min-h-[44px] px-3 rounded-2xl text-xs font-bold border cursor-pointer text-right ${
                m.role === 'owner' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {m.role === 'owner' ? '✓ مشرف عام: صلاحيات كاملة مثلك (اضغط لإرجاعه مشرفاً)' : 'اضغط لترقيته إلى مشرف عام بصلاحيات كاملة'}
            </button>
          )}
          {m.active && m.role !== 'owner' && (
            <button
              type="button"
              onClick={() => toggleTree(m)}
              aria-pressed={!!m.treeFull}
              className={`mt-2 w-full min-h-[44px] px-3 rounded-2xl text-xs font-bold border cursor-pointer text-right ${
                m.treeFull ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {m.treeFull ? '✓ صلاحية كاملة في الشجرة: يضيف ويعدّل ويحذف مباشرة (اضغط للسحب)' : 'تعديلات الأسماء تمر بمراجعتك — اضغط لمنح صلاحية كاملة في الشجرة'}
            </button>
          )}
          {openUid === m.uid && (isPrimaryOwner() ? <ModeratorTasks mod={m} onShowToast={onShowToast} /> : <ModeratorTasksView uid={m.uid} />)}
        </section>
      ))}
    </div>
  );
};

export const ModerationCenter: React.FC<Props> = ({ isOpen, onClose, role, myName, changes: livePending, myUid, registry, onSelectPerson, onShowToast, onSaveBirthOrder, onSaveSpouseOrder }) => {
  // السجل (المقبول والمرفوض والمسحوب) يُقرأ مرة عند فتح النافذة، ويُحدَّث بعد كل مراجعة
  const [history, setHistory] = useState<PendingChange[]>([]);
  const [historyTick, setHistoryTick] = useState(0);
  const prevLiveCount = useRef(livePending.length);
  useEffect(() => {
    if (prevLiveCount.current > livePending.length) {
      const t = setTimeout(() => setHistoryTick((n) => n + 1), 2500);
      prevLiveCount.current = livePending.length;
      return () => clearTimeout(t);
    }
    prevLiveCount.current = livePending.length;
  }, [livePending.length]);
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    loadChangeHistory(role === 'owner' ? null : myUid || null)
      .then((l) => alive && setHistory(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOpen, role, myUid, historyTick]);
  const changes = useMemo(() => {
    const live = new Set(livePending.map((c) => c.id));
    const m = new Map<string, PendingChange>();
    for (const c of history) if (c.status !== 'pending' || live.has(c.id)) m.set(c.id, c);
    for (const c of livePending) m.set(c.id, c);
    return [...m.values()].sort((a, b) => b.createdAt - a.createdAt);
  }, [history, livePending]);
  const [tab, setTab] = useState<Tab>(role === 'owner' ? 'pending' : 'mine');
  const [mods, setMods] = useState<ModeratorRole[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => setTab(role === 'owner' ? 'pending' : 'mine'), [role]);
  useEffect(() => {
    if (!isOpen || role !== 'owner') return;
    return subscribeModerators(setMods, () => {});
  }, [isOpen, role]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const pending = useMemo(() => changes.filter((c) => c.status === 'pending').sort((a, b) => a.createdAt - b.createdAt), [changes]);
  const reports = useMemo(() => {
    const by = new Map<string, { name: string; list: PendingChange[]; inactive?: boolean }>();
    for (const m of mods) by.set(m.uid, { name: m.name, list: [], inactive: !m.active });
    for (const c of changes) {
      const e = by.get(c.by) || { name: c.byName, list: [] };
      e.list.push(c);
      by.set(c.by, e);
    }
    return [...by.entries()];
  }, [changes, mods]);

  if (!isOpen) return null;

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; badge?: number }> =
    role === 'owner'
      ? [
          { id: 'pending', label: 'المراجعة', icon: <ClipboardList className="w-4 h-4" />, badge: pending.length },
          { id: 'reports', label: 'التقارير', icon: <BarChart3 className="w-4 h-4" /> },
          { id: 'moderators', label: 'المشرفون', icon: <Users className="w-4 h-4" /> },
          ...(onSaveBirthOrder ? [{ id: 'birthOrder' as Tab, label: 'الترتيب', icon: <ListOrdered className="w-4 h-4" /> }] : [])
        ]
      : [
          { id: 'mine', label: 'تعديلاتي', icon: <ClipboardList className="w-4 h-4" />, badge: pending.length },
          { id: 'reports', label: 'تقريري', icon: <BarChart3 className="w-4 h-4" /> },
          ...(onSaveBirthOrder ? [{ id: 'birthOrder' as Tab, label: 'الترتيب', icon: <ListOrdered className="w-4 h-4" /> }] : [])
        ];

  const mineShown = showAll ? changes : changes.slice(0, 30);

  return (
    <div className="hds-overlay fixed inset-0 sa-x z-[60] bg-slate-900/50 backdrop-blur-sm flex items-stretch sm:items-center justify-center" dir="rtl" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="مركز المراجعة"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl h-full sm:h-[90vh] bg-slate-50 sm:rounded-3xl overflow-hidden flex flex-col font-['Readex_Pro',sans-serif]"
        style={{ paddingTop: 'var(--sat)' }}
      >
        <div className="relative bg-gradient-to-l from-emerald-900 via-emerald-800 to-slate-900 text-white p-4 sm:rounded-t-3xl">
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '14px 14px' }}
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-bold font-['Alexandria'] text-lg">{role === 'owner' ? 'مراجعة تعديلات المشرفين' : 'تعديلاتي'}</h2>
              <p className="text-xs text-emerald-100/90 truncate">
                {role === 'owner'
                  ? 'لا يظهر أي تعديل لمشرف للزوار قبل موافقتك'
                  : `المشرف: ${myName || ''} — تعديلاتك تظهر للجميع بعد الموافقة`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white/10 hover:bg-white/20 cursor-pointer flex-shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative flex gap-1.5 mt-3">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[44px] flex-1 sm:flex-none flex items-center justify-center gap-1 px-2 sm:px-3 rounded-2xl text-[13px] sm:text-sm font-bold cursor-pointer whitespace-nowrap ${
                  tab === t.id ? 'bg-white text-emerald-900' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {t.icon}
                {t.label}
                {!!t.badge && (
                  <span className="min-w-[20px] h-5 px-1 rounded-full bg-amber-400 text-emerald-950 text-[11px] flex items-center justify-center">
                    {t.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3" style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}>
          {tab === 'pending' && role === 'owner' && !isPrimaryOwner() && myUid && <MyTasks uid={myUid} />}
          {tab === 'pending' &&
            (pending.length === 0 ? (
              <Empty text="لا توجد تعديلات بانتظار المراجعة" />
            ) : (
              <>
                {pending.length > 1 && (
                  <button
                    type="button"
                    disabled={!!bulk}
                    onClick={async () => {
                      if (!window.confirm(`الموافقة على كل الطلبات (${pending.length}) ونشرها للجميع؟\nالطلبات التي تغيّرت أسماؤها بعد إرسالها تُترك لتراجعها وحدها.`)) return;
                      const list = [...pending];
                      let ok = 0;
                      let skipped = 0;
                      let failed = 0;
                      setBulk({ done: 0, total: list.length });
                      // ما نشرناه في هذه الدفعة: تعارض سببه طلب سابق للمشرف نفسه فيها ليس تعارضاً حقيقياً
                      const appliedNow = new Map<string, string>();
                      for (const c of list) {
                        try {
                          let r = await applyPendingChange(c, false);
                          if (!r.applied && r.conflicts.every((x) => {
                            const cur = getCloudRecord(x.id);
                            return cur && appliedNow.get(x.id) === stableSig(cur);
                          })) {
                            r = await applyPendingChange(c, true);
                          }
                          if (r.applied) {
                            ok++;
                            for (const p of c.people) appliedNow.set(p.id, stableSig(p.after));
                          } else skipped++;
                        } catch {
                          failed++;
                        }
                        setBulk({ done: ok + skipped + failed, total: list.length });
                      }
                      setBulk(null);
                      onShowToast(
                        `✓ نُشر ${ok} من ${list.length}` +
                          (skipped ? ` — ${skipped} تحتاج مراجعتك (تغيّرت بعد إرسالها)` : '') +
                          (failed ? ` — ${failed} تعذّرت` : ''),
                        skipped || failed ? 'warning' : 'success'
                      );
                    }}
                    className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold cursor-pointer shadow-sm disabled:opacity-70"
                  >
                    {bulk ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        جارٍ النشر {bulk.done} / {bulk.total}
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        موافقة على الكل ({pending.length})
                      </>
                    )}
                  </button>
                )}
                {pending.map((c) => (
                  <ChangeCard key={c.id} change={c} role="owner" registry={registry} onSelectPerson={onSelectPerson} onShowToast={onShowToast} showAuthor />
                ))}
              </>
            ))}

          {tab === 'mine' && role === 'moderator' && myUid && <MyTasks uid={myUid} />}
          {tab === 'mine' &&
            (changes.length === 0 ? (
              <Empty text="لم ترسل أي تعديل بعد. كل ما تعدّله في الشجرة يصل هنا وينتظر الموافقة." />
            ) : (
              <>
                {mineShown.map((c) => (
                  <ChangeCard key={c.id} change={c} role="moderator" registry={registry} onSelectPerson={onSelectPerson} onShowToast={onShowToast} />
                ))}
                {!showAll && changes.length > 30 && <MoreButton onClick={() => setShowAll(true)} />}
              </>
            ))}

          {tab === 'reports' &&
            (role === 'moderator' ? (
              <ModeratorReport name={myName || 'تقريري'} list={changes} />
            ) : reports.length === 0 ? (
              <Empty text="لا يوجد مشرفون بعد. أضفهم من تبويب «المشرفون»." />
            ) : (
              <>
                {reports.map(([uid, r]) => (
                  <ModeratorReport key={uid} name={r.name} list={r.list} inactive={r.inactive} />
                ))}
                <h3 className="font-bold text-slate-700 text-sm pt-2">السجل الكامل</h3>
                {(showAll ? changes : changes.slice(0, 30))
                  .filter((c) => c.status !== 'pending')
                  .map((c) => (
                    <ChangeCard key={c.id} change={c} role="owner" registry={registry} onSelectPerson={onSelectPerson} onShowToast={onShowToast} showAuthor />
                  ))}
                {!showAll && changes.length > 30 && <MoreButton onClick={() => setShowAll(true)} />}
              </>
            ))}

          {tab === 'birthOrder' && onSaveBirthOrder && (
            <>
              <h3 className="text-sm font-bold text-emerald-900">ترتيب الزوجات والأبناء</h3>
              <BirthOrderCenter registry={registry} onSave={onSaveBirthOrder} onSaveSpouses={onSaveSpouseOrder} />
            </>
          )}
          {tab === 'moderators' && <ModeratorsAdmin onShowToast={onShowToast} mods={mods} registry={registry} />}
        </div>
      </div>
    </div>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
    <Clock className="w-6 h-6 text-slate-400" />
    {text}
  </div>
);

const MoreButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white text-slate-700 text-sm font-bold cursor-pointer"
  >
    عرض الأقدم
  </button>
);

export default ModerationCenter;
