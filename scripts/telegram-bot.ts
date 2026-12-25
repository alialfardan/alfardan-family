/**
 * بوت تيليغرام لمراقبة موقع شجرة عائلة الفردان (قراءة فقط، بلا أي كتابة في البيانات).
 *
 * يعمل من GitHub Actions (.github/workflows/telegram-bot.yml). الأسرار في إعدادات GitHub فقط:
 *   TELEGRAM_BOT_TOKEN  رمز البوت من @BotFather
 *   TELEGRAM_CHAT_ID    رقم محادثتك (يرسله البوت لك في وضع chatid)
 *
 * الأوضاع (المعامل الأول):
 *   report  تقرير يومي: حالة الموقع والنشر والنسخة الاحتياطية، إحصاءات الشجرة، ذكرى الوفيات القريبة.
 *   uptime  فحص الموقع؛ يرسل فقط إذا كان متعطلاً.
 *   alert   تنبيه فشل إجراء (WORKFLOW_NAME و RUN_URL و CONCLUSION في البيئة).
 *   chatid  يرد على آخر من أرسل /start للبوت برقم محادثته (لا يطبعه في السجل العام).
 *
 * إحصاءات الشجرة من public/tree-snapshot.json؛ واستهلاك Firebase والمشرفين وR2 وGitHub من report-sources.ts (قراءة فقط).
 */
import fs from 'node:fs';
import path from 'node:path';
import { decodeState } from '../src/firebase/peopleCodec';
import { buildFamilyRegistry } from '../src/data/treeManager';
import {
  todayYMD,
  buildHijriLookahead,
  nextHijriAnniversary,
  nextGregorianAnniversary,
  formatGregorianAr,
  formatHijriAr,
  daysUntilLabel,
  anniversaryOrdinal,
  type AnniversaryInfo
} from '../src/utils/hijri';
import type { ProcessedPerson } from '../src/types/family';
import { LIMITS, firebaseUsage, moderation, changedPeople, cloudflare, github, visitors, khatmas, khatmaTruthCount, pct, fmtBytes } from './report-sources';

const SITE = 'https://alfardanfamily.com';
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHAT = process.env.TELEGRAM_CHAT_ID || '';
const REPO = process.env.GITHUB_REPOSITORY || 'alialfardan/alfardan-family';
const GH_TOKEN = process.env.GITHUB_TOKEN || '';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function tg(method: string, body: Record<string, unknown>): Promise<any> {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j: any = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method} فشل: ${j.description || r.status}`);
  return j.result;
}

const DRY = !!process.env.DRY_RUN;

async function send(text: string): Promise<void> {
  if (DRY) {
    console.log(text);
    return;
  }
  // حد تيليغرام 4096 حرفاً للرسالة
  const parts: string[] = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if ((cur + line).length > 3900) {
      parts.push(cur);
      cur = '';
    }
    cur += line + '\n';
  }
  if (cur.trim()) parts.push(cur);
  for (const p of parts) await tg('sendMessage', { chat_id: CHAT, text: p, parse_mode: 'HTML', disable_web_page_preview: true });
}

// ===== فحص الموقع =====
async function checkUrl(url: string): Promise<{ ok: boolean; status: number | string; ms: number }> {
  const t = Date.now();
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'alfardan-family-monitor' } });
    return { ok: r.ok, status: r.status, ms: Date.now() - t };
  } catch (e: any) {
    return { ok: false, status: e?.name === 'TimeoutError' ? 'انتهت المهلة' : 'تعذّر الاتصال', ms: Date.now() - t };
  }
}

async function siteHealth() {
  const [home, snap] = await Promise.all([checkUrl(SITE + '/'), checkUrl(SITE + '/tree-snapshot.json')]);
  return { home, snap, ok: home.ok && snap.ok };
}

const PHOTOS_SERVICE = 'https://alfardan-photos.alward753.workers.dev';
const VOICE_SERVICE = 'https://alfardan-voice.alward753.workers.dev';

/** خدمات الصور والصوت: أي رد من الخادم (حتى 404) يعني أنها تعمل؛ العطل = لا اتصال أو خطأ 5xx. */
async function serviceUp(url: string) {
  const r = await checkUrl(url);
  return { ...r, ok: typeof r.status === 'number' && r.status < 500 };
}

const n = (x: number) => x.toLocaleString('en-US');
const bar = (p: number) => (p >= 90 ? '🔴' : p >= 70 ? '🟠' : p >= 40 ? '🟡' : '🟢');
const bhTime = (d: Date) => d.toLocaleString('ar-BH-u-nu-latn', { timeZone: 'Asia/Bahrain', hour: 'numeric', minute: '2-digit' });

// ===== حالة إجراءات GitHub =====
async function lastRun(file: string): Promise<{ conclusion: string; status: string; at: string; url: string } | null> {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${file}/runs?per_page=1&branch=main`, {
      headers: { Accept: 'application/vnd.github+json', ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}) }
    });
    if (!r.ok) return null;
    const run = (await r.json()).workflow_runs?.[0];
    if (!run) return null;
    return { conclusion: run.conclusion || '', status: run.status, at: run.updated_at, url: run.html_url };
  } catch {
    return null;
  }
}

