/**
 * نموذج لوحة الشجرة: رجال خط الأب وحدهم، من سجل الموقع للقراءة فقط.
 * الأبوة تُقرأ من المعرّفات (parentKey وchildrenKeys في الاتجاهين)، ولا يُستنتج رابط من تشابه الأسماء.
 */
import type { ProcessedPerson } from '../types/family';

export type Person = Pick<ProcessedPerson, 'key' | 'name' | 'parentKey' | 'childrenKeys' | 'deleted' | 'gender' | 'isDeceased' | 'isSibtLineage'>;
export type Man = {
  id: string;
  name: string;
  dead: boolean;
  father: Man | null;
  sons: Man[];
  /** هو وكل ذريته من الرجال */
  total: number;
  /** رابط ملتبس عند هذا الاسم: لا يدخل أي لوحة، ولا يعطّل بقية الفروع */
  bad?: boolean;
};
export const MIN_SEATS = 50;
export const MAX_SEATS = 400;
export const MAX_TRUNK = 10;
export const EVERY = 99;

/** رسالة خطأ في رابط نسب. لا تحمل اسماً ولا معرّفاً حتى لا تكشف سجلاً محجوباً. */
export const MISMATCH = 'يوجد رابط نسب يحتاج مراجعة في هذا الفرع، فأوقفنا اللوحة حفاظاً على صحة النسب. اختر فرعاً آخر أو أبلغ المشرف.';

/** النساء وذرية البنات والمحذوفون يُستبعدون هنا، قبل أي بحث أو عدّ أو رسم. */
const outside = (p?: Person) => !!p && (p.deleted || p.gender !== 'm' || !!p.isSibtLineage);

export function indexMen(people: ReadonlyMap<string, Person>, root: string) {
  const index = new Map<string, Man>();
  const first = people.get(root);
  if (!first || outside(first) || first.key !== root || !first.name.trim()) throw Error('تعذّر العثور على أصل الشجرة');
  const walk = (p: Person, father: Man | null, level: number): Man => {
    const man: Man = { id: p.key, name: p.name.trim().replace(/\s+/g, ' '), dead: !!p.isDeceased, father, sons: [], total: 1 };
    index.set(p.key, man);
    for (const key of p.childrenKeys) {
      const c = people.get(key);
      if (outside(c)) continue;
      if (!c || c.key !== key || c.parentKey !== p.key || !c.name.trim() || index.has(key) || level > 200) {
        man.bad = true;
        continue;
      }
      const son = walk(c, man, level + 1);
      man.sons.push(son);
      man.total += son.total;
    }
    return man;
  };
  walk(first, null, 0);
  // ابن يشير إلى أبيه والأب لا يذكره
  for (const p of people.values()) {
    if (outside(p) || !p.parentKey || p.key === root) continue;
    const father = index.get(p.parentKey);
    if (father && index.get(p.key)?.father !== father) father.bad = true;
  }
  return index;
}

/** أسماء الأجداد فوق أصل الشجرة صعوداً كما في السجل. للعرض فقط */
export function rootsOf(people: ReadonlyMap<string, Person>, root: string): string[] {
  const names: string[] = [], seen = new Set<string>();
  for (let p = people.get(root); p && !outside(p) && !seen.has(p.key); p = p.parentKey ? people.get(p.parentKey) : undefined) {
    seen.add(p.key);
    names.push(p.name.trim().replace(/\s+/g, ' '));
  }
  return names.slice(1);
}

/** من الشخص صعوداً إلى الجد المؤسس */
export function lineage(m: Man | null): Man[] {
  const all: Man[] = [];
  for (; m; m = m.father) all.push(m);
  return all;
}
export const fullName = (m: Man, count = 99) => lineage(m).slice(0, count).map((x) => x.name).join(' بن ');
export const descendants = (m: Man, depth = EVERY): Man[] => (depth > 0 ? m.sons.flatMap((s) => [s, ...descendants(s, depth - 1)]) : []);

