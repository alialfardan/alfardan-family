// أسماء مصطنعة، ولا يُقرأ أي سجل حقيقي في هذه الفحوص
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => next(/^\.\.?\//.test(id) && !/\.\w+$/.test(id) ? id + '.ts' : id, ctx) });
export const model = await import('../../src/poster/model.ts');
export const layout = await import('../../src/poster/layout.ts');
export const design = await import('../../src/poster/design.ts');
export const ink = await import('../../src/poster/ink.ts');
export const scene = await import('../../src/poster/scene.ts');

const NAMES = ['سالم', 'ناصر', 'عبدالرحمن', 'محمد جعفر', 'فهد', 'راشد', 'ماجد', 'عبد المحسن', 'خالد', 'بدر', 'حمد', 'ملا أحمد', 'إياد', 'لؤي'];
export function random(seed) { let s = seed * 7919 + 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
/** سجل مصطنع: جذع من k أجداد ثم فروع غير متساوية، ومعه نساء وذرية بنات */
export function record(n, k = 1, seed = 1, women = true) {
  const rnd = random(seed), people = new Map(), men = [];
  const add = (key, parentKey, extra = {}) => {
    people.set(key, { key, name: NAMES[Math.floor(rnd() * NAMES.length)], parentKey, childrenKeys: [], gender: 'm', isDeceased: rnd() < 0.3, ...extra });
    if (parentKey) people.get(parentKey).childrenKeys.push(key);
  };
  for (let i = 0; i < n; i++) {
    // فروع ثقيلة وأخرى خفيفة: من سبق إنجابه أرجح أن يُنجب
    let f = i - 1;
    if (i >= k) do f = k - 1 + Math.floor(rnd() ** 1.35 * (i - k + 1)); while (men[f].sons >= 11 || men[f].level > 7);
    men.push({ sons: 0, level: i < k ? 0 : men[f].level + 1 });
    if (i >= k) men[f].sons++;
    add('m' + i, i ? 'm' + f : null);
  }
  if (women) for (let i = 0; i < n; i += 9) {
    add('w' + i, 'm' + i, { gender: 'f', name: 'اسم محجوب' });
    add('s' + i, 'w' + i, { isSibtLineage: true, name: 'سبط محجوب' });
  }
  return people;
}
export const width = (t) => [...t].length * 9.2;
export function poster(people, k, order = 'balance', budget) {
  const index = model.indexMen(people, 'm0');
  const tip = index.get('m' + (k - 1));
  const choice = { base: 'm0', tip: tip.id, chosen: new Set(model.descendants(tip).map((m) => m.id)) };
  const tree = model.buildTree(index, choice);
  const job = { nodes: tree.nodes.map((m) => ({ father: m.father, w: width(m.name) })), trunk: tree.trunk, order };
  return { index, choice, tree, job, sheet: layout.arrange(job, () => {}, budget) };
}
