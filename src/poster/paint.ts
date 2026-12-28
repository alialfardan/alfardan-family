/**
 * رسم اللوحة من التوزيع الجاهز. الورقة عاجية دائماً حتى في الوضع الليلي.
 * الجذع واللحاء والأوراق والزوايا مأخوذة من الصورة المعتمدة من المالك، والأسماء والعلاقات من السجل وحده.
 */
import { CX, H, QR_BOX, W, limbHalf, type Layout, type Limb, type Measure, type Medal, type Point } from './layout';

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
    // كل ورقة في الشجرة شخص. أوراق الزينة تظهر فقط قبل اختيار أي غصن
    if (!l.limbs.length) {
      const extra = twigs(l);
      leaves(g, a, l, extra);
      for (const t of extra) limb(g, a.bark, t);
    }
    // الأغصان الرفيعة أولاً والأصول بعدها، فيبدو كل فرع خارجاً من أصله
    const tip = l.medals.filter((m) => !m.owner).at(-1)?.person.id;
    for (const e of [...l.limbs].sort((x, y) => x.a - y.a)) limb(g, a.bark, e, e.from === tip);
    crown(g, a, l, scale);
    for (const m of l.medals) if (m.leaf) leaf(g, m, scale);
    for (const m of l.medals) if (!m.leaf) medal(g, m, scale);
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

function trunk(g: CanvasRenderingContext2D, a: Art, l: Layout) {
  const i = a.root;
  const k = i.width / ROOT_W;
  const joint = 0.56 * i.height;
  const jointY = GROUND - (i.height - joint) / k;
  g.drawImage(i, 0, joint, i.width, i.height - joint, CX - ROOT_W / 2, jointY, ROOT_W, (i.height - joint) / k);
  // الجزء الأعلى يمتد إلى موضع التفرّع ويضيق بلطف قبله
  const top = l.fork.y + 8;
  const rows = Math.ceil((jointY - top) / 3);
  for (let r = 0; r < rows; r++) {
    const y = top + ((jointY - top) * r) / rows;
    const dome = Math.min(1, (y - top + 2) / 64);
    const f = Math.min(1, 0.72 + ((y - top) / 200) * 0.28) * Math.sqrt(1 - (1 - dome) ** 2);
    const h = (jointY - top) / rows;
    g.drawImage(i, 0, (joint * r) / rows, i.width, joint / rows, CX - (ROOT_W / 2) * f, y, ROOT_W * f, h + 0.8);
  }
}

/** غصن بلحاء حقيقي ملفوف على المسار شريحةً شريحة. */
function limb(g: CanvasRenderingContext2D, bark: HTMLImageElement, l: Limb, base = false) {
  const pts = l.pts;
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = len[len.length - 1];
  // الميل عند كل نقطة ثم بينها بالتدريج، فينعطف اللحاء بنعومة بلا كسور
  const angles: number[] = [];
  pts.forEach((_, i) => {
    const p = pts[Math.max(0, i - 1)];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    let v = Math.atan2(q.y - p.y, q.x - p.x);
    if (i) while (Math.abs(v - angles[i - 1]) > Math.PI) v += v < angles[i - 1] ? 2 * Math.PI : -2 * Math.PI;
    angles.push(v);
  });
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
    const a = angles[i - 1] + (angles[i] - angles[i - 1]) * t;
    return { x: p.x + (q.x - p.x) * t - Math.sin(a) * sway, y: p.y + (q.y - p.y) * t + Math.cos(a) * sway, a };
  };
  const r = (d: number) => limbHalf(l, d / total) * (1 + 0.06 * Math.sin(d / 26 + p2) + 0.03 * Math.sin(d / 11 + p1)) * (base ? Math.min(1, 0.45 + d / 150) : 1);
  // حافة داكنة ناعمة تحت اللحاء
  g.beginPath();
  const n = Math.ceil(total / 6);
  const edge = (side: number, i: number) => {
    const d = (total * i) / n;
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
    g.translate(c.x, c.y);
    g.rotate(c.a + Math.PI / 2);
    g.scale(flip, 1);
    const tall = step * 2.1 + 2.4 * w * turn;
    g.drawImage(bark, 0, src, bark.width, need, -w, -tall / 2, 2 * w, tall);
    g.restore();
  }
}

/** موضع التفرّع: لحاء الجذع يتلاشى صاعداً فوق بدايات الأغصان، فتبدو نابعة منه بلا قطع ولا عقدة. */
function crown(g: CanvasRenderingContext2D, a: Art, l: Layout, scale: number) {
  if (!l.fork) return;
  const w = 260;
  const top = l.fork.y - 20;
  const h = 210;
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const k = c.getContext('2d')!;
  k.scale(scale, scale);
  k.translate(w / 2 - CX, -top);
  trunk(k, a, l);
  k.globalCompositeOperation = 'destination-in';
  const v = k.createLinearGradient(0, top + 46, 0, top + h);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.62, 'rgba(0,0,0,1)');
  v.addColorStop(0.9, 'rgba(0,0,0,1)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  k.fillStyle = v;
  k.fillRect(0, top, W, h);
  g.drawImage(c, CX - w / 2, top, w, h);
}

