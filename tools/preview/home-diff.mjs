// يتحقق أن الصفحة الرئيسية لم تتغير بكسلاً واحداً عن المرجع المعتمد (0f3bfce).
// الاستعمال: node tools/preview/home-diff.mjs http://127.0.0.1:4301/ (المرجع) http://127.0.0.1:4300/ (الفرع) /tmp/out
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const fs = require('fs');
const [, , refUrl, newUrl, outDir] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const sizes = (process.env.SIZES || '360x780,390x844,768x1024,1440x900,1920x1080').split(',').map((s) => s.split('x').map(Number));
const browser = await chromium.launch();
async function shot(url, w, h, theme) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(url) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript((t) => { localStorage.setItem('alfardan-theme', t); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); }, theme);
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(2500);
  const full = await page.evaluate(() => document.getElementById('home-scroll-view')?.scrollHeight || 0);
  await page.setViewportSize({ width: w, height: Math.min(full + 100, 8000) });
  await page.waitForTimeout(800);
  // أوقف الحركات والوقت المتغير
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
  await page.waitForTimeout(300);
  const buf = await page.screenshot();
  await ctx.close();
  return buf;
}
const res = [];
for (const theme of ['light', 'dark']) for (const [w, h] of sizes) {
  // التحميل قد يتذبذب (صور كسولة/توقيت)؛ نعيد حتى 3 مرات قبل الحكم بوجود فرق
  let a, b, tries = 0;
  do { a = await shot(refUrl, w, h, theme); b = await shot(newUrl, w, h, theme); tries++; } while (Buffer.compare(a, b) !== 0 && tries < 3);
  const fa = `${outDir}/ref-${theme}-${w}.png`, fb = `${outDir}/new-${theme}-${w}.png`;
  fs.writeFileSync(fa, a); fs.writeFileSync(fb, b);
  res.push({ theme, w, same: Buffer.compare(a, b) === 0, fa, fb });
}
await browser.close();
console.log(JSON.stringify(res.map((r) => [r.theme, r.w, r.same])));
