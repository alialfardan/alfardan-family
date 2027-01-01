/**
 * توزيع لوحة المجلس. هندسة فقط: لا أسماء ولا معرّفات، والروابط ثابتة لا تتغير.
 *  1) لكل فرع قطاع من التاج بقدر ذريته (من محرك الحزمة المعتمدة).
 *  2) تحسين متدرّج يحرّك الأسماء والفروع حتى يزول كل تصادم، وتبقى المسافات متوازنة.
 *  3) `inspect` فحص مستقل على الأشكال الحقيقية: حدود الأوراق والميداليات ومسارات الأغصان المنحنية.
 */
import { PRESET } from './preset';

export const W = 1400;
export const H = 1980;
export const CX = 700;
export const TEXT = 23;
export const PLATE_TEXT = 36;
export type Order = 'balance' | 'rtl' | 'ltr';
/** `w` عرض الاسم بحجم TEXT */
export type Job = { nodes: { father: number; w: number }[]; trunk: number; order: Order };
export type Spot = {
  x: number;
  y: number;
  father: number;
  /** a جذع، p أب له فرع ظاهر، m طرف غصن */
  role: 'a' | 'p' | 'm';
  /** نصف العرض ونصف الارتفاع. للورقة: نصف عرضها ونصف طولها */
  rx: number;
  ry: number;
  /** اتجاه الورقة بالراديان، صفر للأعلى */
  angle: number;
  font: number;
};
/** c المنحنى الأصلي من الأب إلى الابن، وq مسار الغصن المعرّج كما يُرسم ويُفحص */
export type Limb = { child: number; father: number; c: number[]; q: Pt[]; w: number };
export type Fault = { kind: 'اسمان' | 'غصن واسم' | 'غصنان' | 'الحدود' | 'الجذع'; a: number; b: number };
export type Layout = { spots: Spot[]; limbs: Limb[]; trunk: number; base: number; scale: number; plate: number; faults: Fault[]; exact: boolean };

/** حافة زخرفة الإطار من اليسار عند كل ارتفاع، مقيسة من الصورة نفسها، وهي متماثلة يميناً */
const RIM: [number, number][] = [[260, 246], [320, 212], [360, 193], [400, 150], [440, 126], [480, 96], [520, 86], [560, 74], [600, 62], [1980, 62]];
export function rimAt(y: number) {
  if (y <= RIM[0][0]) return RIM[0][1];
  for (let i = 1; i < RIM.length; i++) if (y <= RIM[i][0]) return RIM[i - 1][1] + ((RIM[i][1] - RIM[i - 1][1]) * (y - RIM[i - 1][0])) / (RIM[i][0] - RIM[i - 1][0]);
  return 62;
}
/** أعلى موضع للأوراق تحت العنوان، وأسفل موضع فوق مفتاح الرموز */
export const TOP = 306;
export const FLOOR = 1556;

