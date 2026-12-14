/**
 * نافذة الجزء: عند الضغط على أي جزء من الثلاثين تظهر ثلاثة خيارات بسيطة:
 *  1) قراءة الجزء كاملاً (أو المتبقي المتاح منه فقط)  2) اختيار سورة أو أكثر داخل الجزء (بنطاق آياتها فيه)
 *  3) اختيار صفحة أو صفحات من الجزء (أو كل المتاح).
 * كل اختيار يتحول إلى «مقاطع» فلا يُحسب شيء مرتين.
 */
import React, { useMemo, useState } from 'react';
import { BookOpen, Check } from 'lucide-react';
import { HeritageAlert, HeritageButton, HeritageModal, HeritageTabs } from '../../design-system';
import { SURAHS } from '../quranData';
import { countSegs, groupState, pagesOfSegs, segsOfJuz, segsOfPage, surahAyahCount, surahsInJuz, type SegMark } from '../segments';
import { pagesWord } from '../describe';
import { MAX_RESERVE_PAGES } from '../khatmaService';
import { STATE_SHORT, StateIcon, StatusBadge, TILE_TONE } from './StatusBadge';

type JTab = 'full' | 'surah' | 'pages';

export const JuzSheet: React.FC<{
  juz: number;
  marks: SegMark[];
  busy: boolean;
  onReserve: (segs: number[]) => void;
  onClose: () => void;
}> = ({ juz, marks, busy, onReserve, onClose }) => {
  const [tab, setTab] = useState<JTab>('full');
  const [pickSurah, setPickSurah] = useState<Set<number>>(new Set());
  const [pickPages, setPickPages] = useState<Set<number>>(new Set());
  const segs = useMemo(() => segsOfJuz(juz), [juz]);
  const pages = useMemo(() => pagesOfSegs(segs), [segs]);
  const surahs = useMemo(() => surahsInJuz(juz), [juz]);
  const pageState = (p: number) => groupState(countSegs(marks, segsOfPage(p)));
  const juzCount = countSegs(marks, segs);
  const juzState = groupState(juzCount);
  const pagesRead = pages.filter((p) => pageState(p) === 'done').length;
  const pagesReserved = pages.filter((p) => ['mine', 'other'].includes(pageState(p)) || segsOfPage(p).some((i) => marks[i] === 'mine' || marks[i] === 'other')).filter((p) => pageState(p) !== 'done').length;
  const freeSegs = segs.filter((i) => marks[i] === 'free');
  const freePages = pagesOfSegs(freeSegs);

  const surahSel = surahs.filter((s) => pickSurah.has(s.surah)).flatMap((s) => s.segs.filter((i) => marks[i] === 'free'));
  const pageSel = Array.from(pickPages).flatMap((p) => segsOfPage(p).filter((i) => marks[i] === 'free'));
  const toggle = (set: Set<number>, v: number, fn: (s: Set<number>) => void) => {
    const n = new Set(set);
    n.has(v) ? n.delete(v) : n.add(v);
    fn(n);
  };
  const tooMany = (s: number[]) => pagesOfSegs(s).length > MAX_RESERVE_PAGES;

  return (
    <HeritageModal open size="md" icon={BookOpen} title={`الجزء ${juz}`} onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge state={juzState} />
          <span className="text-base text-slate-700 font-bold">{pagesWord(pages.length)}</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl border border-slate-200 bg-white p-2">
            <div className="text-2xl font-bold font-['Alexandria',sans-serif] text-emerald-800">{pagesRead}</div>
            <div className="text-sm text-slate-600">صفحة مقروءة</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-2">
            <div className="text-2xl font-bold font-['Alexandria',sans-serif] text-slate-800">{pages.length - pagesRead}</div>
            <div className="text-sm text-slate-600">متبقية</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-2">
            <div className="text-2xl font-bold font-['Alexandria',sans-serif] text-[var(--hds-gold-soft-text)]">{pagesReserved}</div>
            <div className="text-sm text-slate-600">محجوزة</div>
          </div>
        </div>

        <HeritageTabs<JTab>
          label="طريقة الاختيار"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'full', label: 'الجزء كاملاً' },
            { id: 'surah', label: 'سورة' },
            { id: 'pages', label: 'صفحات' }
          ]}
        />

        {tab === 'full' && (
          <div className="space-y-3">
            {juzState === 'done' ? (
              <HeritageAlert tone="info" className="text-base">قُرئ هذا الجزء كاملاً من قبل. اختر جزءاً آخر متاحاً.</HeritageAlert>
            ) : !freeSegs.length ? (
              <HeritageAlert tone="gold" className="text-base">صفحات هذا الجزء المتبقية محجوزة الآن لقرّاء آخرين. اختر جزءاً آخر.</HeritageAlert>
            ) : freeSegs.length < segs.length ? (
              <HeritageAlert tone="gold" className="text-base">قُرئ بعض هذا الجزء أو حُجز. سيُحجز لك المتبقي المتاح فقط: {pagesWord(freePages.length)}.</HeritageAlert>
            ) : (
              <p className="text-base text-slate-700">يُحجز لك الجزء كاملاً 48 ساعة باسم «فاعل خير».</p>
            )}
            <HeritageButton size="lg" block disabled={busy || !freeSegs.length} onClick={() => onReserve(freeSegs)}>
              <BookOpen className="w-5 h-5" />
              {busy ? 'جارٍ الفتح…' : freeSegs.length < segs.length ? 'احجز المتبقي واقرأ' : 'احجز الجزء واقرأ'}
            </HeritageButton>
          </div>
        )}

        {tab === 'surah' && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">اختر سورة أو أكثر. السورة الممتدة على أكثر من جزء يظهر منها هنا ما في هذا الجزء فقط.</p>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white max-h-[45vh] overflow-y-auto overscroll-contain">
              {surahs.map((s) => {
                const c = countSegs(marks, s.segs);
                const st = groupState(c);
                const on = pickSurah.has(s.surah);
                const disabled = c.free === 0;
                return (
                  <button
                    key={s.surah}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={disabled}
                    onClick={() => toggle(pickSurah, s.surah, setPickSurah)}
                    className={`w-full min-h-[60px] px-3 py-2 flex items-center gap-3 text-right cursor-pointer disabled:cursor-default ${on ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}
                  >
                    <span className={`w-7 h-7 shrink-0 rounded-lg border-2 flex items-center justify-center ${on ? 'bg-emerald-700 border-emerald-700 text-white' : disabled ? 'border-slate-200 bg-slate-100' : 'border-slate-300 bg-white'}`}>
                      {on && <Check className="w-4 h-4" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-slate-900 text-base">سورة {SURAHS[s.surah - 1][0]}</span>
                      <span className="block text-sm text-slate-600">
                        {s.whole ? `كاملة (${surahAyahCount(s.surah)} آية)` : `من الآية ${s.fromAyah} إلى ${s.toAyah}`}
                        {c.free < c.total && c.free > 0 ? ` · المتاح ${Math.round((c.free / c.total) * 100)}٪ منها` : ''}
                      </span>
                    </span>
                    <StatusBadge state={st} className="!text-xs shrink-0" />
                  </button>
                );
              })}
            </div>
            {tooMany(surahSel) && <HeritageAlert tone="gold">الحد في الحجز الواحد {MAX_RESERVE_PAGES} صفحة.</HeritageAlert>}
            <HeritageButton size="lg" block disabled={busy || !surahSel.length || tooMany(surahSel)} onClick={() => onReserve(surahSel)}>
              <BookOpen className="w-5 h-5" />
              {busy ? 'جارٍ الفتح…' : pickSurah.size ? `احجز واقرأ (${pickSurah.size === 1 ? 'سورة واحدة' : `${pickSurah.size} سور`})` : 'اختر سورة أولاً'}
            </HeritageButton>
          </div>
        )}

        {tab === 'pages' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-bold text-slate-800">{pickPages.size ? `اخترت ${pagesWord(pickPages.size)}` : 'اضغط على الصفحات التي تريد قراءتها'}</span>
              <div className="flex gap-2">
                <HeritageButton variant="secondary" size="sm" disabled={!freePages.length} onClick={() => setPickPages(new Set(freePages))}>
                  كل المتاح
                </HeritageButton>
                {pickPages.size > 0 && (
                  <HeritageButton variant="ghost" size="sm" onClick={() => setPickPages(new Set())}>
                    إلغاء التحديد
                  </HeritageButton>
                )}
              </div>
            </div>
            <div className="grid grid-cols-4 min-[400px]:grid-cols-5 sm:grid-cols-7 gap-2" role="group" aria-label={`صفحات الجزء ${juz}`}>
              {pages.map((p) => {
                const st = pageState(p);
                const free = segsOfPage(p).some((i) => marks[i] === 'free');
                const on = pickPages.has(p);
                return (
                  <button
                    key={p}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`الصفحة ${p}: ${STATE_SHORT[st]}`}
                    disabled={!free}
                    onClick={() => toggle(pickPages, p, setPickPages)}
                    className={`min-h-[56px] rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 text-base font-bold cursor-pointer disabled:cursor-default ${on ? 'bg-emerald-50 border-emerald-600 text-emerald-900 ring-2 ring-emerald-500' : TILE_TONE[st]}`}
                  >
                    <span>{p}</span>
                    <span className="flex items-center gap-0.5 text-[11px] font-bold leading-none">
                      {on ? <Check className="w-3 h-3" /> : <StateIcon state={st} className="w-3 h-3" />}
                      {on ? 'مختارة' : STATE_SHORT[st]}
                    </span>
                  </button>
                );
              })}
            </div>
            {tooMany(pageSel) && <HeritageAlert tone="gold">الحد في الحجز الواحد {MAX_RESERVE_PAGES} صفحة.</HeritageAlert>}
            <HeritageButton size="lg" block disabled={busy || !pageSel.length || tooMany(pageSel)} onClick={() => onReserve(pageSel)}>
              <BookOpen className="w-5 h-5" />
              {busy ? 'جارٍ الفتح…' : pickPages.size ? `احجز واقرأ (${pagesWord(pickPages.size)})` : 'اختر صفحة أولاً'}
            </HeritageButton>
          </div>
        )}
      </div>
    </HeritageModal>
  );
};

export default JuzSheet;
