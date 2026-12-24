// اختبار رفض الكتابة غير المصرّح بها على الخادم: طلبات REST مباشرة إلى محاكي Firestore برموز دخول حقيقية
// من محاكي Auth (مشروع demo-alfardan، حسابات @test.invalid). لا يمرّ عبر الواجهة، فيختبر القواعد نفسها.
// الاستعمال: node tools/preview/rules-test.mjs   (يحذف ما أنشأه في النهاية)
const P = 'demo-alfardan';
const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo';
const tok = async (email) => {
  const r = await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Test-Pass-123', returnSecureToken: true }) });
  const d = await r.json(); if (!d.idToken) throw new Error('signIn ' + email + ' ' + JSON.stringify(d)); return d.idToken;
};
const T = { visitor: null, stranger: await tok('stranger@test.invalid'), mod: await tok('mod@test.invalid'), editor: await tok('editor@test.invalid'), editorOff: await tok('editoroff@test.invalid'), co: await tok('co@test.invalid'), coOff: await tok('cooff@test.invalid'), owner: await tok('owner@test.invalid') };
const enc = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'object' ? { mapValue: { fields: enc(v) } } : { stringValue: String(v) }]));
const req = async (who, method, path, fields, mask) => {
  const h = { 'content-type': 'application/json' }; if (T[who]) h.Authorization = `Bearer ${T[who]}`;
  const q = mask ? '?' + mask.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&') : '';
  const r = await fetch(`${FS}/${path}${q}`, { method, headers: h, body: fields ? JSON.stringify({ fields: enc(fields) }) : undefined });
  return r.status;
};
// مستند اختبار في الشجرة ينشئه المالك برمز الخدمة (خارج القواعد) ليكون هدفاً لمحاولات التعديل
await fetch(`${FS}/tree_people/zz-test-person`, { method: 'PATCH', headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: enc({ n: 'شخص اختبار', ov: { deathYear: '1990' }, updatedAt: 1 }) }) });
const cases = [
  // [الوصف, الدور, الطريقة, المسار, الحقول, قناع, المتوقع]
  ['زائر بلا دخول يضيف شخصاً للشجرة', 'visitor', 'PATCH', 'tree_people/zz-test-v', { n: 'x' }, null, 'deny'],
  ['زائر بلا دخول يعدّل شخصاً', 'visitor', 'PATCH', 'tree_people/zz-test-person', { n: 'تلاعب' }, ['n'], 'deny'],
  ['زائر يكتب في الإعدادات', 'visitor', 'PATCH', 'settings/zz-test', { a: 'x' }, null, 'deny'],
  ['حساب غريب مسجّل يضيف شخصاً', 'stranger', 'PATCH', 'tree_people/zz-test-s', { n: 'x' }, null, 'deny'],
  ['حساب غريب يمنح نفسه دور مشرف', 'stranger', 'PATCH', 'admin_roles/stranger-uid-test', { role: 'moderator', active: true }, null, 'deny'],
  ['حساب غريب يرسل طلب مراجعة', 'stranger', 'POST', 'pending_changes', { by: 'stranger-uid-test', status: 'pending' }, null, 'deny'],
  ['حساب غريب يكتب في مستند الشجرة العام', 'stranger', 'PATCH', 'family_tree/zz-test', { a: 'x' }, null, 'deny'],
  ['المشرف يعدّل اسم شخص مباشرة', 'mod', 'PATCH', 'tree_people/zz-test-person', { n: 'تلاعب' }, ['n'], 'deny'],
  ['المشرف يضيف شخصاً مباشرة', 'mod', 'PATCH', 'tree_people/zz-test-m', { n: 'x' }, null, 'deny'],
  ['المشرف يعدّل حقلاً غير بيانات الوفاة', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1990', name: 'x' } }, ['ov'], 'deny'],
  ['المشرف يعدّل سنة الوفاة (مسموح بقرار المالك)', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991' } }, ['ov'], 'allow'],
  ['المشرف يمنح نفسه أو غيره دوراً', 'mod', 'PATCH', 'admin_roles/stranger-uid-test', { role: 'moderator', active: true }, null, 'deny'],
  ['المشرف يرفع صورة شخصية', 'mod', 'PATCH', 'member_avatars/zz-test', { a: 'x' }, null, 'deny'],
  ['المشرف يرسل طلب مراجعة باسم غيره', 'mod', 'POST', 'pending_changes', { by: 'owner-uid-test', status: 'pending' }, null, 'deny'],
  ['المشرف يرسل طلباً معتمداً مسبقاً', 'mod', 'POST', 'pending_changes', { by: 'mod-uid-test', status: 'approved' }, null, 'deny'],
  ['المشرف يرسل طلب مراجعة صحيحاً', 'mod', 'POST', 'pending_changes', { by: 'mod-uid-test', status: 'pending' }, null, 'allow'],
  ['زائر يعدّل ترتيب الولادة', 'visitor', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1990', birthOrder: 1 } }, ['ov'], 'deny'],
  ['حساب غريب يعدّل ترتيب الولادة', 'stranger', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1990', birthOrder: 1 } }, ['ov'], 'deny'],
  ['المشرف يعدّل ترتيب الولادة مباشرة (مسموح بقرار المالك)', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 1 } }, ['ov'], 'allow'],
  ['المشرف يعدّل الترتيب مع الاسم معاً', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 3, name: 'x' } }, ['ov'], 'deny'],
  ['المشرف يغيّر أب الشخص', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 1, parent: 'o1' } }, ['ov'], 'deny'],
  ['المشرف يكتب ترتيباً كسرياً', 'mod', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 1.5 } }, ['ov'], 'deny'],
  ['المالك يكتب ترتيباً سالباً', 'owner', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: -2 } }, ['ov'], 'deny'],
  ['المالك يكتب ترتيباً نصياً', 'owner', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 'ثلاثة' } }, ['ov'], 'deny'],
  ['المالك يعدّل ترتيب الولادة', 'owner', 'PATCH', 'tree_people/zz-test-person', { ov: { deathYear: '1991', birthOrder: 2 } }, ['ov'], 'allow'],
  ['المالك يعدّل اسم شخص', 'owner', 'PATCH', 'tree_people/zz-test-person', { n: 'شخص اختبار معدّل' }, ['n'], 'allow'],
  ['المالك يضيف شخصاً', 'owner', 'PATCH', 'tree_people/zz-test-o', { n: 'x' }, null, 'allow'],
  // مشرف بصلاحية كاملة في الشجرة (treeFull): الأسماء مباشرة، وما سواها كالمشرف العادي
  ['محرر الشجرة يعدّل اسم شخص', 'editor', 'PATCH', 'tree_people/zz-test-person', { n: 'تعديل المحرر' }, ['n'], 'allow'],
  ['محرر الشجرة يضيف شخصاً', 'editor', 'PATCH', 'tree_people/zz-test-e', { n: 'x' }, null, 'allow'],
  ['محرر الشجرة يحذف شخصاً (علامة الإلغاء)', 'editor', 'PATCH', 'tree_people/zz-test-e', { n: 'x', rm: true }, null, 'allow'],
  ['محرر الشجرة يكتب ترتيباً سالباً', 'editor', 'PATCH', 'tree_people/zz-test-person', { ov: { birthOrder: -1 } }, ['ov'], 'deny'],
  ['محرر الشجرة يمنح نفسه صلاحية أعلى', 'editor', 'PATCH', 'admin_roles/editor-uid-test', { role: 'moderator', active: true, treeFull: true, x: 1 }, null, 'deny'],
  ['محرر الشجرة يكتب في الإعدادات', 'editor', 'PATCH', 'settings/zz-test', { a: 'x' }, null, 'deny'],
  ['محرر الشجرة يرفع صورة شخصية', 'editor', 'PATCH', 'member_avatars/zz-test', { a: 'x' }, null, 'deny'],
  ['محرر موقوف (treeFull لكن غير مفعّل) يعدّل اسماً', 'editorOff', 'PATCH', 'tree_people/zz-test-person', { n: 'x' }, ['n'], 'deny'],
  // مشرف عام ثانٍ (role owner في admin_roles): صلاحيات المالك كاملة ما دام مفعّلاً
  ['المشرف العام الثاني يكتب في الإعدادات', 'co', 'PATCH', 'settings/zz-test', { a: 'x' }, null, 'allow'],
  ['المشرف العام الثاني يضيف شخصاً', 'co', 'PATCH', 'tree_people/zz-test-c', { n: 'x' }, null, 'allow'],
  ['المشرف العام الثاني يرفع صورة شخصية', 'co', 'PATCH', 'member_avatars/zz-test', { a: 'x' }, null, 'allow'],
  ['المشرف العام الثاني يمنح دور مشرف', 'co', 'PATCH', 'admin_roles/zz-test-uid', { role: 'moderator', active: false }, null, 'allow'],
  ['المشرف العام الثاني يكتب ترتيباً سالباً', 'co', 'PATCH', 'tree_people/zz-test-person', { ov: { birthOrder: -1 } }, ['ov'], 'deny'],
  ['مشرف عام موقوف يكتب في الإعدادات', 'coOff', 'PATCH', 'settings/zz-test', { a: 'x' }, null, 'deny'],
  ['مشرف عام موقوف يعيد تفعيل نفسه', 'coOff', 'PATCH', 'admin_roles/cooff-uid-test', { role: 'owner', active: true }, null, 'deny'],
  ['المشرف يرقّي نفسه إلى مشرف عام', 'mod', 'PATCH', 'admin_roles/mod-uid-test', { role: 'owner', active: true }, null, 'deny'],
  ['حساب غريب يجعل نفسه مشرفاً عاماً', 'stranger', 'PATCH', 'admin_roles/stranger-uid-test', { role: 'owner', active: true }, null, 'deny'],
  ['المدير العام يوزّع مهمة على المشرف العام الثاني', 'owner', 'PATCH', 'moderator_notes/co-uid-test', { items: 'x', done: { a: 0 } }, null, 'allow'],
  ['المشرف العام الثاني يوزّع مهمة على مشرف', 'co', 'PATCH', 'moderator_notes/mod-uid-test', { items: 'x' }, null, 'deny'],
  ['المشرف العام الثاني يغيّر حالة مهامه هو', 'co', 'PATCH', 'moderator_notes/co-uid-test', { done: { a: 1 } }, ['done'], 'allow'],
  ['المشرف العام الثاني يضيف مهمة لنفسه', 'co', 'PATCH', 'moderator_notes/co-uid-test', { items: 'مهمة جديدة' }, ['items'], 'deny'],
  ['المالك يمنح دور مشرف', 'owner', 'PATCH', 'admin_roles/zz-test-uid', { role: 'moderator', active: false }, null, 'allow'],
];
const rows = []; let fails = 0; const created = [];
for (const [d, who, m, path, f, mask, exp] of cases) {
  const s = await req(who, m, path, f, mask);
  const got = s === 200 ? 'allow' : s === 403 ? 'deny' : `HTTP ${s}`;
  if (got !== exp) fails++;
  rows.push({ الحالة: d, الدور: who, المتوقع: exp === 'allow' ? 'يُسمح' : 'يُرفض', النتيجة: got === 'allow' ? 'سُمح' : got === 'deny' ? 'رُفض' : got, مطابق: got === exp });
}
// قراءة طلبات الآخرين: المشرف لا يقرأ طلب غيره
const priv = await fetch(`${FS}/admin_roles/mod-uid-test`, { headers: { Authorization: `Bearer ${T.stranger}` } });
rows.push({ الحالة: 'حساب غريب يقرأ أدوار المشرفين', الدور: 'stranger', المتوقع: 'يُرفض', النتيجة: priv.status === 403 ? 'رُفض' : 'سُمح', مطابق: priv.status === 403 }); if (priv.status !== 403) fails++;
// تنظيف: حذف ما أُنشئ (برمز الخدمة)
for (const p of ['tree_people/zz-test-person', 'tree_people/zz-test-o', 'tree_people/zz-test-v', 'tree_people/zz-test-s', 'tree_people/zz-test-m', 'tree_people/zz-test-e', 'tree_people/zz-test-c', 'admin_roles/zz-test-uid', 'settings/zz-test', 'family_tree/zz-test', 'member_avatars/zz-test', 'moderator_notes/co-uid-test'])
  await fetch(`${FS}/${p}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
const pend = await (await fetch(`${FS}/pending_changes?pageSize=300`, { headers: { Authorization: 'Bearer owner' } })).json();
for (const x of pend.documents || []) if (!JSON.stringify(x).includes('اختبار')) await fetch(`http://127.0.0.1:8080/v1/${x.name}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
console.log(JSON.stringify({ total: rows.length, fails, rows }, null, 1));
process.exit(fails ? 1 : 0);
