import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRole } from '../../src/firebase/roleLookup.ts';

const memory = (init = {}) => { const m = { ...init }; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, m }; };
const doc = (data, fromCache = false) => async () => ({ exists: !!data, fromCache, data: data || null });
const fail = async () => { throw new Error('unavailable'); };
const second = { role: 'owner', active: true, name: 'المشرف الثاني', personKey: 'p1' };
const run = (read, store = memory(), extra = {}) => resolveRole('u1', read, { store, cancelled: () => false, wait: async () => {}, ...extra });

test('المشرف العام الثاني يُعرف باسمه، والمدير العام بلا مستند', async () => {
  assert.deepEqual(await run(doc(second)), { role: 'owner', name: 'المشرف الثاني', personKey: 'p1', coOwner: true });
  assert.deepEqual(await run(doc(null)), { role: 'owner', name: null });
});
test('تعثّر القراءة: آخر دور مؤكد، لا المدير العام', async () => {
  const store = memory();
  await run(doc(second), store);
  const r = await run(fail, store);
  assert.equal(r.coOwner, true);
  assert.equal(r.name, 'المشرف الثاني');
});
test('تعثّر بلا دور محفوظ: إعادة المحاولة حتى تنجح', async () => {
  let n = 0, told = 0;
  const r = await run(() => (++n < 4 ? fail() : doc(second)()), memory(), { onRetry: () => told++ });
  assert.equal(r.name, 'المشرف الثاني');
  assert.deepEqual([n, told], [4, 1]);
});
test('«لا مستند» من ذاكرة الجهاز القديمة لا تجعله المدير العام', async () => {
  let n = 0;
  const r = await run(() => (++n < 2 ? doc(null, true)() : doc(second)()));
  assert.equal(r.coOwner, true);
});
test('الموقوف يبقى موقوفاً حتى بعد تعثّر، ومستند بدور غير معروف لا يصير مديراً', async () => {
  const store = memory();
  await run(doc(second), store);
  assert.deepEqual(await run(doc({ ...second, active: false }), store), { role: 'moderator', name: null });
  assert.equal((await run(fail, store)).name, null);
  assert.equal((await run(doc({ role: 'x' }))).role, 'moderator');
});
test('الخروج أثناء المحاولة يوقفها، وحسابان على جهاز واحد لا يختلطان', async () => {
  let c = false;
  assert.equal(await run(fail, memory(), { cancelled: () => c, wait: async () => { c = true; } }), null);
  const store = memory();
  await run(doc(second), store);
  let n = 0;
  const r = await resolveRole('u2', () => (++n < 2 ? fail() : doc(null)()), { store, cancelled: () => false, wait: async () => {} });
  assert.deepEqual(r, { role: 'owner', name: null });
});
