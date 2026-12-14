/**
 * صفحة ختمة القرآن الكريم لروح متوفى: /k/<id>
 * - رأس مثل بطاقة سجل الراحلين: الاسم بالنسب، الصورة، صورة القبر، تاريخ الوفاة بالهجري والميلادي، مكان الدفن.
 * - التقدّم: خريطة الصفحات الـ604 (مقروءة / محجوزة / متاحة) وعدد فاعلي الخير.
 * - الاختيار: جزء أو سورة أو حزب أو صفحات، ثم «أقرأ الآن» في المصحف داخل الصفحة، ثم «أتممتُ القراءة».
 * - عند الاكتمال: دعاء ختم القرآن، والمشرف يبدأ ختمة جديدة بالرابط نفسه.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Lock, MapPin, RotateCcw, Share2, Unlock, X } from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import { buildMemorialInfo } from '../utils/memorialInfo';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';
import { getSilhouetteDataUri } from '../components/MemberAvatar';
import { isLazyGraveUrl, loadGravePhoto } from '../firebase/gravePhotoStore';
import { buildKhatmaShareText } from './share';
import { HIZB_START, JUZ_START, SURAHS, TOTAL_PAGES, hizbRange, juzOfPage, juzRange, pageImageUrl, surahOfPage, surahRange, type PageRange } from './quranData';
import {
  KhatmaError,
  MAX_RESERVE_PAGES,
  RESERVE_MS,
  activeReservations,
  cancelReservation,
  completeReservation,
  deviceId,
  pageStates,
  readCount,
  reservationRanges,
  reservePages,
  setKhatmaClosed,
  startNewRound,
  subscribeKhatma,
  type Khatma,
  type PageState
} from './khatmaService';

interface Props {
  id: string;
  registry: FamilyTreeProcessed;
  canManage: boolean;
  isPrivacyRestricted: boolean;
  onClose: () => void;
}

type Tab = 'juz' | 'surah' | 'hizb' | 'pages';
interface Choice {
  title: string;
  range: PageRange;
}

const STATE_STYLE: Record<PageState, string> = {
  read: 'bg-emerald-700',
  mine: 'bg-amber-500',
  reserved: 'bg-amber-300',
  free: 'bg-slate-200'
};

function countIn(states: PageState[], r: PageRange) {
  const c = { read: 0, mine: 0, reserved: 0, free: 0 };
  for (let p = r.from; p <= r.to; p++) c[states[p - 1]]++;
  return c;
}

function timeLeft(ms: number): string {
  const h = Math.max(0, Math.floor(ms / 3600000));
  if (h >= 1) return `${h} ساعة`;
  const m = Math.max(1, Math.floor(ms / 60000));
  return `${m} دقيقة`;
}

/** «صفحة»، «صفحتان»، «3 صفحات»، «11 صفحة» */
export function pagesWord(n: number): string {
  if (n === 1) return 'صفحة واحدة';
  if (n === 2) return 'صفحتان';
  if (n >= 3 && n <= 10) return `${n} صفحات`;
  return `${n} صفحة`;
}

/** «الصفحة 5» أو «الصفحات من 22 إلى 24» (بالكلمات حتى لا تنقلب الأرقام في الاتجاه العربي) */
function spanLabel(a: number, b: number): string {
  return a === b ? `الصفحة ${a}` : `الصفحات من ${a} إلى ${b}`;
}

function rangeLabel(r: Array<[number, number]>): string {
  return r.map(([a, b]) => spanLabel(a, b)).join('، ');
}

function describeRanges(r: Array<[number, number]>): string {
  if (r.length === 1) {
    const [a, b] = r[0];
    const j = JUZ_START.indexOf(a);
    if (j >= 0 && b === juzRange(j + 1).to) return `الجزء ${j + 1}`;
    const h = HIZB_START.indexOf(a);
    if (h >= 0 && b === hizbRange(h + 1).to) return `الحزب ${h + 1}`;
    const s = SURAHS.findIndex((x) => x[1] === a && x[2] === b);
    if (s >= 0) return `سورة ${SURAHS[s][0]}`;
  }
  return rangeLabel(r);
}

