/**
 * رسم اللوحة من التوزيع الجاهز. الورقة عاجية دائماً حتى في الوضع الليلي.
 * الجذع واللحاء والأوراق والزوايا مأخوذة من الصورة المعتمدة من المالك، والأسماء والعلاقات من السجل وحده.
 */
import { CX, H, QR_BOX, W, jointOf, limbHalf, type Layout, type Limb, type Measure, type Medal, type Point } from './layout';

export const FONT = 'Amiri Poster';
const INK = 'rgb(35,17,12)';
const GREEN = 'rgb(9,58,42)';
const GOLD = 'rgb(163,113,24)';
const RING = ['rgb(140,95,12)', 'rgb(232,184,46)', 'rgb(255,244,176)', 'rgb(214,160,30)', 'rgb(150,102,12)', 'rgb(240,198,70)', 'rgb(255,238,150)', 'rgb(140,95,12)'];
export const BASMALA = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
export const TITLE = 'شجرة عائلة الفردان';
export const SITE = 'alfardanfamily.com';

type Art = { root: HTMLImageElement; bark: HTMLImageElement; leaves: HTMLImageElement; corner: HTMLImageElement };
/** مواضع الأغصان المورقة في leaves.webp: كل خانة مربعة، وأصل الغصن أسفل وسطها وهو متجه للأعلى */
const CELLS = 8;

let art: Promise<Art> | null = null;
export function loadArt(): Promise<Art> {
  art ??= (async () => {
    const image = async (name: string) => {
      const i = new Image();
      i.src = `/poster/${name}.webp`;
      await i.decode();
      return i;
    };
    const font = new FontFace(FONT, 'url(/poster/amiri-bold.ttf)', { weight: '700' });
    const [root, bark, leaves, corner] = await Promise.all([image('root'), image('bark'), image('leaves'), image('corner'), font.load()]);
    document.fonts.add(font);
    return { root, bark, leaves, corner };
  })();
  art.catch(() => { art = null; });
  return art;
}

const face = (size: number) => `700 ${size}px "${FONT}", Amiri, serif`;
let ruler: CanvasRenderingContext2D | null = null;
export const measure: Measure = (text, size) => {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = face(100);
  return (ruler.measureText(text).width * size) / 100;
};

export type TextRun = { text: string; x: number; y: number; size: number; color: string };