const random = (seed: number) => {
  let s = (seed * 48271 + 11) % 2147483647 || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const bend = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** أقصر مسافة بين قطعتين مستقيمتين */
function apart(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, wx = ax - cx, wy = ay - cy;
  const den = ux * vy - uy * vx;
  if (den !== 0) {
    const s = (vx * wy - vy * wx) / den, t = (ux * wy - uy * wx) / den;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return 0;
  }
  const far = (px: number, py: number, qx: number, qy: number, ex: number, ey: number) => {
    const l = ex * ex + ey * ey;
    let t = l ? ((px - qx) * ex + (py - qy) * ey) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = px - qx - t * ex, y = py - qy - t * ey;
    return x * x + y * y;
  };
  return Math.sqrt(Math.min(far(ax, ay, cx, cy, vx, vy), far(bx, by, cx, cy, vx, vy), far(cx, cy, ax, ay, ux, uy), far(dx, dy, ax, ay, ux, uy)));
}

/** مقاسات الورقة والميدالية بقدر الاسم: الاسم الطويل يأخذ ورقة أطول بدل تصغير خطه */
export function sizeOf(w: number, leaf: boolean) {
  if (leaf) {
    const k = Math.min(1.42, Math.max(1, w / 58));
    return { rx: 21.8 * k ** 0.35, ry: 44 * k, font: TEXT * Math.min(1, (58 * k) / w) };
  }
  const rx = Math.min(54, Math.max(32.4, w / 2 + 6.5));
  return { rx, ry: rx > 34 ? 34.4 : 32.4, font: TEXT * Math.min(1, (2 * rx - 12) / w) };
}

const SEG = 5;

class Grove {
  n: number;
  k: number;
  tip: number;
  x: Float64Array;
  y: Float64Array;
  hx: Float64Array;
  hy: Float64Array;
  kids: number[][] = [];
  size: number[];
  leaf: boolean[];
  dims: ReturnType<typeof sizeOf>[];
  wide: Float64Array;
  /** كبسولة البطاقة: طرفاها ونصف قطرها */
  card: Float64Array;
  /** نقاط محور الغصن */
  line: Float64Array;
  box: Float64Array;
  mark: Uint8Array;
  hard = 0;
  readonly job: Job;
  readonly s: number;
  readonly base: number;
  readonly plate: number;
  readonly exact: boolean;
  constructor(job: Job, s: number, base: number, plate: number, exact: boolean) {
    this.job = job;
    this.s = s;
    this.base = base;
    this.plate = plate;
    this.exact = exact;
    const n = (this.n = job.nodes.length);
    this.k = job.trunk;
    this.tip = job.trunk - 1;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.hx = new Float64Array(n);
    this.hy = new Float64Array(n);
    this.card = new Float64Array(n * 5);
    this.line = new Float64Array(n * (SEG + 1) * 2);
    this.box = new Float64Array(n * 4);
    this.wide = new Float64Array(n);
    this.mark = new Uint8Array(n);
    this.kids = job.nodes.map(() => []);
    job.nodes.forEach((p, i) => i && this.kids[p.father].push(i));
    this.size = job.nodes.map(() => 1);
    for (let i = n - 1; i > 0; i--) this.size[job.nodes[i].father] += this.size[i];
    this.leaf = job.nodes.map((_, i) => i > this.tip && !this.kids[i].length);
    this.dims = job.nodes.map((p, i) => sizeOf(p.w, this.leaf[i]));
    for (let i = this.k; i < n; i++) this.wide[i] = s * (this.leaf[i] ? 7.6 : Math.min(29, 8 + 4.1 * Math.sqrt(this.size[i])));
  }
  father(i: number) {
    return this.job.nodes[i].father;
  }
  /** يعيد حساب شكل الاسم وغصنه من موضعه وموضع أبيه */
  shape(i: number) {
    const { x, y, s, card, line, box } = this;
    const f = this.father(i), d = this.dims[i], o = i * 5, q = i * (SEG + 1) * 2;
    const dx = x[i] - x[f], dy = y[i] - y[f], len = Math.hypot(dx, dy) || 0.01;
    if (this.leaf[i]) {
      const r = d.rx * 0.9 * s, h = d.ry * s - r;
      card[o] = x[i] - (dx / len) * h;
      card[o + 1] = y[i] - (dy / len) * h;
      card[o + 2] = x[i] + (dx / len) * h;
      card[o + 3] = y[i] + (dy / len) * h;
      card[o + 4] = r;
      for (let j = 0; j <= SEG; j++) {
        line[q + j * 2] = x[f] + (dx * j) / SEG;
        line[q + j * 2 + 1] = y[f] + (dy * j) / SEG;
      }
    } else {
      const r = d.ry * s, h = Math.max(0, d.rx * s - r);
      card[o] = x[i] - h;
      card[o + 1] = card[o + 3] = y[i];
      card[o + 2] = x[i] + h;
      card[o + 4] = r;
      const c = this.curve(i);
      for (let j = 0; j <= SEG; j++) {
        const t = j / SEG, u = 1 - t;
        line[q + j * 2] = u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6];
        line[q + j * 2 + 1] = u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7];
      }
    }
    const pad = Math.max(card[o + 4], this.wide[i]) + 12 * s;
    let a = Math.min(card[o], card[o + 2]) - pad, b = Math.min(card[o + 1], card[o + 3]) - pad, c = Math.max(card[o], card[o + 2]) + pad, e = Math.max(card[o + 1], card[o + 3]) + pad;
    for (let j = 0; j <= SEG; j++) {
      const u = line[q + j * 2], v = line[q + j * 2 + 1], w = this.wide[i] + 6;
      if (u - w < a) a = u - w;
      if (v - w < b) b = v - w;
      if (u + w > c) c = u + w;
      if (v + w > e) e = v + w;
    }
    box[i * 4] = a;
    box[i * 4 + 1] = b;
    box[i * 4 + 2] = c;
    box[i * 4 + 3] = e;
  }
  /** الغصن يخرج مائلاً نحو اتجاه أصله ثم ينعطف برفق إلى ابنه */
  curve(i: number) {
    const f = this.father(i), { x, y } = this;
    const dx = x[i] - x[f], dy = y[i] - y[f], len = Math.hypot(dx, dy) || 0.01;
    if (this.leaf[i]) return [x[f], y[f], x[f] + dx * 0.4, y[f] + dy * 0.4, x[i] - dx * 0.25, y[i] - dy * 0.25, x[i], y[i]];
    const to = Math.atan2(dy, dx), from = f <= this.tip ? -Math.PI / 2 : Math.atan2(y[f] - y[this.father(f)], x[f] - x[this.father(f)]);
    const lean = Math.max(-0.42, Math.min(0.42, bend(from - to) * 0.36));
    return [x[f], y[f], x[f] + Math.cos(to + lean) * len * 0.4, y[f] + Math.sin(to + lean) * len * 0.4, x[i] - Math.cos(to - lean * 0.45) * len * 0.3, y[i] - Math.sin(to - lean * 0.45) * len * 0.3, x[i], y[i]];
  }
  all() {
    for (let i = this.k; i < this.n; i++) this.shape(i);
  }
  /** من مركز الأب إلى حافته */
  inner(f: number) {
    return f === this.tip ? 66 * this.plate + 12 * this.s : this.dims[f].rx * this.s;
  }
  /** كلفة الاسم وحده: الحدود، وطول الغصن، واتجاهه */
  own(i: number) {
    const { x, y, s, card } = this;
    const f = this.father(i), o = i * 5, r = card[o + 4];
    let cost = 0;
    const out = (p: number) => {
      if (p > 0) {
        this.hard += p;
        cost += 25 + (14 * p) / s;
      }
    };
    for (const e of [o, o + 2]) {
      const cx = card[e], cy = card[e + 1], room = Math.max(rimAt(cy - r), rimAt(cy)) + 9;
      out(room - (cx - r));
      out(cx + r - (W - room));
      out(TOP - (cy - r));
      out(cy + r - Math.min(FLOOR, this.base + 165));
      // الجذع نفسه
      if (cy + r > this.base - 20) out(92 + r - Math.abs(cx - CX));
    }
    // لوحات الجذع: لا يلامسها اسم، ولا يمر بها غصن من غير أصحابها
    const { plate, base, k } = this, half = 54 * plate, thick = 45 * plate, low = base + (k - 1) * (k > 4 ? 71 : 91);
    if (Math.max(card[o + 1], card[o + 3]) + r > base - thick - 8) out(thick + r + 5 * s - apart(card[o], card[o + 1], card[o + 2], card[o + 3], CX - half, base, CX + half, base));
    if (f !== this.tip) {
      const q = i * (SEG + 1) * 2;
      for (let u = 0; u < SEG; u++) out(92 + this.wide[i] - apart(this.line[q + u * 2], this.line[q + u * 2 + 1], this.line[q + u * 2 + 2], this.line[q + u * 2 + 3], CX, base, CX, low + 200));
    }
    const dx = x[i] - x[f], dy = y[i] - y[f], len = Math.hypot(dx, dy);
    const inner = this.inner(f);
    if (this.exact) return cost + (0.35 * Math.hypot(x[i] - this.hx[i], y[i] - this.hy[i])) / s;
    const home = Math.hypot(x[i] - this.hx[i], y[i] - this.hy[i]) / s;
    if (this.leaf[i]) {
      const best = inner + this.dims[i].ry * s + 13 * s;
      const off = (len - best) / s;
      cost += off < 0 ? 0.6 * -off : 0.13 * off + (off > 45 ? 0.3 * (off - 45) : 0);
    } else {
      const least = inner + this.dims[i].rx * s + 20 * s;
      cost += (len < least ? (0.7 * (least - len)) / s : 0) + 0.045 * home;
    }
    const from = f <= this.tip ? -Math.PI / 2 : Math.atan2(y[f] - y[this.father(f)], x[f] - x[this.father(f)]);
    const veer = Math.abs(bend(Math.atan2(dy, dx) - from)), free = this.leaf[i] ? 2.1 : f <= this.tip ? 1.6 : 1.15;
    if (veer > free) cost += (this.leaf[i] ? 16 : 34) * (veer - free) ** 2;
    return cost;
  }
  /** ترتيب الإخوة كما في السجل، من يمين أو يسار */
  row(f: number) {
    const kids = this.kids[f];
    if (this.job.order === 'balance' || kids.length < 2) return 0;
    const back = f <= this.tip ? -Math.PI / 2 : Math.atan2(this.y[f] - this.y[this.father(f)], this.x[f] - this.x[this.father(f)]);
    let last = -9, cost = 0;
    for (const c of this.job.order === 'rtl' ? [...kids].reverse() : kids) {
      const a = bend(Math.atan2(this.y[c] - this.y[f], this.x[c] - this.x[f]) - back);
      if (a < last) {
        cost += 60 + 60 * (last - a);
        this.hard += 1;
      }
      last = Math.max(last, a);
    }
    return cost;
  }
  hit(p: number, comfort: number) {
    const { s } = this;
    if (p > 0) {
      this.hard += p;
      return 22 + (11 * p) / s;
    }
    const c = comfort + p;
    return c > 0 ? (0.2 * c * c) / (comfort * s) : 0;
  }
  pair(a: number, b: number) {
    const { card, line, wide, s } = this;
    const fa = this.father(a), fb = this.father(b), A = a * 5, B = b * 5;
    let cost = 0;
    const d = apart(card[A], card[A + 1], card[A + 2], card[A + 3], card[B], card[B + 1], card[B + 2], card[B + 3]);
    cost += this.hit(card[A + 4] + card[B + 4] + 4 * s - d, 12 * s);
    if (fb !== a) cost += this.reach(b, a);
    if (fa !== b) cost += this.reach(a, b);
    if (fa !== fb && fa !== b && fb !== a) {
      let near = 1e9;
      const p = a * (SEG + 1) * 2, q = b * (SEG + 1) * 2;
      const su = this.leaf[a] ? SEG : 1, sv = this.leaf[b] ? SEG : 1;
      for (let u = 0; u < SEG; u += su)
        for (let v = 0; v < SEG; v += sv) {
          const e = apart(line[p + u * 2], line[p + u * 2 + 1], line[p + (u + su) * 2], line[p + (u + su) * 2 + 1], line[q + v * 2], line[q + v * 2 + 1], line[q + (v + sv) * 2], line[q + (v + sv) * 2 + 1]);
          if (e < near) near = e;
        }
      cost += this.hit((wide[a] + wide[b]) * 0.5 + 3 * s - near, 8 * s);
      if (!near) {
        // غصنان متقاطعان: الكلفة بقدر ما يلزم لفكّ التقاطع، فيعرف التحسين إلى أين يتجه
        const end = SEG * 2;
        const far = (u: number, v: number) => apart(line[u], line[u + 1], line[u], line[u + 1], line[v], line[v + 1], line[v + end], line[v + end + 1]);
        cost += 30 + (1.2 * Math.min(far(p, q), far(p + end, q), far(q, p), far(q + end, p))) / s;
      }
    }
    return cost;
  }
  /** غصن e قرب بطاقة c ليست طرفاً له */
  reach(e: number, c: number) {
    const { card, line } = this;
    const q = e * (SEG + 1) * 2, C = c * 5, step = this.leaf[e] ? SEG : 1;
    let near = 1e9;
    for (let u = 0; u < SEG; u += step) {
      const d = apart(line[q + u * 2], line[q + u * 2 + 1], line[q + (u + step) * 2], line[q + (u + step) * 2 + 1], card[C], card[C + 1], card[C + 2], card[C + 3]);
      if (d < near) near = d;
    }
    return this.hit(card[C + 4] + this.wide[e] * 0.56 + 3.5 * this.s - near, 8 * this.s);
  }
  /** كلفة مجموعة مع كل ما حولها */
  cost(set: number[]) {
    const { mark } = this;
    this.hard = 0;
    let c = 0;
    for (const a of set) mark[a] = 1;
    for (const a of set) {
      c += this.own(a);
      const { box } = this, i = a * 4, x0 = box[i], y0 = box[i + 1], x1 = box[i + 2], y1 = box[i + 3];
      for (let b = this.k, j = b * 4; b < this.n; b++, j += 4)
        if (x0 <= box[j + 2] && box[j] <= x1 && y0 <= box[j + 3] && box[j + 1] <= y1 && b !== a && !(mark[b] && b < a)) c += this.pair(a, b);
    }
    for (const a of set) mark[a] = 0;
    if (this.job.order !== 'balance') for (const f of new Set(set.flatMap((a) => [this.father(a), a]))) c += this.row(f);
    return c;
  }
  /** ما يتغير شكله حين يتحرك i: هو وأبناؤه، وأغصان أحفاده لأنها تتبع اتجاه آبائهم */
  touched(i: number) {
    const set = [i];
    for (const c of this.kids[i]) {
      set.push(c);
      for (const g of this.kids[c]) if (!this.leaf[g]) set.push(g);
    }
    return set;
  }
  under(i: number) {
    const set = [i];
    for (let j = 0; j < set.length; j++) set.push(...this.kids[set[j]]);
    return set;
  }
}

