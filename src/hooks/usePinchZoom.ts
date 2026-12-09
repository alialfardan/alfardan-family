/**
 * تكبير الصورة بإصبعين (Pinch) وسحبها بعد التكبير، والنقر المزدوج للتكبير/الإرجاع،
 * والسحب يميناً/يساراً للتنقل بين الصور حين لا تكون مكبّرة.
 * يعمل باللمس والفأرة (Pointer Events). يُعاد ضبطه عند تغيّر resetKey.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface Options {
  resetKey?: unknown;
  maxScale?: number;
  onSwipeNext?: () => void;
  onSwipePrev?: () => void;
}

export function usePinchZoom({ resetKey, maxScale = 5, onSwipeNext, onSwipePrev }: Options = {}) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ dist: number; scale: number; mid: { x: number; y: number }; pan: { x: number; y: number } } | null>(null);
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number }; t: number } | null>(null);
  const lastTap = useRef(0);
  const scaleRef = useRef(1);
  scaleRef.current = scale;

  const reset = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    pointers.current.clear();
    start.current = null;
    drag.current = null;
  }, []);

  useEffect(() => {
    reset();
  }, [resetKey, reset]);

  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGesturing(true);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      start.current = { dist: dist(a, b) || 1, scale: scaleRef.current, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pan };
      drag.current = null;
    } else if (pointers.current.size === 1) {
      drag.current = { x: e.clientX, y: e.clientY, pan, t: Date.now() };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2 && start.current) {
      const [a, b] = [...pointers.current.values()];
      const next = Math.min(maxScale, Math.max(1, (start.current.scale * dist(a, b)) / start.current.dist));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setScale(next);
      setPan(next === 1 ? { x: 0, y: 0 } : { x: start.current.pan.x + (mid.x - start.current.mid.x), y: start.current.pan.y + (mid.y - start.current.mid.y) });
    } else if (drag.current && scaleRef.current > 1) {
      setPan({ x: drag.current.pan.x + (e.clientX - drag.current.x), y: drag.current.pan.y + (e.clientY - drag.current.y) });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    const wasSingle = pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) start.current = null;
    if (pointers.current.size === 0) setGesturing(false);
    if (!wasSingle || !d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const quick = Date.now() - d.t < 300;
    // نقر مزدوج: تكبير أو إرجاع
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && quick) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        if (scaleRef.current > 1) reset();
        else setScale(2.5);
        lastTap.current = 0;
      } else lastTap.current = now;
      return;
    }
    // سحب أفقي بلا تكبير: الصورة التالية/السابقة. الواجهة من اليمين لليسار:
    // التالية تأتي من اليسار، فالسحب نحو اليمين = التالية
    if (scaleRef.current === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) onSwipeNext?.();
      else onSwipePrev?.();
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && Math.abs(e.deltaY) < 40) return;
    const next = Math.min(maxScale, Math.max(1, scaleRef.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    setScale(next);
    if (next === 1) setPan({ x: 0, y: 0 });
  };

  return {
    scale,
    zoomed: scale > 1,
    reset,
    bind: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onWheel },
    style: {
      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
      transformOrigin: 'center center',
      transition: gesturing ? 'none' : 'transform 0.18s ease-out',
      touchAction: 'none'
    } as React.CSSProperties
  };
}
