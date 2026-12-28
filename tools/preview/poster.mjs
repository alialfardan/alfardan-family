// فحص صفحة «صمّم لوحة شجرة عائلتك» في متصفح حقيقي ببيانات مصطنعة ودون أي اتصال بـ Firebase.
// الاستعمال: node tools/preview/poster.mjs http://127.0.0.1:4300/ /tmp/out
// متغيرات: SIZES="360x780,..."  THEMES="light,dark"  ONLY="views,flow"  SCALE=2
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const [, , url, out] = process.argv;
fs.mkdirSync(out, { recursive: true });
const sizes = (process.env.SIZES || '360x780,390x844,768x1024,1440x900,1920x1080').split(',').map((s) => s.split('x').map(Number));
const themes = (process.env.THEMES || 'light,dark').split(',');
const only = (process.env.ONLY || 'views,flow').split(',');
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
  p.setDefaultTimeout(12000);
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
const ready = (p) => p.locator('canvas[aria-label^="معاينة "].cursor-pointer').first().waitFor({ timeout: 25000 });
/** يمشي في الجذع باختيار أكبر الأبناء ذرية حتى يكتمل */
async function walk(p, n = 4) {
  await p.locator('#poster-count').selectOption(String(n));
  for (let i = 1; i < n; i++) {
    const kids = p.locator('button.hds-btn--block:has-text("ذري")');
    const texts = await kids.allInnerTexts();
    let best = 0;
    let most = -1;
    texts.forEach((t, j) => { const v = Number((/ذريته ([\d,]+)/.exec(t)?.[1] || '0').replace(',', '')); if (v > most) { most = v; best = j; } });
    if (!texts.length) break;
    await kids.nth(best).click();
  }
}
const total = async (p) => Number(/(\d[\d,]*) من 50/.exec(await p.locator('[aria-live="polite"]:visible').first().innerText())[1].replace(',', ''));
/** أوسع خيار أجيال مسموح */
async function widest(p) {
  const b = p.locator('button[aria-pressed]:not([disabled])');
  await b.nth((await b.count()) - 1).click();
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.hds-page')].some((e) => e.scrollWidth > e.clientWidth + 1));

if (only.includes('views'))
  await Promise.all(themes.map(async (theme) => {
    for (const [w, h] of sizes) {
      const ctx = await context(w, h, theme);
      const p = await page(ctx);
      try {
        await enter(p);
        await walk(p);
        await widest(p);
        await ready(p);
        await p.waitForTimeout(250);
        const small = await p.evaluate(() => [...document.querySelectorAll('.hds-page button, .hds-page select, .hds-page summary')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.slice(0, 20)));
        ok(`${theme} ${w}`, !(await wide(p)) && !p.errors.length && !small.length, `${await total(p)} اسماً ${p.errors} ${small}`);
        await p.screenshot({ path: `${out}/${theme}-${w}.png` });
        if (w < 1000) {
          await p.locator('canvas[aria-label^="معاينة "]').first().scrollIntoViewIfNeeded();
          await p.screenshot({ path: `${out}/${theme}-${w}-b.png` });
          await p.getByRole('button', { name: 'تكبير', exact: true }).first().click();
          await p.waitForTimeout(900);
          await p.screenshot({ path: `${out}/${theme}-${w}-z.png` });
          await p.goBack();
          await p.waitForTimeout(400);
          ok(`${theme} ${w} الرجوع يغلق التكبير ويبقي اللوحة`, (await p.getByRole('dialog').count()) === 0 && (await p.locator('#poster-count').count()) === 1);
        }
      } catch (e) { ok(`${theme} ${w}`, false, String(e).slice(0, 300)); await p.screenshot({ path: `${out}/${theme}-${w}-x.png` }); }
      await ctx.close();
    }
  }));

if (only.includes('flow')) {
  const ctx = await context(1280, 900, 'light');
  const p = await page(ctx);
  try {
    await enter(p);
    await p.locator('#poster-count').selectOption('4');
    ok('البداية فردان وحده', (await total(p)) === 1);
    await walk(p);
    const names = await p.locator('[aria-label="أسماء الجذع"] button').allInnerTexts();
    ok('الجذع أربعة أسماء', names.length === 4 && /فردان/.test(names[0]), String(names.length));
    await widest(p);
    await ready(p);
    const n = await total(p);
    ok('العدد ضمن الحد', n > 4 && n <= 50, String(n));
    // تجاوز الحد يُخفي التنزيل ولا يحذف أحداً
    const locked = await p.locator('button[aria-pressed][disabled]').count();
    if (locked) {
      await p.locator('details').evaluateAll((d) => d.forEach((e) => (e.open = true)));
      for (const s of await p.locator('select[id^="branch-"]').all()) { await s.selectOption('99'); if ((await total(p)) > 50) break; }
      ok('أكثر من ٥٠: لا تنزيل', (await total(p)) > 50 && (await p.getByRole('button', { name: 'تنزيل PDF' }).count()) === 0 && (await p.getByRole('button', { name: 'نسخ الرابط' }).count()) === 0, String(await total(p)));
      await widest(p);
      await ready(p);
    }
    await p.getByRole('button', { name: 'نسخ الرابط' }).click();
    const link = await p.evaluate(() => navigator.clipboard.readText());
    fs.writeFileSync(`${out}/link.txt`, link);
    ok('الرابط بلا أسماء', !/[\u0600-\u06ff]/.test(atob(link.split('=')[1].replaceAll('-', '+').replaceAll('_', '/'))), `${link.length} حرفاً`);
    await p.getByLabel('إظهار رمز اللوحة على الورقة').check();
    const save = async (name, file) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 40000 }), p.getByRole('button', { name }).click()]); await d.saveAs(`${out}/${file}`); return d.suggestedFilename(); };
    ok('PDF', (await save('تنزيل PDF', 'poster-a2.pdf')).endsWith('A2.pdf'));
    ok('PNG', !!(await save('صورة PNG', 'poster.png')));
    ok('QR', !!(await save('تنزيل الرمز', 'qr.png')));
    await p.locator('#poster-paper').selectOption('a1');
    ok('A1', (await save('تنزيل PDF', 'poster-a1.pdf')).endsWith('A1.pdf'));
    // ضغط اسم في اللوحة يفتح إعداد غصنه
    const cv = p.locator('canvas[aria-label^="معاينة "]').first();
    await cv.scrollIntoViewIfNeeded();
    const hit = await cv.evaluate(async (c) => {
      const r = c.getBoundingClientRect();
      for (let y = 0.2; y < 0.7; y += 0.012) for (let x = 0.08; x < 0.92; x += 0.02) {
        c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height }));
        await new Promise((z) => setTimeout(z, 70));
        if (document.activeElement?.id.startsWith('branch-')) return true;
      }
      return false;
    });
    ok('ضغط اسم في اللوحة يفتح إعداد غصنه', hit);
    // إعادة الفتح: صفحة جديدة، ثم إعادة تحميل، ثم رابط آخر في الصفحة نفسها
    const q = await page(ctx, link);
    await ready(q);
    ok('الرابط يعيد العدد نفسه', (await total(q)) === n, String(await total(q)));
    await q.reload();
    await ready(q);
    ok('إعادة التحميل تحفظ اللوحة', (await total(q)) === n);
    const raw = JSON.parse(Buffer.from(link.split('=')[1], 'base64url'));
    const other = '#poster=' + Buffer.from(JSON.stringify([1, raw[1].slice(0, 2), 0, []])).toString('base64url');
    await q.evaluate((h) => { location.hash = h; }, other);
    await q.waitForTimeout(500);
    ok('رابط آخر في الصفحة نفسها', (await total(q)) === 2);
    await q.evaluate(() => { location.hash = '#poster=zzzz'; });
    await q.waitForTimeout(500);
    ok('رابط تالف: رسالة وبداية جديدة', (await total(q)) === 1 && (await q.getByText('الرابط غير صالح').count()) === 1);
    ok('لا أخطاء', !p.errors.length && !q.errors.length, String([...p.errors, ...q.errors]));
    await q.close();
    // النساء: مغلق أصلاً، وعند التفعيل يختفي الرابط والرمز
    const w = p.getByLabel(/إضافة أسماء النساء/);
    ok('أسماء النساء غير مضافة أصلاً', (await w.count()) === 1 && !(await w.isChecked()));
    await p.locator('button[aria-pressed]').first().click();
    await w.check();
    await ready(p);
    ok('مع النساء: لا رابط ولا رمز', (await p.getByRole('button', { name: 'نسخ الرابط' }).count()) + (await p.getByRole('button', { name: 'تنزيل الرمز' }).count()) === 0 && (await p.getByRole('button', { name: 'تنزيل PDF' }).count()) === 1);
    // الصفحة محفوظة عند الرجوع والتقدم
    await p.goBack();
    await p.waitForTimeout(500);
    ok('الرجوع يعود إلى الشجرة', (await p.getByRole('button', { name: 'صمّم لوحة شجرة عائلتك' }).count()) === 1);
    // زائر بلا وضع العائلة: لا أسماء ولا عدد
    const guest = await context(390, 844, 'light', { family: false });
    const g = await page(guest, link);
    ok('الزائر يرى طلب الدخول فقط', (await g.getByText('هذه اللوحات لأفراد العائلة').count()) === 1 && (await g.locator('canvas').count()) === 0 && (await g.locator('[aria-label="أسماء الجذع"]').count()) === 0);
    await g.screenshot({ path: `${out}/guest.png` });
    await guest.close();
    // إغلاق وضع العائلة أثناء إعداد الملف يوقف التنزيل
    const r = await page(ctx, link);
    await ready(r);
    let got = 0;
    // نؤخّر خط الطباعة ليقع القفل أثناء الإعداد يقيناً
    let asked = false;
    await r.route('**/amiri-bold.ttf', async (x) => { asked = true; await new Promise((z) => setTimeout(z, 4000)); await x.continue(); });
    r.on('download', () => got++);
    await r.getByRole('button', { name: 'تنزيل PDF' }).click();
    await r.locator('button[aria-label="وضع العائلة مفعّل"]').first().click();
    await r.getByRole('button', { name: 'قفل وعودة لوضع الزوار' }).click();
    await r.waitForTimeout(300);
    const closed = (await r.locator('[aria-label="أسماء الجذع"]').count()) === 0 && (await r.locator('canvas[aria-label^="معاينة "]').count()) === 0;
    await r.waitForTimeout(6000);
    ok('إغلاق وضع العائلة أثناء الإعداد يوقف الملف', closed && asked && got === 0, `أُغلق ${closed} نُزّل ${got}`);
    // النمو المتحرك: إطار وسيط مختلف عن النهائي
    const anim = await context(1280, 900, 'light', { reduced: false });
    const m = await page(anim, link);
    await ready(m);
    await m.waitForTimeout(450);
    await m.screenshot({ path: `${out}/grow.png` });
    await m.waitForTimeout(1500);
    ok('الحركة بلا أخطاء', !m.errors.length);
    await anim.close();
  } catch (e) { ok('المسار', false, String(e).slice(0, 500)); await p.screenshot({ path: `${out}/flow-x.png` }); }
  await ctx.close();
}
await browser.close();
console.log(bad ? `❌ ${bad}` : 'كل الفحوص ناجحة');
process.exit(bad ? 1 : 0);
