import React, { useEffect, useRef, useState } from 'react';
import { HeritageButton as Button, OVERLAY_CLASS } from '../design-system';
import { Maximize2, X, ZoomIn, ZoomOut } from '../icons';
import { compose, drawOps, path } from './art';
import { H, W, type Layout } from './layout';
import type { Look } from './scene';

type Props = {
  layout: Layout;
  look: Look;
  /** رقم الاسم المُبرز نسبه */
  focus: number | null;
  onFocus: (i: number | null) => void;
  /** ترتيب جديد قيد الإعداد: تبقى اللوحة السابقة خافتة */
  busy?: boolean;
  /** يُمرَّر داخل ملء الشاشة للإغلاق */
  onClose?: () => void;
  onFull?: () => void;
};

export function Viewer({ layout, look, focus, onFocus, busy, onClose, onFull }: Props) {
  const [zoom, setZoom] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const [error, setError] = useState(false);
  const sharp = zoom > 1.4 ? 2 : 1;
  useEffect(() => {
    // الرسم في لوحة خفية ثم نقله، فلا تومض المعاينة
    let alive = true;
    const c = document.createElement('canvas');
    drawOps(c, compose(layout, look), look, sharp)
      .then(() => {
        const t = base.current;
        if (!alive || !t) return;
        t.width = c.width;
        t.height = c.height;
        t.getContext('2d')!.drawImage(c, 0, 0);
        c.width = c.height = 1;
        setError(false);
      })
      .catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [layout, look, sharp]);
  useEffect(() => {
    const c = top.current;
    if (c && focus !== null && focus < layout.spots.length) drawOps(c, path(layout, look, focus), look, sharp).catch(() => {});
  }, [layout, look, focus, sharp]);

  const to = (z: number) => {
    const el = box.current;
    const next = Math.max(1, Math.min(5, z));
    if (!el) return setZoom(next);
    const cx = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    const cy = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    setZoom(next);
    requestAnimationFrame(() => {
      el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2;
    });
  };
  const span = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  function pick(e: React.MouseEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) * W) / r.width, y = ((e.clientY - r.top) * H) / r.height;
    const i = layout.spots.findIndex((p) => {
      const c = Math.cos(p.angle), s = Math.sin(p.angle), u = (x - p.x) * c + (y - p.y) * s, v = (y - p.y) * c - (x - p.x) * s;
      return (u / p.rx) ** 2 + (v / p.ry) ** 2 <= 1.1;
    });
    onFocus(i < 0 || i === focus ? null : i);
  }
  const full = !!onClose;
  const width = `calc(${zoom} * min(100%, (100dvh - ${full ? 8 : 12}rem) * 0.707))`;
  return (
    <div className={full ? 'flex flex-col h-full gap-2' : 'space-y-2'}>
      <div
        ref={box}
        dir="ltr"
        // داخل الصفحة لا يحبس الإطار الإصبع: يمرّر الصفحة، وعند التكبير يمرّر اللوحة ثم الصفحة عند حافتها
        className={`rounded-xl ${full ? 'flex-1 min-h-0 overflow-auto overscroll-contain' : zoom > 1 ? 'overflow-auto' : 'overflow-hidden'}`}
        style={{ touchAction: 'pan-x pan-y', maxHeight: full ? undefined : 'calc(100dvh - 12rem)' }}
        onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { d: span(e.touches), z: zoom }; }}
        onTouchMove={(e) => { if (e.touches.length === 2 && pinch.current) to((pinch.current.z * span(e.touches)) / pinch.current.d); }}
        onTouchEnd={() => { pinch.current = null; }}
      >
        <div className="relative mx-auto" style={{ width, aspectRatio: `${W} / ${H}` }}>
          <canvas
            ref={base}
            role="img"
            aria-label={`معاينة ${look.title}، ${layout.spots.length} اسماً`}
            aria-busy={busy}
            className="absolute inset-0 w-full h-full cursor-pointer motion-safe:transition-opacity duration-300"
            style={{ opacity: focus !== null ? 0.22 : busy ? 0.45 : 1 }}
            onClick={pick}
          />
          {focus !== null && <canvas ref={top} className="absolute inset-0 w-full h-full pointer-events-none" />}
        </div>
      </div>
      {error && <p role="status" className="text-sm">تعذّر رسم اللوحة على هذا الجهاز. أغلق بعض الصفحات ثم أعد المحاولة.</p>}
      <div className="flex gap-2 flex-wrap justify-center">
        <Button size="sm" variant="secondary" disabled={zoom >= 5} onClick={() => to(zoom * 1.5)}><ZoomIn className="w-4 h-4" />تكبير</Button>
        <Button size="sm" variant="secondary" disabled={zoom <= 1} onClick={() => to(zoom / 1.5)}><ZoomOut className="w-4 h-4" />تصغير</Button>
        {onFull && <Button size="sm" variant="secondary" onClick={onFull}><Maximize2 className="w-4 h-4" />ملء الشاشة</Button>}
        {onClose && <Button size="sm" onClick={onClose}><X className="w-4 h-4" />إغلاق</Button>}
      </div>
    </div>
  );
}

export function FullScreen(props: Props & { onClose: () => void }) {
  const { onClose } = props;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="اللوحة بملء الشاشة" dir="rtl" className={`${OVERLAY_CLASS} fixed inset-0 z-[100] p-2`} style={{ background: 'var(--hds-ivory, var(--hds-surface))', paddingTop: 'max(.5rem, env(safe-area-inset-top))', paddingBottom: 'max(.5rem, env(safe-area-inset-bottom))' }}>
      <Viewer {...props} />
    </div>
  );
}
