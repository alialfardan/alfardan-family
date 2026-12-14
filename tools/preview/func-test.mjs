// اختبار وظيفي شامل للرئيسية: زائر، وضع العائلة، المالك، المشرف (محاكي Firebase محلي وبيانات اصطناعية)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const url = process.argv[2];
const SRC = fs.readFileSync(new URL('../../src/components/FamilyExplorerView.tsx', import.meta.url), 'utf8');
const CODE = SRC.match(/toLowerCase\(\) === '([^']+)'/)[1];
const browser = await chromium.launch();
const out = [];
const rec = (k, v) => out.push([k, v]);
async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith(url) || /127\.0\.0\.1:(9099|8080)/.test(u) || /fonts\.(googleapis|gstatic)/.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript(() => { localStorage.setItem('alfardan-theme', 'light'); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(1500);
  return { ctx, page, errs };
}
const vis = async (page, sel) => { const l = page.locator(sel); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) return true; return false; };
async function closeModal(page) {
  for (const sel of ['button[aria-label*="إغلاق"]', 'button[title*="إغلاق"]', 'button:has-text("إغلاق")']) {
    const l = page.locator(sel); const n = await l.count();
    for (let i = n - 1; i >= 0; i--) if (await l.nth(i).isVisible()) { await l.nth(i).click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400); return; }
  }
  await page.keyboard.press('Escape');
}
const home = async page => { await page.locator('aside[aria-label="التنقل الرئيسي"] button').first().click(); await page.waitForTimeout(600); };
async function adminButtons(page) {
  return {
    backup: await vis(page, 'button[aria-label="نسخة احتياطية"]'),
    add: await vis(page, 'button[title="إضافة فرد جديد"]'),
    review: await vis(page, 'button[aria-label^="المراجعات"]'),
    mine: await vis(page, 'button[aria-label^="تعديلاتي"]'),
  };
}
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const t = String(w);
  { // زائر
    const { ctx, page, errs } = await open(w, h);
    const input = page.locator('#home-scroll-view input[type=text]').first();
    await input.fill('خالد'); await page.waitForTimeout(700);
    rec(`${t} بحث: نتائج`, await page.locator('#home-scroll-view button:has-text("خالد")').count() > 0);
    await input.fill('سارة'); await page.waitForTimeout(700);
    rec(`${t} بحث زائر عن اسم أنثى (يجب ألا يظهر)`, await page.locator('#home-scroll-view button:has-text("سارة")').count() === 0);
    await input.fill('');
    const quick = await page.locator('nav[aria-label="وصول سريع"] button').allInnerTexts();
    rec(`${t} أزرار الوصول السريع`, quick.map(s => s.trim()).join('،'));
    for (const label of ['الشجرة', 'الذكريات', 'الوثائق', 'الراحلون']) {
      await page.locator('nav[aria-label="وصول سريع"] button', { hasText: label }).click(); await page.waitForTimeout(900);
      rec(`${t} وصول سريع «${label}» يغادر الرئيسية`, !(await page.locator('#home-scroll-view').count()));
      await home(page);
    }
    rec(`${t} أزرار المشرف للزائر`, JSON.stringify(await adminButtons(page)));
    await page.locator('button[aria-label="أنا من العائلة"]').first().click(); await page.waitForTimeout(400);
    const pw = page.locator('form input').first();
    await pw.fill('wrong'); await page.locator('form button[type=submit]').click(); await page.waitForTimeout(300);
    rec(`${t} رمز خاطئ يُرفض`, await page.getByText('غير صحيح').count() > 0);
    await pw.fill(CODE); await page.locator('form button[type=submit]').click(); await page.waitForTimeout(800);
    rec(`${t} الرمز الصحيح يفعّل وضع العائلة`, await vis(page, 'button[aria-label="وضع العائلة مفعّل"]'));
    const input2 = page.locator('#home-scroll-view input[type=text]').first();
    await input2.fill('سارة'); await page.waitForTimeout(700);
    rec(`${t} وضع العائلة: اسم الأنثى يظهر`, await page.locator('#home-scroll-view button:has-text("سارة")').count() > 0);
    await input2.fill('');
    await page.getByRole('button', { name: /فتح صفحة التواصل/ }).click(); await page.waitForTimeout(500);
    rec(`${t} التواصل يفتح`, await page.locator('div.fixed.inset-0').count() > 0);
    await closeModal(page);
    await page.locator('button[aria-label="التحويل إلى الوضع الليلي"]').first().click(); await page.waitForTimeout(300);
    rec(`${t} تبديل الوضع الليلي`, await page.evaluate(() => document.documentElement.classList.contains('dark')));
    rec(`${t} أخطاء برمجية (زائر)`, errs.length);
    await ctx.close();
  }
  for (const [role, email] of [['المالك', 'owner@test.invalid'], ['المشرف', 'mod@test.invalid']]) {
    const { ctx, page, errs } = await open(w, h);
    await page.locator('button[title="دخول المشرف"]').first().click(); await page.waitForTimeout(500);
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill('Test-Pass-123');
    await page.locator('input[type=password]').press('Enter'); await page.waitForTimeout(3500);
    for (const b of ['ابدأ', 'حسناً', 'فهمت', 'إغلاق']) { const l = page.getByRole('button', { name: b }); if (await l.count()) await l.first().click().catch(() => {}); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await home(page).catch(() => {});
    rec(`${t} ${role}: أزرار الإدارة`, JSON.stringify(await adminButtons(page)));
    rec(`${t} ${role}: الرئيسية تعمل`, await page.locator('#home-scroll-view nav[aria-label="وصول سريع"]').count() === 1);
    rec(`${t} أخطاء برمجية (${role})`, errs.length);
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(out));