/** كل نصوص اللوحة ومواضعها، يستعملها الرسم وملف PDF معاً فلا يختلفان. */
export function texts(l: Layout, branch: string): TextRun[] {
  const runs: TextRun[] = [
    { text: TITLE, x: CX, y: 246, size: 112, color: GREEN },
    { text: branch, x: CX, y: 352, size: 40, color: GOLD },
    { text: SITE, x: CX, y: 2152, size: 37, color: GREEN },
  ];
  ruler ??= document.createElement('canvas').getContext('2d')!;
  for (const m of l.medals) {
    ruler.font = face(100);
    m.lines.forEach((text, i) => {
      const box = ruler!.measureText(text);
      // توسيط بصري يراعي النقاط والحروف النازلة
      const mid = ((box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 200) * m.size;
      const even = 0.27 * m.size;
      const shift = m.lines.length === 1 ? 0 : (i - (m.lines.length - 1) / 2) * m.size * 1.02;
      runs.push({ text, x: m.x, y: m.y + shift + (mid + even) / 2, size: m.size, color: INK });
    });
  }
  return runs;
}

const noise = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const hash = (t: string) => [...t].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1;

export type PaintOptions = { scale?: number; branch: string; qr?: HTMLCanvasElement | null; /** النصوص تُكتب متجهةً في PDF */ names?: boolean; tree?: boolean };

export async function paint(canvas: HTMLCanvasElement, l: Layout, { scale = 1, branch, qr = null, names = true, tree = true }: PaintOptions) {
  const a = await loadArt();
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.imageSmoothingQuality = 'high';
  paper(g, a);
  if (tree) {
    trunk(g, a, l);
    const extra = twigs(l);
    leaves(g, a, l, extra);
    for (const t of extra) limb(g, a.bark, t);
    // الأغصان الرفيعة أولاً والأصول بعدها، فيبدو كل فرع خارجاً من أصله
    const tip = l.medals.filter((m) => !m.owner).at(-1)?.person.id;
    for (const e of [...l.limbs].sort((x, y) => x.a - y.a)) limb(g, a.bark, e);
    crown(g, a, l, l.limbs.filter((e) => e.from === tip), scale);
    for (const m of l.medals) medal(g, m, scale);
  }
  g.direction = 'rtl';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = GREEN;
  g.font = face(43);
  g.fillText(BASMALA, CX, 124);
  if (names)
    for (const t of texts(l, branch).slice(0, tree ? undefined : 3)) {
      g.fillStyle = t.color;
      g.font = face(t.size);
      g.fillText(t.text, t.x, t.y);
    }
  if (qr) {
    g.imageSmoothingEnabled = false;
    g.drawImage(qr, QR_BOX[0], QR_BOX[1], QR_BOX[2], QR_BOX[2]);
    g.imageSmoothingEnabled = true;
  }
}

function paper(g: CanvasRenderingContext2D, a: Art) {
  g.fillStyle = 'rgb(252,246,233)';
  g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(CX, 980, 300, CX, 1100, 1500);
  v.addColorStop(0, 'rgba(255,253,246,.9)');
  v.addColorStop(1, 'rgba(240,226,196,.55)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  // حد زمردي ثم خيط ذهبي بلمعة
  g.strokeStyle = GREEN;
  g.lineWidth = 15;
  g.strokeRect(20, 20, W - 40, H - 40);
  const m = g.createLinearGradient(0, 0, W, H);
  ['rgb(150,103,20)', 'rgb(238,203,98)', 'rgb(158,109,22)', 'rgb(250,226,146)', 'rgb(150,103,20)', 'rgb(230,190,80)', 'rgb(150,103,20)'].forEach((c, i, all) => m.addColorStop(i / (all.length - 1), c));
  g.strokeStyle = m;
  g.lineWidth = 5.4;
  g.strokeRect(40.6, 40.6, W - 81.2, H - 81.2);
  const s = 197;
  for (const [x, y, sx, sy] of [[33.4, 33.4, 1, 1], [W - 33.4, 33.4, -1, 1], [33.4, H - 33.4, 1, -1], [W - 33.4, H - 33.4, -1, -1]]) {
    g.save();
    g.translate(x, y);
    g.scale(sx, sy);
    g.drawImage(a.corner, 0, 0, s, (s * a.corner.height) / a.corner.width);
    g.restore();
  }
  // فاصل العنوان
  g.fillStyle = m;
  for (const d of [-1, 1]) {
    g.beginPath();
    g.moveTo(CX + d * 52, 297);
    g.lineTo(CX + d * 345, 295.6);
    g.lineTo(CX + d * 345, 298.4);
    g.lineTo(CX + d * 52, 299.5);
    g.fill();
  }
  g.beginPath();
  g.moveTo(CX - 30, 298);
  g.lineTo(CX, 285);
  g.lineTo(CX + 30, 298);
  g.lineTo(CX, 311);
  g.fill();
}

const ROOT_W = 862;
const GROUND = 2078;

function trunk(g: CanvasRenderingContext2D, a: Art, l: Layout, from = 0) {
  const i = a.root;
  const k = i.width / ROOT_W;
  const joint = 0.56 * i.height;
  const jointY = GROUND - (i.height - joint) / k;
  g.drawImage(i, 0, joint, i.width, i.height - joint, CX - ROOT_W / 2, jointY, ROOT_W, (i.height - joint) / k);
  // الجزء الأعلى يمتد إلى حيث ينقسم الجذع أغصاناً. قبل اختيار الأغصان يعلو أكثر وينتهي بقبة
  const rise = l.limbs.length ? l.fork.y - 40 : l.fork.y + 8;
  const start = from || (l.limbs.length ? l.fork.root - 70 : rise);
  const rows = Math.ceil((jointY - rise) / 3);
  for (let r = 0; r < rows; r++) {
    const y = rise + ((jointY - rise) * r) / rows;
    if (y < start) continue;
    const dome = Math.min(1, (y - rise + 2) / 64);
    const f = l.limbs.length ? 1 : Math.min(1, 0.72 + ((y - rise) / 200) * 0.28) * Math.sqrt(1 - (1 - dome) ** 2);
    const h = (jointY - rise) / rows;
    g.drawImage(i, 0, (joint * r) / rows, i.width, joint / rows, CX - (ROOT_W / 2) * f, y, ROOT_W * f, h + 0.8);
  }
}

/** غصن بلحاء حقيقي ملفوف على المسار شريحةً شريحة. */
function limb(g: CanvasRenderingContext2D, bark: HTMLImageElement, l: Limb) {
  // عند العُقدة يمتد الأصل قليلاً ويظهر الفرع فوقه بالتدريج، فلا يبدو بينهما وصل
  const end = l.pts[l.pts.length - 1];
  const prev = l.pts[l.pts.length - 2];
  const far = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
  const soft = l.taper ? 24 : jointOf(l.from) !== l.from ? 46 : 0;
  const pts = jointOf(l.to) !== l.to ? [...l.pts, { x: end.x + ((end.x - prev.x) / far) * 34, y: end.y + ((end.y - prev.y) / far) * 34 }] : l.pts;
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = len[len.length - 1];
  const rnd = noise(hash(l.to));
  const p1 = rnd() * 6;
  const p2 = rnd() * 6;
  const flip = rnd() < 0.5 ? -1 : 1;
  let src = rnd() * bark.height;
  const at = (d: number) => {
    let i = 1;
    while (i < len.length - 1 && len[i] < d) i++;
    const t = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
    const p = pts[i - 1];
    const q = pts[i];
    // تعرّج طفيف طبيعي لا يتعدى حيّز الفحص
    const w = Math.sin((d / total) * Math.PI) * Math.min(4, limbHalf(l, d / total) * 0.28);
    const sway = w * Math.sin(d / 38 + p1);
    const a = Math.atan2(q.y - p.y, q.x - p.x);
    return { x: p.x + (q.x - p.x) * t - Math.sin(a) * sway, y: p.y + (q.y - p.y) * t + Math.cos(a) * sway, a };
  };
  const r = (d: number) => limbHalf(l, d / total) * (1 + 0.06 * Math.sin(d / 26 + p2) + 0.03 * Math.sin(d / 11 + p1)) * (l.taper ? Math.min(1, 0.8 + d / 400) : 1) * (pts === l.pts || d < total - 34 ? 1 : Math.sqrt(Math.max(0.02, 1 - ((d - total + 34) / 34) ** 2)));
  // حافة داكنة ناعمة تحت اللحاء
  g.beginPath();
  const n = Math.ceil((total - soft) / 6);
  const edge = (side: number, i: number) => {
    const d = soft + ((total - soft) * i) / n;
    const c = at(d);
    const w = r(d) + 0.9;
    g.lineTo(c.x - Math.sin(c.a) * w * side, c.y + Math.cos(c.a) * w * side);
  };
  for (let i = 0; i <= n; i++) edge(1, i);
  for (let i = n; i >= 0; i--) edge(-1, i);
  g.closePath();
  g.fillStyle = 'rgb(62,36,18)';
  g.fill();
  const step = 2.6;
  let dir = 1;
  let last = at(0).a;
  for (let d = 0; d < total; d += step) {
    const c = at(Math.min(total, d + step / 2));
    // في المنعطفات تُطال الشريحة فلا تظهر فجوات على الحافة الخارجية
    const turn = Math.abs(Math.atan2(Math.sin(c.a - last), Math.cos(c.a - last)));
    last = c.a;
    const w = r(d);
    const need = (0.62 * step * bark.width) / (2 * w);
    if (src + dir * need < 0 || src + dir * need > bark.height - need) dir = -dir;
    src = Math.max(0, Math.min(bark.height - need, src + dir * need));
    g.save();
    if (soft) g.globalAlpha = Math.min(1, d / soft);
    g.translate(c.x, c.y);
    g.rotate(c.a + Math.PI / 2);
    g.scale(flip, 1);
    const tall = step * 2.1 + 2.4 * w * turn;
    g.drawImage(bark, 0, src, bark.width, need, -w, -tall / 2, 2 * w, tall);
    g.restore();
  }
}

/** ملتقى الجذع بالأغصان: لحاء الجذع يصعد متلاشياً داخل حدود الأغصان نفسها، فيبدو الجذع هو الذي انقسم. */
function crown(g: CanvasRenderingContext2D, a: Art, l: Layout, bases: Limb[], scale: number) {
  if (!bases.length) return;
  const w = 420;
  const top = l.fork.y - 60;
  const h = l.fork.root - l.fork.y + 130;
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const k = c.getContext('2d')!;
  k.scale(scale, scale);
  k.translate(w / 2 - CX, -top);
  k.save();
  k.beginPath();
  for (const e of bases) {
    const n = e.pts.length - 1;
    const side = (d: number, i: number) => {
      const p = e.pts[Math.max(0, i - 1)];
      const q = e.pts[Math.min(n, i + 1)];
      const t = Math.atan2(q.y - p.y, q.x - p.x);
      const r = limbHalf(e, i / n) * 0.97 * Math.min(1, 0.8 + (e.pts[0].y - e.pts[i].y) / 400);
      return [e.pts[i].x - Math.sin(t) * r * d, e.pts[i].y + Math.cos(t) * r * d] as const;
    };
    for (let i = 0; i <= n; i++) k[i ? 'lineTo' : 'moveTo'](...side(1, i));
    for (let i = n; i >= 0; i--) k.lineTo(...side(-1, i));
    k.closePath();
  }
  k.rect(CX - 130, l.fork.root - 2, 260, 80);
  k.clip();
  trunk(k, a, l, l.fork.y - 39);
  k.restore();
  k.globalCompositeOperation = 'destination-in';
  const v = k.createLinearGradient(0, l.fork.y - 10, 0, l.fork.root + 40);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.7, 'rgba(0,0,0,1)');
  v.addColorStop(0.86, 'rgba(0,0,0,1)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  k.fillStyle = v;
  k.fillRect(0, top, W, h);
  g.drawImage(c, CX - w / 2, top, w, h);
}

const inMedal = (m: Medal, p: Point, pad: number) => ((p.x - m.x) / (m.w + pad)) ** 2 + ((p.y - m.y) / (m.h + pad)) ** 2 < 1;

/** غصينات مورقة بلا أسماء تملأ الفراغات، ولا تقترب من أي بطاقة أو مسار نسب. */
function twigs(l: Layout): Limb[] {
  const out: Limb[] = [];
  const rnd = noise(977);
  const named = l.medals.filter((m) => m.owner);
  const reach = named.length ? 0 : 1;
  const line = l.limbs.flatMap((e) => e.pts.filter((_, i) => i > 5 && i < e.pts.length - 4).map((p) => ({ p, r: e.a })));
  const add = (from: Point, to: Point, a: number, k: number) => {
    const mx = (from.x + to.x) / 2 + (rnd() - 0.5) * 34;
    const my = (from.y + to.y) / 2 - 16;
    const pts: Point[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push({ x: (1 - t) ** 2 * from.x + 2 * t * (1 - t) * mx + t * t * to.x, y: (1 - t) ** 2 * from.y + 2 * t * (1 - t) * my + t * t * to.y });
    }
    out.push({ from: '', to: 'twig' + k, owner: '', pts, a, b: 3 });
  };
  if (reach) {
    // لا أغصان بعد: تاج صغير مورق يبيّن أن الشجرة تنتظر الاختيار
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1) - 0.5) * 3.1;
      const R = 330 + (i % 2) * 70;
      add({ x: CX + Math.sin(t) * 30, y: l.fork.y + 42 }, { x: CX + Math.sin(t) * R, y: l.fork.y - Math.cos(t) * R * 0.95 }, 26 - Math.abs(t) * 5, i);
    }
    return out;
  }
  let k = 0;
  for (let y = 430; y < 1760; y += 58)
    for (let x = 130; x < W - 120; x += 58) {
      const q = { x: x + (rnd() - 0.5) * 30, y: y + (rnd() - 0.5) * 30 };
      if (q.x < 205 || q.x > W - 205 || q.y < 540 || q.y > 1720) continue;
      if (Math.abs(q.x - CX) < 300 && q.y > l.fork.y - 90) continue;
      if (l.medals.some((m) => inMedal(m, q, 74)) || line.some((s) => Math.hypot(s.p.x - q.x, s.p.y - q.y) < 74)) continue;
      if (out.some((t) => Math.hypot(t.pts[14].x - q.x, t.pts[14].y - q.y) < 135)) continue;
      const near = line.map((s) => ({ s, d: Math.hypot(s.p.x - q.x, s.p.y - q.y) })).sort((u, v) => u.d - v.d)[0];
      if (!near || near.d > 235) continue;
      add(near.s.p, q, Math.min(8, near.s.r * 0.5), 100 + k++);
      const pts = out[out.length - 1].pts;
      if (pts.slice(3).some((p) => l.medals.some((m) => inMedal(m, p, 8)))) out.pop();
    }
  return out;
}

