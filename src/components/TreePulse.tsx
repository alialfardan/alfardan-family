/**
 * نبضة خط النسب في الشجرة التفاعلية: ضوء ذهبي يسير من الجد الأعلى إلى الشخص المختار، ويتكرر ما دام مختاراً.
 * الأسلوب مستوحى من Agent Relay (React Bits)، بلا مكتبات إضافية. رسم فقط: لا يقرأ البيانات ولا يغيّرها.
 * من فعّل «تقليل الحركة» في جهازه يرى الخط الملوّن بلا نبضة.
 */
import React, { useEffect, useRef } from 'react';
import './tree-pulse.css';

const START = 300; // مهلة قبل أول نبضة
const STEP = 170; // الفارق بين كل خط والذي يليه
const RUN = 560; // زمن مرور النبضة في الخط الواحد
const REST = 700; // استراحة بين الدورات
const RING_MS = 620;
const POP_MS = 480;
/** أجزاء ذيل النبضة، من الأعرض إلى الرأس المضيء */
const TAIL = [0.36, 0.22, 0.11, 0.04];

const RING_FRAMES: Keyframe[] = [{ opacity: 0, offset: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 1 }];
const POP_FRAMES: Keyframe[] = [
  { transform: 'scale(1)', offset: 0 },
  { transform: 'scale(.86)', offset: 0.28 },
  { transform: 'scale(1.18)', offset: 0.58 },
  { transform: 'scale(1)', offset: 1 },
];
const tailFrames = (len: number): Keyframe[] => [
  { strokeDashoffset: `${0.08 + len}`, opacity: 0, offset: 0 },
  { strokeDashoffset: `${len - 0.2}`, opacity: 1, offset: 0.2 },
  { strokeDashoffset: `${len - 0.94}`, opacity: 1, offset: 0.8 },
  { strokeDashoffset: `${len - 1.42}`, opacity: 0, offset: 1 },
];

const prefersCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** حركة متكررة: لكل العناصر دورة واحدة الطول، فتبقى النبضة متتابعة مهما تكررت */
function loop(el: Element, frames: Keyframe[], ms: number, delay: number, total: number): Animation {
  const period = Math.max(ms, total * STEP + RUN + REST);
  const scaled = frames.map(k => ({ ...k, offset: ((k.offset as number) * ms) / period }));
  return el.animate([...scaled, { ...frames[frames.length - 1], offset: 1 }], {
    duration: period,
    delay: START + delay,
    iterations: Infinity,
  });
}

interface PulseProps {
  /** ترتيب العنصر من الجد الأعلى */
  step: number;
  /** عدد خطوط المسار كله */
  total: number;
  /** مفتاح الشخص المختار: تبدأ النبضة من جديد عند تغيّره */
  run: string;
}

/** خط واحد من خط النسب مع نبضته */
export const PulseLink: React.FC<PulseProps & { d: string }> = ({ d, step, total, run }) => {
  const tail = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!tail.current || prefersCalm()) return;
    const all = Array.from(tail.current.children).map((p, i) => loop(p, tailFrames(TAIL[i]), RUN, step * STEP, total));
    return () => all.forEach(a => a.cancel());
  }, [run, total, step]);
  return (
    <g className="tp-link" fill="none" strokeLinecap="round">
      <path d={d} stroke="var(--tp-line)" strokeWidth={2.4} />
      <g ref={tail} aria-hidden="true">
        {TAIL.map((len, i) => (
          <path
            key={len}
            d={d}
            pathLength={1}
            stroke={i === TAIL.length - 1 ? 'white' : 'var(--tp-pulse)'}
            strokeOpacity={i === TAIL.length - 1 ? 0.95 : 0.45 + i * 0.27}
            strokeWidth={10 - i * 2}
            strokeDasharray={`${len} 2`}
            opacity={0}
          />
        ))}
      </g>
    </g>
  );
};

/** إطار يضيء حول البطاقة لحظة مرور النبضة، ويبقى إطار رفيع حول الشخص المختار */
export const PulseRing: React.FC<PulseProps & { width: number; height: number; radius: number; selected?: boolean }> = ({
  width, height, radius, selected = false, step, total, run,
}) => {
  const ring = useRef<SVGRectElement>(null);
  useEffect(() => {
    if (!ring.current || prefersCalm()) return;
    const a = loop(ring.current, RING_FRAMES, RING_MS, Math.max(0, (step - 1) * STEP + RUN * 0.72), total);
    return () => a.cancel();
  }, [run, total, step]);
  const box = { x: -width / 2 - 4, y: -height / 2 - 4, width: width + 8, height: height + 8, rx: radius + 4 };
  return (
    <g fill="none" stroke="var(--tp-pulse)" aria-hidden="true">
      {selected && <rect {...box} strokeWidth={1.6} />}
      <rect ref={ring} {...box} strokeWidth={3} opacity={0} />
    </g>
  );
};

/** الصورة تقفز قليلاً عند وصول النبضة: صور الأجداد مرة واحدة، وصورة المختار في كل دورة */
export const PulseAvatar: React.FC<PulseProps & { active: boolean; selected: boolean; children: React.ReactNode }> = ({
  active, selected, step, total, run, children,
}) => {
  const g = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!active || !g.current || prefersCalm()) return;
    const at = Math.max(0, (step - 1) * STEP + RUN * 0.6);
    const a = selected
      ? loop(g.current, POP_FRAMES, POP_MS, at, total)
      : g.current.animate(POP_FRAMES, { duration: POP_MS, delay: START + at });
    return () => a.cancel();
  }, [run, total, step, active, selected]);
  return <g ref={g} style={{ transformOrigin: '0 0' }}>{children}</g>;
};
