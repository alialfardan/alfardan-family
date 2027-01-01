import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { design, model, record, ink, scene, poster } from './helper.mjs';
const { indexMen, searchMen, buildTree, descendants, withPath, without, countOf, auditLineage, encodeChoice, decodeChoice, linkCode, trunkOf, fullName, MISMATCH } = model;

const person = (key, name, parentKey, childrenKeys = [], extra = {}) => [key, { key, name, parentKey, childrenKeys, gender: 'm', ...extra }];
const small = () => new Map([
  person('a', 'فردان', null, ['b', 'c', 'x']),
  person('b', 'محمد', 'a', ['d', 'e']),
  person('c', 'عبد الكريم', 'a', ['f']),
  person('d', 'أحمد', 'b', ['g']),
  person('e', 'ملا حسين', 'b'),
  person('f', 'أحمد', 'c'),
  person('g', 'إبراهيم', 'd'),
  person('x', 'محجوبة', 'a', ['y'], { gender: 'f' }),
  person('y', 'سبط', 'x', [], { isSibtLineage: true }),
]);
const all = (index, id) => new Set(descendants(index.get(id)).map((m) => m.id));

test('الرجال من خط الأب وحدهم في الفهرس والبحث والعدّ', () => {
  const index = indexMen(small(), 'a');
  assert.deepEqual([...index.keys()].sort(), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.equal(index.get('a').total, 7);
  assert.equal(index.get('a').sons.length, 2);
  for (const q of ['محجوبة', 'سبط']) assert.equal(searchMen(index, q).length, 0);
});
test('البحث: مع بن ودونها، والهمزات والمسافات والألقاب، والمتشابهون بسلسلتهم', () => {
  const index = indexMen(small(), 'a');
  const ids = (q) => searchMen(index, q).map((m) => m.id);
  assert.deepEqual(ids('احمد'), ['d', 'f']);
  for (const q of ['أحمد بن محمد', 'احمد محمد', ' أحمد  ابن  محمد ', 'أحمد بن محمد بن فردان']) assert.equal(ids(q)[0], 'd', q);
  assert.deepEqual(ids('أحمد عبدالكريم'), ['f']);
  assert.deepEqual(ids('احمد عبد الكريم الفردان'), ['f']);
  assert.deepEqual(ids('حسين بن محمد'), ['e']);
  assert.deepEqual(ids('ابراهيم أحمد'), ['g']);
  assert.deepEqual(ids('إبراهيم محمد'), ['g'], 'سقط جد من الوسط');
  assert.deepEqual(ids('زيد'), []);
  assert.equal(fullName(index.get('g')), 'إبراهيم بن أحمد بن محمد بن فردان');
});
test('الجذع متصل من الأقدم إلى الأحدث ولا يُحذف أحد من وسطه', () => {
  const index = indexMen(small(), 'a');
  assert.deepEqual(trunkOf(index, { base: 'a', tip: 'd' }).map((m) => m.id), ['a', 'b', 'd']);
  assert.throws(() => trunkOf(index, { base: 'c', tip: 'd' }));
});
test('إضافة حفيد تضيف أباه، واستبعاد أب يستبعد ذريته', () => {
  const index = indexMen(small(), 'a');
  const c = withPath(index.get('a'), new Set(), [index.get('g')]);
  assert.deepEqual([...c].sort(), ['b', 'd', 'g']);
  assert.equal(without(c, index.get('b')).size, 0);
  assert.throws(() => buildTree(index, { base: 'a', tip: 'a', chosen: new Set(['g']) }), /تغيّر السجل/);
});
test('رابط متضارب يوقف الفرع نفسه ولا يخمّن', () => {
  for (const spoil of [(m) => (m.get('d').parentKey = 'c'), (m) => (m.get('b').childrenKeys = ['e']), (m) => m.delete('d')]) {
    const m = small();
    spoil(m);
    const index = indexMen(m, 'a');
    assert.throws(() => buildTree(index, { base: 'a', tip: 'a', chosen: all(index, 'a') }), (e) => e.message === MISMATCH);
    if (!index.get('c').bad) assert.equal(buildTree(index, { base: 'a', tip: 'a', chosen: new Set(['c', 'f']) }).nodes.length, 3, 'بقية الفروع تعمل');
  }
});
for (const n of [50, 75, 100, 119, 150, 200, 250, 300, 350, 400])
  test(`كل رابط أب وابن مطابق للسجل: ${n}`, () => {
    for (const k of [1, 4]) {
      const people = record(n, k, n);
      const index = indexMen(people, 'm0');
      const tree = buildTree(index, { base: 'm0', tip: 'm' + (k - 1), chosen: all(index, 'm' + (k - 1)) });
      assert.equal(tree.nodes.length, n);
      assert.deepEqual(auditLineage(people, tree.nodes, tree.trunk), []);
    }
  });
test('المراجعة المستقلة تكشف الخلل', () => {
  const people = record(60, 2, 5), index = indexMen(people, 'm0');
  const { nodes, trunk } = buildTree(index, { base: 'm0', tip: 'm1', chosen: all(index, 'm1') });
  const last = nodes.length - 1;
  const spoiled = (f) => { const n = nodes.map((x) => ({ ...x })); f(n); return auditLineage(people, n, trunk).length; };
  assert.ok(spoiled((n) => (n[last].father = 0)));
  assert.ok(spoiled((n) => (n[last].name += ' ')));
  assert.ok(spoiled((n) => (n[last].dead = !n[last].dead)));
  assert.ok(spoiled((n) => n.push({ ...n[last], id: 'w0', name: 'اسم محجوب' })));
  assert.ok(spoiled((n) => n.push({ ...n[last] })));
});
test('الاسم ٤٠١ مرفوض في كل موضع، ولا يُحذف اختيار سابق', () => {
  const index = indexMen(record(401, 1, 3), 'm0');
  const chosen = all(index, 'm0');
  assert.throws(() => buildTree(index, { base: 'm0', tip: 'm0', chosen }), /أكبر من سعة/);
  const d = { me: 'm0', base: 'm0', tip: 'm0', chosen, seats: 400, title: '', order: 'balance' };
  const no = design.admit(index, d);
  assert.deepEqual([no.need, no.over, no.seats], [401, 1, null]);
  assert.ok(no.depth > 0);
  const leaf = [...chosen].find((id) => !index.get(id).sons.length);
  const ok = { ...d, chosen: without(chosen, index.get(leaf)) };
  assert.equal(design.admit(index, ok), null);
  assert.equal(countOf(index, ok), 400);
  const tight = design.admit(index, { ...ok, seats: 120 });
  assert.deepEqual([tight.over, tight.seats], [280, 400]);
  assert.equal(ok.chosen.size, 399);
});
test('تغيير صاحب التفرّع يبقي ما لا يتعارض', () => {
  const index = indexMen(small(), 'a');
  const d = { me: 'g', base: 'a', tip: 'b', chosen: new Set(['d', 'g']), seats: 50, title: '', order: 'balance' };
  const up = design.retarget(index, d, index.get('a'));
  assert.deepEqual([...up.chosen].sort(), ['b', 'd', 'g']);
  const down = design.retarget(index, up, index.get('b'));
  assert.deepEqual([down.tip, down.base, [...down.chosen].sort()], ['b', 'a', ['d', 'g']]);
});
test('لكل رجل بداية صالحة ضمن السعة', () => {
  const people = record(420, 1, 8), index = indexMen(people, 'm0');
  for (const m of index.values()) {
    const d = design.begin(m);
    assert.equal(design.admit(index, d), null);
    if (model.lineage(m).length <= 10) assert.equal(d.base, 'm0');
    assert.ok(d.seats >= 50 && d.seats <= 300);
    assert.deepEqual(auditLineage(people, buildTree(index, d).nodes, 1), []);
  }
});
test('إخفاء اسم من الجذع يضمّه إلى ابنه، وفردان وصاحب التفرّع ثابتان', () => {
  const people = record(60, 5, 3), index = indexMen(people, 'm0'), chosen = all(index, 'm4');
  const name = (i) => index.get('m' + i).name;
  const make = (...ids) => ({ me: 'm4', base: 'm0', tip: 'm4', chosen, hidden: new Set(ids), seats: 100, title: '', order: 'balance' });
  const t = buildTree(index, make('m1', 'm2'));
  assert.equal(t.trunk, 3);
  assert.deepEqual(t.nodes.slice(0, 3).map((n) => n.name), [name(0), `${name(3)} بن ${name(2)} بن ${name(1)}`, name(4)]);
  assert.deepEqual(auditLineage(people, t.nodes, t.trunk), []);
  assert.ok(auditLineage(people, t.nodes.map((n, i) => (i === 1 ? { ...n, name: name(3) } : n)), t.trunk).length, 'حذف اسم دون ذكره خطأ');
  assert.equal(countOf(index, make('m1', 'm2')), countOf(index, make()) - 2);
  assert.equal(buildTree(index, make('m0', 'm4')).trunk, 5, 'الطرفان لا يُخفيان');
  assert.equal(design.toggle(index, make('m1', 'm2'), index.get('m3')), null, 'لوحة بأربعة أسماء');
  assert.deepEqual([...design.toggle(index, make('m1', 'm2'), index.get('m1')).hidden], ['m2']);
  const back = decodeChoice(index, encodeChoice(index, make('m1', 'm3'), 100));
  assert.deepEqual([[...back.hidden].sort(), back.base, back.chosen.size], [['m1', 'm3'], 'm0', chosen.size]);
  assert.deepEqual([...design.retarget(index, make('m1', 'm3'), index.get('m3')).hidden], ['m1'], 'صاحب التفرّع الجديد يظهر');
});
test('الرابط يعيد الاختيار نفسه بلا أسماء، ويرفض التالف، وينتبه لتغيّر السجل', () => {
  const people = record(400, 3, 4), index = indexMen(people, 'm0');
  const c = { base: 'm0', tip: 'm2', chosen: without(all(index, 'm2'), index.get('m2').sons[0]) };
  const code = encodeChoice(index, c, 400);
  assert.ok(code.length < 400);
  assert.ok(!/[\u0600-\u06ff]/.test(Buffer.from(code, 'base64url').toString()));
  assert.equal(linkCode('#poster=' + code), code);
  const back = decodeChoice(index, code);
  assert.deepEqual([back.base, back.tip, back.seats, back.stale], ['m0', 'm2', 400, false]);
  assert.deepEqual([...back.chosen].sort(), [...c.chosen].sort());
  // رابط قديم بجذع أقصر يُفتح بجذع كامل من الأصل، وتُرفع السعة إن لزم
  const few = new Set(index.get('m2').sons.slice(0, 1).map((m) => m.id));
  assert.equal(decodeChoice(index, encodeChoice(index, { base: 'm2', tip: 'm2', chosen: few }, 50)).base, 'm0');
  const tight = all(index, 'm2'), old = decodeChoice(index, encodeChoice(index, { base: 'm2', tip: 'm2', chosen: tight }, tight.size + 1));
  assert.deepEqual([old.base, old.seats, old.chosen.size], ['m0', tight.size + 3, tight.size]);
  for (const bad of ['zzzz', '', code.slice(0, -9), code + '!', Buffer.from('[2,"m0","w0",50,"x",""]').toString('base64url'), Buffer.from('[2,"m0","m2",9999,"x",""]').toString('base64url')]) assert.throws(() => decodeChoice(index, bad), undefined, bad);
  people.get('m5').childrenKeys.push('n1');
  people.set('n1', { key: 'n1', name: 'جديد', parentKey: 'm5', childrenKeys: [], gender: 'm' });
  assert.equal(decodeChoice(indexMen(people, 'm0'), code).stale, true);
});
test('لا نساء ولا معرّفات في أي ملف، وكل الأسماء كاملة وغير مقلوبة', () => {
  const people = record(119, 2, 9);
  const { tree, sheet } = poster(people, 2);
  const look = { title: 'ذرية سالم', roots: 'سالم بن ناصر', names: tree.nodes.map((n) => n.name), dead: tree.nodes.map((n) => n.dead), qr: null };
  const ops = scene.scene(sheet, look, { title: 100, up: 40, down: 15, roots: 100 });
  const files = Object.fromEntries(['frame', 'root', 'bark', 'leaf', 'sprig', 'logo'].map((k) => [k, 'data:,']));
  const sizes = Object.fromEntries(Object.keys(files).map((k) => [k, [10, 10]]));
  const svg = ink.toSvg(ops, scene.GRADS, files, sizes, 'data:,', 'data:,', 1400, 1980, look.title);
  assert.ok(!/محجوب|سبط|href="http/.test(svg));
  assert.ok(!/["> ][mws]\d+["< ]/.test(svg.replace(/ d="[^"]*"/g, '')), 'معرّف ظاهر');
  const words = ink.words(ops);
  const wanted = look.names.slice().sort(), drawn = words.map((w) => w.text);
  for (const n of new Set(wanted)) assert.ok(drawn.filter((t) => t === n).length >= wanted.filter((t) => t === n).length, n);
  for (const w of words) assert.ok(Math.abs(w.angle) <= Math.PI / 2 + 1e-6, 'اسم مقلوب');
  assert.ok(!drawn.some((t) => t.includes('…')));
});
