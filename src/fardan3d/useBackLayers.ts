import { useEffect, useRef } from 'react';

/**
 * زر الرجوع في الهاتف يغلق ما فوق القسم أولاً (نافذة الرحلات، ثم ملء الشاشة)، ثم يخرج من القسم.
 * كل طبقة مفتوحة مدخل في سجل المتصفح يحمل لقطة التنقل نفسها، فلا يرى App.tsx أي انتقال.
 */
const depthOf = (state: unknown) => Number((state as { fd3d?: number } | null)?.fd3d) || 0;

let mounted = 0;

export function useBackLayers(depth: number, closeTop: () => void) {
  const now = useRef(depth);
  const close = useRef(closeTop);
  now.current = depth;
  close.current = closeTop;
  useEffect(() => {
    const top = depthOf(window.history.state);
    try {
      for (let d = top + 1; d <= depth; d++) window.history.pushState({ ...window.history.state, fd3d: d }, '');
      if (depth < top) window.history.go(depth - top);
    } catch {
      /* المتصفح يرفض أحياناً كثرة النداءات: يبقى زر الإغلاق */
    }
  }, [depth]);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const top = depthOf(e.state);
      if (top < now.current) close.current();
      else if (top > now.current) window.history.go(now.current - top); // «التقدم» لا يعيد فتح نافذة
    };
    mounted++;
    window.addEventListener('popstate', onPop);
    return () => {
      mounted--;
      window.removeEventListener('popstate', onPop);
      // خروج والطبقة مفتوحة (مثل قفل وضع العائلة): لا نترك مدخلاً زائداً
      // (إن فُتح القسم من جديد فوراً فهو من ينظّفه)
      setTimeout(() => {
        const top = depthOf(window.history.state);
        if (top && !mounted) window.history.go(-top);
      });
    };
  }, []);
}

/** تنفيذ انتقال خارج القسم بعد إزالة طبقاته من السجل. */
export function afterLayers(then: () => void) {
  const top = depthOf(window.history.state);
  if (!top) return then();
  window.addEventListener('popstate', () => setTimeout(then), { once: true });
  window.history.go(-top);
}
