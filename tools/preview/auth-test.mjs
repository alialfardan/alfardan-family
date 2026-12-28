// اختبار الدخول الفعلي والصلاحيات على محاكي Firebase (مشروع demo-alfardan) ببيانات وحسابات اصطناعية.
// الاستعمال: node tools/preview/auth-test.mjs <رابط-البناء-التجريبي> [الوسم]
// المتطلبات: محاكيا Auth (9099) وFirestore (8080) يعملان، والحسابات owner@/mod@/stranger@test.invalid
// موجودة، والمشرف له admin_roles/mod-uid-test. أي طلب لخارج 127.0.0.1 وخطوط Google يُقطع ويُسجَّل.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const [, , url, tag = 'run'] = process.argv;
const P = 'demo-alfardan';
const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const out = [];
const rec = (k, v) => out.push([k, v]);
const blockedProd = new Set();
const browser = await chromium.launch();

async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(url) || /^http:\/\/127\.0\.0\.1:(9099|8080)\//.test(u) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
    if (/googleapis\.com|firebaseio\.com|firebaseapp\.com/.test(u)) blockedProd.add(new URL(u).host);
    return r.abort();
  });
  await ctx.addInitScript(() => { localStorage.setItem('alfardan-theme', 'light'); localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page, errs };
}
const vis = async (page, sel) => { const l = page.locator(sel); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) return true; return false; };
const clickVis = async (page, sel) => { const l = page.locator(sel); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { try { await l.nth(i).click({ timeout: 5000 }); return true; } catch { return 'blocked'; } } return false; };
const adminButtons = async (page) => ({
  backup: await vis(page, 'button[aria-label="نسخة احتياطية"]'),
  add: await vis(page, 'button[title="إضافة فرد جديد"]'),
  review: await vis(page, 'button[aria-label^="المراجعات"]'),
  mine: await vis(page, 'button[aria-label^="تعديلاتي"]'),
});
const dismiss = async (page) => {
  // نوافذ الترحيب والتنبيه: قد تحتاج أكثر من إغلاق (تحية ثم النافذة نفسها)
  for (let i = 0; i < 5; i++) {
    // زر إغلاق نافذة النسخ الاحتياطي بلا اسم وصفي، فيُطابق بأيقونة X
    const closeBtn = page.locator('.fixed.inset-0 button[aria-label="إغلاق"], .fixed.inset-0 button[title="إغلاق"], .fixed.inset-0 button:has(svg[data-icon=X])');
    let clicked = false;
    const n = await closeBtn.count();
    for (let k = n - 1; k >= 0; k--) if (await closeBtn.nth(k).isVisible()) { await closeBtn.nth(k).click({ timeout: 2000 }).catch(() => {}); clicked = true; break; }
    if (!clicked) {
      for (const b of ['متابعة', 'ابدأ', 'حسناً', 'فهمت', 'إغلاق']) { const l = page.getByRole('button', { name: b, exact: true }); if (await l.count() && await l.first().isVisible()) { await l.first().click({ timeout: 1500 }).catch(() => {}); clicked = true; break; } }
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    if (!clicked && !(await page.locator('.fixed.inset-0').count())) break;
  }
};
async function login(page, email) {
  await clickVis(page, 'aside[aria-label="التنقل الرئيسي"] button[title="دخول المشرف"]');
  await page.waitForTimeout(500);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill('Test-Pass-123');
  await page.locator('input[type=password]').press('Enter');
  await page.waitForTimeout(4000);
  await dismiss(page);
}
async function addMember(page, name) {
  if (!(await clickVis(page, 'button[title="إضافة فرد جديد"]'))) return 'no-button';
  await page.waitForTimeout(800);
  await page.locator('input[placeholder*="أحمد"]').first().fill(name);
  await page.locator('button[type=submit]', { hasText: /إضافة إلى الشجرة|حفظ/ }).first().click();
  await page.waitForTimeout(1500);
  await dismiss(page);
  return 'ok';
}
async function countDocs(col, contains) {
  // تقليب كل الصفحات (الشجرة الاصطناعية أكثر من 1000 مستند)
  let tok = '', n = 0;
  do {
    const r = await fetch(`${FS}/${col}?pageSize=300${tok ? `&pageToken=${tok}` : ''}`, { headers: { Authorization: 'Bearer owner' } });
    const d = await r.json();
    n += (d.documents || []).filter((x) => JSON.stringify(x).includes(contains)).length;
    tok = d.nextPageToken || '';
  } while (tok);
  return n;
}
async function waitDocs(col, contains, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const n = await countDocs(col, contains); if (n > 0) return n; await new Promise((r) => setTimeout(r, 1500)); }
  return 0;
}
async function logout(page) {
  // نافذة ترحيب المالك قد تعود للظهور بعد تحديث عدّاد المراجعات، فنكرر الإغلاق ثم المحاولة
  let opened = false;
  for (let i = 0; i < 4 && opened !== true; i++) { await dismiss(page); opened = await clickVis(page, 'button[title="وضع المشرف المصرح له"]'); }
  await page.waitForTimeout(800);
  const btn = page.getByRole('button', { name: 'قفل / خروج لوضع الزائر' });
  const n = await btn.count();
  let clicked = false;
  for (let i = 0; i < n; i++) if (await btn.nth(i).isVisible()) { await btn.nth(i).click({ timeout: 5000 }).catch(() => {}); clicked = true; break; }
  await page.waitForTimeout(2500);
  await dismiss(page);
  return { opened, clicked };
}

