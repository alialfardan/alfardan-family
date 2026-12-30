/**
 * رسم الشجرة المصوّرة على لوحة واحدة: التاج والجذع واللوحات والورود، والكاميرا، ورحلة النسب.
 * يقرأ فقط. الوردة تحمل اسمها فقط (ولا تصل إلى هنا أصلاً لغير أفراد العائلة)، بلا معرّف ولا صورة، ولا تُضغط. وصور الرجال من صور الشجرة نفسها، وتُطلب لمن يظهر على الشاشة وحده.
 */
import { face } from '../poster/faces';
import { plaqueY, type Placed } from './layout';

/** id فارغ للوردة */
export type Leaf = { id: string; name: string; father: number; rose: boolean; photo: string | null };
export type Scene = { leaves: Leaf[]; stem: number; at: Placed };
type Node = { i: number; name: string; id: string; f: number; x: number; y: number; r: number; w: number; g: number; rose: boolean; photo: string | null; kids: Node[]; c: number[]; dir: [number, number]; box: number[]; kind: 'gold' | 'deep' | 'coral' | 'leaf' | 'rose' };
type Cam = { x: number; y: number; s: number };
type Stop = { name: string; len: number; node: Node };
type Run = { to: Node; pts: number[][]; stops: Stop[]; L: number; t0: number; ms: number; len: number; done: number; step: number; fam: Set<Node>; cx: number; cy: number };
export type Calls = { steps: (names: string[]) => void; step: (i: number) => void; arrive: (id: string) => void; pick: (id: string) => void; far: (whole: boolean) => void };

const TOP = -150, TW = 3300, TH = 1560, GROUND = TOP + TH * 0.955, WHOLE = 0.42;
const FONT = '"Majlis Poster", "Noto Naskh Arabic", serif';
const GOLD_RIM = ['rgb(255,243,192)', 'rgb(217,165,58)', 'rgb(141,95,18)', 'rgb(243,210,124)', 'rgb(168,116,25)'];
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

type Art = { root: HTMLCanvasElement; bark: HTMLCanvasElement; sprites: Record<Node['kind'], HTMLCanvasElement> };
let art: Promise<Art> | null = null;
const paper = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  return c;
};
export function loadCrownArt(): Promise<Art> {
  art ??= (async () => {
    const open = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
    const font = new FontFace('Majlis Poster', 'url(/poster/majlis.ttf)', { weight: '700' });
    const [root, bark, leaf] = await Promise.all([open('/crown/root.webp'), open('/poster/bark.webp'), open('/poster/leaf.webp'), font.load().then((f) => document.fonts.add(f))]);
    const disc = (a: string, b: string, c: string) => paper(320, 320, (g) => {
      g.translate(160, 160);
      g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
      let q = g.createLinearGradient(-130, -130, 130, 130);
      GOLD_RIM.forEach((x, i) => q.addColorStop(i / 4, x));
      g.fillStyle = q; g.beginPath(); g.arc(0, 0, 140, 0, 7); g.fill();
      g.shadowColor = 'transparent';
      q = g.createRadialGradient(-45, -60, 8, 0, 0, 132);
      q.addColorStop(0, a); q.addColorStop(0.6, b); q.addColorStop(1, c);
      g.fillStyle = q; g.beginPath(); g.arc(0, 0, 124, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,240,190,.5)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 113, 0, 7); g.stroke();
    });
    const rose = paper(200, 200, (g) => {
      g.translate(100, 100);
      g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 8;
      for (const [n, far, r, a, b] of [[6, 52, 37, 'rgb(255,208,228)', 'rgb(224,99,159)'], [6, 30, 28, 'rgb(255,220,234)', 'rgb(233,127,178)']] as const)
        for (let i = 0; i < n; i++) {
          const t = (i / n) * 6.283 + (far < 40 ? 0.5 : 0), x = Math.cos(t) * far, y = Math.sin(t) * far, q = g.createRadialGradient(x * 1.3, y * 1.3, 2, x, y, r);
          q.addColorStop(0, a); q.addColorStop(1, b);
          g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        }
      g.shadowColor = 'transparent';
      const q = g.createRadialGradient(-4, -4, 1, 0, 0, 16);
      q.addColorStop(0, 'rgb(255,242,176)'); q.addColorStop(1, 'rgb(217,154,43)');
      g.fillStyle = q; g.beginPath(); g.arc(0, 0, 15, 0, 7); g.fill();
    });
    return {
      // أعلى الجذع يذوب في الأغصان
      root: paper(1600, 1600, (g) => {
        g.drawImage(root, 0, 0);
        g.globalCompositeOperation = 'destination-in';
        const q = g.createLinearGradient(0, 0, 0, 170);
        q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgb(0,0,0)');
        g.fillStyle = q; g.fillRect(0, 0, 1600, 1600);
      }),
      bark: paper(400, 600, (g) => {
        g.drawImage(bark, 0, 0, 400, 600);
        g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgb(255,205,150)'; g.fillRect(0, 0, 400, 600);
        g.globalCompositeOperation = 'screen'; g.fillStyle = 'rgb(48,26,10)'; g.fillRect(0, 0, 400, 600);
      }),
      sprites: {
        gold: disc('rgb(255,240,181)', 'rgb(237,192,83)', 'rgb(176,122,28)'),
        deep: disc('rgb(47,107,74)', 'rgb(23,64,44)', 'rgb(11,37,25)'),
        coral: disc('rgb(235,163,148)', 'rgb(201,111,99)', 'rgb(143,68,60)'),
        leaf: paper(200, 237, (g) => g.drawImage(leaf, 0, 0, 200, 237)),
        rose,
      },
    };
  })();
  art.catch(() => { art = null; });
  return art;
}

