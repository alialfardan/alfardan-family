/**
 * خدمة صور عائلة الفردان على Cloudflare (Worker + R2).
 *
 * POST /upload   رفع صورة (المشرف العام أو مشرف فعّال فقط)
 *   - الترويسة Authorization: Bearer <رمز دخول Firebase للمشرف>
 *   - الجسم: الصورة نفسها (image/jpeg أو png أو webp)، والترويسة X-Photo-Kind: avatars|graves|archive|notables
 *   - الرد: { ok: true, url }
 * POST /notify   إشعار المالك في تيليغرام بطلب مراجعة جديد (مشرف فعّال فقط)
 * POST /push     إشعار حقيقي لأجهزة العائلة (المالك فقط): { id } للجميع أو { test } لجهاز واحد،
 *                يطلب من GitHub تشغيل push-notify.yml (السر GH_DISPATCH_TOKEN)
 * GET /p/<kind>/<hash>.<ext>   عرض الصورة (عامة، مع تخزين طويل لأن الاسم مشتق من محتواها)
 *
 * لا أسرار في هذا الملف: المفتاح الوحيد هو ربط حاوية R2 داخل Cloudflare (PHOTOS).
 * الإعدادات العامة في wrangler.toml: FIREBASE_PROJECT_ID و FIRESTORE_DATABASE و OWNER_UIDS و ALLOWED_ORIGINS.
 */

const KINDS = new Set(['avatars', 'graves', 'archive', 'notables']);
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 2 * 1024 * 1024;
const JWKS_DEFAULT = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let jwksCache = { keys: null, until: 0 };

function cors(env, req) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = { Vary: 'Origin' };
  if (allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-Photo-Kind';
    h['Access-Control-Max-Age'] = '86400';
  }
  return { headers: h, allowed: allowed.includes(origin) };
}

function json(body, status, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
}

function b64urlToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function getJwks(env) {
  if (jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const r = await fetch(env.JWKS_URL || JWKS_DEFAULT);
  if (!r.ok) throw new Error('jwks');
  const j = await r.json();
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get('Cache-Control') || '')?.[1] || 3600);
  jwksCache = { keys: j.keys || [], until: Date.now() + Math.min(maxAge, 21600) * 1000 };
  return jwksCache.keys;
}

/** يتحقق من رمز دخول Firebase (توقيع Google، المشروع، الصلاحية) ويعيد uid. */
async function verifyIdToken(token, env) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('bad-token');
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('bad-alg');
  const jwk = (await getJwks(env)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown-key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('bad-signature');
  const now = Math.floor(Date.now() / 1000);
  const project = env.FIREBASE_PROJECT_ID;
  if (payload.aud !== project || payload.iss !== `https://securetoken.google.com/${project}`) throw new Error('wrong-project');
  if (!(payload.exp > now - 60) || !(payload.iat < now + 300) || !payload.sub) throw new Error('expired');
  return payload.sub;
}

