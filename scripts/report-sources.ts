/**
 * مصادر التقرير اليومي المفصّل (قراءة فقط):
 *  - Firebase: عدادات الاستهلاك من Cloud Monitoring، وطلبات المشرفين وتغييرات الشجرة من Firestore.
 *    الدخول بحساب الخدمة site-reporter (أدوار قراءة فقط) عبر Workload Identity من GitHub، بلا مفاتيح.
 *  - Cloudflare: إحصاءات R2 وخدمات Workers من GraphQL (CLOUDFLARE_READ_TOKEN أو CLOUDFLARE_API_TOKEN).
 *  - GitHub: نتائج الإجراءات خلال آخر 24 ساعة.
 * كل مصدر مستقل: إن تعذّر أحدها يُكتب «غير متاح» ويكمل التقرير.
 */

const PROJECT = 'alfardan-family';
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const GCP = process.env.GCP_TOKEN || '';
const CF = process.env.CLOUDFLARE_READ_TOKEN || process.env.CLOUDFLARE_API_TOKEN || '';
const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const REPO = process.env.GITHUB_REPOSITORY || 'alialfardan/alfardan-family';
const GH = process.env.GITHUB_TOKEN || '';

export const LIMITS = {
  fsReads: 50_000,
  fsWrites: 20_000,
  fsDeletes: 20_000,
  r2StorageBytes: 10 * 1024 ** 3,
  r2ClassA: 1_000_000,
  r2ClassB: 10_000_000,
  workerRequests: 100_000
};

const DAY = 24 * 3600 * 1000;

/** بداية يوم الحصة في Firebase: منتصف الليل بتوقيت المحيط الهادئ (11:00 بتوقيت البحرين شتاءً). */
export function quotaDayStart(now = new Date()): Date {
  const pt = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const offset = now.getTime() - pt.getTime();
  pt.setHours(0, 0, 0, 0);
  return new Date(pt.getTime() + offset);
}

// ===== Firebase: الاستهلاك =====
async function metricSum(metric: string, start: Date, end: Date): Promise<number> {
  const secs = Math.max(60, Math.ceil((end.getTime() - start.getTime()) / 1000));
  const f = encodeURIComponent(`metric.type="firestore.googleapis.com/${metric}"`);
  const url =
    `https://monitoring.googleapis.com/v3/projects/${PROJECT}/timeSeries?filter=${f}` +
    `&interval.startTime=${start.toISOString()}&interval.endTime=${end.toISOString()}` +
    `&aggregation.alignmentPeriod=${secs}s&aggregation.perSeriesAligner=ALIGN_SUM&aggregation.crossSeriesReducer=REDUCE_SUM`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${GCP}` } });
  const j: any = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
  let sum = 0;
  for (const ts of j.timeSeries || []) for (const p of ts.points || []) sum += Number(p.value?.int64Value || 0);
  return sum;
}

export interface FirebaseUsage {
  today: { reads: number; writes: number; deletes: number; since: Date };
  last24: { reads: number; writes: number; deletes: number };
}

export async function firebaseUsage(): Promise<FirebaseUsage> {
  if (!GCP) throw new Error('لا يوجد دخول إلى Google');
  const now = new Date();
  const since = quotaDayStart(now);
  const ago = new Date(now.getTime() - DAY);
  const [r1, w1, d1, r2, w2, d2] = await Promise.all([
    metricSum('document/read_ops_count', since, now),
    metricSum('document/write_ops_count', since, now),
    metricSum('document/delete_ops_count', since, now),
    metricSum('document/read_ops_count', ago, now),
    metricSum('document/write_ops_count', ago, now),
    metricSum('document/delete_ops_count', ago, now)
  ]);
  return { today: { reads: r1, writes: w1, deletes: d1, since }, last24: { reads: r2, writes: w2, deletes: d2 } };
}

// ===== Firestore: استعلامات صغيرة =====
type Val = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean };
const num = (v?: Val) => Number(v?.integerValue ?? v?.doubleValue ?? 0);
const str = (v?: Val) => v?.stringValue ?? '';

async function runQuery(structuredQuery: Record<string, unknown>): Promise<Array<Record<string, Val>>> {
  const r = await fetch(`${FS}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GCP}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery })
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || j?.[0]?.error?.message || `HTTP ${r.status}`);
  return (j as any[]).filter((x) => x.document).map((x) => x.document.fields || {});
}

const select = (...f: string[]) => ({ fields: f.map((fieldPath) => ({ fieldPath })) });
const where = (field: string, op: string, value: Val) => ({ fieldFilter: { field: { fieldPath: field }, op, value } });

