/**
 * توزيع الأسماء على ورقة اللوحة: حساب هندسي خالص بلا رسم ولا بيانات خارجية، فيُختبر وحده.
 *
 * ١) توزيع شعاعي أولي يعطي كل فرع زاوية بقدر ذريته (لا تتقاطع فيه الخطوط).
 * ٢) إرخاء بالقوى يملأ الفراغات ويباعد البطاقات، ويرفض أي حركة تُحدث تقاطعاً.
 * ٣) منحنيات الأغصان، ثم فحص المسار المنحني نفسه مقابل كل البطاقات وكل المسارات الأخرى.
 * إن لم ينجح التوزيع نصغّر البطاقات حتى حد الوضوح، ثم ننتقل من ورقة A2 إلى A1، ولا نحذف أحداً.
 */
import type { Branch, select } from './model';

export type Selection = ReturnType<typeof select>;
export type Point = { x: number; y: number };
export type Medal = Point & {
  person: Branch;
  /** معرّف الغصن الأول الذي ينتمي إليه الاسم، وفارغ لأسماء الجذع */
  owner: string;
  w: number;
  h: number;
  lines: string[];
  size: number;
};
export type Limb = { from: string; to: string; owner: string; pts: Point[]; a: number; b: number };
export type Layout = { medals: Medal[]; limbs: Limb[]; fork: Point; paper: 'a2' | 'a1' };
/** عرض السطر بوحدات الورقة عند حجم خط معيّن */
export type Measure = (text: string, size: number) => number;

export const W = 1600;
export const H = 2263;
export const CX = W / 2;
const TOP = 372;
const BOTTOM = 1830;
const SIDE = 66;
const BASE = 1838;
/** موضع الرمز على الورقة [يسار، أعلى، ضلع]: بجانب الجذور وفوق الزاوية الذهبية */
export const QR_BOX = [206, 1906, 172] as const;
/** أصغر خط مقبول بوحدات الورقة: نحو ٨ مم مطبوعة في الحالتين */
export const MIN_FONT = { a2: 30, a1: 22 } as const;

export const TOO_TIGHT = 'لا يتسع هذا التوزيع لكل الأسماء بخط واضح. قلّل أجيال أحد الأغصان أو اختر فرعاً أصغر.';

type Node = Point & {
  b: Branch;
  parent: Node | null;
  owner: string;
  depth: number;
  below: number;
  weight: number;
  w: number;
  h: number;
  lines: string[];
  size: number;
  r: number;
  dx: number;
  dy: number;
};

/** يختار سطراً إلى ثلاثة، ويوسّع البطاقة قليلاً للأسماء المركبة قبل تصغير الخط. لا يقص اسماً أبداً. */
export function fitName(name: string, rx: number, measure: Measure, min: number) {
  const text = name.trim().replace(/\s+/g, ' ');
  const words = text.split(' ');
  const options: { lines: string[]; w: number; size: number }[] = [];
  const add = (lines: string[]) => {
    const n = lines.length - 1;
    const wide = Math.max(...lines.map((l) => measure(l, 100)));
    for (const grow of [1, 1.12, 1.25, 1.4]) {
      const w = rx * grow;
      options.push({ lines, w, size: Math.min(rx * [0.6, 0.42, 0.33][n], (w * [1.52, 1.26, 1.14][n] * 100) / wide) });
    }
  };
  const join = (a: number, b?: number) => words.slice(a, b).join(' ');
  add([text]);
  for (let i = 1; i < words.length; i++) {
    add([join(0, i), join(i)]);
    for (let j = i + 1; j < words.length; j++) add([join(0, i), join(i, j), join(j)]);
  }
  options.sort((a, b) => b.size - b.w * 0.06 - (a.size - a.w * 0.06));
  return options.find((o) => o.size >= min) ?? null;
}

