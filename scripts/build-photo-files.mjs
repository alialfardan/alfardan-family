/**
 * يحوّل الصور الشخصية وصور القبور المستخدمة في الشجرة إلى ملفات صور ثابتة داخل dist/photos
 * أثناء النشر، حتى يحمّلها الزوار بلا أي قراءة من Firestore.
 *
 * - يعرف الصور المطلوبة من ملف الشجرة الليلي public/tree-snapshot.json (روابط cloud:… و gphoto:…).
 * - يطلب كل صورة باسمها (مثل الزائر تماماً)، لا قائمة المجموعة، وفقط ما تغيّر رقم نسخته منذ آخر بناء.
 * - لا تُحفظ الصور في المستودع (تبقى في ذاكرة GitHub Actions بين النشرات وفي نسخة الموقع المنشورة).
 * - إن فشلت القراءة يستمر النشر بالصور المحفوظة من المرة السابقة، ولا يفشل.
 *
 * البيئة: PHOTO_CACHE_DIR (افتراضي .photo-cache) و PHOTO_OUT_DIR (افتراضي dist/photos)
 *         SNAPSHOT_FILE (افتراضي public/tree-snapshot.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadConfig, getDocument, ROOT } from './firestore-rest.mjs';

const CACHE = path.resolve(ROOT, process.env.PHOTO_CACHE_DIR || '.photo-cache');
const OUT = path.resolve(ROOT, process.env.PHOTO_OUT_DIR || 'dist/photos');
const SNAPSHOT = path.resolve(ROOT, process.env.SNAPSHOT_FILE || 'public/tree-snapshot.json');
const MAX_FETCH = 400; // سقف أمان لعدد الصور المطلوبة في نشر واحد
const EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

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

/** «cloud:key?v=123» أو «gphoto:key?v=123» ← { key, v } */
function parseRef(url, prefix) {
  if (typeof url !== 'string' || !url.startsWith(prefix)) return null;
  const [key, q] = url.slice(prefix.length).split('?');
  const m = /(?:^|&)v=(\d+)/.exec(q || '');
  return key ? { key, v: m ? Number(m[1]) : 0 } : null;
}

/** الصور التي تستخدمها الشجرة فعلاً، مع أحدث رقم نسخة لكل صورة. */
function wantedFromSnapshot() {
  const snap = readJson(SNAPSHOT, null);
  const people = Array.isArray(snap?.people) ? snap.people : Object.values(snap?.people || {});
  const want = { avatars: new Map(), graves: new Map() };
  const add = (map, ref) => {
    if (ref && (!map.has(ref.key) || map.get(ref.key) < ref.v)) map.set(ref.key, ref.v);
  };
  for (const p of people) {
    add(want.avatars, parseRef(p?.ph, 'cloud:'));
    for (const src of [p?.ov, p?.m]) {
      const g = src?.graveImageUrl;
      add(want.graves, parseRef(g, 'gphoto:'));
      add(want.avatars, parseRef(g, 'cloud:')); // صور قبور قديمة محفوظة مع الصور الشخصية (grave_…)
    }
  }
  return want;
}

const SOURCES = [
  { col: 'member_avatars', kind: 'avatars', dir: 'a' },
  { col: 'grave_photos', kind: 'graves', dir: 'g' }
];

function writeImage(state, src, key, d, wantV) {
  const entries = state[src.kind];
  const remove = () => {
    if (entries[key]) fs.rmSync(path.join(CACHE, entries[key].f), { force: true });
    delete entries[key];
  };
  if (!d || d.deleted || typeof d.dataUrl !== 'string' || !d.dataUrl) return remove();
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(d.dataUrl);
  if (!m || !EXT[m[1]]) return remove(); // ليست صورة مضمّنة: تبقى تُقرأ من Firestore
  const f = `${src.dir}/${fileName(key)}.${EXT[m[1]]}`;
  if (entries[key] && entries[key].f !== f) fs.rmSync(path.join(CACHE, entries[key].f), { force: true });
  fs.mkdirSync(path.join(CACHE, src.dir), { recursive: true });
  fs.writeFileSync(path.join(CACHE, f), Buffer.from(m[2], 'base64'));
  const updatedAt = typeof d.updatedAt === 'number' ? d.updatedAt : 0;
  // رقم النسخة: للقبور v المكتوب في gphoto:…?v=، وللصور الشخصية أكبر الرقمين
  const v = src.kind === 'graves' && typeof d.v === 'number' ? d.v : Math.max(updatedAt, wantV);
  entries[key] = { f, v, updatedAt };
}