export interface ModeratorStats {
  name: string;
  submitted: number;
  approved: number;
  rejected: number;
  withdrawn: number;
  pendingNow: number;
  people: number;
}

export interface ModerationReport {
  byModerator: ModeratorStats[];
  pendingTotal: number;
  oldestPendingHours: number | null;
}

export async function moderation(): Promise<ModerationReport> {
  if (!GCP) throw new Error('لا يوجد دخول إلى Google');
  const since = Date.now() - DAY;
  const fields = select('by', 'byName', 'status', 'createdAt', 'reviewedAt', 'people');
  const [recent, reviewed, pending, roles] = await Promise.all([
    runQuery({ from: [{ collectionId: 'pending_changes' }], select: fields, where: where('createdAt', 'GREATER_THAN_OR_EQUAL', { integerValue: String(since) }) }),
    runQuery({ from: [{ collectionId: 'pending_changes' }], select: fields, where: where('reviewedAt', 'GREATER_THAN_OR_EQUAL', { integerValue: String(since) }) }),
    runQuery({ from: [{ collectionId: 'pending_changes' }], select: fields, where: where('status', 'EQUAL', { stringValue: 'pending' }) }),
    runQuery({ from: [{ collectionId: 'admin_roles' }], select: select('uid', 'name', 'active') })
  ]);
  const map = new Map<string, ModeratorStats>();
  const get = (uid: string, name: string) => {
    if (!map.has(uid)) map.set(uid, { name: name || 'مشرف', submitted: 0, approved: 0, rejected: 0, withdrawn: 0, pendingNow: 0, people: 0 });
    return map.get(uid)!;
  };
  for (const r of roles) if ((r.active as Val)?.booleanValue !== false) get(str(r.uid), str(r.name));
  for (const c of recent) {
    const m = get(str(c.by), str(c.byName));
    m.submitted++;
    m.people += ((c.people as any)?.arrayValue?.values || []).length;
  }
  for (const c of reviewed) {
    const m = get(str(c.by), str(c.byName));
    const s = str(c.status);
    if (s === 'approved') m.approved++;
    else if (s === 'rejected') m.rejected++;
    else if (s === 'withdrawn') m.withdrawn++;
  }
  let oldest: number | null = null;
  for (const c of pending) {
    get(str(c.by), str(c.byName)).pendingNow++;
    const t = num(c.createdAt);
    if (t && (oldest === null || t < oldest)) oldest = t;
  }
  return {
    byModerator: [...map.values()],
    pendingTotal: pending.length,
    oldestPendingHours: oldest ? Math.round((Date.now() - oldest) / 3600000) : null
  };
}

