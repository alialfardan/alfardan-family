/**
 * صفحة ختمة القرآن الكريم لروح متوفى: /k/<id>  (الإصدار الثاني — docs/QURAN-KHATMA.md)
 * التصميم المعتمد كما هو: بطاقة المتوفى، شريط التقدّم، زر القراءة المباشرة، الأجزاء الثلاثون.
 * الجديد: نافذة الجزء بخياراتها الثلاثة، حالات موحّدة (لون + علامة + نص)، احتساب دقيق بالمقاطع،
 * مصحف بحفظ المكان والتكبير، تأكيد الإتمام الكامل أو الجزئي، سجل الختمات، وأدوات المشرف.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { BookOpen, Check, ChevronLeft, Lock, MapPin, RotateCcw, Share2, ShieldCheck, Unlock } from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import { buildMemorialInfo } from '../utils/memorialInfo';
import { getGraveMapLink } from '../data/treeManager';
import type { MemorialInfo } from '../utils/memorialShare';
import MemorialShareModal from '../components/MemorialShareModal';
import { formatBothAr, formatGregorianAr, formatHijriAr } from '../utils/hijri';
import { getSilhouetteDataUri } from '../components/MemberAvatar';
import { BackButton, HeritageAlert, HeritageBanner, HeritageButton, HeritageCard, HeritageInput, HeritageModal, HeritageSearch, HeritageTabs, OVERLAY_CLASS, PAGE_CLASS } from '../design-system';
import { auth } from '../firebase/config';
import { isLazyGraveUrl, loadGravePhoto } from '../firebase/gravePhotoStore';
import { COLLECTIVE_CALL, COLLECTIVE_DEDICATION, COLLECTIVE_INVITE, COLLECTIVE_TITLE, buildCollectiveShareText, buildKhatmaShareText, khatmaPercent, shortFamilyName } from './share';
import { normalizeArabic } from './search';
import { AdminArchivePanel } from './KhatmaListView';
import { KhatmaAnnounce } from './KhatmaAnnounce';
import { SURAHS, TOTAL_PAGES } from './quranData';
import { SEG_COUNT, countSegs, donePages, doneJuz, groupState, pagesOfSegs, segsOfHizb, segsOfJuz, segsOfPage, segsOfSurah, type SegMark } from './segments';
import { describeSegs, pagesWord, spanLabel, timeLeft } from './describe';
import {
  KhatmaError,
  MAX_RESERVE_PAGES,
  RESERVE_MS,
  WARN_BEFORE_MS,
  COLLECTIVE_ID,
  ONES,
  activeReservations,
  countReadSegs,
  dedicationOf,
  startCollectiveKhatma,
  adminReleaseReservation,
  adminVerifyKhatma,
  cancelReservation,
  completeReservation,
  reserveSegs,
  segMarks,
  segsOfReservation,
  setKhatmaClosed,
  startNewRound,
  subscribeKhatma,
  upgradeKhatmaV1,
  type Khatma
} from './khatmaService';
import { Reader, savedPosition } from './ui/Reader';
import { JuzSheet } from './ui/JuzSheet';
import { FinishSheet } from './ui/FinishSheet';
import { MushafIcon } from './ui/MushafIcon';
import { STATE_SHORT, StateIcon, StatusBadge, TILE_TONE } from './ui/StatusBadge';

interface Props {
  id: string;
  /** رابط قديم /k/<id>: يُعرض سياق الإهداء لصاحبه، والقراءة في الختمة الجماعية */
  dedicationFrom?: string | null;
  registry: FamilyTreeProcessed;
  canManage: boolean;
  isPrivacyRestricted: boolean;
  onClose: () => void;
}

type Tab = 'surah' | 'hizb' | 'pages';
interface Choice {
  title: string;
  segs: number[];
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

const fmtDate = (ms?: number | null) => (ms ? formatBothAr(new Date(ms).toISOString().slice(0, 10)) : '');

// ===== مشاركة الختمة الجماعية العامة (نص ورابط /k) =====
const CollectiveShareModal: React.FC<{ text: string; onClose: () => void }> = ({ text, onClose }) => {
  const [copied, setCopied] = useState(false);
  const share = async () => {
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
  return (
    <HeritageModal open size="sm" icon={Share2} title="مشاركة الختمة الجماعية" onClose={onClose}>
      <div className="space-y-3">
        <pre className="whitespace-pre-wrap font-['Readex_Pro',sans-serif] text-base text-slate-800 bg-slate-50 border border-slate-200 rounded-2xl p-3 leading-relaxed">{text}</pre>
        <HeritageButton size="lg" block onClick={share}>
          <Share2 className="w-5 h-5" />
          مشاركة في واتساب
        </HeritageButton>
        <HeritageButton
          variant="secondary"
          block
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            } catch {
              /* تجاهل */
            }
          }}
        >
          {copied ? 'نُسخ النص' : 'نسخ النص والرابط'}
        </HeritageButton>
      </div>
    </HeritageModal>
  );
};

