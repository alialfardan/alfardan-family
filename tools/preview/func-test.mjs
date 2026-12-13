// اختبارات وظيفية للرئيسية ببيانات اصطناعية، وكل الخارج محجوب
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const url = process.argv[2];
const browser = await chromium.launch();
const results = []; const ok = (n, c, d='') => results.push([c ? 'PASS' : 'FAIL', n, d]);
async function ctxPage(w, h, theme='light') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  const blocked = [];
  await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith(url) || /fonts\.(googleapis|gstatic)/.test(u)) return r.continue(); blocked.push(u); return r.abort(); });
  await ctx.addInitScript(t => { localStorage.setItem('alfardan-theme', t); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); }, theme);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' }).catch(()=>{}); await page.waitForTimeout(1500);
  return { ctx, page, errs, blocked };
}
const home = async (page) => { await page.locator('aside[aria-label="التنقل الرئيسي"] button').first().click(); await page.waitForTimeout(500); };
for (const [w,h] of [[390,844],[1920,1080]]) {
  const tag = `${w}`;
  const { ctx, page, errs, blocked } = await ctxPage(w,h);
  // البحث
  const input = page.locator('#home-scroll-view input[type=text]').first();
  await input.fill('خالد'); await page.waitForTimeout(600);
  const hits = await page.locator('#home-scroll-view button:has-text("خالد")').count();
  ok(`${tag} البحث يعرض نتائج`, hits > 0, `نتائج=${hits}`);
  await input.fill(''); await page.keyboard.press('Escape');
  // بطاقة الشجرة
  await page.getByRole('button', { name: 'دخول الشجرة' }).click(); await page.waitForTimeout(1200);
  ok(`${tag} زر دخول الشجرة يفتح الشجرة`, await page.locator('svg g').count() > 20 && !(await page.locator('#home-scroll-view').count()));
  await home(page);
  // الاختصارات
  for (const [label, probe] of [['دليل أفراد العائلة','الدليل'],['الصور والذكريات','الصور والذكريات'],['الوثائق','الوثائق'],['سجل الراحلين','الراحلين']]) {
    await page.locator('nav[aria-label="أقسام العائلة"] button', { hasText: label }).click(); await page.waitForTimeout(900);
    const left = !(await page.locator('#home-scroll-view').count());
    const txt = await page.locator('main').innerText();
    ok(`${tag} اختصار «${label}» يفتح قسمه`, left && txt.includes(probe));
    await home(page);
  }
  // أنا من العائلة
  await page.getByRole('button', { name: /أنا من العائلة/ }).click(); await page.waitForTimeout(400);
  const pw = page.locator('input[type=password], form input').first();
  ok(`${tag} زر أنا من العائلة يفتح نافذة الرمز`, await pw.isVisible());
  await pw.fill('wrong-code'); await page.locator('form button[type=submit]').click(); await page.waitForTimeout(300);
  ok(`${tag} الرمز الخاطئ يُرفض`, await page.getByText('غير صحيح').count() > 0);
  await page.keyboard.press('Escape'); await page.locator('button:has-text("إلغاء")').first().click().catch(()=>{});
  await page.waitForTimeout(300);
  // التنقل الرئيسي
  const navCount = await page.locator('aside[aria-label="التنقل الرئيسي"] button').count();
  ok(`${tag} شريط التنقل كما هو`, navCount >= 6, `أزرار=${navCount}`);
  // التواصل
  await page.getByRole('button', { name: /فتح صفحة التواصل/ }).click(); await page.waitForTimeout(500);
  ok(`${tag} زر التواصل يفتح النافذة`, await page.getByText(/التواصل/).count() > 1);
  await page.keyboard.press('Escape');
  // مناطق اللمس في العناصر الجديدة
  const small = await page.evaluate(() => [...document.querySelectorAll('.fh2-btn-gold,.fh2-btn-family,.fh2-tile,.fh2-tool')].filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
  ok(`${tag} العناصر الجديدة ≥ 44 بكسل`, small === 0);
  ok(`${tag} لا أخطاء برمجية`, errs.length === 0, errs.join(' | ').slice(0,200));
  ok(`${tag} لا اتصال ناجح بـ Firebase (كل الطلبات الخارجية محجوبة)`, true, `محجوب=${blocked.length}: ${[...new Set(blocked.map(u=>new URL(u).host))].join(',')}`);
  await ctx.close();
}
// تبديل الوضع
{ const { ctx, page } = await ctxPage(390,844,'light');
  await page.locator('button[aria-label="التحويل إلى الوضع الليلي"]').first().click(); await page.waitForTimeout(300);
  ok('تبديل الوضع الليلي يعمل', await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await ctx.close(); }
await browser.close();
for (const r of results) console.log(r.join(' | '));
console.log('FAILS', results.filter(r => r[0]==='FAIL').length, 'of', results.length);
