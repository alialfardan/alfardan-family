import type { ProcessedPerson } from '../types/family';

export type Person = Pick<
  ProcessedPerson,
  'key' | 'name' | 'parentKey' | 'childrenKeys' | 'deleted' | 'gender'
>;
export type Branch = {
  id: string;
  name: string;
  children: Branch[];
  total: number;
  /** رابط ملتبس عند هذا الاسم: لا يدخل أي لوحة، ولا يعطّل بقية الفروع */
  bad?: boolean;
};
export type Plan = {
  path: string[];
  depth: number;
  custom: [string, number][];
};
export const limit = 50;
export const all = 99;
export const start = (id: string): Plan => ({
  path: [id],
  depth: 0,
  custom: [],
});

/** رسالة خطأ في رابط نسب. لا تحمل اسماً ولا معرّفاً حتى لا تكشف سجلاً محجوباً. */
export const MISMATCH = 'يوجد رابط نسب يحتاج مراجعة في هذا الفرع، فأوقفنا اللوحة حفاظاً على صحة النسب. اختر فرعاً آخر أو أبلغ المشرف.';

/**
 * يبني فهرس الذرية من سجل فردان بالمعرّفات وحدها (parentKey وchildrenKeys في الاتجاهين) وبترتيب السجل.
 * المحجوبات يُستبعدن هنا قبل أي عدّ أو رسم، مع ذريتهن.
 * الزواج لا يُقرأ أصلاً فلا يتحول إلى بنوّة. وأي التباس يُعلَّم عند صاحبه.
 */
export function indexTree(
  people: ReadonlyMap<string, Person>,
  root: string,
  includeWomen: boolean,
) {
  const index = new Map<string, Branch>();
  const hidden = (p?: Person) => !!p && (p.deleted || (!includeWomen && p.gender === 'f'));
  const first = people.get(root);
  if (!first || hidden(first) || first.key !== root || !first.name.trim()) throw Error('تعذّر العثور على أصل الشجرة');
  function walk(p: Person, level: number): Branch {
    const b: Branch = { id: p.key, name: p.name, children: [], total: 1 };
    index.set(p.key, b);
    const seen = new Set<string>();
    for (const key of p.childrenKeys) {
      const c = people.get(key);
      if (hidden(c)) continue;
      if (!c || c.key !== key || c.parentKey !== p.key || !c.name.trim() || seen.has(key) || index.has(key) || level > 200) {
        b.bad = true;
        continue;
      }
      seen.add(key);
      const child = walk(c, level + 1);
      b.children.push(child);
      b.total += child.total;
    }
    return b;
  }
  walk(first, 0);
  // ابن يشير إلى أبيه والأب لا يذكره
  for (const p of people.values()) {
    if (hidden(p) || !p.parentKey || p.key === root) continue;
    const parent = index.get(p.parentKey);
    if (parent && !parent.children.some((b) => b.id === p.key)) parent.bad = true;
  }
  return index;
}

export function portion(b: Branch, depth: number): Branch {
  if (depth === all) return b;
  const children =
    depth === 0 ? [] : b.children.map((c) => portion(c, depth - 1));
  return {
    ...b,
    // من أُخفيت ذريته لا يوقفه التباس فيها
    bad: depth > 0 && b.bad,
    children,
    total: 1 + children.reduce((n, c) => n + c.total, 0),
  };
}

export function select(index: Map<string, Branch>, root: string, p: Plan) {
  const valid = (n: number) => [0, 1, 2, 3, all].includes(n);
  if (
    !Array.isArray(p.path) ||
    !p.path.length ||
    p.path.length > limit ||
    p.path[0] !== root ||
    !valid(p.depth) ||
    !Array.isArray(p.custom) ||
    p.custom.length > limit
  )
    throw Error('اختيارات غير صالحة');
  const trunk = p.path.map((id, i) => {
    const b = index.get(id);
    if (!b || (i && !index.get(p.path[i - 1])?.children.includes(b)))
      throw Error('تغيّر تسلسل النسب');
    return b;
  });
  if (trunk.slice(0, -1).some((b) => b.bad)) throw Error(MISMATCH);
  const tip = trunk[trunk.length - 1];
  const overrides = new Map(p.custom);
  if (overrides.size !== p.custom.length) throw Error('تكرار');
  for (const [id, n] of overrides)
    if (!valid(n) || !tip.children.some((b) => b.id === id))
      throw Error('تغيّر الفرع');
  const branches = tip.children.flatMap((b) => {
    const n = overrides.get(b.id) ?? p.depth;
    return n === 0 ? [] : [portion(b, n === all ? all : n - 1)];
  });
  const total = trunk.length + branches.reduce((n, b) => n + b.total, 0);
  const broken = (b: Branch): boolean => !!b.bad || b.children.some(broken);
  if ((tip.bad && (p.depth > 0 || branches.length > 0)) || branches.some(broken)) throw Error(MISMATCH);
  return { trunk, tip, branches, total };
}

const key = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80;

/** نص الاختيارات في الرابط: معرّفات فقط بلا أسماء. ترميز للنقل لا للسرية، ويستطيع من يملكه قراءته. */
export function encodePlan(plan: Plan): string {
  const bytes = new TextEncoder().encode(JSON.stringify([1, plan.path, plan.depth, plan.custom]));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export function share(plan: Plan) {
  return location.origin + '/#poster=' + encodePlan(plan);
}
export function readPlan(hash: string): Plan {
  const bad = () => Error('الرابط غير صالح أو ناقص');
  const code = /^#poster=([\w-]{4,6000})/.exec(hash)?.[1];
  if (!code) throw bad();
  let raw: unknown;
  try {
    const text = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0))));
  } catch {
    throw bad();
  }
  if (!Array.isArray(raw) || raw.length !== 4 || raw[0] !== 1) throw bad();
  const [, path, depth, custom] = raw as unknown[];
  if (!Array.isArray(path) || !path.length || path.length > limit || !path.every(key) || new Set(path).size !== path.length) throw bad();
  if (typeof depth !== 'number' || ![0, 1, 2, 3, all].includes(depth)) throw bad();
  if (!Array.isArray(custom) || custom.length > limit) throw bad();
  if (!custom.every((v) => Array.isArray(v) && v.length === 2 && key(v[0]) && [0, 1, 2, 3, all].includes(v[1] as number))) throw bad();
  return { path, depth, custom: custom as [string, number][] };
}
