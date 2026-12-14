/**
 * صفحة ختمة القرآن الكريم لروح متوفى: /k/<id>
 * - رأس مثل بطاقة سجل الراحلين: الاسم بالنسب، الصورة، صورة القبر، تاريخ الوفاة بالهجري والميلادي، مكان الدفن.
 * - التقدّم: خريطة الصفحات الـ604 (مقروءة / محجوزة / متاحة) وعدد فاعلي الخير.
 * - الاختيار: جزء أو سورة أو حزب أو صفحات، ثم «أقرأ الآن» في المصحف داخل الصفحة، ثم «أتممتُ القراءة».
 * - عند الاكتمال: دعاء ختم القرآن، والمشرف يبدأ ختمة جديدة بالرابط نفسه.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Lock, MapPin, RotateCcw, Share2, Unlock, X } from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import { buildMemorialInfo } from '../utils/memorialInfo';
import { renderMemorialCard, shareMemorial, type MemorialInfo } from '../utils/memorialShare';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';
import { getSilhouetteDataUri } from '../components/MemberAvatar';
import { BackButton, HeritageAlert, HeritageBanner, HeritageButton, HeritageCard, HeritageInput, HeritageModal, HeritageSearch, HeritageTabs, OVERLAY_CLASS, PAGE_CLASS } from '../design-system';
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
    <div className={`${OVERLAY_CLASS} fixed inset-0 z-[95] flex flex-col bg-slate-100 khatma-reader`} dir="rtl" role="dialog" aria-modal="true" aria-label={`المصحف: ${title}`}>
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
          <div className="relative w-full rounded-xl overflow-hidden shadow-lg ring-1 ring-amber-900/20" style={{ aspectRatio: '3 / 4', background: 'var(--hds-surface-warm)' }}>
            {!loaded && !failed && <div className="absolute inset-0 flex items-center justify-center text-base text-slate-500">جارٍ تحميل الصفحة…</div>}
            {failed && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-base text-slate-600">
                تعذّر تحميل الصفحة. تأكد من الاتصال بالإنترنت.
                <HeritageButton onClick={() => { setFailed(false); setLoaded(false); }}>إعادة المحاولة</HeritageButton>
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

      <div className="flex items-center gap-2 px-3 py-2.5 bg-white border-t border-slate-200" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
        <HeritageButton variant="secondary" size="lg" onClick={() => go(-1)} disabled={i === 0} className="disabled:opacity-40">
          <ChevronRight className="w-4 h-4" />
          السابقة
        </HeritageButton>
        {last && onDone ? (
          <HeritageButton variant="gold" size="lg" onClick={onDone} disabled={busy} className="flex-1">
            <Check className="w-5 h-5" />
            أتممتُ القراءة
          </HeritageButton>
        ) : (
          <HeritageButton size="lg" onClick={() => go(1)} disabled={last} className="flex-1 disabled:opacity-40">
            التالية
            <ChevronLeft className="w-4 h-4" />
          </HeritageButton>
        )}
      </div>
    </div>
  );
};

// ===== الصفحة =====
const KhatmaView: React.FC<Props> = ({ id, registry, canManage, isPrivacyRestricted, onClose }) => {
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>('surah');
  const [more, setMore] = useState(false);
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

  // ===== بطاقة المشاركة المصوّرة (مثل بطاقة ذكرى الوفاة): الصورة، صورة القبر، الاسم، التاريخ، والتقدّم =====
  const cardInfo = useMemo<MemorialInfo | null>(() => {
    if (!k) return null;
    return {
      key: k.personKey,
      fullName,
      female,
      deathDate,
      deathYear,
      burialPlace,
      photoUrl: photo,
      defaultPhotoUrl: getSilhouetteDataUri(female ? 'f' : 'm'),
      graveUrl: graveFailed ? null : graveSrc
    };
  }, [k?.personKey, fullName, female, deathDate, deathYear, burialPlace, photo, graveSrc, graveFailed]);
  const cardSubtitle = !k ? '' : k.status === 'done' ? `اكتملت الختمة${k.round > 1 ? ` رقم ${k.round}` : ''} بحمد الله` : read ? `قُرئ ${read} من ${TOTAL_PAGES} صفحة` : `${TOTAL_PAGES} صفحة متاحة للقراءة`;
  const [card, setCard] = useState<{ blob: Blob | null; sig: string } | null>(null);
  const cardSig = `${cardInfo ? JSON.stringify(cardInfo).length : 0}|${cardSubtitle}|${graveSrc || ''}|${photo || ''}`;
  const makeCard = useCallback(async (): Promise<Blob | null> => {
    if (!cardInfo) return null;
    const blob = await renderMemorialCard(cardInfo, {
      title: 'ختمة القرآن الكريم',
      subtitle: cardSubtitle,
      closing: `شاركونا قراءة القرآن ${female ? 'لروحها' : 'لروحه'} الطاهرة`
    }).catch(() => null);
    setCard({ blob, sig: cardSig });
    return blob;
  }, [cardInfo, cardSubtitle, female, cardSig]);
  // تُجهَّز البطاقة مسبقاً حتى تعمل المشاركة من الجوال فور الضغط (المتصفح يرفض المشاركة بعد انتظار طويل)
  useEffect(() => {
    if (!cardInfo) return;
    const t = setTimeout(() => void makeCard(), 1500);
    return () => clearTimeout(t);
  }, [cardSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    if (!k || !cardInfo) return;
    const text = buildKhatmaShareText({ ...k, name: fullName || k.name, female });
    const blob = card && card.sig === cardSig ? card.blob : await makeCard();
    await shareMemorial(cardInfo, blob, text, `ختمة-${k.id}.png`);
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
    <div className={`${OVERLAY_CLASS} ${PAGE_CLASS} fixed inset-0 z-[90] overflow-y-auto overscroll-contain khatma-page`} dir="rtl">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-3xl mx-auto flex items-center gap-2 px-3 py-2">
          <BackButton label="موقع العائلة" onClick={onClose} />
          <div className="flex-1" />
          {k && (
            <HeritageButton variant="gold" size="sm" onClick={share}>
              <Share2 className="w-4 h-4" />
              مشاركة
            </HeritageButton>
          )}
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4 pb-16">{body}</div>
    </div>
  );

  if (loadError) return shell(<HeritageCard className="p-6 text-center text-base">تعذّر فتح الختمة الآن. تأكد من الاتصال بالإنترنت ثم أعد فتح الرابط.</HeritageCard>);
  if (k === undefined) return shell(<HeritageCard className="p-10 text-center text-base animate-pulse">جارٍ فتح الختمة…</HeritageCard>);
  if (k === null) return shell(<HeritageCard className="p-6 text-center text-base">لم نجد هذه الختمة. ربما تغيّر الرابط؛ اطلب الرابط الصحيح ممن أرسله إليك.</HeritageCard>);

  const done = k.status === 'done';
  const closed = k.status === 'closed';
  const choiceCount = choice ? countIn(states, choice.range) : null;
  const choicePages = choice ? choice.range.to - choice.range.from + 1 : 0;

  return (
    <>
      {shell(
        <>
          {/* ===== رأس البطاقة (مختصر) ===== */}
          <HeritageBanner className="p-4 sm:p-6">
            <div className="space-y-3">
              <p className="font-['Amiri',serif] text-amber-200 text-lg text-center">ختمة القرآن الكريم لروح</p>
              <div className="flex items-center gap-3">
                <img
                  src={photo || getSilhouetteDataUri(female ? 'f' : 'm')}
                  alt={photo ? fullName : ''}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border-2 border-amber-300 shadow-lg bg-emerald-50 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <h1 className="font-['Alexandria',sans-serif] font-bold text-white text-lg sm:text-xl leading-snug break-words">
                    {honor} {fullName}
                  </h1>
                  {(hijri || greg) && (
                    <p className="text-sm text-amber-200 font-bold mt-1.5 leading-relaxed">
                      {hijri && <span className="block">{hijri}</span>}
                      {greg && <span className="block text-amber-200/80">{greg}</span>}
                    </p>
                  )}
                </div>
              </div>
              {(graveSrc && !graveFailed) || burialPlace || mapUrl ? (
                <div className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-2">
                  {graveSrc && !graveFailed && (
                    <img src={graveSrc} alt="صورة القبر" onError={() => setGraveFailed(true)} className="w-14 h-14 rounded-xl object-cover border border-amber-300/60 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0 text-sm text-emerald-50 leading-snug">{burialPlace || 'القبر'}</div>
                  {mapUrl && (
                    <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center gap-1 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-sm font-bold text-white shrink-0">
                      <MapPin className="w-4 h-4" />
                      الموقع
                    </a>
                  )}
                </div>
              ) : null}
            </div>
          </HeritageBanner>

          {msg && (
            <HeritageAlert tone={msg.kind === 'ok' ? 'info' : 'gold'} className="text-base font-bold">
              {msg.text}
            </HeritageAlert>
          )}

          {/* ===== الاكتمال ===== */}
          {done && (
            <HeritageCard framed className="p-5 sm:p-7 text-center space-y-4">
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
            </HeritageCard>
          )}

          {closed && !canManage && (
            <HeritageAlert tone="gold" className="text-base">أوقف المشرف المشاركة في هذه الختمة مؤقتاً.</HeritageAlert>
          )}

          {/* ===== التقدّم (مبسّط) ===== */}
          <HeritageCard className="p-4 sm:p-6 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">
                قُرئ <span className="text-emerald-800 text-3xl">{read}</span> من {TOTAL_PAGES} صفحة
              </p>
              <span className="font-['Alexandria',sans-serif] font-bold text-amber-600 text-2xl">{pct}%</span>
            </div>
            <div className="h-4 rounded-full bg-slate-100 overflow-hidden flex">
              <div className="h-full bg-emerald-700" style={{ width: `${(read / TOTAL_PAGES) * 100}%` }} />
              <div className="h-full bg-amber-300" style={{ width: `${(reservedCount / TOTAL_PAGES) * 100}%` }} />
            </div>
            <p className="text-sm text-slate-600">
              شارك {k.readers} من فاعلي الخير{k.round > 1 ? ` · الختمة رقم ${k.round}` : ''}
            </p>
          </HeritageCard>

          {/* ===== قراءتي ===== */}
          {mine.length > 0 && !done && (
            <HeritageCard warm framed className="p-4 sm:p-5 space-y-3">
              {mine.map(([rid, v]) => {
                const rs = reservationRanges(v);
                const pages: number[] = [];
                for (const [a, b] of rs) for (let p = a; p <= b; p++) pages.push(p);
                const title = describeRanges(rs);
                return (
                  <div key={rid} className="space-y-2.5">
                    <div>
                      <div className="text-sm font-bold text-amber-800">قراءتك</div>
                      <div className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">{title}</div>
                      <div className="text-sm text-slate-600">
                        {pagesWord(pages.length)} · محجوزة لك {timeLeft(v.t + RESERVE_MS - now)}
                      </div>
                    </div>
                    <HeritageButton size="lg" block onClick={() => setReader({ rid, pages, title })}>
                      <BookOpen className="w-5 h-5" />
                      افتح المصحف واقرأ
                    </HeritageButton>
                    <HeritageButton variant="gold" size="lg" block disabled={busy} onClick={() => finish(rid)}>
                      <Check className="w-5 h-5" />
                      أتممتُ القراءة
                    </HeritageButton>
                    <HeritageButton variant="ghost" block disabled={busy} onClick={() => cancel(rid)}>
                      إلغاء الحجز
                    </HeritageButton>
                  </div>
                );
              })}
            </HeritageCard>
          )}

          {/* ===== الاختيار ===== */}
          {!done && !closed && (
            <HeritageCard className="p-4 sm:p-6 space-y-4">
              {firstFreeJuz && mine.length === 0 && (
                <HeritageButton size="lg" block onClick={() => openChoice(`الجزء ${firstFreeJuz}`, juzRange(firstFreeJuz))}>
                  <BookOpen className="w-5 h-5" />
                  اقرأ الجزء {firstFreeJuz} الآن
                </HeritageButton>
              )}
              <div>
                <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">{firstFreeJuz && mine.length === 0 ? 'أو اختر جزءاً' : 'اختر جزءاً'}</h2>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 mt-1">
                  <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-emerald-700" />قُرئ</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded border bg-[var(--hds-gold-soft)] border-[var(--hds-gold)]" />محجوز</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded border border-slate-300 bg-white" />متاح</span>
                </div>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                {Array.from({ length: 30 }, (_, x) => {
                  const n = x + 1;
                  const r = juzRange(n);
                  const c = countIn(states, r);
                  const total = r.to - r.from + 1;
                  const full = c.read === total;
                  const none = c.free === 0;
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={none}
                      onClick={() => openChoice(`الجزء ${n}`, r)}
                      aria-label={`الجزء ${n}: ${full ? 'قُرئ' : none ? 'محجوز' : c.free < total ? `${c.free} صفحة متاحة` : 'متاح'}`}
                      className={`relative min-h-[56px] rounded-xl border-2 text-lg font-bold flex items-center justify-center overflow-hidden cursor-pointer disabled:cursor-default ${
                        full ? 'bg-emerald-700 border-emerald-700 text-white' : none ? 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold)] text-[var(--hds-gold-text)]' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-500'
                      }`}
                    >
                      {full ? <Check className="w-5 h-5" /> : n}
                      {!full && !none && c.free < total && (
                        <span className="absolute bottom-0 inset-x-0 h-1.5 flex bg-slate-100">
                          <span className="h-full bg-emerald-700" style={{ width: `${(c.read / total) * 100}%` }} />
                          <span className="h-full bg-amber-400" style={{ width: `${((c.reserved + c.mine) / total) * 100}%` }} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* خيارات أخرى: مطوية حتى لا تطول الصفحة */}
              <HeritageButton variant="secondary" size="lg" block onClick={() => setMore((v) => !v)} aria-expanded={more}>
                {more ? 'إخفاء الخيارات' : 'سورة أو حزب أو صفحات'}
                <ChevronLeft className={`w-5 h-5 transition-transform ${more ? '-rotate-90' : ''}`} />
              </HeritageButton>

              {more && (
                <div className="space-y-4">
                  <HeritageTabs<Tab>
                    label="طريقة الاختيار"
                    value={tab}
                    onChange={setTab}
                    tabs={[
                      { id: 'surah', label: 'سورة' },
                      { id: 'hizb', label: 'حزب' },
                      { id: 'pages', label: 'صفحات' }
                    ]}
                  />

                  {tab === 'hizb' && (
                    <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                      {Array.from({ length: 60 }, (_, x) => {
                        const n = x + 1;
                        const r = hizbRange(n);
                        const c = countIn(states, r);
                        const total = r.to - r.from + 1;
                        const full = c.read === total;
                        const none = c.free === 0;
                        return (
                          <button
                            key={n}
                            type="button"
                            disabled={none}
                            onClick={() => openChoice(`الحزب ${n}`, r)}
                            aria-label={`الحزب ${n}`}
                            className={`min-h-[48px] rounded-xl border text-base font-bold flex items-center justify-center cursor-pointer disabled:cursor-default ${
                              full ? 'bg-emerald-700 border-emerald-700 text-white' : none ? 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold)] text-[var(--hds-gold-text)]' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-500'
                            }`}
                          >
                            {full ? <Check className="w-4 h-4" /> : n}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {tab === 'surah' && (
                    <div className="space-y-2">
                      <HeritageSearch value={surahQ} onChange={(e) => setSurahQ(e.target.value)} placeholder="اكتب اسم السورة" aria-label="البحث عن سورة" />
                      <div className="max-h-[340px] overflow-y-auto overscroll-contain divide-y divide-slate-100 rounded-2xl border border-slate-200">
                        {surahList.map((s) => {
                          const r = { from: s.from, to: s.to };
                          const c = countIn(states, r);
                          const total = s.to - s.from + 1;
                          const status = c.read === total ? 'قُرئت' : c.free === 0 ? 'محجوزة' : '';
                          return (
                            <button
                              key={s.n}
                              type="button"
                              disabled={c.free === 0}
                              onClick={() => openChoice(`سورة ${s.name}`, r)}
                              className="w-full min-h-[52px] px-4 py-2 flex items-center gap-3 text-right hover:bg-emerald-50 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                            >
                              <span className="flex-1 font-bold text-slate-900 text-base">{s.name}</span>
                              {status && <span className={`text-sm font-bold ${c.read === total ? 'text-emerald-700' : 'text-amber-700'}`}>{status}</span>}
                            </button>
                          );
                        })}
                        {!surahList.length && <div className="p-4 text-center text-base text-slate-500">لا توجد سورة بهذا الاسم</div>}
                      </div>
                    </div>
                  )}

                  {tab === 'pages' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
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
                            className="hds-btn hds-btn--secondary hds-btn--lg"
                          >
                            {n === 1 ? 'صفحة واحدة' : pagesWord(n)}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-end gap-2">
                        <label className="flex-1 text-sm font-bold text-slate-600">
                          من صفحة
                          <HeritageInput inputMode="numeric" value={pFrom} onChange={(e) => setPFrom(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 text-lg text-center" />
                        </label>
                        <label className="flex-1 text-sm font-bold text-slate-600">
                          إلى صفحة
                          <HeritageInput inputMode="numeric" value={pTo} onChange={(e) => setPTo(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 text-lg text-center" />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const a = Math.max(1, Math.min(TOTAL_PAGES, Number(pFrom) || 0));
                            const b = Math.max(a, Math.min(TOTAL_PAGES, Number(pTo) || a));
                            if (!pFrom) return setMsg({ text: 'اكتب رقم الصفحة الأولى.', kind: 'err' });
                            openChoice(spanLabel(a, b), { from: a, to: b });
                          }}
                          className="hds-btn hds-btn--primary"
                        >
                          اختيار
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </HeritageCard>
          )}

          {/* ===== إدارة المشرف ===== */}
          {canManage && (
            <HeritageCard className="p-4 sm:p-5 space-y-3">
              <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-sm">إدارة الختمة (للمشرفين)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {done ? (
                  <button type="button" disabled={busy} onClick={() => adminAction(() => startNewRound(k.id), 'بدأت ختمة جديدة بالرابط نفسه.')} className="hds-btn hds-btn--primary disabled:opacity-60">
                    <RotateCcw className="w-4 h-4" />
                    بدء ختمة جديدة
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => adminAction(() => setKhatmaClosed(k.id, !closed), closed ? 'فُتحت الختمة للمشاركة.' : 'أُوقفت المشاركة مؤقتاً.')}
                    className="hds-btn hds-btn--secondary disabled:opacity-60"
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
                    className="hds-btn hds-btn--danger disabled:opacity-60"
                  >
                    <RotateCcw className="w-4 h-4" />
                    إعادة البدء من الأول
                  </button>
                )}
              </div>
            </HeritageCard>
          )}

          <p className="text-center text-[11px] text-slate-400 leading-relaxed">
            صفحات المصحف: مصحف المدينة المنورة برواية حفص عن عاصم، من مشروع quran.com-images عبر Quran-Images (رخصة MIT).
          </p>
        </>
      )}

      {/* ===== تأكيد الاختيار ===== */}
      {choice && choiceCount && (
        <HeritageModal open size="sm" icon={BookOpen} title={choice.title} onClose={() => !busy && setChoice(null)}>
          <div className="space-y-4">
            <div>
              <p className="text-lg font-bold text-slate-900">
                {choice.title.startsWith('الصفح') ? pagesWord(choicePages) : `${spanLabel(choice.range.from, choice.range.to)} · ${pagesWord(choicePages)}`}
              </p>
              {choiceCount.free < choicePages && (
                <HeritageAlert tone="gold" className="mt-2">
                  بعض صفحاته قُرئت أو حجزها غيرك؛ سيُحجز لك الباقي ({pagesWord(choiceCount.free)}).
                </HeritageAlert>
              )}
              <p className="text-base text-slate-600 mt-2">تُحجز لك 48 ساعة باسم «فاعل خير». يمكنك القراءة من المصحف هنا أو من مصحفك.</p>
              {choiceCount.free > MAX_RESERVE_PAGES && <HeritageAlert tone="gold" className="mt-2">الحد في الحجز الواحد {MAX_RESERVE_PAGES} صفحة.</HeritageAlert>}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <HeritageButton size="lg" block disabled={busy || choiceCount.free === 0 || choiceCount.free > MAX_RESERVE_PAGES} onClick={() => reserveAndRead(choice)}>
                <BookOpen className="w-5 h-5" />
                {busy ? 'جارٍ الفتح…' : 'افتح المصحف واقرأ'}
              </HeritageButton>
              <HeritageButton variant="secondary" size="lg" block disabled={busy} onClick={() => setChoice(null)}>
                رجوع
              </HeritageButton>
            </div>
          </div>
        </HeritageModal>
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
