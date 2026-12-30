/** رسم واحد يخرج على الشاشة (Canvas) وفي ملف SVG من الوصف نفسه، فلا يختلفان. */
export type Mat = [number, number, number, number, number, number];
export type Grad = { r?: [number, number, number]; l?: [number, number, number, number]; stops: [number, string][] };
export type Op =
  | { t: 'g'; m?: Mat; clip?: string; op?: number; kids: Op[] }
  | { t: 'p'; d: string; fill?: string; stroke?: string; sw?: number; dash?: number[]; op?: number; round?: boolean }
  | { t: 'i'; src: string; x: number; y: number; w: number; h: number }
  | { t: 'w'; text: string; x: number; y: number; size: number; fill: string; halo?: string; haloWidth?: number; latin?: boolean; type?: 'title' | 'roots' };
/** اللون إما قيمة rgb أو `@اسم` لتدرّج معرّف */
export type Grads = Record<string, Grad>;

export const move = (x: number, y: number, angle = 0, sx = 1, sy = sx): Mat => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c * sx, s * sx, -s * sy, c * sy, x, y];
};
export const circle = (r: number) => `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;

export function toCanvas(g: CanvasRenderingContext2D, ops: Op[], grads: Grads, images: Record<string, CanvasImageSource>, face: string, types: Record<'title' | 'roots', string>, skip: (text: string) => boolean = () => false) {
  const made = new Map<string, CanvasGradient>();
  const paint = (c: string) => {
    if (c[0] !== '@') return c;
    let v = made.get(c);
    if (!v) {
      const q = grads[c.slice(1)];
      v = q.r ? g.createRadialGradient(q.r[0], q.r[1], 0, q.r[0], q.r[1], q.r[2]) : g.createLinearGradient(...q.l!);
      for (const [at, color] of q.stops) v.addColorStop(at, color);
      made.set(c, v);
    }
    return v;
  };
  const run = (list: Op[]) => {
    for (const o of list) {
      if (o.t === 'g') {
        g.save();
        if (o.m) g.transform(...o.m);
        if (o.op !== undefined) g.globalAlpha *= o.op;
        if (o.clip) g.clip(new Path2D(o.clip));
        run(o.kids);
        g.restore();
      } else if (o.t === 'i') g.drawImage(images[o.src], o.x, o.y, o.w, o.h);
      else if (o.t === 'p') {
        const path = new Path2D(o.d), was = g.globalAlpha;
        if (o.op !== undefined) g.globalAlpha = was * o.op;
        if (o.fill) {
          g.fillStyle = paint(o.fill);
          g.fill(path);
        }
        if (o.stroke) {
          g.strokeStyle = paint(o.stroke);
          g.lineWidth = o.sw ?? 1;
          g.lineCap = o.round ? 'round' : 'butt';
          g.setLineDash(o.dash ?? []);
          g.stroke(path);
        }
        g.globalAlpha = was;
      } else {
        g.font = `700 ${o.size}px ${o.type ? types[o.type] : face}`;
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.direction = o.latin ? 'ltr' : 'rtl';
        if (o.halo) {
          g.strokeStyle = o.halo;
          g.lineWidth = o.haloWidth ?? 1;
          g.lineJoin = 'round';
          g.setLineDash([]);
          g.strokeText(o.text, o.x, o.y);
        }
        if (o.type || !skip(o.text)) {
          g.fillStyle = paint(o.fill);
          g.fillText(o.text, o.x, o.y);
        }
      }
    }
  };
  run(ops);
}

const esc = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const num = (n: number) => String(Math.round(n * 1000) / 1000);

export function toSvg(ops: Op[], grads: Grads, files: Record<string, string>, size: Record<string, [number, number]>, font: string, types: Record<'title' | 'roots', string>, w: number, h: number, title: string) {
  let clips = 0;
  const defs: string[] = [], known = new Map<string, string>();
  const color = (c: string) => (c[0] === '@' ? `url(#${c.slice(1)})` : c);
  const run = (list: Op[]): string => list.map((o) => {
    if (o.t === 'g') {
      let clip = '';
      if (o.clip) {
        let id = known.get(o.clip);
        if (!id) {
          id = 'c' + ++clips;
          known.set(o.clip, id);
          defs.push(`<clipPath id="${id}"><path d="${o.clip}"/></clipPath>`);
        }
        clip = ` clip-path="url(#${id})"`;
      }
      return `<g${o.m ? ` transform="matrix(${o.m.map(num).join(' ')})"` : ''}${o.op !== undefined ? ` opacity="${num(o.op)}"` : ''}${clip}>${run(o.kids)}</g>`;
    }
    if (o.t === 'i') {
      const [iw, ih] = size[o.src];
      return `<use href="#i-${o.src}" transform="matrix(${num(o.w / iw)} 0 0 ${num(o.h / ih)} ${num(o.x)} ${num(o.y)})"/>`;
    }
    if (o.t === 'p') return `<path d="${o.d || 'M0 0'}" fill="${o.fill ? color(o.fill) : 'none'}"${o.stroke ? ` stroke="${color(o.stroke)}" stroke-width="${num(o.sw ?? 1)}"${o.dash ? ` stroke-dasharray="${o.dash.join(' ')}"` : ''}${o.round ? ' stroke-linecap="round"' : ''}` : ''}${o.op !== undefined ? ` opacity="${num(o.op)}"` : ''}/>`;
    return `<text x="${num(o.x)}" y="${num(o.y)}" font-size="${num(o.size)}" fill="${color(o.fill)}"${o.halo ? ` stroke="${o.halo}" stroke-width="${num(o.haloWidth ?? 1)}" stroke-linejoin="round" paint-order="stroke"` : ''}${o.latin ? ' direction="ltr"' : ''}${o.type ? ` class="${o.type}"` : ''}>${esc(o.text)}</text>`;
  }).join('');
  const body = run(ops);
  const stops = (g: Grad) => g.stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('');
  for (const [id, g] of Object.entries(grads))
    defs.push(g.r ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${g.r[0]}" cy="${g.r[1]}" r="${g.r[2]}">${stops(g)}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${g.l![0]}" y1="${g.l![1]}" x2="${g.l![2]}" y2="${g.l![3]}">${stops(g)}</linearGradient>`);
  for (const [id, href] of Object.entries(files)) defs.push(`<image id="i-${id}" href="${href}" width="${size[id][0]}" height="${size[id][1]}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" lang="ar"><title>${esc(title)}</title><style>@font-face{font-family:'Noto Naskh Arabic';src:url(${font})}@font-face{font-family:'Noto Nastaliq Urdu';src:url(${types.title})}@font-face{font-family:'El Messiri';src:url(${types.roots})}text{font-family:'Noto Naskh Arabic',serif;font-weight:700;text-anchor:middle;direction:rtl}text[direction=ltr]{direction:ltr}.title{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',serif}.roots{font-family:'El Messiri','Noto Naskh Arabic',serif}</style><defs>${defs.join('')}</defs>${body}</svg>`;
}

export type Word = { text: string; x: number; y: number; angle: number; size: number; fill: string };
/** النصوص بمواضعها النهائية على الورقة، ليكتبها ملف PDF حروفاً حقيقية. الخط الفخم يبقى مرسوماً في الصورة. */
export function words(ops: Op[], m: Mat = [1, 0, 0, 1, 0, 0]): Word[] {
  return ops.flatMap((o): Word[] => {
    if (o.t === 'g') return words(o.kids, o.m ? times(m, o.m) : m);
    if (o.t !== 'w' || o.type) return [];
    return [{ text: o.text, x: m[0] * o.x + m[2] * o.y + m[4], y: m[1] * o.x + m[3] * o.y + m[5], angle: Math.atan2(m[1], m[0]), size: o.size * Math.hypot(m[0], m[1]), fill: o.fill }];
  });
}
const times = (a: Mat, b: Mat): Mat => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