/** مفاتيح الأشخاص الذين تغيّروا خلال آخر 24 ساعة (حقل sv بوقت الخادم). */
export async function changedPeople(): Promise<string[]> {
  if (!GCP) throw new Error('لا يوجد دخول إلى Google');
  const since = new Date(Date.now() - DAY).toISOString();
  const rows = await runQuery({
    from: [{ collectionId: 'tree_people' }],
    select: select('k'),
    where: { fieldFilter: { field: { fieldPath: 'sv' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } }
  });
  return rows.map((r) => str(r.k)).filter(Boolean);
}

// ===== Cloudflare =====
async function cfGraphQL(query: string, variables: Record<string, unknown>): Promise<any> {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  const j: any = await r.json();
  if (j.errors?.length) throw new Error(j.errors[0].message);
  return j.data;
}

async function cfAccount(): Promise<string> {
  if (CF_ACCOUNT) return CF_ACCOUNT;
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts', { headers: { Authorization: `Bearer ${CF}` } });
  const j: any = await r.json();
  const id = j?.result?.[0]?.id;
  if (!id) throw new Error('تعذّر معرفة حساب Cloudflare');
  return id;
}

export interface CloudflareReport {
  objects: number;
  bytes: number;
  newObjects24: number;
  classA: number; // منذ بداية الشهر
  classB: number;
  workers: Array<{ name: string; requests: number; errors: number }>;
}

const CLASS_B = new Set(['GetObject', 'HeadObject', 'HeadBucket', 'GetBucketEncryption', 'GetBucketLocation', 'GetBucketCors', 'GetBucketLifecycleConfiguration', 'GetBucketNotificationConfiguration']);
const FREE_OPS = new Set(['DeleteObject', 'DeleteObjects', 'AbortMultipartUpload']);

export async function cloudflare(): Promise<CloudflareReport> {
  if (!CF) throw new Error('لا يوجد مفتاح Cloudflare');
  const account = await cfAccount();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const dayAgo = new Date(now.getTime() - DAY);
  const data = await cfGraphQL(
    `query($a:String!,$m:Time!,$d:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){
      ops: r2OperationsAdaptiveGroups(limit:100,filter:{datetime_geq:$m,datetime_leq:$e}){sum{requests} dimensions{actionType}}
      st: r2StorageAdaptiveGroups(limit:1,filter:{datetime_geq:$d,datetime_leq:$e},orderBy:[datetime_DESC]){max{objectCount payloadSize metadataSize} dimensions{datetime}}
      st0: r2StorageAdaptiveGroups(limit:1,filter:{datetime_geq:$d,datetime_leq:$e},orderBy:[datetime_ASC]){max{objectCount} dimensions{datetime}}
      w: workersInvocationsAdaptive(limit:50,filter:{datetime_geq:$d,datetime_leq:$e}){sum{requests errors} dimensions{scriptName}}
    }}}`,
    { a: account, m: monthStart.toISOString(), d: dayAgo.toISOString(), e: now.toISOString() }
  );
  const acc = data?.viewer?.accounts?.[0] || {};
  let classA = 0;
  let classB = 0;
  for (const g of acc.ops || []) {
    const t = g.dimensions?.actionType || '';
    if (FREE_OPS.has(t)) continue;
    if (CLASS_B.has(t)) classB += g.sum.requests;
    else classA += g.sum.requests;
  }
  const st = acc.st?.[0]?.max || {};
  const workers = new Map<string, { name: string; requests: number; errors: number }>();
  for (const g of acc.w || []) {
    const n = g.dimensions?.scriptName || '?';
    const w = workers.get(n) || { name: n, requests: 0, errors: 0 };
    w.requests += g.sum.requests;
    w.errors += g.sum.errors;
    workers.set(n, w);
  }
  // العدد والحجم الدقيقان من قائمة الملفات نفسها (إحصاءات التخزين في GraphQL تتأخر ساعات)
  let objects = Number(st.objectCount || 0);
  let bytes = Number(st.payloadSize || 0) + Number(st.metadataSize || 0);
  let newObjects24 = Math.max(0, objects - Number(acc.st0?.[0]?.max?.objectCount || 0));
  try {
    let cursor = '';
    let o = 0, b = 0, fresh = 0;
    for (let page = 0; page < 50; page++) {
      const r = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/alfardan-photos/objects?per_page=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { headers: { Authorization: `Bearer ${CF}` } }
      );
      const j: any = await r.json();
      if (!j.success) throw new Error(j.errors?.[0]?.message || `HTTP ${r.status}`);
      for (const x of j.result || []) {
        o++;
        b += Number(x.size || 0);
        if (Date.parse(x.last_modified) >= now.getTime() - DAY) fresh++;
      }
      cursor = j.result_info?.cursor || '';
      if (!j.result_info?.is_truncated || !cursor) break;
    }
    objects = o;
    bytes = b;
    newObjects24 = fresh;
  } catch {
    /* نكتفي بأرقام GraphQL */
  }
  return {
    objects,
    bytes,
    newObjects24,
    classA,
    classB,
    workers: [...workers.values()].sort((a, b) => b.requests - a.requests)
  };
}

// ===== زوار الموقع (Cloudflare Web Analytics) =====
/** معرّف موقع alfardanfamily.com في Web Analytics (عام، ليس سراً) */
const SITE_TAG = process.env.CF_SITE_TAG || '02a3213697c442bb8c057c74a3dcb6f1';

export interface VisitorsReport {
  days: Array<{ date: string; visits: number; views: number }>; // آخر 7 أيام (تاريخ UTC)
  countries: Array<{ name: string; visits: number }>; // الأمس
  devices: Array<{ name: string; visits: number }>; // الأمس
}

export async function visitors(): Promise<VisitorsReport> {
  if (!CF) throw new Error('لا يوجد مفتاح Cloudflare');
  const account = await cfAccount();
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const today = new Date();
  const yesterday = ymd(new Date(today.getTime() - DAY));
  const weekAgo = ymd(new Date(today.getTime() - 7 * DAY));
  const data = await cfGraphQL(
    `query($a:String!,$s:String!,$w:Date!,$y:Date!,$t:Date!){viewer{accounts(filter:{accountTag:$a}){
      d: rumPageloadEventsAdaptiveGroups(limit:20,filter:{siteTag:$s,date_geq:$w,date_lt:$t},orderBy:[date_ASC]){count sum{visits} dimensions{date}}
      c: rumPageloadEventsAdaptiveGroups(limit:6,filter:{siteTag:$s,date:$y},orderBy:[sum_visits_DESC]){sum{visits} dimensions{countryName}}
      v: rumPageloadEventsAdaptiveGroups(limit:6,filter:{siteTag:$s,date:$y},orderBy:[sum_visits_DESC]){sum{visits} dimensions{deviceType}}
    }}}`,
    { a: account, s: SITE_TAG, w: weekAgo, y: yesterday, t: ymd(today) }
  );
  const acc = data?.viewer?.accounts?.[0] || {};
  return {
    days: (acc.d || []).map((g: any) => ({ date: g.dimensions.date, visits: g.sum.visits, views: g.count })),
    countries: (acc.c || []).map((g: any) => ({ name: g.dimensions.countryName || '?', visits: g.sum.visits })),
    devices: (acc.v || []).map((g: any) => ({ name: g.dimensions.deviceType || '?', visits: g.sum.visits }))
  };
}

