/**
 * لوحة المجلس كما اعتمدها المالك: الإطار والخامات والميداليات والأوراق ومفتاح الرموز.
 * الألوان والخامات من حزمة التصميم المعتمدة، وثابتة في الوضعين النهاري والليلي.
 */
import { circle, move, type Grads, type Op } from './ink';
import { CX, H, TEXT, W, type Layout, type Limb, type Spot } from './layout';

const INK = 'rgb(37,24,15)', INK_TITLE = 'rgb(15,60,45)', GILT = 'rgb(196,146,56)';
const RIM: [number, string][] = [[0, 'rgb(128,81,20)'], [0.18, 'rgb(220,165,56)'], [0.28, 'rgb(255,248,187)'], [0.5, 'rgb(169,105,18)'], [0.68, 'rgb(255,232,135)'], [0.82, 'rgb(177,122,21)'], [1, 'rgb(105,64,17)']];
const PEARL: [number, string][] = [[0, 'rgb(255,254,250)'], [0.7, 'rgb(255,246,218)'], [0.95, 'rgb(243,211,150)'], [1, 'rgb(195,143,72)']];
export const GRADS: Grads = {
  rim: { l: [-56, -56, 14.6, 56], stops: RIM },
  rimPlate: { l: [-119, -46, 31, 46], stops: RIM },
  pearl: { r: [-6.1, -18.3, 75.2], stops: PEARL },
  pearlUnit: { r: [0.44, 0.32, 0.74], stops: PEARL },
  amber: { r: [-5.1, -22.3, 86.4], stops: [[0, 'rgb(255,232,142)'], [0.77, 'rgb(240,183,63)'], [1, 'rgb(185,119,22)']] },
  shadow: { r: [0, 0, 1], stops: [[0, 'rgba(83,51,19,.5)'], [0.74, 'rgba(99,55,18,.33)'], [1, 'rgba(82,49,21,0)']] },
  leafShade: { r: [0, 0, 1], stops: [[0, 'rgba(7,52,11,.68)'], [1, 'rgba(6,56,12,0)']] },
  glaze: { l: [-56, -70, 56, 61], stops: [[0, 'rgba(255,249,190,.38)'], [0.46, 'rgba(255,255,255,0)'], [1, 'rgba(59,29,6,.22)']] },
  letter: { l: [0, 214, 0, 284], stops: [[0, 'rgb(41,99,69)'], [0.45, 'rgb(18,67,50)'], [1, 'rgb(6,43,32)']] },
};
const PLATE = 'M-87 -35Q-90 -46 -64 -46H64Q90 -46 87 -35Q118 -31 119 0Q118 31 87 35Q90 46 64 46H-64Q-90 46 -87 35Q-118 31 -119 0Q-118 -31 -87 -35Z';
const BLADE = 'M0 -86C-18 -60 -69 -45 -70 -3Q-70 39 0 69Q70 39 70 -3C69 -45 18 -60 0 -86Z';
const SEAL: Op[] = [
  { t: 'p', d: circle(53.8), stroke: 'rgb(255,249,207)', sw: 1.9, dash: [1, 3.22], round: true },
  { t: 'p', d: circle(49.5), stroke: 'rgb(155,100,29)', sw: 0.8 },
  { t: 'p', d: 'M0 -45L5 -39L0 -33L-5 -39ZM0 45L5 39L0 33L-5 39Z', fill: '@rim' },
  { t: 'p', d: 'M-23 -34Q-13 -40 -6 -39M6 -39Q13 -40 23 -34M-23 34Q-13 40 -6 39M6 39Q13 40 23 34', stroke: 'rgb(162,105,33)', sw: 1.15 },
];
const shade = (rx: number, ry: number, y = 6): Op => ({ t: 'g', m: [rx, 0, 0, ry, 0, y], kids: [{ t: 'p', d: circle(1), fill: '@shadow' }] });

