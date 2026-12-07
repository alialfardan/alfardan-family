/**
 * أدوات مشتركة لقراءة Firestore عبر REST بإعدادات الويب العامة (بلا أسرار).
 * القراءة مسموحة للجميع في قواعد Firestore لهذه المجموعات.
 * عند تعيين FIRESTORE_EMULATOR_HOST تُستخدم قاعدة البيانات التجريبية المحلية.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf8'));
  const { apiKey, projectId, firestoreDatabaseId } = cfg;
  if (!apiKey || !projectId) throw new Error('إعدادات Firebase ناقصة في firebase-applet-config.json');
  const emu = process.env.FIRESTORE_EMULATOR_HOST;
  // المحاكي المحلي لا يدعم قواعد البيانات المسمّاة، فالاختبار يكون على (default)
  const dbId = emu ? '(default)' : firestoreDatabaseId || '(default)';
  const host = emu ? `http://${emu}` : 'https://firestore.googleapis.com';
  const base = `${host}/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  return { apiKey, projectId, dbId, base, emulator: Boolean(emu) };
}

export function decodeValue(v) {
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

export function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

export function sortKeys(x) {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x && typeof x === 'object') {
    const out = {};
    for (const k of Object.keys(x).sort()) out[k] = sortKeys(x[k]);
    return out;
  }
  return x;
}

function withKey(url, cfg) {
  return cfg.emulator ? url : `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(cfg.apiKey)}`;
}

/** يقرأ مستنداً واحداً. يعيد null إن لم يوجد. */
export async function getDocument(cfg, docPath) {
  const res = await fetch(withKey(`${cfg.base}/${docPath}`, cfg), { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`فشلت قراءة ${docPath}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const doc = await res.json();
  return { id: doc.name.split('/').pop(), updateTime: doc.updateTime, data: decodeFields(doc.fields || {}) };
}

/** يقرأ مجموعة كاملة على صفحات (runQuery مرتبة بالمعرّف). */
export async function listCollection(cfg, collectionId, pageSize = 500) {
  const out = [];
  let cursor = null;
  for (;;) {
    const structuredQuery = {
      from: [{ collectionId }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: pageSize
    };
    if (cursor) structuredQuery.startAt = { values: [{ referenceValue: cursor }], before: false };
    const res = await fetch(withKey(`${cfg.base}:runQuery`, cfg), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(120_000)
    });
    if (!res.ok) throw new Error(`فشلت قراءة ${collectionId}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    const rows = (await res.json()).filter((r) => r.document);
    for (const r of rows) {
      out.push({ id: r.document.name.split('/').pop(), data: decodeFields(r.document.fields || {}) });
    }
    if (rows.length < pageSize) break;
    cursor = rows[rows.length - 1].document.name;
  }
  return out;
}