// ===== صورة القبر (من الملفات الثابتة أولاً) =====
function useGraveSrc(url?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (!url) return;
    if (isLazyGraveUrl(url)) {
      loadGravePhoto(url).then((s) => alive && setSrc(s)).catch(() => {});
    } else if (/^https?:\/\/|^\//.test(url)) setSrc(url);
    return () => {
      alive = false;
    };
  }, [url]);
  return src;
}

// ===== عارض المصحف =====
const Reader: React.FC<{
  pages: number[];
  title: string;
  onClose: () => void;
  onDone?: () => void;
  busy?: boolean;
}> = ({ pages, title, onClose, onDone, busy }) => {
  const [i, setI] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const page = pages[i];
  const last = i === pages.length - 1;

  const go = useCallback((d: number) => setI((x) => Math.min(pages.length - 1, Math.max(0, x + d))), [pages.length]);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    // تجهيز الصفحتين المجاورتين
    for (const n of [pages[i + 1], pages[i - 1]]) if (n) new Image().src = pageImageUrl(n);
  }, [i, pages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(1);
      if (e.key === 'ArrowRight') go(-1);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [go, onClose]);

  return (
    <div className="fixed inset-0 z-[95] flex flex-col bg-stone-100 khatma-reader" dir="rtl" role="dialog" aria-modal="true" aria-label={`المصحف: ${title}`}>
      <div className="flex items-center gap-2 px-3 py-2 bg-emerald-900 text-white shadow-md">
        <button type="button" onClick={onClose} className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer" aria-label="إغلاق المصحف">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-sm font-bold font-['Alexandria',sans-serif] truncate">
            صفحة {page} · سورة {surahOfPage(page)} · الجزء {juzOfPage(page)}
          </div>
          <div className="text-[11px] text-emerald-100/90">
            {title} · {i + 1} من {pages.length}
          </div>
        </div>
        <div className="w-11" />
      </div>
      <div className="h-1 bg-emerald-950/20">
        <div className="h-full bg-amber-400 transition-all" style={{ width: `${((i + 1) / pages.length) * 100}%` }} />
      </div>

      <div
        className="flex-1 overflow-auto overscroll-contain"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const t = touch.current;
          touch.current = null;
          if (!t || e.touches.length) return;
          const dx = e.changedTouches[0].clientX - t.x;
          const dy = e.changedTouches[0].clientY - t.y;
          // كالمصحف الورقي: السحب نحو اليمين يقلب إلى الصفحة التالية
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? 1 : -1);
        }}
      >
        <div className="mx-auto w-full max-w-[620px] p-2 sm:p-4">
          <div className="relative w-full rounded-xl overflow-hidden shadow-lg ring-1 ring-amber-900/20" style={{ aspectRatio: '3 / 4', background: '#FFFDF5' }}>
            {!loaded && !failed && <div className="absolute inset-0 flex items-center justify-center text-sm text-stone-500" style={{ background: '#FFFDF5' }}>جارٍ تحميل الصفحة…</div>}
            {failed && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-stone-600" style={{ background: '#FFFDF5' }}>
                تعذّر تحميل الصفحة. تأكد من الاتصال بالإنترنت.
                <button type="button" onClick={() => { setFailed(false); setLoaded(false); }} className="min-h-[44px] px-4 rounded-xl bg-emerald-800 text-white font-bold cursor-pointer">
                  إعادة المحاولة
                </button>
              </div>
            )}
            {!failed && (
              <img
                key={page}
                src={pageImageUrl(page)}
                alt={`صفحة ${page} من المصحف الشريف`}
                className="w-full h-full object-contain select-none"
                draggable={false}
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 py-2.5 bg-white border-t border-stone-200" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={i === 0}
          className="min-h-[48px] px-4 rounded-2xl border border-slate-200 bg-white text-slate-800 font-bold text-sm flex items-center gap-1 disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
          السابقة
        </button>
        {last && onDone ? (
          <button
            type="button"
            onClick={onDone}
            disabled={busy}
            className="flex-1 min-h-[48px] px-4 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            أتممتُ القراءة
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(1)}
            disabled={last}
            className="flex-1 min-h-[48px] px-4 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            التالية
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

// ===== الصفحة =====
const KhatmaView: React.FC<Props> = ({ id, registry, canManage, isPrivacyRestricted, onClose }) => {
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>('juz');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reader, setReader] = useState<{ rid: string | null; pages: number[]; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [justDone, setJustDone] = useState(false);
  const [surahQ, setSurahQ] = useState('');
  const [pFrom, setPFrom] = useState('');
  const [pTo, setPTo] = useState('');
  const [now, setNow] = useState(Date.now());
  const [graveFailed, setGraveFailed] = useState(false);
  const me = useMemo(() => deviceId(), []);

  useEffect(() => subscribeKhatma(id, (x) => setK(x), () => setLoadError(true)), [id]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4500);
    return () => clearTimeout(t);
  }, [msg]);

  const person = k ? registry.people.get(k.personKey) : undefined;
  const info = useMemo(() => (person ? buildMemorialInfo(person, registry) : null), [person, registry]);
  const female = info ? info.female : !!k?.female;
  const fullName = info?.fullName || k?.name || '';
  const deathDate = info?.deathDate ?? k?.info.deathDate ?? null;
  const deathYear = info?.deathYear ?? k?.info.deathYear ?? null;
  const burialPlace = info?.burialPlace ?? k?.info.burialPlace ?? null;
  const mapUrl = info?.mapUrl ?? k?.info.mapUrl ?? null;
  const hidePhoto = isPrivacyRestricted && female;
  const photo = hidePhoto ? null : info?.photoUrl ?? k?.info.photoUrl ?? null;
  const graveSrc = useGraveSrc(person?.graveImageUrl ?? k?.info.graveUrl ?? null);
  const honor = female ? 'المرحومة' : 'المرحوم';
  const hijri = formatHijriAr(deathDate);
  const greg = formatGregorianAr(deathDate) || (deathYear ? `${deathYear}م` : null);

  const states = useMemo(() => (k ? pageStates(k, me, now) : []), [k, me, now]);
  const read = k ? readCount(k) : 0;
  const reservedCount = states.filter((s) => s === 'reserved' || s === 'mine').length;
  const pct = Math.round((read / TOTAL_PAGES) * 100);
  const mine = useMemo(
    () => (k ? activeReservations(k, now).filter(([, v]) => v.d === me).sort((a, b) => a[1].t - b[1].t) : []),
    [k, now, me]
  );

  const share = async () => {
    if (!k) return;
    const text = buildKhatmaShareText(k);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const fail = (e: unknown) => {
    const text = e instanceof KhatmaError ? e.message : 'تعذّر الحفظ الآن. تأكد من الاتصال وحاول مرة أخرى.';
    setMsg({ text, kind: 'err' });
  };

  const reserveAndRead = async (c: Choice) => {
    if (!k) return;
    setBusy(true);
    try {
      const { rid, ranges } = await reservePages(k.id, [[c.range.from, c.range.to]]);
      setChoice(null);
      // الصفحات التي حُجزت فعلاً (قد تكون جزءاً من المطلوب)
      const pages: number[] = [];
      for (const [a, b] of ranges) for (let p = a; p <= b; p++) pages.push(p);
      setReader({ rid, pages, title: c.title });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (rid: string) => {
    if (!k) return;
    setBusy(true);
    try {
      const finished = await completeReservation(k.id, rid);
      setReader(null);
      if (finished) setJustDone(true);
      setMsg({ text: finished ? 'اكتملت الختمة بقراءتك، تقبّل الله منكم.' : 'تقبّل الله منك. سُجّلت قراءتك.', kind: 'ok' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (rid: string) => {
    if (!k) return;
    setBusy(true);
    try {
      await cancelReservation(k.id, rid);
      setMsg({ text: 'أُلغي الحجز وعادت صفحاته متاحة.', kind: 'ok' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const adminAction = async (fn: () => Promise<void>, ok: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await fn();
      setJustDone(false);
      setMsg({ text: ok, kind: 'ok' });
    } catch {
      setMsg({ text: 'تعذّر التنفيذ. تأكد من الدخول كمشرف.', kind: 'err' });
    } finally {
      setBusy(false);
    }
  };

  const openChoice = (title: string, range: PageRange) => setChoice({ title, range });

  // ===== أول نطاق متاح للقراءة السريعة =====
  const firstFreeJuz = useMemo(() => {
    for (let j = 1; j <= 30; j++) {
      const c = countIn(states, juzRange(j));
      if (c.free === juzRange(j).to - juzRange(j).from + 1) return j;
    }
    return null;
  }, [states]);

  const surahList = useMemo(() => {
    const q = surahQ.trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
    return SURAHS.map((s, i) => ({ n: i + 1, name: s[0], from: s[1], to: s[2] })).filter((s) => {
      if (!q) return true;
      const nm = s.name.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
      return nm.includes(q) || String(s.n) === q;
    });
  }, [surahQ]);

  // ===== حالات التحميل =====
  const shell = (body: React.ReactNode) => (
    <div className="fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-slate-50 khatma-page" dir="rtl">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-3xl mx-auto flex items-center gap-2 px-3 py-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-emerald-900 font-bold text-sm hover:bg-emerald-50 cursor-pointer">
            <ArrowRight className="w-4 h-4" />
            موقع العائلة
          </button>
          <div className="flex-1" />
          {k && (
            <button type="button" onClick={share} className="min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm cursor-pointer">
              <Share2 className="w-4 h-4" />
              مشاركة
            </button>
          )}
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4 pb-16">{body}</div>
    </div>
  );

  if (loadError) return shell(<div className="bg-white rounded-3xl border border-slate-200 p-6 text-center text-slate-700">تعذّر فتح الختمة الآن. تأكد من الاتصال بالإنترنت ثم أعد فتح الرابط.</div>);
  if (k === undefined) return shell(<div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-500 animate-pulse">جارٍ فتح الختمة…</div>);
  if (k === null) return shell(<div className="bg-white rounded-3xl border border-slate-200 p-6 text-center text-slate-700">لم نجد هذه الختمة. ربما تغيّر الرابط؛ اطلب الرابط الصحيح ممن أرسله إليك.</div>);

  const done = k.status === 'done';
  const closed = k.status === 'closed';
  const choiceCount = choice ? countIn(states, choice.range) : null;
  const choicePages = choice ? choice.range.to - choice.range.from + 1 : 0;

  return (
    <>
      {shell(
        <>
          {/* ===== رأس البطاقة ===== */}
          <section className="relative bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-5 sm:p-7 overflow-hidden shadow-xl border border-emerald-950/50 text-center">
            <div aria-hidden className="absolute inset-0 opacity-10 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
            <div className="relative z-10 space-y-3">
              <p className="font-['Amiri',serif] text-amber-200 text-lg sm:text-xl">ختمة القرآن الكريم</p>
              <div className="flex items-end justify-center gap-3">
                <figure className="flex flex-col items-center">
                  {graveSrc && !graveFailed ? (
                    <img src={graveSrc} alt="صورة القبر" onError={() => setGraveFailed(true)} className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-amber-300/70 shadow-md" />
                  ) : (
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-white/20 bg-white/5 flex items-center justify-center text-[10px] text-emerald-100/80 p-1.5">لا توجد صورة</div>
                  )}
                  <figcaption className="text-[10px] font-bold text-emerald-100/90 mt-1">القبر</figcaption>
                </figure>
                <figure className="flex flex-col items-center">
                  <img
                    src={photo || getSilhouetteDataUri(female ? 'f' : 'm')}
                    alt={photo ? fullName : ''}
                    className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl object-cover border-2 border-amber-300 shadow-lg bg-emerald-50"
                  />
                  <figcaption className="text-[10px] font-bold text-emerald-100/90 mt-1">{honor}</figcaption>
                </figure>
              </div>
              <h1 className="font-['Alexandria',sans-serif] font-bold text-white text-lg sm:text-2xl leading-relaxed break-words">
                لروح {honor} {fullName}
              </h1>
              {(hijri || greg) && (
                <p className="text-sm text-amber-200 font-bold">
                  توفي{female ? 'ت' : ''} {hijri ? <span className="whitespace-nowrap">{hijri}</span> : null}
                  {hijri && greg ? <span className="text-amber-200/60"> · </span> : null}
                  {greg ? <span className="whitespace-nowrap">{greg}</span> : null}
                </p>
              )}
              {(burialPlace || mapUrl) && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-emerald-50">
                  {burialPlace && <span>مكان الدفن: {burialPlace}</span>}
                  {mapUrl && (
                    <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center gap-1 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 font-bold">
                      <MapPin className="w-3.5 h-3.5" />
                      موقع القبر
                    </a>
                  )}
                </div>
              )}
            </div>
          </section>

          {msg && (
            <div role="status" className={`rounded-2xl px-4 py-3 text-sm font-bold border ${msg.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
              {msg.text}
            </div>
          )}

          {/* ===== الاكتمال ===== */}
          {done && (
            <section className="bg-white rounded-3xl border border-amber-300 shadow-sm p-5 sm:p-7 text-center space-y-4">
              <p className="font-['Alexandria',sans-serif] font-bold text-emerald-900 text-lg">{justDone ? 'اكتملت الختمة بقراءتك' : 'اكتملت الختمة'} — تقبّل الله من الجميع</p>
              <p className="text-xs text-slate-500">
                الختمة رقم {k.round} · شارك فيها {k.readers} من فاعلي الخير{k.doneAt ? ` · ${formatHijriAr(new Date(k.doneAt).toISOString().slice(0, 10)) || ''}` : ''}
              </p>
              <div className="w-24 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full" />
              <p className="text-xs font-bold text-amber-700">من دعاء الإمام زين العابدين (عليه السلام) عند ختم القرآن</p>
              <p className="font-['Amiri',serif] text-slate-800 text-lg sm:text-xl leading-[2.1]">
                «اللَّهُمَّ إِنَّكَ أَعَنْتَنِي عَلَى خَتْمِ كِتَابِكَ الَّذِي أَنْزَلْتَهُ نُوراً، وَجَعَلْتَهُ مُهَيْمِناً عَلَى كُلِّ كِتَابٍ أَنْزَلْتَهُ، وَفَضَّلْتَهُ عَلَى كُلِّ حَدِيثٍ قَصَصْتَهُ»
              </p>
              <div className="w-24 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full" />
              <p className="font-['Amiri',serif] text-slate-800 text-lg sm:text-xl leading-[2.1]">
                «اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ، وَاجْعَلْ ثَوَابَ مَا قَرَأْنَاهُ مِنْ كِتَابِكَ هَدِيَّةً وَاصِلَةً إِلَى رُوحِ {honor} {person?.name || fullName.split(' ')[0]}، اللَّهُمَّ اغْفِرْ {female ? 'لَهَا وَارْحَمْهَا' : 'لَهُ وَارْحَمْهُ'}، وَنَوِّرْ {female ? 'قَبْرَهَا' : 'قَبْرَهُ'}، وَاجْعَلْهُ رَوْضَةً مِنْ رِيَاضِ الْجَنَّةِ، وَاحْشُرْ{female ? 'هَا' : 'هُ'} مَعَ مُحَمَّدٍ وَآلِ مُحَمَّدٍ الطَّيِّبِينَ الطَّاهِرِينَ»
              </p>
              {k.doneCount > 1 && <p className="text-xs text-slate-500">عدد الختمات المكتملة لروح{female ? 'ها' : 'ه'}: {k.doneCount}</p>}
            </section>
          )}

          {closed && !canManage && (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 text-center text-slate-700 text-sm">أوقف المشرف المشاركة في هذه الختمة مؤقتاً.</div>
          )}

          {/* ===== التقدّم ===== */}
          <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-3">
            <div className="flex items-end justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs font-bold text-slate-500">الختمة رقم {k.round}</div>
                <div className="font-['Alexandria',sans-serif] font-bold text-emerald-900 text-2xl sm:text-3xl leading-tight">
                  {read} <span className="text-base text-slate-500 font-bold">من {TOTAL_PAGES} صفحة</span>
                </div>
              </div>
              <div className="text-left">
                <div className="font-['Alexandria',sans-serif] font-bold text-amber-600 text-2xl">{pct}%</div>
                <div className="text-xs text-slate-500">{k.readers} من فاعلي الخير</div>
              </div>
            </div>
            <div className="h-3 rounded-full bg-slate-100 overflow-hidden flex" dir="rtl">
              <div className="h-full bg-emerald-700" style={{ width: `${(read / TOTAL_PAGES) * 100}%` }} />
              <div className="h-full bg-amber-300" style={{ width: `${(reservedCount / TOTAL_PAGES) * 100}%` }} />
            </div>
            {/* خريطة الصفحات: كل مربع صفحة، كل صف جزء */}
            <div className="space-y-[3px]" aria-label="خريطة صفحات المصحف">
              {Array.from({ length: 30 }, (_, j) => {
                const r = juzRange(j + 1);
                return (
                  <div key={j} className="flex items-center gap-1.5">
                    <span className="w-5 text-[9px] font-bold text-slate-400 text-center shrink-0">{j + 1}</span>
                    <div className="flex-1 flex gap-[2px]">
                      {Array.from({ length: r.to - r.from + 1 }, (_, x) => (
                        <span key={x} className={`flex-1 h-2 rounded-[2px] ${STATE_STYLE[states[r.from + x - 1]]}`} />
                      ))}
                      {Array.from({ length: Math.max(0, 23 - (r.to - r.from + 1)) }, (_, x) => (
                        <span key={`e${x}`} className="flex-1 h-2" />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 font-bold">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-700" />مقروءة</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-300" />محجوزة</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-amber-500" />حجزك</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-slate-200" />متاحة</span>
            </div>
          </section>

          {/* ===== حجوزاتي ===== */}
          {mine.length > 0 && !done && (
            <section className="bg-amber-50 rounded-3xl border border-amber-300 p-4 sm:p-5 space-y-3">
              <h2 className="font-['Alexandria',sans-serif] font-bold text-amber-900 text-base">قراءتك المحجوزة</h2>
              {mine.map(([rid, v]) => {
                const rs = reservationRanges(v);
                const pages: number[] = [];
                for (const [a, b] of rs) for (let p = a; p <= b; p++) pages.push(p);
                const title = describeRanges(rs);
                return (
                  <div key={rid} className="bg-white rounded-2xl border border-amber-200 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm">{title}</div>
                        <div className="text-xs text-slate-500">{pagesWord(pages.length)}</div>
                      </div>
                      <div className="text-[11px] text-amber-800 font-bold shrink-0">يبقى {timeLeft(v.t + RESERVE_MS - now)}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setReader({ rid, pages, title })} className="min-h-[44px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                        <BookOpen className="w-4 h-4" />
                        أقرأ الآن
                      </button>
                      <button type="button" disabled={busy} onClick={() => finish(rid)} className="min-h-[44px] rounded-xl bg-white border border-emerald-300 text-emerald-900 font-bold text-sm flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer">
                        <Check className="w-4 h-4" />
                        أتممتُ القراءة
                      </button>
                    </div>
                    <button type="button" disabled={busy} onClick={() => cancel(rid)} className="w-full min-h-[44px] text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer">
                      إلغاء الحجز
                    </button>
                  </div>
                );
              })}
            </section>
          )}

          {/* ===== الاختيار ===== */}
          {!done && !closed && (
            <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
              <div>
                <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base sm:text-lg">اختر ما تقرؤه</h2>
                <p className="text-xs text-slate-500 mt-1">تُحجز لك القراءة 48 ساعة، ويظهر اسمك «فاعل خير». اقرأ من المصحف هنا أو من مصحفك، ثم اضغط «أتممتُ القراءة».</p>
              </div>
              {firstFreeJuz && (
                <button type="button" onClick={() => openChoice(`الجزء ${firstFreeJuz}`, juzRange(firstFreeJuz))} className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer">
                  <BookOpen className="w-4 h-4" />
                  اقرأ أول جزء متاح (الجزء {firstFreeJuz})
                </button>
              )}
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-2xl" role="tablist">
                {(
                  [
                    ['juz', 'جزء'],
                    ['surah', 'سورة'],
                    ['hizb', 'حزب'],
                    ['pages', 'صفحات']
                  ] as Array<[Tab, string]>
                ).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={`min-h-[44px] rounded-xl text-sm font-bold cursor-pointer transition-colors ${tab === t ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(tab === 'juz' || tab === 'hizb') && (
                <div className={`grid gap-1.5 ${tab === 'juz' ? 'grid-cols-5 sm:grid-cols-6' : 'grid-cols-6 sm:grid-cols-10'}`}>
                  {Array.from({ length: tab === 'juz' ? 30 : 60 }, (_, x) => {
                    const n = x + 1;
                    const r = tab === 'juz' ? juzRange(n) : hizbRange(n);
                    const c = countIn(states, r);
                    const total = r.to - r.from + 1;
                    const full = c.read === total;
                    const none = c.free === 0;
                    const label = tab === 'juz' ? `الجزء ${n}` : `الحزب ${n}`;
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={none}
                        onClick={() => openChoice(label, r)}
                        aria-label={`${label}: ${full ? 'مقروء' : none ? 'محجوز' : `${c.free} صفحة متاحة`}`}
                        className={`relative min-h-[48px] rounded-xl border text-sm font-bold flex flex-col items-center justify-center overflow-hidden cursor-pointer disabled:cursor-default ${
                          full ? 'bg-emerald-700 border-emerald-700 text-white' : none ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400'
                        }`}
                      >
                        <span>{full ? <Check className="w-4 h-4" /> : n}</span>
                        {!full && (c.read > 0 || c.reserved + c.mine > 0) && (
                          <span className="absolute bottom-0 inset-x-0 h-1 flex bg-slate-100">
                            <span className="h-full bg-emerald-700" style={{ width: `${(c.read / total) * 100}%` }} />
                            <span className="h-full bg-amber-400" style={{ width: `${((c.reserved + c.mine) / total) * 100}%` }} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'surah' && (
                <div className="space-y-2">
                  <input
                    type="search"
                    value={surahQ}
                    onChange={(e) => setSurahQ(e.target.value)}
                    placeholder="ابحث باسم السورة أو رقمها"
                    className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 bg-slate-50 text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="max-h-[360px] overflow-y-auto overscroll-contain divide-y divide-slate-100 rounded-2xl border border-slate-200">
                    {surahList.map((s) => {
                      const r = { from: s.from, to: s.to };
                      const c = countIn(states, r);
                      const total = s.to - s.from + 1;
                      const status = c.read === total ? 'مقروءة' : c.free === 0 ? 'محجوزة' : c.free < total ? `${c.free} صفحة متاحة` : 'متاحة';
                      return (
                        <button
                          key={s.n}
                          type="button"
                          disabled={c.free === 0}
                          onClick={() => openChoice(`سورة ${s.name}`, r)}
                          className="w-full min-h-[48px] px-3 py-2 flex items-center gap-3 text-right hover:bg-emerald-50 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                        >
                          <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">{s.n}</span>
                          <span className="flex-1 min-w-0">
                            <span className="block font-bold text-slate-900 text-sm">{s.name}</span>
                            <span className="block text-[11px] text-slate-500">{spanLabel(s.from, s.to)}</span>
                          </span>
                          <span className={`text-[11px] font-bold shrink-0 ${c.read === total ? 'text-emerald-700' : c.free === 0 ? 'text-amber-700' : 'text-slate-500'}`}>{status}</span>
                        </button>
                      );
                    })}
                    {!surahList.length && <div className="p-4 text-center text-sm text-slate-500">لا توجد سورة بهذا الاسم</div>}
                  </div>
                  <p className="text-[11px] text-slate-500">السور القصيرة قد تشترك في صفحة واحدة؛ تُحجز الصفحة كاملة.</p>
                </div>
              )}

              {tab === 'pages' && (
                <div className="space-y-3">
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-xs font-bold text-slate-600">
                      من صفحة
                      <input inputMode="numeric" value={pFrom} onChange={(e) => setPFrom(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-base text-center" placeholder="1" />
                    </label>
                    <label className="flex-1 text-xs font-bold text-slate-600">
                      إلى صفحة
                      <input inputMode="numeric" value={pTo} onChange={(e) => setPTo(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-base text-center" placeholder={pFrom || '20'} />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const a = Math.max(1, Math.min(TOTAL_PAGES, Number(pFrom) || 0));
                        const b = Math.max(a, Math.min(TOTAL_PAGES, Number(pTo) || a));
                        if (!pFrom) return setMsg({ text: 'اكتب رقم الصفحة الأولى.', kind: 'err' });
                        openChoice(spanLabel(a, b), { from: a, to: b });
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-800 text-white font-bold text-sm cursor-pointer"
                    >
                      اختيار
                    </button>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-600 mb-1.5">أو خذ أول الصفحات المتاحة:</div>
                    <div className="grid grid-cols-4 gap-2">
                      {[1, 5, 10, 20].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            const start = states.indexOf('free') + 1;
                            if (!start) return setMsg({ text: 'لا توجد صفحات متاحة الآن.', kind: 'err' });
                            const end = Math.min(TOTAL_PAGES, start + n - 1);
                            openChoice(spanLabel(start, end), { from: start, to: end });
                          }}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-white hover:border-emerald-400 text-sm font-bold text-slate-800 cursor-pointer"
                        >
                          {n === 1 ? 'صفحة' : `${n} صفحات`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ===== إدارة المشرف ===== */}
          {canManage && (
            <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-sm">إدارة الختمة (للمشرفين)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {done ? (
                  <button type="button" disabled={busy} onClick={() => adminAction(() => startNewRound(k.id), 'بدأت ختمة جديدة بالرابط نفسه.')} className="min-h-[44px] rounded-xl bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60">
                    <RotateCcw className="w-4 h-4" />
                    بدء ختمة جديدة
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => adminAction(() => setKhatmaClosed(k.id, !closed), closed ? 'فُتحت الختمة للمشاركة.' : 'أُوقفت المشاركة مؤقتاً.')}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white text-slate-800 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {closed ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    {closed ? 'فتح المشاركة' : 'إيقاف المشاركة مؤقتاً'}
                  </button>
                )}
                {!done && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => adminAction(() => startNewRound(k.id), 'أُعيد بدء الختمة من أولها.', 'إعادة البدء تمسح كل ما قُرئ في هذه الختمة والحجوزات. هل أنت متأكد؟')}
                    className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-4 h-4" />
                    إعادة البدء من الأول
                  </button>
                )}
              </div>
            </section>
          )}

          <p className="text-center text-[11px] text-slate-400 leading-relaxed">
            صفحات المصحف: مصحف المدينة المنورة برواية حفص عن عاصم، من مشروع quran.com-images عبر Quran-Images (رخصة MIT).
          </p>
        </>
      )}

      {/* ===== تأكيد الاختيار ===== */}
      {choice && choiceCount && (
        <div className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4" dir="rtl" onClick={() => !busy && setChoice(null)}>
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
            <div>
              <h3 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">{choice.title}</h3>
              <p className="text-sm text-slate-600 mt-1">
                {choice.title.startsWith('الصفح') ? pagesWord(choicePages) : `${spanLabel(choice.range.from, choice.range.to)} · ${pagesWord(choicePages)}`}
              </p>
              {choiceCount.free < choicePages && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2">
                  بعض صفحاته قُرئت أو حجزها غيرك؛ سيُحجز لك الباقي ({pagesWord(choiceCount.free)}).
                </p>
              )}
              {choiceCount.free > MAX_RESERVE_PAGES && <p className="text-xs text-amber-800 mt-2">الحد في الحجز الواحد {MAX_RESERVE_PAGES} صفحة.</p>}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={busy || choiceCount.free === 0 || choiceCount.free > MAX_RESERVE_PAGES}
                onClick={() => reserveAndRead(choice)}
                className="min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                {busy ? 'جارٍ الحجز…' : 'احجز وابدأ القراءة'}
              </button>
              <button type="button" disabled={busy} onClick={() => setChoice(null)} className="min-h-[44px] rounded-2xl border border-slate-200 text-slate-700 font-bold text-sm cursor-pointer">
                رجوع
              </button>
            </div>
          </div>
        </div>
      )}

      {reader && (
        <Reader
          pages={reader.pages}
          title={reader.title}
          busy={busy}
          onClose={() => setReader(null)}
          onDone={reader.rid ? () => finish(reader.rid!) : undefined}
        />
      )}
    </>
  );
};

export default KhatmaView;