const medal = (dead: boolean): Op[] => [
  shade(66, 67, 5),
  { t: 'p', d: circle(56), fill: '@rim', stroke: 'rgb(134,81,20)', sw: 1.6 },
  { t: 'p', d: circle(50.8), fill: dead ? '@amber' : '@pearl', stroke: 'rgb(255,242,181)', sw: 1.4 },
  { t: 'p', d: circle(46.8), stroke: 'rgb(175,121,31)', sw: 1.2 },
  ...SEAL,
];
const plate = (detail = true): Op[] => [
  shade(138, 64, 7),
  { t: 'g', clip: PLATE, kids: [{ t: 'g', m: [238, 0, 0, 92, -119, -46], kids: [{ t: 'p', d: 'M0 0H1V1H0Z', fill: '@pearlUnit' }] }] },
  { t: 'p', d: PLATE, stroke: 'rgb(104,62,15)', sw: 10 },
  { t: 'p', d: PLATE, stroke: '@rimPlate', sw: 8 },
  { t: 'g', m: move(0, 0, 0, 0.93, 0.83), kids: [{ t: 'p', d: PLATE, stroke: 'rgb(192,153,77)', sw: 1.7 }] },
  ...(detail ? [{ t: 'p', fill: '@rimPlate', d: 'M-111 0l9 -7 9 7-9 7ZM111 0l-9 -7-9 7 9 7ZM-28 -35Q0 -31 28 -35L0 -28ZM-28 35Q0 31 28 35L0 28Z' } as Op] : []),
];
const blade = (): Op[] => [
  shade(84, 85),
  {
    t: 'g', clip: BLADE, kids: [
      { t: 'i', src: 'leaf', x: -78, y: -92, w: 156, h: 174 },
      { t: 'g', m: [62, 0, 0, 72, 0, 0], kids: [{ t: 'p', d: circle(1), fill: '@leafShade' }] },
      { t: 'p', d: 'M-70 -86H70V74H-70Z', fill: '@glaze' },
    ],
  },
];

const random = (seed: number) => {
  let s = seed * 7919 + 218;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** غصن خشبي حقيقي: لحاء وألياف وضوء وظل، يرقّ من الأصل إلى الطرف */
function wood(e: Limb): Op {
  const rnd = random(e.child), r = e.w * 0.5, c = e.c;
  const len = Math.hypot(c[6] - c[0], c[7] - c[1]), pts = e.q, n = pts.length - 1, phase = rnd() * 6;
  const s = pts.map(([x, y], i) => {
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n, i + 1)], a = Math.atan2(by - ay, bx - ax), t = i / n, l = t * len;
    const size = r * (1.18 - 0.5 * t + 0.055 * Math.sin(l / 17 + phase) + 0.055 * rnd());
    return { x, y, ux: -Math.sin(a) * size, uy: Math.cos(a) * size, off: 0.07 * Math.sin(phase + l / 21) + 0.04 * Math.sin(l / 9) };
  });
  const at = (u: (typeof s)[0], k: number) => f1(u.x + (k + u.off) * u.ux) + ' ' + f1(u.y + (k + u.off) * u.uy);
  const back = [...s].reverse();
  const strip = (v: number, w: number) => 'M' + s.map((u) => at(u, v)).join('L') + 'L' + back.map((u) => at(u, w)).join('L') + 'Z';
  const angle = Math.atan2(c[7] - c[1], c[6] - c[0]) + Math.PI / 2;
  const half = Math.max(...s.map((v) => Math.abs((v.x - c[0]) * (c[7] - c[1]) - (v.y - c[1]) * (c[6] - c[0])) / len)) + 1.5 * r;
  const fibers: Op[] = [];
  for (let j = 0; j < Math.ceil(r * 1.6); j++) {
    const v = rnd() * 1.76 - 0.88, p = rnd() * 6.28;
    fibers.push({ t: 'p', d: 'M' + s.map((u, i) => at(u, v + 0.07 * Math.sin(p + i * 0.72) + 0.06 * (rnd() - 0.5))).join('L'), stroke: j % 3 ? 'rgb(54,23,0)' : 'rgb(255,224,160)', sw: 0.4 + rnd() * r * 0.115, dash: [Math.round(9 + rnd() * 50), 3], op: (0.22 + 0.47 * rnd()) * 0.52 });
  }
  return {
    t: 'g', kids: [
      { t: 'p', d: strip(-1, 1), fill: 'rgb(66,35,14)' },
      { t: 'g', clip: strip(-0.96, 0.96), kids: [{ t: 'g', m: move(c[0], c[1], angle), kids: [{ t: 'i', src: 'bark', x: -half * 1.54, y: -len * 1.05, w: half * 3.08, h: len * 1.1 }] }] },
      { t: 'p', d: strip(-0.73, -0.39), fill: 'rgba(255,224,172,.2)' },
      { t: 'p', d: strip(0.49, 0.97), fill: 'rgba(35,15,4,.3)' },
      ...fibers,
    ],
  };
}

