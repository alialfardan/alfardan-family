// لقطات وفحص كل صفحات الموقع (زائر) بالوضعين وعلى عدة مقاسات، ببيانات اصطناعية ودون Firebase.
// الاستعمال: node tools/preview/pages.mjs http://127.0.0.1:4300/ /tmp/out [scale]
// متغيرات: SIZES="360x780,390x844,768x1024,1440x900,1920x1080"  PAGES="home,tree,..."  THEMES="light,dark"  FULL=1
// يكتب report.json فيه لكل لقطة: تمرير أفقي، عناصر تتجاوز عرض الشاشة، أخطاء الصفحة.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const fs = require('fs');
const [, , url, outDir, scale = '1'] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const sizes = (process.env.SIZES || '360x780,390x844,768x1024,1440x900,1920x1080').split(',').map((s) => s.split('x').map(Number));
const themes = (process.env.THEMES || 'light,dark').split(',');

const rail = (title) => async (p) => { await p.locator(`aside[aria-label="التنقل الرئيسي"] button[title="${title}"]`).first().click(); await p.waitForTimeout(900); };
const text = (t) => async (p) => { await p.locator('main button', { hasText: t }).first().click({ timeout: 8000 }); await p.waitForTimeout(1100); };
const btn = (sel) => async (p) => { const l = p.locator(sel); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click(); break; } await p.waitForTimeout(1100); };
const seq = (...fns) => async (p) => { for (const f of fns) await f(p); };
const PAGES = {
  home: async () => {},
  tree: rail('الشجرة التفاعلية'),
  record: rail('سجل العائلة'),
  directory: seq(rail('سجل العائلة'), text('الدليل الشامل')),
  about: seq(rail('سجل العائلة'), text('الإحصاءات')),
  graves: seq(rail('سجل العائلة'), text('سجل الراحلين')),
  heritage: rail('أعلام ورجالات عائلة الفردان'),
  notables: seq(rail('أعلام ورجالات عائلة الفردان'), text('أعلام من العائلة')),
  videos: seq(rail('أعلام ورجالات عائلة الفردان'), text('مرئيات العائلة')),
  memories: seq(rail('أعلام ورجالات عائلة الفردان'), text('الصور والذكريات')),
  docs: rail('الوثائق والمخطوطات والأرشيف التاريخي'),
  contact: async (p) => {
    const b = p.locator('aside[aria-label="التنقل الرئيسي"] button[title="صفحة التواصل وفريق العمل والتحقيق"]').first();
    if (await b.isVisible()) { await b.click(); } else { const c = p.locator('main button:has-text("تواصل")').first(); await c.scrollIntoViewIfNeeded(); await c.click({ timeout: 8000 }); }
    await p.waitForTimeout(1000);
  },
  login: async (p) => { await p.locator('aside[aria-label="التنقل الرئيسي"] button[title="دخول المشرف"]').first().click(); await p.waitForTimeout(900); },
  family: async (p) => { await p.locator('button[aria-label="أنا من العائلة"]').first().click(); await p.waitForTimeout(900); },
  person: seq(rail('سجل العائلة'), text('الدليل الشامل'), async (p) => {
    // يبحث في الدليل ثم يفتح بطاقة أول نتيجة (لوحة تفاصيل الشخص)
    const inp = p.locator('main input').first();
    await inp.fill('محمد'); await p.waitForTimeout(1200);
    const card = p.locator('main h3, main h4').filter({ hasText: 'محمد' }).first();
    await card.click({ timeout: 8000 }); await p.waitForTimeout(1500);
  }),
  // صفحات المالك (تتطلب بناء ADMIN_UI=1)
  'admin-home': async () => {},
  moderation: btn('button[aria-label^="المراجعات"]'),
  backup: btn('button[aria-label="نسخة احتياطية"]'),
  'add-member': btn('button[title="إضافة فرد جديد"]'),
  'admin-auth': btn('aside[aria-label="التنقل الرئيسي"] button[title="وضع المشرف المصرح له"]'),
};
const VISITOR = ['home','tree','record','directory','about','graves','heritage','notables','videos','memories','docs','contact','login','family','person'];
const pick = (process.env.PAGES || VISITOR.join(',')).split(',');
const browser = await chromium.launch();
const report = [];
for (const theme of themes) for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(scale), serviceWorkers: 'block', locale: 'ar' });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(url) || /fonts\.(googleapis|gstatic)\.com/.test(u) || u.startsWith('data:')) return r.continue();
    return r.abort();
  });
  await ctx.addInitScript((t) => { localStorage.setItem('alfardan-theme', t); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); }, theme);
  for (const name of pick) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(1500);
    let navErr = null;
    try { await PAGES[name](page); } catch (e) { navErr = String(e).slice(0, 160); }
    await page.waitForTimeout(700);
    const info = await page.evaluate(() => {
      const W = window.innerWidth;
      const docH = document.documentElement.scrollWidth > W + 1;
      const over = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (r.right > W + 2 || r.left < -2) {
          // تجاهل ما داخل حاوية تمرير أفقي مقصود أو لوحة الشجرة
          let a = el.parentElement, clipped = false;
          while (a && a !== document.body) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) { const ar = a.getBoundingClientRect(); if (ar.right <= W + 2 && ar.left >= -2) { clipped = true; break; } } a = a.parentElement; }
          if (!clipped) over.push((el.tagName + '.' + String(el.className).slice(0, 60)).trim());
        }
      }
      const scrollers = [...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4; });
      const sv = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      return { hScroll: docH, overflow: over.slice(0, 6), full: sv ? sv.scrollHeight : document.body.scrollHeight };
    });
    const file = `${name}-${theme}-${w}`;
    await page.screenshot({ path: `${outDir}/${file}.png` });
    if (process.env.FULL && info.full > h + 40) {
      await page.setViewportSize({ width: w, height: Math.min(info.full + 140, 7000) });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${outDir}/${file}-full.png` });
      await page.setViewportSize({ width: w, height: h });
    }
    report.push({ file, hScroll: info.hScroll, overflow: info.overflow, errors, navErr });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 2));
const bad = report.filter((r) => r.hScroll || r.overflow.length || r.errors.length || r.navErr);
console.log(`لقطات: ${report.length}، بها ملاحظات: ${bad.length}`);
for (const b of bad) console.log(b.file, b.hScroll ? 'تمرير-أفقي' : '', b.overflow.join(' | '), b.errors.join(' | '), b.navErr || '');