function leaves(g: CanvasRenderingContext2D, a: Art, l: Layout, extra: Limb[]) {
  const rnd = noise(4211);
  const cell = a.leaves.width / 4;
  const sprig = (x: number, y: number, angle: number, size: number) => {
    const tip = { x: x + Math.sin(angle) * size * 0.86, y: y - Math.cos(angle) * size * 0.86 };
    if (tip.x < 74 || tip.x > W - 74 || tip.y < (Math.abs(tip.x - CX) < 230 ? 436 : 385) || tip.y > 1900 || (tip.y > l.fork.y && Math.abs(tip.x - CX) < 130)) return;
    const n = Math.floor(rnd() * CELLS);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(rnd() < 0.5 ? -1 : 1, 1);
    g.drawImage(a.leaves, (n % 4) * cell, Math.floor(n / 4) * cell, cell, cell, -size / 2, -size * 0.885, size, size);
    g.restore();
  };
  for (const t of extra) {
    const p = t.pts[t.pts.length - 1];
    const q = t.pts[t.pts.length - 4];
    const d = Math.atan2(p.x - q.x, q.y - p.y);
    const big = l.limbs.length ? 176 : 240;
    for (const off of [-1.05, 1.05, 0]) sprig(p.x, p.y, d * 0.75 + off, big * (off ? 0.85 : 1));
    if (big > 200) for (const i of [5, 9]) for (const s of [-1, 1]) sprig(t.pts[i].x, t.pts[i].y, d + s * 1.1, 150);
  }
  for (const e of l.limbs)
    for (const [i, side] of [[11, 1], [15, -1], [19, 1]] as const) {
      const p = e.pts[i];
      const q = e.pts[i - 2];
      if (Math.hypot(p.x - l.fork.x, p.y - l.fork.y) < 150 || l.medals.some((m) => inMedal(m, p, 0))) continue;
      sprig(p.x, p.y, Math.atan2(p.x - q.x, q.y - p.y) + side * (0.95 + rnd() * 0.3), 138 + rnd() * 34);
    }
  for (const m of l.medals) {
    if (!m.owner) continue;
    const out = Math.atan2(m.x - CX, l.fork.y + 120 - m.y);
    const leaf = !m.person.children.length;
    const set = leaf ? [-1.75, -0.95, 0, 0.95, 1.75] : [-1.9, -1.25, 1.25, 1.9];
    for (const t of set) {
      const d = out + t + (rnd() - 0.5) * 0.25;
      sprig(m.x + Math.sin(d) * m.w * 0.62, m.y - Math.cos(d) * m.h * 0.62, d, m.w * (1.62 + rnd() * 0.3));
    }
  }
}

