/**
 * تذكير الذكرى على تيليغرام: قبل كل ذكرى ميلادية لوفاة أحد أفراد العائلة بيوم، يرسل إلى
 * المشرف العام بطاقة الذكرى (الصورة) ثم نصها كما يخرج من زر «مشاركة الذكرى» تماماً، جاهزين للنسخ.
 *
 * يعمل في GitHub Actions: يبني صفحة داخلية (scripts/memorial-reminder) ويفتحها في متصفح آلي
 * على عنوان الموقع نفسه حتى تُحمَّل الصور كما في الموقع. كل اتصال بـ Firebase ممنوع: لا قراءات.
 *
 * الاستخدام: node scripts/memorial-reminder/run.mjs [--days=1|--days=0,1] [--key=o70] [--dry-run]
 *   --days=0,1: ذكريات الغد + ذكريات اليوم (تعويض يوم فات فيه التذكير)
 *   البيئة: TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID (إلا مع --dry-run)
 */
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUILD = path.join(ROOT, '.memorial-build');
const SITE = 'https://alfardanfamily.com';
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  })
);
const DAYS = [...new Set(String(args.days ?? '1').split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0))];
if (!DAYS.length) DAYS.push(1);
const ONLY_KEY = typeof args.key === 'string' ? args.key : undefined;
const DRY = Boolean(args['dry-run']);
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT = process.env.TELEGRAM_CHAT_ID;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: 'POST', body });
  const j = await res.json().catch(() => ({}));
  if (!j.ok) throw new Error(`${method}: ${j.description || res.status}`);
}

async function main() {
  if (!DRY && (!TOKEN || !CHAT)) throw new Error('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID غير موجودة');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: 'ar', timezoneId: 'Asia/Bahrain' });
  // لا Firebase إطلاقاً
  await ctx.route(/firestore\.googleapis\.com|identitytoolkit|securetoken|firebaseinstallations|firebase\.googleapis/, (r) => r.abort());
  // صفحة التذكير تُخدم من البناء المحلي تحت عنوان الموقع
  await ctx.route(`${SITE}/__memorial/**`, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/__memorial\/?/, '')) || 'index.html';
    try {
      const body = await readFile(path.join(BUILD, rel));
      await route.fulfill({ body, contentType: MIME[path.extname(rel)] || 'application/octet-stream' });
    } catch {
      await route.fulfill({ status: 404, body: 'not found' });
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${SITE}/__memorial/index.html`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => (window).__memorialReady === true, null, { timeout: 30000 });
  const items = [];
  for (const d of ONLY_KEY ? [DAYS[0]] : DAYS) {
    const got = await page.evaluate(([dd, k]) => (window).__memorialReminders(dd, k), [d, ONLY_KEY]);
    console.log(`ذكريات بعد ${d} يوم: ${got.length}`);
    for (const it of got) items.push({ ...it, days: d });
  }
  await browser.close();
  if (DRY) await mkdir(path.join(ROOT, '.memorial-build/out'), { recursive: true });
  for (const it of items) {
    console.log(`- ${it.key}: ${it.name}`);
    const png = it.png ? Buffer.from(it.png.split(',')[1], 'base64') : null;
    if (DRY) {
      if (png) await writeFile(path.join(ROOT, '.memorial-build/out', `${it.key}.png`), png);
      await writeFile(path.join(ROOT, '.memorial-build/out', `${it.key}.txt`), it.text);
      continue;
    }
    // ١) البطاقة صورةً (لحفظها ونشرها)
    if (png) {
      const fd = new FormData();
      fd.append('chat_id', CHAT);
      fd.append('caption', ONLY_KEY
          ? `🔔 تجربة: بطاقة ذكرى ${it.name} — البطاقة ثم النص للنسخ`
          : it.days === 0
            ? `🔔 تذكير متأخر: ذكرى وفاة ${it.name} اليوم — البطاقة ثم النص للنسخ`
            : `🔔 تذكير: ذكرى وفاة ${it.name} غداً — البطاقة ثم النص للنسخ`);
      fd.append('photo', new Blob([png], { type: 'image/png' }), `memorial-${it.key}.png`);
      await tg('sendPhoto', fd);
    }
    // ٢) النص كما هو تماماً في رسالة مستقلة (ضغطة طويلة ← نسخ)
    const fd = new FormData();
    fd.append('chat_id', CHAT);
    fd.append('text', it.text);
    fd.append('disable_web_page_preview', 'true');
    await tg('sendMessage', fd);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