// آخر نسخة احتياطية قرأت البيانات فعلاً (خطوة بناء ملف الشجرة نجحت)، لا آخر تشغيل فقط:
// التشغيل الذي تنحّى أو تخطّى ينتهي «ناجحاً» في GitHub دون أن يقرأ شيئاً.
async function lastRealBackup(): Promise<{ at: string; url: string; skippedSince: number } | null> {
  const H = { Accept: 'application/vnd.github+json', ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}) };
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/backup-firestore.yml/runs?per_page=10&branch=main&status=success`, { headers: H });
    if (!r.ok) return null;
    const runs: any[] = (await r.json()).workflow_runs || [];
    let skipped = 0;
    for (const run of runs) {
      const j = await fetch(`https://api.github.com/repos/${REPO}/actions/runs/${run.id}/jobs`, { headers: H });
      if (!j.ok) return null;
      const steps: any[] = ((await j.json()).jobs || []).flatMap((x: any) => x.steps || []);
      if (steps.some((st) => st.name === 'Build tree-snapshot.json from tree_people' && st.conclusion === 'success')) {
        return { at: run.updated_at, url: run.html_url, skippedSince: skipped };
      }
      skipped++;
    }
    return null;
  } catch {
    return null;
  }
}

const backupLine = (b: Awaited<ReturnType<typeof lastRealBackup>>) => {
  if (!b) return '⚠️ النسخة الاحتياطية: لم أجد نسخة قرأت البيانات فعلاً في آخر 10 تشغيلات';
  const hours = (Date.now() - Date.parse(b.at)) / 3_600_000;
  const when = new Date(b.at).toLocaleString('ar-BH-u-nu-latn', { timeZone: 'Asia/Bahrain', dateStyle: 'medium', timeStyle: 'short' });
  // تُؤخذ يومياً 11:20 البحرين، والتقرير 6:45 صباحاً: أكثر من 30 ساعة = يوم فائت
  return hours > 30
    ? `⚠️ النسخة الاحتياطية: آخر نسخة فعلية قبل ${Math.round(hours)} ساعة — ${esc(when)}\n   <a href="${b.url}">التفاصيل</a>`
    : `✅ النسخة الاحتياطية: آخر نسخة فعلية — ${esc(when)}`;
};

const runLine = (label: string, r: Awaited<ReturnType<typeof lastRun>>) => {
  if (!r) return `▫️ ${label}: لا توجد معلومات`;
  const icon = r.status !== 'completed' ? '⏳' : r.conclusion === 'success' ? '✅' : '❌';
  const when = new Date(r.at).toLocaleString('ar-BH-u-nu-latn', { timeZone: 'Asia/Bahrain', dateStyle: 'medium', timeStyle: 'short' });
  const state = r.status !== 'completed' ? 'يعمل الآن' : r.conclusion === 'success' ? 'نجح' : `فشل (${r.conclusion})`;
  return `${icon} ${label}: ${state} — ${esc(when)}${r.conclusion && r.conclusion !== 'success' ? `\n   <a href="${r.url}">التفاصيل</a>` : ''}`;
};

