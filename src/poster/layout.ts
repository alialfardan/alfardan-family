/**
 * توزيع الأسماء على ورقة اللوحة: حساب هندسي خالص بلا رسم ولا بيانات خارجية، فيُختبر وحده.
 *
 * ١) توزيع شعاعي أولي يعطي كل فرع زاوية بقدر ذريته (لا تتقاطع فيه الخطوط).
 * ٢) إرخاء بالقوى يملأ الفراغات ويباعد البطاقات، ويرفض أي حركة تُحدث تقاطعاً.
 *    ومعه قواعد نمو الشجر: الغصن يكمل اتجاه أصله ولا يرتد إلى الخلف، ويرقّ كلما ابتعد.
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
/** طرف الغصن معرّف شخص، أو عُقدة على غصن أب كثير الأبناء يتوزع أبناؤه على جانبيها (انظر jointOf) */
export type Limb = { from: string; to: string; owner: string; pts: Point[]; a: number; b: number; /** سرعة ترقّق قاعدة الغصن الملتحمة بالجذع */ taper?: number };
/** موضع التفرّع، و root ارتفاع التحام الأغصان بالجذع تحته (خلف آخر ميدالية) */
export type Fork = Point & { root: number };
export type Layout = { medals: Medal[]; limbs: Limb[]; fork: Fork; paper: 'a2' | 'a1' };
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

const jointId = (n: number, father: string) => `~${n}~${father}`;
/** معرّف الأب الذي تنتمي إليه العُقدة، أو المعرّف نفسه إن كان شخصاً */
export const jointOf = (id: string) => (/^~\d+~/.test(id) ? id.replace(/^~\d+~/, '') : id);

type Node = Point & {
  /** فارغ للعُقد */
  b: Branch | null;
  id: string;
  total: number;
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
  if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) || Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) return false;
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
  const gap = n === 1 ? 0 : Math.min(156, (BASE - highest) / (n - 1));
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
  const y = n === 1 ? 1385 : tip.y - tip.h - 104;
  const fork: Fork = { x: CX, y, root: n === 1 ? y + 170 : tip.y - tip.h * 0.12 };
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

/** نصف عرض الجذع في أعلاه */
const TRUNK_HALF = 84;

const unit = (x: number, y: number): Point => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const turn = (u: Point, v: Point) => Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
const spin = (u: Point, a: number): Point => ({ x: u.x * Math.cos(a) - u.y * Math.sin(a), y: u.x * Math.sin(a) + u.y * Math.cos(a) });

/** نصف سُمك الغصن عند نسبة من طوله */
export const limbHalf = (l: Limb, t: number) => l.b + (l.a - l.b) * Math.pow(1 - t, l.taper ?? 1.35);