/** توحيد الهمزات والتاء والياء والتشكيل والمسافات، وإسقاط كلمة «بن» ولقب «الفردان» في آخر الاسم */
export function plain(text: string) {
  return text
    .normalize('NFKC')
    .replace(/[\u064b-\u065f\u0670ـ\u200c-\u200f]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .split(/\s+/)
    .filter((w, i, all) => w && w !== 'بن' && w !== 'ابن' && !(w === 'الفردان' && i > 0 && all.slice(i + 1).every((x) => !x)))
    .join('');
}
const TITLES = /^(?:ملا|الشهيد|الشيخ|السيد|المرحوم|الحاج|حاج|الاستاذ|الدكتور)\s+/;

/**
 * «من أنت؟»: يطابق الاسم ثم أسماء الآباء بترتيبها. التسلسل المتصل أولاً، ثم ما سقط منه جد.
 * البحث اختيار فقط ولا يمنح أي صلاحية.
 */
export function searchMen(index: ReadonlyMap<string, Man>, query: string): Man[] {
  const q = plain(query);
  if (!q) return [];
  const forms = (m: Man) => {
    const bare = m.name.replace(TITLES, '');
    return bare === m.name ? [plain(m.name)] : [plain(m.name), plain(bare)];
  };
  // أقل عدد من الأجداد المتروكين، أو سالب إن لم يطابق
  const rank = (m: Man | null, rest: string, first: boolean): number => {
    if (!rest) return 0;
    if (!m) return -1;
    let best = -1;
    for (const f of forms(m)) {
      if (!f) continue;
      const r = f.startsWith(rest) ? 0 : rest.startsWith(f) ? rank(m.father, rest.slice(f.length), false) : -1;
      if (r >= 0 && (best < 0 || r < best)) best = r;
    }
    if (!first && best !== 0) {
      const r = rank(m.father, rest, false);
      if (r >= 0 && (best < 0 || r + 1 < best)) best = r + 1;
    }
    return best;
  };
  const hits: { m: Man; r: number }[] = [];
  for (const m of index.values()) {
    const r = rank(m, q, true);
    if (r >= 0) hits.push({ m, r: r * 10 + (forms(m).some((f) => q.startsWith(f)) ? 0 : 1) });
  }
  return hits.sort((a, b) => a.r - b.r).map((h) => h.m);
}

/** اختيار اللوحة: سلسلة الجذع من الأعلى قدراً إلى صاحب التفرّع، ومن اختير من ذريته. */
export type Choice = { base: string; tip: string; chosen: ReadonlySet<string>; /** من أُخفيت لوحته من الجذع: يُذكر مع اسم ابنه «حسين بن محمد»، فلا ينقطع النسب */ hidden?: ReadonlySet<string> };

/** سلسلة الجذع كاملة من أسفل إلى أعلى */
export function spineOf(index: ReadonlyMap<string, Man>, c: Pick<Choice, 'base' | 'tip'>): Man[] {
  const up = lineage(index.get(c.tip) ?? null);
  const at = up.findIndex((m) => m.id === c.base);
  if (at < 0) throw Error('تغيّر تسلسل النسب');
  return up.slice(0, at + 1).reverse();
}
/** لوحات الجذع: الأصل وصاحب التفرّع ثابتان، وما بينهما بحسب الاختيار */
export const trunkOf = (index: ReadonlyMap<string, Man>, c: Omit<Choice, 'chosen'>) => spineOf(index, c).filter((m, i, all) => i === 0 || i === all.length - 1 || !c.hidden?.has(m.id));
/** اسم لوحة الجذع: يُكمَل بمن أُخفي بينها وبين التي تحتها */
export const plateName = (m: Man, below?: Man) => {
  const up = lineage(m);
  return up.slice(0, below ? up.indexOf(below) : 1).map((x) => x.name).join(' بن ');
};
export const countOf = (index: ReadonlyMap<string, Man>, c: Choice) => trunkOf(index, c).length + c.chosen.size;

/** إضافة أشخاص مع آبائهم حتى صاحب التفرّع، فلا يُربط حفيد بجدّه مباشرة. */
export function withPath(tip: Man, chosen: ReadonlySet<string>, add: Iterable<Man>) {
  const next = new Set(chosen);
  for (const m of add) for (let p: Man | null = m; p && p !== tip; p = p.father) next.add(p.id);
  return next;
}
export function without(chosen: ReadonlySet<string>, m: Man, keepSelf = false) {
  const next = new Set(chosen);
  if (!keepSelf) next.delete(m.id);
  for (const d of descendants(m)) next.delete(d.id);
  return next;
}
export const chosenIn = (m: Man, chosen: ReadonlySet<string>) => (chosen.has(m.id) ? 1 : 0) + descendants(m).filter((d) => chosen.has(d.id)).length;

/** عقدة في اللوحة. الأب برقم موضعه، والترتيب من الأصل إلى الأطراف. */
export type Leafy = { id: string; name: string; dead: boolean; father: number };
export type Tree = { nodes: Leafy[]; trunk: number };

/** يبني شجرة اللوحة من السجل مباشرة ويراجع كل رابط. أي خلل يوقف اللوحة. */
export function buildTree(index: ReadonlyMap<string, Man>, c: Choice): Tree {
  const trunk = trunkOf(index, c);
  const nodes: Leafy[] = [];
  const put = (m: Man, father: number, name = m.name) => nodes.push({ id: m.id, name, dead: m.dead, father }) - 1;
  if (spineOf(index, c).slice(0, -1).some((m) => m.bad)) throw Error(MISMATCH);
  trunk.forEach((m, i) => put(m, i - 1, plateName(m, trunk[i - 1])));
  const grow = (m: Man, at: number) => {
    const sons = m.sons.filter((s) => c.chosen.has(s.id));
    if (m.bad && sons.length) throw Error(MISMATCH);
    for (const s of sons) grow(s, put(s, at));
  };
  const tip = trunk[trunk.length - 1];
  grow(tip, trunk.length - 1);
  if (nodes.length !== trunk.length + c.chosen.size) throw Error('تغيّر السجل منذ اختيار هذه الأسماء');
  if (nodes.length > MAX_SEATS || trunk.length > MAX_TRUNK) throw Error('عدد الأسماء أكبر من سعة اللوحة');
  return { nodes, trunk: trunk.length };
}

/** تقرير مستقل عن سلامة النسب في لوحة جاهزة، يقارن كل رابط بالسجل الخام لا بالفهرس. */
export function auditLineage(people: ReadonlyMap<string, Person>, nodes: Leafy[], trunk: number): string[] {
  const faults: string[] = [];
  const seen = new Set<string>();
  nodes.forEach((n, i) => {
    const p = people.get(n.id);
    if (seen.has(n.id)) faults.push('اسم مكرر');
    seen.add(n.id);
    if (!p || p.deleted) return faults.push('اسم غير موجود في السجل');
    if (p.gender !== 'm' || p.isSibtLineage) faults.push('اسم خارج خط الأب');
    // لوحة الجذع قد تجمع أكثر من أب: نتتبّع السجل الخام من ابن إلى أبيه حتى اللوحة التي تحتها
    let top = p;
    const said = [p.name];
    for (let up = people.get(top.parentKey ?? ''); i && i < trunk && up && up.key !== nodes[n.father]?.id && up.childrenKeys.includes(top.key) && said.length < MAX_TRUNK; up = people.get(top.parentKey ?? '')) {
      top = up;
      said.push(up.name);
    }
    if (said.map((x) => x.trim().replace(/\s+/g, ' ')).join(' بن ') !== n.name) faults.push('اسم مختلف عن السجل');
    if (!!p.isDeceased !== n.dead) faults.push('حالة وفاة مختلفة عن السجل');
    if (i === 0) return;
    const father = nodes[n.father];
    if (!father || n.father >= i || top.parentKey !== father.id || !people.get(father.id)?.childrenKeys.includes(top.key)) faults.push('رابط أب غير مطابق');
    if (i < trunk && n.father !== i - 1) faults.push('جذع غير متصل');
  });
  return faults;
}

/** اقتراحات تناسب حجم كل فرع: أكبر جد تتسع ذريته كلها في كل سعة، مع جذع يصل إلى أصل العائلة. */
export function ideas(me: Man) {
  const chain = lineage(me);
  const out: { tip: Man; base: Man; seats: number }[] = [];
  const above = (m: Man) => chain.slice(chain.indexOf(m) + 1).slice(0, MAX_TRUNK - 1);
  for (const seats of [50, 100, 150, 200, 300, 400]) {
    const tip = chain.filter((m) => m.total + above(m).length <= seats).at(-1);
    if (tip && tip.total > 1 && !out.some((o) => o.tip === tip)) out.push({ tip, base: above(tip).at(-1) ?? tip, seats: Math.max(MIN_SEATS, tip.total + above(tip).length) });
  }
  return out;
}

/* ——— رابط اللوحة: معرّفا الأصل والتفرّع وخريطة بتّات للاختيار، بلا أسماء ——— */
const digest = (men: Man[]) => {
  let h = 2166136261;
  for (const m of men) for (const c of m.id + '|') h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
};
export function encodeChoice(index: ReadonlyMap<string, Man>, c: Choice, seats: number): string {
  const tip = index.get(c.tip)!;
  const all = descendants(tip);
  const bits: number[] = [];
  const walk = (m: Man) => m.sons.forEach((s) => {
    const on = c.chosen.has(s.id);
    bits.push(on ? 1 : 0);
    if (on) walk(s);
  });
  walk(tip);
  // من أُخفي من الجذع: بتّ لكل موضع بين طرفيه
  const mask = spineOf(index, c).slice(1, -1).reduce((n, m, i) => n | (c.hidden?.has(m.id) ? 1 << i : 0), 0);
  let packed = '';
  for (let i = 0; i < bits.length; i += 6) packed += B64[bits.slice(i, i + 6).reduce((n, b, j) => n | (b << j), 0)];
  return btoa(unescape(encodeURIComponent(JSON.stringify([2, c.base, c.tip, seats, digest(all), packed, ...(mask ? [mask] : [])])))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** يعيد الاختيار نفسه، أو الأصل والتفرّع وحدهما (`stale`) إن تغيّر السجل بعد إعداد الرابط. */
export function decodeChoice(index: ReadonlyMap<string, Man>, code: string): Choice & { seats: number; stale: boolean } {
  const bad = () => Error('الرابط غير صالح أو ناقص');
  let raw: unknown;
  try {
    if (!/^[\w-]{4,2000}$/.test(code)) throw bad();
    raw = JSON.parse(decodeURIComponent(escape(atob(code.replaceAll('-', '+').replaceAll('_', '/')))));
  } catch {
    throw bad();
  }
  if (!Array.isArray(raw) || (raw.length !== 6 && raw.length !== 7) || raw[0] !== 2) throw bad();
  const [, base, tip, seats, mark, packed, mask = 0] = raw as unknown[];
  if (typeof base !== 'string' || typeof tip !== 'string' || typeof packed !== 'string' || packed.length > 400 || typeof seats !== 'number' || !Number.isInteger(seats) || seats < MIN_SEATS || seats > MAX_SEATS || typeof mask !== 'number' || !Number.isInteger(mask) || mask < 0 || mask >= 1 << MAX_TRUNK) throw bad();
  const man = index.get(tip);
  const spine = man ? spineOf(index, { base, tip }) : [];
  if (!man || spine.length > MAX_TRUNK) throw bad();
  const hidden = new Set(spine.slice(1, -1).filter((_, i) => (mask >> i) & 1).map((m) => m.id));
  const chosen = new Set<string>();
  if (digest(descendants(man)) !== mark) return { base, tip, chosen, hidden, seats, stale: true };
  let at = 0;
  const walk = (m: Man) => m.sons.forEach((s) => {
    const on = (B64.indexOf(packed[Math.floor(at / 6)] ?? 'A') >> at % 6) & 1;
    at++;
    if (on) {
      chosen.add(s.id);
      walk(s);
    }
  });
  walk(man);
  const c = { base, tip, chosen, hidden, seats, stale: false };
  if (countOf(index, c) > seats) throw bad();
  // رابط قديم بجذع أقصر: يُكمَل إلى فردان، إلا إن ضاقت أكبر لوحة عن ذلك
  const whole = { ...c, base: lineage(man).slice(0, MAX_TRUNK).at(-1)!.id }, need = countOf(index, whole);
  return need > MAX_SEATS ? c : { ...whole, seats: Math.max(seats, need) };
}
export const linkCode = (hash: string) => /^#poster=([\w-]+)/.exec(hash)?.[1] ?? null;
