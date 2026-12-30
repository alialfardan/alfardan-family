import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HeritageButton, HeritageCard } from '../design-system';
import { sanitizeAvatarUrl } from '../components/MemberAvatar';
import { resolveMainFardanKey } from '../data/treeManager';
import { Eye, EyeOff, Maximize2, Search, Users, X, ZoomIn, ZoomOut } from '../icons';
import { fullName, searchMen } from '../poster/model';
import type { FamilyTreeProcessed } from '../types/family';
import { loadCrownArt, mountCrown, type Engine } from './engine';
import { arrange, type Job, type Placed } from './layout';
import { familyOf } from './scene';
import { ViewSwitch } from './ViewSwitch';
import './crown.css';

/** آخر ترتيب: يعود العرض فوراً عند التبديل. لا يحمل أسماء ولا معرّفات. */
let kept: { key: string; at: Placed } | null = null;
function place(job: Job): { done: Promise<Placed>; stop: () => void } {
  const key = JSON.stringify(job);
  if (kept?.key === key) return { done: Promise.resolve(kept.at), stop: () => {} };
  let worker: Worker | null = null, stopped = false;
  const done = new Promise<Placed>((ok, no) => {
    const here = () => { worker?.terminate(); if (!stopped) setTimeout(() => { try { ok(arrange(job)); } catch (e) { no(e); } }, 30); };
    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = here;
      worker.onmessage = (e: MessageEvent<Placed>) => { worker?.terminate(); ok(e.data); };
      worker.postMessage(job);
    } catch {
      here(); // متصفح لا يقبل العامل الخلفي
    }
  }).then((at) => { kept = { key, at }; return at; });
  return { done, stop: () => { stopped = true; worker?.terminate(); } };
}

type Props = {
  registry: FamilyTreeProcessed;
  /** أفراد العائلة وحدهم يرون الورود */
  family: boolean;
  showFemales: boolean;
  onToggleFemales: () => void;
  onOpenPerson: (id: string) => void;
  onSwitch: () => Promise<void>;
};
const ar = (n: number) => n.toLocaleString('en');
const round = 'w-11 h-11 flex items-center justify-center rounded-full cursor-pointer text-emerald-900 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-amber-500';

