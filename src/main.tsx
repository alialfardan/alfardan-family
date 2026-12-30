import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './page-pattern.css';
import './mobile-nav.css';
import './safe-area.css';
import './look.css';
import './look.ts';
import './pwa/installPrompt';
import { unregisterServiceWorkersAndClearCaches, registerServiceWorker } from './pwa/registerServiceWorker';

unregisterServiceWorkersAndClearCaches();
registerServiceWorker();

// آيفون قد يترك الصفحة كلها مُزاحة بعد إغلاق لوحة المفاتيح أو تدوير الجهاز أو الرجوع للتطبيق.
// التطبيق لا يمرّر النافذة نفسها (التمرير داخل الحاويات)، فنعيدها إلى مكانها.
const resetWindowShift = () => {
  window.setTimeout(() => {
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  }, 250);
};
window.addEventListener('focusout', resetWindowShift);
window.addEventListener('pageshow', resetWindowShift);
window.addEventListener('orientationchange', resetWindowShift);
document.addEventListener('visibilitychange', () => { if (!document.hidden) resetWindowShift(); });

// حماية الصور: لا قائمة «حفظ/نسخ الصورة» بالزر الأيمن، ولا سحب الصورة خارج الموقع
const isImageTarget = (t: EventTarget | null) =>
  t instanceof Element && (t.tagName === 'IMG' || t.tagName === 'PICTURE' || t.tagName === 'svg' || !!t.closest('picture') || getComputedStyle(t).backgroundImage.startsWith('url('));
document.addEventListener('contextmenu', (e) => { if (isImageTarget(e.target)) e.preventDefault(); }, { capture: true });
document.addEventListener('dragstart', (e) => { if (isImageTarget(e.target)) e.preventDefault(); }, { capture: true });
document.addEventListener('copy', (e) => {
  const sel = document.getSelection();
  if (sel && sel.rangeCount && sel.getRangeAt(0).cloneContents().querySelector('img')) e.preventDefault();
}, { capture: true });

createRoot(document.getElementById('root')!).render(<App />);