function cross(a: Point, b: Point, c: Point, d: Point) {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function near(p: Point, q: Point, n: Point) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const t = Math.max(0, Math.min(1, ((n.x - p.x) * dx + (n.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
  return { t, x: p.x + t * dx, y: p.y + t * dy };
}

function trunkPlan(s: Selection, measure: Measure, min: number) {
  const n = s.trunk.length;
  const highest = n <= 7 ? 1130 : Math.max(760, 1130 - (n - 7) * 62);
  const gap = n === 1 ? 0 : Math.min(172, (BASE - highest) / (n - 1));
  const medals: Medal[] = [];
  for (let i = 0; i < n; i++) {
    const h = Math.min(i === 0 ? 76 : 70, n === 1 ? 76 : gap * 0.45);
    const w = h * 1.52;
    const fit = fitName(s.trunk[i].name, w, measure, min);
    if (!fit) return null;
    medals.push({ x: CX, y: BASE - i * gap, person: s.trunk[i], owner: '', w: fit.w, h, lines: fit.lines, size: Math.min(fit.size, h * 0.9) });
    if (medals[i].size < min) return null;
  }
  const tip = medals[n - 1];
  const fork = { x: CX, y: n === 1 ? 1385 : tip.y - tip.h - 104 };
  return { medals, fork };
}

function curve(p: Point, c1: Point, c2: Point, q: Point, steps = 26) {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * q.x,
      y: u * u * u * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * q.y,
    });
  }
  return pts;
}

/** نصف سُمك الغصن عند نسبة من طوله */
export const limbHalf = (l: Limb, t: number) => l.b + (l.a - l.b) * Math.pow(1 - t, 1.35);

function attempt(s: Selection, measure: Measure, min: number, rx: number, spread: number, reach: number, air: number): Omit<Layout, 'paper'> | null {
  const base = trunkPlan(s, measure, min);
  if (!base) return null;
  const { fork } = base;
  const nodes: Node[] = [];
  function build(b: Branch, parent: Node | null, owner: string, depth: number): Node | null {
    const fit = fitName(b.name, rx, measure, min);
    if (!fit) return null;
    const n: Node = {
      b, parent, owner: owner || b.id, depth, below: 0, weight: 0, w: fit.w, h: rx * 0.79, lines: fit.lines, size: fit.size,
      r: 8, x: 0, y: 0, dx: 0, dy: 0,
    };
    nodes.push(n);
    let weight = 0;
    for (const c of b.children) {
      const k = build(c, n, n.owner, depth + 1);
      if (!k) return null;
      n.below = Math.max(n.below, k.below + 1);
      weight += k.weight;
    }
    n.weight = Math.max(1, weight + (b.children.length ? 0.12 : 0));
    return n;
  }
  // سُمك الغصن بقدر نصيبه من ذرية أصله، فتلتحم الأغصان بالجذع بحجم متناسق
  const thick = (list: Node[], whole: number) => {
    const sum = list.reduce((n, t) => n + t.b.total, 0);
    for (const n of list) {
      n.r = Math.max(6.5, Math.min(whole > 70 ? 54 : whole * 0.84, whole * Math.pow(n.b.total / sum, 0.56)));
      thick(kids.get(n) ?? [], n.r);
    }
  };
  const tops: Node[] = [];
  for (const b of s.branches) {
    const n = build(b, null, '', 1);
    if (!n) return null;
    tops.push(n);
  }
  const lay = (): Omit<Layout, 'paper'> => ({ medals: base.medals, limbs: [], fork });
  if (!nodes.length) return lay();

  // ── ١) شعاعي: الزاوية بقدر الذرية، والأول من اليمين
  const all = tops.reduce((n, t) => n + t.weight, 0);
  const span = Math.min(4.95, Math.max(tops.length > 1 ? 1.35 : 0.2, all * spread));
  const deepest = Math.max(...nodes.map((n) => n.depth + n.below));
  const limitAt = (a: number) => {
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const X = CX - SIDE - rx;
    const Y = dy < 0 ? fork.y - TOP - rx * 0.79 : BOTTOM - fork.y;
    return 1 / Math.pow(Math.pow(Math.abs(dx) / X, 2.6) + Math.pow(Math.abs(dy) / Math.max(120, Y), 2.6), 1 / 2.6);
  };
  const kids = new Map<Node | null, Node[]>([[null, tops]]);
  for (const n of nodes) if (n.parent) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  thick(tops, 82);
  const place = (list: Node[], from: number, width: number) => {
    const sum = list.reduce((n, t) => n + t.weight, 0);
    let a = from;
    list.forEach((n, i) => {
      const part = (width * n.weight) / sum;
      const mid = a - part / 2 + (n.parent && list.length === 1 ? (n.depth % 2 ? 0.05 : -0.05) : 0);
      const f = 0.5 * (n.depth / (n.depth + n.below)) + 0.5 * (n.depth / deepest);
      const R = limitAt(mid) * (0.2 + 0.8 * f) * reach * (n.below || list.length < 4 ? 1 : i % 2 ? 0.86 : 1);
      n.x = CX + Math.sin(mid) * R;
      n.y = fork.y - Math.cos(mid) * R;
      place(kids.get(n) ?? [], a, part);
      a -= part;
    });
  };
  place(tops, span / 2, span);

  // ── ٢) إرخاء بالقوى دون أي تقاطع
  const start = (n: Node): Point => n.parent ?? fork;
  const ideal = Math.max(rx * 2.15, Math.min(400, air * 0.92 * Math.sqrt(1_900_000 / nodes.length)));
  const gapX = 16;
  const steps = 230;
  const clash = (n: Node) => {
    const mine = [n, ...(kids.get(n) ?? [])];
    for (const e of mine)
      for (const o of nodes) {
        if (o === e || o.parent === e || e.parent === o || start(o) === start(e)) continue;
        if (cross(start(e), e, start(o), o)) return true;
      }
    return false;
  };
  const guard = (n: Node) => {
    n.x = Math.max(SIDE + n.w, Math.min(W - SIDE - n.w, n.x));
    n.y = Math.max(TOP + n.h, Math.min(BOTTOM - n.h, n.y));
    // تاج مستدير لا مربع: قبة في الأعلى واستدارة أخف في الأسفل
    const up = n.y < fork.y;
    const p = up ? 2.25 : 4;
    const X = CX - SIDE - n.w;
    const Y = up ? fork.y - TOP - n.h : BOTTOM - n.h - fork.y;
    const e = Math.pow(Math.pow(Math.abs(n.x - CX) / X, p) + Math.pow(Math.abs(n.y - fork.y) / Math.max(60, Y), p), 1 / p);
    if (e > 1) { n.x = CX + (n.x - CX) / e; n.y = fork.y + (n.y - fork.y) / e; }
    // زوايا الورقة الذهبية، والجذع والجذور
    const side = Math.sign(n.x - CX) || 1;
    if (n.y > fork.y - 70) {
      const keep = 150 + n.w + Math.max(0, (n.y - 1650) * 0.75);
      if (Math.abs(n.x - CX) < keep) n.x = CX + side * Math.min(keep, CX - SIDE - n.w);
    }
  };
  for (const n of nodes) guard(n);
  for (let k = 0; k < steps; k++) {
    const heat = 1 - k / steps;
    for (const n of nodes) n.dx = n.dy = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const o = nodes[j];
        const dx = o.x - n.x || 0.01;
        const dy = o.y - n.y;
        const u = Math.hypot(dx / (n.w + o.w + gapX), dy / (n.h + o.h + gapX));
        if (u < 1.55) {
          const f = (u < 1.06 ? 0.5 : 0.09) * (1.55 - u) * rx;
          const d = Math.hypot(dx, dy) || 1;
          n.dx -= (f * dx) / d; n.dy -= (f * dy) / d;
          o.dx += (f * dx) / d; o.dy += (f * dy) / d;
        }
      }
      // طول الغصن
      const p = start(n);
      const ex = n.x - p.x;
      const ey = n.y - p.y;
      const d = Math.hypot(ex, ey) || 1;
      const want = n.parent ? ideal : ideal * 1.05 + rx;
      const pull = ((want - d) / d) * (d > want ? 0.045 : 0.1);
      n.dx += ex * pull; n.dy += ey * pull;
      if (n.parent) { n.parent.dx -= ex * pull * 0.6; n.parent.dy -= ey * pull * 0.6; }
      // ميل خفيف للخارج يملأ التاج
      const rX = n.x - CX;
      const rY = n.y - fork.y;
      const rd = Math.hypot(rX, rY) || 1;
      n.dx += (rX / rd) * 1.9 * air; n.dy += ((rY / rd) * 1.9 - 0.8) * air;
      // الأغصان الفرعية تلتف حول الجذع وموضع التفرّع ولا تمر أمامهما
      if (n.parent) {
        const q = near(n.parent, n, { x: CX, y: fork.y });
        const deep = 128 + n.r - Math.abs(q.x - CX);
        if (deep > 0 && q.y > fork.y - 95 - n.r) {
          const f = Math.min(14, (q.y - (fork.y - 95 - n.r)) * 0.16);
          n.dy -= f; n.parent.dy -= f * 0.7;
        }
      }
      // لا غصن تحت بطاقة شخص آخر
      for (const e of nodes) {
        if (e === n || e.parent === n) continue;
        const q = near(start(e), e, n);
        if (q.t > 0.98) continue;
        const dx = n.x - q.x || 0.01;
        const dy = n.y - q.y;
        const room = 14 + e.r;
        const u = Math.hypot(dx / (n.w + room), dy / (n.h + room));
        if (u < 1.12) {
          const f = (1.12 - u) * rx * 0.55;
          const l = Math.hypot(dx, dy) || 1;
          n.dx += (f * dx) / l; n.dy += (f * dy) / l;
          e.dx -= (0.5 * f * dx) / l; e.dy -= (0.5 * f * dy) / l;
        }
      }
    }
    const cap = 5 + 26 * heat;
    for (const n of nodes) {
      const l = Math.hypot(n.dx, n.dy);
      const m = l > cap ? cap / l : 1;
      const x = n.x;
      const y = n.y;
      n.x += n.dx * m; n.y += n.dy * m;
      guard(n);
      if (clash(n)) { n.x = x; n.y = y; }
    }
  }

  // ── ٣) المسارات المنحنية
  const limbs: Limb[] = [];
  const angle = (n: Node) => Math.atan2(n.x - CX, fork.y - n.y);
  const make = (n: Node, bend: number): Limb => {
    const p = start(n);
    const L = Math.hypot(n.x - p.x, n.y - p.y);
    const a = Math.min(n.r * 1.12, n.parent ? n.parent.r * 0.86 : 58);
    const b = Math.max(5.5, n.r * 0.82);
    const ux = (n.x - p.x) / L;
    const uy = (n.y - p.y) / L;
    if (!n.parent) {
      // يخرج من داخل الجذع صاعداً ثم ينساب، والأغصان الجانبية تنفصل من موضع أخفض
      const t = angle(n);
      const from = { x: CX + Math.sin(Math.max(-1.5, Math.min(1.5, t))) * Math.max(0, 78 - a), y: fork.y + 104 };
      const l = Math.hypot(n.x - from.x, n.y - from.y);
      // انفصال متدرج: لا تتجاوز زاوية الخروج نحو ٥٠ درجة عن الجذع، ثم يدور الغصن بانحناء أوسع من سُمكه
      const out = Math.max(-0.92, Math.min(0.92, t * (0.72 - 0.12 * bend)));
      const go = Math.max(l * (0.3 + 0.12 * bend), Math.min(150, l * 0.55));
      const c1 = { x: from.x + Math.sin(out) * go, y: from.y - Math.cos(out) * go };
      const hang = Math.max(0, Math.abs(t) - 1.25);
      const c2 = { x: n.x - ux * l * (0.3 - Math.min(0.2, hang * 0.25)), y: n.y - uy * l * 0.26 - l * Math.min(0.42, hang * 0.6) * bend };
      return { from: s.tip.id, to: n.b.id, owner: n.owner, a, b, pts: curve(from, c1, c2, n) };
    }
    const g = start(n.parent);
    const gl = Math.hypot(n.parent.x - g.x, n.parent.y - g.y) || 1;
    const tx = ((n.parent.x - g.x) / gl) * 0.55 * bend + ux * (1 - 0.55 * bend);
    const ty = ((n.parent.y - g.y) / gl) * 0.55 * bend + uy * (1 - 0.55 * bend);
    const tl = Math.hypot(tx, ty) || 1;
    const c1 = { x: p.x + (tx / tl) * L * 0.4, y: p.y + (ty / tl) * L * 0.4 };
    const c2 = { x: n.x - ux * L * 0.34, y: n.y - uy * L * 0.34 + L * 0.1 * bend };
    return { from: n.parent.b.id, to: n.b.id, owner: n.owner, a, b, pts: curve(p, c1, c2, n) };
  };
  const medals: Medal[] = [
    ...base.medals,
    ...nodes.map((n) => ({ x: n.x, y: n.y, person: n.b, owner: n.owner, w: n.w, h: n.h, lines: n.lines, size: n.size })),
  ];
  for (const n of nodes) {
    let done: Limb | null = null;
    for (const bend of [1, 0.7, 0.4, 0.15]) {
      const l = make(n, bend);
      if (!limbProblem(l, limbs, medals, fork)) { done = l; break; }
    }
    if (!done) return null;
    limbs.push(done);
  }
  const out = { medals, limbs, fork };
  return checkLayout(out, s) ? null : out;
}

