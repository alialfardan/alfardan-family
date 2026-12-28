import React, { useEffect, useRef } from 'react';

/** رقم تدور خاناته حتى تستقر على قيمته عند ظهوره. قارئ الشاشة يقرأ الرقم كاملاً، ومن أوقف الحركة يراه ثابتاً. */
export const RollNumber: React.FC<{ value: number }> = ({ value }) => {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      el.querySelectorAll<HTMLElement>('[data-strip]').forEach((s, i) => s.animate(
        [{ transform: 'translateY(0)' }, { transform: getComputedStyle(s).transform }],
        { duration: 1000 + i * 160, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [value]);
  return (
    <span dir="ltr" className="inline-flex tabular-nums">
      <span className="sr-only">{value}</span>
      <span ref={ref} aria-hidden="true" className="inline-flex">
        {[...String(value)].map((c, i) => (
          <span key={i} className="block h-[1.3em] leading-[1.3em] overflow-hidden">
            <span data-strip className="block" style={{ transform: `translateY(${-(10 + Number(c)) * 1.3}em)` }}>
              {Array.from({ length: 20 }, (_, n) => <span key={n} className="block">{n % 10}</span>)}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
};