/** المشرف العام من OWNER_UIDS، والمشرف من admin_roles/{uid} (يقرؤه برمز صاحبه نفسه حسب قواعد Firestore). */
async function isAllowedUploader(uid, token, env) {
  const owners = String(env.OWNER_UIDS || '').split(',').map((s) => s.trim());
  if (owners.includes(uid)) return 'owner';
  const base =
    env.FIRESTORE_BASE ||
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/${encodeURIComponent(env.FIRESTORE_DATABASE || '(default)')}/documents`;
  const r = await fetch(`${base}/admin_roles/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const f = (await r.json()).fields || {};
  if (f.active?.booleanValue !== true) return null;
  // مشرف عام ثانٍ يمنحه المالك (admin_roles role = owner)
  if (f.role?.stringValue === 'owner') return 'owner';
  return f.role?.stringValue === 'moderator' ? 'moderator' : null;
}

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleUpload(req, env, c) {
  if (!c.allowed) return json({ ok: false, message: 'forbidden-origin' }, 403, c.headers);
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return json({ ok: false, message: 'no-token' }, 401, c.headers);
  let uid;
  try {
    uid = await verifyIdToken(token, env);
  } catch (e) {
    return json({ ok: false, message: 'bad-token' }, 401, c.headers);
  }
  const role = await isAllowedUploader(uid, token, env);
  if (!role) return json({ ok: false, message: 'not-admin' }, 403, c.headers);

  const kind = req.headers.get('X-Photo-Kind') || '';
  if (!KINDS.has(kind)) return json({ ok: false, message: 'bad-kind' }, 400, c.headers);
  const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const ext = TYPES[type];
  if (!ext) return json({ ok: false, message: 'bad-type' }, 415, c.headers);
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX_BYTES) return json({ ok: false, message: 'too-large' }, 413, c.headers);
  // التأكد من أن المحتوى صورة فعلاً (لا ملف آخر بعنوان صورة)
  const b = new Uint8Array(buf.slice(0, 12));
  const isJpg = b[0] === 0xff && b[1] === 0xd8;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp = String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
  if (!((ext === 'jpg' && isJpg) || (ext === 'png' && isPng) || (ext === 'webp' && isWebp))) {
    return json({ ok: false, message: 'not-image' }, 415, c.headers);
  }

  const key = `${kind}/${(await sha256Hex(buf)).slice(0, 32)}.${ext}`;
  const exists = await env.PHOTOS.head(key);
  if (!exists) {
    await env.PHOTOS.put(key, buf, {
      httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' },
      customMetadata: { by: uid, role, at: String(Date.now()) }
    });
  }
  const url = `${new URL(req.url).origin}/p/${key}`;
  return json({ ok: true, url }, 200, c.headers);
}

// ===== إشعار حقيقي لأجهزة العائلة (FCM عبر GitHub Actions) =====
const pushLog = [];
async function handlePush(req, env, c) {
  if (!c.allowed) return json({ ok: false, message: 'forbidden-origin' }, 403, c.headers);
  if (!env.GH_DISPATCH_TOKEN) return json({ ok: false, message: 'not-configured' }, 503, c.headers);
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  let uid;
  try {
    uid = await verifyIdToken(token, env);
  } catch {
    return json({ ok: false, message: 'bad-token' }, 401, c.headers);
  }
  if ((await isAllowedUploader(uid, token, env)) !== 'owner') return json({ ok: false, message: 'not-owner' }, 403, c.headers);

  const now = Date.now();
  while (pushLog.length && now - pushLog[0] > 3600_000) pushLog.shift();
  if (pushLog.length >= 20) return json({ ok: false, message: 'rate-limited' }, 429, c.headers);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, message: 'bad-body' }, 400, c.headers);
  }
  const id = typeof body?.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.id) ? body.id : '';
  const test = typeof body?.test === 'string' && /^[a-f0-9]{40}$/.test(body.test) ? body.test : '';
  if (!id === !test) return json({ ok: false, message: 'bad-body' }, 400, c.headers);
  pushLog.push(now);

  const r = await fetch(`${env.GH_API || 'https://api.github.com'}/repos/${env.GH_REPO || 'alialfardan/alfardan-family'}/actions/workflows/push-notify.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'alfardan-photos',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ref: 'main', inputs: id ? { notif_id: id } : { test_hash: test } })
  });
  return json({ ok: r.status === 204 }, r.status === 204 ? 200 : 502, c.headers);
}

// ===== إشعار المالك في تيليغرام عند طلب مراجعة من مشرف =====
const notifyLog = new Map(); // uid ← أوقات الإرسال (حد بسيط داخل هذه النسخة من الخدمة)
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function handleNotify(req, env, c) {
  if (!c.allowed) return json({ ok: false, message: 'forbidden-origin' }, 403, c.headers);
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return json({ ok: false, message: 'not-configured' }, 503, c.headers);
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  let uid;
  try {
    uid = await verifyIdToken(token, env);
  } catch {
    return json({ ok: false, message: 'bad-token' }, 401, c.headers);
  }
  const role = await isAllowedUploader(uid, token, env);
  if (role !== 'moderator') return json({ ok: false, message: 'not-moderator' }, 403, c.headers);

  const now = Date.now();
  const recent = (notifyLog.get(uid) || []).filter((t) => now - t < 3600_000);
  if (recent.length >= 30) return json({ ok: false, message: 'rate-limited' }, 429, c.headers);
  recent.push(now);
  notifyLog.set(uid, recent);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, message: 'bad-body' }, 400, c.headers);
  }
  const name = String(body?.name || 'مشرف').slice(0, 60);
  const count = Math.max(1, Math.min(500, Number(body?.count) || 1));
  const lines = (Array.isArray(body?.lines) ? body.lines : []).slice(0, 12).map((l) => '• ' + esc(String(l).slice(0, 140)));
  const text =
    `📥 <b>${esc(name)}</b> أرسل ${count === 1 ? 'طلب تعديل' : `${count} طلبات تعديل`} للمراجعة\n\n` +
    (lines.length ? lines.join('\n') + (Number(body?.more) > 0 ? `\n… و${Number(body.more)} غيرها` : '') + '\n\n' : '') +
    `<a href="https://alfardanfamily.com">افتح المراجعات في الموقع</a>`;
  const r = await fetch(`${env.TELEGRAM_API || 'https://api.telegram.org'}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  return json({ ok: r.ok }, r.ok ? 200 : 502, c.headers);
}