/** قطاع من التاج لكل فرع بقدر ذريته، كما في محرك الحزمة */
function seat(g: Grove, seed: number, extent: number) {
  const { n, k, tip, base, s, kids, size, x, y } = g;
  const M = n - k;
  if (!M) return;
  type P = { x: number; y: number };
  const pts: P[] = [], rx = 586 * extent, ry = (base - 270) * 0.496 * extent;
  for (let i = 0; pts.length < M; i++) {
    const a = i * 2.399963229728653 + 1.71 + seed * 1.037, r = Math.sqrt((i + 0.48) / (M + Math.ceil(M * 0.042)));
    const py = base + 67 - ry + ry * r * Math.sin(a), px = CX + rx * r * Math.cos(a) * (1 + 0.15 * r * Math.sin(a));
    if (py > base - 72 * s && Math.abs(px - CX) < 120) continue;
    pts.push({ x: px, y: py });
  }
  const fan = (f: number, pool: P[]) => {
    if (!pool.length) return;
    const dir = f === tip ? -Math.PI / 2 : Math.atan2(y[f] - y[g.father(f)], x[f] - x[g.father(f)]);
    const at = (p: P) => bend(Math.atan2(p.y - y[f], p.x - x[f]) - dir);
    pool.sort((a, b) => at(a) - at(b));
    let row = [...kids[f]];
    if (g.job.order === 'balance') {
      // الثقيل في الوسط والخفيف على الجانبين، والحملان متعادلان
      const left: number[] = [], right: number[] = [];
      let sum = seed % 2 ? 0.5 : 0;
      for (const c of row.sort((a, b) => size[b] - size[a])) {
        if (sum <= 0) {
          left.unshift(c);
          sum += size[c];
        } else {
          right.push(c);
          sum -= size[c];
        }
      }
      row = [...left, ...right];
    } else if (g.job.order === 'rtl') row.reverse();
    for (const c of row) {
      const part = pool.splice(0, size[c]);
      const mx = part.reduce((t, p) => t + p.x, 0) / part.length, my = part.reduce((t, p) => t + p.y, 0) / part.length;
      const aim = kids[c].length === 1 ? 0.51 : 0.8;
      let best = 0, low = Infinity;
      part.forEach((p, i) => {
        const e = Math.hypot(p.x - x[f] - (mx - x[f]) * aim, p.y - y[f] - (my - y[f]) * aim);
        if (e < low) {
          best = i;
          low = e;
        }
      });
      const p = part.splice(best, 1)[0];
      x[c] = p.x;
      y[c] = p.y;
      fan(c, part);
    }
  };
  fan(tip, pts);
}

