import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { layout, poster, record } from './helper.mjs';
import { PRESET } from '../../src/poster/preset.ts';
const { inspect, balance, smallest, suggest, rimAt, TOP, FLOOR, CX } = layout;

function check(l, n, note) {
  assert.deepEqual(inspect(l), [], note + ' تصادم');
  assert.deepEqual(l.faults, []);
  assert.equal(l.spots.length, n);
  assert.equal(l.limbs.length, n - l.trunk);
  l.limbs.forEach((e) => assert.equal(e.father, l.spots[e.child].father));
  // داخل الإطار وتحت العنوان وفوق الأرض
  for (const p of l.spots.slice(l.trunk)) assert.ok(p.y > TOP && p.y < FLOOR + 1 && Math.abs(p.x - CX) < 620, note + ' خارج الورقة');
  // الجذع: الأقدم في الأسفل وعلى خط واحد
  for (let i = 1; i < l.trunk; i++) assert.ok(l.spots[i].y < l.spots[i - 1].y && l.spots[i].x === CX);
  // الأغصان معرّجة: أغلب الطويل منها يتلوّى، والتعريج لا يحرّك طرفيه عن الاسمين
  const long = l.limbs.map(({ q, child, father }) => {
    const [x, y] = q[0], [u, v] = q.at(-1), h = Math.hypot(u - x, v - y);
    assert.ok(Math.hypot(x - l.spots[father].x, y - l.spots[father].y) < 1 && Math.hypot(u - l.spots[child].x, v - l.spots[child].y) < 1);
    const off = q.map(([a, b]) => ((a - x) * (v - y) - (b - y) * (u - x)) / h);
    const a = l.spots[father], b = l.spots[child];
    return [h - a.rx - (b.role === 'm' ? b.ry : b.rx), Math.max(...off) - Math.min(...off)];
  }).filter(([seen]) => seen > 60 * Math.min(1, l.scale));
  assert.ok(long.filter(([, d]) => d > 7 * Math.min(1, l.scale)).length >= long.length * 0.9, note + ' أغصان مستقيمة');
  assert.ok(smallest(l, suggest(l)) >= 12, note + ' اسم صغير ' + smallest(l, suggest(l)));
  const b = balance(l);
  assert.ok(Math.min(b.left, b.right) / Math.max(b.left, b.right) > 0.55 || n < 60, `${note} ميل ${b.left}/${b.right}`);
}
// PART=0..3 يقسم الأحجام على أربع عمليات متوازية
const part = process.env.PART === undefined ? null : Number(process.env.PART);
const cases = [[50, 1], [75, 3], [100, 2], [119, 1], [150, 4], [200, 1], [250, 5], [300, 1], [300, 3], [150, 10], [350, 2], [400, 1], [400, 3], [375, 5]];
cases.forEach(([n, k], i) => {
  if (part !== null && i % 4 !== part) return;
  test(`${n} اسماً، ${k} على الجذع: لا تصادم`, () => check(poster(record(n, k, i + 2), k).sheet, n, `${n}/${k}`));
});
if (part === null || part === 0)
  test('من اليمين ومن اليسار: الأبناء بترتيب السجل', () => {
    for (const order of ['rtl', 'ltr']) {
      const { sheet: l, job } = poster(record(90, 1, 6), 1, order);
      check(l, 90, order);
      const sons = job.nodes.map((_, i) => i).filter((i) => i && job.nodes[i].father === 0);
      const turn = (i) => { const a = Math.atan2(l.spots[i].y - l.spots[0].y, l.spots[i].x - l.spots[0].x) - Math.PI / 2; return a < 0 ? a + 2 * Math.PI : a; };
      const angles = sons.map(turn);
      const sorted = [...angles].sort((a, b) => (order === 'rtl' ? b - a : a - b));
      assert.deepEqual(angles, sorted, order);
    }
  });
if (part === null || part === 1)
  test('بنية اللوحة المعتمدة (١١٩) تأخذ مواضعها نفسها، وأي بنية أخرى تُرتَّب من جديد', () => {
    const nodes = PRESET.map(([, , f]) => ({ father: f - 1, w: 40 }));
    const l = layout.arrange({ nodes, trunk: 1, order: 'balance' });
    assert.equal(l.exact, true);
    check(l, 119, 'المعتمدة');
    const drift = PRESET.map(([x, y], i) => Math.hypot(l.spots[i].x - x, l.spots[i].y - y)).slice(1);
    assert.ok(drift.reduce((a, b) => a + b) / drift.length < 25, 'ابتعدت عن المرجع');
    assert.equal(layout.arrange({ nodes: nodes.slice(0, 118), trunk: 1, order: 'balance' }).exact, false);
  });
if (part === null || part === 2)
  test('الفحص المستقل يكشف التصادم', () => {
    const { sheet: l } = poster(record(60, 1, 4), 1);
    const spots = l.spots.map((p) => ({ ...p }));
    spots[20].x = spots[30].x;
    spots[20].y = spots[30].y;
    assert.ok(inspect({ ...l, spots }).length);
  });