/** مسار واحد مقابل كل البطاقات والمسارات المرسومة قبله. يعيد سبب الرفض أو فراغاً. */
function limbProblem(l: Limb, others: Limb[], medals: Medal[], fork: Point): string {
  const last = l.pts.length - 1;
  // لا يمر غصن فرعي أمام الجذع أو موضع التفرّع فيبدو نابعاً منه
  const trunkTip = medals.filter((m) => !m.owner).at(-1)?.person.id;
  if (l.from !== trunkTip && l.pts.some((p) => Math.abs(p.x - CX) < 105 && p.y > fork.y - 70)) return 'الجذع';
  for (const m of medals) {
    if (m.person.id === l.from || m.person.id === l.to) continue;
    for (let i = 0; i <= last; i++) {
      const r = limbHalf(l, i / last) + 5;
      const p = l.pts[i];
      if (((p.x - m.x) / (m.w + r)) ** 2 + ((p.y - m.y) / (m.h + r)) ** 2 < 1) return 'بطاقة';
    }
  }
  const parent = medals.find((m) => m.person.id === l.from)!;
  const hidden = (p: Point) =>
    others.length >= 0 && l.from === parent.person.id && !parent.owner
      ? Math.hypot(p.x - fork.x, p.y - fork.y) < 185
      : ((p.x - parent.x) / (parent.w + 14)) ** 2 + ((p.y - parent.y) / (parent.h + 14)) ** 2 < 1;
  for (const o of others) {
    const siblings = o.from === l.from;
    const linked = siblings || o.to === l.from || o.from === l.to;
    for (let i = 1; i <= last; i++)
      for (let j = 1; j < o.pts.length; j++) {
        if (!cross(l.pts[i - 1], l.pts[i], o.pts[j - 1], o.pts[j])) continue;
        if (linked && hidden(l.pts[i])) continue;
        return 'تقاطع';
      }
  }
  return '';
}