/**
 * حماية روابط الصور: تُعرض فقط داخل صفحات الموقع.
 * - فتح الرابط مباشرة في المتصفح (صفحة مستقلة) يُرفض.
 * - عرضه داخل موقع آخر يُرفض (Referer من خارج الموقع).
 * - صورة بلا Referer داخل صفحة (بعض متصفحات الخصوصية تحذفه) تُسمح حتى لا تختفي الصور عن أصحابها.
 */
function photoAllowed(req, env) {
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const site = (u) => {
    try {
      const o = new URL(u).origin;
      return allowed.includes(o) || allowed.includes(o.replace('://www.', '://'));
    } catch {
      return false;
    }
  };
  const referer = req.headers.get('Referer');
  if (referer) return site(referer);
  const origin = req.headers.get('Origin');
  if (origin) return site(origin);
  const dest = req.headers.get('Sec-Fetch-Dest');
  return dest !== 'document' && dest !== 'iframe';
}

async function handleGet(req, env, ctx, path) {
  const key = path.slice(3); // بعد /p/
  if (!/^(avatars|graves|archive|notables)\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(key) && !/^mushaf\/\d{3}\.webp$/.test(key)) return new Response('not found', { status: 404 });
  if (!photoAllowed(req, env)) {
    return new Response('الصور متاحة داخل موقع عائلة الفردان فقط — alfardanfamily.com', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
    });
  }
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  const obj = await env.PHOTOS.get(key);
  if (!obj) return new Response('not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('Cache-Control', 'public, max-age=31536000, immutable');
  h.set('ETag', obj.httpEtag);
  h.set('Access-Control-Allow-Origin', String(env.ALLOWED_ORIGINS || '').split(',')[0].trim() || 'https://alfardanfamily.com');
  h.set('Vary', 'Origin');
  h.set('X-Robots-Tag', 'noindex');
  h.set('X-Content-Type-Options', 'nosniff');
  const res = new Response(obj.body, { headers: h });
  ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const c = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: c.allowed ? 204 : 403, headers: c.headers });
    if (req.method === 'POST' && url.pathname === '/upload') {
      try {
        return await handleUpload(req, env, c);
      } catch (e) {
        return json({ ok: false, message: 'error' }, 500, c.headers);
      }
    }
    if (req.method === 'POST' && url.pathname === '/notify') {
      try {
        return await handleNotify(req, env, c);
      } catch (e) {
        return json({ ok: false, message: 'error' }, 500, c.headers);
      }
    }
    if (req.method === 'POST' && url.pathname === '/push') {
      try {
        return await handlePush(req, env, c);
      } catch (e) {
        return json({ ok: false, message: 'error' }, 500, c.headers);
      }
    }
    if (req.method === 'GET' && url.pathname.startsWith('/p/')) return handleGet(req, env, ctx, url.pathname);
    if (req.method === 'GET' && url.pathname === '/') return json({ ok: true, service: 'alfardan-photos' }, 200);
    return new Response('not found', { status: 404 });
  }
};
