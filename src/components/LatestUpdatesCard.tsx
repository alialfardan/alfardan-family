/**
 * «آخر التحديثات» في الصفحة الرئيسية: دورة تلقائية بين ثلاثة أقسام:
 *  1) الأخبار (كما هي، بإدارة المشرفين)  2) آخر 4 صور ومرئيات متاحة
 *  3) الراحلون: أقرب 3 ذكريات سنوية (وإن لم توجد: أحدث الراحلين)
 * كل صورة/ذكرى 6 ثوانٍ. يتوقف عند اللمس أو المرور بالفأرة، ويتوقف حين لا تكون الصفحة ظاهرة.
 * بلا أي قراءة إضافية من Firebase: البيانات محمّلة أصلاً في الصفحة.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Images, CirclePlay, Newspaper, Flower2, ChevronLeft } from 'lucide-react';
import type { ArchivalPhoto, FamilyVideo, FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { FamilyNewsCard } from './FamilyNewsCard';
import { MemberAvatar } from './MemberAvatar';
import { isMemoryPhoto, canShowVideo, videoThumbnail } from '../utils/memories';
import { todayYMD, buildHijriLookahead, nextHijriAnniversary, daysUntilLabel, anniversaryOrdinal, formatHijriAr } from '../utils/hijri';
import { formatLineageString } from '../data/treeManager';
import MemorialShareModal from './MemorialShareModal';
import { buildMemorialInfo } from '../utils/memorialInfo';
import type { MemorialInfo } from '../utils/memorialShare';

type Seg = 'news' | 'photos' | 'departed';

interface Props {
  registry: FamilyTreeProcessed;
  videos: FamilyVideo[];
  isFamilyMember: boolean;
  archivalPhotos: ArchivalPhoto[];
  isAuthorized: boolean;
  isPrivacyRestricted: boolean;
  onRequestUnlock: () => void;
  onOpenMemories?: () => void;
  onOpenGraves?: (personKey: string) => void;
  /** المشاركة لأفراد العائلة والمشرفين فقط (لا للزائر) */
  canShare?: boolean;
}

const ITEM_MS = 6000;
const NEWS_ITEM_MS = 9000;
const RESUME_AFTER_TOUCH_MS = 10000;

interface Departed {
  person: ProcessedPerson;
  label: string;
  sub: string;
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!m) return;
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, []);
  return r;
}

