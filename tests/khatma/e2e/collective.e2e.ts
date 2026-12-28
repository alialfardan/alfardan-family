/**
 * اختبار المتصفح للختمة الجماعية V3 (الحالات الجديدة فقط) على المحاكي المعزول (demo-alfardan).
 * يعيد استعمال أسلوب khatma.e2e.ts (V2). التشغيل: E2E=collective bash tests/khatma/e2e/run.sh
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SEG_COUNT, segsOfPage } from '../../../src/khatma/segments';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SITE = process.env.SITE || 'http://127.0.0.1:4620';
const OUT = process.env.OUT_DIR || '/tmp/khatma-e2e';
const MUSHAF = process.env.MUSHAF_DIR || '';
const P = 'demo-alfardan';
const FSB = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const OWNER_UID = '4uU1cbuiMVeCNe7RvHM3vl08IR13';
fs.mkdirSync(OUT, { recursive: true });

const results: Array<{ n: string; name: string; ok: boolean; note?: string }> = [];
const check = (n: string, name: string, ok: boolean, note = '') => {
  results.push({ n, name, ok, note });
  console.log(ok ? '✅' : '❌', n, name, note);
};
const prodHits = new Set<string>();
const bypass = { 'content-type': 'application/json', Authorization: 'Bearer owner' };
const toVal = (v: any): any =>
  v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(toVal) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toVal(x)])) } };
const fields = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toVal(v)]));
async function put(p: string, o: Record<string, any>, mask?: string[]) {
  const q = mask ? '?' + mask.map((m) => `updateMask.fieldPaths=${m}`).join('&') : '';
  const r = await fetch(`${FSB}/${p}${q}`, { method: 'PATCH', headers: bypass, body: JSON.stringify({ fields: fields(o) }) });
  if (!r.ok) throw new Error(`seed ${p} ${r.status} ${await r.text()}`);
}
async function commitSegs(kid: string, round: number, segs: number[]) {
  for (let x = 0; x < segs.length; x += 400) {
    const writes = segs.slice(x, x + 400).map((i) => ({ update: { name: `projects/${P}/databases/(default)/documents/khatmas/${kid}/rounds/${round}/segs/${i}`, fields: fields({ s: 'd', u: 'seed', t: new Date(), rid: 'seed' }) } }));
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents:commit`, { method: 'POST', headers: bypass, body: JSON.stringify({ writes }) });
    if (!r.ok) throw new Error(`commit ${r.status}`);
  }
}
async function getMain(kid: string) {
  const j: any = await (await fetch(`${FSB}/khatmas/${kid}`, { headers: bypass })).json();
  return j.fields || null;
}
async function countKhatmas() {
  const j: any = await (await fetch(`${FSB}/khatmas?pageSize=100`, { headers: bypass })).json();
  return (j.documents || []).length;
}
const sgOf = (segs: number[]) => {
  const c = '0'.repeat(SEG_COUNT).split('');
  for (const i of segs) c[i] = '1';
  return c.join('');
};

async function ctxFor(browser: any, w: number, dark = false, dsf = 1) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 860 : 1000 }, deviceScaleFactor: dsf, locale: 'ar', serviceWorkers: 'block' });
  await ctx.addInitScript((d: boolean) => {
    localStorage.setItem('alfardan-theme', d ? 'dark' : 'light');
    localStorage.setItem('alfardan-disclaimer-ack', String(Date.now()));
  }, dark);
  await ctx.route('**/*', async (r: any) => {
    const u: string = r.request().url();
    if (u.startsWith(SITE) || /^http:\/\/127\.0\.0\.1:(9099|8080)\//.test(u) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
    const m = u.match(/workers\.dev\/p\/mushaf\/(\d+)\.webp/);
    if (m) {
      const f = path.join(MUSHAF, `${m[1]}.webp`);
      return r.fulfill({ status: 200, contentType: 'image/webp', body: fs.readFileSync(fs.existsSync(f) ? f : path.join(MUSHAF, '022.webp')) });
    }
    if (/alfardan-photos\.alward753\.workers\.dev\/p\/(graves|avatars)\//.test(u)) {
      try {
        const res = await r.fetch({ headers: { referer: 'https://alfardanfamily.com/' } });
        return r.fulfill({ response: res, headers: { ...res.headers(), 'access-control-allow-origin': '*' } });
      } catch {
        return r.abort();
      }
    }
    if (/googleapis\.com|firebaseio\.com|firebaseapp\.com|identitytoolkit|securetoken/.test(u)) prodHits.add(new URL(u).host);
    return r.abort();
  });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on('pageerror', (e: any) => errs.push(String(e).slice(0, 160)));
  page.on('dialog', (d: any) => d.accept());
  return { ctx, page, errs };
}
async function login(page: any, email: string) {
  await page.goto(SITE);
  await page.waitForTimeout(2500);
  await page.locator('aside[aria-label="التنقل الرئيسي"] button[title="دخول المشرف"]').click({ timeout: 15000 });
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill('Test-Pass-123');
  await page.locator('input[type=password]').press('Enter');
  await page.waitForTimeout(4000);
  for (let i = 0; i < 5; i++) {
    const btn = page.locator('.fixed.inset-0 button[aria-label="إغلاق"], .fixed.inset-0 button:has(svg[data-icon=X])');
    if (await btn.count()) await btn.last().click({ timeout: 2000 }).catch(() => {});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
}
const goK = async (page: any, p = '/k') => {
  await page.evaluate((u: string) => {
    window.history.pushState({ khatmaList: true }, '', u);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, p);
};
const overflow = (page: any) => page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');

async function main() {
  // تهيئة: حسابا المالك والمشرف، وختمة فردية سابقة (للأرشيف والرابط القديم)، ولا ختمة جماعية بعد
  for (const [id, email] of [[OWNER_UID, 'owner@test.invalid'], ['mod-uid-test', 'mod@test.invalid']]) {
    await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, { method: 'POST', headers: bypass, body: JSON.stringify({ localId: id, email, password: 'Test-Pass-123' }) });
  }
  await put('admin_roles/mod-uid-test', { role: 'moderator', active: true, name: 'مشرف اختبار' });
  const oldRead = segsOfPage(5);
  await put('khatmas/koldperson1', { v: 2, personKey: 'o70', name: 'عبدالله بن محمد', female: false, info: {}, status: 'open', sg: sgOf(oldRead), rs: {}, readers: 1, round: 1, doneCount: 0, hist: [], listed: true, createdAt: new Date(), updatedAt: new Date() });
  await commitSegs('koldperson1', 1, oldRead);
  const browser = await chromium.launch();

  // 1) حالة الانتظار قبل أن يبدأ المشرف
  {
    const { ctx, page } = await ctxFor(browser, 390);
    await page.goto(`${SITE}/k`);
    await page.getByText('لم تبدأ الختمة الجماعية بعد').waitFor({ timeout: 30000 });
    check('V3-wait', 'قبل البدء: الزائر يرى العنوان والإهداء ورسالة الانتظار، ولا زر بدء', (await page.getByText('الختمة القرآنية الجماعية').count()) > 0 && (await page.getByRole('button', { name: 'بدء الختمة الجماعية' }).count()) === 0);
    await ctx.close();
  }

  // 2) المالك يبدأ الختمة الجماعية
  const OWN = await ctxFor(browser, 1280);
  await login(OWN.page, 'owner@test.invalid');
  await goK(OWN.page);
  await OWN.page.getByRole('button', { name: 'بدء الختمة الجماعية' }).click({ timeout: 20000 });
  await OWN.page.getByText('الختمة رقم 1').waitFor({ timeout: 20000 });
  check('V3-6', 'المشرف وحده يبدأ الختمة الجماعية (رقم 1)', (await getMain('collective'))?.round?.integerValue === '1');
  await OWN.page.getByText('أرشيف الختمات الفردية وسجل العمليات').waitFor({ timeout: 20000 });
  await OWN.page.waitForTimeout(1500);
  const archTxt = await OWN.page.locator('.khatma-page').innerText();
  check('V3-admin', 'لوحة المشرف: الأرشيف الفردي منفصل وفيه الختمة القديمة', /1 ختمة فردية سابقة/.test(archTxt) && /أرشفة الختمات الفردية/.test(archTxt));

  // 2ب) إشعار البدء للعائلة: بأمر المالك، مرة واحدة (الإرسال للهواتف مُحاكى هنا بلا شبكة)
  {
    let pushCalls: string[] = [];
    await OWN.page.route(/alfardan-photos\.alward753\.workers\.dev\/push/, async (r: any) => {
      pushCalls.push(r.request().postData() || '');
      await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    const startBtn = OWN.page.getByRole('button', { name: 'إرسال إشعار البدء للعائلة' });
    await startBtn.waitFor({ timeout: 20000 });
    await startBtn.click();
    await OWN.page.getByText('أُرسل هذا الإشعار للعائلة').waitFor({ timeout: 20000 });
    const nd: any = await (await fetch(`${FSB}/notifications/khatma-start-1`, { headers: bypass })).json();
    check('V3-push1', 'إشعار البدء: يُحفظ بمعرّف ثابت ويُطلب الإرسال للهواتف مرة واحدة', /بدأت الختمة القرآنية الجماعية/.test(nd.fields?.title?.stringValue || '') && nd.fields?.url?.stringValue === '/k' && pushCalls.length === 1 && /khatma-start-1/.test(pushCalls[0]), `push=${pushCalls.length}`);
    await OWN.page.reload();
    await OWN.page.getByText('أُرسل هذا الإشعار للعائلة').waitFor({ timeout: 30000 });
    check('V3-push2', 'بعد إعادة الفتح: لا زر إرسال ثانٍ (لا تكرار)', (await OWN.page.getByRole('button', { name: 'إرسال إشعار البدء للعائلة' }).count()) === 0 && pushCalls.length === 1);
  }

  // 3) زائران في الختمة نفسها: A يحجز ويقرأ، B يرى التحديث
  const A = await ctxFor(browser, 390);
  const B = await ctxFor(browser, 390);
  await A.page.goto(`${SITE}/k`);
  await B.page.goto(`${SITE}/k`);
  await A.page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
  await B.page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
  const aTxt = await A.page.locator('.khatma-page').innerText();
  check('V3-push3', 'الزائر لا يرى بطاقة إشعار العائلة', !/إشعار العائلة ببدء الختمة/.test(aTxt));
  check('V3-text', 'النص الرسمي: العنوان والإهداء والدعوة ورقم الختمة', /الختمة القرآنية الجماعية/.test(aTxt) && /إهداءً لأرواح جميع موتى المؤمنين والمؤمنات/.test(aTxt) && /شاركوا معنا بقراءة جزء أو سورة أو صفحة/.test(aTxt) && /الختمة رقم 1/.test(aTxt));
  check('V3-notlist', 'لا قائمة متوفين ولا بحث عن متوفى في الختمة العامة', (await A.page.getByRole('searchbox', { name: 'البحث عن متوفى' }).count()) === 0 && (await A.page.getByRole('button', { name: 'شارك في الختمة' }).count()) === 0);
  await A.page.locator('button[aria-label^="الجزء 5:"]').click();
  await A.page.getByRole('tab', { name: 'صفحات' }).click();
  await A.page.locator('button[aria-label="الصفحة 82: متاح"]').click();
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز واقرأ/ }).click();
  await A.page.locator('.khatma-reader').waitFor({ timeout: 15000 });
  await B.page.waitForTimeout(1500);
  await B.page.locator('button[aria-label^="الجزء 5:"]').click();
  await B.page.getByRole('tab', { name: 'صفحات' }).click();
  check('V3-1', 'كل الزوار في الختمة نفسها: حجز A يظهر عند B', (await B.page.locator('button[aria-label="الصفحة 82: محجوز"]').count()) === 1);
  await B.page.keyboard.press('Escape');
  await A.page.getByRole('button', { name: 'أتممتُ القراءة' }).last().click();
  await A.page.getByRole('button', { name: 'نعم، قرأت كل ما حجزته' }).click();
  await A.page.getByText('سُجّلت قراءتك').first().waitFor({ timeout: 15000 });
  const m1 = await getMain('collective');
  check('V3-13', 'الإحصاءات الجماعية تتحدث بالقراءة المؤكدة', m1.readers.integerValue === '1' && segsOfPage(82).every((i) => m1.sg.stringValue[i] === '1'));
  // البحث داخل الختمة: الأجزاء والصفحات والسور
  await A.page.getByRole('button', { name: 'سورة أو حزب أو صفحات' }).click();
  await A.page.getByRole('searchbox', { name: 'البحث عن سورة أو جزء أو صفحة' }).fill('جزء 7');
  check('V3-search', 'البحث داخل الختمة يجد «جزء 7»', (await A.page.getByRole('button', { name: 'الجزء 7', exact: true }).count()) === 1);

  // 4) الرابط القديم من خارج الموقع + التحديث المباشر
  {
    const { ctx, page } = await ctxFor(browser, 390);
    await page.goto(`${SITE}/k/koldperson1`);
    await page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    const t1 = await page.locator('.khatma-page').innerText();
    await page.reload();
    await page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
    const t2 = await page.locator('.khatma-page').innerText();
    check('V3-4', 'الرابط القديم يفتح الختمة الجماعية مع سياق الإهداء، ويعمل بعد التحديث', /الختمة القرآنية الجماعية/.test(t1) && /وصلتَ من رابط إهداء/.test(t1) && /الختمة القرآنية الجماعية/.test(t2));
    await ctx.close();
  }

  // 5) المشاركة من بطاقتي متوفيين مختلفين: الرابط نفسه، ولا ختمة جديدة
  {
    const before = await countKhatmas();
    const texts: string[] = [];
    for (const key of ['o70', 'o87']) {
      await OWN.page.goto(`${SITE}/r/${key}`);
      await OWN.page.waitForTimeout(3500);
      const card = OWN.page.locator(`#grave-card-${key}`);
      await card.getByRole('button', { name: /ختمة القرآن الكريم/ }).click({ timeout: 15000 });
      await OWN.page.getByText('دعوة للختمة القرآنية الجماعية').waitFor({ timeout: 20000 });
      await OWN.page.locator('img[alt="بطاقة الذكرى"]').waitFor({ timeout: 20000 });
      texts.push(await OWN.page.locator('textarea').inputValue());
      if (key === 'o70') await OWN.page.screenshot({ path: path.join(OUT, 'share-card-1280.png') });
      if (key === 'o70') check('M-push0', 'نافذة دعوة الختمة لا تحوي زر إشعار الذكرى', (await OWN.page.getByRole('button', { name: 'إشعار للعائلة بموعد الذكرى' }).count()) === 0);
      await OWN.page.getByRole('button', { name: 'إغلاق' }).first().click();
    }
    const links = texts.map((t) => (t.match(/https?:\/\/\S+/g) || []).join(' '));
    check('V3-2', 'بطاقتا متوفيين مختلفين تؤديان إلى الرابط نفسه /k', links.every((l) => l === 'https://alfardanfamily.com/k') && /فقيدنا العزيز/.test(texts[0]), links.join(' | '));
    check('V3-3', 'المشاركة لا تنشئ ختمة فردية', (await countKhatmas()) === before);
  }

  // 5ب) إشعار العائلة بموعد الذكرى من بطاقة المتوفى (المالك فقط، مرة في اليوم)
  {
    const d = new Date();
    const id = `memorial-o70-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    await OWN.page.goto(`${SITE}/r/o70`);
    await OWN.page.waitForTimeout(3500);
    await OWN.page.locator('#grave-card-o70').getByRole('button', { name: /مشاركة الذكرى في واتساب/ }).click({ timeout: 15000 });
    const btn = OWN.page.getByRole('button', { name: 'إشعار للعائلة بموعد الذكرى' });
    await btn.waitFor({ timeout: 20000 });
    await btn.click();
    await OWN.page.getByText('أُرسل إشعار الذكرى للعائلة اليوم').waitFor({ timeout: 20000 });
    await OWN.page.screenshot({ path: path.join(OUT, 'memorial-push-1280.png') });
    const nd: any = await (await fetch(`${FSB}/notifications/${id}`, { headers: bypass })).json();
    check('M-push1', 'إشعار الذكرى: يُحفظ برابط بطاقة المتوفى وعنوان الذكرى', /ذكرى|الذكرى/.test(nd.fields?.title?.stringValue || '') && nd.fields?.url?.stringValue === '/r/o70', nd.fields?.title?.stringValue || 'لا مستند');
    await OWN.page.getByRole('button', { name: 'إغلاق' }).first().click();
    await OWN.page.locator('#grave-card-o70').getByRole('button', { name: /مشاركة الذكرى في واتساب/ }).click({ timeout: 15000 });
    await OWN.page.getByText('أُرسل إشعار الذكرى للعائلة اليوم').waitFor({ timeout: 20000 });
    check('M-push2', 'بعد إعادة الفتح في اليوم نفسه: لا إرسال ثانٍ', (await OWN.page.getByRole('button', { name: 'إشعار للعائلة بموعد الذكرى' }).count()) === 0);
    await OWN.page.getByRole('button', { name: 'إغلاق' }).first().click();
  }

  // 6) الاكتمال (الحقيقة) والأرشيف وعدم البدء التلقائي ثم الختمة التالية بالرابط نفسه
  const allBut604 = Array.from({ length: SEG_COUNT }, (_, i) => i).filter((i) => !segsOfPage(604).includes(i));
  await commitSegs('collective', 1, allBut604);
  await put('khatmas/collective', { sg: sgOf(allBut604) }, ['sg']);
  await A.page.waitForTimeout(1500);
  await A.page.locator('button[aria-label^="الجزء 30:"]').click();
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز المتبقي واقرأ/ }).click();
  await A.page.locator('.khatma-reader').waitFor();
  await A.page.getByRole('button', { name: 'أتممتُ القراءة' }).last().click();
  await A.page.getByRole('button', { name: 'نعم، قرأت كل ما حجزته' }).click();
  await A.page.getByText('بانتظار بدء الختمة الجماعية التالية').waitFor({ timeout: 20000 });
  const md = await getMain('collective');
  check('V3-7', 'اكتمال الختمة الجماعية: الدعاء والشكر والحفظ في السجل', md.status.stringValue === 'done' && md.hist.arrayValue.values.length === 1 && (await A.page.getByText('شكراً لكل من شارك').count()) === 1);
  await A.page.waitForTimeout(2000);
  check('V3-8', 'لا تبدأ ختمة جديدة تلقائياً', (await getMain('collective')).round.integerValue === '1' && (await A.page.getByRole('button', { name: 'بدء ختمة جديدة' }).count()) === 0);
  await A.page.screenshot({ path: path.join(OUT, 'done-waiting-390.png'), fullPage: true });
  await OWN.page.goto(`${SITE}/k`);
  await OWN.page.getByRole('button', { name: 'بدء ختمة جديدة' }).first().click({ timeout: 30000 });
  await OWN.page.getByText('الختمة رقم 2').first().waitFor({ timeout: 20000 });
  check('V3-9', 'الختمة التالية من المشرف برقم 2 والرابط ثابت /k', OWN.page.url().endsWith('/k') && (await getMain('collective')).round.integerValue === '2');
  check('V3-hist', 'سجل الختمات المكتملة يظهر', (await OWN.page.getByText('سجل الختمات السابقة').count()) === 1);
  await OWN.page.screenshot({ path: path.join(OUT, 'admin-1280.png'), fullPage: true });

  // 7) سجل الراحلين وخريطة المقابر لم يتأثرا
  {
    const { ctx, page } = await ctxFor(browser, 360);
    await page.goto(`${SITE}/r/o70`);
    await page.getByRole('button', { name: 'الختمات القرآنية' }).waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    const [a, b] = (await page.evaluate(`(() => ['خريطة المقابر', 'الختمات القرآنية'].map((t) => { const el = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === t); const r = el.getBoundingClientRect(); return { y: r.y, h: r.height, w: r.width }; }))()`)) as any[];
    const hasSearch = (await page.getByPlaceholder(/ابحث/).count()) > 0;
    await page.getByRole('button', { name: 'خريطة المقابر' }).click();
    await page.waitForTimeout(1200);
    check('V3-14', 'سجل الراحلين: الزران في سطر واحد، والبحث والخريطة يعملان', Math.abs(a.y - b.y) < 2 && Math.abs(a.h - b.h) < 2 && hasSearch && (await page.getByText(/الخريطة/).count()) > 0);
    await ctx.close();
  }

  // 8) أربع لقطات أساسية + فحص التجاوب
  let ovOk = true;
  for (const [w, dark] of [[390, false], [390, true], [1280, false], [1280, true]] as const) {
    const { ctx, page, errs } = await ctxFor(browser, w, dark, w < 800 ? 2 : 1);
    await page.goto(`${SITE}/k`);
    await page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    if ((await overflow(page)) > 0 || errs.length) ovOk = false;
    await page.screenshot({ path: path.join(OUT, `collective-${w}${dark ? '-dark' : ''}.png`), fullPage: w > 800 });
    await ctx.close();
  }
  check('V3-resp', 'الهاتف والكمبيوتر بالوضعين: بلا تمرير أفقي ولا أخطاء', ovOk);
  check('iso', 'لا اتصال بقاعدة الإنتاج', prodHits.size === 0, [...prodHits].join(','));

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'collective-report.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(`\nالنتيجة: ${results.length - failed.length} ناجح، ${failed.length} فاشل`);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => {
  console.error('خطأ في التشغيل:', e);
  fs.writeFileSync(path.join(OUT, 'collective-report.json'), JSON.stringify(results, null, 2));
  process.exit(2);
});