const inMedal = (m: Medal, p: Point, pad: number) => ((p.x - m.x) / (m.w + pad)) ** 2 + ((p.y - m.y) / (m.h + pad)) ** 2 < 1;

/** تاج صغير مورق يبيّن أن الشجرة تنتظر الاختيار، ولا يُرسم بعد اختيار أول غصن. */
function twigs(l: Layout): Limb[] {
  const rnd = noise(977);
  const n = 7;
  return Array.from({ length: n }, (_, k) => {
    const t = (k / (n - 1) - 0.5) * 3.1;
    const R = 330 + (k % 2) * 70;
    const from = { x: CX + Math.sin(t) * 30, y: l.fork.y + 42 };
    const to = { x: CX + Math.sin(t) * R, y: l.fork.y - Math.cos(t) * R * 0.95 };
    const mx = (from.x + to.x) / 2 + (rnd() - 0.5) * 34;
    const my = (from.y + to.y) / 2 - 16;
    const pts: Point[] = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      pts.push({ x: (1 - u) ** 2 * from.x + 2 * u * (1 - u) * mx + u * u * to.x, y: (1 - u) ** 2 * from.y + 2 * u * (1 - u) * my + u * u * to.y });
    }
    return { from: '', to: 'twig' + k, owner: '', pts, a: 26 - Math.abs(t) * 5, b: 3 };
  });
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
    const big = 240;
    for (const off of [-1.05, 1.05, 0]) sprig(p.x, p.y, d * 0.75 + off, big * (off ? 0.85 : 1));
    for (const i of [5, 9]) for (const s of [-1, 1]) sprig(t.pts[i].x, t.pts[i].y, d + s * 1.1, 150);
  }
}

const GREENS = [
  ['rgb(206,222,112)', 'rgb(160,190,62)', 'rgb(92,128,28)'],
  ['rgb(190,214,104)', 'rgb(142,180,60)', 'rgb(74,116,30)'],
  ['rgb(216,224,118)', 'rgb(176,196,64)', 'rgb(108,134,28)'],
];

/** ورقة تحمل اسماً: قاعدتها عند نهاية الغصن، وعرقها الأوسط على امتداده. */
function leaf(g: CanvasRenderingContext2D, m: Medal, scale: number) {
  const { tilt, side } = m.leaf!;
  const [light, mid, dark] = GREENS[hash(m.person.id) % GREENS.length];
  const w = m.w * 1.06;
  const h = m.h * 1.04;
  const shape = () => {
    g.beginPath();
    g.moveTo(-w, 0);
    g.bezierCurveTo(-w * 0.86, -h * 0.72, -w * 0.4, -h * 1.12, w * 0.12, -h * 1.0);
    g.bezierCurveTo(w * 0.6, -h * 0.88, w * 0.86, -h * 0.42, w * 1.13, h * 0.04);
    g.bezierCurveTo(w * 0.82, h * 0.52, w * 0.52, h * 0.98, w * 0.02, h * 1.0);
    g.bezierCurveTo(-w * 0.48, h * 1.02, -w * 0.88, h * 0.64, -w, 0);
    g.closePath();
  };
  g.save();
  g.translate(m.x, m.y);
  g.rotate(tilt);
  g.scale(side, 1);
  g.save();
  g.shadowColor = 'rgba(40,46,10,.42)';
  g.shadowBlur = 11 * scale;
  g.shadowOffsetY = 5 * scale;
  shape();
  g.fillStyle = dark;
  g.fill();
  g.restore();
  const f = g.createRadialGradient(-w * 0.1, -h * 0.25, w * 0.1, 0, 0, w * 1.12);
  f.addColorStop(0, light);
  f.addColorStop(0.6, mid);
  f.addColorStop(1, dark);
  shape();
  g.fillStyle = f;
  g.fill();
  g.save();
  g.clip();
  // نصف أفتح من نصف، ثم العروق خفيفة تحت الاسم
  g.fillStyle = 'rgba(255,255,220,.13)';
  g.beginPath();
  g.moveTo(-w, 0);
  g.quadraticCurveTo(0, -h * 0.1, w * 1.13, h * 0.04);
  g.lineTo(w * 1.13, -h * 1.2);
  g.lineTo(-w, -h * 1.2);
  g.fill();
  g.lineCap = 'round';
  const vein = (width: number, alpha: number) => {
    g.lineWidth = width;
    g.strokeStyle = `rgba(74,104,20,${alpha})`;
    g.stroke();
  };
  g.beginPath();
  g.moveTo(-w, 0);
  g.quadraticCurveTo(0, -h * 0.1, w * 1.13, h * 0.04);
  vein(Math.max(1.6, w * 0.026), 0.42);
  for (const up of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const x = -w * 0.72 + k * w * 0.34;
      g.beginPath();
      g.moveTo(x, -h * 0.05);
      g.quadraticCurveTo(x + w * 0.2, up * h * 0.42, x + w * 0.42, up * h * 0.98);
      vein(Math.max(1, w * 0.014), 0.26);
    }
  g.restore();
  shape();
  g.lineWidth = Math.max(1.4, w * 0.02);
  g.strokeStyle = 'rgba(66,92,18,.75)';
  g.stroke();
  g.restore();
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
