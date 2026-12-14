// لقطات الرئيسية: 1920×1080 و390×844 و360×780، نهاري وليلي. Firebase وكل الخارج محجوب عدا خطوط Google.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const [,, url, outDir, scale = '1'] = process.argv;
const fs = require('fs'); fs.mkdirSync(outDir, { recursive: true });
const sizes = (process.env.SIZES || "1920x1080,390x844,360x780").split(",").map(s => s.split("x").map(Number));
const browser = await chromium.launch();
const report = [];
for (const theme of ['light','dark']) for (const [w,h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(scale), serviceWorkers: 'block', locale: 'ar' });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(url) || /fonts\.(googleapis|gstatic)\.com/.test(u) || u.startsWith('data:')) return r.continue();
    return r.abort();
  });
  await ctx.addInitScript(t => { localStorage.setItem('alfardan-theme', t); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' }).catch(()=>{});
  await page.waitForTimeout(2500);
  const name = `home-${theme}-${w}`;
  await page.screenshot({ path: `${outDir}/${name}-top.png` });
  const info = await page.evaluate(() => {
    const sv = document.getElementById('home-scroll-view');
    return { hScroll: document.documentElement.scrollWidth > window.innerWidth + 1 || (sv ? sv.scrollWidth > sv.clientWidth + 1 : false), full: sv ? sv.scrollHeight : document.body.scrollHeight };
  });
  // لقطة كاملة: كبّر النافذة لارتفاع المحتوى
  await page.setViewportSize({ width: w, height: Math.min(info.full + 120, 9000) });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  report.push({ name, ...info, errors });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${outDir}/summary.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.map(r => [r.name, r.hScroll, r.errors.length])));
