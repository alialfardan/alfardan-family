/**
 * توزيع الأسماء على ورقة اللوحة: حساب هندسي خالص بلا رسم ولا بيانات خارجية، فيُختبر وحده.
 *
 * ١) محيط التاج ثابت، ويُملأ بمقاعد متباعدة بالتساوي عددها عدد الأسماء بالضبط: لا مقعد زائد ولا ناقص.
 * ٢) كل فرع يأخذ قطاعاً متصلاً من المقاعد بقدر ذريته، ثم ينقسم القطاع على الأبناء جيلاً بعد جيل.
 *    القطاعات لا تتداخل، فلا تتقاطع الأغصان. والإخوة الكثيرون يتوزعون على جانبي غصن واحد عبر عُقد بلا أسماء.
 * ٣) إرخاء يباعد البطاقات داخل المحيط، ثم منحنيات الأغصان، ثم فحص كل مسار مقابل كل البطاقات والمسارات.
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
  /** من لا أبناء له في اللوحة: ورقة بميل وموضع اتصال بالغصن */
  leaf?: { tilt: number; side: 1 | -1; stem: Point };
};
/** طرف الغصن معرّف شخص، أو عُقدة على غصن أب يتفرع منها أبناؤه (انظر jointOf) */
export type Limb = { from: string; to: string; owner: string; pts: Point[]; a: number; b: number };
export type Layout = { medals: Medal[]; limbs: Limb[]; fork: Point; paper: 'a2' | 'a1' };
/** عرض السطر بوحدات الورقة عند حجم خط معيّن */
export type Measure = (text: string, size: number) => number;

export const W = 1600;
export const H = 2263;
export const CX = W / 2;
const TOP = 392;
const BOTTOM = 1720;
const SIDE = 74;
/** ارتفاع أعرض موضع في التاج */
const WAIST = 1110;
/** العُقدة تحمل معرّف الأب نفسه، فيبقى النسب صريحاً في المسار */
const jointId = (i: number, father: string) => `~${i}~${father}`;
export const jointOf = (id: string) => (/^~\d+~/.test(id) ? id.replace(/^~\d+~/, '') : id);
const BASE = 1838;
/** موضع الرمز على الورقة [يسار، أعلى، ضلع]: بجانب الجذور وفوق الزاوية الذهبية */
export const QR_BOX = [206, 1906, 172] as const;
/** أصغر خط مقبول بوحدات الورقة: نحو ٨ مم مطبوعة في الحالتين */
export const MIN_FONT = { a2: 30, a1: 22 } as const;

export const TOO_TIGHT = 'لا يتسع هذا التوزيع لكل الأسماء بخط واضح. قلّل أجيال أحد الأغصان أو اختر فرعاً أصغر.';

type Node = Point & {
  /** فارغ للعُقدة */
  b: Branch | null;
  id: string;
  parent: Node | null;
  kids: Node[];
  owner: string;
  /** عدد الأسماء في هذا الغصن، وهو عدد مقاعده */
  seats: number;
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
  const gap = n === 1 ? 0 : Math.min(152, (BASE - highest) / (n - 1));
  const medals: Medal[] = [];
  for (let i = 0; i < n; i++) {
    const h = Math.min(i === 0 ? 72 : 66, n === 1 ? 76 : gap * 0.45);
    const w = h * 1.52;
    const fit = fitName(s.trunk[i].name, w, measure, min);
    if (!fit) return null;
    medals.push({ x: CX, y: BASE - i * gap, person: s.trunk[i], owner: '', w: fit.w, h, lines: fit.lines, size: Math.min(Math.max(min, fit.size * 0.92), h * 0.9) });
    if (medals[i].size < min) return null;
  }
  const tip = medals[n - 1];
  const fork = { x: CX, y: n === 1 ? 1385 : tip.y - tip.h - 104 };
  return { medals, fork };
}

