import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, Play, X, ExternalLink, Lock } from 'lucide-react';
import { FamilyVideo } from '../types/family';
import { subscribeToFamilyVideos } from '../firebase/videosService';

/**
 * قسم «يظهر في هذه المقاطع» داخل بطاقة الشخص في الشجرة.
 * يعرض المقاطع المرتبطة بهذا الشخص من صفحة مرئيات العائلة.
 * لا يظهر القسم إطلاقاً إذا لم يكن للشخص أي مقطع.
 */

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

function isFamilyUnlocked(): boolean {
  try {
    return localStorage.getItem('alfardan_family_unlocked') === 'true';
  } catch {
    return false;
  }
}

export const PersonVideosSection: React.FC<{ personKey: string; isAuthorized?: boolean }> = ({
  personKey,
  isAuthorized = false
}) => {
  const [videos, setVideos] = useState<FamilyVideo[]>([]);
  const [active, setActive] = useState<FamilyVideo | null>(null);

  useEffect(() => subscribeToFamilyVideos(setVideos), []);

  const canSeeFamily = isAuthorized || isFamilyUnlocked();

  const linked = useMemo(
    () =>
      videos.filter(
        (v) =>
          Array.isArray(v.people) &&
          v.people.includes(personKey) &&
          YOUTUBE_ID_REGEX.test(v.youtubeId) &&
          (v.visibility !== 'family' || canSeeFamily)
      ),
    [videos, personKey, canSeeFamily]
  );

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (linked.length === 0) return null;

  return (
    <div className="border border-amber-200 rounded-2xl p-4 bg-amber-50/40 shadow-2xs space-y-2.5">
      <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
        <Clapperboard className="w-3.5 h-3.5 text-amber-600" />
        <span>يظهر في هذه المقاطع ({linked.length})</span>
      </span>

      <div className="grid grid-cols-1 gap-2.5">
        {linked.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setActive(v)}
            className="w-full flex items-center gap-3 p-2 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-xl text-right transition-colors cursor-pointer min-h-[56px]"
          >
            <span className="relative w-24 aspect-video rounded-lg overflow-hidden bg-slate-900 flex-shrink-0">
              <img
                src={`https://i.ytimg.com/vi/${v.youtubeId}/mqdefault.jpg`}
                alt=""
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="w-7 h-7 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs sm:text-sm font-bold text-slate-900 leading-snug line-clamp-2">{v.title}</span>
              <span className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-500">
                {v.category && <span>{v.category}</span>}
                {typeof v.year === 'number' && <span>· {v.year}</span>}
                {v.visibility === 'family' && (
                  <span className="inline-flex items-center gap-0.5 text-rose-700">
                    <Lock className="w-3 h-3" /> للعائلة
                  </span>
                )}
              </span>
            </span>
          </button>
        ))}
      </div>

      {active &&
        createPortal(
          <div
            onClick={() => setActive(null)}
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label={active.title}
            className="hds-overlay fixed inset-0 z-[96] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl bg-slate-900 border border-emerald-800/60 rounded-3xl overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900">
                <h3 className="text-sm sm:text-base font-bold font-['Alexandria'] text-white truncate min-w-0">
                  {active.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center flex-shrink-0"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="aspect-video w-full bg-black">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${active.youtubeId}?autoplay=1&rel=0&playsinline=1&modestbranding=1`}
                  title={active.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
              <div className="p-4 bg-white text-right space-y-3">
                {active.description && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">
                    {active.description}
                  </p>
                )}
                <a
                  href={`https://www.youtube.com/watch?v=${active.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4 text-amber-300" />
                  <span>فتح في يوتيوب</span>
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default PersonVideosSection;

