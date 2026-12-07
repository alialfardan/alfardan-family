/**
 * يحوّل الصور الشخصية وصور القبور من Firestore إلى ملفات صور ثابتة داخل dist/photos
 * أثناء النشر، حتى يحمّلها الزوار بلا أي قراءة من Firestore.
 *
 * - لا تُحفظ الصور في المستودع (تبقى في ذاكرة GitHub Actions بين النشرات وفي نسخة الموقع المنشورة).
 * - كل نشر يقرأ فقط الصور التي تغيّرت منذ آخر بناء (updatedAt)، وقراءة كاملة مرة أسبوعياً لالتقاط الحذف.
 * - إن فشلت القراءة (مثلاً نفاد الحصة) يستمر النشر بالصور المحفوظة من المرة السابقة، ولا يفشل.
 *
 * البيئة: PHOTO_CACHE_DIR (افتراضي .photo-cache) و PHOTO_OUT_DIR (افتراضي dist/photos)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadConfig, decodeFields, ROOT } from './firestore-rest.mjs';

const CACHE = path.resolve(ROOT, process.env.PHOTO_CACHE_DIR || '.photo-cache');
const OUT = path.resolve(ROOT, process.env.PHOTO_OUT_DIR || 'dist/photos');
const FULL_EVERY_MS = 7 * 24 * 3600 * 1000;
const MARGIN_MS = 10 * 60 * 1000;
const { apiKey, base } = loadConfig();

const SOURCES = [
  { col: 'member_avatars', kind: 'avatars', dir: 'a' },
  { col: 'grave_photos', kind: 'graves', dir: 'g' }
];

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function fileName(key) {
  return /^[A-Za-z0-9_-]{1,80}$/.test(key) ? key : 'x' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 16);
}

const EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

async function listAll(col) {
  const out = [];
  let pageToken = '';
  do {
    const url = `${base}/${col}?key=${apiKey}&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${col}: HTTP ${r.status} ${(await r.text()).slice(0, 160)}`);
    const j = await r.json();
    for (const d of j.documents || []) out.push({ id: d.name.split('/').pop(), ...decodeFields(d.fields || {}) });
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

async function changedSince(col, since) {
  const r = await fetch(`${base}:runQuery?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: col }],
        where: { fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN', value: { integerValue: String(since) } } }
      }
    })
  });
  if (!r.ok) throw new Error(`${col}: HTTP ${r.status} ${(await r.text()).slice(0, 160)}`);
  return (await r.json()).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...decodeFields(x.document.fields || {}) }));
}

function applyDoc(state, src, d) {
  const key = typeof d.key === 'string' && d.key ? d.key : d.id;
  const entries = state[src.kind];
  const removeEntry = () => {
    const old = entries[key];
    if (old) fs.rmSync(path.join(CACHE, old.f), { force: true });
    delete entries[key];
  };
  const updatedAt = typeof d.updatedAt === 'number' ? d.updatedAt : 0;
  if (updatedAt > (state.max[src.kind] || 0)) state.max[src.kind] = updatedAt;
  if (d.deleted || typeof d.dataUrl !== 'string' || !d.dataUrl) return removeEntry();
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(d.dataUrl);
  if (!m || !EXT[m[1]]) return removeEntry(); // ليست صورة مضمّنة: تبقى تُقرأ من Firestore
  const f = `${src.dir}/${fileName(key)}.${EXT[m[1]]}`;
  const old = entries[key];
  if (old && old.f !== f) fs.rmSync(path.join(CACHE, old.f), { force: true });
  fs.mkdirSync(path.join(CACHE, src.dir), { recursive: true });
  fs.writeFileSync(path.join(CACHE, f), Buffer.from(m[2], 'base64'));
  // للقبور: رقم النسخة v نفسه المكتوب في رابط gphoto:key?v=
  const v = src.kind === 'graves' && typeof d.v === 'number' ? d.v : updatedAt;
  entries[key] = { f, v };
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  const statePath = path.join(CACHE, 'state.json');
  let state = readJson(statePath, null);
  const now = Date.now();
  const full = !state || !state.lastFull || now - state.lastFull > FULL_EVERY_MS;
  if (!state || full) state = { lastFull: 0, max: {}, avatars: state?.avatars || {}, graves: state?.graves || {} };

  let reads = 0;
  let ok = true;
  for (const src of SOURCES) {
    try {
      if (full) {
        const docs = await listAll(src.col);
        reads += docs.length;
        const seen = new Set();
        for (const d of docs) {
          applyDoc(state, src, d);
          seen.add(typeof d.key === 'string' && d.key ? d.key : d.id);
        }
        // ما لم يعد موجوداً في Firestore يُحذف
        for (const key of Object.keys(state[src.kind])) {
          if (!seen.has(key)) {
            fs.rmSync(path.join(CACHE, state[src.kind][key].f), { force: true });
            delete state[src.kind][key];
          }
        }
      } else {
        const since = Math.max(0, (state.max[src.kind] || 0) - MARGIN_MS);
        const docs = await changedSince(src.col, since);
        reads += Math.max(1, docs.length);
        for (const d of docs) applyDoc(state, src, d);
      }
    } catch (err) {
      ok = false;
      console.warn(`⚠️ تعذّرت قراءة ${src.col}: ${err.message} — نستمر بالصور المحفوظة`);
    }
  }
  if (full && ok) state.lastFull = now;
  fs.writeFileSync(statePath, JSON.stringify(state));

  // النسخ إلى مجلد النشر
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const src of SOURCES) {
    const from = path.join(CACHE, src.dir);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(OUT, src.dir), { recursive: true });
  }
  const manifest = {
    generatedAt: new Date(now).toISOString(),
    // الصور التي تغيّرت بعد هذا الوقت تُقرأ من Firestore حتى البناء التالي
    since: { avatars: state.max.avatars || 0, graves: state.max.graves || 0 },
    avatars: Object.fromEntries(Object.entries(state.avatars).map(([k, e]) => [k, `${e.f}?v=${e.v}`])),
    graves: Object.fromEntries(Object.entries(state.graves).map(([k, e]) => [k, { f: e.f, v: e.v }]))
  };
  // لا ملف للصور إن لم تُبنَ مرة واحدة على الأقل: الموقع يرجع للقراءة من Firestore كالسابق
  if (!Object.keys(manifest.avatars).length && !Object.keys(manifest.graves).length) {
    console.warn('⚠️ لا توجد صور ثابتة بعد — لن يُنشأ manifest');
    return;
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
  const size = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) : 0);
  console.log(
    `✓ صور ثابتة: ${Object.keys(manifest.avatars).length} شخصية (${Math.round(size(path.join(OUT, 'a')) / 1048576)}MB)، ` +
      `${Object.keys(manifest.graves).length} قبر (${Math.round(size(path.join(OUT, 'g')) / 1048576)}MB) — ` +
      `${full ? 'قراءة كاملة' : 'فروقات فقط'}، نحو ${reads} قراءة`
  );
}

main().catch((e) => {
  // لا نُفشل النشر بسبب الصور
  console.warn('⚠️ build-photo-files:', e?.message || e);
});