/** غصينات الزينة: خلف كل شيء، ولا توضع حيث تزاحم اسماً */
function sprigs(l: Layout): Op[] {
  const out: Op[] = [];
  const put = (x: number, y: number, a: number, len: number, flip = 1, wide = 1) => out.push({ t: 'g', m: move(x, y, (a * Math.PI) / 180, (wide * flip * len) / 150, len / 150), kids: [{ t: 'i', src: 'sprig', x: -47, y: -150, w: 100, h: 150 }] });
  const low = l.trunk > 1 ? 0.8 : 1;
  for (const side of [1, -1]) for (const [x, y, a, len] of [[653, 1461, -63, 111], [673, 1583, -68, 128], [674, 1677, -40, 94], [670, 1521, -50, 80]]) put(side === 1 ? x : W - x, y, a * side, len * low, side, 0.87);
  const art = Math.min(1, Math.sqrt(119 / l.spots.length)) * Math.min(1.05, l.scale * 1.1);
  const taken: [number, number][] = [];
  const clear = (x: number, y: number, a: number, len: number) => {
    // نقاط على محور الغصين تبتعد عن الأسماء
    let hits = 0;
    for (const [u, v] of taken) if (Math.hypot(x + Math.sin(a) * len * 0.55 - u, y - Math.cos(a) * len * 0.55 - v) < 58 * art) return 9;
    for (const t of [0.35, 0.65, 0.95]) {
      const u = x + Math.sin(a) * len * t, v = y - Math.cos(a) * len * t;
      if (u < 105 || u > W - 105 || v < 312) return 9;
      for (const p of l.spots) if (Math.hypot(p.x - u, p.y - v) < Math.max(p.rx, p.ry * 0.8) + len * 0.13) hits++;
    }
    return hits;
  };
  for (const e of l.limbs) {
    const pts = Array.from({ length: 21 }, (_, j) => e.q[Math.round((j / 20) * (e.q.length - 1))]), len = Math.hypot(e.c[6] - e.c[0], e.c[7] - e.c[1]);
    if (len < 60 * l.scale) continue;
    const spots = len > 200 ? [0.3, 0.46, 0.62, 0.76] : len > 110 ? [0.42, 0.66] : [0.5];
    spots.forEach((t, j) => {
      const i = Math.round(t * 20), [x, y] = pts[i], [u, v] = pts[i + 1], dir = Math.atan2(u - x, y - v);
      let best: [number, number, number] | null = null;
      for (const side of (e.child + j) % 2 ? [1, -1] : [-1, 1])
        for (const lean of [0.9, 0.65, 1.15])
          for (const size of [112, 84]) {
            const h = clear(x, y, dir + side * lean, size * art);
            if (h <= (size === 112 ? 0 : 1) && (!best || h < best[2])) best = [side, lean, h + (size === 84 ? 0.5 : 0)];
          }
      if (best) taken.push([x + Math.sin(dir + best[0] * best[1]) * 58 * art, y - Math.cos(dir + best[0] * best[1]) * 58 * art]);
      if (best) put(x, y, ((dir + best[0] * best[1]) * 180) / Math.PI, (best[2] % 1 ? 84 : 112) * art, best[0], 0.89);
    });
  }
  return out;
}

