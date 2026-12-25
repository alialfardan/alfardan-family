/** يُشغَّل من tests/security/run.sh: موافقة المدير على طلب سليم، وعلى طلب مدسوس فيه منح صلاحية. */
import fs from 'node:fs';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../src/firebase/config';
import { setAdminRole } from '../../src/firebase/role';
import { applyPendingChange, subscribeToPeopleState } from '../../src/firebase/peopleTreeService';

const FS = 'http://127.0.0.1:8080/v1/projects/demo-alfardan/databases/(default)/documents';
const H = { 'content-type': 'application/json', Authorization: 'Bearer owner' };
const OWNER = fs.readFileSync('firestore.rules', 'utf8').match(/uid in \['([^']+)'\]/)![1];
const s = (v: string) => ({ stringValue: v });
const put = (p: string, fields: object) => fetch(`${FS}/${p}`, { method: 'PATCH', headers: H, body: JSON.stringify({ fields }) });
const get = async (p: string) => { const r = await fetch(`${FS}/${p}`, { headers: H }); return r.ok ? (await r.json()).fields : null; };
let bad = 0;
const check = (n: string, ok: boolean, note = '') => { if (!ok) bad++; console.log(ok ? '✅' : '❌', n, note); };

await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-alfardan/accounts', { method: 'POST', headers: H, body: JSON.stringify({ localId: OWNER, email: 'o@test.invalid', password: 'Test-Pass-123' }) });
await put('tree_people/o1', { k: s('o1'), updatedAt: { integerValue: '1' }, sv: { timestampValue: '2026-01-01T00:00:00Z' } });
await put('family_tree/meta', { contactInfo: { mapValue: { fields: { email: s('old@test.invalid') } } }, sv: { timestampValue: '2026-01-01T00:00:00Z' } });
await put('settings/contactInfo', { email: s('old@test.invalid'), extra: s('يبقى') });
for (const id of ['bad', 'good']) await put(`pending_changes/${id}`, { by: s('mod'), status: s('pending') });
await signInWithEmailAndPassword(auth, 'o@test.invalid', 'Test-Pass-123');
setAdminRole({ role: 'owner', uid: OWNER, name: 'المدير' } as any);
subscribeToPeopleState(() => {});

const base = { by: 'mod', byName: 'مشرف', createdAt: 1, status: 'pending' as const, people: [] };
const err = await applyPendingChange({ ...base, id: 'bad', attachments: [{ collection: 'admin_roles' as any, key: 'mod', op: 'set', data: { role: 'owner', active: true } }] }).then(() => '', (e) => e.code || e.message);
check('طلب مدسوس فيه منح صلاحية المشرف العام يُرفض', err === 'blocked-parts', err);
check('لم تُمنح أي صلاحية', (await get('admin_roles/mod')) === null);
check('الطلب المدسوس بقي معلّقاً', (await get('pending_changes/bad'))?.status?.stringValue === 'pending');

const r = await applyPendingChange({
  ...base, id: 'good',
  meta: { before: { contactInfo: { email: 'old@test.invalid' } } as any, after: { contactInfo: { email: 'new@test.invalid' } } as any },
  attachments: [{ collection: 'family_videos', key: 'v1', op: 'set', data: { id: 'v1', title: 'x' } }]
}).catch((e) => ({ applied: false, e: e.message }) as any);
check('طلب سليم يُنشر', r.applied === true, r.e || '');
check('الفيديو كُتب', (await get('family_videos/v1'))?.title?.stringValue === 'x');
const c = await get('settings/contactInfo');
check('بيانات التواصل المعتمدة تظهر للزوار، وبقية الحقول باقية', c?.email?.stringValue === 'new@test.invalid' && c?.extra?.stringValue === 'يبقى');
process.exit(bad ? 1 : 0);