// ===== الشجرة من الملف اليومي =====
function loadRegistry() {
  const file = path.join(ROOT, 'public', 'tree-snapshot.json');
  const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  const st: any = decodeState(Object.values(snap.people || {}) as any, snap.meta || null);
  const reg = buildFamilyRegistry({ members: [], photos: {}, over: {}, removed: [], spouses: {}, mothers: {}, ...st } as any);
  return { reg, generatedAt: snap.generatedAt as string, state: st };
}

function lineage(p: ProcessedPerson, reg: ReturnType<typeof loadRegistry>['reg']): string {
  const parts = [p.name];
  let cur = p.parentKey ? reg.people.get(p.parentKey) : undefined;
  for (let i = 0; i < 2 && cur; i++) {
    parts.push(cur.name);
    cur = cur.parentKey ? reg.people.get(cur.parentKey) : undefined;
  }
  return parts[0] + (parts.length > 1 ? (p.gender === 'f' ? ' بنت ' : ' بن ') + parts.slice(1).join(' بن ') : '');
}

function anniversaries(reg: ReturnType<typeof loadRegistry>['reg'], days: number) {
  const today = todayYMD();
  const look = buildHijriLookahead(today, days);
  const out: Array<{ p: ProcessedPerson; ev: AnniversaryInfo[] }> = [];
  for (const p of reg.people.values()) {
    if (!p.isDeceased || !p.deathDate || p.deleted) continue;
    const ev = [nextGregorianAnniversary(p.deathDate, today, days), nextHijriAnniversary(p.deathDate, look)].filter(Boolean) as AnniversaryInfo[];
    if (ev.length) out.push({ p, ev });
  }
  // الميلادي هو الرسمي: أصحابه أولاً، ثم من تحلّ ذكراه بالهجري فقط
  const rank = (e: AnniversaryInfo) => (e.calendar === 'gregorian' ? 0 : 1);
  return out.sort((a, b) => rank(a.ev[0]) - rank(b.ev[0]) || a.ev[0].daysUntil - b.ev[0].daysUntil);
}

const ymdIso = (d: { y: number; m: number; d: number }) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;