/** منحنى أملس متصل يمر بكل النقاط، بميل معيّن عند طرفيه. */
function spline(at: Point[], first: Point, last: Point, ease: number) {
  const n = at.length - 1;
  const per = Math.max(7, Math.ceil(26 / n));
  const pts: Point[] = [at[0]];
  const span = (i: number) => Math.hypot(at[i + 1].x - at[i].x, at[i + 1].y - at[i].y) || 1;
  const lean = (i: number): Point => {
    if (i === 0) return first;
    if (i === n) return last;
    const x = at[i + 1].x - at[i - 1].x;
    const y = at[i + 1].y - at[i - 1].y;
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  };
  for (let i = 0; i < n; i++) {
    const [p, q, u, v] = [at[i], at[i + 1], lean(i), lean(i + 1)];
    const k = span(i) * ease;
    for (let j = 1; j <= per; j++) {
      const t = j / per;
      const r = 1 - t;
      const w = [r * r * r, 3 * r * r * t, 3 * r * t * t, t * t * t];
      pts.push({
        x: w[0] * p.x + w[1] * (p.x + u.x * k) + w[2] * (q.x - v.x * k) + w[3] * q.x,
        y: w[0] * p.y + w[1] * (p.y + u.y * k) + w[2] * (q.y - v.y * k) + w[3] * q.y,
      });
    }
  }
  return pts;
}

/** نصف سُمك الغصن عند نسبة من طوله */
export const limbHalf = (l: Limb, t: number) => l.b + (l.a - l.b) * Math.pow(1 - t, 1.35);

/** تاج بيضوي ثابت، ويصغر متناسباً حين تكون الأسماء قليلة. */
function crownShape(n: number, fork: Point) {
  const k = Math.min(1, 0.5 + 0.5 * Math.sqrt(n / 22));
  const cy = WAIST * k + (fork.y - 230) * (1 - k);
  const X = (CX - SIDE) * k;
  const up = Math.min(cy - TOP, (WAIST - TOP) * k);
  const down = (BOTTOM - WAIST) * k;
  /** أقل من ١ داخل التاج بعد ترك هامش البطاقة */
  const reach = (x: number, y: number, w = 0, h = 0) => {
    const above = y < cy;
    const p = above ? 2.15 : 2.5;
    return Math.pow(Math.pow(Math.abs(x - CX) / (X - w), p) + Math.pow(Math.abs(y - cy) / Math.max(40, (above ? up : down) - h), p), 1 / p);
  };
  return { cy, X, up, down, reach };
}

const swing = (from: Point, to: Point) => Math.atan2(to.x - from.x, from.y - to.y);

