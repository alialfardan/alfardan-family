import GlareHover from '../../bits/GlareHover';
import React, { useEffect, useRef } from 'react';
import { ArrowLeft, RotateCcw } from '../../icons';
import { FEATURES } from '../config/features';
import './home-button.css';

const FRAMES = 36; // زوايا الدوران في button-spin.webp (شبكة 6×6)
const SPIN = '/fardan3d/button-spin.webp';
const REST_MS = 9000; // بين كل دورة تلقائية وأخرى
/** الجذع ليس في وسط الصور ويدور حوله: إزاحة (٪ من عرض الصورة) تُبقي الشجرة في مركز الدائرة في كل زاوية */
const centerShift = (frame: number) => {
  const a = (frame * 2 * Math.PI) / FRAMES;
  return 4.8 * Math.cos(a) + 0.8 * Math.sin(a);
};

/**
 * زر «الفردان 3D» في الصفحة الرئيسية (اعتمده المالك 24 ديسمبر 2026).
 * الشجرة صور من المجسّم نفسه: تُلفّ بالإصبع أو الفأرة، والضغط يفتح القسم.
 * الرئيسية تفتح بصورة واحدة خفيفة، وصور الدوران تُحمّل بعد اكتمالها وعند ظهور الزر. لا مكتبة رسوم هنا.
 */
export function HomeButton({ onOpen }: { onOpen: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const tree = useRef<HTMLSpanElement>(null);
  const dragged = useRef(0);

  useEffect(() => {
    const el = button.current, img = tree.current;
    if (!el || !img) return; // الزر موقوف من الإعدادات
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let ready = false, visible = false, requested = false, alive = true;
    let pos = 0, speed = 0, auto = 0, raf = 0, last = 0;
    let hold: { x: number; t: number } | null = null;

    const draw = () => {
      if (ready) {
        const k = ((Math.round(pos) % FRAMES) + FRAMES) % FRAMES;
        img.style.backgroundPosition = `${(k % 6) * 20}% ${Math.floor(k / 6) * 20}%`;
        img.style.setProperty('--f3-shift', `${centerShift(k).toFixed(2)}%`);
      }
      el.style.setProperty('--turn', `${pos * (360 / FRAMES)}deg`);
    };
    const step = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (auto > 0) {
        const d = Math.min(auto, Math.max(0.25, Math.min(1, auto / 9)) * dt * 0.021);
        pos += d;
        auto -= d;
        if (auto <= 0) pos = Math.round(pos);
      } else if (!hold) {
        pos += speed * dt;
        speed *= Math.pow(0.994, dt);
      }
      draw();
      raf = auto > 0 || Math.abs(speed) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    const run = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(step);
    };
    const spin = () => {
      if (!ready || !visible || calm.matches || hold || raf || document.hidden) return;
      auto = FRAMES;
      run();
    };
    const load = () => {
      if (requested || !visible || document.readyState !== 'complete') return;
      // وضع توفير البيانات: تبقى الصورة الأولى ثابتة، والزر يعمل
      if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
      requested = true;
      const sheet = new Image();
      sheet.onload = () => {
        if (!alive) return;
        ready = true;
        img.classList.add('is-ready');
        draw();
        spin();
      };
      sheet.src = SPIN;
    };
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      load();
    });
    seen.observe(el);
    window.addEventListener('load', load);
    const timer = window.setInterval(spin, REST_MS);

    const down = (e: PointerEvent) => {
      hold = { x: e.clientX, t: e.timeStamp };
      dragged.current = 0;
      auto = speed = 0;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!hold) return;
      const dx = e.clientX - hold.x;
      dragged.current += Math.abs(dx);
      pos += dx / 9;
      speed = speed / 2 + dx / 18 / Math.max(8, e.timeStamp - hold.t);
      hold = { x: e.clientX, t: e.timeStamp };
      draw();
    };
    const up = () => {
      if (!hold) return;
      hold = null;
      if (calm.matches) speed = 0;
      run();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(timer);
      seen.disconnect();
      window.removeEventListener('load', load);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  if (!FEATURES.section || !FEATURES.homeButton) return null;
  return (
    <button
      ref={button}
      type="button"
      className="f3-home"
      aria-label="الفردان 3D"
      onClick={() => {
        // السحب يلفّ الشجرة ولا يفتح القسم
        const turned = dragged.current > 8;
        dragged.current = 0;
        if (!turned) onOpen();
      }}
    >
      <span className="f3-plate">
        <GlareHover className="f3-glare" width="100%" height="100%" background="transparent" borderColor="transparent" borderRadius="22px" glareColor="var(--hds-gold)" glareOpacity={0.6} intro />
        <span className="f3-turn" aria-hidden="true"><RotateCcw size={20} /></span>
        <span className="f3-text">
          <span className="f3-name"><span className="f3-word">الفردان</span> <bdi dir="ltr">3D</bdi></span>
          <small>لُفّ الشجرة وادخل الحديقة</small>
        </span>
        <span className="f3-go" aria-hidden="true"><ArrowLeft size={20} /></span>
      </span>
      <span className="f3-dial" aria-hidden="true" />
      <span ref={tree} className="f3-tree" aria-hidden="true" />
    </button>
  );
}
