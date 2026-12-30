// فحص صفحة «صمّم لوحة شجرة عائلتك» في متصفح حقيقي ببيانات مصطنعة ودون أي اتصال بـ Firebase.
// الاستعمال: node tools/preview/poster.mjs http://127.0.0.1:4300/ /tmp/out
// متغيرات: SIZES="360x780,..."  THEMES="light,dark"  ONLY="views,flow,faces,files"  SCALE=2
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const [, , url, out] = process.argv;
fs.mkdirSync(out, { recursive: true });
const sizes = (process.env.SIZES || '360x780,390x844,768x1024,1440x900,1920x1080').split(',').map((s) => s.split('x').map(Number));
const themes = (process.env.THEMES || 'light,dark').split(',');
const only = (process.env.ONLY || 'views,flow,faces,files').split(',');
const browser = await chromium.launch();
let bad = 0;
const ok = (name, pass, note = '') => { if (!pass) bad++; console.log(pass ? '✅' : '❌', name, note); };

async function context(w, h, theme, { family = true, reduced = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(process.env.SCALE || 1), serviceWorkers: 'block', locale: 'ar', acceptDownloads: true, reducedMotion: reduced ? 'reduce' : 'no-preference', permissions: ['clipboard-read', 'clipboard-write'] });
  const empty = JSON.stringify({ version: 1, generatedAt: '2026-01-01T00:00:00Z', maxUpdatedAt: 0, maxServerTime: null, people: [], meta: null });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    // لا صور ولا نسخ حقيقية في المعاينة، ولا اتصال خارجي سوى خطوط الواجهة
    if (/\/avatars\/|avatars-manifest|fardan_family_tree_backup|original(-document)?\.jpg/.test(u)) return r.abort();
    if (u.includes('tree-snapshot.json')) return r.fulfill({ body: empty, contentType: 'application/json' });
    if (u.startsWith(url) || /^(data|blob):/.test(u) || /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
    return r.abort();
  });
  await ctx.addInitScript(([t, f]) => {
    localStorage.setItem('alfardan-theme', t);
    localStorage.setItem('alfardan-disclaimer-ack', String(Date.now()));
    if (f && !sessionStorage.getItem('locked')) localStorage.setItem('alfardan_family_unlocked', 'true');
  }, [theme, family]);
  return ctx;
}
async function page(ctx, at = url) {
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(String(e).slice(0, 200)));
  await p.goto(at, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1200);
  return p;
}
async function enter(p) {
  await p.locator('aside[aria-label="التنقل الرئيسي"] button[title="الشجرة التفاعلية"]').first().click();
  await p.getByRole('button', { name: 'صمّم لوحة شجرة عائلتك' }).click();
  await p.getByRole('heading', { name: 'صمّم لوحة شجرة عائلتك' }).waitFor();
}
const board = (p) => p.locator('canvas[aria-label^="معاينة "][aria-busy="false"]:visible').first();
const ready = (p) => board(p).waitFor({ timeout: 40000 });
const total = async (p) => Number((await p.locator('[data-total]:visible').first().innerText()).replace(',', ''));
/** يبحث باسم مصطنع ويختار أول نتيجة */
async function me(p, name = 'لؤي بن كمال بن أنور') {
  await p.getByLabel('من أنت؟').fill(name);
  await p.locator('[aria-label="نتائج البحث"] button').first().click();
}
const stage = (p, n) => p.getByRole('tab').nth(n - 1).click();
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.hds-page')].some((e) => e.scrollWidth > e.clientWidth + 1));
const small = (p) => p.evaluate(() => [...document.querySelectorAll('.hds-page button, .hds-page select, .hds-page input:not([type=checkbox])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || e.id).slice(0, 20)));
async function section(name, run) {
  try { await run(); } catch (e) { ok(name, false, String(e).slice(0, 400)); }
}
const link = async (p) => { await stage(p, 3); await p.getByRole('button', { name: 'نسخ رابط اللوحة' }).click(); return p.evaluate(() => navigator.clipboard.readText()); };
const save = async (p, name, file) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 45000 }), p.getByRole('button', { name }).click()]); await d.saveAs(`${out}/${file}`); return d.suggestedFilename(); };

