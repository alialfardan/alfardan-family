#!/usr/bin/env node
/**
 * يبني public/tree-snapshot.json من مجموعة tree_people + المستند family_tree/meta.
 *
 * الزائر يحمّل هذا الملف من الموقع مجاناً، ثم يطلب من Firestore فقط من تغيّر بعده.
 * - قبل الترحيل (المجموعة فارغة): لا يكتب شيئاً.
 * - يرفض الكتابة إن نقص عدد الأشخاص أكثر من 10% عن الملف السابق.
 * - لا يعيد الكتابة إن لم يتغيّر شيء.
 *
 * الاستخدام: node scripts/build-tree-snapshot.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig, getDocument, listCollection, sortKeys } from './firestore-rest.mjs';

const OUT_PATH = process.env.TREE_SNAPSHOT_OUT || path.join(ROOT, 'public', 'tree-snapshot.json');
const MAX_SHRINK_RATIO = 0.9;
const DRY_RUN = process.argv.includes('--dry-run');

// '2026-12-07T00:47:49.142123Z' -> ميكروثانية (BigInt)
function toMicros(ts) {
  if (typeof ts !== 'string') return 0n;
  const m = ts.match(/^(.*?:\d\d)(?:\.(\d+))?Z$/);
  if (!m) return 0n;
  const secs = Date.parse(m[1] + 'Z');
  if (!Number.isFinite(secs)) return 0n;
  const frac = (m[2] || '').padEnd(6, '0').slice(0, 6);
  return BigInt(secs) * 1000n + BigInt(frac);
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function main() {
  const cfg = loadConfig();
  // وقت بدء القراءة: يُقرأ على دفعات، فقد يُعدَّل شخص في دفعة سابقة بعد قراءتها.
  // لذلك لا يتجاوز وقت الملف (maxServerTime) بداية القراءة ناقص دقيقتين، فيطلب الزائر ما بعده ولا يفوته شيء.
  const readStartMs = Date.now() - 2 * 60 * 1000;
  let rows;
  try {
    rows = await listCollection(cfg, 'tree_people');
  } catch (err) {
    // قبل الترحيل لا تسمح القواعد بقراءة المجموعة بعد: نتخطى بهدوء ما دام لا يوجد ملف سابق
    if (String(err?.message).includes('HTTP 403') && !fs.existsSync(OUT_PATH)) {
      console.log('✓ tree_people غير متاحة للقراءة بعد (قبل الترحيل)، لا شيء لبنائه.');
      return;
    }
    throw err;
  }
  if (rows.length === 0) {
    // بعد الترحيل لا يصح أن تكون فارغة: قراءة صفرية مع وجود ملف سابق = عطل، فيفشل التشغيل وينبّه المالك
    if (fs.existsSync(OUT_PATH)) fail('قراءة tree_people رجعت فارغة مع وجود ملف سابق — يبقى الملف السابق كما هو، ويلزم الفحص');
    console.log('✓ مجموعة tree_people فارغة (قبل الترحيل)، لا شيء لبنائه.');
    return;
  }
  const people = rows
    .map((r) => r.data)
    .filter((p) => p && typeof p.k === 'string')
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map(sortKeys);
  const metaDoc = await getDocument(cfg, 'family_tree/meta');
  const meta = metaDoc ? sortKeys(metaDoc.data) : null;

  const members = people.filter((p) => p.m).length;
  if (members < 100) fail(`عدد الأفراد المضافين ${members} أقل من 100، لن يُكتب الملف`);

  let previous = null;
  if (fs.existsSync(OUT_PATH)) {
    try {
      previous = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
    } catch {
      console.warn('⚠ الملف السابق غير قابل للقراءة، سيُكتب فوقه');
    }
  }
  const prevCount = Array.isArray(previous?.people) ? previous.people.length : 0;
  if (prevCount && people.length < prevCount * MAX_SHRINK_RATIO) {
    fail(`عدد الأشخاص نزل من ${prevCount} إلى ${people.length} (أكثر من 10%)، لن يُكتب الملف`);
  }

  let maxUpdatedAt = typeof meta?.updatedAt === 'number' ? meta.updatedAt : 0;
  for (const p of people) if (typeof p.updatedAt === 'number' && p.updatedAt > maxUpdatedAt) maxUpdatedAt = p.updatedAt;
  // أحدث وقت خادم (sv): الزائر يطلب من Firestore فقط ما كُتب بعده.
  // يُقرَّب للمللي ثانية نزولاً، فيُعاد قراءة آخر مستند فقط في أسوأ الأحوال.
  let maxSvMicros = 0n;
  for (const p of people) {
    const us = toMicros(p.sv);
    if (us > maxSvMicros) maxSvMicros = us;
  }
  if (people.length && maxSvMicros === 0n) fail('لا يوجد وقت خادم (sv) في المستندات، لن يُكتب الملف');
  const svMs = maxSvMicros ? Number(maxSvMicros / 1000n) : 0;
  const maxServerTime = svMs ? new Date(Math.min(svMs, readStartMs)).toISOString() : null;

  const summary = { people: people.length, members, maxUpdatedAt, maxServerTime };
  if (previous && JSON.stringify(previous.people) === JSON.stringify(people) && JSON.stringify(previous.meta) === JSON.stringify(meta)) {
    console.log('✓ لا تغيير منذ آخر ملف.', JSON.stringify(summary));
    return;
  }
  if (DRY_RUN) {
    console.log('✓ (تجربة فقط) الملف سليم ولم يُكتب.', JSON.stringify(summary));
    return;
  }

  const output = { version: 1, generatedAt: new Date().toISOString(), maxUpdatedAt, maxServerTime, people, meta };
  const tmp = `${OUT_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(output) + '\n', 'utf8');
  JSON.parse(fs.readFileSync(tmp, 'utf8'));
  fs.renameSync(tmp, OUT_PATH);
  console.log(`✓ كُتب ${path.relative(ROOT, OUT_PATH)}`, JSON.stringify(summary));
}

main().catch((err) => fail(err?.stack || String(err)));
