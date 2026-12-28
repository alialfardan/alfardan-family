import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  indexTree,
  select,
  start,
  all,
  readPlan,
  share,
} from '../../src/poster/model.ts';
function data(n = 6) {
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const parentKey = i === 0 ? null : String(i < 4 ? i - 1 : 3);
    map.set(String(i), {
      key: String(i),
      name: i < 4 ? 'جد' : 'اسم متكرر',
      parentKey,
      gender: i === 5 ? 'f' : 'm',
      childrenKeys: [],
    });
    if (parentKey) map.get(parentKey).childrenKeys.push(String(i));
  }
  return map;
}
const p = { path: ['0', '1', '2', '3'], depth: all, custom: [] };
const run = (m, plan = p, women = true) =>
  select(indexTree(m, '0', women), '0', plan);
for (const n of [49, 50, 51, 1633])
  test('احتساب الجذع مرة واحدة مع ' + n, () =>
    assert.equal(run(data(n)).total, n),
  );
test('الخصوصية قبل العدّ', () => assert.equal(run(data(), p, false).total, 5));
test('معرّفات متشابهة الأسماء وترتيب مخصّص', () => {
  const m = data();
  m.get('3').childrenKeys.reverse();
  assert.deepEqual(
    run(m).branches.map((b) => b.id),
    ['5', '4'],
  );
});
test('استبعاد غصن وتحديد جيل آخر', () => {
  const m = data(8);
  m.get('3').childrenKeys.splice(2);
  m.get('4').childrenKeys.push('6');
  m.get('6').parentKey = '4';
  m.get('5').childrenKeys.push('7');
  m.get('7').parentKey = '5';
  assert.equal(
    run(m, {
      ...p,
      custom: [
        ['4', 1],
        ['5', 0],
      ],
    }).total,
    5,
  );
  assert.equal(run(m, { ...p, depth: 1 }).total, 6);
  assert.equal(run(m, { ...p, depth: 2 }).total, 8);
});
test('لا قفز بين الأجيال أو تكرار أو تعارض', () => {
  assert.throws(() => run(data(), { ...p, path: ['0', '2'] }));
  const m = data();
  m.get('4').parentKey = '2';
  assert.throws(() => run(m));
  const cycle = data();
  cycle.get('0').parentKey = '4';
  cycle.get('4').childrenKeys.push('0');
  assert.throws(() => run(cycle));
  assert.throws(() =>
    run(data(), {
      ...p,
      custom: [
        ['4', 1],
        ['4', 1],
      ],
    }),
  );
});
test('استرجاع الرابط دون تضمين أسماء', () => {
  globalThis.location = { origin: 'https://example.invalid' };
  const link = new URL(share(p));
  assert.deepEqual(readPlan(link.hash), p);
  assert.throws(() => readPlan('#poster=!!!'));
  assert.equal(run(data(), start('0')).total, 1);
});

test('رابط ملتبس يوقف فرعه وحده ولا يعطّل بقية الشجرة', () => {
  const m = data(8);
  m.get('6').parentKey = '4'; // الأب ٣ يذكره وهو يشير إلى ٤
  assert.throws(() => run(m), /يحتاج مراجعة/);
  assert.equal(run(m, { path: ['0', '1', '2', '3'], depth: 0, custom: [] }).total, 4);
  assert.equal(run(m, { path: ['0', '1', '2'], depth: 1, custom: [] }).total, 4);
});
test('المحذوف والمحجوبة لا يدخلان العدّ ولا الرسالة', () => {
  const m = data(8);
  m.get('6').deleted = true;
  assert.equal(run(m).total, 7);
  assert.equal(run(m, p, false).total, 6);
  // رابط فيه إعداد يخص محجوبة لا يُفتح بلا صلاحية، والرسالة بلا اسم أو معرّف
  assert.throws(() => run(m, { ...p, custom: [['5', 1]] }, false), (e) => !/5|اسم متكرر/.test(e.message));
});
test('الروابط التالفة والمزوّرة تُرفض', () => {
  const pack = (v) => '#poster=' + btoa(JSON.stringify(v)).replaceAll('=', '');
  for (const v of [
    { path: ['0'] }, [1, [], 0, []], [1, ['0', '0'], 0, []], [1, [5], 0, []], [1, ['0'], 7, []], [1, ['0'], '1', []],
    [1, ['0'], 0, [['a', 9]]], [1, ['0'], 0, [['a']]], [2, ['0'], 0, []], [1, ['x'.repeat(81)], 0, []], [1, Array(51).fill(0).map(String), 0, []], null,
  ]) assert.throws(() => readPlan(pack(v)), JSON.stringify(v));
  assert.throws(() => readPlan('#poster=' + 'A'.repeat(7000)));
  assert.throws(() => readPlan(''));
  // واتساب قد يضيف نصاً بعد الرابط
  assert.deepEqual(readPlan(new URL(share(p)).hash + '%20شكرا'), p);
  const arabic = { path: ['أ1'], depth: 0, custom: [] };
  assert.deepEqual(readPlan(new URL(share(arabic)).hash), arabic);
});