type Label = { text: string; x: number; y: number; angle: number; size: number; fill: string; halo?: string; haloWidth?: number };
/** نص الاسم ومحوره. الكتابة على الورقة بطولها ولا تنقلب رأساً على عقب. */
function label(p: Spot, name: string): Label {
  if (p.role !== 'm') return { text: name, x: p.x, y: p.y, angle: 0, size: p.font, fill: INK };
  const tilt = ((((p.angle * 180) / Math.PI + 360) % 180) - 90) * (Math.PI / 180);
  return { text: name, x: p.x, y: p.y, angle: tilt, size: p.font, fill: 'rgb(255,252,237)', halo: 'rgb(23,54,8)', haloWidth: p.font * 0.06 };
}
const drop = (l: Label) => l.size * (l.angle || l.halo ? 0.3 : 0.31);

/** `roots` الأجداد فوق أصل الشجرة، و`faces` صورة تحل محل اسم الأب في ميداليته */
export type Look = { title: string; roots: string; names: string[]; dead: boolean[]; faces?: (HTMLImageElement | null)[]; qr?: { d: string; n: number } | null };
const digits = (n: number) => n.toLocaleString('ar-BH', { useGrouping: false });

/** ميدالية فيها صورة: دائرة كاملة لا تتعدّى موضع الاسم، وإطارها يحفظ لون الأب المتوفّى */
const portrait = (i: number, face: HTMLImageElement, dead: boolean): Op[] => {
  const k = 95 / Math.min(face.naturalWidth, face.naturalHeight), w = face.naturalWidth * k, h = face.naturalHeight * k;
  return [
    shade(66, 67, 5),
    { t: 'p', d: circle(56), fill: '@rim', stroke: 'rgb(134,81,20)', sw: 1.6 },
    { t: 'p', d: circle(52), fill: dead ? '@amber' : '@pearl', stroke: 'rgb(255,242,181)', sw: 1.2 },
    { t: 'g', clip: circle(47), kids: [{ t: 'i', src: 'face' + i, x: -w / 2, y: -47.5 - (h - 95) * 0.2, w, h }] },
    { t: 'p', d: circle(47), stroke: 'rgb(155,100,29)', sw: 1.4 },
  ];
};

function member(l: Layout, i: number, look: Look): Op {
  const face = l.spots[i].role === 'p' && look.faces?.[i];
  if (face) return { t: 'g', m: move(l.spots[i].x, l.spots[i].y, 0, l.spots[i].ry / 56), kids: portrait(i, face, look.dead[i]) };
  const p = l.spots[i], t = label(p, look.names[i]);
  const text: Op = { t: 'w', text: t.text, x: 0, y: drop(t), size: t.size, fill: t.fill, halo: t.halo, haloWidth: t.haloWidth };
  const shape: Op =
    p.role === 'a' ? { t: 'g', m: move(p.x, p.y, 0, 0.81 * l.plate), kids: plate() }
    : p.role === 'p' ? { t: 'g', m: move(p.x, p.y, 0, p.rx / 56, p.ry / 56), kids: medal(look.dead[i]) }
    : { t: 'g', m: move(p.x, p.y, p.angle, p.rx / 70, p.ry / 77.5), kids: [{ t: 'g', m: move(0, 8.5), kids: blade() }] };
  return { t: 'g', kids: [shape, { t: 'g', m: move(p.x, p.y, t.angle), kids: [text] }] };
}

/** الأغصان السميكة فوق الرفيعة عند الأصل، فيبدو كل فرع خارجاً من أبيه */
const layers = (limbs: Limb[]) => [...limbs].sort((a, b) => a.w - b.w);

/** الشجرة وحدها لمن في القائمة: تُستعمل لإضاءة مسار النسب في المعاينة */
export function trail(l: Layout, look: Look, ids: Set<number>): Op[] {
  return [...layers(l.limbs.filter((e) => ids.has(e.child))).map(wood), ...l.spots.flatMap((_, i) => (ids.has(i) ? [member(l, i, look)] : []))];
}

