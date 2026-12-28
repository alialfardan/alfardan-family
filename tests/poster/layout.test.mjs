// التوزيع: كل اسم مرة واحدة، وكل غصن من أبيه، ولا تراكب ولا تقاطع، على أشكال مختلفة وببيانات مصطنعة.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { indexTree, select, all, limit } from '../../src/poster/model.ts';
import { arrange, checkLayout, fitName, jointOf, MIN_FONT, W } from '../../src/poster/layout.ts';

const NAMES = 'محمد حسين علي حسن أحمد جاسم سلمان عبدالكريم خالد يوسف جعفر ناصر صالح رضا زاهر مهدي'.split(' ');
const measure = (t, size) => [...t].length * size * 0.44;
function tree(total, trunk, seed, wide = 5) {
  let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const map = new Map();
  const add = (parentKey) => {
    const key = 'p' + map.size;
    map.set(key, { key, name: NAMES[map.size % NAMES.length] + (rnd() < 0.1 ? ' جواد' : ''), parentKey, gender: 'm', childrenKeys: [] });
    if (parentKey) map.get(parentKey).childrenKeys.push(key);
    return key;
  };
  const path = [add(null)];
  while (path.length < trunk) path.push(add(path.at(-1)));
  const pool = [];
  const first = Math.min(total - trunk, 3 + Math.floor(rnd() * 5));
  for (let i = 0; i < first; i++) pool.push([add(path.at(-1)), 1]);
  while (map.size < total) {
    const [id, d] = pool[Math.floor(rnd() * pool.length)];
    if (d < 4 && map.get(id).childrenKeys.length < wide) pool.push([add(id), d + 1]);
  }
  return select(indexTree(map, 'p0', true), 'p0', { path, depth: all, custom: [] });
}
for (const [total, trunk] of [[1, 1], [4, 4], [9, 4], [26, 1], [49, 4], [50, 1], [50, 4], [50, 6]])
  test(`توزيع سليم: ${total} اسماً وجذع ${trunk}`, async () => {
    for (const seed of total < 5 ? [1] : [3, 11, 29]) {
      const s = tree(total, trunk, seed);
      assert.equal(s.total, total);
      const l = await arrange(s, measure);
      assert.equal(checkLayout(l, s), '');
      assert.equal(l.medals.length, total);
      assert.ok(l.medals.every((m) => m.size >= MIN_FONT[l.paper]), 'خط واضح');
      assert.ok(l.medals.every((m) => m.lines.join(' ') === m.person.name), 'الاسم كامل');
      for (const m of l.medals) for (const t of m.lines) assert.ok(measure(t, m.size) <= m.w * 1.6, 'لا قص');
    }
  });
test('الفحص يكشف التلاعب بالنسب والمسارات', async () => {
  const s = tree(30, 3, 5);
  const fresh = () => arrange(s, measure);
  let l = await fresh();
  l.limbs[4] = { ...l.limbs[4], from: l.limbs[9].to };
  assert.equal(checkLayout(l, s), 'روابط');
  l = await fresh();
  l.medals[8] = { ...l.medals[8], person: l.medals[9].person };
  assert.equal(checkLayout(l, s), 'أسماء');
  l = await fresh();
  l.medals.pop();
  assert.equal(checkLayout(l, s), 'عدد الأسماء');
  l = await fresh();
  Object.assign(l.medals.at(-1), { x: l.medals.at(-2).x, y: l.medals.at(-2).y });
  assert.notEqual(checkLayout(l, s), '');
  l = await fresh();
  l.medals.at(-1).x = W;
  assert.notEqual(checkLayout(l, s), '');
});
test('الأسماء المركبة تُقسم على سطرين ولا تُقص', () => {
  const f = fitName('محمد عبدالكريم جواد', 78, measure, 24);
  assert.equal(f.lines.join(' '), 'محمد عبدالكريم جواد');
  assert.ok(f.lines.length >= 2 && f.size >= 24);
  assert.equal(fitName('اسم'.repeat(30), 60, measure, 30), null);
});
test('حد الخمسين ثابت', () => assert.equal(limit, 50));
test('نمو طبيعي: لا يرتد غصن إلى الخلف، وكل عُقدة من غصن أبيها', async () => {
  for (const seed of [3, 11, 29]) {
    const s = tree(46, 4, seed);
    const l = await arrange(s, measure);
    const into = new Map(l.limbs.map((e) => [e.to, e]));
    const dir = (e) => Math.atan2(e.pts.at(-1).y - e.pts[0].y, e.pts.at(-1).x - e.pts[0].x);
    for (const e of l.limbs) {
      const father = into.get(e.from);
      if (!father || !into.get(father.from)) continue;
      const v = dir(e) - dir(father);
      assert.ok(Math.abs(Math.atan2(Math.sin(v), Math.cos(v))) < 1.9, 'ارتداد');
    }
  }
});
test('الأب كثير الأبناء: كلهم منسوبون إليه وحده عبر عُقده', async () => {
  const map = new Map([['a', { key: 'a', name: 'فردان', parentKey: null, gender: 'm', childrenKeys: ['b'] }], ['b', { key: 'b', name: 'علي', parentKey: 'a', gender: 'm', childrenKeys: [] }]]);
  for (let i = 0; i < 12; i++) {
    map.get('b').childrenKeys.push('c' + i);
    map.set('c' + i, { key: 'c' + i, name: NAMES[i], parentKey: 'b', gender: 'm', childrenKeys: [] });
  }
  const s = select(indexTree(map, 'a', true), 'a', { path: ['a'], depth: all, custom: [] });
  const l = await arrange(s, measure);
  assert.equal(checkLayout(l, s), '');
  assert.equal(l.medals.length, 14);
  assert.ok(l.limbs.some((e) => jointOf(e.to) !== e.to), 'عُقد');
  for (const e of l.limbs.filter((e) => e.to.startsWith('c'))) assert.equal(jointOf(e.from), 'b');
  const k = l.limbs.findIndex((e) => jointOf(e.from) !== e.from);
  const from = l.limbs[k].from.replace(/[^~]+$/, 'c3');
  assert.equal(checkLayout({ ...l, limbs: l.limbs.map((e, i) => (i === k ? { ...e, from } : e)) }, s), 'روابط');
});