const curve = (c: number[], t: number) => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
};
const thick = (p: Node) => (p.g === 1 && !p.rose ? Math.max(120, Math.min(250, 9 * Math.sqrt(p.w))) : Math.max(9, Math.min(170, 7.2 * Math.sqrt(p.w))));

export function mountCrown(canvas: HTMLCanvasElement, map: HTMLCanvasElement | null, art: Art, call: Calls) {
  const g = canvas.getContext('2d')!;
  let P: Node[] = [], stem = 0, top = -4000, side = 2200;
  let VW = 1, VH = 1, D = 1, frame = 0, dirty = true, dead = false, wide = true, padTop = 100, padBottom = 20;
  let cam: Cam = { x: 0, y: 0, s: 0.15 };
  let tween: { a: Cam; b: Cam; t: number; ms: number } | null = null;
  let run: Run | null = null, lit: Node | null = null, whole: HTMLCanvasElement | null = null, box = [0, 0, 1, 1];
  const bark = g.createPattern(art.bark, 'repeat')!;
  bark.setTransform(new DOMMatrix().scale(0.62));
  const root = () => P[stem - 1];
  const stemAt = (i: number) => ({ y: plaqueY(stem - 1 - i), w: i === stem - 1 ? 262 : 205, h: i === stem - 1 ? 150 : 78 });

  // ——— صور الرجال: لمن اقترب من العين فقط، وأربع في وقت واحد
  const faces = new Map<string, HTMLImageElement | null>(), queue: Node[] = [];
  let busy = 0;
  const want = (p: Node) => { if (p.photo && !faces.has(p.id)) { faces.set(p.id, null); queue.push(p); pull(); } };
  const pull = () => {
    while (busy < 4 && queue.length) {
      const p = queue.pop()!;
      busy++;
      face(p.photo!).then((i) => {
        faces.set(p.id, i);
        // لا تتراكم الصور في ذاكرة الهاتف
        if (faces.size > 160) for (const k of faces.keys()) { if (faces.size <= 120) break; if (faces.get(k)) faces.delete(k); }
        touch();
      }, () => {}).finally(() => { busy--; if (!dead) pull(); });
    }
  };

  // ——— الرسم
  const w0 = (p: Node) => (p.g === 1 && !p.rose ? thick(p) * 1.3 : Math.min(thick(P[p.f]) * 0.9, thick(p) * 1.55));
  function limb(c: CanvasRenderingContext2D, p: Node, a: number, b: number, fill: string | CanvasPattern, off = 0) {
    const n = p.w > 30 ? 16 : 9, l: number[][] = [], r: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, m = curve(p.c, t), e = curve(p.c, Math.min(1, t + 0.02)), s = curve(p.c, Math.max(0, t - 0.02)), dx = e[0] - s[0], dy = e[1] - s[1], k = Math.hypot(dx, dy) || 1, w = (a + (b - a) * t ** 0.7) / 2;
      l.push([m[0] - (dy / k) * (w + off), m[1] + (dx / k) * (w + off)]);
      r.push([m[0] + (dy / k) * (w - off), m[1] - (dx / k) * (w - off)]);
    }
    c.beginPath();
    l.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
    for (let i = r.length; i--;) c.lineTo(r[i][0], r[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  function limbs(c: CanvasRenderingContext2D, list: Node[], s: number) {
    for (const p of [...list].sort((a, b) => a.w - b.w)) {
      const a = w0(p), b = thick(p);
      limb(c, p, a + 9, b + 9, 'rgb(42,23,12)');
      limb(c, p, a, b, s > 0.16 || p.w > 12 ? bark : 'rgb(122,77,43)');
      if (p.w > 5 && s > 0.1) {
        limb(c, p, a * 0.34, b * 0.34, 'rgba(255,205,130,.17)', -b * 0.2);
        limb(c, p, a * 0.26, b * 0.26, 'rgba(20,8,0,.26)', b * 0.32);
      }
    }
  }
  function text(c: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, max: number, fill: string, line = '') {
    c.font = `700 ${max}px ${FONT}`;
    const m = c.measureText(t).width, z = m > w ? (max * w) / m : max;
    c.font = `700 ${z}px ${FONT}`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
    if (line) { c.strokeStyle = line; c.lineWidth = z * 0.16; c.lineJoin = 'round'; c.strokeText(t, x, y); }
    c.fillStyle = fill;
    c.fillText(t, x, y);
  }
  function node(c: CanvasRenderingContext2D, p: Node, s: number, k = 1, live = true) {
    const r = p.r * k, near = live && r * s > 30 * D;
    if (near) want(p);
    const pic = near && faces.get(p.id);
    if (p.kind === 'leaf') {
      c.save();
      c.translate(p.x, p.y);
      c.rotate(Math.atan2(p.dir[1], p.dir[0]) + Math.PI / 2);
      c.drawImage(art.sprites.leaf, -r * 1.03, -r * 2.42 * 0.56, r * 2.06, r * 2.42);
      c.restore();
    } else {
      const q = p.kind === 'rose' ? r * 1.02 : r * 1.14;
      c.drawImage(art.sprites[p.kind], p.x - q, p.y - q, q * 2, q * 2);
    }
    if (!p.name || r * s < 8) return;
    if (p.kind === 'rose') return text(c, p.name, p.x, p.y, r * 1.62, r * 0.66, 'rgb(112,20,62)', 'rgba(255,246,250,.94)');
    if (pic) {
      const R = p.kind === 'leaf' ? r * 0.74 : r * 0.9;
      c.save();
      c.beginPath(); c.arc(p.x, p.y, R, 0, 7);
      if (p.kind === 'leaf') { c.lineWidth = r * 0.1; c.strokeStyle = GOLD_RIM[1]; c.stroke(); }
      c.clip();
      c.drawImage(pic, p.x - R, p.y - R, R * 2, R * 2);
      const q = c.createLinearGradient(0, p.y + R * 0.1, 0, p.y + R);
      q.addColorStop(0, 'rgba(6,24,16,0)'); q.addColorStop(0.5, 'rgba(6,24,16,.78)'); q.addColorStop(1, 'rgba(6,24,16,.94)');
      c.fillStyle = q; c.fillRect(p.x - R, p.y, R * 2, R);
      c.restore();
      text(c, p.name, p.x, p.y + R * 0.58, R * 1.36, r * 0.44, 'rgb(255,244,214)', 'rgba(5,20,12,.7)');
      return;
    }
    text(c, p.name, p.x, p.y - r * 0.04, r * (p.kind === 'leaf' ? 1.42 : 1.5), r * (p.kind === 'leaf' ? 0.72 : 0.78), p.kind === 'gold' ? 'rgb(58,34,3)' : 'rgb(255,250,240)', p.kind === 'gold' ? '' : 'rgba(5,30,15,.55)');
  }
  function plaque(c: CanvasRenderingContext2D, i: number) {
    const { y, w, h } = stemAt(i), oval = (d: number) => { c.beginPath(); c.ellipse(0, y, w - d, h - d, 0, 0, 7); c.fill(); };
    c.save();
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 20; c.shadowOffsetY = 8;
    let q = c.createLinearGradient(-w, y - h, w, y + h);
    GOLD_RIM.forEach((k, j) => q.addColorStop(j / 4, k));
    c.fillStyle = q; oval(0);
    c.shadowColor = 'transparent';
    c.fillStyle = 'rgb(94,58,8)'; oval(13);
    q = c.createRadialGradient(-w * 0.25, y - h * 0.5, 5, 0, y, w);
    q.addColorStop(0, 'rgb(255,242,186)'); q.addColorStop(0.55, 'rgb(239,197,88)'); q.addColorStop(1, 'rgb(185,131,31)');
    c.fillStyle = q; oval(19);
    c.restore();
    text(c, P[i].name, 0, y - h * 0.04, w * 1.4, h * (i === stem - 1 ? 0.95 : 1.1), 'rgb(50,28,2)');
  }
  function trunk(c: CanvasRenderingContext2D) {
    c.save();
    c.translate(0, GROUND - 25);
    c.scale(1, 0.13);
    const q = c.createRadialGradient(0, 0, 200, 0, 0, 1750);
    q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(0.6, 'rgba(0,0,0,.34)'); q.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = q; c.beginPath(); c.arc(0, 0, 1750, 0, 7); c.fill();
    c.restore();
    c.drawImage(art.root, -TW * 0.503, TOP, TW, TH * 1.0256);
    const y = GROUND + 95, z = c.createLinearGradient(0, y - 150, 0, y + 130);
    z.addColorStop(0, 'rgb(255,240,176)'); z.addColorStop(0.5, 'rgb(219,165,58)'); z.addColorStop(1, 'rgb(138,90,18)');
    c.font = `700 270px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(30,14,0,.8)'; c.lineWidth = 16; c.strokeText('الفردان', 0, y);
    c.fillStyle = z; c.fillText('الفردان', 0, y);
    for (let i = stem; i--;) plaque(c, i);
  }
  function paint(c: CanvasRenderingContext2D, list: Node[], s: number, live = true) {
    limbs(c, list, s);
    trunk(c);
    for (const p of list) if (p.g > 1 || p.rose) node(c, p, s, 1, live);
    for (const p of list) if (p.g === 1 && !p.rose) node(c, p, s, 1, live);
  }
  function minimap() {
    const m = map?.getContext('2d');
    if (!m || !map || !whole) return;
    const k = Math.min(map.width / box[2], map.height / box[3]), ox = (map.width - box[2] * k) / 2;
    m.clearRect(0, 0, map.width, map.height);
    m.drawImage(whole, ox, 0, box[2] * k, box[3] * k);
    if (cam.s < homeScale() * 1.25) return;
    const w = (VW / cam.s) * k, h = (VH / cam.s) * k;
    m.strokeStyle = 'rgb(255,224,138)'; m.lineWidth = 5;
    m.strokeRect(ox + (cam.x - box[0]) * k - w / 2, (cam.y - box[1]) * k - h / 2, w, h);
  }

  // ——— الكاميرا
  const phone = () => VW < 900, tall = () => GROUND + 250 - top;
  const homeScale = () => Math.min((VH - padTop - padBottom) / tall(), (VW - (VW > 1100 ? 520 : 12)) / (2 * side + 60));
  const home = (): Cam => { const s = homeScale(); return { x: 0, s, y: GROUND + 230 - (VH - padBottom) / s + VH / 2 / s }; };
  const clamp = () => {
    cam.s = Math.max(homeScale() * 0.8, Math.min(2.6, cam.s));
    cam.x = Math.max(-side - 100, Math.min(side + 100, cam.x));
    cam.y = Math.max(top - 100, Math.min(GROUND + 100, cam.y));
  };
  function fly(b: Cam, ms = 1000) {
    if (calm()) { cam = b; tween = null; } else tween = { a: { ...cam }, b, t: performance.now(), ms };
    touch();
  }
  function touch() {
    dirty = true;
    if (!frame && !dead) frame = requestAnimationFrame(tick);
  }

  // ——— رحلة النسب
  const chain = (p: Node) => { const all: Node[] = []; for (let q: Node | undefined = p; q; q = P[q.f]) all.unshift(q); return all; };
  function route(p: Node) {
    const pts: number[][] = [], stops: Stop[] = [];
    let L = 0;
    const add = (x: number, y: number, w: number) => {
      const q = pts[pts.length - 1];
      if (q) L += Math.hypot(x - q[0], y - q[1]);
      pts.push([x, y, w, L]);
    };
    const all = chain(p), low = all.filter((q) => q.i < stem), out = all.filter((q) => q.i >= stem), first = out[0];
    // يخرج النور من الجذع عند موضع الأب: فردان في الأعلى، أو من فوقه لفرع أخيه
    const end = first ? first.c[1] : stemAt(low[low.length - 1].i).y;
    const names = [...low];
    for (let y = GROUND - 40; ; y -= 24) {
      const v = Math.max(y, end), x = first ? first.c[0] * Math.max(0, 1 - (v - end) / 220) : 0;
      add(x, v, 300);
      while (names.length && (v <= stemAt(names[0].i).y || v === end)) stops.push({ name: names[0].name, len: L, node: names.shift()! });
      if (v === end) break;
    }
    for (const q of out) {
      for (let i = 1; i <= 22; i++) { const m = curve(q.c, i / 22); add(m[0], m[1], w0(q) + ((thick(q) - w0(q)) * i) / 22); }
      stops.push({ name: q.name, len: L, node: q });
    }
    return { pts, stops, L };
  }
  const along = (pts: number[][], len: number) => {
    let i = 1;
    while (i < pts.length - 1 && pts[i][3] < len) i++;
    const a = pts[i - 1], b = pts[i] ?? a, t = Math.max(0, Math.min(1, (len - a[3]) / (b[3] - a[3] || 1)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  function journey(id: string) {
    const p = P.find((q) => q.id === id && !q.rose);
    if (!p) return false;
    lit = null;
    const r = route(p), f = P[p.f];
    run = { to: p, ...r, t0: performance.now() + 900, ms: Math.min(9500, 3600 + r.L * 0.85), len: 0, done: 0, step: -1, fam: new Set([p, ...(f ? [f] : []), ...(f && p.i >= stem ? f.kids : []), ...p.kids].filter((q) => q.i >= stem)), cx: 0, cy: GROUND - 300 };
    call.steps(r.stops.map((s) => s.name));
    if (calm()) finish();
    else fly({ x: 0, y: GROUND - 480, s: phone() ? 0.24 : 0.36 }, 850);
    return true;
  }
  function finish() {
    const r = run;
    if (!r || r.done) return;
    r.len = r.L;
    r.done = performance.now();
    call.step(r.stops.length - 1);
    const spot = (q: Node) => (q.i < stem ? { x: 0, y: stemAt(q.i).y } : q), me = spot(r.to), F = [r.to, ...r.fam].map(spot).filter((q) => Math.hypot(q.x - me.x, q.y - me.y) < 900);
    const pad = r.to.i < stem ? 420 : 160, x0 = Math.min(...F.map((q) => q.x)) - pad, x1 = Math.max(...F.map((q) => q.x)) + pad, y0 = Math.min(...F.map((q) => q.y)) - pad, y1 = Math.max(...F.map((q) => q.y)) + pad, m = phone();
    const roomH = m ? Math.max(160, VH - padTop - 330) : VH - 200, s = Math.min(1.35, (VW - (m ? 0 : 380)) / (x1 - x0), roomH / (y1 - y0));
    fly({ s, x: (x0 + x1) / 2 - (m ? 0 : 150) / s, y: (y0 + y1) / 2 + (m ? VH / 2 - padTop - roomH / 2 : 0) / s }, 1300);
    setTimeout(() => !dead && run === r && call.arrive(r.to.id), calm() ? 0 : 1000);
  }
  function drawRun(r: Run, now: number, s: number, k: number, seen: (p: Node) => boolean) {
    const veil = Math.min(1, Math.max(0, (now - r.t0 + 900) / 900));
    shade(0.55 * (r.done ? 1 : veil));
    const h = along(r.pts, r.len), n = [...r.pts.filter((q) => q[3] <= r.len), [...h, r.len]];
    if (n.length > 1) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const [m, color] of [[4.2, 'rgba(255,130,20,.045)'], [3.4, 'rgba(255,135,25,.05)'], [2.7, 'rgba(255,140,30,.06)'], [2.1, 'rgba(255,150,36,.08)'], [1.6, 'rgba(255,160,46,.12)'], [1.15, 'rgba(255,176,66,.2)'], [0.75, 'rgba(255,200,96,.3)'], [0.4, 'rgba(255,226,150,.45)'], [0.16, 'rgba(255,250,225,.7)']] as const) {
        const back: number[][] = [];
        g.beginPath();
        n.forEach((q, i) => {
          const a = n[Math.max(0, i - 1)], b = n[Math.min(n.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], z = Math.hypot(dx, dy) || 1, w = (Math.max(15, Math.min(96, q[2] * 0.6)) * m) / 2;
          if (i) g.lineTo(q[0] - (dy / z) * w, q[1] + (dx / z) * w); else g.moveTo(q[0] - (dy / z) * w, q[1] + (dx / z) * w);
          back.push([q[0] + (dy / z) * w, q[1] - (dx / z) * w]);
        });
        for (let i = back.length; i--;) g.lineTo(back[i][0], back[i][1]);
        g.closePath();
        g.fillStyle = color;
        g.fill();
      }
      g.restore();
    }
    const passed = new Set(r.stops.map((x) => x.node));
    if (r.done) {
      const e = Math.min(1, (now - r.done) / 1000), others = [...r.fam].filter((q) => !passed.has(q) && seen(q));
      limbs(g, others, k);
      g.globalAlpha = e;
      for (const q of others) node(g, q, k, 0.6 + 0.4 * e);
      g.globalAlpha = 1;
    }
    for (const x of r.stops) {
      const q = x.node, a = Math.min(1, (r.len + (q.i < stem ? 60 : q.r) - x.len) / 60);
      if (a <= 0) continue;
      if (q.i < stem) { plaque(g, q.i); continue; }
      g.save();
      g.globalCompositeOperation = 'lighter';
      const z = g.createRadialGradient(q.x, q.y, q.r * 0.7, q.x, q.y, q.r * 2);
      z.addColorStop(0, `rgba(255,200,90,${0.6 * a})`); z.addColorStop(1, 'rgba(255,180,60,0)');
      g.fillStyle = z; g.beginPath(); g.arc(q.x, q.y, q.r * 2, 0, 7); g.fill();
      g.restore();
      node(g, q, k, q === r.to ? 1 + 0.13 * a : 1 + 0.06 * Math.sin(a * Math.PI));
      if (q === r.to) {
        g.strokeStyle = 'rgb(255,233,160)'; g.lineWidth = 5;
        g.beginPath(); g.arc(q.x, q.y, q.r * 1.42, 0, 7); g.stroke();
      }
    }
    if (!r.done && r.len > 1) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const R = 150 / Math.max(0.5, s * 1.3), q = g.createRadialGradient(h[0], h[1], 0, h[0], h[1], R);
      q.addColorStop(0, 'rgb(255,252,225)'); q.addColorStop(0.16, 'rgba(255,226,140,.85)'); q.addColorStop(1, 'rgba(255,170,40,0)');
      g.fillStyle = q; g.beginPath(); g.arc(h[0], h[1], R, 0, 7); g.fill();
      for (let i = 0; i < 28; i++) {
        const a = i * 2.4, t = (now / 900 + i * 0.137) % 1, b = along(r.pts, Math.max(0, r.len - t * 420));
        g.fillStyle = `rgba(255,${200 + (i % 5) * 10},120,${(1 - t) * 0.9})`;
        g.beginPath(); g.arc(b[0] + Math.sin(a + now / 300) * (20 + t * 90), b[1] + Math.cos(a * 1.7 + now / 400) * (20 + t * 90), (6 - 4 * t) / Math.max(0.5, s), 0, 7); g.fill();
      }
      g.restore();
    }
  }
  function shade(a: number) {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(4,8,24,${a})`;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.restore();
  }

  // ——— الإطار: يتوقف كلياً حين لا يتحرك شيء، فلا يستهلك البطارية
  function tick() {
    frame = 0;
    if (dead || !whole) return;
    const now = performance.now();
    if (tween) {
      const t = Math.min(1, (now - tween.t) / tween.ms), e = ease(t), { a, b } = tween;
      cam = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e) };
      if (t >= 1) tween = null;
      dirty = true;
    }
    if (run && !run.done && now > run.t0) {
      const u = Math.min(1, (now - run.t0) / run.ms);
      run.len = run.L * (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
      const h = along(run.pts, run.len), s0 = phone() ? 0.24 : 0.36, s1 = phone() ? 0.62 : 0.85;
      if (!tween) {
        run.cx += (h[0] - run.cx) * 0.075;
        run.cy += (h[1] - run.cy) * 0.075;
        cam.x += (run.cx - cam.x) * 0.2;
        cam.y += (run.cy - cam.y) * 0.2;
        cam.s = s0 * (s1 / s0) ** (u ** 1.4);
      }
      let step = -1;
      run.stops.forEach((x, i) => { if (x.len <= run!.len + 1) step = i; });
      if (step !== run.step) { run.step = step; call.step(step); }
      if (u >= 1) finish();
    }
    const moving = !!tween || (!!run && (!run.done || now - run.done < 1100));
    if (dirty || moving) {
      dirty = false;
      const s = cam.s, k = s * D;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(k, 0, 0, k, canvas.width / 2 - cam.x * k, canvas.height / 2 - cam.y * k);
      g.imageSmoothingQuality = 'high';
      const x0 = cam.x - VW / 2 / s, x1 = cam.x + VW / 2 / s, y0 = cam.y - VH / 2 / s, y1 = cam.y + VH / 2 / s;
      const seen = (p: Node) => p.box[0] < x1 && p.box[2] > x0 && p.box[1] < y1 && p.box[3] > y0;
      if (k <= WHOLE * 1.15) g.drawImage(whole, box[0], box[1], box[2], box[3]);
      else paint(g, P.filter((p) => p.i >= stem && seen(p)), k);
      if (lit) {
        shade(0.74);
        const b = lit;
        paint(g, P.filter((p) => p.i >= stem && seen(p) && chain(p).includes(b)), k);
      }
      if (run) drawRun(run, now, s, k, seen);
      minimap();
      const far = s < homeScale() * 1.15;
      if (far !== wide) { wide = far; call.far(far); }
    }
    if (moving) frame = requestAnimationFrame(tick);
  }

  // ——— اللمس والفأرة ولوحة المفاتيح
  const fingers = new Map<number, [number, number]>();
  let moved = 0, spread = 0;
  const world = (x: number, y: number) => [cam.x + (x - VW / 2) / cam.s, cam.y + (y - VH / 2) / cam.s];
  const zoom = (f: number, x = VW / 2, y = VH / 2) => {
    tween = null;
    const a = world(x, y);
    cam.s *= f;
    clamp();
    const b = world(x, y);
    cam.x += a[0] - b[0];
    cam.y += a[1] - b[1];
    touch();
  };
  const travelling = () => !!run && !run.done;
  const local = (e: PointerEvent | WheelEvent): [number, number] => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const down = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, local(e));
    if (fingers.size === 1) moved = 0;
    if (!travelling()) tween = null;
    spread = 0;
  };
  const move = (e: PointerEvent) => {
    const o = fingers.get(e.pointerId);
    if (!o) return;
    const q = local(e), dx = q[0] - o[0], dy = q[1] - o[1];
    moved += Math.abs(dx) + Math.abs(dy);
    fingers.set(e.pointerId, q);
    if (travelling()) return;
    if (fingers.size === 1) { cam.x -= dx / cam.s; cam.y -= dy / cam.s; clamp(); touch(); return; }
    const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (spread) zoom(d / spread, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    spread = d;
    moved = 99;
  };
  const up = (e: PointerEvent) => {
    const q = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    spread = 0;
    if (!q || e.type !== 'pointerup' || moved > 8 || fingers.size || travelling()) return;
    const [x, y] = world(q[0], q[1]);
    let best: Node | null = null, near = Infinity;
    for (const p of P) {
      if (p.rose) continue;
      const s = p.i < stem ? stemAt(p.i) : null, d = s ? (Math.hypot(x / s.w, (y - s.y) / s.h) <= 1 ? 0 : Infinity) : Math.hypot(p.x - x, p.y - y);
      if (d < Math.max(p.r * 1.1, 16 / cam.s) && d < near) { near = d; best = p; }
    }
    if (best && (cam.s > 0.22 || best.g < 2)) call.pick(best.id);
    else zoom(2.2, q[0], q[1]);
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); if (!travelling()) zoom(Math.exp(-e.deltaY * 0.0016), ...local(e)); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });

  function resize(insets: { top: number; bottom: number }) {
    const b = canvas.getBoundingClientRect(), wasHome = cam.s <= homeScale() * 1.1 || VW === 1;
    if (!b.width || !b.height) return;
    VW = b.width; VH = b.height; D = Math.min(2, devicePixelRatio || 1);
    padTop = insets.top; padBottom = insets.bottom;
    canvas.width = Math.round(VW * D);
    canvas.height = Math.round(VH * D);
    if (wasHome && !run) { tween = null; cam = home(); }
    touch();
  }
  return {
    resize,
    show(scene: Scene) {
      const { at, leaves } = scene, first = !P.length;
      stem = scene.stem; top = at.top; side = at.side;
      P = leaves.map((l, i) => ({ i, name: l.name, id: l.id, f: l.father, rose: l.rose, photo: l.rose ? null : l.photo, x: at.x[i], y: at.y[i], r: at.r[i], w: at.w[i], g: at.g[i], kids: [], c: [], dir: [0, -1], box: [], kind: 'leaf' }));
      for (const p of P) P[p.f]?.kids.push(p);
      for (const p of P) {
        p.kind = p.rose ? 'rose' : p.g < 2 ? 'gold' : !p.kids.length ? 'leaf' : p.g < 4 ? 'deep' : 'coral';
        if (p.i < stem) continue;
        const f = P[p.f], low = f.i < stem - 1, a = f.i >= stem ? f : low ? { x: Math.sign(p.x) * 150, y: stemAt(f.i).y } : { x: p.x * 0.16, y: TOP + 170 };
        const dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy) || 1;
        let tx = dx / L, ty = dy / L;
        if (low) { tx = Math.sign(p.x) * 0.92; ty = -0.4; } else if (f.i < stem) { tx = p.x * 0.0005; ty = -1; } else {
          const m = Math.max(0, f.dir[0] * tx + f.dir[1] * ty) * 0.75;
          tx = tx * (1 - m * 0.6) + f.dir[0] * m;
          ty = ty * (1 - m * 0.6) + f.dir[1] * m;
        }
        const c1 = [a.x + tx * L * 0.42, a.y + ty * L * 0.42], c2 = [p.x - dx * 0.3 + (c1[0] - a.x - dx * 0.42) * 0.4, p.y - dy * 0.3 + (c1[1] - a.y - dy * 0.42) * 0.4];
        const ex = p.x - c2[0], ey = p.y - c2[1], e = Math.hypot(ex, ey) || 1, m = 90 + p.r;
        p.dir = [ex / e, ey / e];
        p.c = [a.x, a.y, c1[0], c1[1], c2[0], c2[1], p.x, p.y];
        p.box = [Math.min(a.x, p.x, c1[0], c2[0]) - m, Math.min(a.y, p.y, c1[1], c2[1]) - m, Math.max(a.x, p.x, c1[0], c2[0]) + m, Math.max(a.y, p.y, c1[1], c2[1]) + m];
      }
      const half = Math.max(side, TW * 0.52) + 100;
      box = [-half, top - 120, half * 2, GROUND + 260 - top + 120];
      whole = paper(Math.round(box[2] * WHOLE), Math.round(box[3] * WHOLE), (c) => { c.scale(WHOLE, WHOLE); c.translate(-box[0], -box[1]); paint(c, P.slice(stem), WHOLE, false); });
      // تغيّر السجل أثناء العرض: ننهي الرحلة القديمة لأن مواضعها تبدّلت
      if (!first && (run || lit)) { run = null; lit = null; call.steps([]); }
      if (first || cam.s <= homeScale() * 1.1) cam = home();
      touch();
    },
    journey,
    skip: finish,
    home() { run = null; lit = null; fly(home()); },
    zoom: (f: number) => { if (!travelling()) zoom(f); },
    pan(dx: number, dy: number) { if (travelling()) return; tween = null; cam.x += dx / cam.s; cam.y += dy / cam.s; clamp(); touch(); },
    light(id: string | null) { run = null; lit = P.find((p) => p.id === id) ?? null; fly(home()); },
    /** نقطة على الخريطة المصغّرة، من 0 إلى 1 */
    jump(u: number, v: number) {
      if (!map) return;
      const k = Math.min(map.width / box[2], map.height / box[3]);
      run = null; lit = null;
      fly({ x: box[0] + (u * map.width - (map.width - box[2] * k) / 2) / k, y: box[1] + (v * map.height) / k, s: 0.6 });
    },
    faceOf: (id: string) => faces.get(id)?.src ?? null,
    destroy() {
      dead = true;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      queue.length = 0;
      faces.clear();
    },
  };
}
export type Engine = ReturnType<typeof mountCrown>;
