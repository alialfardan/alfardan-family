#!/usr/bin/env node
/**
 * حارس هوية Al Fardan Heritage Design System V1.0 — فحص ثابت بلا شبكة ولا حزم ولا خدمات مدفوعة.
 *  1) ملفات الهوية المقفلة (تنسيقات الرئيسية، ألوان النظام) لم تتغير: بصماتها في design-system/LOCKED-SOURCES.
 *  2) كل نافذة منبثقة (fixed inset-0) ترث الهوية: تحمل hds-overlay أو OVERLAY_CLASS (أو hds-skin لصفحة ملء الشاشة).
 *  3) لا خطوط خارج النظام (Alexandria، Readex Pro، Amiri، والخط النسخي الموجود سابقاً لأسماء الشجرة).
 *     استثناء واحد: Noto Nastaliq Urdu وEl Messiri داخل لوحة الطباعة src/poster (طلب المالك 30 ديسمبر 2026: العنوان، والسطر تحت الشجرة).
 *  4) لا ألوان hex جديدة خارج tokens.css: عدد الألوان في كل ملف لا يزيد على خط الأساس design-system/hex-baseline.json
 *     (خط الأساس يسجّل ما كان موجوداً عند اعتماد النظام؛ يمكن أن ينقص ولا يزيد).
 * التشغيل: node scripts/check-design-identity.mjs        (يخرج برمز 1 عند أي مخالفة)
 * بعد تغيير معتمد صراحةً من المالك فقط: node scripts/check-design-identity.mjs --approve-owner-change
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const LOCKED = ['src/heritage-v3.css', 'src/design-system/tokens.css', 'design-system/SHA256SUMS', 'scripts/check-design-assets.mjs'];
const LOCK_FILE = path.join(ROOT, 'design-system', 'LOCKED-SOURCES');
const HEX_FILE = path.join(ROOT, 'design-system', 'hex-baseline.json');
// ملفات تُستثنى من عدّ الألوان: مصدر الألوان نفسه، والوضع الليلي المولَّد، وتنسيقات الرئيسية المقفلة أعلاه
const HEX_EXEMPT = new Set(['src/design-system/tokens.css', 'src/dark-theme.css', 'src/heritage-v3.css']);
const FONTS_OK = ['Alexandria', 'Readex Pro', 'Readex_Pro', 'Amiri', 'Noto Naskh Arabic', 'Noto_Naskh_Arabic', 'Scheherazade New',
  'sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'inherit'];

const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(tsx?|css)$/.test(e.name)) out.push(p);
  }
  return out;
};
const files = walk(path.join(ROOT, 'src')).filter((f) => !rel(f).startsWith('src/data/'));
const hexCount = (txt) => (txt.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter((h) => [4, 5, 7, 9].includes(h.length)).length;

if (process.argv.includes('--approve-owner-change')) {
  fs.writeFileSync(LOCK_FILE, LOCKED.map((f) => `${sha(path.join(ROOT, f))}  ${f}`).join('\n') + '\n');
  const base = {};
  for (const f of files) { const r = rel(f); if (HEX_EXEMPT.has(r)) continue; const n = hexCount(fs.readFileSync(f, 'utf8')); if (n) base[r] = n; }
  fs.writeFileSync(HEX_FILE, JSON.stringify(base, null, 1) + '\n');
  console.log('سُجّلت البصمات وخط الأساس. استعمل هذا فقط بعد موافقة صريحة من مالك الموقع.');
  process.exit(0);
}

const errs = [];
// 1) الملفات المقفلة
for (const line of fs.readFileSync(LOCK_FILE, 'utf8').trim().split('\n')) {
  const hash = line.slice(0, 64), f = line.slice(66);
  if (!fs.existsSync(path.join(ROOT, f))) errs.push(`ملف هوية مقفل محذوف: ${f}`);
  else if (sha(path.join(ROOT, f)) !== hash) errs.push(`ملف هوية مقفل تغيّر: ${f} (الرئيسية والألوان المعتمدة لا تُعدَّل دون موافقة المالك)`);
}
const base = JSON.parse(fs.readFileSync(HEX_FILE, 'utf8'));
for (const f of files) {
  const r = rel(f), txt = fs.readFileSync(f, 'utf8');
  // 2) النوافذ المنبثقة
  if (r.endsWith('.tsx')) txt.split('\n').forEach((l, i) => {
    if (/\bfixed inset-0\b/.test(l) && !/hds-overlay|OVERLAY_CLASS|hds-skin/.test(l)) errs.push(`${r}:${i + 1} نافذة منبثقة بلا hds-overlay (استعمل OVERLAY_CLASS أو HeritageModal)`);
  });
  // 3) الخطوط
  for (const m of txt.matchAll(/font-\['([^']+)'\]|font-family:\s*([^;}]+)/g)) {
    const list = (m[1] || m[2]).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '').replace(/\s*!important$/, ''));
    for (const fam of list) if (fam && !fam.startsWith('var(') && !FONTS_OK.includes(fam) && !(['Noto Nastaliq Urdu', 'El Messiri'].includes(fam) && r.startsWith('src/poster/'))) errs.push(`${r}: خط خارج النظام «${fam}»`);
  }
  // 4) الألوان
  if (!HEX_EXEMPT.has(r)) {
    const n = hexCount(txt), allowed = base[r] || 0;
    if (n > allowed) errs.push(`${r}: ${n - allowed} لون hex جديد خارج tokens.css (استعمل متغيرات --hds-* أو فئات Tailwind)`);
  }
}
if (errs.length) { console.error(errs.map((e) => '✗ ' + e).join('\n') + `\n\n${errs.length} مخالفة لنظام الهوية (docs/DESIGN-SYSTEM.md).`); process.exit(1); }
console.log(`✓ حارس الهوية: الملفات المقفلة سليمة، و${files.length} ملفاً بلا نوافذ أو خطوط أو ألوان خارج النظام.`);