// ===== الأوضاع =====
async function report() {
  const [health, deploy, backup] = await Promise.all([siteHealth(), lastRun('deploy.yml'), lastRealBackup()]);
  const { reg, generatedAt, state } = loadRegistry();
  const s = reg.stats;
  const today = todayYMD();
  const iso = ymdIso(today);
  const lines: string[] = [];
  lines.push(`🌿 <b>تقرير موقع شجرة عائلة الفردان</b>`);
  lines.push(`${esc(formatGregorianAr(iso))} · ${esc(formatHijriAr(iso))}`);
  lines.push('');
  lines.push('<b>الموقع</b>');
  lines.push(
    health.ok
      ? `✅ يعمل (${health.home.ms} ملّي ثانية)`
      : `❌ مشكلة: الصفحة ${esc(health.home.status)} · ملف الشجرة ${esc(health.snap.status)}`
  );
  const [photosSvc, voiceSvc] = await Promise.all([serviceUp(PHOTOS_SERVICE + '/'), serviceUp(VOICE_SERVICE + '/')]);
  lines.push(`${photosSvc.ok ? '✅' : '❌'} خدمة الصور (R2): ${photosSvc.ok ? `تعمل (${photosSvc.ms} ملّي ثانية)` : esc(photosSvc.status)}`);
  lines.push(`${voiceSvc.ok ? '✅' : '❌'} المستشار الصوتي: ${voiceSvc.ok ? `يعمل (${voiceSvc.ms} ملّي ثانية)` : esc(voiceSvc.status)}`);
  lines.push(runLine('آخر نشر', deploy));
  lines.push(backupLine(backup));

  const [fb, mod, changed, cf, gh, vis] = await Promise.allSettled([firebaseUsage(), moderation(), changedPeople(), cloudflare(), github(), visitors()]);
  const na = (r: PromiseSettledResult<unknown>) => `▫️ غير متاح الآن${r.status === 'rejected' ? ` (${esc(String((r.reason as any)?.message || r.reason).slice(0, 80))})` : ''}`;

  // ===== الزوار =====
  lines.push('');
  lines.push('<b>👥 زوار الموقع</b>');
  if (vis.status === 'fulfilled') {
    const v = vis.value;
    const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌐');
    const COUNTRY: Record<string, string> = { BH: 'البحرين', SA: 'السعودية', KW: 'الكويت', AE: 'الإمارات', QA: 'قطر', OM: 'عُمان', IQ: 'العراق', US: 'أمريكا', GB: 'بريطانيا', IR: 'إيران', IN: 'الهند', DE: 'ألمانيا' };
    const DEVICE: Record<string, string> = { mobile: '📱 هاتف', desktop: '💻 كمبيوتر', tablet: '📟 تابلت' };
    const last = v.days[v.days.length - 1];
    if (!v.days.length) lines.push('لا زيارات مسجّلة بعد (العدّ بدأ يوم 10 ديسمبر 2026)');
    else {
      lines.push(`أمس: <b>${n(last.visits)} زيارة</b> · ${n(last.views)} صفحة`);
      const total = v.days.reduce((a, d) => a + d.visits, 0);
      lines.push(`آخر ${v.days.length} أيام: ${n(total)} زيارة (المعدل ${n(Math.round(total / v.days.length))} يومياً)`);
      lines.push(v.days.map((d) => `${d.date.slice(8)}/${d.date.slice(5, 7)}: ${n(d.visits)}`).join(' · '));
      if (v.countries.length) lines.push(`الدول: ${v.countries.map((c) => `${flag(c.name)} ${esc(COUNTRY[c.name] || c.name)} ${n(c.visits)}`).join(' · ')}`);
      if (v.devices.length) lines.push(`الأجهزة: ${v.devices.map((d) => `${DEVICE[d.name] || esc(d.name)} ${n(d.visits)}`).join(' · ')}`);
    }
  } else lines.push(na(vis));

  // ===== Firebase =====
  lines.push('');
  lines.push('<b>🔥 Firebase</b>');
  if (fb.status === 'fulfilled') {
    const t = fb.value.today;
    const pr = pct(t.reads, LIMITS.fsReads), pw = pct(t.writes, LIMITS.fsWrites);
    lines.push(`منذ تجديد الحصة (${esc(bhTime(t.since))}):`);
    lines.push(`${bar(pr)} قراءة ${n(t.reads)} من ${n(LIMITS.fsReads)} (${pr}%)`);
    lines.push(`${bar(pw)} كتابة ${n(t.writes)} من ${n(LIMITS.fsWrites)} (${pw}%)`);
    if (t.deletes) lines.push(`🗑️ حذف ${n(t.deletes)}`);
    const l = fb.value.last24;
    lines.push(`آخر 24 ساعة: قراءة ${n(l.reads)} · كتابة ${n(l.writes)}${l.deletes ? ` · حذف ${n(l.deletes)}` : ''}`);
    if (pr >= 70 || pw >= 70) lines.push('⚠️ <b>الاستهلاك تجاوز 70% من الحصة اليومية</b>');
  } else if (/billing/i.test(String((fb.reason as any)?.message))) {
    lines.push('▫️ أرقام الاستهلاك تحتاج ربط حساب فوترة في Google (بلا رسوم ضمن الحد المجاني) — لم يُفعَّل');
  } else lines.push(na(fb));

  // ===== المشرفون =====
  lines.push('');
  lines.push('<b>🛡️ المشرفون (آخر 24 ساعة)</b>');
  if (mod.status === 'fulfilled') {
    const m = mod.value;
    if (!m.byModerator.length) lines.push('لا يوجد مشرفون');
    for (const x of m.byModerator) {
      const parts = [`طلبات ${x.submitted}`];
      if (x.people) parts.push(`أشخاص ${x.people}`);
      if (x.approved) parts.push(`✅ قُبل ${x.approved}`);
      if (x.rejected) parts.push(`❌ رُفض ${x.rejected}`);
      if (x.withdrawn) parts.push(`↩️ سُحب ${x.withdrawn}`);
      if (x.pendingNow) parts.push(`⏳ ينتظر ${x.pendingNow}`);
      lines.push(`👤 ${esc(x.name)}: ${parts.join(' · ')}`);
    }
    lines.push(
      m.pendingTotal
        ? `⏳ <b>${m.pendingTotal} طلب ينتظر مراجعتك</b>${m.oldestPendingHours !== null ? ` (أقدمها منذ ${m.oldestPendingHours} ساعة)` : ''}`
        : '✓ لا طلبات معلّقة'
    );
    lines.push('ℹ️ الأخبار وإنستغرام يعدّلها المشرفان مباشرة ولا تظهر هنا');
  } else lines.push(na(mod));

  // ===== R2 و Cloudflare =====
  lines.push('');
  lines.push('<b>☁️ الصور (Cloudflare R2)</b>');
  if (cf.status === 'fulfilled') {
    const c = cf.value;
    const ps = pct(c.bytes, LIMITS.r2StorageBytes);
    lines.push(`${bar(ps)} ${n(c.objects)} ملف · ${esc(fmtBytes(c.bytes))} من 10 غيغابايت (${ps}%)`);
    if (c.newObjects24) lines.push(`➕ صور جديدة خلال 24 ساعة: ${n(c.newObjects24)}`);
    lines.push(`هذا الشهر: رفع وعمليات ${n(c.classA)} من مليون · قراءة ${n(c.classB)} من 10 ملايين`);
    const totalReq = c.workers.reduce((a, w) => a + w.requests, 0);
    const pq = pct(totalReq, LIMITS.workerRequests);
    lines.push(`${bar(pq)} طلبات الخدمات اليوم ${n(totalReq)} من ${n(LIMITS.workerRequests)}`);
    for (const w of c.workers) lines.push(`   • ${esc(w.name)}: ${n(w.requests)}${w.errors ? ` (أخطاء ${n(w.errors)})` : ''}`);
  } else lines.push(na(cf));

  // ===== GitHub =====
  lines.push('');
  lines.push('<b>🐙 GitHub (آخر 24 ساعة)</b>');
  if (gh.status === 'fulfilled') {
    const g = gh.value;
    const ok = g.byWorkflow.reduce((a, w) => a + w.ok, 0);
    lines.push(`${g.failed.length ? '⚠️' : '✅'} ${ok} عملية ناجحة · ${g.failed.length} فاشلة · نشر الموقع ${g.deploys} مرة`);
    for (const w of g.byWorkflow.slice(0, 8)) lines.push(`   • ${esc(w.name)}: ${w.ok}${w.fail ? ` ✅ · ${w.fail} ❌` : ' ✅'}`);
    for (const f of g.failed.slice(0, 3)) lines.push(`   ❌ <a href="${f.url}">${esc(f.name)}</a>`);
  } else lines.push(na(gh));

  // ===== تغييرات الشجرة =====
  lines.push('');
  lines.push('<b>✏️ تغييرات الشجرة (آخر 24 ساعة)</b>');
  if (changed.status === 'fulfilled') {
    const keys = changed.value;
    if (!keys.length) lines.push('لا تغييرات');
    else {
      const names = keys.map((k) => reg.people.get(k)).filter(Boolean).map((p) => lineage(p!, reg));
      lines.push(`${keys.length} شخصاً: ${esc(names.slice(0, 12).join('، '))}${keys.length > 12 ? ` … و${keys.length - 12} غيرهم` : ''}`);
    }
  } else lines.push(na(changed));
  // الملف لا يُعاد بناؤه إن لم تتغيّر الشجرة، فعمره وحده ليس دليلاً على عطل:
  // العبرة بآخر تشغيل قرأ البيانات فعلاً (النسخة الاحتياطية الحقيقية)
  const snapAgeH = generatedAt ? Math.round((Date.now() - Date.parse(generatedAt)) / 3600000) : null;
  const checkAgeH = backup ? Math.round((Date.now() - Date.parse(backup.at)) / 3600000) : null;
  if (checkAgeH === null || checkAgeH > 30) {
    if (snapAgeH !== null && snapAgeH > 30) lines.push(`⚠️ ملف الشجرة اليومي لم يُفحص منذ ${checkAgeH ?? snapAgeH} ساعة`);
  } else if (snapAgeH !== null && snapAgeH > 30) {
    lines.push(`✓ ملف الشجرة محدَّث (فُحص قبل ${checkAgeH} ساعة، بلا تغييرات جديدة منذ ${snapAgeH} ساعة)`);
  }
  lines.push('');
  lines.push('<b>الشجرة</b>');
  lines.push(`👥 ${s.totalCount} اسماً · ${s.totalGenerations} جيلاً`);
  lines.push(`👨 ${s.maleCount} · 👩 ${s.femaleCount} · 🕊️ متوفون ${s.deceasedCount}`);
  const people = [...reg.people.values()].filter((p) => !p.deleted);
  const graves = people.filter((p) => p.isDeceased && p.graveImageUrl).length;
  const withDate = people.filter((p) => p.isDeceased && p.deathDate).length;
  lines.push(`🪦 صور قبور ${graves} · تواريخ وفاة موثقة ${withDate} من ${s.deceasedCount}`);
  lines.push(`🖼️ صور شخصية ${s.photosCount} · وثائق وصور الأرشيف ${(state.archivalPhotos || []).length}`);

  const ann = anniversaries(reg, 7);
  lines.push('');
  lines.push(`<b>ذكرى الوفاة خلال 7 أيام</b> (${ann.length})`);
  if (!ann.length) lines.push('لا توجد');
  for (const { p, ev } of ann.slice(0, 25)) {
    const e = ev[0];
    const cal = e.calendar === 'hijri' ? ' (بالهجري)' : '';
    lines.push(`🕯️ ${esc(lineage(p, reg))} — ${esc(daysUntilLabel(e.daysUntil))}، ${esc(anniversaryOrdinal(e.years))}${cal}`);
  }
  if (ann.length > 25) lines.push(`… و${ann.length - 25} غيرهم`);
  // ===== الختمة القرآنية الجماعية (V3) =====
  try {
    const ks = await khatmas();
    const c = ks.find((k) => k.id === 'collective');
    const individual = ks.filter((k) => k.id !== 'collective');
    lines.push('');
    lines.push('<b>📖 الختمة القرآنية الجماعية</b>');
    if (!c) lines.push('لم تبدأ بعد (يبدؤها المشرف من صفحة الختمة)');
    else {
      const truth = await khatmaTruthCount('collective', c.round).catch(() => null);
      const link = `<a href="${SITE}/k">الختمة رقم ${c.round}</a>`;
      if (c.status === 'done') lines.push(`🎉 ${link}: اكتملت${truth !== null && truth < 680 ? ' ⚠️ (الاكتمال غير مطابق للقراءات المسجلة — اضغط «مطابقة»)' : ''} · بانتظار بدء الختمة التالية`);
      else lines.push(`${c.status === 'closed' ? '⏸️' : '📖'} ${link}: ${c.read} من 604 صفحة (${Math.round((c.read / 604) * 100)}%) · مشاركات ${c.readers}${c.doneCount ? ` · المكتملة ${c.doneCount}` : ''}`);
      if (truth !== null && c.status !== 'done' && truth >= 680) lines.push('⚠️ القراءات المسجلة اكتملت والملخص لا يظهر ذلك — اضغط «مطابقة» في صفحة الختمة');
    }
    if (individual.length) lines.push(`🗄️ أرشيف الختمات الفردية: ${individual.length}`);
  } catch {
    /* الختمات اختيارية في التقرير */
  }
  lines.push('');
  lines.push(`<a href="${SITE}">فتح الموقع</a>`);
  await send(lines.join('\n'));
}

