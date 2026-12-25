/**
 * هوية الداخل في المتصفح على المحاكي المعزول (demo-alfardan): كل مشرف يُرحَّب به باسمه، حتى مع تعثّر الاتصال.
 * التشغيل: DIST=<بناء vite.emu.mjs> داخل emulators:exec --only firestore,auth (القواعد من firestore.rules).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIST = process.env.DIST, OUT = process.env.OUT_DIR || '';
const PRIMARY = fs.readFileSync('firestore.rules', 'utf8').match(/uid in \['([^']+)'\]/)[1];
const H = { 'content-type': 'application/json', Authorization: 'Bearer owner' };
const T = { js: 'text/javascript', css: 'text/css', html: 'text/html', webp: 'image/webp', json: 'application/json', svg: 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let f = path.join(DIST, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const SITE = `http://127.0.0.1:${srv.address().port}`;
const val = (v) => (typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v });
const put = (p, o) => fetch(`http://127.0.0.1:8080/v1/projects/demo-alfardan/databases/(default)/documents/${p}`, { method: 'PATCH', headers: H, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) }) });
for (const [localId, email] of [[PRIMARY, 'first@test.invalid'], ['second-uid', 'second@test.invalid']])
  await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-alfardan/accounts', { method: 'POST', headers: H, body: JSON.stringify({ localId, email, password: 'Test-Pass-123' }) });
await put('admin_roles/second-uid', { role: 'owner', active: true, name: 'المشرف الثاني' });
await put('settings/ownerProfile', { name: 'المدير الأول' });

let bad = 0;
const check = (n, ok, note) => { if (!ok) bad++; console.log(ok ? '✅' : '❌', n, '→', note); };
const browser = await chromium.launch();
async function session() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar', serviceWorkers: 'block' });
  await ctx.addInitScript(() => localStorage.setItem('alfardan-disclaimer-ack', String(Date.now())));
  const net = { cut: false };
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1:8080/')) return net.cut ? r.abort() : r.continue();
    return u.startsWith(SITE) || u.startsWith('http://127.0.0.1:9099/') ? r.continue() : r.abort();
  });
  return { ctx, net };
}
async function login(page, email) {
  await page.goto(SITE);
  await page.waitForTimeout(1500);
  await page.locator('aside[aria-label="التنقل الرئيسي"] button[title="دخول المشرف"]').click({ timeout: 15000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('Test-Pass-123');
  await page.locator('input[type="password"]').press('Enter');
}
const greeting = async (page, ms) => (await page.getByText(/أهلاً بك يا/).first().waitFor({ timeout: ms }).then(() => page.getByRole('dialog').filter({ hasText: 'أهلاً بك يا' }).innerText(), () => 'لا ترحيب')).split('\n').filter((l) => /أهلاً|^المدير العام$|^المشرف العام$|لا ترحيب/.test(l)).join(' / ');
const isSecond = (g) => /المشرف الثاني/.test(g) && /المشرف العام/.test(g);

await Promise.all([
  (async () => {
    const { ctx } = await session();
    const p = await ctx.newPage();
    await login(p, 'first@test.invalid');
    const g = await greeting(p, 20000);
    check('المدير العام يدخل باسمه', /المدير الأول/.test(g), g);
    await ctx.close();
  })(),
  (async () => {
    const { ctx, net } = await session();
    let p = await ctx.newPage();
    await login(p, 'second@test.invalid');
    let g = await greeting(p, 20000);
    check('المشرف العام: دخول عادي', isSecond(g), g);
    if (OUT) await p.screenshot({ path: path.join(OUT, 'second-welcome.png') });
    // فتح جديد والاتصال بالقاعدة مقطوع وذاكرة القاعدة على الجهاز ممسوحة (كما يفعل النظام أحياناً)
    await p.close();
    net.cut = true;
    p = await ctx.newPage();
    await ctx.route('**/blank-page', (r) => r.fulfill({ contentType: 'text/html', body: 'x' }));
    await p.goto(SITE + '/blank-page');
    await p.evaluate(async () => { for (const d of await indexedDB.databases()) if (/firestore/.test(d.name)) await new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = r; }); });
    await p.goto(SITE);
    g = await greeting(p, 25000);
    check('المشرف العام: فتح الموقع والاتصال متعثّر', isSecond(g), g);
    await ctx.close();
  })(),
  (async () => {
    const { ctx, net } = await session();
    const p = await ctx.newPage();
    net.cut = true;
    await login(p, 'second@test.invalid');
    let g = await greeting(p, 15000);
    check('المشرف العام: أول دخول على جهاز جديد والاتصال متعثّر (لا يظهر اسم المدير)', g === 'لا ترحيب', g);
    net.cut = false;
    if (g === 'لا ترحيب') { g = await greeting(p, 35000); check('…ثم عاد الاتصال', isSecond(g), g); }
    await ctx.close();
  })()
]);
await browser.close();
srv.close();
process.exit(bad ? 1 : 0);