function attempt(s: Selection, measure: Measure, min: number, rx: number, air: number, twist = 0): Omit<Layout, 'paper'> | null {
  const base = trunkPlan(s, measure, min);
  if (!base) return null;
  const { fork } = base;
  const nodes: Node[] = [];
  const blank = { x: 0, y: 0, dx: 0, dy: 0, r: 8 };
  let joints = 0;
  let fits = true;
  /** يعلّق الأبناء على أبيهم. إن كثروا امتد غصنه وتفرّع منه الأول والأخير، ثم من يليهما، فيبقى ترتيب السجل دائرياً. */
  const hang = (list: Branch[], host: Node | null, father: string, owner: string): Node[] => {
    const cap = host ? 3 : 6;
    const outer = host ? 1 : 2;
    const out: Node[] = [];
    if (list.length <= cap) for (const b of list) out.push(person(b, host, owner));
    else {
      for (const b of list.slice(0, outer)) out.push(person(b, host, owner));
      const j: Node = { ...blank, b: null, id: jointId(joints++, father), parent: host, kids: [], owner, seats: 0, w: 15, h: 15, lines: [], size: 0 };
      nodes.push(j);
      j.kids = hang(list.slice(outer, -outer), j, father, owner);
      j.seats = j.kids.reduce((n, c) => n + c.seats, 0);
      out.push(j);
      for (const b of list.slice(-outer)) out.push(person(b, host, owner));
    }
    return out;
  };
  const person = (b: Branch, parent: Node | null, owner: string): Node => {
    const fit = fitName(b.name, rx, measure, min);
    if (!fit) fits = false;
    const n: Node = {
      ...blank, b, id: b.id, parent, kids: [], owner: owner || b.id, seats: 1,
      w: fit?.w ?? rx, h: rx * (b.children.length ? 0.79 : 0.86), lines: fit?.lines ?? [], size: fit?.size ?? 0,
    };
    nodes.push(n);
    n.kids = hang(b.children, n, b.id, n.owner);
    n.seats += n.kids.reduce((k, c) => k + c.seats, 0);
    return n;
  };
  const tops = hang(s.branches, null, s.tip.id, '');
  if (!fits) return null;
  if (!nodes.length) return { medals: base.medals, limbs: [], fork };
  // سُمك الغصن بقدر نصيبه من ذرية أصله، فتلتحم الأغصان بالجذع بحجم متناسق
  const thick = (list: Node[], whole: number) => {
    const sum = list.reduce((n, t) => n + t.seats, 0);
    for (const n of list) {
      n.r = Math.max(6, Math.min(whole > 70 ? 54 : whole * 0.97, whole * Math.pow(n.seats / sum, 0.5)));
      thick(n.kids, n.r);
    }
  };

  // ── ١) المقاعد: نقاط متباعدة بالتساوي داخل التاج، خارج ممر الجذع
  const count = tops.reduce((n, t) => n + t.seats, 0);
  const shape = crownShape(count, fork);
  const aisle = (y: number) => 118 + Math.max(0, (y - 1600) * 0.7);
  // غصن أو غصنان بأسماء قليلة: التاج كله فوق موضع التفرّع، فلا تلتف الأغصان حول الجذع
  const floor = tops.length < 3 && count <= 24 ? fork.y - 20 : BOTTOM;
  const free = (x: number, y: number) => y < floor && shape.reach(x, y, rx * 0.8, rx * 0.6) < 1 && !(y > fork.y - 150 && Math.abs(x - CX) < aisle(y) + rx);
  const cells: Point[] = [];
  const fine = Math.max(14, 26 * Math.min(1, shape.X / 700));
  for (let y = TOP; y < BOTTOM; y += fine) for (let x = CX + fine / 2; x < W - SIDE; x += fine)
    for (const q of [x, W - x]) if (free(q, y)) cells.push({ x: q, y });
  if (cells.length < count * 3) return null;
  let seats = Array.from({ length: count }, (_, i) => {
    const c = cells[Math.floor(((i + 0.5) * cells.length) / count)];
    return { x: c.x, y: c.y };
  });
  for (let k = 0; k < 40; k++) {
    const sum = seats.map(() => [0, 0, 0]);
    for (const c of cells) {
      let best = 0;
      let d = Infinity;
      for (let i = 0; i < count; i++) {
        const e = (seats[i].x - c.x) ** 2 + ((seats[i].y - c.y) * 1.22) ** 2;
        if (e < d) { d = e; best = i; }
      }
      sum[best][0] += c.x; sum[best][1] += c.y; sum[best][2]++;
    }
    seats = seats.map((p, i) => (sum[i][2] ? { x: sum[i][0] / sum[i][2], y: sum[i][1] / sum[i][2] } : p));
  }
  const pitch = Math.sqrt((cells.length * fine * fine) / count);

  // ── ٢) توزيع القطاعات: نرتب المقاعد حول الأصل بدءاً من جهة الجذع، ويأخذ كل ابن نصيبه المتصل
  const deal = (at: Point, back: number, list: Node[], own: Point[]) => {
    const turn = (p: Point) => (((back - swing(at, p)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const row = [...own].sort((p, q) => turn(p) - turn(q));
    let from = 0;
    for (const n of list) {
      const part = row.slice(from, (from += n.seats));
      if (n.b) {
        const far = (p: Point) => Math.hypot(p.x - at.x, (p.y - at.y) * 1.1);
        const mine = part.reduce((a, b) => (far(b) < far(a) ? b : a));
        n.x = mine.x; n.y = mine.y;
        deal(n, swing(n, at), n.kids, part.filter((p) => p !== mine));
      } else {
        const m = part.reduce((a, p) => ({ x: a.x + p.x / part.length, y: a.y + p.y / part.length }), { x: 0, y: 0 });
        const d = Math.hypot(m.x - at.x, m.y - at.y) || 1;
        const go = Math.min(pitch * 0.75, d * 0.5);
        n.x = at.x + ((m.x - at.x) / d) * go; n.y = at.y + ((m.y - at.y) / d) * go;
        deal(n, swing(n, at), n.kids, part);
      }
    }
  };
  deal(fork, Math.PI + twist, tops, seats);

  // الغصن الطويل يأخذ نقاط انحناء بلا أسماء، فيلتف حول البطاقات بدل المرور تحتها
  const bendy = (n: Node) => {
    const p = n.parent ?? fork;
    const parts = Math.min(5, Math.round(Math.hypot(n.x - p.x, n.y - p.y) / (pitch * 0.62)));
    let host = n.parent;
    let head: Node | null = null;
    for (let i = 1; i < parts; i++) {
      const j: Node = { ...n, b: null, id: jointId(joints++, n.b ? (n.parent ? jointOf(n.parent.id) : s.tip.id) : jointOf(n.id)), parent: host, kids: [], w: 13, h: 13, lines: [], size: 0,
        x: p.x + ((n.x - p.x) * i) / parts, y: p.y + ((n.y - p.y) * i) / parts };
      if (host && head) host.kids = [j];
      head ??= j;
      nodes.push(j);
      host = j;
    }
    if (head) {
      const list = n.parent ? n.parent.kids : tops;
      list[list.indexOf(n)] = head;
      host!.kids = [n];
      n.parent = host;
    }
  };
  for (const n of [...nodes]) bendy(n);
  thick(tops, 82);

  // ── ٣) إرخاء داخل المحيط دون أي تقاطع
  const start = (n: Node): Point => n.parent ?? fork;
  const steps = 210;
  const clash = (n: Node) => {
    for (const e of [n, ...n.kids])
      for (const o of nodes) {
        if (o === e || o.parent === e || e.parent === o || start(o) === start(e)) continue;
        if (cross(start(e), e, start(o), o)) return true;
      }
    return false;
  };
  const guard = (n: Node) => {
    const e = shape.reach(n.x, n.y, n.w, n.h);
    if (e > 1) { n.x = CX + (n.x - CX) / e; n.y = shape.cy + (n.y - shape.cy) / e; }
    const side = Math.sign(n.x - CX) || 1;
    if (n.y > fork.y - 60) {
      const keep = aisle(n.y) + n.w;
      if (Math.abs(n.x - CX) < keep) n.x = CX + side * keep;
    } else if (n.y > fork.y - 60 - n.h - 40 && Math.abs(n.x - CX) < 90) n.y = fork.y - 100 - n.h;
  };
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
  // المسافة المثلى بين مركزين حين تمتلئ المساحة بالتساوي، أفقياً ورأسياً
  const farX = pitch * 1.1 * air;
  const farY = pitch * 0.92 * air;
  const wideX = Math.max(farX * 1.12, rx * 3.1 + 14);
  const wideY = Math.max(farY * 1.12, rx * 1.9 + 14);
  for (let k = 0; k < steps; k++) {
    const heat = 1 - k / steps;
    for (const n of nodes) n.dx = n.dy = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const o = nodes[j];
        const dx = o.x - n.x || 0.01;
        const dy = o.y - n.y;
        if (Math.abs(dx) > wideX || Math.abs(dy) > wideY) continue;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const touch = Math.hypot(dx / (n.w + o.w + 14), dy / (n.h + o.h + 14));
        let f = touch < 1.05 ? (1.05 - touch) * rx * 0.62 : 0;
        if (n.b && o.b && k < steps * 0.8) {
          const u = Math.hypot(dx / farX, dy / farY);
          if (u < 1.12) f += (1.12 - u) * rx * 0.2;
        }
        if (!f) continue;
        n.dx -= (f * dx) / d; n.dy -= (f * dy) / d;
        o.dx += (f * dx) / d; o.dy += (f * dy) / d;
      }
      const p = start(n);
      const ex = n.x - p.x;
      const ey = n.y - p.y;
      const d = Math.hypot(ex, ey) || 1;
      // العُقدة تتوسط ما قبلها وما بعدها، فينساب الغصن
      if (!n.b) {
        const mx = n.kids.reduce((a, c) => a + c.x, 0) / n.kids.length;
        const my = n.kids.reduce((a, c) => a + c.y, 0) / n.kids.length;
        n.dx += ((p.x + mx) / 2 - n.x) * 0.09; n.dy += ((p.y + my) / 2 - n.y) * 0.09;
      } else if (d > pitch * 1.1) {
        const pull = ((pitch * 1.1 - d) / d) * 0.02;
        n.dx += ex * pull; n.dy += ey * pull;
      }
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
        const s0 = start(e);
        const rim = (n.w + e.r + 14) * 1.13;
        if (Math.min(s0.x, e.x) - rim > n.x || Math.max(s0.x, e.x) + rim < n.x || Math.min(s0.y, e.y) - rim > n.y || Math.max(s0.y, e.y) + rim < n.y) continue;
        const q = near(s0, e, n);
        if (q.t > 0.98 || (q.t < 0.02 && e.parent === n.parent)) continue;
        const dx = n.x - q.x || 0.01;
        const dy = n.y - q.y;
        const room = (n.b ? 14 : 6) + e.r;
        const u = Math.hypot(dx / (n.w + room), dy / (n.h + room));
        if (u < 1.12) {
          const f = (1.12 - u) * rx * (n.b ? 0.55 : 0.2);
          const l = Math.hypot(dx, dy) || 1;
          n.dx += (f * dx) / l; n.dy += (f * dy) / l;
          e.dx -= (0.5 * f * dx) / l; e.dy -= (0.5 * f * dy) / l;
          if (e.parent) { e.parent.dx -= (0.3 * f * dx) / l; e.parent.dy -= (0.3 * f * dy) / l; }
        }
      }
    }
    const cap = 4 + 24 * heat;
    for (const n of nodes) move(n, cap);
  }

  // ── ٤) الأوراق والمسارات المنحنية
  const unit = (x: number, y: number): Point => {
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  };
  // اتجاه الغصن عند كل عُقدة أو أب: بين القادم والامتداد الأكبر بعده
  const flow = (n: Node): Point => {
    const p = start(n);
    const a = unit(n.x - p.x, n.y - p.y);
    const main = n.kids.reduce<Node | null>((m, c) => (!m || c.seats > m.seats ? c : m), null);
    if (!main) return a;
    const b = unit(main.x - n.x, main.y - n.y);
    return unit(a.x + b.x * 0.8, a.y + b.y * 0.8);
  };
  const stems = new Map<Node, Point>();
  // نقاط الانحناء داخل الغصن لا تُعدّ أطرافاً: الغصن الواحد يمتد من أب أو مفرق إلى شخص أو مفرق
  const via = (n: Node) => !n.b && n.kids.length === 1;
  const ends = nodes.filter((n) => !via(n));
  const make = (n: Node, bend: number): Limb => {
    const q = stems.get(n) ?? n;
    const inner: Point[] = [];
    let host = n.parent;
    while (host && via(host)) { inner.unshift(host); host = host.parent; }
    const from = host ? host.id : s.tip.id;
    const a = Math.min(n.r * 1.04, host ? host.r : 58);
    const b = Math.max(4.4, n.kids.length ? n.r * 0.9 : n.r * 0.5);
    const into = stems.has(n) ? unit(n.x - q.x, n.y - q.y) : flow(n);
    const mix = (u: Point, v: Point, k: number) => unit(u.x * k + v.x * (1.05 - k), u.y * k + v.y * (1.05 - k));
    const before = inner.at(-1) ?? host ?? fork;
    const last = mix(into, unit(q.x - before.x, q.y - before.y), bend * 0.8);
    const next = inner[0] ?? q;
    if (host) {
      const first = mix(flow(host), unit(next.x - host.x, next.y - host.y), bend * 0.7);
      return { from, to: n.id, owner: n.owner, a, b, pts: spline([host, ...inner, q], first, last, 0.36) };
    }
    // يخرج من داخل الجذع صاعداً ثم ينساب إلى جهته
    const t = swing(fork, next);
    const o = { x: CX + Math.sin(Math.max(-1.5, Math.min(1.5, t))) * Math.max(0, 78 - a), y: fork.y + 96 };
    const out = Math.max(-0.95, Math.min(0.95, t * (0.74 - 0.1 * bend)));
    return { from, to: n.id, owner: n.owner, a, b, pts: spline([o, ...inner, q], { x: Math.sin(out), y: -Math.cos(out) }, last, 0.38) };
  };
  // نرسم ونفحص، وما تصادم نزيحه هو وجاره قليلاً ثم نعيد، ولا نقبل إلا رسماً سليماً كله
  if (nodes.some(clash)) return null;
  const rounds = 20;
  let least = Infinity;
  let stuck = 0;
  for (let round = 0; round < rounds; round++) {
    const medals: Medal[] = [...base.medals];
    for (const n of nodes) {
      if (!n.b) continue;
      const m: Medal = { x: n.x, y: n.y, person: n.b, owner: n.owner, w: n.w, h: n.h, lines: n.lines, size: n.size };
      if (!n.kids.length) {
        const p = start(n);
        const side = n.x >= p.x ? 1 : -1;
        // الورقة تتبع اتجاه غصنها، والأسماء الطويلة أقل ميلاً ليبقى سطرها داخلها
        const lean = Math.max(0.3, 1 - 2.2 * (n.w / rx - 1));
        const tilt = Math.max(-lean, Math.min(lean, Math.atan2(n.y - p.y, Math.abs(n.x - p.x))));
        const stem = { x: n.x - side * Math.cos(tilt) * n.w * 1.04, y: n.y - Math.sin(tilt) * n.w * 1.04 };
        m.leaf = { tilt: tilt * side, side, stem };
        stems.set(n, stem);
      }
      medals.push(m);
    }
    const limbs: Limb[] = [];
    const spots = new Map(ends.filter((n) => !n.b).map((n) => [n.id, { x: n.x, y: n.y }]));
    let bad = 0;
    for (const n of ends) {
      let done: Limb | null = null;
      for (const bend of [1, 0.6, 0.2]) {
        const l = make(n, bend);
        if (!limbProblem(l, limbs, medals, fork, spots)) { done = l; break; }
      }
      if (!done) bad++;
      limbs.push(done ?? make(n, 0.35));
    }
    const out = { medals, limbs, fork };
    if (!bad && !checkLayout(out, s)) return out;
    if (bad < least) { least = bad; stuck = 0; } else if (++stuck > 7 || (round > 5 && bad > 7)) return null;
    for (const n of nodes) n.dx = n.dy = 0;
    limbs.forEach((l, i) => {
      const e = ends[i];
      const chain: Node[] = [e];
      for (let c = e.parent; c && via(c); c = c.parent) chain.push(c);
      if (chain.at(-1)!.parent) chain.push(chain.at(-1)!.parent!);
      for (const n of nodes) {
        if (!n.b || n === e || n.id === l.from) continue;
        let deep = 0;
        let hit: Point | null = null;
        l.pts.forEach((p, k) => {
          const r = limbHalf(l, k / (l.pts.length - 1)) + 11;
          const u = 1 - Math.hypot((p.x - n.x) / (n.w + r), (p.y - n.y) / (n.h + r));
          if (u > deep) { deep = u; hit = p; }
        });
        if (!hit) continue;
        const h = hit as Point;
        const v = unit(n.x - h.x || 0.1, n.y - h.y || 0.1);
        const f = 3 + deep * rx * 0.7;
        n.dx += v.x * f; n.dy += v.y * f;
        // أقرب نقاط الغصن إلى موضع التصادم تبتعد معه
        chain.sort((p, q) => Math.hypot(p.x - h.x, p.y - h.y) - Math.hypot(q.x - h.x, q.y - h.y));
        chain.slice(0, 2).forEach((q, k) => { q.dx -= v.x * f * (k ? 0.35 : 0.8); q.dy -= v.y * f * (k ? 0.35 : 0.8); });
      }
      for (const m of base.medals) {
        const u = Math.hypot((e.x - m.x) / (e.w + m.w + 12), (e.y - m.y) / (e.h + m.h + 12));
        if (u < 1) e.dx += (e.x < m.x ? -1 : 1) * (1 - u) * 60;
      }
    });
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const n = nodes[i];
        const o = nodes[j];
        const u = Math.hypot((o.x - n.x) / (n.w + o.w + 9), (o.y - n.y) / (n.h + o.h + 9));
        if (u >= 1) continue;
        const v = unit(o.x - n.x || 0.1, o.y - n.y || 0.1);
        const f = 2 + (1 - u) * rx;
        n.dx -= v.x * f; n.dy -= v.y * f;
        o.dx += v.x * f; o.dy += v.y * f;
      }
    for (const n of nodes) move(n, 22);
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
    // قاعدة الورقة الخارجة من الأب نفسه متصلة به، وما عداه يُفحص
    if (m.person.id === l.from || m.person.id === l.to) continue;
    for (let i = 0; i <= last; i++) {
      const p = l.pts[i];
      if (Math.abs(p.x - m.x) > m.w + 70 || Math.abs(p.y - m.y) > m.h + 70) continue;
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
    const to = m.leaf?.stem ?? m;
    if (Math.hypot(end.x - to.x, end.y - to.y) > 1 || Math.hypot(to.x - m.x, to.y - m.y) > m.w * 1.1) return 'نهاية غصن';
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

/** [التباعد، دوران بداية التوزيع]: توزيعات مختلفة لنفس الأسماء. الثانية للأشكال النادرة التي لم تنجح في الأولى */
const TRIES = [
  [[1, 0], [0.9, 0], [1.12, 0]],
  [[1, 0.5], [1, -0.5], [0.85, 0.9], [0.85, -0.9]],
] as const;

/** يجرّب المقاسات من الأكبر إلى الأصغر، ثم ورقة A1. pause تسمح للصفحة بالاستجابة بين المحاولات. */
export async function arrange(s: Selection, measure: Measure, pause: () => Promise<void> = async () => {}): Promise<Layout> {
  const n = Math.max(1, s.total - s.trunk.length);
  const biggest = Math.min(112, 0.43 * Math.sqrt(1_500_000 / n));
  for (const paper of ['a2', 'a1'] as const) {
    const min = MIN_FONT[paper];
    const from = paper === 'a2' ? biggest : Math.min(biggest, 64);
    for (const tries of TRIES) for (let rx = from; rx * 0.6 >= min; rx *= 0.92) {
      for (const [air, twist] of tries) {
        const l = attempt(s, measure, min, rx, air, twist);
        if (l) return { ...l, paper };
        await pause();
      }
    }
  }
  throw Error(TOO_TIGHT);
}