if (only.includes('views'))
  await Promise.all(themes.map(async (theme) => {
    for (const [w, h] of sizes) await section(`${theme} ${w}`, async () => {
      const ctx = await context(w, h, theme);
      const p = await page(ctx);
      await enter(p);
      const shot = async (n, sel) => {
        if (sel) await p.locator(sel).first().scrollIntoViewIfNeeded();
        await p.waitForTimeout(150);
        const s = await small(p);
        ok(`${theme} ${w} مرحلة ${n}`, !(await wide(p)) && !p.errors.length && !s.length, `${p.errors} ${s}`);
        await p.screenshot({ path: `${out}/${theme}-${w}-${n}.png` });
      };
      await p.getByLabel('من أنت؟').fill('لؤي');
      await shot('0');
      await me(p);
      if (w >= 1000) await ready(p);
      await shot('1');
      await stage(p, 2);
      await shot('2');
      if (w < 1000) {
        await p.getByRole('button', { name: 'معاينة', exact: true }).click();
        await p.getByRole('dialog').waitFor();
        await ready(p);
        await p.screenshot({ path: `${out}/${theme}-${w}-full.png` });
        await p.goBack();
        await p.waitForTimeout(300);
        ok(`${theme} ${w} الرجوع يغلق المعاينة ويبقي المرحلة`, (await p.getByRole('dialog').count()) === 0 && (await p.getByRole('tab').nth(1).getAttribute('aria-selected')) === 'true');
      }
      await stage(p, 3);
      await ready(p);
      await p.waitForTimeout(500);
      await shot('3');
      await ctx.close();
    });
  }));

if (only.includes('flow')) await section('المسار', async () => {
  const ctx = await context(1280, 900, 'light');
  const p = await page(ctx);
  await enter(p);
  const results = p.locator('[aria-label="نتائج البحث"] button');
  const seen = {};
  for (const q of ['لؤي كمال أنور', 'لؤي بن كمال بن أنور', ' لؤي  ابن كمال ', 'اياد', 'إياد', 'أياد']) { await p.getByLabel('من أنت؟').fill(q); seen[q] = await results.first().innerText(); }
  ok('البحث: مع «بن» ودونها ومسافات', seen['لؤي كمال أنور'] === seen['لؤي بن كمال بن أنور'] && /لؤي/.test(seen[' لؤي  ابن كمال ']));
  ok('البحث: صور الهمزة', seen['اياد'] === seen['إياد'] && seen['اياد'] === seen['أياد'] && /إياد/.test(seen['اياد']));
  await me(p);
  await ready(p);
  const n1 = await total(p);
  ok('بداية مناسبة لمن اختار اسمه', n1 > 1 && n1 <= 300, String(n1));
  // الجذع يطول ولا يسقط أحد، والاختيار يبقى
  const base = p.locator('#poster-base');
  const count = await base.locator('option').count();
  ok('الجذع يبدأ من أصل العائلة', count > 1 && (await base.evaluate((e) => e.selectedIndex)) === count - 1);
  await base.selectOption({ index: 0 });
  ok('تقصير الجذع يُنقص العدد', (await total(p)) === n1 - (count - 1), String(await total(p)));
  await base.selectOption({ index: count - 1 });
  ok('زيادة أسماء الجذع تُحسب من السعة', (await total(p)) === n1, String(await total(p)));
  if (await p.getByRole('button', { name: /ارفع السعة/ }).count()) await p.getByRole('button', { name: /ارفع السعة/ }).click();
  const n2 = await total(p);
  await stage(p, 2);
  // استبعاد ثم تراجع
  await p.getByRole('button', { name: 'استبعاد' }).first().click();
  const n3 = await total(p);
  await p.getByRole('button', { name: 'تراجع' }).click();
  ok('استبعاد ثم تراجع', n3 < n2 && (await total(p)) === n2, `${n2} ← ${n3}`);
  await p.getByRole('button', { name: 'الشخص فقط' }).first().click();
  const n4 = await total(p);
  await p.getByRole('button', { name: /تخصيص يدوي/ }).first().click();
  ok('الشخص فقط، ثم فتح التخصيص اليدوي', n4 <= n2 && (await p.locator('li li').count()) > 0);
  await stage(p, 1);
  await stage(p, 2);
  ok('التنقل بين المراحل يحفظ الاختيار', (await total(p)) === n4);
  await p.locator('#poster-title').fill('Family عائلتي <b> 1');
  ok('العنوان بحروف يدعمها خط اللوحة', /^ ?عائلتي 1$/.test((await p.locator('#poster-title').inputValue()).trim()), await p.locator('#poster-title').inputValue());
  for (const o of ['rtl', 'ltr']) { await p.locator('#poster-order').selectOption(o); await ready(p); }
  // تجاوز السعة: رفض بلا حذف
  await p.locator('#poster-seats').selectOption('50').catch(() => {});
  await stage(p, 1);
  const tips = p.locator('#poster-tip');
  await tips.selectOption({ index: (await tips.locator('option').count()) - 1 });
  await stage(p, 2);
  const before = await total(p);
  const depth = p.locator('#poster-depth');
  await depth.selectOption({ index: (await depth.locator('option').count()) - 1 });
  ok('أكثر من السعة: رسالة بمقدار الزيادة، ولا حذف', (await p.getByText('لم نغيّر شيئاً من اختياراتك').count()) === 1 && (await total(p)) === before, String(before));
  await p.screenshot({ path: `${out}/refused.png` });
  await p.getByRole('button', { name: /^خذ .* فقط$/ }).click();
  ok('الحل المقترح يُقبل', (await p.getByText('لم نغيّر شيئاً').count()) === 0 && (await total(p)) <= 300, String(await total(p)));
  await stage(p, 3);
  await ready(p);
  // إبراز النسب
  const cv = board(p);
  const box = await cv.boundingBox();
  let hit = false;
  for (let y = 0.25; y < 0.6 && !hit; y += 0.03) for (let x = 0.2; x < 0.8 && !hit; x += 0.05) {
    await cv.click({ position: { x: box.width * x, y: box.height * y }, force: true });
    hit = (await p.locator('canvas.pointer-events-none').count()) === 1;
  }
  await p.waitForTimeout(400);
  ok('ضغط اسم يبرز نسبه', hit);
  await p.screenshot({ path: `${out}/focus.png` });
  await p.goBack();
  await p.waitForTimeout(300);
  ok('الرجوع يعود مرحلة', (await p.getByRole('tab').nth(1).getAttribute('aria-selected')) === 'true');
  await p.goBack(); await p.waitForTimeout(300); await p.goBack(); await p.waitForTimeout(500);
  ok('ثم إلى الشجرة', (await p.getByRole('button', { name: 'صمّم لوحة شجرة عائلتك' }).count()) === 1);
  ok('لا أخطاء', !p.errors.length, String(p.errors));
  await ctx.close();
});