/** محاولات التحريك: لا يبقى تغيير إلا إن حسّن اللوحة أو كاد (بقدر الحرارة) */
class Mover {
  backup: Float64Array;
  readonly g: Grove;
  readonly rnd: () => number;
  constructor(g: Grove, rnd: () => number) {
    this.g = g;
    this.rnd = rnd;
    this.backup = new Float64Array(g.n * 2);
  }
  try(move: number[], change: () => void, heat: number) {
    const { g, backup } = this, { x, y } = g;
    const set = move.length === 1 ? g.touched(move[0]) : move;
    const before = g.cost(set);
    for (const i of move) {
      backup[i * 2] = x[i];
      backup[i * 2 + 1] = y[i];
    }
    change();
    for (const i of set) g.shape(i);
    if (g.cost(set) > before - heat * Math.log(this.rnd() || 1e-9)) {
      for (const i of move) {
        x[i] = backup[i * 2];
        y[i] = backup[i * 2 + 1];
      }
      for (const i of set) g.shape(i);
    }
  }
  shift(move: number[], step: number, heat: number) {
    const { x, y } = this.g, a = this.rnd() * Math.PI * 2, d = step * this.rnd(), u = Math.cos(a) * d, v = Math.sin(a) * d;
    this.try(move, () => {
      for (const j of move) {
        x[j] += u;
        y[j] += v;
      }
    }, heat);
  }
  turn(move: number[], pivot: number, a: number, heat: number) {
    const { x, y } = this.g;
    this.try(move, () => spin(this.g, move, x[pivot], y[pivot], a), heat);
  }
  /** الورقة قرب أبيها في أي جهة */
  leaf(i: number, a: number, heat: number) {
    const { g } = this, f = g.father(i), len = g.inner(f) + (g.dims[i].ry + 13 + this.rnd() ** 2 * 60) * g.s;
    this.try([i], () => {
      g.x[i] = g.x[f] + Math.cos(a) * len;
      g.y[i] = g.y[f] + Math.sin(a) * len;
    }, heat);
  }
  /** أخوان يتبادلان موضعيهما مع ذريتيهما */
  swap(i: number, j: number, heat: number) {
    const { g } = this, f = g.father(i), { x, y } = g, a = g.under(i), b = g.under(j);
    this.try([...a, ...b], () => {
      const d = bend(Math.atan2(y[j] - y[f], x[j] - x[f]) - Math.atan2(y[i] - y[f], x[i] - x[f]));
      spin(g, a, x[f], y[f], d);
      spin(g, b, x[f], y[f], -d);
    }, heat);
  }
}
function spin(g: Grove, move: number[], px: number, py: number, a: number) {
  const cos = Math.cos(a), sin = Math.sin(a);
  for (const j of move) {
    const u = g.x[j] - px, v = g.y[j] - py;
    g.x[j] = px + u * cos - v * sin;
    g.y[j] = py + u * sin + v * cos;
  }
}