export default function Crown({ registry, family, showFemales, onToggleFemales, onOpenPerson, onSwitch }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), mini = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [mounted, setMounted] = useState<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [tryNo, setTryNo] = useState(0);
  const [far, setFar] = useState(true);
  const [steps, setSteps] = useState<string[]>([]);
  const [step, setStep] = useState(-1);
  const [who, setWho] = useState('');
  const [branch, setBranch] = useState('');
  const [query, setQuery] = useState('');
  const roses = family && showFemales;

  const tree = useMemo(() => {
    try {
      return familyOf(registry.people, resolveMainFardanKey(registry.people), roses, (id) => sanitizeAvatarUrl(registry.people.get(id)?.photo, id));
    } catch {
      return null;
    }
  }, [registry, roses]);

  useEffect(() => {
    let alive = true, off = () => {};
    setError(false);
    loadCrownArt().then((art) => {
      const c = canvas.current;
      if (!alive || !c) return;
      const e = mountCrown(c, mini.current, art, {
        steps: (s) => { setSteps(s); setStep(-1); setWho(''); },
        step: setStep,
        arrive: setWho,
        pick: (id) => start(id),
        far: setFar,
      });
      const fit = () => e.resize({ top: c.clientWidth < 768 ? 108 : 70, bottom: c.clientWidth < 768 ? 64 : 12 });
      const watch = new ResizeObserver(fit);
      watch.observe(c);
      fit();
      engine.current = e;
      setMounted(e);
      off = () => { watch.disconnect(); e.destroy(); engine.current = null; };
    }).catch(() => alive && setError(true));
    return () => { alive = false; off(); };
  }, [tryNo]);

  useEffect(() => {
    if (!mounted || !tree) return;
    let alive = true;
    const task = place(tree.job);
    task.done.then((at) => {
      if (!alive) return;
      mounted.show({ leaves: tree.leaves, stem: tree.job.stem, at });
      setReady(true);
    }).catch(() => alive && setError(true));
    return () => { alive = false; task.stop(); };
  }, [mounted, tree]);

  useEffect(() => {
    const box = names.current, on = box?.children[step] as HTMLElement | undefined;
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [step]);

  const start = (id: string) => { setQuery(''); setBranch(''); setWho(''); engine.current?.journey(id); };
  const whole = () => { setSteps([]); setWho(''); setBranch(''); engine.current?.home(); };
  const found = useMemo(() => (tree && query.trim() ? searchMen(tree.index, query).slice(0, 25) : []), [tree, query]);
  const man = (who && tree?.index.get(who)) || null;
  const person = man && registry.people.get(man.id);
  const branches = useMemo(() => {
    if (!tree) return [];
    const { stem } = tree.job;
    return tree.leaves.flatMap((l, i) => (i >= stem && l.father < stem && !l.rose ? [tree.index.get(l.id)!] : [])).sort((a, b) => b.total - a.total);
  }, [tree]);
  const fardan = tree?.leaves[tree.job.stem - 1].id;
  const generation = (() => { let n = 1; for (let m = man; m; m = m.father, n++) if (m.id === fardan) return n; return 0; })();
  const travelling = steps.length > 0 && !who;
  const keys = (e: React.KeyboardEvent) => {
    const g = engine.current, d = ({ ArrowRight: [80, 0], ArrowLeft: [-80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] } as Record<string, number[]>)[e.key];
    if (d) g?.pan(d[0], d[1]);
    else if (e.key === '+' || e.key === '=') g?.zoom(1.4);
    else if (e.key === '-') g?.zoom(1 / 1.4);
    else if (e.key === 'Escape') whole();
    else return;
    e.preventDefault();
  };

  return (
    <div className="crown-sky absolute inset-0 overflow-hidden select-none" data-crown={ready ? 'ready' : 'loading'}>
      <canvas ref={canvas} tabIndex={0} onKeyDown={keys} role="img" aria-label="الشجرة المصوّرة لعائلة الفردان. ابحث عن اسمك لتبدأ رحلة نسبك"
        className={`absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-amber-500 motion-safe:transition-opacity motion-safe:duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`} />

      {(!ready || error) && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <HeritageCard className="p-5 text-center pointer-events-auto" role="status">
            {error || !tree ? (
              <>
                <p className="mb-3 text-sm">{error ? 'تعذّر تحميل الشجرة المصوّرة. تحقق من الاتصال ثم أعد المحاولة.' : 'لم تكتمل مزامنة السجل بعد. انتظر لحظات.'}</p>
                {error && <HeritageButton onClick={() => setTryNo((n) => n + 1)}>إعادة المحاولة</HeritageButton>}
              </>
            ) : <p className="text-sm">جارٍ رسم الشجرة…</p>}
          </HeritageCard>
        </div>
      )}

      {/* الصف نفسه في الشجرة التفاعلية: المفتاح في مكانه */}
      <div className="absolute top-4 right-4 left-4 z-30 pointer-events-none font-['Readex_Pro',sans-serif]">
        <div className="pointer-events-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2 max-w-full">
          <div className="flex flex-row items-center justify-between gap-1 md:gap-2.5 w-full md:w-fit py-0.5">
            <span className="min-h-[44px] flex items-center flex-shrink-0" title={`الظاهر في الشجرة المصوّرة: ${tree?.leaves.length ?? 0}`}>
              <span className="h-[34px] min-w-[66px] px-2.5 rounded-full border flex items-center justify-center gap-1 text-[11px] md:text-xs font-bold shadow-sm bg-emerald-900 text-amber-200 border-emerald-700">
                <Users className="w-3.5 h-3.5 flex-shrink-0" />
                {tree?.leaves.length ?? 0}
              </span>
            </span>
            <ViewSwitch crown onSwitch={onSwitch} />
            <button type="button" onClick={whole} title="الشجرة كاملة" aria-label="عرض الشجرة كاملة"
              className="w-[64px] min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500">
              <span className="w-[64px] h-[32px] rounded-full border flex items-center justify-center shadow-sm bg-emerald-50 border-emerald-200"><Maximize2 className="w-4 h-4 text-emerald-700" /></span>
            </button>
            {family && (
              <button type="button" role="switch" aria-checked={showFemales} onClick={onToggleFemales}
                title={showFemales ? 'إخفاء الورود' : 'إظهار الورود'} aria-label={showFemales ? 'الورود ظاهرة — إخفاء الورود' : 'الورود مخفيّة — إظهار الورود'}
                className="min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500">
                <span dir="ltr" className={`relative w-[64px] h-[32px] rounded-full border flex items-center justify-between px-[7px] shadow-sm ${showFemales ? 'bg-rose-50 border-rose-200' : 'bg-slate-100 border-slate-300'}`}>
                  <Eye className="w-[14px] h-[14px] text-rose-400/60" />
                  <EyeOff className="w-[14px] h-[14px] text-slate-400/70" />
                  <span className={`absolute top-[3px] left-[3px] w-[24px] h-[24px] rounded-full shadow-md flex items-center justify-center ${showFemales ? 'translate-x-0 bg-white ring-1 ring-rose-300' : 'translate-x-[32px] bg-slate-600 ring-1 ring-slate-400'}`}>
                    {showFemales ? <Eye className="w-[13px] h-[13px] text-rose-500" /> : <EyeOff className="w-[13px] h-[13px] text-white" />}
                  </span>
                </span>
              </button>
            )}
          </div>

          <div className="w-full md:w-auto md:flex-1 md:min-w-0 md:max-w-80 lg:max-w-88 relative">
            <div className="relative flex items-center bg-white/95 rounded-2xl shadow-xl border border-slate-200 p-1">
              <Search className="w-4 h-4 absolute right-4 text-emerald-700 pointer-events-none" />
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} disabled={!ready}
                onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) start(found[0].id); if (e.key === 'Escape') setQuery(''); }}
                placeholder="اكتب اسمك لتبدأ رحلة نسبك" aria-label="ابحث عن اسمك في الشجرة المصوّرة"
                className="w-full pr-10 pl-11 py-2 bg-slate-50 text-xs text-slate-800 placeholder-slate-400 font-medium rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="مسح البحث" className="absolute left-0 w-11 h-11 flex items-center justify-center text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>}
            </div>
            {query.trim() && (
              <div className="absolute top-full right-0 left-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-80 overflow-y-auto z-40 p-1.5">
                {found.map((m) => (
                  <button key={m.id} type="button" onClick={() => start(m.id)} className="w-full min-h-[44px] px-3 py-2 text-right rounded-xl cursor-pointer hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-amber-500">
                    <span className="block text-xs font-bold text-slate-800">{m.name}</span>
                    <span className="block text-[11px] text-slate-500 truncate">{fullName(m, 5)}</span>
                  </button>
                ))}
                {!found.length && <p className="p-4 text-center text-xs text-slate-500">لا يوجد اسم مطابق. جرّب الاسم مع اسم الأب.</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* الفروع: على الشاشات الواسعة */}
      {ready && !man && !travelling && (
        <HeritageCard className="hidden xl:block absolute top-24 left-4 z-10 w-52 p-3">
          <h2 className="text-sm font-bold mb-1">فروع الشجرة</h2>
          {branches.map((b) => (
            <HeritageButton key={b.id} block size="sm" variant={branch === b.id ? 'gold' : 'ghost'} aria-pressed={branch === b.id} className="!justify-between"
              onClick={() => { const next = branch === b.id ? '' : b.id; setBranch(next); engine.current?.light(next || null); }}>
              <span>{b.name}</span><span>{ar(b.total)}</span>
            </HeritageButton>
          ))}
        </HeritageCard>
      )}

      {/* الخريطة المصغّرة: حين يقترب المشاهد */}
      <canvas ref={mini} width={256} height={332} aria-hidden onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setSteps([]); setWho(''); setBranch(''); engine.current?.jump((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); }}
        className={`sa-lift absolute bottom-4 right-3 sm:right-5 z-10 w-[84px] h-[109px] md:w-32 md:h-[166px] rounded-2xl border border-amber-300 bg-emerald-950/70 shadow-xl cursor-pointer ${far || travelling || man ? 'invisible' : ''}`} />

      {!travelling && (
        <div className={`sa-lift absolute bottom-4 left-3 sm:left-5 z-20 items-center gap-1 bg-white/95 px-1.5 py-1 rounded-2xl shadow-xl border border-slate-200 ${man ? 'hidden md:flex' : 'flex'}`}>
          <button type="button" className={round} onClick={() => engine.current?.zoom(1.5)} aria-label="تقريب" title="تقريب"><ZoomIn className="w-5 h-5" /></button>
          <button type="button" className={round} onClick={() => engine.current?.zoom(1 / 1.5)} aria-label="تبعيد" title="تبعيد"><ZoomOut className="w-5 h-5" /></button>
        </div>
      )}

      {travelling && (
        <div className="sa-lift absolute bottom-4 inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:max-w-2xl z-20 flex items-center gap-2 bg-white/95 rounded-2xl shadow-xl border border-slate-200 p-1.5 pr-3">
          <div ref={names} className="relative flex-1 overflow-hidden whitespace-nowrap text-sm scroll-smooth">
            {steps.map((s, i) => <span key={i} className={i <= step ? 'font-bold text-emerald-900' : 'text-slate-400'}>{i > 0 && ' ← '}{s}</span>)}
          </div>
          <HeritageButton size="sm" variant="secondary" onClick={() => engine.current?.skip()}>تخطَّ</HeritageButton>
        </div>
      )}

      {man && person && (
        <HeritageCard role="region" aria-label="نهاية رحلة النسب" className="sa-lift absolute z-20 bottom-3 inset-x-3 md:inset-x-auto md:bottom-auto md:top-24 md:left-5 md:w-80 p-4 text-center max-h-[56%] md:max-h-[calc(100%-120px)] overflow-y-auto">
          <button type="button" onClick={whole} aria-label="إغلاق" className="absolute top-1 left-1 w-11 h-11 flex items-center justify-center rounded-full cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
          <div className="flex md:flex-col items-center gap-3 px-8 md:px-0">
            <Portrait key={man.id} src={sanitizeAvatarUrl(person.photo, man.id)} name={man.name} />
            <div className="min-w-0 flex-1 text-right md:text-center">
              <h2 className="text-xl font-bold leading-relaxed">{man.name}</h2>
              {man.dead && <p className="text-xs text-slate-500">رحمه الله</p>}
            </div>
          </div>
          <p className="my-2 text-sm leading-loose">{fullName(man)}</p>
          <p className="mb-3 text-xs text-slate-600">
            {[generation > 1 && `الجيل ${ar(generation)} من فردان`, man.sons.length > 0 && `الأبناء: ${ar(man.sons.length)}`, man.total - 1 > man.sons.length && `ذريته من الرجال: ${ar(man.total - 1)}`].filter(Boolean).join('، ')}
          </p>
          <div className="flex gap-2">
            <HeritageButton size="sm" className="flex-1" onClick={() => onOpenPerson(man.id)}>فتح بطاقته</HeritageButton>
            <HeritageButton size="sm" variant="secondary" className="flex-1" onClick={() => start(man.id)}>أعد الرحلة</HeritageButton>
          </div>
        </HeritageCard>
      )}
    </div>
  );
}

/** الصورة الكبيرة في نهاية الرحلة. من لا صورة له، أو تعذّر فتحها، لا إطار فارغ له */
function Portrait({ src, name }: { src: string | null; name: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return <img src={src} alt={`صورة ${name}`} onError={() => setBad(true)} className="w-20 h-20 md:w-36 md:h-36 rounded-full object-cover object-top border-2 border-amber-300 shadow-md flex-shrink-0" />;
}