if (only.includes('faces')) await section('الأسماء أو الصور', async () => {
  // صورة مصطنعة مكان كل صورة شخصية، وواحدة لا تُفتح
  for (const [w, h, theme] of [[360, 780, 'light'], [1440, 900, 'dark']]) {
    const ctx = await context(w, h, theme);
    let asked = 0;
    const sent = [];
    // مواضع الصور من لقطة الشجرة، ومحتواها كله مستبدل
    await ctx.route('**/tree-snapshot.json', (r) => r.continue());
    await ctx.route(/\/avatars\/.*\.(jpe?g|png|webp)|\/p\/\w+\//, (r) => (++asked === 2 ? r.abort() : r.fulfill({ contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><path d="M0 0H300V400H0Z" fill="red"/></svg>' })));
    const p = await page(ctx);
    await enter(p);
    await me(p);
    await stage(p, 2);
    asked = 0;
    // قناة الاستماع محاولة اتصال من الموقع نفسه، ومحجوبة هنا
    p.on('request', (r) => r.method() !== 'GET' && !/\/Listen\/channel/.test(r.url()) && sent.push(r.url()));
    const pick = p.locator('#poster-faces');
    await pick.selectOption('1');
    const note = p.getByText(/^ظهرت [1-9]\d* من \d+/);
    await note.waitFor();
    const [some, all] = (await note.innerText()).match(/\d+/g).map(Number);
    ok(`${theme} ${w} الصور، ومن تعذّرت صورته يبقى اسمه`, some === asked - 1 && some > 0 && some < all && !(await wide(p)) && !(await small(p)).length && !p.errors.length, `${some} من ${all}، طُلبت ${asked} ${p.errors}`);
    await p.screenshot({ path: `${out}/faces-${theme}-${w}.png` });
    await stage(p, 3);
    await ready(p);
    await p.waitForTimeout(500);
    const red = () => board(p).evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] < 20 && d[i + 2] < 20) n++; return n; });
    const shown = await red();
    const l = await link(p);
    await stage(p, 2);
    await pick.selectOption('0');
    await stage(p, 3);
    await ready(p);
    await p.waitForTimeout(500);
    ok(`${theme} ${w} الصور في اللوحة، والعودة إلى الأسماء`, shown > 1000 && (await red()) === 0, String(shown));
    ok(`${theme} ${w} لا رفع، ولا صور في الرابط`, l.length < 600 && !sent.length, String(sent));
    await ctx.close();
  }
});

