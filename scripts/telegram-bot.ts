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
 * لا يقرأ Firestore: إحصاءات الشجرة من public/tree-snapshot.json الذي يُبنى كل ليلة.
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
    const ev = [nextHijriAnniversary(p.deathDate, look), nextGregorianAnniversary(p.deathDate, today, days)].filter(Boolean) as AnniversaryInfo[];
    if (ev.length) out.push({ p, ev: ev.sort((a, b) => a.daysUntil - b.daysUntil) });
  }
  return out.sort((a, b) => a.ev[0].daysUntil - b.ev[0].daysUntil);
}

const ymdIso = (d: { y: number; m: number; d: number }) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;

// ===== الأوضاع =====
async function report() {
  const [health, deploy, backup] = await Promise.all([siteHealth(), lastRun('deploy.yml'), lastRun('backup-firestore.yml')]);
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
  lines.push(runLine('آخر نشر', deploy));
  lines.push(runLine('النسخة الاحتياطية الليلية', backup));
  const snapAgeH = generatedAt ? Math.round((Date.now() - Date.parse(generatedAt)) / 3600000) : null;
  if (snapAgeH !== null && snapAgeH > 30) lines.push(`⚠️ ملف الشجرة اليومي قديم (${snapAgeH} ساعة)`);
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
    const cal = e.calendar === 'hijri' ? 'هجرية' : 'ميلادية';
    lines.push(`🕯️ ${esc(lineage(p, reg))} — ${esc(daysUntilLabel(e.daysUntil))}، ${esc(anniversaryOrdinal(e.years))} (${cal})`);
  }
  if (ann.length > 25) lines.push(`… و${ann.length - 25} غيرهم`);
  lines.push('');
  lines.push(`<a href="${SITE}">فتح الموقع</a>`);
  await send(lines.join('\n'));
}

async function uptime() {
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