export default function LatestUpdatesCard({ videos, isFamilyMember, registry, archivalPhotos, isAuthorized, isPrivacyRestricted, onRequestUnlock, onOpenMemories, onOpenGraves, canShare = false }: Props) {
  const reduced = useReducedMotion();

  const memories = useMemo(() => [
    ...archivalPhotos.filter(isMemoryPhoto).map(p => ({ id: 'p-' + p.id, title: p.title, url: p.url, video: false, time: p.createdAt || 0 })),
    ...videos.filter(v => canShowVideo(v, isFamilyMember || isAuthorized))
      .map(v => ({ id: 'v-' + v.id, title: v.title, url: videoThumbnail(v), video: true, time: v.createdAt || 0 }))
  ].sort((a,b) => b.time - a.time).slice(0, 4), [archivalPhotos, videos, isFamilyMember, isAuthorized]);

  // ===== الراحلون: أقرب 3 ذكريات هجرية خلال 60 يوماً، وإلا أحدث الراحلين =====
  const departed = useMemo<Departed[]>(() => {
    const today = todayYMD();
    const look = buildHijriLookahead(today, 60);
    const people = [...registry.people.values()].filter(
      (p) => p.isDeceased && !p.deleted && !(isPrivacyRestricted && p.gender === 'f')
    );
    const upcoming: Array<Departed & { d: number }> = [];
    for (const p of people) {
      if (!p.deathDate) continue;
      const a = nextHijriAnniversary(p.deathDate, look);
      if (a) upcoming.push({ person: p, d: a.daysUntil, label: `${anniversaryOrdinal(a.years)} — ${daysUntilLabel(a.daysUntil)}`, sub: formatHijriAr(p.deathDate) || '' });
    }
    if (upcoming.length) return upcoming.sort((a, b) => a.d - b.d).slice(0, 3);
    return people
      .filter((p) => p.deathDate)
      .sort((a, b) => String(b.deathDate).localeCompare(String(a.deathDate)))
      .slice(0, 3)
      .map((p) => ({ person: p, label: 'رحمه الله', sub: formatHijriAr(p.deathDate!) || '' }));
  }, [registry, isPrivacyRestricted]);

  const [newsCount, setNewsCount] = useState<number | null>(null);
  const onNewsCount = useCallback((n: number, loaded: boolean) => {
    if (loaded) setNewsCount(n);
  }, []);

  // الأقسام المتاحة بالترتيب: الأخبار ← الصور ← الراحلون
  const segs = useMemo<Seg[]>(() => {
    const out: Seg[] = [];
    if (newsCount !== 0 || isAuthorized) out.push('news');
    if (memories.length) out.push('photos');
    if (departed.length) out.push('departed');
    return out.length ? out : ['news'];
  }, [newsCount, isAuthorized, memories.length, departed.length]);

  const [seg, setSeg] = useState<Seg>('news');
  const [idx, setIdx] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [hover, setHover] = useState(false);
  const [visible, setVisible] = useState(true);
  const [tick, setTick] = useState(0);
  const touchX = useRef<number | null>(null);
  const [shareInfo, setShareInfo] = useState<MemorialInfo | null>(null);

  useEffect(() => {
    if (!segs.includes(seg)) {
      setSeg(segs[0]);
      setIdx(0);
    }
  }, [segs, seg]);

  useEffect(() => {
    const on = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const paused = hover || !visible || Date.now() < pausedUntil || reduced || !!shareInfo;
  const pauseByTouch = useCallback(() => setPausedUntil(Date.now() + RESUME_AFTER_TOUCH_MS), []);
  useEffect(() => {
    if (!pausedUntil) return;
    const w = pausedUntil - Date.now();
    if (w <= 0) return;
    const t = setTimeout(() => setTick((x) => x + 1), w + 20);
    return () => clearTimeout(t);
  }, [pausedUntil]);

  const nextSeg = useCallback(() => {
    setSeg((cur) => {
      const i = segs.indexOf(cur);
      return segs[(i + 1) % segs.length];
    });
    setIdx(0);
  }, [segs]);

  const len = seg === 'photos' ? memories.length : seg === 'departed' ? departed.length : 0;

  // الصور والراحلون: كل عنصر 4 ثوانٍ ثم القسم التالي
  useEffect(() => {
    if (seg === 'news' || paused || !len) return;
    const t = setTimeout(() => {
      if (idx + 1 < len) setIdx(idx + 1);
      else nextSeg();
    }, ITEM_MS);
    return () => clearTimeout(t);
  }, [seg, idx, len, paused, nextSeg, tick]);

  // الأخبار فارغة: ننتقل بعد لحظات
  useEffect(() => {
    if (seg !== 'news' || newsCount !== 0 || paused || segs.length < 2) return;
    const t = setTimeout(nextSeg, ITEM_MS);
    return () => clearTimeout(t);
  }, [seg, newsCount, paused, segs.length, nextSeg]);

  const goSeg = (s: Seg) => {
    pauseByTouch();
    setSeg(s);
    setIdx(0);
  };

  const step = (delta: number) => {
    if (!len) return;
    pauseByTouch();
    setIdx((i) => (((i + delta) % len) + len) % len);
  };

  const META: Record<Seg, { label: string; icon: React.ReactNode }> = {
    news: { label: 'الأخبار', icon: <Newspaper className="w-4 h-4" /> },
    photos: { label: 'الذكريات', icon: <Images className="w-4 h-4" /> },
    departed: { label: 'الراحلون', icon: <Flower2 className="w-4 h-4" /> }
  };

  const photo = seg === 'photos' ? memories[idx] : null;
  const dep = seg === 'departed' ? departed[idx] : null;

  return (
    <section
      dir="rtl"
      aria-label="آخر التحديثات"
      aria-roledescription="carousel"
      className="hv3-updates max-w-2xl mx-auto w-full bg-white/95 border-2 border-amber-200 rounded-3xl shadow-sm overflow-hidden text-right"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onTouchStart={(e) => {
        pauseByTouch();
        touchX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const s = touchX.current;
        touchX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (s == null || end == null || seg === 'news') return;
        const dx = end - s;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <div className="relative h-1.5 bg-amber-300">
        {seg !== 'news' && len > 0 && !paused && (
          <div key={`${seg}-${idx}-${tick}`} className="absolute inset-y-0 right-0 bg-emerald-900/40" style={{ animation: `luProgress ${ITEM_MS}ms linear forwards` }} />
        )}
      </div>

      <div className="px-4 pt-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <Newspaper className="w-5 h-5 text-emerald-800 flex-shrink-0" />
          <h2 className="flex-1 min-w-0 text-base sm:text-lg font-extrabold text-emerald-900 font-['Alexandria']">آخر التحديثات</h2>
        </div>
        {segs.length > 1 && (
          <div role="tablist" aria-label="أقسام آخر التحديثات" className="hv3-tabs grid gap-1.5" style={{ gridTemplateColumns: `repeat(${segs.length}, minmax(0, 1fr))` }}>
            {segs.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={seg === s}
                onClick={() => goSeg(s)}
                className={`min-h-[44px] rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                  seg === s ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm' : 'bg-white text-emerald-900 border-emerald-100 hover:bg-emerald-50'
                }`}
              >
                {META[s].icon}
                {META[s].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {seg === 'news' && (
        <FamilyNewsCard
          embedded
          rotateMs={NEWS_ITEM_MS}
          onCycleDone={segs.length > 1 ? nextSeg : undefined}
          onCount={onNewsCount}
          isAuthorized={isAuthorized}
          isPrivacyRestricted={isPrivacyRestricted}
          onRequestUnlock={onRequestUnlock}
        />
      )}

      {photo && (
        <div className="p-4 pt-3">
          <button
            type="button"
            onClick={() => onOpenMemories?.()}
            className="group relative block w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-slate-900 cursor-pointer"
            aria-label={`${photo.title} — افتح قسم الذكريات`}
          >
            {/* خلفية ضبابية من الصورة نفسها تملأ المربع، والصورة كاملة فوقها بلا قص */}
            <img key={`bg-${photo.id}`} src={photo.url} alt="" aria-hidden draggable={false} className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-50" />
            <img
              key={photo.id}
              src={photo.url}
              alt={photo.title}
              loading="lazy"
              draggable={false}
              className="absolute inset-0 w-full h-full object-contain"
              style={reduced ? undefined : { animation: 'luFade .6s ease-out' }}
            />
            {photo.video && <CirclePlay aria-hidden className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/50 text-amber-300" />}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3 pt-10 text-right">
              <span className="block text-white text-sm font-bold font-['Alexandria'] truncate">{photo.title}</span>
              <span className="text-amber-200 text-[11px] font-bold flex items-center gap-1">
                ذكريات العائلة <ChevronLeft className="w-3.5 h-3.5" />
              </span>
            </span>
          </button>
          <Dots n={memories.length} i={idx} onPick={(i) => { pauseByTouch(); setIdx(i); }} label="الذكرى" />
        </div>
      )}

      {dep && (
        <div className="p-4 pt-3">
          <button
            type="button"
            onClick={() => onOpenGraves?.(dep.person.key)}
            className="w-full rounded-2xl border border-slate-200 bg-gradient-to-l from-slate-50 to-white p-3 flex items-center gap-3 text-right cursor-pointer hover:border-emerald-400"
            style={reduced ? undefined : { animation: 'luFade .6s ease-out' }}
            key={dep.person.key}
          >
            <span className="w-16 h-16 rounded-2xl overflow-hidden ring-2 ring-amber-300/70 flex-shrink-0 bg-slate-100">
              {typeof dep.person.graveImageUrl === 'string' && /^https?:\/\//.test(dep.person.graveImageUrl) ? (
                <img src={dep.person.graveImageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
              ) : (
                <MemberAvatar src={dep.person.photo} personKey={dep.person.key} name={dep.person.name} gender={dep.person.gender} imgClassName="w-full h-full object-cover" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-slate-900 font-['Alexandria'] leading-snug line-clamp-2">
                {formatLineageString(dep.person.key, registry.people) || dep.person.name}
              </span>
              <span className="block text-xs text-amber-800 font-bold mt-0.5">🕯️ {dep.label}</span>
              {dep.sub && <span className="block text-[11px] text-slate-500 mt-0.5">{dep.sub}</span>}
            </span>
            <ChevronLeft className="w-5 h-5 text-slate-400 flex-shrink-0" />
          </button>
          {canShare && (
          <button
            type="button"
            onClick={() => {
              pauseByTouch();
              setShareInfo(buildMemorialInfo(dep.person, registry));
            }}
            className="mt-2 w-full min-h-[44px] rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            🕯️ مشاركة الذكرى في واتساب
          </button>
          )}
          <Dots n={departed.length} i={idx} onPick={(i) => { pauseByTouch(); setIdx(i); }} label="الذكرى" />
        </div>
      )}

      {shareInfo && <MemorialShareModal info={shareInfo} canEdit={!!isAuthorized} onClose={() => setShareInfo(null)} />}
      <style>{`@keyframes luProgress{from{width:0}to{width:100%}}@keyframes luFade{from{opacity:0;transform:translateX(8%)}to{opacity:1;transform:none}}`}</style>
    </section>
  );
}

function Dots({ n, i, onPick, label }: { n: number; i: number; onPick: (i: number) => void; label: string }) {
  if (n < 2) return null;
  return (
    <div className="flex items-center justify-center mt-1.5">
      {Array.from({ length: n }, (_, k) => (
        <button key={k} type="button" onClick={() => onPick(k)} className="w-7 h-11 flex items-center justify-center cursor-pointer" aria-label={`${label} ${k + 1} من ${n}`} aria-current={k === i}>
          <span className={`block rounded-full transition-all ${k === i ? 'w-5 h-2.5 bg-emerald-700' : 'w-2.5 h-2.5 bg-slate-300'}`} />
        </button>
      ))}
    </div>
  );
}