/** إشعار باكتمال الختمة الجماعية خلال آخر 6 ساعات (يعمل مع فحص الموقع الدوري)، بعد التحقق من القراءات المسجلة */
async function khatmaDone() {
  try {
    const since = Date.now() - 6 * 3600 * 1000 - 10 * 60 * 1000;
    for (const k of await khatmas()) {
      if (k.id !== 'collective' || k.status !== 'done' || !k.doneAt || k.doneAt < since) continue;
      const truth = await khatmaTruthCount('collective', k.round).catch(() => null);
      await send(
        truth !== null && truth < 680
          ? `⚠️ <b>اكتمال غير مطابق في الختمة الجماعية رقم ${k.round}</b>\nالقراءات المسجلة ${truth} من 680 مقطعاً. افتح صفحة الختمة واضغط «مطابقة التقدّم مع القراءات».\n<a href="${SITE}/k">صفحة الختمة</a>`
          : `🎉 <b>اكتملت الختمة القرآنية الجماعية رقم ${k.round}</b>\nإهداءً لأرواح جميع موتى المؤمنين والمؤمنات\nشارك فيها ${k.readers} مشاركة قراءة\n\nابدأ الختمة التالية من صفحة الختمة متى شئت.\n<a href="${SITE}/k">صفحة الختمة</a>`
      );
    }
  } catch (e) {
    console.log('تعذّر فحص الختمات:', (e as any)?.message || e);
  }
}