export function scene(l: Layout, look: Look, width: { title: number; up: number; down: number; roots: number }): Op[] {
  const ops: Op[] = [];
  const text = (t: string, x: number, y: number, size: number, fill: string, latin = false) => ops.push({ t: 'w', text: t, x, y, size, fill, latin });
  ops.push({ t: 'i', src: 'frame', x: 0, y: 0, w: W, h: H }, { t: 'i', src: 'logo', x: 631, y: 57, w: 138, h: 138 });
  // بين الشعار وأعلى الشجرة مهما علا الحرف أو نزل
  const size = Math.min(62, (650 * TEXT) / width.title, (106 * TEXT) / (width.up + width.down));
  ops.push({ t: 'w', text: look.title, x: CX, y: 254 + (size * (width.up - width.down)) / TEXT / 2, size, fill: '@letter', halo: GILT, haloWidth: size * 0.045, type: 'title' });
  for (const side of [1, -1])
    ops.push({ t: 'g', m: [0.42 * side, 0, 0, 0.42, side === 1 ? 284 : 1116, 260], kids: [
      { t: 'p', d: 'M0 0Q80 -2 145 0Q80 2 0 0', fill: 'rgb(174,120,41)' },
      { t: 'p', d: 'M140 0l13 -6 13 6-13 6ZM153 0Q123 -17 122 -9Q131 -3 153 0M153 0Q123 17 122 9Q131 3 153 0', fill: 'rgb(177,122,21)' },
    ] });
  ops.push(...sprigs(l));
  ops.push({ t: 'i', src: 'root', x: 384, y: l.base - 11, w: 632, h: 1849 - l.base });
  ops.push(...layers(l.limbs).map(wood));
  l.spots.forEach((p, i) => p.role !== 'a' && ops.push(member(l, i, look)));
  l.spots.forEach((p, i) => p.role === 'a' && ops.push(member(l, i, look)));
  // ركن الأسماء وركن الآباء
  for (const x of [1152, 248]) {
    ops.push({ t: 'p', d: `M${x - 118} 1600Q${x - 60} 1597 ${x - 20} 1600Q${x - 60} 1603 ${x - 118} 1600ZM${x + 118} 1600Q${x + 60} 1597 ${x + 20} 1600Q${x + 60} 1603 ${x + 118} 1600ZM${x} 1591l9 9-9 9-9-9Z`, fill: 'rgb(177,122,21)' });
  }
  const fancy = (t: string, x: number, y: number, size: number) => ops.push({ t: 'w', text: t, x, y, size, fill: INK_TITLE, type: 'roots' });
  for (const [x, dead, t] of [[1214, false, 'أب'], [1090, true, 'أب متوفّى']] as const) {
    ops.push({ t: 'g', m: move(x, 1668, 0, 0.62), kids: medal(dead) });
    fancy(t, x, 1743, 33);
  }
  if (look.qr) ops.push({ t: 'g', m: move(173, 1622, 0, 1), kids: [{ t: 'p', d: 'M0 0H150V150H0Z', fill: 'rgb(255,255,255)' }, { t: 'g', m: move(0, 0, 0, 150 / look.qr.n), kids: [{ t: 'p', d: look.qr.d, fill: 'rgb(6,62,44)' }] }] });
  else {
    fancy(digits(l.spots.length), 248, 1692, 78);
    fancy(noun(l.spots.length), 248, 1743, 36);
  }
  if (look.roots) ops.push({ t: 'w', text: look.roots, x: CX, y: 1871, size: Math.min(36, (640 * TEXT) / width.roots), fill: INK_TITLE, type: 'roots' });
  text('alfardanfamily.com', CX, 1907, 22, 'rgb(24,65,52)', true);
  return ops;
}
const noun = (n: number) => (n % 100 > 2 && n % 100 < 11 ? 'أسماء' : n % 100 < 3 ? 'اسم' : 'اسماً');