/** تحسين متدرّج: خطوات واسعة أولاً ثم دقيقة */
function settle(g: Grove, seed: number, sweeps: number, until: number, from = 0) {
  const rnd = random(seed + 3), { k, n, x, y, s, exact } = g, m = new Mover(g, rnd);
  const cramped = n > 170;
  const list = Array.from({ length: n - k }, (_, i) => i + k);
  const forest = exact ? [] : list.filter((i) => g.kids[i].length && g.size[i] <= 70);
  for (let round = 0; round < sweeps; round++) {
    const t = from + ((1 - from) * round) / sweeps, heat = exact ? 0.02 : 4 * (1 - t) ** 2.4 + 0.01, step = (exact ? 9 : 75 * (1 - t) ** 1.7 + 4) * s;
    for (const i of list) {
      const f = g.father(i), roll = rnd();
      if (!exact && g.leaf[i] && roll < 0.45) m.leaf(i, roll < 0.2 ? rnd() * Math.PI * 2 : Math.atan2(y[i] - y[f], x[i] - x[f]) + (rnd() - 0.5) * 1.3, heat);
      else m.shift([i], step, heat);
    }
    for (const i of forest) {
      // الفرع كله ينتقل أو يدور
      if (rnd() < 0.5) m.shift(g.under(i), step, heat);
      else m.turn(g.under(i), rnd() < 0.5 ? g.father(i) : i, (rnd() - 0.5) * (0.9 * (1 - t) + 0.08), heat);
    }
    if (cramped && !exact && g.job.order === 'balance' && t < 0.6 && round % 3 === 0)
      // أخوان يتبادلان الجهة: يفكّ تشابكاً لا يحله التحريك اليسير
      for (const i of forest) {
        const mates = g.kids[g.father(i)];
        const o = mates[Math.floor(rnd() * mates.length)];
        if (o !== i && g.size[o] + g.size[i] < 90) m.swap(i, o, heat);
      }
    if (round % 8 === 7 && performance.now() > until) break;
  }
}
/** ينزع غصناً متشابكاً كله ثم يعيد إنباته اسماً اسماً في أوسع موضع حول أبيه */
function regrow(g: Grove, top: number, rnd: () => number) {
  const set = g.under(top), { x, y, s, box } = g;
  for (const i of set) box.fill(1e9, i * 4, i * 4 + 4);
  // الآباء أولاً، ثم الأوراق في ما بقي من فسحة
  for (const i of [...set.filter((j) => !g.leaf[j]), ...set.filter((j) => g.leaf[j])]) {
    const f = g.father(i), d = g.dims[i], near = g.inner(f) + (g.leaf[i] ? d.ry + 13 : d.rx + 20) * s;
    let low = Infinity, u = 0, v = 0;
    const turns = g.leaf[i] ? 26 : 30, shift = rnd() * 6.283;
    for (const far of g.leaf[i] ? [0, 26, 60] : [0, 35, 85, 150, 230])
      for (let t = 0; t < turns; t++) {
        const a = shift + (t * 6.283) / turns, r = near + (far + rnd() * 12) * s;
        x[i] = x[f] + Math.cos(a) * r;
        y[i] = y[f] + Math.sin(a) * r;
        g.shape(i);
        const c = g.cost([i]) + rnd() * 3;
        if (c < low) {
          low = c;
          u = x[i];
          v = y[i];
        }
      }
    x[i] = u;
    y[i] = v;
    g.shape(i);
  }
}
/** إصلاح موضعي لما بقي من تصادم: المتصادمون وآباؤهم وإخوتهم وحدهم */
function repair(g: Grove, faults: Fault[], seed: number, rounds: number, until: number) {
  const rnd = random(seed * 31 + 5), m = new Mover(g, rnd), { x, y, s, k } = g;
  let best = faults, keep = [g.x.slice(), g.y.slice()];
  for (let r = 0; r < rounds && best.length && performance.now() < until; r++) {
    const near = new Set<number>();
    for (const e of best)
      for (const i of [e.a, e.b])
        for (let j = i, up = 0; j >= k && up < 3; j = g.father(j), up++) {
          near.add(j);
          if (!up) for (const c of g.kids[j].concat(g.kids[g.father(j)])) near.add(c);
        }
    const list = [...near];
    if (r % 2 && g.job.order === 'balance')
      for (const e of best) {
        // أحد طرفي التلامس، أو أصل قريب له لا تكثر ذريته
        let i = rnd() < 0.5 ? e.a : e.b;
        if (i < k) i = e.a + e.b - i;
        if (i < k) continue;
        for (let up = Math.floor(rnd() * 5); up > 0 && g.father(i) >= k && g.size[g.father(i)] <= 26; up--) i = g.father(i);
        if (g.size[i] <= 40) {
          regrow(g, i, rnd);
          for (const j of g.under(i)) near.add(j), list.push(j);
        }
      }
    else for (let t = 0; t < 26; t++) {
      const heat = 5 * (1 - t / 26) ** 2;
      for (const i of list) {
        const f = g.father(i), roll = rnd(), under = g.size[i] <= 90 ? g.under(i) : [i];
        if (g.leaf[i] && roll < 0.5) m.leaf(i, rnd() * Math.PI * 2, heat);
        else if (roll < 0.62) m.turn(under, f, (rnd() - 0.5) * 1.8, heat);
        else if (roll < 0.7) m.turn(under, i, (rnd() - 0.5) * 2.4, heat);
        else if (roll < 0.78 && g.kids[f].length > 1 && g.job.order === 'balance') {
          const o = g.kids[f][Math.floor(rnd() * g.kids[f].length)];
          if (o !== i && g.size[o] + g.size[i] < 120) m.swap(i, o, heat);
        } else if (roll < 0.9) m.shift(under, 110 * s, heat);
        else m.shift([i], 60 * s, heat);
      }
    }
    settleSmall(g, m, list);
    const now = finish(g).faults;
    if (now.length <= best.length) {
      best = now;
      keep = [x.slice(), y.slice()];
    } else if (r % 3 === 2) {
      x.set(keep[0]);
      y.set(keep[1]);
      g.all();
    }
  }
  x.set(keep[0]);
  y.set(keep[1]);
  g.all();
}
function settleSmall(g: Grove, m: Mover, list: number[]) {
  for (let t = 0; t < 14; t++) for (const i of list) m.shift([i], (26 - t * 1.6) * g.s, 0.01);
}

/** هل بنية الشجرة هي بنية لوحة المجلس المعتمدة؟ تُعاد مواضعها مهما اختلف ترتيب الإخوة */
function approved(job: Job): [number, number][] | null {
  if (job.nodes.length !== PRESET.length || job.trunk !== 1 || job.order !== 'balance') return null;
  const tree = (fathers: number[]) => {
    const kids: number[][] = fathers.map(() => []);
    fathers.forEach((f, i) => f >= 0 && kids[f].push(i));
    const sign: string[] = [];
    for (let i = fathers.length - 1; i >= 0; i--) sign[i] = '(' + kids[i].map((c) => sign[c]).sort().join('') + ')';
    return { kids, sign };
  };
  const a = tree(job.nodes.map((p) => p.father)), b = tree(PRESET.map((p) => p[2] - 1));
  if (a.sign[0] !== b.sign[0]) return null;
  const at: [number, number][] = [];
  const join = (i: number, j: number) => {
    at[i] = [PRESET[j][0], PRESET[j][1]];
    const left = [...b.kids[j]];
    for (const c of a.kids[i]) join(c, left.splice(left.findIndex((d) => b.sign[d] === a.sign[c]), 1)[0]);
  };
  join(0, 0);
  return at;
}

