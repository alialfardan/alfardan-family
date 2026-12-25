/**
 * مُجدول عائلة الفردان على Cloudflare (Cron Triggers): أكثر موثوقية من جدولة GitHub
 * التي لم تشغّل مهامنا المجدولة. في الوقت المحدد يطلب من GitHub تشغيل الإجراء يدوياً.
 *
 * السر الوحيد: GH_DISPATCH_TOKEN (رمز GitHub بصلاحية Actions: Read and write لهذا المستودع فقط)،
 * يُضاف من أسرار GitHub عند النشر (.github/workflows/deploy-cron-worker.yml).
 */
const REPO = 'alialfardan/alfardan-family';

// الأوقات بتوقيت UTC (البحرين = UTC+3). يجب أن تطابق triggers.crons في wrangler.toml
const JOBS = {
  '20 8 * * *': { workflow: 'backup-firestore.yml', inputs: { only_if_missing: 'true' } }, // 11:20 البحرين: النسخة الاحتياطية بعد تجديد الحصة
  '45 3 * * *': { workflow: 'telegram-bot.yml', inputs: { mode: 'report', only_if_missing: 'true' } }, // 6:45 البحرين: تقرير الصباح
  '25 */6 * * *': { workflow: 'telegram-bot.yml', inputs: { mode: 'uptime' } }, // فحص الموقع كل 6 ساعات
  '37 5 * * *': { workflow: 'memorial-reminder.yml' } // 8:37 البحرين: تذكير الذكرى الميلادية (غداً) على تيليغرام
};

async function dispatch(env, job) {
  const r = await fetch(`${env.GH_API || 'https://api.github.com'}/repos/${REPO}/actions/workflows/${job.workflow}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'alfardan-cron',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ref: 'main', ...(job.inputs ? { inputs: job.inputs } : {}) })
  });
  if (r.status !== 204) throw new Error(`dispatch ${job.workflow} → HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}

export default {
  async scheduled(event, env, ctx) {
    const job = JOBS[event.cron];
    if (!job) return;
    ctx.waitUntil(dispatch(env, job));
  },
  async fetch() {
    return new Response(JSON.stringify({ ok: true, service: 'alfardan-cron', jobs: Object.keys(JOBS) }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