function medal(g: CanvasRenderingContext2D, m: Medal, scale: number) {
  const { x, y, w, h } = m;
  const oval = (k: number) => {
    g.beginPath();
    g.ellipse(x, y, w - k, h - k, 0, 0, Math.PI * 2);
  };
  const t = Math.max(6.5, w * 0.094);
  const ring = (turn: number) => {
    const c = g.createConicGradient(turn, x, y);
    RING.forEach((v, i) => c.addColorStop(i / (RING.length - 1), v));
    return c;
  };
  g.save();
  g.shadowColor = 'rgba(58,30,8,.5)';
  g.shadowBlur = 13 * scale;
  g.shadowOffsetY = 6 * scale;
  oval(0);
  g.fillStyle = 'rgb(112,74,10)';
  g.fill();
  g.restore();
  oval(0.8);
  g.fillStyle = ring(-2.2);
  g.fill();
  oval(t * 0.52);
  g.fillStyle = 'rgb(128,86,12)';
  g.fill();
  oval(t * 0.6);
  g.fillStyle = ring(0.9);
  g.fill();
  oval(t);
  g.fillStyle = 'rgb(140,97,22)';
  g.fill();
  oval(t + 1.1);
  const near = !m.owner || m.owner === m.person.id;
  const f = g.createRadialGradient(x - w * 0.2, y - h * 0.35, w * 0.1, x, y, w * 1.02);
  f.addColorStop(0, 'rgb(255,254,249)');
  f.addColorStop(0.62, near ? 'rgb(253,244,217)' : 'rgb(251,246,234)');
  f.addColorStop(1, near ? 'rgb(232,212,162)' : 'rgb(228,216,190)');
  g.fillStyle = f;
  g.fill();
  // لمعة أعلى الإطار
  g.lineWidth = Math.max(1.1, t * 0.13);
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,253,235,.9)';
  g.beginPath();
  g.ellipse(x, y, w - t * 0.27, h - t * 0.27, 0, Math.PI * 1.12, Math.PI * 1.5);
  g.stroke();
}
