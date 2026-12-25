/**
 * إرسال إشعار حقيقي (Firebase Cloud Messaging) إلى أجهزة العائلة المشتركة، والموقع مغلق.
 *
 * يشغّله .github/workflows/push-notify.yml بطلب من خدمة الصور (المالك فقط)،
 * بدخول Google بلا مفاتيح (حساب site-reporter). لا أسرار في هذا الملف.
 *
 * البيئة:
 *   GCP_TOKEN   رمز الوصول (من google-github-actions/auth)
 *   NOTIF_ID    مستند notifications/<id> (العنوان والنص) ← يُرسل لكل الأجهزة
 *   TEST_HASH   بصمة جهاز واحد (push_tokens/<hash>) ← إشعار تجريبي لذلك الجهاز فقط
 *   DRY_RUN=1   لا إرسال، فقط العدّ
 *
 * التكلفة: قراءة واحدة للإشعار + قراءة لكل جهاز مشترك. الإرسال نفسه مجاني.
 */
const PROJECT = process.env.FIREBASE_PROJECT || 'alfardan-family';
const FS = process.env.FS_BASE || `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const FCM = process.env.FCM_BASE || `https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`;
const TOKEN = process.env.GCP_TOKEN;
const NOTIF_ID = (process.env.NOTIF_ID || '').trim();
const TEST_HASH = (process.env.TEST_HASH || '').trim();
const DRY = process.env.DRY_RUN === '1';
const MAX_AGE_DAYS = 120; // جهاز لم يفتح الموقع 4 أشهر لا يُرسل إليه
const H = () => ({ Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' });

function str(f) {
  return f?.stringValue ?? '';
}

async function getDoc(path) {
  const r = await fetch(`${FS}/${path}`, { headers: H() });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GET ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function listTokens() {
  const out = [];
  let page = '';
  do {
    const r = await fetch(`${FS}/push_tokens?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { headers: H() });
    if (!r.ok) throw new Error(`list push_tokens: ${r.status} ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    for (const d of j.documents || []) out.push(d);
    page = j.nextPageToken || '';
  } while (page && out.length < 5000);
  return out;
}

async function send(token, data) {
  const r = await fetch(FCM, {
    method: 'POST',
    headers: H(),
    body: JSON.stringify({
      message: {
        token,
        webpush: { headers: { Urgency: 'high', TTL: '86400' }, data }
      }
    })
  });
  if (r.ok) return 'ok';
  const t = await r.text();
  if (r.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(t)) return 'gone';
  if (r.status === 400 && /INVALID_ARGUMENT/.test(t)) return 'gone';
  console.error(`FCM ${r.status}: ${t.slice(0, 200)}`);
  return 'fail';
}

async function main() {
  if (!TOKEN) throw new Error('GCP_TOKEN غير موجود (دخول Google فشل؟)');
  if (!NOTIF_ID && !TEST_HASH) throw new Error('يلزم NOTIF_ID أو TEST_HASH');
  if (NOTIF_ID && !/^[A-Za-z0-9_-]{1,64}$/.test(NOTIF_ID)) throw new Error('NOTIF_ID غير صالح');
  if (TEST_HASH && !/^[a-f0-9]{40}$/.test(TEST_HASH)) throw new Error('TEST_HASH غير صالح');

  let data;
  let targets;
  if (TEST_HASH) {
    const d = await getDoc(`push_tokens/${TEST_HASH}`);
    if (!d) throw new Error('الجهاز غير مسجَّل بعد: فعّل الإشعارات على الجهاز أولاً');
    targets = [d];
    data = { title: 'عائلة الفردان 🔔', body: 'إشعار تجريبي: الإشعارات تعمل على هذا الجهاز ✓', url: '/', tag: 'test' };
  } else {
    const n = await getDoc(`notifications/${NOTIF_ID}`);
    if (!n) throw new Error('الإشعار غير موجود');
    const title = str(n.fields?.title).slice(0, 120);
    const body = str(n.fields?.body).slice(0, 500);
    if (!title) throw new Error('الإشعار بلا عنوان');
    const url = str(n.fields?.url);
    data = { title, body, url: /^\/(?![/\\])/.test(url) ? url.slice(0, 200) : '/', tag: `n-${NOTIF_ID}` };
    const cutoff = Date.now() - MAX_AGE_DAYS * 86400_000;
    targets = (await listTokens()).filter((d) => {
      const at = Date.parse(d.fields?.at?.timestampValue || '');
      return !Number.isFinite(at) || at >= cutoff;
    });
  }

  const tokens = [...new Set(targets.map((d) => str(d.fields?.t)).filter((t) => t.length > 20))];
  console.log(`الأجهزة: ${tokens.length}${DRY ? ' (تجربة بلا إرسال)' : ''}`);
  if (DRY) return;
  const count = { ok: 0, gone: 0, fail: 0 };
  for (let i = 0; i < tokens.length; i += 10) {
    const res = await Promise.all(tokens.slice(i, i + 10).map((t) => send(t, data).catch(() => 'fail')));
    for (const r of res) count[r]++;
  }
  console.log(`وصل: ${count.ok} · أجهزة أُلغيت: ${count.gone} · فشل: ${count.fail}`);
  if (TEST_HASH && count.ok === 0) throw new Error('لم يصل الإشعار التجريبي');
  if (!TEST_HASH && tokens.length && count.ok === 0) throw new Error('لم يصل الإشعار لأي جهاز');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
