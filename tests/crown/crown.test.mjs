// أسماء مصطنعة، ولا يُقرأ أي سجل حقيقي
import test from 'node:test';
import assert from 'node:assert/strict';
import { record } from '../poster/helper.mjs';
const { familyOf } = await import('../../src/crown/scene.ts');
const { arrange } = await import('../../src/crown/layout.ts');
const FARDAN = 'm3';
/** جذع من أربعة، ولثالثهم ابن آخر له ذرية (مثل أخي فردان) */
function family(n, seed) {
  const people = record(n, 4, seed);
  const add = (key, parentKey) => { people.set(key, { key, name: 'سالم', parentKey, childrenKeys: [], gender: 'm' }); people.get(parentKey).childrenKeys.push(key); };
  add('b', 'm2');
  for (let i = 0; i < 6; i++) add('b' + i, i < 3 ? 'b' : 'b0');
  return people;
}
const build = (people, roses) => familyOf(people, FARDAN, roses, (id) => 'photo-' + id);

test('كل رجل مرة واحدة تحت أبيه الصحيح، وفرع الأخ من موضع أبيه في الجذع', () => {
  const people = family(400, 2), { leaves, job } = build(people, true), men = leaves.filter((l) => !l.rose);
  assert.equal(new Set(men.map((m) => m.id)).size, men.length);
  assert.equal(men.length, 400 + 7);
  for (const m of men.slice(1)) assert.equal(leaves[m.father].id, people.get(m.id).parentKey);
  leaves.forEach((l, i) => assert.ok(l.father < i));
  assert.equal(leaves[job.stem - 1].id, FARDAN);
  assert.equal(leaves.find((l) => l.id === 'b').father, 2);
});
test('الوردة باسمها لأفراد العائلة، بلا معرّف ولا صورة، ولا وردة ولا اسم للزائر، ولا ذرية بنات', () => {
  const people = family(400, 3), roses = build(people, true).leaves.filter((l) => l.rose);
  assert.ok(roses.length > 20);
  for (const r of roses) assert.deepEqual([r.id, r.name, r.photo], ['', 'اسم محجوب', null]);
  assert.doesNotMatch(JSON.stringify(build(people, true).leaves), /سبط|"[ws]\d/);
  assert.doesNotMatch(JSON.stringify(build(people, false).leaves), /محجوب/);
  assert.equal(build(people, false).leaves.filter((l) => l.rose).length, 0);
});
for (const [n, seed] of [[12, 1], [150, 4], [900, 5]]) test(`لا تداخل بين الأسماء: ${n}`, () => {
  const { job } = build(family(n, seed), true), at = arrange(job);
  assert.deepEqual(arrange(job), at, 'الترتيب ثابت');
  for (let i = job.stem; i < at.x.length; i++) {
    assert.ok(Number.isFinite(at.x[i] + at.y[i]));
    for (let j = i + 1; j < at.x.length; j++) assert.ok(Math.hypot(at.x[i] - at.x[j], at.y[i] - at.y[j]) > at.r[i] + at.r[j] - 5, `${i} و${j}`);
  }
});