async function main() {
  const cfg = loadConfig();
  fs.mkdirSync(CACHE, { recursive: true });
  const statePath = path.join(CACHE, 'state.json');
  const prev = readJson(statePath, {});
  const state = { avatars: prev.avatars || {}, graves: prev.graves || {} };
  const want = wantedFromSnapshot();

  // ما لم تعد الشجرة تستخدمه يُحذف من الذاكرة
  for (const src of SOURCES) {
    for (const key of Object.keys(state[src.kind])) {
      if (!want[src.kind].has(key)) {
        fs.rmSync(path.join(CACHE, state[src.kind][key].f), { force: true });
        delete state[src.kind][key];
      }
    }
  }

  // المطلوب جلبه: الجديد، أو ما صار رقم نسخته أحدث من المحفوظ
  const jobs = [];
  for (const src of SOURCES) {
    for (const [key, v] of want[src.kind]) {
      const have = state[src.kind][key];
      if (!have || have.v < v) jobs.push({ src, key, v });
    }
  }
  if (jobs.length > MAX_FETCH) {
    console.warn(`⚠️ ${jobs.length} صورة مطلوبة — أكثر من السقف ${MAX_FETCH}؛ تُجلب ${MAX_FETCH} الآن والباقي في النشر التالي`);
    jobs.length = MAX_FETCH;
  }

  let fetched = 0;
  let failed = 0;
  let stop = false;
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && !stop) {
        const { src, key, v } = queue.shift();
        try {
          const doc = await getDocument(cfg, `${src.col}/${encodeURIComponent(key)}`);
          writeImage(state, src, key, doc?.data || null, v);
          fetched++;
        } catch (err) {
          failed++;
          // نفاد الحصة أو رفض: لا نكمل الطلبات، ونستمر بالمحفوظ
          if (/HTTP (429|403)/.test(String(err?.message))) stop = true;
          if (failed <= 3) console.warn(`⚠️ تعذّرت قراءة ${src.col}/${key}: ${String(err?.message).slice(0, 160)}`);
        }
      }
    })
  );
  fs.writeFileSync(statePath, JSON.stringify(state));

  // النسخ إلى مجلد النشر
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const src of SOURCES) {
    const from = path.join(CACHE, src.dir);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(OUT, src.dir), { recursive: true });
  }
  const maxUpdated = (kind) => Object.values(state[kind]).reduce((n, e) => Math.max(n, e.updatedAt || 0), 0);
  const manifest = {
    generatedAt: new Date().toISOString(),
    // الصور التي تغيّرت بعد هذا الوقت تُقرأ من Firestore حتى البناء التالي
    since: { avatars: maxUpdated('avatars'), graves: maxUpdated('graves') },
    avatars: Object.fromEntries(Object.entries(state.avatars).map(([k, e]) => [k, `${e.f}?v=${e.v}`])),
    graves: Object.fromEntries(Object.entries(state.graves).map(([k, e]) => [k, { f: e.f, v: e.v }]))
  };
  const count = Object.keys(manifest.avatars).length + Object.keys(manifest.graves).length;
  if (!count) {
    console.warn('⚠️ لا توجد صور ثابتة بعد — لن يُنشأ manifest');
    return;
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
  const size = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) : 0);
  console.log(
    `✓ صور ثابتة: ${Object.keys(manifest.avatars).length} شخصية، ${Object.keys(manifest.graves).length} قبر ` +
      `(${Math.round((size(path.join(OUT, 'a')) + size(path.join(OUT, 'g'))) / 1048576)}MB) — ` +
      `جُلب ${fetched} مستنداً بالاسم${failed ? `، وتعذّر ${failed}` : ''}`
  );
}

main().catch((e) => {
  // لا نُفشل النشر بسبب الصور
  console.warn('⚠️ build-photo-files:', e?.message || e);
});
