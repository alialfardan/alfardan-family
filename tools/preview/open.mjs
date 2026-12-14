// يفتح المعاينة في متصفح Playwright ظاهر، مع حجب Firebase وكل الخدمات الخارجية (عدا خطوط Google).
// الاستعمال: node tools/preview/open.mjs [desktop|mobile] [light|dark]   (بعد تشغيل run.sh)
import { chromium, devices } from 'playwright';
const [, , kind = 'desktop', theme = 'light'] = process.argv;
const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4300/';
const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext(kind === 'mobile' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } });
await ctx.route('**/*', (r) => {
  const u = r.request().url();
  if (u.startsWith(url) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
  return r.abort();
});
await ctx.addInitScript((t) => { localStorage.setItem('alfardan-theme', t); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); }, theme);
const page = await ctx.newPage();
await page.goto(url);
console.log('أغلق نافذة المتصفح للخروج.');
await page.waitForEvent('close', { timeout: 0 });
await browser.close();