function attempt(s: Selection, measure: Measure, min: number, rx: number, spread: number, reach: number, air: number, strict: boolean): Omit<Layout, 'paper'> | null {
  const base = trunkPlan(s, measure, min);
  if (!base) return null;
  const { fork } = base;
  const nodes: Node[] = [];
  const kids = new Map<Node | null, Node[]>();
  let joints = 0;
  let fits = true;
  const blank = { below: 0, weight: 0, r: 8, x: 0, y: 0, dx: 0, dy: 0 };
  const person = (b: Branch, parent: Node | null, owner: string, depth: number): Node => {
    const fit = fitName(b.name, rx, measure, min);
    if (!fit) fits = false;
    const n: Node = { ...blank, b, id: b.id, total: b.total, parent, owner: owner || b.id, depth, w: fit?.w ?? rx, h: rx * 0.79, lines: fit?.lines ?? [], size: fit?.size ?? 0 };
    nodes.push(n);
    return grow(n, b.children, b.id);
  };
  const grow = (n: Node, list: Branch[], father: string) => {
    const own = hang(list, n, father, n.owner, n.depth + 1);
    kids.set(n, own);
    n.below = own.reduce((m, k) => Math.max(m, k.below + 1), 0);
    n.weight = Math.max(1, own.reduce((m, k) => m + k.weight, 0) + (own.length && n.b ? 0.12 : 0));
    return n;
  };
  // الأب كثير الأبناء يمتد غصنه ويتوزع أبناؤه على جانبيه كما في الشجر، فلا يخرجون كلهم من نقطة واحدة
  const hang = (list: Branch[], host: Node | null, father: string, owner: string, depth: number): Node[] => {
    const [cap, side] = host ? [5, host.b ? 2 : 1] : [strict ? 20 : 9, 3];
    if (list.length <= cap) return list.map((b) => person(b, host, owner, depth));
    const first = list.slice(0, side).map((b) => person(b, host, owner, depth));
    const inner = list.slice(side, -side);
    const j: Node = { ...blank, b: null, id: jointId(joints++, father), total: inner.reduce((n, b) => n + b.total, 0), parent: host, owner, depth, w: 16, h: 16, lines: [], size: 0 };
    nodes.push(j);
    grow(j, inner, father);
    return [...first, j, ...list.slice(-side).map((b) => person(b, host, owner, depth))];
  };
  // سُمك الغصن بقدر نصيبه من ذرية أصله، فتلتحم الأغصان بالجذع بحجم متناسق
  const thick = (list: Node[], whole: number) => {
    const sum = list.reduce((n, t) => n + t.total, 0);
    for (const n of list) {
      n.r = Math.max(6.5, Math.min(whole > 70 ? 56 : whole * 0.86, whole * Math.pow(n.total / sum, 0.5)));
      thick(kids.get(n) ?? [], n.r);
    }
  };
  const tops = hang(s.branches, null, s.tip.id, '', 1);
  if (!fits) return null;
  const lay = (): Omit<Layout, 'paper'> => ({ medals: base.medals, limbs: [], fork });
  if (!nodes.length) return lay();

  // ── ١) شعاعي: الزاوية بقدر الذرية، والأول من اليمين
  const all = tops.reduce((n, t) => n + t.weight, 0);
  const span = Math.min(strict ? 4.3 : 4.8, Math.max(tops.length > 1 ? 1.35 : 0.2, all * spread));
  const deepest = Math.max(...nodes.map((n) => n.depth + n.below));
  const limitAt = (a: number) => {
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const X = CX - SIDE - rx;
    const Y = dy < 0 ? fork.y - TOP - rx * 0.79 : BOTTOM - fork.y;
    return 1 / Math.pow(Math.pow(Math.abs(dx) / X, 2.6) + Math.pow(Math.abs(dy) / Math.max(120, Y), 2.6), 1 / 2.6);
  };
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
  const up: Point = { x: 0, y: -1 };
  const heading = (n: Node): Point => {
    const p = start(n);
    return unit(n.x - p.x, n.y - p.y);
  };
  /** زاوية انعطاف الغصن عن اتجاه أصله */
  const veer = (n: Node) => turn(n.parent ? heading(n.parent) : up, heading(n));
  const ideal = Math.max(rx * 2.15, Math.min(400, air * 0.92 * Math.sqrt(1_900_000 / nodes.length)));
  const gapX = 16;
  const steps = 230;
  const under = new Map(nodes.map((n) => [n, [n, ...(kids.get(n) ?? [])]]));
  const clash = (n: Node) => {
    for (const e of under.get(n)!) {
      const p = start(e);
      const [l, r, t, b] = [Math.min(p.x, e.x), Math.max(p.x, e.x), Math.min(p.y, e.y), Math.max(p.y, e.y)];
      for (const o of nodes) {
        const q = o.parent ?? fork;
        if ((o.x < l && q.x < l) || (o.x > r && q.x > r) || (o.y < t && q.y < t) || (o.y > b && q.y > b)) continue;
        if (o === e || q === p || o.parent === e || e.parent === o) continue;
        if (cross(p, e, q, o)) return true;
      }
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
  const move = (n: Node, cap: number) => {
    const l = Math.hypot(n.dx, n.dy);
    if (l < 0.01) return;
    const m = l > cap ? cap / l : 1;
    const { x, y } = n;
    const was = clash(n);
    // إن أحدثت الحركة تقاطعاً نجرّب نصفها ثم كل محور وحده، فلا يعلق أحد في زاوية
    for (const [fx, fy] of [[1, 1], [0.4, 0.4], [1, 0], [0, 1]]) {
      n.x = x + n.dx * m * fx; n.y = y + n.dy * m * fy;
      guard(n);
      if (was || !clash(n)) return;
      n.x = x; n.y = y;
    }
  };
  for (let k = 0; k < steps; k++) {
    const heat = 1 - k / steps;
    for (const n of nodes) n.dx = n.dy = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const o = nodes[j];
        const dx = o.x - n.x || 0.01;
        const dy = o.y - n.y;
        if (Math.abs(dx) > 1.55 * (n.w + o.w + gapX) || Math.abs(dy) > 1.55 * (n.h + o.h + gapX)) continue;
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
      const want = (n.parent ? ideal : ideal * 1.05 + rx) * (n.b ? 1 : 0.8);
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
      // نمو طبيعي: الغصن يكمل اتجاه أصله، فإن مال كثيراً دار إليه ودار أصله نحوه
      const v = veer(n);
      const over = Math.abs(v) - (n.parent ? (n.below ? 0.7 : 1.05) : n.below ? 1.15 : 1.45);
      if (over > 0) {
        const f = Math.min(1, over) * Math.min(d, 260) * (strict ? 0.17 : 0.07) * Math.sign(v);
        const h = heading(n);
        n.dx += h.y * f; n.dy -= h.x * f;
        if (n.parent) { n.parent.dx -= h.y * f * 0.55; n.parent.dy += h.x * f * 0.55; }
      }
      // لا غصن تحت بطاقة شخص آخر
      for (const e of nodes) {
        if (e === n || e.parent === n) continue;
        const s0 = start(e);
        const rim = (n.w + e.r + 14) * 1.13;
        if (Math.min(s0.x, e.x) - rim > n.x || Math.max(s0.x, e.x) + rim < n.x || Math.min(s0.y, e.y) - rim > n.y || Math.max(s0.y, e.y) + rim < n.y) continue;
        const q = near(s0, e, n);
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
    for (const n of nodes) move(n, cap);
  }

  // ── ٣) المسارات المنحنية
  const swing = (n: Node) => Math.atan2(n.x - CX, fork.y - n.y);
  const wild = () => strict && nodes.some((n) => Math.abs(veer(n)) > (n.below ? 1.35 : 1.8));
  if (nodes.some(clash)) return null;
  // ازدحام لا يصلحه الإرخاء الموضعي: لا نضيّع الوقت فيه
  let packed = 0;
  nodes.forEach((n, i) => { for (let j = 0; j < i; j++) if (Math.hypot((n.x - nodes[j].x) / (n.w + nodes[j].w), (n.y - nodes[j].y) / (n.h + nodes[j].h)) < 0.93) packed++; });
  if (packed > 2 + nodes.length * 0.12) return null;
  // اتجاه وصول الغصن إلى صاحبه: بين مساره واتجاه أبنائه، فيبدو الامتداد غصناً واحداً
  const arrive = (n: Node): Point => {
    const h = heading(n);
    const own = kids.get(n) ?? [];
    if (!own.length) return h;
    const m = own.reduce((q, c) => { const u = heading(c); return { x: q.x + u.x * c.r, y: q.y + u.y * c.r }; }, { x: 0, y: 0 });
    return spin(h, Math.max(-0.6, Math.min(0.6, turn(h, m) * 0.5)));
  };
  // الأغصان الأولى تتقاسم عرض الجذع كله من اليسار إلى اليمين، فالجذع نفسه هو الذي ينقسم
  const row = [...tops].sort((p, q) => swing(p) - swing(q));
  const whole = row.reduce((n, t) => n + t.r, 0);
  const bed = new Map<Node, { x: number; a: number }>();
  const wide = s.trunk.length > 1 ? TRUNK_HALF : 72; // الجذع بلا أسماء فوق فردان أنحف عند الانقسام
  let edge = -wide;
  for (const t of row) {
    const half = (wide * t.r) / whole;
    bed.set(t, { x: CX + (edge + half) * (row.length > 1 ? 0.94 : 1), a: Math.max(t.r * 0.8, half * (row.length > 1 ? 1.16 : 1)) });
    edge += half * 2;
  }
  const make = (n: Node, bend: number): Limb => {
    const end = arrive(n);
    const b = Math.max(5.5, n.r * 0.82);
    if (!n.parent) {
      const root = bed.get(n)!;
      const from = { x: root.x, y: fork.root };
      const l = Math.hypot(n.x - from.x, n.y - from.y);
      const t = swing(n);
      // الجانبي ينفصل أخفض من الأوسط، وكلها تبدأ صاعدة مع الجذع
      const out = Math.max(-0.5, Math.min(0.5, t * 0.3));
      const go = Math.min(l * 0.5, Math.max(150, l * (0.46 - 0.1 * Math.abs(t)) * (0.7 + 0.3 * bend)));
      const back = l * (0.24 + 0.1 * bend);
      const c1 = { x: from.x + Math.sin(out) * go, y: from.y - Math.cos(out) * go };
      const c2 = { x: n.x - end.x * back, y: n.y - end.y * back };
      return { from: s.tip.id, to: n.id, owner: n.owner, a: root.a, b, taper: 1.9, pts: curve(from, c1, c2, n, 34) };
    }
    const p = n.parent;
    const L = Math.hypot(n.x - p.x, n.y - p.y);
    const flow = arrive(p);
    const h = heading(n);
    // يخرج مع اتجاه أصله ثم ينحني إلى جهته
    const lead = spin(h, -turn(flow, h) * 0.62 * bend);
    const c1 = { x: p.x + lead.x * L * 0.4, y: p.y + lead.y * L * 0.4 };
    const c2 = { x: n.x - end.x * L * 0.34, y: n.y - end.y * L * 0.34 };
    return { from: p.id, to: n.id, owner: n.owner, a: Math.min(n.r * 1.25, p.r * 0.84), b, pts: curve(p, c1, c2, n) };
  };
  // نرسم ونفحص، وما تصادم نزيحه هو وجاره قليلاً ثم نعيد، ولا نقبل إلا رسماً سليماً كله
  let least = Infinity;
  let stuck = 0;
  for (let round = 0; round < 26; round++) {
    const medals: Medal[] = [
      ...base.medals,
      ...nodes.filter((n) => n.b).map((n) => ({ x: n.x, y: n.y, person: n.b!, owner: n.owner, w: n.w, h: n.h, lines: n.lines, size: n.size })),
    ];
    const limbs: Limb[] = [];
    const spots = new Map<string, Point>(nodes.filter((n) => !n.b).map((n) => [n.id, { x: n.x, y: n.y }]));
    let bad = 0;
    for (const n of nodes) {
      let done: Limb | null = null;
      for (const bend of [1, 0.6, 0.25]) {
        const l = make(n, bend);
        if (!limbProblem(l, limbs, medals, fork, spots)) { done = l; break; }
      }
      if (!done) bad++;
      limbs.push(done ?? make(n, 0.4));
    }
    const out = { medals, limbs, fork };
    if (!bad && !checkLayout(out, s)) return wild() ? null : out;
    if (bad < least) { least = bad; stuck = 0; } else if (++stuck > 7 || (round > 6 && bad > (strict ? 8 : 12))) return null;
    for (const n of nodes) n.dx = n.dy = 0;
    limbs.forEach((l, i) => {
      const e = nodes[i];
      const last = l.pts.length - 1;
      for (const n of nodes) {
        if (n === e || n === e.parent) continue;
        let deep = 0;
        let hit: Point | null = null;
        l.pts.forEach((p, k) => {
          const r = limbHalf(l, k / last) + 11;
          const u = 1 - Math.hypot((p.x - n.x) / (n.w + r), (p.y - n.y) / (n.h + r));
          if (u > deep) { deep = u; hit = p; }
        });
        if (!hit) continue;
        const h = hit as Point;
        const v = unit(n.x - h.x || 0.1, n.y - h.y || 0.1);
        const f = 3 + deep * rx * 0.7;
        n.dx += v.x * f; n.dy += v.y * f;
        e.dx -= v.x * f * 0.6; e.dy -= v.y * f * 0.6;
        if (e.parent) { e.parent.dx -= v.x * f * 0.3; e.parent.dy -= v.y * f * 0.3; }
      }
    });
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const n = nodes[i];
        const o = nodes[j];
        const u = Math.hypot((o.x - n.x) / (n.w + o.w + 10), (o.y - n.y) / (n.h + o.h + 10));
        if (u >= 1) continue;
        const v = unit(o.x - n.x || 0.1, o.y - n.y || 0.1);
        const f = 2 + (1 - u) * rx;
        n.dx -= v.x * f; n.dy -= v.y * f;
        o.dx += v.x * f; o.dy += v.y * f;
      }
    for (const n of nodes) move(n, 24);
  }
  return null;
}

const boxes = new WeakMap<Limb, number[]>();
/** حدود المسار [يسار، يمين، أعلى، أسفل] */
function box(l: Limb) {
  let b = boxes.get(l);
  if (!b) {
    b = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of l.pts) b = [Math.min(b[0], p.x), Math.max(b[1], p.x), Math.min(b[2], p.y), Math.max(b[3], p.y)];
    boxes.set(l, b);
  }
  return b;
}

/** مسار واحد مقابل كل البطاقات والمسارات المرسومة قبله. يعيد سبب الرفض أو فراغاً. */
function limbProblem(l: Limb, others: Limb[], medals: Medal[], fork: Point, joints: Map<string, Point>): string {
  const last = l.pts.length - 1;
  // لا يمر غصن فرعي أمام الجذع أو موضع التفرّع فيبدو نابعاً منه
  const trunkTip = medals.filter((m) => !m.owner).at(-1)?.person.id;
  if (l.from !== trunkTip && l.pts.some((p) => Math.abs(p.x - CX) < 105 && p.y > fork.y - 70)) return 'الجذع';
  for (const m of medals) {
    if (m.person.id === l.from || m.person.id === l.to) continue;
    for (let i = 0; i <= last; i++) {
      const p = l.pts[i];
      if (Math.abs(p.x - m.x) > m.w + 100 || Math.abs(p.y - m.y) > m.h + 100) continue;
      const r = limbHalf(l, i / last) + 5;
      if (((p.x - m.x) / (m.w + r)) ** 2 + ((p.y - m.y) / (m.h + r)) ** 2 < 1) return 'بطاقة';
    }
  }
  const knot = joints.get(l.from);
  const parent = knot ? null : medals.find((m) => m.person.id === l.from)!;
  const hidden = (p: Point) =>
    !parent
      ? Math.hypot(p.x - knot!.x, p.y - knot!.y) < 46 + l.a
      : !parent.owner
      ? Math.hypot(p.x - fork.x, p.y - fork.y) < 200
      : ((p.x - parent.x) / (parent.w + 14)) ** 2 + ((p.y - parent.y) / (parent.h + 14)) ** 2 < 1;
  for (const o of others) {
    const siblings = o.from === l.from;
    const linked = siblings || o.to === l.from || o.from === l.to;
    const [p, q] = [box(l), box(o)];
    if (p[0] > q[1] || q[0] > p[1] || p[2] > q[3] || q[2] > p[3]) continue;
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
  // كل شخص له غصن واحد من أبيه، مباشرة أو عبر عُقد تحمل معرّف الأب نفسه
  const real = l.limbs.filter((e) => jointOf(e.to) === e.to);
  if (real.length !== pairs.size || real.some((e) => !pairs.has(jointOf(e.from) + '>' + e.to))) return 'روابط';
  const joints = new Map<string, Point>();
  for (const e of l.limbs) {
    if (jointOf(e.to) === e.to) continue;
    if (joints.has(e.to) || jointOf(e.from) !== jointOf(e.to)) return 'روابط';
    joints.set(e.to, e.pts[e.pts.length - 1]);
  }
  if (l.limbs.some((e) => jointOf(e.from) !== e.from && !joints.has(e.from))) return 'روابط';
  const at = new Map(l.medals.map((m) => [m.person.id, m]));
  for (const e of real) {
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
    const p = limbProblem(l.limbs[i], l.limbs.slice(0, i), l.medals, l.fork, joints);
    if (p) return p;
  }
  return '';
}

/** زاوية كل ورقة، ومدى الامتداد، ومقدار التباعد: توزيعات مختلفة لنفس الأسماء */
const TRIES = [[0.29, 0.92, 1], [0.24, 1, 0.8], [0.36, 0.85, 0.9], [0.2, 0.8, 0.6], [0.3, 0.7, 0.45]] as const;
const MORE = [...TRIES, [0.15, 1, 0.7], [0.12, 0.9, 0.5]] as const;

/** يجرّب المقاسات من الأكبر إلى الأصغر، ثم ورقة A1. pause تسمح للصفحة بالاستجابة بين المحاولات. */
export async function arrange(s: Selection, measure: Measure, pause: () => Promise<void> = async () => {}): Promise<Layout> {
  const n = Math.max(1, s.total - s.trunk.length);
  const biggest = Math.min(120, 0.4 * Math.sqrt(1_900_000 / n));
  for (const paper of ['a2', 'a1'] as const) {
    const min = MIN_FONT[paper];
    const from = paper === 'a2' ? biggest : Math.min(biggest, 64);
    // أولاً توزيع يحترم قواعد النمو كلها، ثم للأشكال النادرة توزيع أخف شرطاً
    for (const strict of [true, false]) for (let rx = from; rx * 0.6 >= min; rx *= 0.93) {
      for (const [spread, reach, air] of strict ? TRIES : MORE) {
        const l = attempt(s, measure, min, rx, spread, reach, air, strict);
        if (l) return { ...l, paper };
        await pause();
      }
    }
  }
  throw Error(TOO_TIGHT);
}