if (only.includes('files')) await section('الملفات', async () => {
  const ctx = await context(1280, 900, 'light');
  const p = await page(ctx);
  await enter(p);
  await me(p);
  const l = (await link(p)).replace('https://alfardanfamily.com/', url);
  fs.writeFileSync(`${out}/link.txt`, l);
  const n = Number(/(\d+) اسماً/.exec(await board(p).getAttribute('aria-label'))[1]);
  ok('الرابط بلا أسماء', !/[\u0600-\u06ff]/.test(Buffer.from(l.split('=')[1], 'base64url').toString()), `${l.length} حرفاً`);
  await ready(p);
  await p.getByLabel('إظهار الرمز على اللوحة').check();
  await p.waitForTimeout(500);
  for (const s of ['a2', 'a1', 'a0']) { await p.locator('#poster-paper').selectOption(s); ok('PDF ' + s, (await save(p, /تنزيل PDF/, `poster-${s}.pdf`)).includes(s.toUpperCase())); }
  ok('PNG', !!(await save(p, 'صورة PNG', 'poster.png')));
  ok('SVG', !!(await save(p, 'ملف SVG', 'poster.svg')));
  ok('QR', !!(await save(p, 'تنزيل الرمز', 'qr.png')));
  const q = await page(ctx, l);
  await ready(q);
  const again = async () => Number(/(\d+) اسماً/.exec(await board(q).getAttribute('aria-label'))[1]);
  ok('الرابط يعيد العدد نفسه', (await again()) === n, String(n));
  await q.reload();
  await ready(q);
  ok('إعادة التحميل تحفظ اللوحة', (await again()) === n);
  await q.evaluate(() => { location.hash = '#poster=zzzz'; });
  await q.waitForTimeout(500);
  ok('رابط تالف: رسالة وبداية جديدة', (await q.getByText('الرابط غير صالح').count()) === 1 && (await q.locator('canvas').count()) === 0);
  // إغلاق وضع العائلة أثناء إعداد الملف يوقف التنزيل ويفرغ الصفحة
  const r = await page(ctx, l);
  await ready(r);
  let got = 0, asked = false;
  await r.route('**/majlis.ttf', async (x) => { asked = true; await new Promise((z) => setTimeout(z, 4000)); await x.continue(); });
  r.on('download', () => got++);
  await r.getByRole('button', { name: /تنزيل PDF/ }).click();
  await r.locator('button[aria-label="وضع العائلة مفعّل"]').first().click();
  await r.getByRole('button', { name: 'قفل وعودة لوضع الزوار' }).click();
  await r.waitForTimeout(300);
  const closed = (await r.locator('canvas[aria-label^="معاينة "]').count()) === 0;
  await r.waitForTimeout(6000);
  ok('إغلاق وضع العائلة يفرغ الصفحة ويوقف الملف', closed && got === 0, `طُلب الخط ${asked} نُزّل ${got}`);
  ok('لا أخطاء', !p.errors.length && !q.errors.length && !r.errors.length, String([...p.errors, ...q.errors, ...r.errors]));
  // زائر بلا وضع العائلة
  const guest = await context(390, 844, 'light', { family: false });
  const g = await page(guest, l);
  ok('الزائر يرى طلب الدخول فقط', (await g.getByText('هذه اللوحات لأفراد العائلة').count()) === 1 && (await g.locator('canvas[aria-label^="معاينة "]').count()) === 0 && (await g.getByLabel('من أنت؟').count()) === 0);
  await guest.close();
  await ctx.close();
});
await browser.close();
console.log(bad ? `❌ ${bad}` : 'كل الفحوص ناجحة');
process.exit(bad ? 1 : 0);
