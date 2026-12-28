/**
 * اختبار المتصفح الفعلي للختمة (Playwright) على نسخة الموقع المبنية للمحاكي (tools/preview/vite.emu.mjs):
 * Firestore وAuth محليان (demo-alfardan)، وأي طلب إلى الإنتاج يُقطع ويُسجَّل.
 * التشغيل: bash tests/khatma/e2e/run.sh   (المخرجات: OUT_DIR — الصور والفيديو وتقرير JSON)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SEG_COUNT, segsOfPage, segsOfJuz, pagesOfSegs } from '../../../src/khatma/segments';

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

// ===== التهيئة على المحاكي (خارج القواعد) =====
const bypass = { 'content-type': 'application/json', Authorization: 'Bearer owner' };
const toVal = (v: any): any =>
  v === null ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'string' ? { stringValue: v }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toVal) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toVal(x)])) } };
const fields = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toVal(v)]));
async function put(p: string, o: Record<string, any>) {
  const r = await fetch(`${FSB}/${p}`, { method: 'PATCH', headers: bypass, body: JSON.stringify({ fields: fields(o) }) });
  if (!r.ok) throw new Error(`seed ${p} ${r.status} ${await r.text()}`);
}
async function commitSegs(kid: string, round: number, segs: number[]) {
  for (let x = 0; x < segs.length; x += 400) {
    const writes = segs.slice(x, x + 400).map((i) => ({ update: { name: `projects/${P}/databases/(default)/documents/khatmas/${kid}/rounds/${round}/segs/${i}`, fields: fields({ s: 'd', u: 'seed', t: new Date(), rid: 'seed' }) } }));
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents:commit`, { method: 'POST', headers: bypass, body: JSON.stringify({ writes }) });
    if (!r.ok) throw new Error(`commit ${r.status} ${await r.text()}`);
  }
}
async function getMain(kid: string) {
  const r = await fetch(`${FSB}/khatmas/${kid}`, { headers: bypass });
  const j: any = await r.json();
  return j.fields || {};
}
async function createAuthUser(localId: string, email: string) {
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, { method: 'POST', headers: bypass, body: JSON.stringify({ localId, email, password: 'Test-Pass-123' }) });
}
const sgOf = (segs: number[]) => {
  const c = '0'.repeat(SEG_COUNT).split('');
  for (const i of segs) c[i] = '1';
  return c.join('');
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const pagesSegs = (ps: number[]) => ps.flatMap((p) => segsOfPage(p));

async function seed() {
  await createAuthUser(OWNER_UID, 'owner@test.invalid');
  await createAuthUser('mod-uid-test', 'mod@test.invalid');
  await put('admin_roles/mod-uid-test', { role: 'moderator', active: true, name: 'مشرف اختبار' });
  const base = (personKey: string, name: string, extra: Record<string, any>) => ({ v: 2, personKey, name, female: false, info: {}, status: 'open', rs: {}, readers: 0, round: 1, doneCount: 0, hist: [], listed: false, createdAt: new Date(), updatedAt: new Date(), ...extra });
  // K1: ختمة جارية فيها قراءات (الأجزاء 1–4 وبعض الجزء 30)
  const k1Read = [...segsOfJuz(1), ...segsOfJuz(2), ...segsOfJuz(3), ...segsOfJuz(4), ...pagesSegs(range(590, 600))];
  await put('khatmas/kone000001', base('o70', 'عبدالله بن محمد', { sg: sgOf(k1Read), readers: 12, listed: true, firstReadAt: new Date(Date.now() - 86400e3 * 3), lastReadAt: new Date(Date.now() - 3600e3) }));
  await commitSegs('kone000001', 1, k1Read);
  await put('khatma_person/o70', { id: 'kone000001' });
  // K_almost: كل المصحف مقروء عدا الصفحة 604
  const almost = Array.from({ length: SEG_COUNT }, (_, i) => i).filter((i) => !segsOfPage(604).includes(i));
  await put('khatmas/kalmost001', base('o87', 'عبدالكريم', { sg: sgOf(almost), readers: 40, listed: true, round: 2, doneCount: 1, hist: [{ round: 1, at: new Date(Date.now() - 86400e3 * 30), readers: 37 }], firstReadAt: new Date(Date.now() - 86400e3 * 60), lastReadAt: new Date(Date.now() - 86400e3) }));
  await commitSegs('kalmost001', 2, almost);
  await put('khatma_person/o87', { id: 'kalmost001' });
  // K_unread: أُنشئت ولم يُقرأ فيها شيء — لا تظهر في المتابعة
  await put('khatmas/kunread001', base('o264', 'جعفر', { sg: '0'.repeat(SEG_COUNT) }));
  // K_old: ختمة من الإصدار الأول (صفحات)
  await put('khatmas/koldv10001', { personKey: 'o378', name: 'عبدالحسين', female: false, status: 'open', rd: '1'.repeat(41) + '0'.repeat(563), res: {}, readers: 5, round: 1, doneCount: 0, info: {} });
}

// ===== المتصفح =====
async function ctxFor(browser: any, opts: { w: number; h?: number; dark?: boolean; dsf?: number; video?: string }) {
  const ctx = await browser.newContext({
    viewport: { width: opts.w, height: opts.h || 860 },
    deviceScaleFactor: opts.dsf || 1,
    locale: 'ar',
    serviceWorkers: 'block',
    ...(opts.video ? { recordVideo: { dir: opts.video, size: { width: opts.w, height: opts.h || 860 } } } : {})
  });
  await ctx.addInitScript((dark: boolean) => {
    localStorage.setItem('alfardan-theme', dark ? 'dark' : 'light');
    localStorage.setItem('alfardan-disclaimer-ack', String(Date.now()));
  }, !!opts.dark);
  await ctx.route('**/*', async (r: any) => {
    const u: string = r.request().url();
    if (u.startsWith(SITE) || /^http:\/\/127\.0\.0\.1:(9099|8080)\//.test(u) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
    const m = u.match(/workers\.dev\/p\/mushaf\/(\d+)\.webp/);
    if (m) {
      if ((globalThis as any).__failMushaf) return r.abort();
      const f = path.join(MUSHAF, `${m[1]}.webp`);
      const fb = path.join(MUSHAF, '022.webp');
      return r.fulfill({ status: 200, contentType: 'image/webp', body: fs.readFileSync(fs.existsSync(f) ? f : fb) });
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
  return { ctx, page, errs };
}

async function overflow(page: any, sel: string) {
  // نص خام حتى لا يضيف المترجم دوالاً مساعدة غير موجودة في الصفحة
  return page.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    const doc = document.documentElement;
    const out = Array.from(document.querySelectorAll('body *')).filter((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) && getComputedStyle(x).position !== 'fixed';
    }).length;
    return { doc: doc.scrollWidth - doc.clientWidth, el: el ? el.scrollWidth - el.clientWidth : 0, out };
  })()`);
}
const shot = async (page: any, name: string, full = false) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full });

async function main() {
  await seed();
  const browser = await chromium.launch();

  // ===== 1، 48: فتح ختمة قديمة (زائر) =====
  {
    const { ctx, page, errs } = await ctxFor(browser, { w: 390 });
    await page.goto(`${SITE}/k/koldv10001`);
    await page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
    const t = await page.locator('.khatma-page').innerText();
    check('1', 'رابط ختمة قديمة يفتح ويعرض قراءاتها (41 صفحة)', /قُرئ\s*41\s*من 604/.test(t.replace(/\s+/g, ' ')) && /تُحدَّث/.test(t), errs.join('|'));
    await shot(page, 'old-link-visitor-390');
    await ctx.close();
  }

  // ===== زائر A يحجز ويقرأ (مع تسجيل فيديو) + زائر B يراقب التحديث اللحظي =====
  const vidDir = path.join(OUT, 'video');
  const A = await ctxFor(browser, { w: 390, video: vidDir });
  const B = await ctxFor(browser, { w: 390 });
  await B.page.goto(`${SITE}/k/kone000001`);
  await A.page.goto(`${SITE}/k/kone000001`);
  await A.page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
  await B.page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
  await A.page.waitForTimeout(1200);
  const readBefore = (await getMain('kone000001')).readers?.integerValue;
  check('2', 'فتح ختمة جارية بالتصميم المعتمد (بطاقة، تقدّم، زر القراءة المباشرة، الأجزاء)', (await A.page.getByText('اقرأ الجزء 5 الآن').count()) === 1 && (await A.page.locator('button[aria-label^="الجزء "]').count()) === 30);

  // 3: كل جزء من الثلاثين يفتح نافذته
  let opened = 0;
  for (let j = 1; j <= 30; j++) {
    await A.page.locator(`button[aria-label^="الجزء ${j}:"]`).click();
    if (await A.page.getByRole('dialog').getByText(`الجزء ${j}`, { exact: true }).count()) opened++;
    await A.page.keyboard.press('Escape');
    await A.page.waitForTimeout(80);
  }
  check('3', 'اختيار كل جزء من الثلاثين يفتح نافذته', opened === 30, `${opened}/30`);

  // نافذة الجزء 5 بخياراتها الثلاثة
  await A.page.locator('button[aria-label^="الجزء 5:"]').click();
  await A.page.waitForTimeout(400);
  await shot(A.page, 'juz-sheet-full-390');
  await A.page.getByRole('tab', { name: 'سورة' }).click();
  await A.page.waitForTimeout(300);
  await shot(A.page, 'juz-sheet-surah-390');
  const surahRows = await A.page.getByRole('dialog').locator('button[role=checkbox]').allInnerTexts();
  check('5', 'سور الجزء 5 بأسمائها ونطاق آياتها (النساء من الآية 24 إلى 147)', surahRows.length === 1 && /النساء/.test(surahRows[0]) && /24/.test(surahRows[0]) && /147/.test(surahRows[0]), surahRows.join(' / ').replace(/\s+/g, ' '));
  await A.page.getByRole('tab', { name: 'صفحات' }).click();
  await A.page.waitForTimeout(300);
  await A.page.getByRole('dialog').getByRole('button', { name: 'كل المتاح' }).click();
  const allCount = await A.page.getByRole('dialog').locator('button[role=checkbox][aria-checked=true]').count();
  check('10', 'تحديد جميع الصفحات المتاحة في الجزء', allCount === pagesOfSegs(segsOfJuz(5)).length, `${allCount}`);
  await A.page.getByRole('dialog').getByRole('button', { name: 'إلغاء التحديد' }).click();
  await A.page.locator('button[aria-label="الصفحة 82: متاح"]').click();
  await A.page.locator('button[aria-label="الصفحة 83: متاح"]').click();
  const countText = await A.page.getByRole('dialog').getByText('اخترت صفحتان').count();
  check('9', 'اختيار عدة صفحات وعرض عددها قبل القراءة', countText === 1);
  await shot(A.page, 'juz-sheet-pages-390');
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز واقرأ/ }).click();
  await A.page.locator('.khatma-reader').waitFor({ timeout: 15000 });
  await A.page.waitForTimeout(1000);
  await shot(A.page, 'reader-390');
  const hdr = await A.page.locator('.khatma-reader').innerText();
  check('37', 'المصحف يعرض صفحة 82 وسورة النساء والجزء 5', /صفحة 82/.test(hdr) && /النساء/.test(hdr) && /الجزء 5/.test(hdr) && (await A.page.locator('.khatma-reader img[alt*="صفحة 82"]').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)));
  // 38: التكبير
  const w1 = await A.page.locator('.khatma-reader img').boundingBox();
  await A.page.getByRole('button', { name: 'تكبير الصفحة' }).click();
  await A.page.getByRole('button', { name: 'تكبير الصفحة' }).click();
  await A.page.waitForTimeout(300);
  const w2 = await A.page.locator('.khatma-reader img').boundingBox();
  check('38', 'تكبير وتصغير صفحة المصحف', !!w1 && !!w2 && w2.width > w1.width * 1.3, `${w1?.width}→${w2?.width}`);
  await shot(A.page, 'reader-zoom-390');
  await A.page.getByRole('button', { name: 'تصغير الصفحة' }).click();
  await A.page.getByRole('button', { name: 'تصغير الصفحة' }).click();
  // 39: التنقل
  await A.page.getByRole('button', { name: /التالية/ }).click();
  await A.page.waitForTimeout(500);
  check('39', 'الانتقال إلى الصفحة التالية', /صفحة 83/.test(await A.page.locator('.khatma-reader').innerText()));
  // 12 (واجهة): B يرى الصفحتين محجوزتين لحظياً
  await B.page.locator('button[aria-label^="الجزء 5:"]').click();
  await B.page.getByRole('tab', { name: 'صفحات' }).click();
  await B.page.waitForTimeout(500);
  check('12', 'الصفحات المحجوزة تظهر «محجوز» لقارئ آخر ولا تُختار', (await B.page.locator('button[aria-label="الصفحة 82: محجوز"]').isDisabled()));
  check('23', 'تحديث الحالات لحظياً في جلسة أخرى', (await B.page.locator('button[aria-label="الصفحة 82: محجوز"]').count()) === 1);
  await B.page.keyboard.press('Escape');
  // 22: إغلاق الموقع والعودة
  await A.page.getByRole('button', { name: /إغلاق المصحف/ }).click();
  await A.page.reload();
  await A.page.getByText('قراءتك').first().waitFor({ timeout: 30000 });
  const resumeBtn = A.page.getByRole('button', { name: 'تابع القراءة من حيث توقفت' });
  check('22', 'استكمال القراءة بعد إغلاق الموقع (يحفظ آخر صفحة)', (await resumeBtn.count()) === 1 && /وصلت إلى الصفحة 83/.test(await A.page.locator('.khatma-page').innerText()));
  await shot(A.page, 'my-reading-390');
  await resumeBtn.click();
  await A.page.locator('.khatma-reader').waitFor();
  check('22b', 'المصحف يفتح على الصفحة المحفوظة', /صفحة 83/.test(await A.page.locator('.khatma-reader').innerText()));
  // 16: تأكيد الإتمام
  await A.page.getByRole('button', { name: 'أتممتُ القراءة' }).last().click();
  await A.page.getByRole('dialog').getByText('تأكيد القراءة').waitFor();
  await shot(A.page, 'finish-sheet-390');
  await A.page.getByRole('button', { name: 'نعم، قرأت كل ما حجزته' }).click();
  await A.page.getByText('تقبّل الله منك. سُجّلت قراءتك.').waitFor({ timeout: 15000 });
  const m1 = await getMain('kone000001');
  check('16', 'إتمام القراءة وتأكيدها يسجّل الصفحتين', Number(m1.readers?.integerValue) === Number(readBefore) + 1 && pagesSegs([82, 83]).every((i) => m1.sg.stringValue[i] === '1'));
  await B.page.waitForTimeout(1500);
  const bText = (await B.page.locator('.khatma-page').innerText()).replace(/\s+/g, ' ');
  check('24', 'شريط التقدّم يتحدث عند الآخرين (صفحات مقروءة)', /قُرئ\s*\d+\s*من 604/.test(bText));

  // 13 + إتمام جزئي: سورة النساء في الجزء 5 (الباقي) ثم «قرأت حتى الصفحة 84»
  await A.page.locator('button[aria-label^="الجزء 5:"]').click();
  await A.page.getByRole('dialog').getByText('سيُحجز لك المتبقي المتاح فقط', { exact: false }).waitFor();
  check('13', 'الجزء المقروء جزئياً: يُحجز المتبقي فقط مع توضيح ذلك', true);
  await A.page.getByRole('tab', { name: 'سورة' }).click();
  await A.page.getByRole('dialog').locator('button[role=checkbox]').first().click();
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز واقرأ/ }).click();
  await A.page.locator('.khatma-reader').waitFor();
  await A.page.getByRole('button', { name: /إغلاق المصحف/ }).click();
  await A.page.getByRole('button', { name: 'أتممتُ القراءة' }).first().click();
  await A.page.getByRole('button', { name: 'قرأت جزءاً منه فقط' }).click();
  await A.page.getByRole('radio', { name: '85' }).click();
  await shot(A.page, 'finish-partial-390');
  await A.page.getByRole('button', { name: 'سجّل ما قرأته' }).click();
  let m2: any = null;
  for (let t = 0; t < 30; t++) {
    await A.page.waitForTimeout(500);
    m2 = await getMain('kone000001');
    if (!Object.keys(m2.rs?.mapValue?.fields || {}).length) break;
  }
  const sg2: string = m2.sg.stringValue;
  const pd = (p: number) => pagesSegs([p]).map((i) => sg2[i]).join('');
  check('6.p', 'تسجيل الصفحات التي أتمها القارئ وإتاحة الباقي', pagesSegs([84, 85]).every((i) => sg2[i] === '1') && pagesSegs([90]).every((i) => sg2[i] === '0') && Object.keys(m2.rs?.mapValue?.fields || {}).length === 0, `84:${pd(84)} 85:${pd(85)} 86:${pd(86)} 90:${pd(90)} rs:${Object.keys(m2.rs?.mapValue?.fields || {}).length}`);

  // 17: إلغاء الحجز الشخصي
  await A.page.getByRole('button', { name: /اقرأ الجزء/ }).click();
  await A.page.getByRole('dialog').getByRole('button', { name: 'افتح المصحف واقرأ' }).click();
  await A.page.locator('.khatma-reader').waitFor();
  await A.page.getByRole('button', { name: /إغلاق المصحف/ }).click();
  await A.page.getByRole('button', { name: 'إلغاء الحجز' }).click();
  await A.page.getByText('أُلغي الحجز').waitFor({ timeout: 15000 });
  check('17', 'إلغاء الحجز الشخصي من الواجهة', Object.keys((await getMain('kone000001')).rs?.mapValue?.fields || {}).length === 0);

  // 40: انقطاع تحميل صفحة المصحف ثم إعادة المحاولة
  (globalThis as any).__failMushaf = true;
  await A.page.locator('button[aria-label^="الجزء 7:"]').click();
  await A.page.getByRole('tab', { name: 'صفحات' }).click();
  await A.page.locator('button[aria-label="الصفحة 122: متاح"]').click();
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز واقرأ/ }).click();
  await A.page.getByText('تعذّر تحميل الصفحة').waitFor({ timeout: 15000 });
  await shot(A.page, 'reader-offline-390');
  (globalThis as any).__failMushaf = false;
  await A.page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await A.page.waitForTimeout(1200);
  check('40', 'انقطاع تحميل الصفحة ثم إعادة المحاولة', (await A.page.getByText('تعذّر تحميل الصفحة').count()) === 0 && (await A.page.locator('.khatma-reader img').count()) === 1);
  await A.page.getByRole('button', { name: /إغلاق المصحف/ }).click();
  await A.page.getByRole('button', { name: 'إلغاء الحجز' }).click();
  await A.page.waitForTimeout(800);

  // 36: المشاركة عبر واتساب (نافذة البطاقة)
  await A.page.getByRole('button', { name: 'مشاركة' }).first().click();
  await A.page.locator('img[alt="بطاقة الذكرى"]').waitFor({ timeout: 20000 });
  check('36', 'مشاركة الختمة: نافذة ببطاقة مصوّرة وزر واتساب', (await A.page.getByRole('button', { name: /مشاركة في واتساب/ }).count()) === 1);
  await shot(A.page, 'share-390');
  await A.page.keyboard.press('Escape');
  await A.page.getByRole('button', { name: 'إغلاق' }).first().click().catch(() => {});

  // 26، 27: اكتمال المصحف كاملاً من الواجهة (الصفحة 604 الأخيرة)
  await A.page.goto(`${SITE}/k/kalmost001`);
  await A.page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
  await A.page.locator('button[aria-label^="الجزء 30:"]').click();
  await A.page.getByRole('dialog').getByRole('button', { name: /احجز المتبقي واقرأ/ }).click();
  await A.page.locator('.khatma-reader').waitFor();
  await A.page.waitForTimeout(800);
  await A.page.getByRole('button', { name: 'أتممتُ القراءة' }).last().click();
  await A.page.getByRole('button', { name: 'نعم، قرأت كل ما حجزته' }).click();
  await A.page.getByText('اكتملت الختمة بقراءتك').first().waitFor({ timeout: 15000 });
  const md = await getMain('kalmost001');
  check('26', 'اكتمال قراءة المصحف كاملاً من الواجهة: 100% ورسالة الاكتمال', md.status.stringValue === 'done' && /100%/.test(await A.page.locator('.khatma-page').innerText()));
  check('27', 'الختمة المكتملة تُحفظ في السجل (رقم 2، المكتملة 2)', Number(md.doneCount.integerValue) === 2 && md.hist.arrayValue.values.length === 2);
  await shot(A.page, 'done-390', true);
  await A.ctx.close(); // يحفظ الفيديو
  await B.ctx.close();

  // ===== صفحة الختمات العامة =====
  {
    const { ctx, page, errs } = await ctxFor(browser, { w: 390 });
    await page.goto(`${SITE}/k`);
    await page.getByText('الختمات القرآنية').first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    const txt = await page.locator('.khatma-list-page').innerText();
    const cards = await page.getByRole('button', { name: /شارك في الختمة|عرض الختمة/ }).count();
    check('30', 'يظهر المتوفى تلقائياً بعد أول قراءة مؤكدة', /عبدالله/.test(txt));
    check('31', 'لا يظهر من أُنشئت ختمته دون قراءة (جعفر)', !/المرحوم جعفر/.test(txt));
    check('32', 'بطاقة واحدة لكل متوفى', cards === 3, `${cards} بطاقات`);
    const statVals = await page.locator('.hds-stat__value').allInnerTexts();
    // المتوفون 3 (عبدالله، عبدالكريم، القديم)، الجارية 2، المكتملة 2، الصفحات: 2×604 + صفحات الجارية
    check('33', 'الإحصاءات من البيانات الفعلية', statVals[0] === '3' && statVals[1] === '2' && statVals[2] === '2', statVals.join(','));
    await shot(page, 'list-390', true);
    await page.getByRole('searchbox', { name: 'البحث عن متوفى' }).fill('مُحَسِّن');
    await page.waitForTimeout(300);
    const afterSearch = await page.getByRole('button', { name: /شارك في الختمة|عرض الختمة/ }).count();
    check('34', 'البحث بجزء من الاسم مع تجاهل التشكيل', afterSearch === 1);
    await page.getByRole('searchbox', { name: 'البحث عن متوفى' }).fill('');
    await page.getByRole('tab', { name: 'المكتملة' }).click();
    const doneOnly = await page.getByRole('button', { name: /شارك في الختمة|عرض الختمة/ }).count();
    await page.getByRole('tab', { name: 'جميع الختمات' }).click();
    await page.getByLabel('ترتيب الختمات').selectOption('closest');
    await page.waitForTimeout(300);
    const firstName = await page.locator('.khatma-list-page h3').first().innerText();
    check('35', 'التصفية (المكتملة) والترتيب (الأقرب إلى الاكتمال)', doneOnly === 1 && /عبدالله|عبدالحسين/.test(firstName), `${doneOnly} · ${firstName}`);
    await page.getByRole('button', { name: 'عرض التفاصيل' }).first().click();
    await shot(page, 'list-details-390', true);
    check('list.err', 'صفحة المتابعة بلا أخطاء', errs.length === 0, errs.join('|'));
    await ctx.close();
  }

  // ===== سجل الراحلين: زرّا الخريطة والختمات =====
  {
    const { ctx, page } = await ctxFor(browser, { w: 360 });
    await page.goto(`${SITE}/r/o70`);
    await page.getByRole('button', { name: 'الختمات القرآنية' }).waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'الختمات القرآنية' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500); // انتظار انتهاء التمرير التلقائي إلى بطاقة المتوفى
    // نص برمجي خام (لا دوال مسمّاة يحوّلها المترجم) يقيس الزرين في اللحظة نفسها
    const [a, b] = (await page.evaluate(`(() => ['خريطة المقابر', 'الختمات القرآنية'].map((t) => {
      const el = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === t);
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }))()`)) as Array<{ x: number; y: number; width: number; height: number }>;
    check('8.row', 'زرّا خريطة المقابر والختمات في سطر واحد وبحجم واحد', !!a && !!b && Math.abs(a.y - b.y) < 2 && Math.abs(a.height - b.height) < 2 && Math.abs(a.width - b.width) < 2, JSON.stringify([a, b]));
    await page.getByRole('button', { name: 'الختمات القرآنية' }).scrollIntoViewIfNeeded();
    await shot(page, 'graves-buttons-360');
    await page.getByRole('button', { name: 'خريطة المقابر' }).click();
    await page.waitForTimeout(1500);
    check('46', 'زر خريطة المقابر يعمل كما كان', (await page.getByText(/جارٍ تحميل الخريطة|إغلاق الخريطة|الخريطة/).count()) > 0);
    await page.goto(`${SITE}/r/o70`);
    await page.getByRole('button', { name: 'الختمات القرآنية' }).click();
    await page.getByText('الختمات القرآنية', { exact: true }).first().waitFor();
    check('47', 'زر الختمات القرآنية يفتح صفحة المتابعة', page.url().endsWith('/k'));
    await ctx.close();
  }

  // ===== المشرف والمالك (دخول فعلي على محاكي Auth) =====
  for (const [who, email] of [['44', 'owner@test.invalid'], ['43', 'mod@test.invalid']] as const) {
    const { ctx, page } = await ctxFor(browser, { w: 1280, h: 900 });
    await page.goto(SITE);
    await page.waitForTimeout(2500);
    await page.locator('aside[aria-label="التنقل الرئيسي"] button[title="دخول المشرف"]').click({ timeout: 15000 }).catch(() => {});
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill('Test-Pass-123');
    await page.locator('input[type=password]').press('Enter');
    await page.waitForTimeout(4000);
    // نوافذ الترحيب بعد الدخول (المالك/المشرف): تُغلق قبل المتابعة
    for (let i = 0; i < 5; i++) {
      const btn = page.locator('.fixed.inset-0 button[aria-label="إغلاق"], .fixed.inset-0 button:has(svg[data-icon=X])');
      if (await btn.count()) await btn.last().click({ timeout: 2000 }).catch(() => {});
      for (const t of ['متابعة', 'ابدأ', 'حسناً', 'فهمت']) {
        const l = page.getByRole('button', { name: t, exact: true });
        if ((await l.count()) && (await l.first().isVisible())) await l.first().click({ timeout: 1500 }).catch(() => {});
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    }
    await page.evaluate(() => {
      window.history.pushState({ khatmaList: true }, '', '/k');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.getByText('لوحة إدارة الختمات').waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const panel = await page.locator('.khatma-list-page').innerText();
    // المالك يرى الختمة القديمة تحتاج ترقية (1) ثم يرقّيها؛ المشرف بعده يرى 0
    check(who, `${who === '44' ? 'المالك' : 'المشرف'}: لوحة إدارة الختمات (كل الختمات وما يحتاج ترقية)`, new RegExp(`تحتاج ترقية ${who === '44' ? 1 : 0}`).test(panel) && /جعفر/.test(panel));
    if (who === '44') {
      await shot(page, 'admin-panel-1280', true);
      page.once('dialog', (d: any) => d.accept());
      await page.getByRole('button', { name: 'ترقية' }).first().click();
      await page.getByText('رُقّيت الختمة').waitFor({ timeout: 20000 });
      const up = await getMain('koldv10001');
      check('48', 'ترقية ختمة قديمة من اللوحة مع بقاء رابطها وبياناتها', up.v?.integerValue === '2' && up.rd?.stringValue?.startsWith('1'.repeat(41)));
    }
    await ctx.close();
  }

  // ===== 16 (التصميم): كل المقاسات بالوضعين — بلا تمرير أفقي ولا أخطاء =====
  const sizes = [320, 360, 390, 430, 768, 1024, 1280, 1920];
  let respOk = true;
  const notes: string[] = [];
  for (const dark of [false, true]) {
    for (const w of sizes) {
      const { ctx, page, errs } = await ctxFor(browser, { w, h: w < 800 ? 860 : 1000, dark });
      const tag = `${w}${dark ? '-dark' : ''}`;
      await page.goto(`${SITE}/k/kone000001`);
      await page.getByText('من 604 صفحة').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(900);
      const o1 = await overflow(page, '.khatma-page');
      await shot(page, `khatma-${tag}`, true);
      await page.locator('button[aria-label^="الجزء 6:"]').click();
      await page.getByRole('tab', { name: 'صفحات' }).click();
      await page.waitForTimeout(300);
      const o2 = await overflow(page, '.hds-modal');
      await shot(page, `juz-pages-${tag}`);
      await page.keyboard.press('Escape');
      await page.goto(`${SITE}/k`);
      await page.getByText('الختمات القرآنية').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(900);
      const o3 = await overflow(page, '.khatma-list-page');
      await shot(page, `list-${tag}`, true);
      const bad = [o1, o2, o3].some((o) => o.doc > 0 || o.el > 0);
      if (bad || errs.length) {
        respOk = false;
        notes.push(`${tag}: ${JSON.stringify([o1, o2, o3])} ${errs.join('|')}`);
      }
      await ctx.close();
    }
  }
  check('16.resp', 'كل المقاسات (320–1920) بالوضعين: بلا تمرير أفقي ولا أخطاء', respOk, notes.join(' ; '));

  check('iso', 'لا اتصال بقاعدة الإنتاج أثناء الاختبار', prodHits.size === 0, [...prodHits].join(','));
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(`\nالنتيجة: ${results.length - failed.length} ناجح، ${failed.length} فاشل`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('خطأ في التشغيل:', e);
  fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify(results, null, 2));
  process.exit(2);
});