// ===== GitHub =====
export interface GithubReport {
  total: number;
  failed: Array<{ name: string; url: string }>;
  byWorkflow: Array<{ name: string; ok: number; fail: number }>;
  deploys: number;
}

export async function github(): Promise<GithubReport> {
  const since = new Date(Date.now() - DAY).toISOString().slice(0, 19);
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?per_page=100&created=>=${since}`, {
    headers: { Accept: 'application/vnd.github+json', ...(GH ? { Authorization: `Bearer ${GH}` } : {}) }
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const runs: any[] = (await r.json()).workflow_runs || [];
  const by = new Map<string, { name: string; ok: number; fail: number }>();
  const failed: GithubReport['failed'] = [];
  let deploys = 0;
  for (const run of runs) {
    if (run.status !== 'completed' || run.conclusion === 'skipped' || run.conclusion === 'cancelled') continue;
    const w = by.get(run.name) || { name: run.name, ok: 0, fail: 0 };
    if (run.conclusion === 'success') w.ok++;
    else {
      w.fail++;
      failed.push({ name: run.name, url: run.html_url });
    }
    if (run.path?.endsWith('deploy.yml') && run.conclusion === 'success') deploys++;
    by.set(run.name, w);
  }
  return { total: runs.length, failed, byWorkflow: [...by.values()].sort((a, b) => b.ok + b.fail - (a.ok + a.fail)), deploys };
}

export const pct = (n: number, of: number) => Math.round((n / of) * 1000) / 10;
export const fmtBytes = (b: number) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} غيغابايت` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} ميغابايت` : `${Math.round(b / 1024)} كيلوبايت`;

// ===== ختمات القرآن (khatmas): مستندات قليلة وصغيرة =====
import { SEG_COUNT, donePages } from '../src/khatma/segments';
export interface KhatmaRow {
  id: string;
  name: string;
  status: string;
  read: number;
  readers: number;
  round: number;
  doneCount: number;
  doneAt: number | null;
}

export async function khatmas(): Promise<KhatmaRow[]> {
  if (!GCP) throw new Error('لا يوجد دخول إلى Google');
  const r = await fetch(`${FS}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GCP}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'khatmas' }], select: select('name', 'status', 'rd', 'sg', 'readers', 'round', 'doneCount', 'doneAt'), limit: 50 } })
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || j?.[0]?.error?.message || `HTTP ${r.status}`);
  return (j as any[])
    .filter((x) => x.document)
    .map((x) => {
      const f = x.document.fields || {};
      const at = f.doneAt?.timestampValue ? Date.parse(f.doneAt.timestampValue) : null;
      return {
        id: String(x.document.name).split('/').pop() || '',
        name: str(f.name),
        status: str(f.status) || 'open',
        // الإصدار الثاني: الصفحات المكتملة من مقاطع الملخص؛ الأول: من نص الصفحات
        read: str(f.sg).length === SEG_COUNT ? donePages(str(f.sg)) : (str(f.rd).match(/1/g) || []).length,
        readers: num(f.readers),
        round: num(f.round) || 1,
        doneCount: num(f.doneCount),
        doneAt: at
      };
    });
}

/** الحقيقة للختمة الجماعية: عدد المقاطع المقروءة فعلاً (عدّ تجميعي على الخادم، قراءة واحدة) */
export async function khatmaTruthCount(id: string, round: number): Promise<number> {
  if (!GCP) throw new Error('لا يوجد دخول إلى Google');
  const r = await fetch(`${FS}/khatmas/${id}/rounds/${round}:runAggregationQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GCP}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredAggregationQuery: {
        structuredQuery: { from: [{ collectionId: 'segs' }], where: { fieldFilter: { field: { fieldPath: 's' }, op: 'EQUAL', value: { stringValue: 'd' } } } },
        aggregations: [{ alias: 'n', count: {} }]
      }
    })
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || j?.[0]?.error?.message || `HTTP ${r.status}`);
  return Number(j?.[0]?.result?.aggregateFields?.n?.integerValue || 0);
}

