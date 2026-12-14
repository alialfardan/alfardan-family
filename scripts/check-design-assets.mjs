#!/usr/bin/env node
/**
 * يتحقق أن الأصول الفنية المعتمدة (الشعار وزخارف الأغصان في public/heritage/) لم تتغير ولم تُحذف،
 * وأن الأرشيف المرجعي design-system/ مطابق لبصماته في design-system/SHA256SUMS.
 * التشغيل: node scripts/check-design-assets.mjs   (يخرج برمز 1 عند أي اختلاف)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DS = path.join(ROOT, 'design-system');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
let bad = 0;
for (const line of fs.readFileSync(path.join(DS, 'SHA256SUMS'), 'utf8').trim().split('\n')) {
  const [hash, rel] = line.split(/\s+\*?/, 2).length === 2 ? [line.slice(0, 64), line.slice(66)] : [];
  const f = path.join(DS, rel);
  if (!fs.existsSync(f)) { console.error(`✗ مفقود: design-system/${rel}`); bad++; continue; }
  if (sha(f) !== hash) { console.error(`✗ تغيّر: design-system/${rel}`); bad++; }
}
// الأصول المنشورة يجب أن تطابق النسخ المحمية بايتاً ببايت
const locked = path.join(DS, 'original-assets', 'approved-logo');
for (const name of fs.readdirSync(path.join(ROOT, 'public', 'heritage'))) {
  const pub = path.join(ROOT, 'public', 'heritage', name), ref = path.join(locked, name);
  if (!fs.existsSync(ref)) { console.error(`✗ أصل جديد غير معتمد في public/heritage: ${name}`); bad++; continue; }
  if (sha(pub) !== sha(ref)) { console.error(`✗ أصل معتمد تغيّر: public/heritage/${name}`); bad++; }
}
for (const name of fs.readdirSync(locked)) {
  if (name.startsWith('logo-family-source')) continue;
  if (!fs.existsSync(path.join(ROOT, 'public', 'heritage', name))) { console.error(`✗ أصل معتمد محذوف: public/heritage/${name}`); bad++; }
}
if (bad) { console.error(`\n${bad} مخالفة: الأصول الفنية المعتمدة لا تُعدَّل دون موافقة المالك.`); process.exit(1); }
console.log('✓ الأصول الفنية المعتمدة والأرشيف المرجعي سليمة.');