for (const [w, h] of [[390, 844], [1440, 900]]) {
  const t = String(w);
  // ---------- المالك ----------
  {
    const { ctx, page, errs } = await open(w, h);
    await login(page, 'owner@test.invalid');
    rec(`${t} المالك: أزرار الإدارة`, JSON.stringify(await adminButtons(page)));
    const name = `اختبار-${tag}-${t}-مالك`;
    rec(`${t} المالك: إضافة فرد وهمي`, await addMember(page, name));
    rec(`${t} المالك: الفرد محفوظ في الشجرة (المحاكي)`, (await waitDocs('tree_people', name)) > 0);
    rec(`${t} المالك: نافذة المراجعات تفتح`, (await clickVis(page, 'button[aria-label^="المراجعات"]')) && (await page.waitForTimeout(800), await vis(page, 'text=مراجعة تعديلات المشرفين')));
    await dismiss(page);
    rec(`${t} المالك: نافذة النسخ الاحتياطي تفتح`, (await clickVis(page, 'button[aria-label="نسخة احتياطية"]')) && (await page.waitForTimeout(800), await vis(page, 'text=النسخ الاحتياطي')));
    await dismiss(page);
    // الخروج
    const lo = await logout(page);
    const after = await adminButtons(page);
    rec(`${t} المالك: الخروج يعيد وضع الزائر`, JSON.stringify({ ...lo, adminButtonsHidden: !after.backup && !after.add && !after.review && !after.mine, loginShown: await vis(page, 'button[title="دخول المشرف"]') }));
    rec(`${t} أخطاء برمجية (المالك)`, errs.length);
    await ctx.close();
  }
  // ---------- المشرف ----------
  {
    const { ctx, page, errs } = await open(w, h);
    await login(page, 'mod@test.invalid');
    rec(`${t} المشرف: أزرار الإدارة`, JSON.stringify(await adminButtons(page)));
    const name = `اختبار-${tag}-${t}-مشرف`;
    rec(`${t} المشرف: إضافة فرد وهمي`, await addMember(page, name));
    const pend = await waitDocs('pending_changes', name, 20000);
    await page.waitForTimeout(3000);
    rec(`${t} المشرف: التعديل ذهب للمراجعة لا للشجرة`, JSON.stringify({ pending: pend > 0, tree: (await countDocs('tree_people', name)) > 0 }));
    rec(`${t} المشرف: «تعديلاتي» تفتح`, (await clickVis(page, 'button[aria-label^="تعديلاتي"]')) && (await page.waitForTimeout(800), await vis(page, 'text=تعديلاتي')));
    await dismiss(page);
    const lo = await logout(page);
    const after = await adminButtons(page);
    rec(`${t} المشرف: الخروج يعيد وضع الزائر`, JSON.stringify({ ...lo, adminButtonsHidden: !after.backup && !after.add && !after.review && !after.mine }));
    rec(`${t} أخطاء برمجية (المشرف)`, errs.length);
    await ctx.close();
  }
  // ---------- المالك يرى طلب المشرف ----------
  {
    const { ctx, page } = await open(w, h);
    await login(page, 'owner@test.invalid');
    const lbl = await page.locator('button[aria-label^="المراجعات"]').first().getAttribute('aria-label').catch(() => null);
    rec(`${t} المالك: عدّاد المراجعات بعد طلب المشرف`, lbl);
    await ctx.close();
  }
}
await browser.close();
rec('طلبات قُطعت لخوادم Google/Firebase الحقيقية', [...blockedProd].join('، ') || 'لا شيء');
console.log(JSON.stringify(out, null, 1));
