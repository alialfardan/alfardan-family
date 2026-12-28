// @ts-nocheck
// أسلوب Agent Relay (React Bits) لخط النسب في الشجرة التفاعلية: نبضة تسير من الجد الأعلى إلى الشخص المختار. معاينة فقط.
import React, { useEffect, useRef } from 'react';
const START = 300, STEP = 170, RUN = 560, REST = 700;
// النبضة تتكرر ما دام الشخص مختاراً: كل العناصر بدورة واحدة الطول فتبقى متتابعة، ثم استراحة قصيرة قبل الدورة التالية
const cycle = (el, frames, ms, delay, total) => {
  const period = Math.max(ms, total * STEP + RUN + REST), f = ms / period;
  const last = frames[frames.length - 1];
  return el.animate([...frames.map((k, i) => ({ ...k, offset: (k.offset ?? i / (frames.length - 1)) * f })), { ...last, offset: 1 }], { duration: period, delay: START + delay, iterations: Infinity });
};
const SEG = [0.36, 0.22, 0.11, 0.04];
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function RelayWire({ d, step, run, total }) {
  const g = useRef(null);
  useEffect(() => {
    if (!g.current || calm()) return;
    const all = [...g.current.children].map((p, i) => cycle(p, [
      { strokeDashoffset: String(0.08 + SEG[i]), opacity: 0 },
      { strokeDashoffset: String(SEG[i] - 0.2), opacity: 1, offset: 0.2 },
      { strokeDashoffset: String(SEG[i] - 0.94), opacity: 1, offset: 0.8 },
      { strokeDashoffset: String(SEG[i] - 1.42), opacity: 0 },
    ], RUN, step * STEP, total));
    return () => all.forEach(a => a.cancel());
  }, [run, total]);
  return <g className="rl-wire" fill="none" strokeLinecap="round">
    <path d={d} stroke="var(--rl-line)" strokeWidth={2.4} />
    <g ref={g} aria-hidden="true">{SEG.map((s, i) => <path key={s} d={d} pathLength={1} stroke={i === 3 ? '#fff' : 'var(--rl-pulse)'} strokeOpacity={i === 3 ? 0.95 : 0.45 + i * 0.27}
      strokeWidth={10 - i * 2} strokeDasharray={`${s} 2`} opacity={0} />)}</g>
  </g>;
}

/** البطاقة على المسار تضيء لحظة وصول النبضة إليها */
export function RelayRing({ w, h, rx, step, run, on, total }) {
  const r = useRef(null);
  useEffect(() => {
    if (!r.current || calm()) return;
    const a = cycle(r.current, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], 620, Math.max(0, (step - 1) * STEP + RUN * 0.72), total);
    return () => a.cancel();
  }, [run, total]);
  return <g fill="none">
    {on && <rect x={-w / 2 - 4} y={-h / 2 - 4} width={w + 8} height={h + 8} rx={rx + 4} stroke="var(--rl-pulse)" strokeWidth={1.6} />}
    <rect ref={r} x={-w / 2 - 4} y={-h / 2 - 4} width={w + 8} height={h + 8} rx={rx + 4} stroke="var(--rl-pulse)" strokeWidth={3} opacity={0} />
  </g>;
}

/** الصورة تنكمش ثم تقفز قليلاً عند الوصول، مثل أيقونة Agent Relay */
export function RelayPop({ step, run, on, loop, total, children }) {
  const g = useRef(null);
  useEffect(() => {
    if (!on || !g.current || calm()) return;
    // صور الأجداد تقفز مرة واحدة، وصورة المختار مع كل وصول
    const k = [{ transform: 'scale(1)' }, { transform: 'scale(.86)', offset: 0.28 }, { transform: 'scale(1.18)', offset: 0.58 }, { transform: 'scale(1)' }];
    const at = Math.max(0, (step - 1) * STEP + RUN * 0.6);
    const a = loop ? cycle(g.current, k, 480, at, total) : g.current.animate(k, { duration: 480, delay: START + at });
    return () => a.cancel();
  }, [run, on, loop, total]);
  return <g ref={g} style={{ transformOrigin: '0 0' }}>{children}</g>;
}