export function trunkPlan(k: number) {
  const plate = k > 4 ? 0.78 : 1, gap = k > 4 ? 71 : 91;
  return { plate, gap, base: Math.min(1410, 1700 - (k - 1) * gap) };
}

export function arrange(job: Job, note: (tries: number) => void = () => {}, budget = 24000, first = 0): Layout {
  const n = job.nodes.length, { plate, gap, base } = trunkPlan(job.trunk);
  const preset = first ? null : approved(job);
  const t0 = performance.now();
  // فوق ٣٠٠ اسم نبدأ بمقاس أصغر قليلاً، فيكتمل الترتيب أسرع
  const start = (n > 300 ? 0.94 : 1) * Math.min(1.2, Math.sqrt(100 / (n - job.trunk + 7)) * Math.sqrt(Math.min(1, (base - 250) / 1160)));
  const plans: [number, number][] = preset ? [[1, 0]] : [];
  for (const m of [1, 0.94, 0.88, 0.82, 0.76]) for (const seed of [0, 1]) plans.push([start * m, plans.length + seed + first * 97]);
  let best: Layout | null = null;
  for (const [i, [scale, seed]] of plans.entries()) {
    const exact = !!preset && i === 0;
    note(i);
    const plant = (size: number, like?: Grove) => {
      const g = new Grove(job, size, base, plate, exact);
      for (let j = 0; j < job.trunk; j++) {
        g.x[j] = CX;
        g.y[j] = base + (job.trunk - 1 - j) * gap;
        const fit = Math.min(1, 146 / ((job.nodes[j].w * PLATE_TEXT) / TEXT));
        g.dims[j] = { rx: 96 * plate, ry: 42 * plate, font: PLATE_TEXT * fit * plate };
      }
      if (like) {
        g.x.set(like.x);
        g.y.set(like.y);
      } else if (exact) preset!.forEach(([px, py], j) => {
        if (j) {
          g.x[j] = px;
          g.y[j] = py;
        }
      });
      else seat(g, seed, Math.min(1.015, 0.72 + 0.27 * Math.sqrt(n / 140)));
      g.hx.set(like ? like.hx : g.x);
      g.hy.set(like ? like.hy : g.y);
      g.all();
      return g;
    };
    let g = plant(scale);
    settle(g, seed, exact ? 120 : 200, t0 + budget);
    let l = finish(g);
    // ما بقي متلامساً: إصلاح موضعي، ثم تصغير يسير يفسح المكان مع إعادة تحريك اللوحة نفسها
    for (let again = 0; l.faults.length && l.faults.length <= 6 + n / 12 && performance.now() - t0 < budget; again++) {
      repair(g, l.faults, seed + again * 7, 12, t0 + budget);
      const fixed = finish(g);
      if (!best || fixed.faults.length < best.faults.length) best = fixed;
      l = fixed;
      if (!l.faults.length || again > 3) break;
      g = plant(g.s * 0.975, g);
      settle(g, seed + again + 11, 70, t0 + budget, again % 2 ? 0.3 : 0.45);
      l = finish(g);
    }
    if (!best || l.faults.length < best.faults.length) best = l;
    if (!l.faults.length || performance.now() - t0 > budget) break;
  }
  return wind(best!);
}

function finish(g: Grove): Layout {
  const { s, k, plate, base } = g;
  const spots: Spot[] = g.dims.map((d, i) => {
    const f = g.father(i), at = i < k;
    return {
      x: g.x[i], y: g.y[i], father: f,
      role: at ? 'a' : g.leaf[i] ? 'm' : 'p',
      rx: d.rx * (at ? 1 : s), ry: d.ry * (at ? 1 : s), font: d.font * (at ? 1 : s),
      angle: g.leaf[i] ? Math.atan2(g.x[i] - g.x[f], g.y[f] - g.y[i]) : 0,
    };
  });
  const limbs: Limb[] = [];
  for (let i = k; i < g.n; i++) limbs.push({ child: i, father: g.father(i), c: g.curve(i), q: along(g.curve(i), 18), w: g.wide[i] });
  const l: Layout = { spots, limbs, trunk: k, base, scale: s, plate, faults: [], exact: g.exact };
  l.faults = inspect(l);
  return l;
}

