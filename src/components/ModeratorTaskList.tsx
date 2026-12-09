/**
 * قائمة مهام المشرف (من المشرف العام) مع زرّي «العمل تحت الإنجاز» و«أُنجز العمل».
 * تُستعمل في قسم «تعديلاتي» وفي تنبيه المهمة الجديدة.
 */
import React from 'react';
import { CheckCircle2, Hourglass, RotateCcw } from 'lucide-react';
import { noteStatus, setModeratorNoteStatus, type ModeratorNote, type ModeratorNotesDoc, type NoteStatus } from '../firebase/moderatorNotes';

interface Props {
  uid: string;
  notes: ModeratorNotesDoc;
  items?: ModeratorNote[];
  /** تحديث فوري للحالة قبل وصولها من السحابة */
  onLocalChange?: (next: ModeratorNotesDoc) => void;
  showDone?: boolean;
}

export function applyLocalStatus(notes: ModeratorNotesDoc, id: string, status: NoteStatus): ModeratorNotesDoc {
  const now = Date.now();
  const done = { ...notes.done };
  const progress = { ...notes.progress };
  delete done[id];
  delete progress[id];
  if (status === 'done') done[id] = now;
  if (status === 'progress') progress[id] = now;
  return { ...notes, done, progress };
}

export default function ModeratorTaskList({ uid, notes, items, onLocalChange, showDone = true }: Props) {
  const list = items || notes.items;
  const open = list.filter((n) => noteStatus(notes, n.id) !== 'done');
  const done = list.filter((n) => noteStatus(notes, n.id) === 'done');

  const set = (id: string, status: NoteStatus) => {
    onLocalChange?.(applyLocalStatus(notes, id, status));
    setModeratorNoteStatus(uid, id, status).catch(() => {});
  };

  return (
    <div className="space-y-2.5">
      {open.map((n) => {
        const st = noteStatus(notes, n.id);
        return (
          <div key={n.id} className={`rounded-2xl border p-3 space-y-2.5 ${st === 'progress' ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap break-words flex-1">{n.text}</p>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-bold flex-shrink-0 border ${
                  st === 'progress' ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {st === 'progress' ? '⏳ جاري الإنجاز' : 'جديدة'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => set(n.id, st === 'progress' ? 'open' : 'progress')}
                className={`min-h-[44px] px-1.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  st === 'progress' ? 'bg-amber-500 text-emerald-950 border-amber-500' : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                }`}
              >
                <Hourglass className="w-4 h-4 flex-shrink-0" />
                <span><span className="hidden min-[360px]:inline">العمل </span>تحت الإنجاز</span>
              </button>
              <button
                type="button"
                onClick={() => set(n.id, 'done')}
                className="min-h-[44px] rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> أُنجز العمل
              </button>
            </div>
          </div>
        );
      })}
      {showDone && done.length > 0 && (
        <details className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
          <summary className="cursor-pointer min-h-[32px] flex items-center text-xs font-bold text-emerald-800">✓ المهام المنجزة ({done.length})</summary>
          <ul className="space-y-1.5 mt-2">
            {done.map((n) => (
              <li key={n.id} className="flex items-start gap-2 text-xs text-slate-500">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                <span className="line-through whitespace-pre-wrap break-words flex-1">{n.text}</span>
                <button type="button" onClick={() => set(n.id, 'open')} className="min-h-[32px] px-2 text-[11px] text-slate-500 hover:text-emerald-800 flex items-center gap-1 cursor-pointer flex-shrink-0" title="إعادة فتح المهمة">
                  <RotateCcw className="w-3.5 h-3.5" /> إعادة
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