/**
 * الفحص الأخير المستقل قبل الرسم: تطابق المعرّفات وأزواج النسب مع الاختيار، وعدم تراكب البطاقات،
 * وسلامة كل مسار منحنٍ. يعيد سبب الرفض أو فراغاً.
 */
export function checkLayout(l: Omit<Layout, 'paper'>, s: Selection): string {
  const pairs = new Set<string>();
  const ids = new Set(s.trunk.map((b) => b.id));
  const walk = (b: Branch, from: string) => {
    ids.add(b.id);
    pairs.add(from + '>' + b.id);
    b.children.forEach((c) => walk(c, b.id));
  };
  s.branches.forEach((b) => walk(b, s.tip.id));
  if (l.medals.length !== s.total || ids.size !== s.total) return 'عدد الأسماء';
  if (l.medals.some((m) => !ids.has(m.person.id)) || new Set(l.medals.map((m) => m.person.id)).size !== s.total) return 'أسماء';
  if (l.limbs.length !== pairs.size || l.limbs.some((e) => !pairs.has(e.from + '>' + e.to))) return 'روابط';
  const at = new Map(l.medals.map((m) => [m.person.id, m]));
  for (const e of l.limbs) {
    const end = e.pts[e.pts.length - 1];
    const m = at.get(e.to)!;
    if (Math.hypot(end.x - m.x, end.y - m.y) > 1) return 'نهاية غصن';
  }
  for (let i = 0; i < l.medals.length; i++) {
    const a = l.medals[i];
    if (a.x - a.w < 56 || a.x + a.w > W - 56 || a.y - a.h < 350 || a.y + a.h > 1925) return 'خارج الورقة';
    for (let j = i + 1; j < l.medals.length; j++) {
      const b = l.medals[j];
      if (Math.hypot((a.x - b.x) / (a.w + b.w + 4), (a.y - b.y) / (a.h + b.h + 4)) < 1) return 'تراكب';
    }
  }
  for (let i = 0; i < l.limbs.length; i++) {
    const p = limbProblem(l.limbs[i], l.limbs.slice(0, i), l.medals, l.fork);
    if (p) return p;
  }
  return '';
}

/** زاوية كل ورقة، ومدى الامتداد، ومقدار التباعد: توزيعات مختلفة لنفس الأسماء */
const TRIES = [[0.29, 0.92, 1], [0.24, 1, 0.8], [0.36, 0.85, 0.9], [0.2, 0.8, 0.6], [0.3, 0.7, 0.45]] as const;

/** يجرّب المقاسات من الأكبر إلى الأصغر، ثم ورقة A1. pause تسمح للصفحة بالاستجابة بين المحاولات. */
export async function arrange(s: Selection, measure: Measure, pause: () => Promise<void> = async () => {}): Promise<Layout> {
  const n = Math.max(1, s.total - s.trunk.length);
  const biggest = Math.min(120, 0.4 * Math.sqrt(1_900_000 / n));
  for (const paper of ['a2', 'a1'] as const) {
    const min = MIN_FONT[paper];
    const from = paper === 'a2' ? biggest : Math.min(biggest, 64);
    for (let rx = from; rx * 0.6 >= min; rx *= 0.93) {
      for (const [spread, reach, air] of TRIES) {
        const l = attempt(s, measure, min, rx, spread, reach, air);
        if (l) return { ...l, paper };
        await pause();
      }
    }
  }
  throw Error(TOO_TIGHT);
}
