#!/usr/bin/env node
/**
 * نسخة احتياطية يومية لشجرة العائلة من Firestore إلى GitHub.
 *
 * - يقرأ مستنداً واحداً فقط: family_tree/state (قراءة واحدة من الحصة اليومية).
 * - القراءة عامة في قواعد Firestore، فلا يحتاج أي مفتاح سري؛ يستخدم إعدادات
 *   الويب العامة الموجودة أصلاً في firebase-applet-config.json.
 * - يكتب فقط في backups/firestore/family_tree_state.json
 *   ولا يلمس ملفات بيانات الموقع (src/data/initialTreeData.json وغيرها).
 * - يرفض الحفظ إذا كانت النسخة فارغة أو أصغر بكثير من السابقة.
 *
 * الاستخدام: node scripts/backup-firestore.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(ROOT, 'firebase-applet-config.json');
const OUT_PATH = path.join(ROOT, 'backups', 'firestore', 'family_tree_state.json');

// حدود الأمان
const MIN_MEMBERS = 100; // أقل عدد مقبول للأفراد المضافين
const MAX_SHRINK_RATIO = 0.9; // لا تُقبل نسخة فيها أقل من 90% من أفراد النسخة السابقة
const DRY_RUN = process.argv.includes('--dry-run');

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

// تحويل صيغة Firestore REST إلى JSON عادي
function decodeValue(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  throw new Error(`نوع قيمة غير معروف: ${Object.keys(v).join(',')}`);
}

function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

// ترتيب المفاتيح ثابت حتى تكون الفروقات في GitHub صغيرة وواضحة
function sortKeys(x) {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x && typeof x === 'object') {
    const out = {};
    for (const k of Object.keys(x).sort()) out[k] = sortKeys(x[k]);
    return out;
  }
  return x;
}

async function main() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const { apiKey, projectId, firestoreDatabaseId } = cfg;
  if (!apiKey || !projectId) fail('إعدادات Firebase ناقصة في firebase-applet-config.json');
  const dbId = firestoreDatabaseId || '(default)';

  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/${encodeURIComponent(dbId)}/documents/family_tree/state?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) {
    // المشروع الجديد (منذ 9 ديسمبر 2026) لا يحوي المستند القديم المجمّد؛
    // النسخة اليومية هي public/tree-snapshot.json، وآخر نسخة من المستند القديم تبقى في backups/
    console.log('✓ لا يوجد family_tree/state في هذا المشروع؛ النسخة اليومية هي tree-snapshot.json');
    return;
  }
  if (!res.ok) fail(`فشلت القراءة من Firestore: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const doc = await res.json();
  if (!doc || !doc.fields) fail('المستند family_tree/state فارغ أو غير موجود');

  const state = sortKeys(decodeFields(doc.fields));
  const members = Array.isArray(state.members) ? state.members : [];

  // فحوص السلامة
  if (members.length < MIN_MEMBERS) fail(`عدد الأفراد ${members.length} أقل من الحد الأدنى ${MIN_MEMBERS}، لن تُحفظ النسخة`);
  if (members.some((m) => !m || typeof m.id !== 'string' || !m.id)) fail('يوجد فرد بلا معرّف، لن تُحفظ النسخة');

  let previous = null;
  if (fs.existsSync(OUT_PATH)) {
    try {
      previous = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
    } catch {
      console.warn('⚠ النسخة السابقة غير قابلة للقراءة، سيُكتب فوقها');
    }
  }
  const prevCount = Array.isArray(previous?.state?.members) ? previous.state.members.length : 0;
  if (prevCount && members.length < prevCount * MAX_SHRINK_RATIO) {
    fail(`عدد الأفراد نزل من ${prevCount} إلى ${members.length} (أكثر من 10%)، لن تُحفظ النسخة. راجع البيانات يدوياً.`);
  }

  const summary = {
    members: members.length,
    photos: Object.keys(state.photos || {}).length,
    spouses: Object.keys(state.spouses || {}).length,
    mothers: Object.keys(state.mothers || {}).length,
    overrides: Object.keys(state.over || {}).length,
    removed: Array.isArray(state.removed) ? state.removed.length : 0,
    archivalPhotos: Array.isArray(state.archivalPhotos) ? state.archivalPhotos.length : 0,
    notableFigures: Array.isArray(state.notableFigures) ? state.notableFigures.length : 0
  };

  // إذا لم يتغير المحتوى لا نعيد الكتابة (حتى لا يتغير وقت النسخ فقط)
  if (previous && JSON.stringify(previous.state) === JSON.stringify(state)) {
    console.log('✓ لا تغيير منذ آخر نسخة.', JSON.stringify(summary));
    return;
  }

  const output = {
    source: `firestore:${dbId}/family_tree/state`,
    firestoreUpdateTime: doc.updateTime || null,
    summary,
    state
  };

  if (DRY_RUN) {
    console.log('✓ (تجربة فقط) النسخة سليمة ولم تُكتب.', JSON.stringify(summary));
    return;
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  const tmp = `${OUT_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(output, null, 1) + '\n', 'utf8');
  JSON.parse(fs.readFileSync(tmp, 'utf8')); // تأكد أن الملف المكتوب سليم قبل الاستبدال
  fs.renameSync(tmp, OUT_PATH);
  console.log(`✓ حُفظت النسخة: ${path.relative(ROOT, OUT_PATH)}`, JSON.stringify(summary));
  if (prevCount) console.log(`  الأفراد: ${prevCount} ← ${members.length}`);
}

main().catch((err) => fail(err?.stack || String(err)));
