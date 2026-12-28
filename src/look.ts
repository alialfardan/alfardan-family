// مؤثرات الواجهة: إضاءة تتبع المؤشر على البطاقات، وانتشار دائري عند تبديل الوضع الليلي (فكرتهما من Magic UI، رخصة MIT)
const calm = matchMedia('(prefers-reduced-motion: reduce)');
addEventListener('pointermove', (e) => {
  const c = (e.target as Element)?.closest?.('.hds-card--interactive') as HTMLElement | null;
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', `${e.clientX - r.left}px`);
  c.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });
let pass = false;
document.addEventListener('click', (e) => {
  const b = (e.target as Element)?.closest?.('.hv3-theme') as HTMLElement | null;
  const d = document as any;
  if (!b || pass || calm.matches || !d.startViewTransition) return;
  e.stopPropagation(); e.preventDefault();
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const t = d.startViewTransition(async () => { pass = true; b.click(); pass = false; await new Promise((q) => setTimeout(q, 60)); });
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' }));
}, true);
export {};
