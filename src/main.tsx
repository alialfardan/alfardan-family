import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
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

createRoot(document.getElementById('root')!).render(<App />);