/* ——— الفحص المستقل ——— */
type Pt = [number, number];
/** حد الورقة المرسومة، بنصف عرض 70 ونصف طول 77.5 */
const BLADE: Pt[] = (() => {
  const side: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, u = 1 - t;
    side.push([-(3 * u * u * t * 18 + 3 * u * t * t * 69 + t ** 3 * 70), -(u ** 3 * 86 + 3 * u * u * t * 60 + 3 * u * t * t * 45 + t ** 3 * 3)]);
  }
  for (let i = 1; i <= 6; i++) {
    const t = i / 6, u = 1 - t;
    side.push([-(u * u * 70 + 2 * u * t * 70), u * u * -3 + 2 * u * t * 39 + t * t * 69]);
  }
  return [...side, ...side.slice(1, -1).reverse().map(([x, y]): Pt => [-x, y])].map(([x, y]) => [x / 70, (y + 8.5) / 77.5]);
})();
export function outline(p: Spot): Pt[] {
  if (p.role === 'm') {
    const c = Math.cos(p.angle), s = Math.sin(p.angle);
    return BLADE.map(([x, y]) => [p.x + x * p.rx * c - y * p.ry * s, p.y + x * p.rx * s + y * p.ry * c]);
  }
  if (p.role === 'a') return [[-1, -0.6], [-0.75, -1], [0.75, -1], [1, -0.6], [1, 0.6], [0.75, 1], [-0.75, 1], [-1, 0.6]].map(([x, y]) => [p.x + x * p.rx, p.y + y * p.ry]);
  return Array.from({ length: 28 }, (_, i) => [p.x + p.rx * Math.cos((i / 14) * Math.PI), p.y + p.ry * Math.sin((i / 14) * Math.PI)]);
}
export function along(c: number[], steps: number): Pt[] {
  return Array.from({ length: steps + 1 }, (_, j) => {
    const t = j / steps, u = 1 - t;
    return [u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6], u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7]];
  });
}
const inside = (q: Pt[], x: number, y: number) => {
  let on = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) on = !on;
  return on;
};
const bounds = (q: Pt[], pad: number) => {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
};
const meet = (a: number[], b: number[]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** كل تصادم فعلي بين الأوراق والميداليات والأغصان المنحنية وحدود الورقة. قائمة فارغة تعني لوحة سليمة. */
export function inspect(l: Pick<Layout, 'spots' | 'limbs' | 'trunk' | 'base'>): Fault[] {
  const { spots, limbs, trunk } = l, faults: Fault[] = [];
  const cards = spots.map((p) => {
    const q = outline(p);
    return { q, b: bounds(q, 1) };
  });
  const arms = limbs.map((e) => {
    const q = e.q;
    return { e, q, b: bounds(q, e.w * 0.6) };
  });
  const near = (q: Pt[], p: Pt[], closed: boolean) => {
    let d = Infinity;
    for (let i = 1; i < q.length; i++)
      for (let j = closed ? 0 : 1; j < p.length; j++) {
        const o = p[(j || p.length) - 1];
        d = Math.min(d, apart(q[i - 1][0], q[i - 1][1], q[i][0], q[i][1], o[0], o[1], p[j][0], p[j][1]));
        if (!d) return 0;
      }
    return d;
  };
  spots.forEach((p, a) => {
    const A = cards[a];
    for (let b = 0; b < a; b++) {
      if (a < trunk && b < trunk) continue;
      if (meet(A.b, cards[b].b) && (near([...A.q, A.q[0]], cards[b].q, true) < 0.5 || inside(A.q, spots[b].x, spots[b].y))) faults.push({ kind: 'اسمان', a, b });
    }
    if (a < trunk) return;
    if (A.q.some(([x, y]) => y < TOP - 3 || y > FLOOR + 3 || x < rimAt(y) + 4 || x > W - rimAt(y) - 4)) faults.push({ kind: 'الحدود', a, b: a });
    if (A.q.some(([x, y]) => y > l.base && Math.abs(x - CX) < 80)) faults.push({ kind: 'الجذع', a, b: a });
  });
  arms.forEach(({ e, q, b }, i) => {
    for (let c = 0; c < spots.length; c++) {
      if (c === e.child || c === e.father || (c < trunk && e.father === trunk - 1) || !meet(b, cards[c].b)) continue;
      if (near(q, cards[c].q, true) < e.w * 0.5 || inside(cards[c].q, ...q[q.length >> 1])) faults.push({ kind: 'غصن واسم', a: e.child, b: c });
    }
    for (let j = 0; j < i; j++) {
      const o = arms[j];
      if (o.e.father === e.father || o.e.child === e.father || o.e.father === e.child || !meet(b, o.b)) continue;
      if (near(q, o.q, false) < (e.w + o.e.w) * 0.42) faults.push({ kind: 'غصنان', a: e.child, b: o.e.child });
    }
    if (q.some(([x, y]) => y > FLOOR || x < rimAt(y) || x > W - rimAt(y))) faults.push({ kind: 'الحدود', a: e.child, b: e.father });
  });
  return faults;
}

/**
 * الأغصان معرّجة كأغصان الشجر، لا خطوطاً ممدودة. تتلوّى كل عقدة في الغصن بقدر الفسحة حولها،
 * فلا يقترب غصن من اسم أو غصن آخر أكثر مما سمح به التوزيع. لا تتغير مواضع الأسماء.
 */
export function wind(l: Layout): Layout {
  const { spots, trunk } = l, s = Math.max(0.6, Math.min(1, l.scale));
  const cards = spots.map(outline), base = l.limbs.map((e) => along(e.c, Math.max(14, Math.ceil(Math.hypot(e.c[6] - e.c[0], e.c[7] - e.c[1]) / (9 * s)))));
  const limbs = l.limbs.map((e, i) => ({ ...e, q: base[i] }));
  const gap = (x: number, y: number, p: Pt[], closed: boolean) => {
    let d = Infinity;
    for (let j = closed ? 0 : 1; j < p.length; j++) {
      const [ax, ay] = p[(j || p.length) - 1], ex = p[j][0] - ax, ey = p[j][1] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
      d = Math.min(d, (x - ax - t * ex) ** 2 + (y - ay - t * ey) ** 2);
    }
    return Math.sqrt(d);
  };
  const order = limbs.map((_, i) => i).sort((a, b) => limbs[b].w - limbs[a].w);
  for (const round of [0, 1])
    for (const i of order) {
      const e = limbs[i], b = base[i], n = b.length - 1, rnd = random(e.child * 31 + 5);
      const f = spots[e.father], c = spots[e.child];
      const len = Math.hypot(c.x - f.x, c.y - f.y), from = (e.father < trunk ? f.ry : f.rx) / len, to = 1 - (c.role === 'm' ? c.ry : c.rx) / len;
      const seen = (to - from) * len;
      if (seen < 16 * s) continue;
      const tight = e.w * 0.5, reach = 60 * s + e.w, [x0, y0, x1, y1] = bounds(b, reach);
      const box = [x0, y0, x1, y1];
      const names = cards.flatMap((q, j) => (j === e.child || j === e.father || (j < trunk && e.father === trunk - 1) || !meet(box, bounds(q, 0)) ? [] : [q]));
      const arms = limbs.flatMap((o, j) => (j === i || !meet(box, bounds(o.q, o.w * 0.5)) ? [] : [{ q: o.q, was: base[j], need: (e.w + o.w) * 0.5 + 5 * s, kin: o.father === e.father || o.child === e.father || o.father === e.child }]));
      // نصيب كل نقطة من الفسحة لا يقل عما كان في المنحنى الأصلي
      const room = b.map(([x, y]) => ({ names: names.map((q) => Math.min(tight + 6 * s, gap(x, y, q, true))), arms: arms.map((o) => Math.min(o.need, gap(x, y, o.was, false) * (o.kin ? 0.65 : 1))) }));
      const across = b.map((_, j) => {
        const [ax, ay] = b[Math.max(0, j - 1)], [bx, by] = b[Math.min(n, j + 1)], h = Math.hypot(bx - ax, by - ay) || 1;
        return [-(by - ay) / h, (bx - ax) / h];
      });
      const full = Math.min(30 * s, 6 * s + seen * 0.17);
      let best: Pt[] = b, score = -1;
      // جهتان، ثم مواضع أخرى للعقد إن ضاقت الفسحة
      for (const [turn, side] of [1, -1, 1, -1, 1, -1].entries()) {
        if (turn > 1 && score > full * 0.45) break;
        // آخر محاولتين تقبلان فسحة أضيق، ولا تصلان إلى التلامس
        const ease = (need: number, floor: number) => (turn < 4 ? need : Math.min(need, Math.max(floor, need - 4 * s))) - 0.3;
        const bends = Math.max(1, Math.min(9, Math.round(seen / (92 * s) + 0.1)));
        const knots = Array.from({ length: bends }, (_, j) => from + ((to - from) * (j + 0.5 + (rnd() - 0.5) * (bends > 1 ? 0.5 : 0.3))) / bends);
        const sway = knots.map((_, j) => side * (j % 2 ? -1 : 1) * full * (0.6 + rnd() * 0.65));
        const draw = (): Pt[] => {
          const ks = [from * 0.6, ...knots, 1 - (1 - to) * 0.6], vs = [0, ...sway, 0];
          return b.map(([x, y], j): Pt => {
            const t = j / n;
            let k = ks.findIndex((v) => v >= t);
            if (k <= 0) return [x, y];
            const u = (t - ks[k - 1]) / (ks[k] - ks[k - 1]), v = vs[k - 1] + (vs[k] - vs[k - 1]) * (u * u * (3 - 2 * u));
            return [x + across[j][0] * v, y + across[j][1] * v];
          }).map((p: Pt, j: number, all: Pt[]): Pt => {
            // تنعيم العقد: التواء خشب لا زاوية
            if (!j || j === n) return p;
            let x = 0, y = 0, sum = 0;
            for (let k = -3; k <= 3; k++) {
              const o = all[j + k], h = 4 - Math.abs(k);
              if (!o || !all[j - k]) continue;
              x += o[0] * h;
              y += o[1] * h;
              sum += h;
            }
            return [x / sum, y / sum];
          });
        };
        let q = draw(), clean = false;
        for (let step = 0; step < 12 && !clean; step++) {
          const hurt = new Set<number>();
          q.forEach(([x, y], j) => {
            const t = j / n;
            if (t < from || t > to) return;
            if (!(y > TOP - 30 && y < FLOOR && x > rimAt(y) + tight + 3 && x < W - rimAt(y) - tight - 3) || names.some((o, m) => gap(x, y, o, true) < ease(room[j].names[m], tight + 1.5)) || arms.some((o, m) => gap(x, y, o.q, false) < ease(room[j].arms[m], o.need - 4 * s))) {
              let k = 0;
              knots.forEach((v, m) => { if (Math.abs(v - t) < Math.abs(knots[k] - t)) k = m; });
              hurt.add(k);
            }
          });
          clean = !hurt.size;
          // العقدة المزاحمة تنكمش حتى تتسع لها الفسحة
          hurt.forEach((k) => (sway[k] *= step > 8 ? 0 : 0.72));
          if (!clean) q = draw();
        }
        const sum = sway.reduce((a, v) => a + Math.abs(v), 0) / bends;
        if (clean && sum > score) {
          score = sum;
          best = q;
        }
      }
      if (round === 0 || score > 0) limbs[i] = { ...e, q: best };
    }
  const out = { ...l, limbs };
  // الفحص المستقل هو الحكم: أي غصن أحدث تلامساً يعود إلى منحناه الأصلي
  for (let t = 0; t < 5; t++) {
    out.faults = inspect(out);
    const fresh = out.faults.filter((x) => !l.faults.some((o) => o.kind === x.kind && o.a === x.a && o.b === x.b));
    if (!fresh.length) break;
    const back = new Set(fresh.flatMap((x) => [x.a, x.b]));
    out.limbs = out.limbs.map((e, i) => (back.has(e.child) ? { ...e, q: base[i] } : e));
  }
  return out;
}

/** توازن التاج: الأسماء يميناً ويساراً، ونسبة الخانات الفارغة في كل جانب داخل محيط التاج */
export function balance(l: Layout) {
  const crown = l.spots.slice(l.trunk);
  const left = crown.filter((p) => p.x < CX).length;
  const ys = crown.map((p) => p.y), top = Math.min(...ys), bottom = Math.max(...ys);
  const cell = 95, gaps = [0, 0], cells = [0, 0];
  for (let y = top; y <= bottom; y += cell) {
    const row = crown.filter((p) => Math.abs(p.y - y) < cell * 0.75);
    if (!row.length) continue;
    const from = Math.min(...row.map((p) => p.x)), to = Math.max(...row.map((p) => p.x));
    for (let x = from; x <= to; x += cell) {
      const side = x < CX ? 0 : 1;
      cells[side]++;
      const full = crown.some((p) => Math.hypot(p.x - x, p.y - y) < cell * 0.75) || l.limbs.some((e) => e.q.some(([u, v]) => Math.hypot(u - x, v - y) < cell * 0.5));
      if (!full) gaps[side]++;
    }
  }
  return { left, right: crown.length - left, emptyLeft: cells[0] ? gaps[0] / cells[0] : 0, emptyRight: cells[1] ? gaps[1] / cells[1] : 0 };
}

/** أصغر خط على الورقة بالنقاط (1 نقطة = 0.353 مم) */
export const PAPERS = { a2: [420, 594], a1: [594, 841], a0: [841, 1189] } as const;
export type Paper = keyof typeof PAPERS;
export const smallest = (l: Layout, paper: Paper) => (Math.min(...l.spots.map((p) => p.font)) * PAPERS[paper][0]) / W / 0.3528;
/** أصغر مقاس يُقرأ منه أصغر اسم من مسافة قراءة لوحة معلّقة */
export const suggest = (l: Layout): Paper => (['a2', 'a1', 'a0'] as const).find((p) => smallest(l, p) >= 13) ?? 'a0';

