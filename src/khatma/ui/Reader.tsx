/**
 * المصحف داخل الصفحة: صور مصحف المدينة المعتمدة، مع
 * حفظ آخر صفحة (يستكمل بعد إغلاق الموقع)، والتكبير بالأزرار وباللمس، والصفحة والسورة والجزء،
 * والمتبقي من الحجز ووقته وتنبيه قرب انتهائه، وتنبيه الآيات المطلوبة في الصفحات الجزئية.
 * فتح الصفحات أو مرور الوقت لا يُعدّ إتماماً: القارئ يؤكد بنفسه بزر «أتممتُ القراءة».
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { HeritageButton, OVERLAY_CLASS } from '../../design-system';
import { juzOfPage, pageImageUrl, surahOfPage } from '../quranData';
import { pagesOfSegs } from '../segments';
import { pageHint, pagesWord, timeLeft } from '../describe';
import { RESERVE_MS, WARN_BEFORE_MS } from '../khatmaService';

const ZOOMS = [1, 1.25, 1.5, 2, 2.5];
const posKey = (khatmaId: string, rid: string | null) => `alf-khatma-pos:${khatmaId}:${rid || 'browse'}`;

export function savedPosition(khatmaId: string, rid: string | null): number {
  try {
    return Math.max(0, Number(localStorage.getItem(posKey(khatmaId, rid)) || 0));
  } catch {
    return 0;
  }
}

export const Reader: React.FC<{
  khatmaId: string;
  rid: string | null;
  segs: number[];
  title: string;
  reservedAt?: number | null;
  onClose: () => void;
  onFinish?: () => void;
  busy?: boolean;
}> = ({ khatmaId, rid, segs, title, reservedAt, onClose, onFinish, busy }) => {
  const pages = useMemo(() => pagesOfSegs(segs), [segs]);
  const [i, setI] = useState(() => Math.min(pages.length - 1, savedPosition(khatmaId, rid)));
  const [resumed] = useState(() => savedPosition(khatmaId, rid) > 0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [now, setNow] = useState(Date.now());
  const touch = useRef<{ x: number; y: number } | null>(null);
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const page = pages[i];
  const last = i === pages.length - 1;
  const left = reservedAt ? reservedAt + RESERVE_MS - now : null;
  const hint = pageHint(page, segs);

  const go = useCallback((d: number) => setI((x) => Math.min(pages.length - 1, Math.max(0, x + d))), [pages.length]);

  useEffect(() => {
    try {
      localStorage.setItem(posKey(khatmaId, rid), String(i));
    } catch {
      /* تجاهل */
    }
  }, [i, khatmaId, rid]);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    for (const n of [pages[i + 1], pages[i - 1]]) if (n) new Image().src = pageImageUrl(n);
  }, [i, pages, retry]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(1);
      if (e.key === 'ArrowRight') go(-1);
      if (e.key === '+' || e.key === '=') setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)] ?? z);
      if (e.key === '-') setZoom((z) => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)] ?? z);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [go, onClose]);

  const zoomStep = (d: number) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))]);
  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  return (
    <div className={`${OVERLAY_CLASS} fixed inset-0 z-[95] flex flex-col bg-slate-100 khatma-reader`} dir="rtl" role="dialog" aria-modal="true" aria-label={`المصحف: ${title}`}>
      <div className="flex items-center gap-1.5 px-2 py-2 bg-emerald-900 text-white shadow-md">
        <button type="button" onClick={onClose} className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer" aria-label="إغلاق المصحف (يُحفظ مكانك)">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-sm sm:text-base font-bold font-['Alexandria',sans-serif] truncate">
            صفحة {page} · سورة {surahOfPage(page)} · الجزء {juzOfPage(page)}
          </div>
          <div className="text-xs text-emerald-100/90 leading-snug">
            {i + 1} من {pages.length}
            {pages.length - i - 1 > 0 ? ` · متبقٍ ${pagesWord(pages.length - i - 1)}` : ' · آخر صفحة'}
            {left !== null && left > 0 ? ` · الحجز ${timeLeft(left)}` : ''}
          </div>
        </div>
        <button type="button" onClick={() => zoomStep(-1)} disabled={zoom === 1} className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center hover:bg-white/10 disabled:opacity-40 cursor-pointer" aria-label="تصغير الصفحة">
          <ZoomOut className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => zoomStep(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]} className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center hover:bg-white/10 disabled:opacity-40 cursor-pointer" aria-label="تكبير الصفحة">
          <ZoomIn className="w-5 h-5" />
        </button>
      </div>
      <div className="h-1.5 bg-emerald-950/20" role="progressbar" aria-label="تقدّم القراءة" aria-valuemin={1} aria-valuemax={pages.length} aria-valuenow={i + 1}>
        <div className="h-full bg-amber-400 transition-all" style={{ width: `${((i + 1) / pages.length) * 100}%` }} />
      </div>
      {left !== null && left > 0 && left < WARN_BEFORE_MS && (
        <div className="flex items-center gap-2 px-3 py-2 bg-[var(--hds-gold-soft)] text-[var(--hds-gold-soft-text)] text-sm font-bold" role="alert">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          ينتهي حجزك بعد {timeLeft(left)}. أتمّ القراءة أو سجّل ما قرأته حتى لا تعود الصفحات متاحة لغيرك.
        </div>
      )}
      {resumed && i > 0 && (
        <div className="px-3 py-1.5 bg-emerald-50 text-emerald-900 text-sm font-bold text-center">تابعتَ من حيث توقفت</div>
      )}
      {hint && <div className="px-3 py-2 bg-white border-b border-slate-200 text-sm sm:text-base font-bold text-emerald-900 text-center">{hint}</div>}

      <div
        className="flex-1 overflow-auto overscroll-contain"
        style={{ touchAction: zoom > 1 ? 'pan-x pan-y' : 'pan-y' }}
        onTouchStart={(e) => {
          if (e.touches.length === 2) pinch.current = { d: dist(e.touches), z: zoom };
          else touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinch.current) {
            const z = Math.min(2.5, Math.max(1, (pinch.current.z * dist(e.touches)) / pinch.current.d));
            setZoom(Math.round(z * 4) / 4);
          }
        }}
        onTouchEnd={(e) => {
          if (pinch.current) {
            if (e.touches.length < 2) pinch.current = null;
            touch.current = null;
            return;
          }
          const t = touch.current;
          touch.current = null;
          if (!t || e.touches.length || zoom > 1) return;
          const dx = e.changedTouches[0].clientX - t.x;
          const dy = e.changedTouches[0].clientY - t.y;
          // كالمصحف الورقي: السحب نحو اليمين يقلب إلى الصفحة التالية
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? 1 : -1);
        }}
      >
        <div className="mx-auto p-2 sm:p-4" style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 620 : 620 * zoom }}>
          <div className="relative w-full rounded-xl overflow-hidden shadow-lg ring-1 ring-amber-900/20" style={{ aspectRatio: '3 / 4', background: 'var(--hds-surface-warm)' }}>
            {!loaded && !failed && <div className="absolute inset-0 flex items-center justify-center text-base text-slate-500">جارٍ تحميل الصفحة…</div>}
            {failed && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-base text-slate-700" role="alert">
                تعذّر تحميل الصفحة. تأكد من الاتصال بالإنترنت.
                <HeritageButton onClick={() => setRetry((r) => r + 1)}>إعادة المحاولة</HeritageButton>
              </div>
            )}
            {!failed && (
              <img
                key={`${page}-${retry}`}
                src={retry ? `${pageImageUrl(page)}?r=${retry}` : pageImageUrl(page)}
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
        {last ? (
          onFinish ? (
            <HeritageButton variant="gold" size="lg" onClick={onFinish} disabled={busy} className="flex-1">
              <Check className="w-5 h-5" />
              أتممتُ القراءة
            </HeritageButton>
          ) : (
            <HeritageButton size="lg" onClick={onClose} className="flex-1">
              إغلاق المصحف
            </HeritageButton>
          )
        ) : (
          <HeritageButton size="lg" onClick={() => go(1)} className="flex-1">
            التالية
            <ChevronLeft className="w-4 h-4" />
          </HeritageButton>
        )}
      </div>
    </div>
  );
};

export default Reader;