async function uptime() {
  await khatmaDone();
  const h = await siteHealth();
  if (h.ok) {
    console.log('الموقع يعمل');
    return;
  }
  await send(
    `🚨 <b>الموقع لا يستجيب</b>\nالصفحة الرئيسية: ${esc(h.home.status)}\nملف الشجرة: ${esc(h.snap.status)}\n\nسأعيد الفحص في الموعد القادم. <a href="${SITE}">جرّب فتحه</a>`
  );
}

async function alert() {
  const name = process.env.WORKFLOW_NAME || 'إجراء';
  const label = /deploy/i.test(name) ? 'نشر الموقع' : /backup/i.test(name) ? 'النسخة الاحتياطية الليلية' : name;
  await send(
    `❌ <b>فشل: ${esc(label)}</b>\nالنتيجة: ${esc(process.env.CONCLUSION || 'failure')}\n<a href="${esc(process.env.RUN_URL || '')}">التفاصيل في GitHub</a>\n\nالموقع الحالي يبقى كما هو حتى يُصلح الخطأ.`
  );
}

async function chatid() {
  const updates: any[] = await tg('getUpdates', { limit: 50 });
  const last = [...updates].reverse().find((u) => u.message?.chat?.type === 'private' && /^\/start/.test(u.message?.text || ''));
  if (!last) {
    console.log('لم يصل /start بعد: افتح البوت في تيليغرام واضغط Start ثم أعد التشغيل');
    process.exit(1);
  }
  await tg('sendMessage', {
    chat_id: last.message.chat.id,
    text: `رقم محادثتك: ${last.message.chat.id}\n\nضعه في GitHub ← Settings ← Secrets and variables ← Actions باسم TELEGRAM_CHAT_ID`
  });
  console.log('أُرسل رقم المحادثة إلى من ضغط Start (لا يُطبع هنا لأن السجل عام)');
}

async function main() {
  const mode = process.argv[2] || 'report';
  if (DRY) return mode === 'uptime' ? uptime() : mode === 'alert' ? alert() : report();
  if (!TOKEN) {
    console.log('TELEGRAM_BOT_TOKEN غير موجود في أسرار GitHub — لا شيء يُرسل');
    return;
  }
  if (mode === 'chatid') return chatid();
  if (!CHAT) {
    console.log('TELEGRAM_CHAT_ID غير موجود — شغّل الوضع chatid أولاً');
    return;
  }
  if (mode === 'report') return report();
  if (mode === 'uptime') return uptime();
  if (mode === 'alert') return alert();
  throw new Error('وضع غير معروف: ' + mode);
}

main().catch((e) => {
  console.error(e?.message || e);
  process.exit(1);
});
