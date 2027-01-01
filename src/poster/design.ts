/** حالة التصميم وقواعد تغييرها. لا يُحذف اختيار سابق من تلقاء نفسه، ولا تُتجاوز السعة. */
import { countOf, descendants, EVERY, ideas, lineage, MAX_SEATS, MAX_TRUNK, MIN_SEATS, trunkOf, type Choice, type Man } from './model';
import type { Order } from './layout';

export type Design = Choice & { me: string; seats: number; title: string; order: Order };
export type Index = ReadonlyMap<string, Man>;
/** اختيار رُفض لأنه أكبر من السعة، وما يمكن فعله */
export type Refusal = { need: number; over: number; seats: number | null; depth: number | null; wanted: Design };

export const count = (index: Index, d: Design) => countOf(index, d);

/** يقبل التغيير إن وسعته اللوحة، وإلا يعيد سبب الرفض والحلول دون تغيير شيء */
export function admit(index: Index, d: Design): Refusal | null {
  const need = count(index, d);
  if (need <= d.seats) return null;
  const tip = index.get(d.tip)!, trunk = trunkOf(index, d).length;
  let depth: number | null = null;
  for (let g = 1; g <= 12; g++) if (trunk + descendants(tip, g).length <= d.seats && descendants(tip, g).length) depth = g;
  return { need, over: need - d.seats, seats: need <= MAX_SEATS ? need : null, depth, wanted: d };
}

/** أسفل الجذع ثابت: فردان، لقب العائلة. ما فوقه يختاره المستخدم (قرار المالك) */
export const trunkTo = (tip: Man) => lineage(tip).slice(0, MAX_TRUNK);

/** ينقل صاحب التفرّع ويُبقي كل اختيار سابق ما زال متصلاً به */
export function retarget(index: Index, d: Design, tip: Man): Design {
  const had = new Set([...d.chosen, ...lineage(index.get(d.tip) ?? null).map((m) => m.id)]);
  const chosen = new Set<string>();
  const walk = (m: Man) => m.sons.forEach((s) => {
    if (!had.has(s.id)) return;
    chosen.add(s.id);
    walk(s);
  });
  walk(tip);
  const spine = trunkTo(tip);
  return { ...d, tip: tip.id, base: spine.at(-1)!.id, chosen, hidden: new Set(spine.slice(1).map((m) => m.id).filter((id) => d.hidden?.has(id))) };
}

/** يُظهر لوحة اسم في الجذع أو يخفيها. لا تجمع لوحة واحدة أكثر من ثلاثة أسماء، لتبقى مقروءة */
export function toggle(index: Index, d: Design, m: Man): Design | null {
  const hidden = new Set(d.hidden);
  if (!hidden.delete(m.id)) hidden.add(m.id);
  const next = { ...d, hidden }, trunk = trunkOf(index, next);
  return trunk.some((x, i) => i && lineage(x).indexOf(trunk[i - 1]) > 3) ? null : next;
}

/** البداية التلقائية لا تتجاوز هذا العدد، فتظهر سريعاً. ما فوقه باختيار المستخدم */
const EASY = 300;

/** بداية مناسبة: أكبر فرع من آباء الشخص تتسع له لوحة واضحة بكل ذريته */
export function begin(me: Man, order: Order = 'balance'): Design {
  const list = ideas(me).filter((o) => o.seats <= EASY);
  const best = list.filter((o) => o.seats <= 150).at(-1) ?? list[0];
  if (best) return { me: me.id, base: best.base.id, tip: best.tip.id, chosen: new Set(descendants(best.tip).map((m) => m.id)), seats: best.seats, title: '', order };
  // فرع كبير لا تسعه لوحة كاملة: نأخذ الأجيال التي تتسع
  const tip = me.sons.length || !me.father ? me : me.father;
  const trunk = trunkTo(tip), room = EASY - trunk.length;
  let depth = 0;
  while (depth < EVERY && descendants(tip, depth + 1).length <= room && descendants(tip, depth + 1).length > descendants(tip, depth).length) depth++;
  const chosen = new Set(descendants(tip, depth).map((m) => m.id));
  return { me: me.id, base: trunk.at(-1)!.id, tip: tip.id, chosen, seats: Math.max(MIN_SEATS, chosen.size + trunk.length), title: '', order };
}

/** العنوان: حروف عربية وأرقام وعلامات بسيطة، ليطابق خط اللوحة في كل ملف */
export const cleanTitle = (t: string) => t.replace(/[^\u0621-\u064a\u0660-\u0669\d\s().،:•-]/g, '').replace(/\s+/g, ' ').slice(0, 60);
/** «الفردان» لقب العائلة، فلوحة الأصل باسم العائلة لا باسم الجد وحده */
export const titleOf = (tip: Man) => (tip.father ? 'ذرية ' + lineage(tip).slice(0, 4).map((m) => m.name).join(' بن ') : 'شجرة عائلة الفردان');

export const SCOPES = [
  { depth: 0, label: 'الشخص فقط' },
  { depth: 1, label: 'وأبناؤه' },
  { depth: 2, label: 'وأبناؤه وأحفاده' },
  { depth: EVERY, label: 'كامل الذرية' },
] as const;
export const depthName = (d: number) => ['', 'الأبناء', 'الأبناء والأحفاد', 'ثلاثة أجيال', 'أربعة أجيال', 'خمسة أجيال', 'ستة أجيال', 'سبعة أجيال', 'ثمانية أجيال', 'تسعة أجيال', 'عشرة أجيال'][d] ?? `${d} جيلاً`;
export const deepest = (m: Man): number => (m.sons.length ? 1 + Math.max(...m.sons.map(deepest)) : 0);