// ===== الصفحة =====
const KhatmaView: React.FC<Props> = ({ id, dedicationFrom, registry, canManage, isPrivacyRestricted, onClose }) => {
  const collective = id === COLLECTIVE_ID;
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>('surah');
  const [more, setMore] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [juzOpen, setJuzOpen] = useState<number | null>(null);
  const [reader, setReader] = useState<{ rid: string | null; segs: number[]; title: string; t?: number | null; round?: number } | null>(null);
  const [finishFor, setFinishFor] = useState<{ rid: string; segs: number[]; title: string; round?: number } | null>(null);
  // اكتمال حقيقي من مستندات المقاطع (لا من الملخص): null = قيد التحقق
  const [truthDone, setTruthDone] = useState<boolean | null>(null);
  const [dedication, setDedication] = useState<{ personKey: string; name: string; female: boolean } | null>(null);
  const [publicShare, setPublicShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [justDone, setJustDone] = useState(false);
  const [surahQ, setSurahQ] = useState('');
  const [pFrom, setPFrom] = useState('');
  const [pTo, setPTo] = useState('');
  const [now, setNow] = useState(Date.now());
  const [graveFailed, setGraveFailed] = useState(false);
  const [me, setMe] = useState<string | null>(auth.currentUser?.uid || null);

  useEffect(() => onAuthStateChanged(auth, (u) => setMe(u?.uid || null)), []);
  useEffect(() => subscribeKhatma(id, (x) => setK(x), () => setLoadError(true)), [id]);
  useEffect(() => {
    if (!dedicationFrom) return;
    let alive = true;
    void dedicationOf(dedicationFrom).then((d) => alive && setDedication(d));
    return () => {
      alive = false;
    };
  }, [dedicationFrom]);
  // الاكتمال يُعتمد من الحقيقة: عدّ المقاطع المقروءة فعلاً على الخادم
  const claimsDone = !!k && (k.status === 'done' || k.sg === ONES);
  useEffect(() => {
    if (!k || !claimsDone) return setTruthDone(null);
    let alive = true;
    setTruthDone(null);
    countReadSegs(k.id, k.round)
      .then((n) => alive && setTruthDone(n >= SEG_COUNT))
      .catch(() => alive && setTruthDone(null));
    return () => {
      alive = false;
    };
  }, [k?.id, k?.round, claimsDone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  const person = k ? registry.people.get(k.personKey) : undefined;
  const info = useMemo(() => (person ? buildMemorialInfo(person, registry) : null), [person, registry]);
  const female = info ? info.female : !!k?.female;
  const fullName = info?.fullName || k?.name || '';
  const deathDate = info?.deathDate ?? k?.info.deathDate ?? null;
  const deathYear = info?.deathYear ?? k?.info.deathYear ?? null;
  const burialPlace = info?.burialPlace ?? k?.info.burialPlace ?? null;
  const mapUrl = info?.mapUrl ?? getGraveMapLink(k?.info.mapUrl);
  const hidePhoto = isPrivacyRestricted && female;
  const photo = hidePhoto ? null : info?.photoUrl ?? k?.info.photoUrl ?? null;
  const graveSrc = useGraveSrc(person?.graveImageUrl ?? k?.info.graveUrl ?? null);
  const honor = female ? 'المرحومة' : 'المرحوم';
  const hijri = formatHijriAr(deathDate);
  const greg = formatGregorianAr(deathDate) || (deathYear ? `${deathYear}م` : null);

  const marks: SegMark[] = useMemo(() => (k ? segMarks(k, me, now) : []), [k, me, now]);
  const read = k ? donePages(k.sg) : 0;
  const pct = k ? khatmaPercent(k.sg) : 0;
  const reservedPages = useMemo(() => {
    if (!k) return 0;
    const set = new Set<number>();
    for (const [, r] of activeReservations(k, now)) for (const p of pagesOfSegs(segsOfReservation(r))) set.add(p);
    return set.size;
  }, [k, now]);
  const mine = useMemo(() => (k && me ? activeReservations(k, now).filter(([, r]) => r.u === me).sort((a, b) => a[1].t - b[1].t) : []), [k, now, me]);

  // ===== بطاقة المشاركة المصوّرة =====
  const cardInfo = useMemo<MemorialInfo | null>(() => {
    if (!k) return null;
    return {
      key: k.personKey,
      fullName: shortFamilyName(fullName) || fullName,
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
  const cardText = useMemo(
    () => ({ title: 'ختمة القرآن الكريم', subtitle: cardSubtitle, closing: `شاركونا قراءة القرآن ${female ? 'لروحها' : 'لروحه'} الطاهرة` }),
    [cardSubtitle, female]
  );
  const [shareOpen, setShareOpen] = useState(false);

  const fail = (e: unknown) => {
    const text = e instanceof KhatmaError ? e.message : 'تعذّر الحفظ الآن. تأكد من الاتصال وحاول مرة أخرى.';
    setMsg({ text, kind: 'err' });
  };

  const reserveAndRead = async (segs: number[]) => {
    if (!k) return;
    setBusy(true);
    try {
      const r = await reserveSegs(k.id, segs);
      setChoice(null);
      setJuzOpen(null);
      setReader({ rid: r.rid, segs: r.segs, title: describeSegs(r.segs), t: Date.now(), round: k.round });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const complete = async (rid: string, onlySegs?: number[], round?: number) => {
    if (!k) return;
    setBusy(true);
    try {
      const r = await completeReservation(k.id, rid, onlySegs, round);
      setReader(null);
      setFinishFor(null);
      if (r.finished) setJustDone(true);
      setMsg({
        text: r.finished ? 'اكتملت الختمة بقراءتك، تقبّل الله منكم.' : r.already ? 'سُجّلت قراءتك من قبل، تقبّل الله منك.' : r.recorded ? 'تقبّل الله منك. سُجّلت قراءتك.' : 'لم يُسجَّل شيء: انتهت مدة الحجز وأخذ غيرك هذه الصفحات.',
        kind: r.recorded || r.already || r.finished ? 'ok' : 'err'
      });
      document.querySelector('.khatma-page')?.scrollTo({ top: 0, behavior: 'smooth' });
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
      setFinishFor(null);
      setReader(null);
      setMsg({ text: 'أُلغي الحجز وعادت صفحاته متاحة لغيرك.', kind: 'ok' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const adminAction = async (fn: () => Promise<unknown>, ok: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await fn();
      setJustDone(false);
      setMsg({ text: ok, kind: 'ok' });
    } catch (e) {
      setMsg({ text: e instanceof KhatmaError ? e.message : 'تعذّر التنفيذ. تأكد من الدخول كمشرف.', kind: 'err' });
    } finally {
      setBusy(false);
    }
  };

  // ===== أول جزء متاح كاملاً للقراءة المباشرة =====
  const firstFreeJuz = useMemo(() => {
    for (let j = 1; j <= 30; j++) if (segsOfJuz(j).every((i) => marks[i] === 'free')) return j;
    return null;
  }, [marks]);

  const surahList = useMemo(() => {
    const norm = (x: string) => x.replace(/[ً-ْٰ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
    const q = norm(surahQ);
    return SURAHS.map((s, i) => ({ n: i + 1, name: s[0] })).filter((s) => !q || norm(s.name).includes(q) || String(s.n) === q);
  }, [surahQ]);

  // البحث داخل الختمة: الجزء والصفحة إلى جانب السور (بحث عربي متسامح)
  const quickHits = useMemo(() => {
    const q = normalizeArabic(surahQ).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const out: Array<{ label: string; go: () => void }> = [];
    const juz = q.match(/^(?:ال)?جزء\s*(\d{1,2})$/);
    if (juz && +juz[1] >= 1 && +juz[1] <= 30) out.push({ label: `الجزء ${+juz[1]}`, go: () => setJuzOpen(+juz[1]) });
    const pg = q.match(/^(?:ال)?(?:صفحه|ص)\s*(\d{1,3})$/);
    if (pg && +pg[1] >= 1 && +pg[1] <= TOTAL_PAGES) out.push({ label: `الصفحة ${+pg[1]}`, go: () => setChoice({ title: spanLabel(+pg[1], +pg[1]), segs: segsOfPage(+pg[1]) }) });
    return out;
  }, [surahQ]);

  // ===== الغلاف =====
  const shell = (body: React.ReactNode) => (
    <div className={`${OVERLAY_CLASS} ${PAGE_CLASS} fixed inset-0 z-[90] overflow-y-auto overscroll-contain khatma-page sa-x sa-pb`} dir="rtl">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 sa-head">
        <div className="max-w-3xl mx-auto flex items-center gap-2 px-3 py-2">
          <BackButton label="موقع العائلة" onClick={onClose} />
          <div className="flex-1" />
          {(k || collective) && (
            <HeritageButton variant="gold" size="sm" onClick={() => (collective ? setPublicShare(true) : cardInfo && setShareOpen(true))}>
              <Share2 className="w-4 h-4" />
              مشاركة
            </HeritageButton>
          )}
        </div>
      </div>
      <main className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4 pb-16">{body}</main>
    </div>
  );

  // رأس الختمة الجماعية: العنوان والإهداء ورقم الختمة وتاريخ بدايتها
  const collectiveBanner = (kk: Khatma | null) => (
    <HeritageBanner className="p-4 sm:p-6">
      <div className="space-y-3 text-center">
        <div className="flex justify-center">
          <MushafIcon className="w-14 h-14" />
        </div>
        <h1 className="font-['Alexandria',sans-serif] font-bold text-white text-2xl sm:text-3xl leading-snug">{COLLECTIVE_TITLE}</h1>
        <p className="font-['Amiri',serif] text-amber-200 text-lg sm:text-xl leading-relaxed">{COLLECTIVE_DEDICATION}</p>
        <p className="text-emerald-50 text-base leading-relaxed">{COLLECTIVE_INVITE}</p>
        <p className="text-amber-100 text-base font-bold leading-relaxed">{COLLECTIVE_CALL}</p>
        {dedication && (
          <p className="rounded-2xl bg-white/10 border border-white/15 px-3 py-2 text-sm text-emerald-50">
            وصلتَ من رابط إهداء لروح {dedication.female ? 'المرحومة' : 'المرحوم'} {dedication.name}. قراءتك تُسجَّل في الختمة الجماعية إهداءً لروح{dedication.female ? 'ها' : 'ه'} وأرواح جميع المؤمنين.
          </p>
        )}
        {kk && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="rounded-full bg-white/10 border border-amber-300/40 px-3 py-1 font-bold text-amber-200">الختمة رقم {kk.round}</span>
            {kk.roundStartedAt ? <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-emerald-50">بدأت {fmtDate(kk.roundStartedAt)}</span> : null}
          </div>
        )}
      </div>
    </HeritageBanner>
  );

  if (loadError) return shell(<HeritageCard className="p-6 text-center text-base">تعذّر فتح الختمة الآن. تأكد من الاتصال بالإنترنت ثم أعد فتح الرابط.</HeritageCard>);
  if (k === undefined) return shell(<HeritageCard className="p-10 text-center text-base animate-pulse">جارٍ فتح الختمة…</HeritageCard>);
  if (k === null && collective)
    return (
      <>
        {shell(
          <>
            {collectiveBanner(null)}
            {msg && <HeritageAlert tone={msg.kind === 'ok' ? 'info' : 'gold'} className="text-base font-bold">{msg.text}</HeritageAlert>}
            <HeritageCard className="p-6 text-center space-y-3">
              <p className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">لم تبدأ الختمة الجماعية بعد</p>
              <p className="text-base text-slate-700">يبدؤها المشرف قريباً بإذن الله. شاركوا الرابط مع الأهل ليكونوا أول المشاركين.</p>
              {canManage && (
                <HeritageButton size="lg" block disabled={busy} onClick={() => adminAction(() => startCollectiveKhatma(), 'بدأت الختمة الجماعية الأولى.', 'بدء الختمة القرآنية الجماعية الأولى الآن؟')}>
                  <MushafIcon className="w-5 h-5" />
                  بدء الختمة الجماعية
                </HeritageButton>
              )}
            </HeritageCard>
            {canManage && <AdminArchivePanel registry={registry} />}
          </>
        )}
        {publicShare && <CollectiveShareModal text={buildCollectiveShareText(null)} onClose={() => setPublicShare(false)} />}
      </>
    );
  if (k === null) return shell(<HeritageCard className="p-6 text-center text-base">لم نجد هذه الختمة. ربما تغيّر الرابط؛ اطلب الرابط الصحيح ممن أرسله إليك.</HeritageCard>);

  // مكتملة فعلاً فقط إذا أكدتها مستندات المقاطع على الخادم
  const done = k.status === 'done' && truthDone === true;
  const doneUnverified = claimsDone && truthDone === false;
  const closed = k.status === 'closed';
  const legacy = k.v !== 2;
  const canPick = k.status === 'open' && !legacy && !(claimsDone && truthDone !== false);
  const choiceCount = choice ? countSegs(marks, choice.segs) : null;
  const choiceFreeSegs = choice ? choice.segs.filter((i) => marks[i] === 'free') : [];
  const choicePages = choice ? pagesOfSegs(choice.segs).length : 0;
  const choiceFreePages = pagesOfSegs(choiceFreeSegs).length;

  return (
    <>
      {shell(
        <>
          {/* ===== رأس البطاقة (التصميم المعتمد): الجماعية أو المتوفى (أرشيف) ===== */}
          {collective ? collectiveBanner(k) : (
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
                      {greg && <span className="block">{greg}</span>}
                      {hijri && <span className="block text-amber-200/80">{hijri}</span>}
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
          )}

          {msg && (
            <HeritageAlert tone={msg.kind === 'ok' ? 'info' : 'gold'} className="text-base font-bold">
              {msg.text}
            </HeritageAlert>
          )}

          {canManage && collective && k.status === 'open' && <KhatmaAnnounce kind="start" round={k.round} />}

          {legacy && (
            <HeritageAlert tone="gold" className="text-base">
              {canManage ? 'هذه الختمة من الإصدار السابق. اضغط «ترقية الختمة» في إدارة الختمة أسفل الصفحة لتفعيل الخصائص الجديدة (لا تُحذف قراءاتها).' : 'هذه الختمة تُحدَّث الآن إلى النظام الجديد، ويمكنك المشاركة بعد قليل.'}
            </HeritageAlert>
          )}

          {/* ===== الاكتمال ===== */}
          {done && (
            <HeritageCard framed className="p-5 sm:p-7 text-center space-y-4">
              <div className="flex justify-center">
                <MushafIcon className="w-14 h-14" />
              </div>
              <p className="font-['Alexandria',sans-serif] font-bold text-emerald-900 text-lg">{justDone ? 'اكتملت الختمة بقراءتك' : 'اكتملت الختمة'} — تقبّل الله من الجميع</p>
              <p className="text-sm text-slate-600">
                الختمة رقم {k.round} · {k.readers} مشاركة قراءة{k.doneAt ? ` · اكتملت ${fmtDate(k.doneAt)}` : ''}
              </p>
              <div className="w-24 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full" />
              <p className="text-sm font-bold text-amber-700">من دعاء الإمام زين العابدين (عليه السلام) عند ختم القرآن</p>
              <p className="font-['Amiri',serif] text-slate-800 text-lg sm:text-xl leading-[2.1]">
                «اللَّهُمَّ إِنَّكَ أَعَنْتَنِي عَلَى خَتْمِ كِتَابِكَ الَّذِي أَنْزَلْتَهُ نُوراً، وَجَعَلْتَهُ مُهَيْمِناً عَلَى كُلِّ كِتَابٍ أَنْزَلْتَهُ، وَفَضَّلْتَهُ عَلَى كُلِّ حَدِيثٍ قَصَصْتَهُ»
              </p>
              <div className="w-24 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full" />
              <p className="font-['Amiri',serif] text-slate-800 text-lg sm:text-xl leading-[2.1]">
                «اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ، وَاجْعَلْ ثَوَابَ مَا قَرَأْنَاهُ مِنْ كِتَابِكَ هَدِيَّةً وَاصِلَةً إِلَى رُوحِ {honor} {person?.name || fullName.split(' ')[0]}، اللَّهُمَّ اغْفِرْ {female ? 'لَهَا وَارْحَمْهَا' : 'لَهُ وَارْحَمْهُ'}، وَنَوِّرْ {female ? 'قَبْرَهَا' : 'قَبْرَهُ'}، وَاجْعَلْهُ رَوْضَةً مِنْ رِيَاضِ الْجَنَّةِ، وَاحْشُرْ{female ? 'هَا' : 'هُ'} مَعَ مُحَمَّدٍ وَآلِ مُحَمَّدٍ الطَّيِّبِينَ الطَّاهِرِينَ»
              </p>
              {collective ? (
                <>
                  <p className="text-base font-bold text-emerald-900">شكراً لكل من شارك في هذه الختمة، تقبّل الله منكم ورحم موتانا وموتاكم.</p>
                  <p className="text-sm text-slate-600">الختمات المكتملة: {k.doneCount}</p>
                  <HeritageAlert tone="info" className="text-base text-right">بانتظار بدء الختمة الجماعية التالية. يبدؤها المشرف قريباً بإذن الله.</HeritageAlert>
                  {canManage && <KhatmaAnnounce kind="done" round={k.round} />}
                  {canManage && (
                    <HeritageButton size="lg" block disabled={busy} onClick={() => adminAction(() => startCollectiveKhatma(), 'بدأت ختمة جماعية جديدة بالرابط نفسه، والسابقة محفوظة في السجل.', 'بدء ختمة جماعية جديدة من الصفر؟ الختمة المكتملة تبقى في السجل.')}>
                      <RotateCcw className="w-5 h-5" />
                      بدء ختمة جديدة
                    </HeritageButton>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-600">عدد الختمات المكتملة لروح{female ? 'ها' : 'ه'}: {k.doneCount}</p>
              )}
            </HeritageCard>
          )}

          {claimsDone && truthDone === null && <HeritageCard className="p-5 text-center text-base animate-pulse">جارٍ التحقق من اكتمال القراءة…</HeritageCard>}
          {doneUnverified && (
            <HeritageAlert tone="gold" className="text-base">
              {canManage ? 'يظهر الاكتمال في الملخص، لكن القراءات المسجلة لم تكتمل بعد. اضغط «مطابقة التقدّم مع القراءات» في الإدارة.' : 'نتحقق من اكتمال هذه الختمة الآن. حاول بعد قليل.'}
            </HeritageAlert>
          )}

          {closed && !canManage && <HeritageAlert tone="gold" className="text-base">أوقف المشرف المشاركة في هذه الختمة مؤقتاً.</HeritageAlert>}

          {/* ===== التقدّم ===== */}
          <HeritageCard className="p-4 sm:p-6 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">
                قُرئ <span className="text-emerald-800 text-3xl">{read}</span> من {TOTAL_PAGES} صفحة
              </p>
              <span className="font-['Alexandria',sans-serif] font-bold text-amber-600 text-2xl">{pct}%</span>
            </div>
            <div className="h-4 rounded-full bg-slate-100 overflow-hidden flex" role="progressbar" aria-label="تقدّم الختمة" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className="h-full bg-emerald-700" style={{ width: `${pct}%` }} />
              <div className="h-full bg-amber-300" style={{ width: `${Math.min(100 - pct, (reservedPages / TOTAL_PAGES) * 100)}%` }} />
            </div>
            <p className="text-sm text-slate-600">
              {k.readers} مشاركة قراءة · {doneJuz(k.sg)} من 30 جزءاً مكتملة{reservedPages ? ` · ${pagesWord(reservedPages)} محجوزة الآن` : ''}
              {k.round > 1 && !collective ? ` · الختمة رقم ${k.round}` : ''}
            </p>
            {collective && (
              <p className="text-sm text-slate-600">
                متبقٍ {pagesWord(TOTAL_PAGES - read)} · الختمات المكتملة {k.doneCount} · مجموع المشاركات في كل الختمات {k.readers + k.hist.filter((h) => h.round !== k.round).reduce((a, h) => a + h.readers, 0)}
              </p>
            )}
          </HeritageCard>

          {/* ===== قراءتي ===== */}
          {mine.length > 0 && !done && (
            <HeritageCard warm framed className="p-4 sm:p-5 space-y-4">
              {mine.map(([rid, r]) => {
                const segs = segsOfReservation(r);
                const pages = pagesOfSegs(segs);
                const title = describeSegs(segs);
                const left = r.t + RESERVE_MS - now;
                const pos = savedPosition(k.id, rid);
                return (
                  <div key={rid} className="space-y-2.5">
                    <div>
                      <div className="text-sm font-bold text-amber-800">قراءتك</div>
                      <div className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">{title}</div>
                      <div className="text-sm text-slate-700">
                        {pagesWord(pages.length)} · محجوزة لك {timeLeft(left)}
                        {pos > 0 ? ` · وصلت إلى الصفحة ${pages[Math.min(pos, pages.length - 1)]}` : ''}
                      </div>
                    </div>
                    {left < WARN_BEFORE_MS && (
                      <HeritageAlert tone="gold">ينتهي حجزك بعد {timeLeft(left)}. أتمّ القراءة أو سجّل ما قرأته.</HeritageAlert>
                    )}
                    <HeritageButton size="lg" block onClick={() => setReader({ rid, segs, title, t: r.t, round: k.round })}>
                      <BookOpen className="w-5 h-5" />
                      {pos > 0 ? 'تابع القراءة من حيث توقفت' : 'افتح المصحف واقرأ'}
                    </HeritageButton>
                    <HeritageButton variant="gold" size="lg" block disabled={busy} onClick={() => setFinishFor({ rid, segs, title, round: k.round })}>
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
          {canPick && (
            <HeritageCard className="p-4 sm:p-6 space-y-4">
              {firstFreeJuz && mine.length === 0 && (
                <HeritageButton size="lg" block onClick={() => setChoice({ title: `الجزء ${firstFreeJuz}`, segs: segsOfJuz(firstFreeJuz) })}>
                  <BookOpen className="w-5 h-5" />
                  اقرأ الجزء {firstFreeJuz} الآن
                </HeritageButton>
              )}
              <div>
                <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg">{firstFreeJuz && mine.length === 0 ? 'أو اختر جزءاً' : 'اختر جزءاً'}</h2>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700 mt-1">
                  <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-emerald-700 text-white inline-flex items-center justify-center"><Check className="w-3 h-3" /></span>قُرئ</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded border-2 border-[var(--hds-gold-border-strong)] bg-white" />جزئي</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded border bg-slate-100 border-slate-300" />محجوز</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded border bg-[var(--hds-gold-soft)] border-[var(--hds-gold)]" />لك</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded border border-slate-300 bg-white" />متاح</span>
                </div>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                {Array.from({ length: 30 }, (_, x) => {
                  const n = x + 1;
                  const segs = segsOfJuz(n);
                  const c = countSegs(marks, segs);
                  const st = groupState(c);
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setJuzOpen(n)}
                      aria-label={`الجزء ${n}: ${STATE_SHORT[st]}`}
                      className={`relative min-h-[64px] rounded-xl border-2 font-bold flex flex-col items-center justify-center gap-0.5 overflow-hidden cursor-pointer ${TILE_TONE[st]}`}
                    >
                      <span className="text-lg leading-none">{st === 'done' ? <Check className="w-5 h-5" /> : n}</span>
                      <span className="flex items-center gap-0.5 text-[11px] leading-none">
                        {st !== 'free' && st !== 'done' && <StateIcon state={st} className="w-3 h-3" />}
                        {st === 'done' ? `الجزء ${n}` : STATE_SHORT[st]}
                      </span>
                      {st === 'partial' && (
                        <span className="absolute bottom-0 inset-x-0 h-1.5 flex bg-slate-100">
                          <span className="h-full bg-emerald-700" style={{ width: `${(c.read / c.total) * 100}%` }} />
                          <span className="h-full bg-amber-400" style={{ width: `${((c.other + c.mine) / c.total) * 100}%` }} />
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
                        const segs = segsOfHizb(n);
                        const c = countSegs(marks, segs);
                        const st = groupState(c);
                        return (
                          <button
                            key={n}
                            type="button"
                            disabled={c.free === 0}
                            onClick={() => setChoice({ title: `الحزب ${n}`, segs })}
                            aria-label={`الحزب ${n}: ${STATE_SHORT[st]}`}
                            className={`min-h-[48px] rounded-xl border-2 text-base font-bold flex items-center justify-center cursor-pointer disabled:cursor-default ${TILE_TONE[st]}`}
                          >
                            {st === 'done' ? <Check className="w-4 h-4" /> : n}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {tab === 'surah' && (
                    <div className="space-y-2">
                      <HeritageSearch value={surahQ} onChange={(e) => setSurahQ(e.target.value)} placeholder="ابحث عن سورة أو «جزء 5» أو «صفحة 100»" aria-label="البحث عن سورة أو جزء أو صفحة" />
                      {quickHits.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {quickHits.map((h) => (
                            <HeritageButton key={h.label} variant="secondary" onClick={h.go}>
                              {h.label}
                            </HeritageButton>
                          ))}
                        </div>
                      )}
                      <div className="max-h-[340px] overflow-y-auto overscroll-contain divide-y divide-slate-100 rounded-2xl border border-slate-200">
                        {surahList.map((s) => {
                          const segs = segsOfSurah(s.n);
                          const c = countSegs(marks, segs);
                          const st = groupState(c);
                          return (
                            <button
                              key={s.n}
                              type="button"
                              disabled={c.free === 0}
                              onClick={() => setChoice({ title: `سورة ${s.name}`, segs })}
                              className="w-full min-h-[52px] px-4 py-2 flex items-center gap-3 text-right hover:bg-emerald-50 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                            >
                              <span className="flex-1 font-bold text-slate-900 text-base">{s.name}</span>
                              {st !== 'free' && <StatusBadge state={st} className="!text-xs" />}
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
                              const startSeg = marks.indexOf('free');
                              if (startSeg < 0) return setMsg({ text: 'لا توجد صفحات متاحة الآن.', kind: 'err' });
                              const firstPage = pagesOfSegs([startSeg])[0];
                              const ps = Array.from({ length: n }, (_, d) => firstPage + d).filter((p) => p <= TOTAL_PAGES);
                              setChoice({ title: spanLabel(ps[0], ps[ps.length - 1]), segs: ps.flatMap((p) => segsOfPage(p)) });
                            }}
                            className="hds-btn hds-btn--secondary hds-btn--lg"
                          >
                            {n === 1 ? 'صفحة واحدة' : pagesWord(n)}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-end gap-2">
                        <label className="flex-1 text-sm font-bold text-slate-700">
                          من صفحة
                          <HeritageInput inputMode="numeric" value={pFrom} onChange={(e) => setPFrom(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 text-lg text-center" />
                        </label>
                        <label className="flex-1 text-sm font-bold text-slate-700">
                          إلى صفحة
                          <HeritageInput inputMode="numeric" value={pTo} onChange={(e) => setPTo(e.target.value.replace(/\D/g, '').slice(0, 3))} className="mt-1 text-lg text-center" />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const a = Math.max(1, Math.min(TOTAL_PAGES, Number(pFrom) || 0));
                            const b = Math.max(a, Math.min(TOTAL_PAGES, Number(pTo) || a));
                            if (!pFrom) return setMsg({ text: 'اكتب رقم الصفحة الأولى.', kind: 'err' });
                            const ps = Array.from({ length: b - a + 1 }, (_, d) => a + d);
                            setChoice({ title: spanLabel(a, b), segs: ps.flatMap((p) => segsOfPage(p)) });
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

          {/* ===== سجل الختمات السابقة ===== */}
          {k.hist.length > 0 && (
            <HeritageCard className="p-4 sm:p-5 space-y-2">
              <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base flex items-center gap-2">
                <MushafIcon className="w-6 h-6" />
                سجل الختمات السابقة
              </h2>
              <ul className="divide-y divide-slate-100">
                {k.hist
                  .slice()
                  .reverse()
                  .map((h) => (
                    <li key={h.round} className="py-2 flex items-center justify-between gap-2 text-base">
                      <span className="font-bold text-slate-900">الختمة رقم {h.round}</span>
                      <span className="text-sm text-slate-600">{h.at ? `اكتملت ${fmtDate(h.at)}` : 'أُعيد بدؤها قبل الاكتمال'} · {h.readers} مشاركة</span>
                    </li>
                  ))}
              </ul>
            </HeritageCard>
          )}

          {/* ===== إدارة المشرف ===== */}
          {canManage && (
            <HeritageCard className="p-4 sm:p-5 space-y-3">
              <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base">إدارة الختمة (للمشرفين)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {legacy && (
                  <button type="button" disabled={busy} onClick={() => adminAction(() => upgradeKhatmaV1(k.id), 'رُقّيت الختمة إلى النظام الجديد مع حفظ قراءاتها.', 'ترقية الختمة: تُنقل الصفحات المقروءة إلى النظام الجديد دون حذف أي بيانات. متابعة؟')} className="hds-btn hds-btn--gold disabled:opacity-60">
                    <ShieldCheck className="w-4 h-4" />
                    ترقية الختمة
                  </button>
                )}
                {done ? (
                  <button type="button" disabled={busy} onClick={() => adminAction(() => (collective ? startCollectiveKhatma() : startNewRound(k.id)), 'بدأت ختمة جديدة بالرابط نفسه، والسابقة محفوظة في السجل.', 'بدء ختمة جديدة بالرابط نفسه؟ الختمة المكتملة تبقى في السجل.')} className="hds-btn hds-btn--primary disabled:opacity-60">
                    <RotateCcw className="w-4 h-4" />
                    بدء ختمة جديدة
                  </button>
                ) : (
                  !legacy && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => adminAction(() => setKhatmaClosed(k.id, !closed), closed ? 'فُتحت الختمة للمشاركة.' : 'أُوقفت المشاركة مؤقتاً.', closed ? undefined : 'إيقاف المشاركة مؤقتاً؟ لن يستطيع أحد الحجز حتى تفتحها.')}
                      className="hds-btn hds-btn--secondary disabled:opacity-60"
                    >
                      {closed ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      {closed ? 'فتح المشاركة' : 'إيقاف المشاركة مؤقتاً'}
                    </button>
                  )
                )}
                {!legacy && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      adminAction(async () => {
                        const v = await adminVerifyKhatma(k.id);
                        setMsg({ text: v.diff ? `صُحّح ${v.diff} مقطعاً ليطابق القراءات المسجلة فعلاً.` : 'الملخص مطابق للقراءات المسجلة.', kind: 'ok' });
                      }, 'تمت المطابقة.')
                    }
                    className="hds-btn hds-btn--secondary disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    مطابقة التقدّم مع القراءات
                  </button>
                )}
                {!done && !legacy && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => adminAction(() => startNewRound(k.id, true), 'أُعيد بدء الختمة، والقراءات السابقة محفوظة في السجل.', 'إعادة البدء من الأول: تبدأ ختمة جديدة من الصفر وتُحفظ الحالية في السجل غير مكتملة. هل أنت متأكد؟')}
                    className="hds-btn hds-btn--danger disabled:opacity-60"
                  >
                    <RotateCcw className="w-4 h-4" />
                    إعادة البدء من الأول
                  </button>
                )}
              </div>
              {Object.keys(k.rs).length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-700">الحجوزات</h3>
                  {Object.entries(k.rs).map(([rid, r]) => {
                    const left = r.t + RESERVE_MS - now;
                    const segs = segsOfReservation(r);
                    return (
                      <div key={rid} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
                        <span className="flex-1 min-w-0 text-sm text-slate-800">
                          {describeSegs(segs)} · {left > 0 ? `يبقى ${timeLeft(left)}` : 'منتهٍ'}
                        </span>
                        <HeritageButton
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => adminAction(() => adminReleaseReservation(k.id, rid), 'أُلغي الحجز وعادت صفحاته متاحة.', 'إلغاء هذا الحجز وإتاحة صفحاته؟ (القراءات المسجلة لا تتأثر)')}
                        >
                          إلغاء الحجز
                        </HeritageButton>
                      </div>
                    );
                  })}
                </div>
              )}
            </HeritageCard>
          )}

          {canManage && collective && <AdminArchivePanel registry={registry} />}

          <p className="text-center text-xs text-slate-500 leading-relaxed">
            صفحات المصحف: مصحف المدينة المنورة برواية حفص عن عاصم، من مشروع quran.com-images عبر Quran-Images (رخصة MIT).
          </p>
        </>
      )}

      {/* ===== تأكيد الاختيار السريع ===== */}
      {choice && choiceCount && (
        <HeritageModal open size="sm" icon={BookOpen} title={choice.title} onClose={() => !busy && setChoice(null)}>
          <div className="space-y-4">
            <div>
              <p className="text-lg font-bold text-slate-900">{choice.title.startsWith('الصفح') ? pagesWord(choicePages) : `${pagesWord(choicePages)}`}</p>
              {choiceCount.free === 0 ? (
                <HeritageAlert tone="gold" className="mt-2">لا يوجد في هذا الاختيار شيء متاح الآن (قُرئ أو حجزه غيرك). اختر غيره.</HeritageAlert>
              ) : (
                choiceCount.free < choiceCount.total && <HeritageAlert tone="gold" className="mt-2">قُرئ بعضه أو حُجز؛ سيُحجز لك المتاح فقط ({pagesWord(choiceFreePages)}).</HeritageAlert>
              )}
              <p className="text-base text-slate-700 mt-2">تُحجز لك 48 ساعة باسم «فاعل خير». يمكنك القراءة من المصحف هنا أو من مصحفك.</p>
              {choiceFreePages > MAX_RESERVE_PAGES && <HeritageAlert tone="gold" className="mt-2">الحد في الحجز الواحد {MAX_RESERVE_PAGES} صفحة.</HeritageAlert>}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <HeritageButton size="lg" block disabled={busy || choiceCount.free === 0 || choiceFreePages > MAX_RESERVE_PAGES} onClick={() => reserveAndRead(choiceFreeSegs)}>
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

      {juzOpen && <JuzSheet juz={juzOpen} marks={marks} busy={busy} onReserve={(segs) => reserveAndRead(segs)} onClose={() => setJuzOpen(null)} />}

      {finishFor && (
        <FinishSheet
          title={finishFor.title}
          segs={finishFor.segs}
          busy={busy}
          onComplete={(only) => complete(finishFor.rid, only, finishFor.round)}
          onCancelReservation={() => cancel(finishFor.rid)}
          onClose={() => setFinishFor(null)}
        />
      )}

      {shareOpen && cardInfo && (
        <MemorialShareModal
          info={cardInfo}
          cardText={cardText}
          initialText={buildKhatmaShareText({ ...k, name: fullName || k.name, female })}
          fileName={`ختمة-${k.id}.png`}
          title="مشاركة الختمة في واتساب"
          canEdit={canManage}
          onClose={() => setShareOpen(false)}
        />
      )}

      {publicShare && <CollectiveShareModal text={buildCollectiveShareText(k)} onClose={() => setPublicShare(false)} />}

      {reader && (
        <Reader
          khatmaId={k.id}
          rid={reader.rid}
          segs={reader.segs}
          title={reader.title}
          reservedAt={reader.t}
          busy={busy}
          onClose={() => setReader(null)}
          onFinish={reader.rid ? () => setFinishFor({ rid: reader.rid!, segs: reader.segs, title: reader.title, round: reader.round }) : undefined}
        />
      )}
    </>
  );
};

export default KhatmaView;
